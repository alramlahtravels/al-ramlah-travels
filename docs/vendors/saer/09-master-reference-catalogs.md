# 09 — Exhaustive Master Reference Catalogs, Tariffs & Lookup Enums

> **Extraction Provenance**: Parsed 100% deterministically from live read-only captures (`flight-board.json`, `28-hotel-stays-makkah-madinah.json`, `04-flight-iata-active.json`, `05/06/07-city-iata-*.json`, `10-agency-guides-my.json`, `08-agency-direct-me.json`, `11-bank-accounts-system.json`, `02-discount-group.json`, `auto-api_marketing_pixels_public.json`) and static `agent.saer.pk` bundle lookup maps (`index-1MepNEm2.js` `dC`, `uC`, RBAC keys). Zero PII, zero secrets, zero truncation of active domain catalogs.

---

## 1. Master Catalog Inventory Summary

| # | Reference Table | Source Endpoint / Bundle Symbol | Total Items | Distinct Keys | Notes |
| :-: | :--- | :--- | ---: | ---: | :--- |
| 1 | **Contracted Makkah Hotels + SAR Tariffs** | `GET /api/public-packages/flight-board` + `POST /hotel-stays` | **19** | **19** | `100%` divide cleanly by **`75.50 PKR/SAR`** (`50–375 SAR/night`); `0` photos, `0` coords |
| 2 | **Contracted Madinah Hotels + SAR Tariffs** | `GET /api/public-packages/flight-board` + `POST /hotel-stays` | **21** | **21** | `100%` divide cleanly by **`75.50 PKR/SAR`** (`125–555 SAR/night`); `0` photos, `0` coords |
| 3 | **Master Airlines (`flight-iata`)** | `GET /api/others/flight-iata?is_active=true` | **1,219** | **1,219** | `314` hosted `/uploads/airlines/{IATA}.png` + `905` `pics.avs.io` fallback; 17 key PK/Gulf tabulated below |
| 4 | **Airport / City Autocomplete (`city-iata`)** | `GET /api/public/city-iata?search=...` | Dynamic | `15` / `3` / `18` probed | Global airport master table (capped ~`18` rows/query) |
| 5 | **Frontend City -> IATA Alias Map (`dC`)** | `index-1MepNEm2.js@440200` | **34** | **27** IATA codes | Normalizes Pakistani, Saudi & Gulf city names in Group Tickets |
| 6 | **Frontend Destination -> Country Map (`uC`)** | `index-1MepNEm2.js@440200` | **48** | **10** countries | Classifies group ticket sectors into `UAE/KSA/Oman/Bahrain/Qatar/UK/Turkey/Malaysia/Canada/Australia` |
| 7 | **Upstream Aggregated Portals (`portal_*`)** | `flight-board.json` + `flights-agency.json` | **7** | **7** ObjectIds | `5` feed Umrah `flight-board` + `flights/agency`; `2` feed Gulf One-Way `flights/agency` only |
| 8 | **Agency RBAC Permission Keys** | `unified-login` JWT + `index-1MepNEm2.js` | **42** | **21** live / **21** ungranted | `21` granted on our `"full"` agency JWT; `21` ungranted (GDS Flights + Pay-Public POS + extra CRUD) |
| 9 | **Direct-Agency KYC Document Types** | `GET /api/agency-direct/me` | **7** | **7** codes | `5` required (`dts_licence`, `cnic_front`, `cnic_back`, `visiting_card`, `letterhead_agreement`) + `2` optional |
| 10 | **SAER Organization Bank Accounts** | `GET /api/bank-accounts/?include_system=true` | **3** | **3** ObjectIds | `1` Active (`UBL`), `2` Inactive (`Faysal Bank` — both carry `is_active: true` trap!) |
| 11 | **Agency Video Training Guides** | `GET /api/agency-guides/my` | **7** | **7** ObjectIds | Authoritative operational rules across `start`, `group_tickets`, `payments`, `umrah`, `bookings` |
| 12 | **Marketing & Attribution Pixels** | `GET /api/marketing/pixels/public` | **5** | **5** platforms | Meta, TikTok, Google GA4 + Ads (`AW-18404707265`), OpenAI (`bzr`), Microsoft Clarity |

