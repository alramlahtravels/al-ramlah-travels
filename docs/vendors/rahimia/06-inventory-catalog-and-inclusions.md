# 06 — Inventory Catalog & Inclusions Forensics

## 1. Live Inventory Snapshot Summary

Captured from `GET /UMR/GetUmrGroupViewData` (`548,547` bytes) and `GET /TIK/GetTicketGroupViewData` (`[]`):

| Metric | Live Verified Count |
|---|---:|
| **Active Umrah Package Rows (`PackageCode` `UP-*`)** | **305** (`Active: true`, `DisableForCustomer: false` on all 305) |
| **Distinct Flight Departure Batches (`GroupCode` `UG-*`)** | **108** (`UG-100908`..`UG-101127`, **23** flight schedule patterns) |
| **Aggregate Group Seat Capacity** | **3,577** total · **431 -> 440** reserved · **3,146 -> 3,137** available *(+9 live seat bookings observed on `UP-101527` between Pass 1 & Pass 2!)* |
| **Departure Date Window** | `2026-12-25` PKT (`2026-12-24T19:00Z`) through `2027-02-27` PKT (winter peak + early Ramadan 1448 AH; note **1 vendor return-date typo** on `UP-101570`: `20N` departing `2027-02-02` with `ArrivalDate: 2027-03-22` = 48 days!) |
| **Currency** | `PKR` (305 / 305) |
| **Standalone Ticket Groups (`/TIK/*`)** | **0** active rows (`[]` local, `[]` federated) |
| **Federated Partner Umrah Groups (`/UMR/GetUmrAPIData`)** | **0** active partners (`[]`) |

---

## 2. Airline, Gateway Sector & Duration Breakdown

### 2.1 By Airline
| `AirlineID` | `Airline` Name | Package Rows | Share | Typical Flights Observed |
|---|---|---:|---:|---|
| `SV` | `SV-Saudi Arabian Airlines` | **224** | 73.4% | `SV735/SV738` (LHE), `SV739/SV734` (LHE), `SV733/SV732` (LHE), `SV727/SV722` (ISB) |
| `9P` | `9P-FLY-JINNAH` | **81** | 26.6% | `9P586/9P587` (LHE) |

### 2.2 By Gateway Sector
| `SectorFrom -> SectorTo` | Package Rows | Share |
|---|---:|---:|
| `LHE-JED` (Lahore -> Jeddah) | **260** | 85.2% |
| `ISB-JED` (Islamabad -> Jeddah) | **35** | 11.5% |
| `MUX-JED` (Multan -> Jeddah) | **6** | 2.0% |
| `KHI-JED` (Karachi -> Jeddah) | **4** | 1.3% |

