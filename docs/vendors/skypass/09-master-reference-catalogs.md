# 09 — Verbatim Master Reference Catalogs (`skypass.pk` + Separate `skypassair.com`)

> **Purpose**: Single-source verbatim extraction of every lookup table, carrier ID, sector code, group category, hotel catalog, 15-tier pairing matrix, corporate bank account, office identity, and `dompdf 2.0.3` flyer layout captured offline from `scratch/skypass-audit/`. Zero live secrets, account numbers, IBANs, or PNRs appear in this document.

---

## 1. Engine A — All 10 Group Ticket Airlines (Verbatim DB Metadata from `airlines_list`)

Extracted verbatim from `POST /agents/filter-groups` JSON `airlines_list[]` objects combined with `skypass-inventory-parsed.json`:

| DB `id` | Verbatim `name` | IATA (`order`) | Slug (`airlineSlug`) | Logo File (`/uploads/airline_images/`) | Raw Rows | Unique Flights | Active Sectors Operated |
| :---: | :--- | :---: | :--- | :--- | ---: | ---: | :--- |
| `1` | `Saudi Airline` | `SV` | `saudi-airline` | `1703053184.png` | 29 | 29 | `ISB-JED`, `ISB-JED-ISB`, `LHE-JED-LHE`, `MUX-JED-MUX` |
| `7` | `Air Arabia` | `G9` | `air-arabia` | `1702383504.png` | 10 | 10 | `ISB-RKT`, `PEW-RKT`, `PEW-SHJ` |
| `8` | `Air Sial` | `PF` | `air-sial` | `1702383533.png` | 63 | 63 | `ISB-DMM`, `ISB-DXB`, `ISB-JED-ISB`, `ISB-MCT`, `LHE-DMM`, `LHE-DXB`, `LHE-JED-LHE`, `LHE-MCT`, `SKT-MCT` |
| `10` | `Fly Jinnah` | `9P` | `fly-jinnah` | `1702383592.png` | 44 | 43 | `ISB-BAH`, `ISB-DMM`, `ISB-JED-ISB`, `ISB-RUH`, `ISB-SHJ`, `LHE-DMM`, `LHE-JED-LHE` |
| `12` | `Flydubai` | `FZ` | `flydubai` | `1702383607.png` | 5 | 5 | `SKT-DXB-DMM`, `SKT-DXB-ELQ` |
| `22` | `Flynas` | `XY` | `flynas` | `1702383618.png` | 15 | 15 | `ISB-DMM`, `ISB-RUH`, `LHE-DMM`, `LHE-RUH` |
| `24` | `Pakistan International Airlines` | `PK` | `pakistan-international-airlines` | `1702383856.png` | 36 | 35 | `ISB-JED-ISB`, `LHE-JED-LHE`, `LYP-JED-LYP`, `SKT-DXB`, `SKT-JED-SKT` |
| `26` | `Salam Air` | `OV` | `salam-air` | `1726314044.png` | 12 | 12 | `ISB-MCT`, `ISB-MCT-JED`, `ISB-MCT-RUH`, `PEW-MCT-JED` |
| `27` | `FLYADEAL` | `F3` | `flyadeal` | `1757582448.jpg` | 11 | 11 | `ISB-RUH`, `LHE-RUH`, `PEW-RUH` |
| `28` | `Riyadh Air` | `RX` | `riyadh-air` | `1786948974.png` | 13 | 13 | `ISB-RUH`, `LHE-RUH` |

---

## 2. Engine A — All 7 Group Categories (`top_filters`)

| # | `top_filters` Value | JSON Echo (`top_filters[]`) | Raw Rows | Unique Flights | Status |
| :-: | :--- | :--- | ---: | ---: | :--- |
| 1 | `Umrah` | `["Umrah"]` | 96 | 95 | Active (Round-trip KSA Umrah) |
| 2 | `KSA-One-Way` | `["KSA","One","Way"]` | 83 | 82 | Active (Direct + 1-stop KSA) |
| 3 | `UAE-One-Way` | `["UAE","One","Way"]` | 36 | 36 | Active (Direct UAE) |
| 4 | `OM-One-Way` | `["OM","One","Way"]` | 18 | 18 | Active (Direct Oman) |
| 5 | `BAH-One-Way` | `["BAH","One","Way"]` | 5 | 5 | Active (Direct Bahrain) |
| 6 | `QATAR-One-Way` | `["QATAR","One","Way"]` | 0 | 0 | Empty (`0` live rows) |
| 7 | `UK-One-Way` | `["UK","One","Way"]` | 0 | 0 | Empty (`0` live rows) |