---

## 2. Complete 40-Hotel Haramain Master Catalog & Verified `75.50 PKR/SAR` Nightly Tariffs

> **Empirical Proof**: Every single one of SAER's **40 contracted hotels (`19` Makkah + `21` Madinah)** returned by `POST /api/public-packages/hotel-stays` (`7` nights Double room: Makkah `2027-01-10..17`, Madinah `2027-01-17..24`) divides by **`75.50 PKR/SAR`** to an **exact `.00` integer SAR/night room rate (`40 / 40 = 100.0%`)**!
> **Metadata Gaps (`40 / 40`)**: `photos: []` (`40/40`), `latitude: null` (`40/40`), `longitude: null` (`40/40`), `google_location_link: ""` (`40/40`), `contact_number: ""` (`40/40`).
> **Video URL Audit (`40 / 40`)**: **`13`** real YouTube `watch?v=` links + **`1`** broken placeholder (`MED-0014 AJIYAL TAIBA`: `watch?v=YOUR_LINK&utm_source`!) + **`14`** YouTube search-query URLs (`youtube.com/results?search_query=...&utm_source`) + **`12`** empty `""`.

### 2.1 All 19 Contracted Makkah Hotels (Sorted by Nightly SAR Tariff)

| # | `code` | Verbatim Hotel Name | `hotel_type` | `distance_meters` | Walk (`m` / `min`) | `shuttle` | `road` | 7N Double Room (PKR) | Nightly Rate (PKR) | Exact SAR/Night (`÷75.5`) | `video_url` Type |
| :-: | :--- | :--- | :--- | ---: | :--- | :-: | :--- | ---: | ---: | ---: | :--- |
| 1 | `MAK-0077` | `HOTEL NUMBER ONE 3` | *(empty)* | `1,500` | `1,500m / 15m` | `true` | `Ibrahim Khalil Road` | `26,425.00` | `3,775.00` | **`50 SAR`** | YT Search |
| 2 | `MAK-0012` | `FUNDAQ BILAL` | `ECONOMY` | `1,500` | `1,500m / 20m` | `null` | `Ibrahim Khalil Road` | `34,352.50` | `4,907.50` | **`65 SAR`** | *(empty)* |
| 3 | `MAK-0009` | `HIBA HIJRAH-6` | `ECONOMY PLUS` | `1,200` | `1,200m / 15m` | `true` | `Ibrahim Khalil Road` | `36,995.00` | `5,285.00` | **`70 SAR`** | *(empty)* |
| 4 | `MAK-0007` | `QASAR AL SHARQ TOWER` | *(empty)* | `2,500` | `2,500m / 15m` | `true` | `Mansoor Road` | `36,995.00` | `5,285.00` | **`70 SAR`** | *(empty)* |
| 5 | `MAK-0010` | `QILA AJIYAD` | `ECONOMY PLUS` | `1,100` | `0m / 15m` | `null` | `Ajyad` | `39,637.50` | `5,662.50` | **`75 SAR`** | *(empty)* |
| 6 | `MAK-0011` | `DIYAR MATHER` | `ECONOMY PLUS` | `1,200` | `0m / 16m` | `null` | `Ibrahim Khalil Road` | `44,922.50` | `6,417.50` | **`85 SAR`** | *(empty)* |
| 7 | `MAK-0019` | `AL KISWAH TOWER` | `4 STAR` | `900` | `900m / 12m` | `false` | `Taysir` | `55,492.50` | `7,927.50` | **`105 SAR`** | *(empty)* |
| 8 | `MAK-0078` | `JADA KHALIL` | `3 STAR` | `1,200` | `1,200m / 12m` | `null` | `Ibrahim Khalil Road` | `58,135.00` | `8,305.00` | **`110 SAR`** | YT Watch (`lw_QmvT2gCk`) |
| 9 | `MAK-0014` | `QASEED AL KHAIR/SHAZA WASAM-3/4 WAHDAT AL KHAIR` | `1 STAR` | `650` | `0m / 9m` | `null` | `Ajyad` | `66,062.50` | `9,437.50` | **`125 SAR`** | *(empty)* |
| 10 | `MAK-0015` | `SHAZA AL WASAM-2` | `1 STAR` | `600` | `0m / 8m` | `null` | `Ajyad` | `71,347.50` | `10,192.50` | **`135 SAR`** | *(empty)* |
| 11 | `MAK-0083` | `MIRA SHAEB` | `3 STAR` | `400` | `400m / 8m` | `null` | `Ghaza` | `84,560.00` | `12,080.00` | **`160 SAR`** | YT Watch (`0idM_OuoTrM`) |
| 12 | `MAK-0079` | `NAZEEL AL MASHAER / LAND PREMIUM` | `1 STAR` | `1,100` | `0m / 15m` | `null` | `Hijra Road` | `84,560.00` | `12,080.00` | **`160 SAR`** | *(empty)* |
| 13 | `MAK-0080` | `FUNDAQ HARIS` | `2 STAR` | `800` | `800m / 10m` | `null` | `Ibrahim Khalil Road` | `89,845.00` | `12,835.00` | **`170 SAR`** | YT Watch (`MKDVW14cROo`) |
| 14 | `MAK-0081` | `ZAD AL BAIT` | `2 STAR` | `750` | `750m / 10m` | `null` | `Ibrahim Khalil Road` | `92,487.50` | `13,212.50` | **`175 SAR`** | YT Watch (`to8yzViTKIQ`) |
| 15 | `MAK-0082` | `MAKARAM HIJRA EX BURJ ABBAS` | `2 STAR` | `650` | `650m / 10m` | `null` | `Hijra Road` | `124,197.50` | `17,742.50` | **`235 SAR`** | YT Watch (`pVx-lwTumBw`) |
| 16 | *(empty)* | `SAWAD & AFKAR (OLD NAME# FAWAD NASSA)` | *(empty)* | **`0`** | `0m / 0m` | `null` | *(empty)* | `132,653.50` | `18,950.50` | **`251 SAR`** | *(empty)* |
| 17 | `MAK-0084` | `MATHER AL JEWAR / BADAR MASA OR SIMILAR` | `3 STAR` | `550` | `550m / 8m` | `null` | `Hijra Road` | `150,622.50` | `21,517.50` | **`285 SAR`** | YT Watch (`XFrrJgXwwlY`) |
| 18 | `MAK-0017` | `BADAR AL MASA/YASMIN AL MAJD` | `1 STAR` | `600` | `0m / 8m` | `null` | `Ibrahim Khalil Road` | `159,078.50` | `22,725.50` | **`301 SAR`** | *(empty)* |
| 19 | `MAK-0018` | `AKABIR HIJRAH/AREEJ WAFA/MATHER/ELITE` | `1 STAR` | `300` | `0m / 4m` | `null` | `Kabootar Chowk` | `198,187.50` | `28,312.50` | **`375 SAR`** | *(empty)* |