*(Every single live flight enters Jeddah `JED`, matching Al Ramlah's Makkah-first `JED` entry rule!)*

### 2.3 By Duration & Night Split
| Total Nights (`Nights`) | Split (`MakkahNights` + `MedinahNights`) | Package Rows |
|---|---|---:|
| **20 Nights** (~21 Days) | `12M + 8Md` | **279** |
| **14 Nights** (~15 Days) | `8M + 6Md` | **15** |
| **19 Nights** (~20 Days) | `11M + 8Md` | **9** |
| **14 Nights** (~15 Days) | `6M + 8Md` | **1** |
| **21 Nights** (~22 Days) | `13M + 8Md` | **1** |

---

## 3. Complete Hotel Catalog (All 12 Live Hotels)

**Critical Data-Quality Finding**:
- `MakkahHotelDistance`, `MedinahHotelDistance`, `MakkahHotelThumbnail`, and `MedinahHotelThumbnail` are **empty strings (`""`) on 305 / 305 rows (100%)**.
- `Latitude` and `Longitude` are **`0` (`0.00`) on 304 / 305 rows** and **`null` on 1 / 305 row** (`UP-101365` — `VOCO HOTEL` + `NUSK AL MADINAH`), meaning **0 / 305 rows carry geographic coordinates**.
- **`GET /UMR/GetHotelPictures?hotelOid={Oid}` was probed live across all 12 / 12 distinct `HotelOid`s in Pass 2 — 12 / 12 returned `200 OK []`**.
- Distance and shuttle/or-similar indicators are embedded directly inside the hotel name strings and MUST be parsed during sync. (On Rahimia's sibling public WordPress site `https://rahimiagroup.com/makkah-hotels/` [`36` cards] and `/madinah-hotels/` [`36` cards], Rahimia showcases indicative per-bed nightly **SAR** rates — plus **45 real hosted hotel images** hidden inside Elementor's external stylesheet assets `wp-content/uploads/elementor/css/post-497.css` [`12` Makkah images] and `post-538.css` [`33` Madinah images], covering **9 of the 12 active Umrah feed hotels** whose CRM `GetHotelPictures` returned `[]`: `Anwar Al Rayan` 125 SAR/rm [`anwar-rayan.webp`], `Al Juhani Ajyad` 170 SAR/rm [`juhani-ajyad.webp`], `Emaar Al Khair` 180 SAR/rm [`emarulkhair.jpeg`], `Mather Al Jewar` 225 SAR/rm [`mather-al-jewar.webp`], `Voco` [no photo], `Manazil Al Marhjaan` 130 SAR/rm [`Manazil-Al-Marjan-Al-madinah-hotel.jpg`], `Diyar Safa` 160 SAR/rm [`diyare-safa-.jpeg`], `Nozol Al Falah` 190 SAR/rm [`nozul-flah.jpeg`], `Alkeram Aljadid` 210 SAR/rm [`karam.webp`], and `Arjwan Al Madinah` 270 SAR/rm [`arjwaan-rose.jpg`]; `0` Google Maps links exist on either WordPress page.)

### 3.1 Makkah Hotels (6 Distinct)
| Raw Vendor Hotel Name | Package Count | Parsed Distance | Access Type | Or-Similar / Tier Note |
|---|---:|---|---|---|
| `EMAAR AL KHAIR GOLDEN HOTEL MAKKAH (800 METER)` | 108 | `800 m` | Walking | Economy / Standard |
| `ANWAR AL RAYAN MAKKAH (1200 METER)` | 104 | `1,200 m` | Walking (long) | Economy |
| `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` | 61 | `null` (Shuttle) | **Shuttle** | Explicit `SHUTTLE` keyword |
| `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)` | 27 | `500–550 m` | Walking | Dual-hotel `orSimilar: true` |
| `MATHAR AL JEWAR MAKKAH (500-550 METER)` | 4 | `500–550 m` | Walking | Mid-range |
| `VOCO HOTEL` | 1 | `null` | Walking/5-Star | 5-Star IHG (`Sharing = 0` — Quad/Triple/Double only) |

### 3.2 Madinah Hotels (6 Distinct)
| Raw Vendor Hotel Name | Package Count | Parsed Distance | Access Type | Or-Similar / Tier Note |
|---|---:|---|---|---|
| `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` | 120 | `1,000 m` | Walking | Economy |
| `DIYAR SAFA MADINA (700-750 METER)` | 106 | `700–750 m` | Walking | Economy / Standard |
| `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` | 72 | `500–600 m` | Walking | Dual-hotel `orSimilar: true` |
| `ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)` | 4 | `250–300 m` | Walking (Markazia) | Explicit `/SIMILER` -> `orSimilar: true` |
| `ALKERAM ALJADID / ALKIRAM ALFIDI (350-400 METER)` | 2 | `350–400 m` | Walking | Dual-hotel `orSimilar: true` |
| `NUSK AL MADINAH` | 1 | `null` | Walking/5-Star | Paired with `VOCO HOTEL` on `UP-101365` |


### 3.3 Sibling Public Showcase Catalog (`https://rahimiagroup.com/makkah-hotels/` & `/madinah-hotels/` — All `72` Cards & `45` Elementor CSS Photos)

Even though `rahimiagroup.pk`'s CRM `/UMR/GetHotelPictures` returns `[]` on `12/12` active hotels, Rahimia's WordPress showcase publishes **`36` Makkah cards + `36` Madinah cards (`72` total)** with indicative nightly **SAR** bed tiers and **`45` hosted hotel images** embedded inside Elementor's external stylesheets (`wp-content/uploads/elementor/css/post-497.css` [`12` Makkah photos] and `post-538.css` [`33` Madinah photos]; `0` Google Maps links). *(Note: On economy cards, `Rooms` equals the full-room nightly SAR rate `Sharing × 5`; on several 5-star Makkah rows such as Fairmont `1,662`, Voco `4,321`, and Kiswah Tower `5,578`, the content editor entered the building's physical room inventory count.)*