*(Default initial page load `GET /agents/book-group-tickets` corresponds to radio option `All`, returning `237` rows at `18:07:15Z`.)*

---

## 3. Engine A — Complete 27-Sector Master Catalog (`236` Unique Flights)

| # | Sector (`sectorGroup`) | Category | Trip Type | Legs | Flights | Min PKR | Median PKR | Max PKR | Operating Airlines |
| :-: | :--- | :--- | :--- | :---: | ---: | ---: | ---: | ---: | :--- |
| 1 | `ISB-JED-ISB` | `Umrah` | Round-trip | 2 | 43 | 176,000 | 180,000 | 188,000 | `PF`, `9P`, `PK`, `SV` |
| 2 | `LHE-JED-LHE` | `Umrah` | Round-trip | 2 | 41 | 172,000 | 180,000 | 184,000 | `PF`, `9P`, `PK`, `SV` |
| 3 | `LHE-DMM` | `KSA-One-Way` | One-way | 1 | 17 | 62,000 | 92,000 | 94,000 | `PF`, `9P`, `XY` |
| 4 | `ISB-RUH` | `KSA-One-Way` | One-way | 1 | 16 | 94,000 | 96,000 | 96,000 | `9P`, `F3`, `XY`, `RX` |
| 5 | `LHE-RUH` | `KSA-One-Way` | One-way | 1 | 15 | 90,000 | 96,000 | 98,000 | `F3`, `XY`, `RX` |
| 6 | `ISB-DMM` | `KSA-One-Way` | One-way | 1 | 14 | 74,000 | 92,000 | 96,000 | `PF`, `9P`, `XY` |
| 7 | `ISB-DXB` | `UAE-One-Way` | One-way | 1 | 9 | 66,000 | 70,000 | 78,000 | `PF` |
| 8 | `ISB-SHJ` | `UAE-One-Way` | One-way | 1 | 8 | 48,000 | 56,000 | 66,000 | `9P` |
| 9 | `LHE-DXB` | `UAE-One-Way` | One-way | 1 | 7 | 60,000 | 72,000 | 72,000 | `PF` |
| 10 | `ISB-MCT` | `OM-One-Way` | One-way | 1 | 7 | 70,000 | 76,000 | 76,000 | `PF`, `OV` |
| 11 | `LHE-MCT` | `OM-One-Way` | One-way | 1 | 7 | 76,000 | 76,000 | 76,000 | `PF` |
| 12 | `MUX-JED-MUX` | `Umrah` | Round-trip | 2 | 6 | 182,000 | 182,000 | 184,000 | `SV` |
| 13 | `PEW-SHJ` | `UAE-One-Way` | One-way | 1 | 5 | 44,000 | 58,000 | 62,000 | `G9` |
| 14 | `ISB-BAH` | `BAH-One-Way` | One-way | 1 | 5 | 78,000 | 95,000 | 98,000 | `9P` |
| 15 | `ISB-MCT-JED` | `KSA-One-Way` | One-way (1-stop) | 2 | 4 | 108,000 | 108,000 | 108,000 | `OV` |
| 16 | `PEW-MCT-JED` | `KSA-One-Way` | One-way (1-stop) | 2 | 4 | 108,000 | 108,000 | 110,000 | `OV` |
| 17 | `SKT-DXB-ELQ` | `KSA-One-Way` | One-way (1-stop) | 2 | 4 | 90,000 | 90,000 | 94,000 | `FZ` |
| 18 | `PEW-RUH` | `KSA-One-Way` | One-way | 1 | 4 | 96,000 | 100,000 | 100,000 | `F3` |
| 19 | `SKT-MCT` | `OM-One-Way` | One-way | 1 | 4 | 78,000 | 82,000 | 82,000 | `PF` |
| 20 | `LYP-JED-LYP` | `Umrah` | Round-trip | 2 | 4 | 180,000 | 180,000 | 180,000 | `PK` |
| 21 | `PEW-RKT` | `UAE-One-Way` | One-way | 1 | 3 | 58,000 | 68,000 | 68,000 | `G9` |
| 22 | `ISB-RKT` | `UAE-One-Way` | One-way | 1 | 2 | 48,000 | 48,000 | 54,000 | `G9` |
| 23 | `SKT-DXB` | `UAE-One-Way` | One-way | 1 | 2 | 68,000 | 68,000 | 76,000 | `PK` |
| 24 | `ISB-JED` | `KSA-One-Way` | One-way | 1 | 2 | 115,000 | 115,000 | 120,000 | `SV` |
| 25 | `ISB-MCT-RUH` | `KSA-One-Way` | One-way (1-stop) | 2 | 1 | 86,000 | 86,000 | 86,000 | `OV` |
| 26 | `SKT-DXB-DMM` | `KSA-One-Way` | One-way (1-stop) | 2 | 1 | 90,000 | 90,000 | 90,000 | `FZ` |
| 27 | `SKT-JED-SKT` | `Umrah` | Round-trip | 2 | 1 | 178,000 | 178,000 | 178,000 | `PK` |