### 2.2 All 21 Contracted Madinah Hotels (Sorted by Nightly SAR Tariff)

| # | `code` | Verbatim Hotel Name | `hotel_type` | `distance_meters` | Walk (`m` / `min`) | `shuttle` | `road` | 7N Double Room (PKR) | Nightly Rate (PKR) | Exact SAR/Night (`÷75.5`) | `video_url` Type |
| :-: | :--- | :--- | :--- | ---: | :--- | :-: | :--- | ---: | ---: | ---: | :--- |
| 1 | `MED-0007` | `WAQAR SALMIYA/JOOD MARJAN` | `1 STAR` | `1,300` | `1,300m / 12m` | `true` | `Masjid Bilal side` | `66,062.50` | `9,437.50` | **`125 SAR`** | YT Search |
| 2 | `MED-0054` | `RETAJ AL MADINA` | *(empty)* | `1,200` | `1,200m / 12m` | `true` | `Qurban Road` | `68,705.00` | `9,815.00` | **`130 SAR`** | YT Watch (`0BgvZ42x4wE`) |
| 3 | `MED-0006` | `WAQAR ROTANA` | `1 STAR` | **`0`** | `0m / 0m` | `true` | `ABU AYUB AL ANSARI` | `71,347.50` | `10,192.50` | **`135 SAR`** | YT Search |
| 4 | `MED-0055` | `SHAZA HIJRA` | `2 STAR` | `850` | `850m / 13m` | `null` | `Bab Al Salam side` | `73,990.00` | `10,570.00` | **`140 SAR`** | YT Watch (`z_bTNv2GTsg`) |
| 5 | `MED-0010` | `AJIYAL -2` | `1 STAR` | `650` | `650m / 9m` | `null` | `Shumalia side (North)` | `79,803.50` | `11,400.50` | **`151 SAR`** | YT Search |
| 6 | `MED-0008` | `MARINA ZAHBI` *(landmark: `NEAR TO MASJID BILAL`)* | `1 STAR` | `700` | `700m / 3m` | `false` | `Qurban Road` | `79,803.50` | `11,400.50` | **`151 SAR`** | YT Search |
| 7 | `MED-0009` | `WAQAR INTERNATIONAL` *(landmark: `VERY CLOSE TO MASJID BILAL`)* | `1 STAR` | `700` | `700m / 8m` | `false` | `JUMHUR BIN SUFYAN STREET` | `79,803.50` | `11,400.50` | **`151 SAR`** | YT Search |
| 8 | `MED-0056` | `SHAZA AMAN` | `1 STAR` | `750` | `750m / 12m` | `null` | `Bab Al Salam side` | `81,917.50` | `11,702.50` | **`155 SAR`** | YT Search |
| 9 | `MED-0057` | `SHAZA MUNAWARA` | `2 STAR` | `750` | `750m / 10m` | `null` | `King Fahad Road` | `89,845.00` | `12,835.00` | **`170 SAR`** | YT Watch (`dNUsQNm-61s`) |
| 10 | `MED-0012` | `NIDA TAIBA` | `1 STAR` | `550` | `550m / 7m` | `null` | `Masjid Bilal side` | `92,487.50` | `13,212.50` | **`175 SAR`** | YT Search |
| 11 | `MED-0011` | `NUZUL WAQAR` | `1 STAR` | `550` | `550m / 6m` | `null` | `Masjid Bilal side` | `92,487.50` | `13,212.50` | **`175 SAR`** | YT Search |
| 12 | `MED-0050` | `RITAJ AL MADINA / SHAMS AL MADINAH` | *(empty)* | `1,500` | `1,500m / 18m` | `true` | `King Fahad Road` | `97,772.50` | `13,967.50` | **`185 SAR`** | YT Watch (`oaTBg0rIG60`) |
| 13 | `MED-0014` | `AJIYAL TAIBA` | `1 STAR` | `500` | `500m / 8m` | `false` | `Qurban Road` | `106,228.50` | `15,175.50` | **`201 SAR`** | **BROKEN (`v=YOUR_LINK`)** |
| 14 | `MED-0058` | `MAHAD MADINAH 2` | `1 STAR` | `450` | `450m / 10m` | `null` | `Masjid Bilal side` | `116,270.00` | `16,610.00` | **`220 SAR`** | YT Watch (`j71SN4u-9Es`) |
| 15 | `MED-0015` | `RETAJ RAWDAH` | `1 STAR` | `500` | `500m / 7m` | `null` | `Shumalia side (North)` | `118,912.50` | `16,987.50` | **`225 SAR`** | YT Search |
| 16 | `MED-0059` | `DIYAR AL AWS` | `1 STAR` | `400` | `400m / 8m` | `null` | `Quba Road` | `126,840.00` | `18,120.00` | **`240 SAR`** | YT Watch (`0BbW2L-ueGQ`) |
| 17 | `MED-0060` | `SHAZA ZAFRANI` | `1 STAR` | `350` | `350m / 7m` | `null` | `Markazia (Central)` | `163,835.00` | `23,405.00` | **`310 SAR`** | YT Search |
| 18 | `MED-0016` | `RUA KHAIR/BURJ MUKTARA` | `1 STAR` | `300` | `300m / 6m` | `null` | `Bab Al Salam side` | `185,503.50` | `26,500.50` | **`351 SAR`** | YT Search |
| 19 | `MED-0061` | `ABRAJ TAIBAH SILVER OR SIMILAR` | `3 STAR` | `200` | `200m / 5m` | `null` | `Markazia (Central)` | `229,897.50` | `32,842.50` | **`435 SAR`** | YT Search |
| 20 | `MED-0017` | `ANY HOTEL IN MARKAZIA` | `ECONOMY` | `300` | `300m / 5m` | `null` | `Markazia (Central)` | `293,317.50` | `41,902.50` | **`555 SAR`** | YT Watch (`z8e0L2jssOo`) |
| 21 | `MED-0018` | `RUA LUXURY` | `1 STAR` | `50` | `50m / 3m` | `null` | `Markazia (Central)` | `293,317.50` | `41,902.50` | **`555 SAR`** | YT Search |