| # | City | Showcase Hotel Name | Sharing (SAR) | Quad (SAR) | Triple (SAR) | Double (SAR) | `Rooms` Field | Hosted Elementor CSS Image Asset |
| :-: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| 1 | Makkah | `Keyan Al Dana` | 15 | 19 | 25 | 38 | 75 | `/wp-content/uploads/2026/07/keyanaldana.jpeg` |
| 2 | Makkah | `Anwar Al Rayan` | 25 | 31 | 42 | 63 | 125 | `/wp-content/uploads/2026/07/anwar-rayan.webp` |
| 3 | Makkah | `Al Masar Ajyad` | 33 | 41 | 55 | 83 | 165 | `/wp-content/uploads/2026/07/al-masar.jpg` |
| 4 | Makkah | `Al Juhani Ajyad` | 34 | 43 | 57 | 85 | 170 | `/wp-content/uploads/2026/07/juhani-ajyad.webp` |
| 5 | Makkah | `Emaar Al Khair` | 36 | 45 | 60 | 90 | 180 | `/wp-content/uploads/2026/07/emarulkhair.jpeg` |
| 6 | Makkah | `Mather Al Jewar` | 45 | 56 | 75 | 113 | 225 | `/wp-content/uploads/2026/07/mather-al-jewar.webp` |
| 7 | Makkah | `FAIRMONT CLOCK TOWER` | 135 | 165 | 195 | 255 | 1,662 | `/wp-content/uploads/2026/07/clock-tower.jpg` |
| 8 | Makkah | `DAR AL TAWHID I.C.` | 145 | 175 | 205 | 275 | 600 | `/wp-content/uploads/2026/07/dar-ul-tawheed.jpg` |
| 9 | Makkah | `Hilton Suites Makkah` | 45 | 56 | 75 | 113 | 225 | `/wp-content/uploads/2026/07/hilton-suites.jpg` |
| 10 | Makkah | `SWISSOTEL` | 140 | 170 | 200 | 265 | 1487 | `/wp-content/uploads/2026/07/eiman-royal.jpeg` |
| 11 | Makkah | `SWISS AL MAQAM` | 138 | 168 | 198 | 260 | 1624 | `/wp-content/uploads/2026/07/clock-tower.jpg` |
| 12 | Makkah | `ANJUM HOTEL` | 45 | 56 | 75 | 113 | 225 | `/wp-content/uploads/2026/07/anjum-hotel.jpeg` |
| 13 | Makkah | `HYATT REGENCY MAKKAH` | 142 | 172 | 202 | 270 | 656 | *(none)* |
| 14 | Makkah | `ELAF KINDA` | 125 | 155 | 185 | 245 | 240 | *(none)* |
| 15 | Makkah | `DOUBLE TREE` | 120 | 150 | 180 | 240 | 676 | *(none)* |
| 16 | Makkah | `HILTON CONVENTION MAKKAH` | 128 | 158 | 188 | 248 | 764 | *(none)* |
| 17 | Makkah | `Marriott` | 125 | 145 | 175 | 235 | 426 | *(none)* |
| 18 | Makkah | `Tilal` | 105 | 135 | 165 | 225 | 304 | *(none)* |
| 19 | Makkah | `Sheraton` | 118 | 148 | 178 | 238 | 412 | *(none)* |
| 20 | Makkah | `Jumeirah jable omar` | 155 | 185 | 215 | 285 | 1,121 | *(none)* |
| 21 | Makkah | `Voco` | 110 | 140 | 170 | 230 | 4,321 | *(none)* |
| 22 | Makkah | `Le meridien` | 122 | 152 | 182 | 242 | 255 | *(none)* |
| 23 | Makkah | `Holiday Inn` | 95 | 125 | 155 | 215 | 1,238 | *(none)* |
| 24 | Makkah | `Safwa tower` | 145 | 175 | 205 | 270 | 471 | *(none)* |
| 25 | Makkah | `M millenium` | 98 | 128 | 158 | 220 | 255 | *(none)* |
| 26 | Makkah | `Kiswah tower` | 90 | 120 | 150 | 210 | 5,578 | *(none)* |
| 27 | Makkah | `Makarem ajyad` | 118 | 148 | 178 | 238 | 411 | *(none)* |
| 28 | Makkah | `Mashayer` | 85 | 115 | 145 | 205 | 1,638 | *(none)* |
| 29 | Makkah | `Maysan Al Mashayer` | 88 | 118 | 148 | 208 | 1,280 | *(none)* |
| 30 | Makkah | `Royal majestic` | 92 | 122 | 158 | 212 | 785 | *(none)* |
| 31 | Makkah | `Nada ajyad` | 82 | 112 | 142 | 202 | 240 | *(none)* |
| 32 | Makkah | `Elaf ajyad` | 100 | 130 | 160 | 220 | 335 | *(none)* |
| 33 | Makkah | `Massa grand` | 90 | 120 | 150 | 210 | 614 | *(none)* |
| 34 | Makkah | `Ramada dar ul fayzeen` | 88 | 118 | 148 | 208 | 608 | *(none)* |
| 35 | Makkah | `Romence ajyad` | 84 | 114 | 144 | 204 | 286 | *(none)* |
| 36 | Makkah | `Emaar andalusia` | 86 | 116 | 146 | 206 | 310 | *(none)* |
| 37 | Madinah | `Manazil Al Mahjaan Al Madina` | 26 | 33 | 43 | 65 | 130 | `/wp-content/uploads/2026/07/Manazil-Al-Marjan-Al-madinah-hotel.jpg` |
| 38 | Madinah | `Rahimia Al Palace` | 30 | 38 | 50 | 75 | 150 | `/wp-content/uploads/2026/07/rahimia-.jpg` |
| 39 | Madinah | `Diyar Safa` | 32 | 40 | 53 | 80 | 160 | `/wp-content/uploads/2026/07/diyare-safa-.jpeg` |
| 40 | Madinah | `Zahra Taiba 6` | 36 | 45 | 60 | 90 | 180 | `/wp-content/uploads/2026/07/zahra-taiba.webp` |
| 41 | Madinah | `Nozol Al Falah Hotel` | 38 | 48 | 63 | 95 | 190 | `/wp-content/uploads/2026/07/nozul-flah.jpeg` |
| 42 | Madinah | `Alkeram Aljadid` | 42 | 53 | 70 | 105 | 210 | `/wp-content/uploads/2026/07/karam.webp` |
| 43 | Madinah | `Arjwan Al Madinah` | 54 | 68 | 90 | 135 | 270 | `/wp-content/uploads/2026/07/arjwaan-rose.jpg` |
| 44 | Madinah | `Biltmore` | 55 | 70 | 85 | 120 | 240 | `/wp-content/uploads/2026/07/bitmore.webp` |
| 45 | Madinah | `Dar Al Taqwa` | 58 | 72 | 88 | 125 | 250 | `/wp-content/uploads/2026/07/dar-ul-taqwa.jpg` |
| 46 | Madinah | `Dar Al Iman Intercontinental` | 62 | 78 | 95 | 135 | 270 | `/wp-content/uploads/2026/07/daruleiman-intercontinental.jpeg` |
| 47 | Madinah | `Dallah Taiba` | 60 | 75 | 92 | 130 | 260 | `/wp-content/uploads/2026/07/dallah-taiba.webp` |
| 48 | Madinah | `Dar Al Eiman Al Haram` | 56 | 71 | 87 | 122 | 245 | `/wp-content/uploads/2026/07/dar-ul-eiman-al-haram.webp` |
| 49 | Madinah | `Hilton Madina` | 65 | 80 | 98 | 140 | 280 | `/wp-content/uploads/2026/07/hilton-madinah.png` |
| 50 | Madinah | `Sofitel Shahd Al Madinah Hotel` | 68 | 84 | 102 | 145 | 290 | `/wp-content/uploads/2026/07/sofitel-shahid-al-madina.jpg` |
| 51 | Madinah | `Maden Hotel` | 64 | 79 | 96 | 138 | 275 | `/wp-content/uploads/2026/07/maden.webp` |
| 52 | Madinah | `Dar Al Hijra Hotel` | 61 | 76 | 94 | 132 | 265 | `/wp-content/uploads/2026/07/dar-ul-hijra.jpg` |
| 53 | Madinah | `Anwar Al Madina` | 66 | 82 | 100 | 142 | 285 | `/wp-content/uploads/2026/07/anwar-al-madinah.webp` |
| 54 | Madinah | `Elaf Taiba` | 54 | 69 | 85 | 120 | 240 | `/wp-content/uploads/2026/07/Elaf-Taiba.webp` |
| 55 | Madinah | `Aqeeq al Madina` | 67 | 83 | 101 | 144 | 288 | `/wp-content/uploads/2026/07/al-aqeeqa.webp` |
| 56 | Madinah | `Frontel Harithia` | 57 | 73 | 89 | 126 | 252 | `/wp-content/uploads/2026/07/fontal.webp` |
| 57 | Madinah | `Emar Royal` | 59 | 74 | 91 | 128 | 255 | `/wp-content/uploads/2026/07/emaar-royl.webp` |
| 58 | Madinah | `Saja Al Madina` | 53 | 68 | 84 | 118 | 236 | `/wp-content/uploads/2026/07/saja.webp` |
| 59 | Madinah | `Pullman zam Zam Madina` | 69 | 86 | 104 | 148 | 295 | `/wp-content/uploads/2026/07/pullman.webp` |
| 60 | Madinah | `Millenium Taiba` | 63 | 77 | 95 | 134 | 268 | `/wp-content/uploads/2026/07/Millenium-Taiba.jpg` |
| 61 | Madinah | `Crown Plaza` | 64 | 79 | 97 | 138 | 276 | `/wp-content/uploads/2026/07/crown-plaza.jpg` |
| 62 | Madinah | `Jayden Hotel` | 55 | 70 | 86 | 121 | 242 | `/wp-content/uploads/2026/07/jayden-hotel.webp` |
| 63 | Madinah | `Valley Madina` | 52 | 67 | 82 | 116 | 232 | `/wp-content/uploads/2026/07/valley-madinah.jpg` |
| 64 | Madinah | `Novotel` | 56 | 72 | 88 | 124 | 248 | `/wp-content/uploads/2026/07/novotal.webp` |
| 65 | Madinah | `Ritz Al Madina` | 61 | 76 | 93 | 131 | 262 | `/wp-content/uploads/2026/07/ritz-hotel.jpg` |
| 66 | Madinah | `Grand Plaza Badar Al Maqam` | 54 | 69 | 85 | 119 | 238 | `/wp-content/uploads/2026/07/grand-plaza.jpg` |
| 67 | Madinah | `Grand Plaza Al Madina` | 54 | 69 | 85 | 119 | 238 | `/wp-content/uploads/2026/07/gand-plaza.jpg` |
| 68 | Madinah | `Golden Tulip zahbi` | 58 | 74 | 90 | 126 | 220 | `/wp-content/uploads/2026/07/golden-tulip.jpg` |
| 69 | Madinah | `Waqf Othman` | 60 | 76 | 92 | 128 | 250 | `/wp-content/uploads/2026/07/Waqf-Othman.jpg` |
| 70 | Madinah | `Safwat Al Madina` | 55 | 75 | 91 | 124 | 240 | *(none)* |
| 71 | Madinah | `Odst Al Madinah Hotel` | 58 | 78 | 94 | 130 | 700 | *(none)* |
| 72 | Madinah | `Zowar International Hotel` | 60 | 78 | 96 | 132 | 280 | *(none)* |