---

## 4. Engine B — Umrah API Hotel Galleries (`6` Makkah + `3` Madinah) & All `15` Tier Pairings

### 4.1 Verbatim Hotel Gallery Directories (`/agents/makkah-hotels` & `/agents/madinah-hotels`)

| Gallery Page | # | Verbatim Card Title | City Badge | Image Asset | Live Package Alignment Note |
| :--- | :-: | :--- | :---: | :--- | :--- |
| `/agents/makkah-hotels` | 1 | `Hamouda al masi` | `Makkah` | `/uploads/hotel_images/hotel_6a29ac8c807d78.82811508.jpg` | **MISFILED!** Used exclusively as a **Madinah** hotel (`650 M`, `975` rows) in live packages |
| `/agents/makkah-hotels` | 2 | `MASARAT GOLDEN` | `Makkah` | `No image` | Matches `MASARAT GOLDEN / SIMILAR` (`600 M`, `585` rows) |
| `/agents/makkah-hotels` | 3 | `MASARAT KHALIL / NADA` | `Makkah` | `No image` | Matches `MASARAT KHALIL / NADA HIJRA / SIMILAR` (`750 M`, `585` rows) |
| `/agents/makkah-hotels` | 4 | `TARA MAJD` | `Makkah` | `No image` | Orphaned (`0` live packages) |
| `/agents/makkah-hotels` | 5 | `WEDAM SIX` | `Makkah` | `No image` | Matches `WEDAM SIX` (`Shuttle`, `585` rows) |
| `/agents/makkah-hotels` | 6 | `WHITE LION` | `Makkah` | `No image` | Matches `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` (`1200 M`, `585` rows) |
| `/agents/madinah-hotels` | 1 | `AFFAQ AL MASI / QADAT` | `Madinah` | `No image` | Matches `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` (`Shuttle`, `585` rows) |
| `/agents/madinah-hotels` | 2 | `HAMOUDA NEBRAS 182` | `Madinah` | `No image` | Matches `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`, `975` rows; OCR typo `182`) |
| `/agents/madinah-hotels` | 3 | `MUKHTARA DIAMOND` | `Madinah` | `No image` | Orphaned (`0` live packages) |

*(Missing from both gallery pages despite active packages: Makkah `LAND PREMIUM / LOLO TOHEED / SIMILAR` [`1100`, `585` rows] and Madinah `Madinah Markazia / Similar` [`Markazia`, `390` rows].)*

### 4.2 All 15 Live Umrah API Hotel Tier Pairings (`195` Groups × `15` Tiers = `2,925` Rows)

Sorted ascending by median Sharing (or Quad where Sharing = `0`):