---

## 3. Master Airlines Reference (`GET /api/others/flight-iata?is_active=true` — 1,219 Active Carriers)

- **Total Active Carriers**: **`1,219`** (`is_active: true` on `1,219/1,219`, `organization_id: null` global master table).
- **Logo Hosting Split**: **`314`** carriers host local first-party PNGs under `https://api.saer.pk/uploads/airlines/{IATA}.png`; **`905`** carriers fall back to `https://pics.avs.io/200/200/{IATA}@2x.png`.
- **All 17 Key Pakistan / Saudi / Gulf Carriers (Verbatim MongoDB ObjectIds)**:

| IATA | `airline_name` | Local `logo_url` | MongoDB `_id` | Active in Umrah Board (`404`)? | Active in Group Tickets (`689`)? |
| :---: | :--- | :--- | :--- | :---: | :---: |
| `SV` | `Saudia` | `/uploads/airlines/SV.png` | `6a2525bf541777d9c53128b6` | **Yes (`239`: 192 `SV` + 47 full-name)** | **Yes** |
| `PK` | `Pakistan International Airlines` | `/uploads/airlines/PK.png` | `6a2525bf541777d9c5312883` | **Yes (`83`)** | **Yes** |
| `9P` | `Fly Jinnah` | `/uploads/airlines/9P.png` | `6a2534762c8f761a183b370d` | **Yes (`39`)** | **Yes** |
| `PA` | `Airblue` | `/uploads/airlines/PA.png` | `6a2525c0541777d9c5312990` | **Yes (`23`)** | **Yes** |
| `PF` | `AirSial` | `/uploads/airlines/PF.png` | `6a2525c0541777d9c5312962` | **Yes (`9`)** | **Yes** |
| `FZ` | `Flydubai` | `/uploads/airlines/FZ.png` | `6a2525c0541777d9c53129a8` | **Yes (`7`, all 1-Stop)** | **Yes** |
| `XY` | `Flynas` | `/uploads/airlines/XY.png` | `6a2525bf541777d9c531286e` | **Yes (`4`)** | **Yes** |
| `G9` | `Air Arabia` | `/uploads/airlines/G9.png` | `6a2525be541777d9c53126f3` | No | **Yes** |
| `OV` | `SalamAir` | `/uploads/airlines/OV.png` | `6a2525bf541777d9c53127b6` | No | **Yes** |
| `F3` | `Flyadeal` | `/uploads/airlines/F3.png` | `6a2534762c8f761a183b3716` | No | **Yes** |
| `EK` | `Emirates` | `/uploads/airlines/EK.png` | `6a2525bf541777d9c53127b3` | No | GDS only |
| `QR` | `Qatar Airways` | `/uploads/airlines/QR.png` | `6a2525bf541777d9c5312891` | No | GDS only |
| `EY` | `Etihad Airways` | `/uploads/airlines/EY.png` | `6a2525bf541777d9c53127b8` | No | GDS only |
| `GF` | `Gulf Air` | `/uploads/airlines/GF.png` | `6a2525bf541777d9c53127e3` | No | GDS only |
| `WY` | `Oman Air` | `/uploads/airlines/WY.png` | `6a2525bf541777d9c5312873` | No | GDS only |
| `ER` | `Serene Air` | `/uploads/airlines/ER.png` | `6a2525c0541777d9c5312a49` | No | GDS only |
| `J9` | `Jazeera Airways` | `/uploads/airlines/J9.png` | `6a2525bf541777d9c5312812` | No | GDS only |