---

## 4. Explicit vs. Hidden / Unverified Inclusions Matrix

A strict forensic check across all 305 JSON rows, `/UMR/Register`, `/CRM/Notice.aspx`, and `PackageCalculator.aspx` establishes **exact inclusion ground truth**:

| Inclusion Item | Declared in API JSON? | Live Portal Evidence | Sync Mapping Rule for Al Ramlah |
|---|---|---|---|
| **Return Air Ticket** | **Yes (Explicit)** | Every row carries `AirlineID`, `DepartureFligntNo`, `ArrivalFligntNo`, `DepartureSectorFrom/To`, `ArrivalSectorFrom/To`, ETD/ETA | `packageMode: "with_flight"` |
| **Makkah & Madinah Hotels** | **Yes (Explicit)** | Every row carries `MakkahHotel`, `MedinahHotel`, `MakkahNights`, `MedinahNights`, room tier prices (`Sharing`, `QuadRoom`, `TripleRoom`, `DoubleRoom`) | Map both hotels + parse embedded meters & `SHUTTLE` / `/` `orSimilar` |
| **Umrah Visa** | **Implicit (Standard B2B Group)** | Not a boolean field in `UmrGroupViewDto` (`TermsAndConditions` is `""` on 305/305 rows), but Pakistan fixed Umrah Group packages (`UG-*`) always bundle Umrah e-Visa + medical insurance | Default `includesVisa: true` (verify on first Rahimia flyer/invoice) |
| **KSA Ground Transport (Bus)** | **Implicit (Standard B2B Group)** | Not a boolean field in `UmrGroupViewDto`; CRM voucher system defaults to `Economy By Bus` across 6 Saudi transporters (`FLY MODERAN`, `SHAHID`, `MAROOF`, `SADEEM`, etc.) | Default `includesTransport: true` |
| **Makkah & Madinah Ziyarat** | **NOT DECLARED IN B2B API** | Zero mention in `UmrGroupViewDto` (`TermsAndConditions: ""` on 305/305) or `/UMR/Register`; in `PackageCalculator.aspx`, Ziyarat is modeled as **two separate optional checkboxes** (`chkZiaratMak`, `chkZiaratMad` -> `ZiaratCharges`). *(Note: Rahimia's public brochure `rahimiagroup.com/umrah/` advertises "Premium All-Inclusive Umrah Packages covering Visa, Flights, Hotels, Transport, and Ziyarat", but B2B group stock does not declare it in JSON.)* | **Set `includesZiyarat: false`** until Rahimia explicitly confirms complimentary Ziyarat on B2B group flyers! |
| **Meals (Breakfast / Half / Full Board)** | **NOT DECLARED** | Zero meal field in `UmrGroupViewDto` (`AccomodationVoucher.aspx` defaults to `0 = R/O` Room Only) | Treat as **Room Only**; never claim free meals |
| **Checked Baggage** | **Sparse (6 / 305 rows = 2%)** | Only 6 `9P-FLY-JINNAH` rows (`UG-100969` & `UG-101093`) specify `DepartureBaggage: "20 KG"` / `"20KG"` and `ArrivalBaggage: "30 KG"` / `"30KG"`. Remaining 299 rows (`SV` + `9P`) are empty `""`. `/UMR/Register` adds an `AdditionalBaggage` paid-add-on checkbox. | Pass exact `DepartureBaggage` / `ArrivalBaggage` when populated; otherwise `null` (do **not** fabricate `23/46 KG`!) |
| **Zamzam Water (5L)** | **NOT DECLARED** | Never mentioned in API, Register, or Notice | Do **not** claim in `giftedInclusions` |
| **Hotel Shuttle Service** | **Name-Encoded (61 / 305 rows)** | Encoded directly in `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` | Parse `/shuttle/i` -> `makkahHotel.isShuttle = true` |
| **Travel / Medical Insurance** | **Implicit in Saudi Umrah Visa** | Not separately itemized | Covered under Saudi Umrah e-Visa if visa included |
| **Room Tiers (`Quint` / `Six Bed`)** | **Absent in Group DTO** | Exists in `/UMR/GetRoomTypes` (`Quint Bed`, `Six Bed`) but **not** returned by `/UMR/GetUmrGroupViewData` | Map `trueNetPkr.quint = null` |

---

## 5. Embedded CRM Master Reference Catalogs & Full Data Dictionary Cross-Links

Every single embedded CRM master catalog and `UmrGroupViewDto` distribution has been extracted 100% verbatim in Pass 2:
- **[09-master-reference-catalogs.md](./09-master-reference-catalogs.md)** — Full tables for all **16 Saudi IATA/Shirkas**, **13 Saudi Visa Companies (UOs)**, **4 Package Tiers**, **6 Room Types**, **9 Room Views**, **6 Meal Plans**, **47 Calculator + 14 Voucher Transport Routes**, **15+1 Transport Vehicle Classes**, **6 KSA Ground Transporters**, **95 Makkah Hotels (67 unique GUIDs)**, **94 Madinah Hotels (66 unique GUIDs)**, **138 KSA Report Hotels**, **125 Airlines**, **70 Airports**, **17 Mahram Relations**, and **2 Gender GUIDs**.
- **[10-umrah-feed-data-dictionary-and-diff.md](./10-umrah-feed-data-dictionary-and-diff.md)** — Full **67-property field-by-field dictionary**, quartile distributions, all **23 flight schedule patterns**, all **11 `*998` price rows**, all **7 `GroupTitle != ShortDescription` rows**, **51 active reserved-seat groups**, and the **1:1 MVC-vs-WebAPI diff**.