| Tier # | Makkah Hotel (Access) | Madinah Hotel (Access) | Rows | Sharing Min–Max (Med) | Quad Min–Max (Med) | Triple Min–Max | Double Min–Max |
| :-: | :--- | :--- | ---: | :--- | :--- | :--- | :--- |
| 1 | `WEDAM SIX` (`Shuttle`) | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` (`Shuttle`) | 195 | 247,000–349,000 (277,500) | 254,000–365,500 (285,000) | 264,000–399,000 | 284,000–466,000 |
| 2 | `WEDAM SIX` (`Shuttle`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | 195 | 253,500–364,000 (285,000) | 258,500–382,000 (291,500) | 270,000–421,000 | 293,000–499,000 |
| 3 | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` (`1200 M`) | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` (`Shuttle`) | 195 | 256,000–367,000 (285,000) | 265,000–388,000 (293,000) | 278,000–429,000 | 299,000–511,500 |
| 4 | `LAND PREMIUM / LOLO TOHEED / SIMILAR` (`1100`) | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` (`Shuttle`) | 195 | 260,500–394,000 (289,500) | 272,500–421,500 (301,000) | 287,000–474,000 | 308,000–578,500 |
| 5 | `WEDAM SIX` (`Shuttle`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | 195 | 260,000–372,000 (292,500) | 266,500–390,500 (299,500) | 280,000–432,500 | 308,000–516,000 |
| 6 | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` (`1200 M`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | 195 | 265,000–382,500 (294,500) | 271,000–404,500 (302,000) | 286,500–451,000 | 308,000–544,500 |
| 7 | `LAND PREMIUM / LOLO TOHEED / SIMILAR` (`1100`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | 195 | 269,500–409,000 (300,500) | 278,500–438,000 (309,000) | 293,000–496,000 | 317,000–611,500 |
| 8 | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` (`1200 M`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | 195 | 273,500–390,000 (304,500) | 281,500–413,000 (313,500) | 297,000–462,500 | 323,500–561,500 |
| 9 | `LAND PREMIUM / LOLO TOHEED / SIMILAR` (`1100`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | 195 | 278,000–417,000 (311,500) | 288,500–446,500 (320,500) | 303,000–507,500 | 332,500–628,500 |
| 10 | `MASARAT KHALIL / NADA HIJRA / SIMILAR` (`750 M`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | 195 | 288,500–449,000 (318,000) | 290,500–461,500 (322,000) | 304,000–527,000 | 331,500–658,500 |
| 11 | `MASARAT KHALIL / NADA HIJRA / SIMILAR` (`750 M`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | 195 | 294,500–457,000 (327,000) | 298,000–470,000 (332,500) | 314,000–538,500 | 346,500–675,500 |
| 12 | `MASARAT GOLDEN / SIMILAR` (`600 M`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | 195 | 292,000–465,000 (337,500) | 297,000–489,000 (346,500) | 313,000–563,500 | 345,000–713,000 |
| 13 | `MASARAT GOLDEN / SIMILAR` (`600 M`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | 195 | 298,000–473,000 (347,500) | 304,500–497,500 (359,000) | 323,000–575,000 | 360,000–730,500 |
| 14 | `MASARAT KHALIL / NADA HIJRA / SIMILAR` (`750 M`) | `Madinah Markazia / Similar` (`Markazia`) | 195 | **`0` (N/A)** | 357,000–557,500 (404,500) | 394,500–655,500 | 468,000–850,500 |
| 15 | `MASARAT GOLDEN / SIMILAR` (`600 M`) | `Madinah Markazia / Similar` (`Markazia`) | 195 | **`0` (N/A)** | 365,500–585,000 (422,500) | 404,500–692,000 | 482,000–905,500 |

---

## 5. Corporate Settlement Bank Accounts (`3` Ticketing + `0` Umrah)

| Vertical (`?type=`) | # | Bank Name | Account Title | Account Number / IBAN | Branch Address |
| :--- | :-: | :--- | :--- | :--- | :--- |
| `ticketing` | 1 | `HBL` | `SKY PASS TRAVEL AND TOURS PVT LTD` | `<REDACTED_ACCT>` / `<REDACTED_IBAN>` | CDA Civic Centre Main Branch Melody, Islamabad - Pakistan |
| `ticketing` | 2 | `Meezan Bank limited` | `SKY PASS TRAVEL AND TOURS PVT LTD` | `<REDACTED_ACCT>` / `<REDACTED_IBAN>` | Jinnah Avenue Branch, Islamabad – Pakistan |
| `ticketing` | 3 | `United Bank Limited` | `SKY PASS TRAVEL AND TOURS PVT LTD` | `<REDACTED_ACCT>` / `<REDACTED_IBAN>` | UBL D-Chowk Branch, Islamabad - Pakistan |
| `umrah` | — | *(None configured)* | — | — | Renders: *"0 bank accounts — No bank details available"* |

---

## 6. Corporate Office Metadata (`skypass.pk` vs Separate `skypassair.com`)

| Attribute | `skypass.pk` (Audited Primary Entity) | `www.skypassair.com` (Confirmed Separate Entity) |
| :--- | :--- | :--- |
| **Trading / Legal Name** | `Skypass Travel & Tours` / `SKY PASS TRAVEL AND TOURS PVT LTD` | `Skypass Air Travels` |
| **Office Address** | `Office No.3, Mezzanine Floor, Plot No, Rehman Plaza, 75 East Fazal-e-Haq Road, Block G, G-7/3 Blue Area, Islamabad, Islamabad Capital Territory` | `Shop #: 114, 115 Burj Al Azeem Plaza, Batkhela` (Malakand, Khyber Pakhtunkhwa) |
| **Phone / WhatsApp** | `051-8489184` | `0932-411653` / `+0932-411653` |
| **Corporate Emails** | `info@skypass.pk`, `groups@skypass.pk` | `bookings@skypassair.com` |
| **Platform / Developer** | Custom Laravel + AndTour/GoTrip + Sucuri/Cloudproxy | **Cubix Solution** (`thecubixsolutions.com`) + Hostinger HCDN (`PHP/8.3.38`) |

---

## 7. Sample `dompdf 2.0.3` Flyer Anatomy (`UP-110183`)

Captured verbatim from `GET /agents/book-umrah-packages-api/group/82117f36-424f-404d-9d0d-385ffedb4398-11be962ffbc68ce15465bf0fc0ff8239/pdf` (`909,552 B`, `200 OK`):

- **Binary & Document Metadata**:
  - Format: `%PDF-1.7` · Producer: `dompdf 2.0.3 + CPDF` · Pages: `2` · Embedded Images: `8`
  - Document Title (UTF-16BE): **`UP-110183`** (Arch Tech eTravel CRM package series identifier)
  - Timestamp: `D:20261222231955+05'00'` (`Generated 22 Dec 2026, 11:19 PM` PKT)
- **Layout Block Sequence**:
  1. **Header Flight Banner**: `PK-Pakistan International`, Outbound `LHE 28 Dec 16:20 -> PK759 (Non Stop - 6h) -> JED 28 Dec 20:20`, Return `JED 17 Jan 07:00 -> PK760 (Non Stop - 5h 5m) -> LHE 17 Jan 14:05`, Baggage `Departure 30 KG / Arrival 30 KG`.
  2. **Lead Price & Duration Callout**: `21 Days` · `Package Price PKR 268,000 Per Person` · `Per Person Price (Includes Visa, Ticket, Accommodation & Transport)` · `Child Without Bed: 220,000` · `Infant: 75,000`.
  3. **15-Row Hotel Tier Matrix** (spanning Pages 1–2): `Makkah Hotel`, `Madinah Hotel`, `Sharing`, `Quad`, `Triple`, `Double` — ending on the 2 `Madinah Markazia / Similar` rows displaying literal `0` in the `Sharing` column (`0 / 398,500 / 448,000 / 546,500` and `0 / 438,000 / 490,500 / 595,500`).
  4. **Footer Stamp**: `Generated 22 Dec 2026, 11:19 PM` (unbranded agency flyer suitable for WhatsApp forwarding).