---

## 4. Hardcoded Frontend Lookup Dictionaries (`index-1MepNEm2.js@440200`)

### 4.1 `dC` — All 34 City-to-IATA Aliases (`27` Distinct IATA Codes)

| IATA | Mapped Keys in `dC` | Region |
| :---: | :--- | :--- |
| `LHE`, `ISB`, `KHI`, `MUX`, `PEW`, `SKT`, `LYP`, `UET`, `GWD`, `SKZ`, `BHV` | `LAHORE`, `ISLAMABAD` + `RAWALPINDI`, `KARACHI`, `MULTAN`, `PESHAWAR`, `SIALKOT`, `FAISALABAD`, `QUETTA`, `GWADAR`, `SUKKUR`, `BAHAWALPUR` | Pakistan (`12` keys -> `11` IATA) |
| `JED`, `MED`, `RUH`, `DMM`, `TIF`, `GIZ`, `AHB`, `YNB` | `JEDDAH`, `MADINAH` + `MEDINAH` + `MEDINA` + `MADINA`, `RIYADH`, `DAMMAM`, `TAIF`, `GIZAN` + `JIZAN`, `ABHA`, `YANBU` | Saudi Arabia (`12` keys -> `8` IATA) |
| `DXB`, `SHJ`, `AUH`, `MCT`, `DOH`, `BAH`, `KWI`, `IST` | `DUBAI`, `SHARJAH`, `ABUDHABI` + `ABU DHABI`, `MUSCAT`, `DOHA`, `BAHRAIN` + `MANAMA`, `KUWAIT`, `ISTANBUL` | Gulf & Turkey (`10` keys -> `8` IATA) |

### 4.2 `uC` — All 48 Destination-to-Country Aliases (`10` Country Buckets)

| Country Bucket (`10`) | Mapped Lowercase Keys in `uC` (`48` Total) |
| :--- | :--- |
| **KSA** (`14`) | `jeddah`, `jed`, `riyadh`, `ruh`, `madinah`, `medina`, `med`, `makkah`, `mecca`, `mec`, `dammam`, `dmm`, `taif`, `tif` |
| **UAE** (`7`) | `dubai`, `dxb`, `abu dhabi`, `auh`, `sharjah`, `shj`, `ajman` |
| **UK** (`7`) | `london`, `lhr`, `manchester`, `man`, `birmingham`, `bhx`, `edinburgh` |
| **Oman** (`4`) | `muscat`, `mct`, `salalah`, `sll` |
| **Bahrain** (`3`) | `bahrain`, `bah`, `manama` |
| **Turkey** (`3`) | `istanbul`, `ist`, `ankara` |
| **Canada** (`3`) | `toronto`, `yyz`, `vancouver` |
| **Australia** (`3`) | `sydney`, `mel`, `melbourne` |
| **Qatar** (`2`) | `doha`, `doh` |
| **Malaysia** (`2`) | `kuala lumpur`, `kul` |

*(Exact sum: `14 + 7 + 7 + 4 + 3 + 3 + 3 + 3 + 2 + 2 = 48` keys -> `10` country buckets.)*

---

## 5. Upstream Portal Registry (`7` MongoDB Portal ObjectIds Observed Live)

| # | Upstream Portal Prefix (`portal_<24hex>`) | Flight Board (`404`) | Group Tickets (`689`) | Group Categories Observed | Confirmed / Fingerprinted Upstream Lineage |
| :-: | :--- | ---: | ---: | :--- | :--- |
| 1 | `portal_6a64a79de34569f29b78f454` | **141** | **254** | `UMRAH` (138), `KSA` (78), `UAE` (37), `ksa` (1) | Integer `group_price_detail_id` (`254/254`: `22314–28067`), numeric `tour_id` (`10954–12872`), full city-name sectors (`LAHORE-JEDDAH-LAHORE`), `6` `"PESHAWAR-DUBAI."` typos, `7` Flydubai 1-Stop Madinah flights. **2026-12-22 Live Cross-Match Negative Proof vs `travelsnetwork.pk`**: **`0 / 254` Group Ticket overlap** (`0` `tour_id`, `0` `group_price_detail_id`) — `travelsnetwork.pk` is Travel Network & Tours' 6-provider live GDS/NDC engine (zero Group Tickets), while sister domain `travelnetwork.pk` runs a separate auth DB (rejected `travelsnetwork.pk` creds) and links to defunct `404` Fern docs. See [`../travelsnetwork/README.md`](../travelsnetwork/README.md) & [`../travelsnetwork/10-exhaustive-catalog-census-and-edge-cases.md`](../travelsnetwork/10-exhaustive-catalog-census-and-edge-cases.md). |
| 2 | `portal_6a47f3cfcb7e30814815e0c8` | **84** | **210** | `GROUP` (210) | **CONFIRMED 100% SKYPASS (`skypass.pk`)** — `5/5` exact `ticket_id === group_id` (`12982`, `13496`, `14293`, `14362`, `14398`), `84/84` (`100.0%`) Umrah flights, `198/210` (`94.29%`) Group Tickets (`196` exact multi-leg, `196/198` exact baggage incl. `20+07 KG`, `198/198` exact meal; `12` unmatched sold out in 9h gap), **`0 PKR` median pass-through** (`157/198 = 79.3%` exact `0 PKR`; Umrah `80/84 = 95.2%` exact `0 PKR`), and monotonic 9h `var av = Number(N)` seat-scraping proof (`7->5`, `3->1`, `1->1`, `16->12`, `35->35`). See [`../skypass/README.md`](../skypass/README.md) & [`../skypass/10-exhaustive-catalog-census-and-edge-cases.md`](../skypass/10-exhaustive-catalog-census-and-edge-cases.md). |
| 3 | `portal_6a47f417cb7e30814815e0c9` | **67** | **69** | `GROUP` (69) | `seats_plus: true` (`63/69`), verbose baggage strings (`"OB 20 / IB 30 IN 02 PCS + 10 KG HAND CARRY"`), 4-digit `tour_id`. |
| 4 | `portal_6a47f347cb7e30814815e0c6` | **65** | **65** | `UMRAH GROUP` (65) | **CONFIRMED 100% UPSKY (`upsky.pk`)** — carries exact UpSky `fixid=3769` (expired `2026-12-18` Airblue `PKR 175k`), `fixid=3797` (inverted return date `2027-01-04 < 2027-01-15`), `fixid=3817`, and `child/infant > 0` (`175k`/`35k`) on `65/65` rows! |
| 5 | `portal_6a47f395cb7e30814815e0c7` | **47** | **44** | `UMRAH GROUP` (44) | All `SAUDI ARABIAN AIRLINES` (`47/47`), numeric-only flight numbers (`739/734`, `801/800`), `46 KG` baggage, `return_trip.airline_code: null` on `47/47`. |
| 6 | `portal_6a5f3dd5649a787125d1f92c` | **0** | **33** | `KSA ONEWAY` (30), `UAE` (3) | Exact `KSA ONEWAY`/`UAE` taxonomy matching `al-haider` (`alhaidertravel.pk`) feed seen on TFC Tours! |
| 7 | `portal_6a5f38a5649a787125d1f929` | **0** | **14** | `ONE WAY GROUP` (14) | Gulf one-way connecting flights (`MUX-SHJ-ELQ`, Air Arabia/SalamAir) with `child/infant > 0` on `14/14` rows. |
| **Total** | **`7` Upstream Portals (`5` Umrah + `2` Gulf-Only)** | **404** | **689** | `398` `umrah_seat: true` + `291` `false` | **0** native SAER-owned flight blocks observed! |

---

## 6. Direct-Agency KYC Documents (7), Bank Accounts (3), Guides (7) & Discount/Pixel Registries

### 6.1 Direct-Agency KYC `doc_types` (`GET /api/agency-direct/me`)
| Code | Label | Required? | Portal Hint |
| :--- | :--- | :---: | :--- |
| `dts_licence` | `DTS licence` | **Yes** | `Valid DTS licence, every line readable` |
| `cnic_front` | `CNIC front` | **Yes** | `Owner's CNIC, front side` |
| `cnic_back` | `CNIC back` | **Yes** | `Owner's CNIC, back side` |
| `visiting_card` | `Business card` | **Yes** | `Your agency's business card` |
| `letterhead_agreement` | `Agreement on letterhead` | **Yes** | `Signed and stamped by your company` |
| `registration_certificate` | `Registration certificate` | No | *(optional)* |
| `other` | `Other document` | No | *(optional, custom label)* |

### 6.2 SAER Organization Bank Accounts (`GET /api/bank-accounts/?include_system=true`)
| `_id` | `bank_name` | `account_title` | `status` | `is_active` | Account / IBAN |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `6b161d4e480705e7f4847891` | `UBL (united Bank)` | `SAER KARO TRAVEL & TOUR SMC PVT LTD` | **`Active`** | `true` | `<REDACTED>` |
| `6a65eb1ff9f3490ceba35e32` | `FAYSAL BANK` | `SAER KARO TRAVEL AND TOURS SMC PVT LTD.` | `Inactive` | `true` *(trap!)* | `<REDACTED>` |
| `6a9026af85dbb3b12d3d7422` | `Faysal bank` | `Saer.pk` | `Inactive` | `true` *(trap!)* | `<REDACTED>` |

### 6.3 All 7 Active Agency Training Guides (`GET /api/agency-guides/my`)
| `sort_order` | `_id` | `topic` | `title` | `audience` | Duration |
| :-: | :--- | :--- | :--- | :---: | ---: |
| `1` | `6aef95d9fc8d424697d2ffb1` | `start` | `Welcome to the SAER.PK agent portal` | `full` | `78.3s` |
| `2` | `6aef95eafc8d424697d2ffb4` | `group_tickets` | `How to book and confirm a group ticket` | `full` | `142.0s` |
| `3` | `6aef95fcfc8d424697d2ffb7` | `payments` | `Add a bank account, upload a bank slip and read your ledger` | `all` | `134.5s` |
| `4` | `6aef9613fc8d424697d2ffba` | `umrah` | `How to book Umrah from All flights` | `full` | `231.7s` |
| `5` | `6afb5ba870bf9e98be6da005` | `umrah` | `How to book Custom Umrah` | `full` | `275.0s` |
| `6` | `6aef961dfc8d424697d2ffbd` | `start` | `Your logo, profile and markup` | `full` | `130.8s` |
| `7` | `6aef962afc8d424697d2ffe1` | `bookings` | `Download tickets, invoices, vouchers and statements` | `full` | `114.5s` |

### 6.4 Active Agency Discount Group (`GET /api/discounts/6b26e22d5fda651e281e9a1f`)
- **Name**: `NEW AGENCIES DISCOUNT` (`is_active: true`, updated `2026-12-20T01:21:24+05:00`)
- **Ticket Discount**: `0` (`fixed`)
- **Umrah Package Discount**: Adult **`16,000 PKR`** (`fixed`), Child With Bed **`16,000 PKR`**, Child Without Bed **`16,000 PKR`**, Infant **`0 PKR`**, `hotel_discounts: []`.

### 6.5 Agency Portal RBAC Permission Taxonomy (`21` Granted Live / `42` Referenced Total)
- **Granted in Live JWT (`21`)**: `agency.umrah_packages.view`, `agency.umrah_board.view`, `agency.umrah_without_flight.view`, `agency.umrah_booking.view`, `agency.umrah_pay.view`, `agency.history_umrah.view`, `agency.umrah_invoice.view`, `agency.umrah_voucher.view`, `agency.group_tickets.view`, `agency.group_history.view`, `agency.group_remake.view`, `agency.group_cancel.view`, `agency.group_invoice.view`, `agency.group_ticket.view`, `agency.deposits.view`, `agency.deposits.add`, `agency.bank_accounts.view`, `agency.bank_accounts.add`, `agency.bank_accounts.update`, `agency.ledger.view`, `agency.wallet.view`.
- **Ungranted / Feature-Gated in Bundle (`21` additional permission domains)**: `agency.bank_accounts.delete`, `agency.umrah_with_flight`, `agency.pay_public`, `agency.paid_public`, and `17` GDS flight keys (`agency.flight_{search,booking,pay,issue,issue_direct,issue_offline,cancel,void,refund,reissue,reprice,history,view_booking,eticket,invoice,baggage,seats}`).
