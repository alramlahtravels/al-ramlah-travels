# 09 — Master Reference Catalogs, Corporate Banks, Calendar Fares & Lookup Enums

> **Extraction Provenance**: Parsed 100% deterministically and offline from `scratch/tn-audit/captures/` (`ajax-airports-all.json`, `agent-banks-allBanks.html`, `agent-banks-addPayment.html`, `calendarFares-LHE-JED.json`, `calendarFares-ISB-DXB.json`, `flight-listing-LHE-JED.html`, `agent-flights-allFlight.html`, `agent-umrah-bookings.html`, `agent-banks-viewPayment.html`, `traveller-details` HTMLs, and `captures/sister/travelnetwork-*.html`). Zero personal account PII, zero secrets, zero credentials.

---

## 1. Master Reference Catalog Summary

| # | Reference Table | Source File / Endpoint | Total Items | Distinct Keys | Key Notes |
| :-: | :--- | :--- | ---: | ---: | :--- |
| 1 | **Airport Autocomplete Dictionary** | `GET /ajax/airports?q=` | **10** | **10** | Hard `LIMIT 10 ORDER BY code ASC`; contains dirty 4-char code **`BBAA`** |
| 2 | **Corporate Bank Accounts (Faisalabad)** | `GET /Agent/Banks/allBanks` + `addPayment` | **5** | **5** COA IDs | `1142`–`1146`: HBL, BAFL, Meezan, Faysal, UBL (`TRAVEL NETWORK & TOURS`) |
| 3 | **1Link PSID Schema & Parameters** | `/Agent/Banks/addPayment` + `getAgentPSIDs` | **10** fields | `unpaid`\|`paid` | `amount_wid_date` (within due date) & `amount_ad_date` (after due date) |
| 4 | **GDS/NDC Provider Codes & Frontend Airlines Map** | `/flight_listing` (`var AIRLINES`) & `allFlight` | **6** providers / **27** JS + **17** filter airlines | **28** unique IATA | `ET` (Ethiopian) in `allFlight` filter absent from JS `AIRLINES`; `11` carriers observed live |
| 5 | **Minimum Calendar Fares Matrices** | `GET /calendarFares` (`LHE->JED` & `ISB->DXB`) | **75** date quotes | `41` LHE-JED + `34` ISB-DXB | Cached historical/GDS minimums (`7` dates missing on `ISB->DXB`) |
| 6 | **System Enums (Status, Tax, Cabin, Pax, SIM)** | HTML `<select>`s, JSON payloads, JS validators | **8** enums | — | Includes AirBlue `8` TaxCodes / `2` FeeCodes & `pakistanSimCodes` Zong->Jazz collision |
| 7 | **Corporate Contact & Branch Metadata** | Both `travelsnetwork.pk` & `travelnetwork.pk` | **2** domains | `1` legal entity | Same Faisalabad entity `Travel Network & Tours` (`041-262710/2/3` / `0412627103,4`) |
| 8 | **Sister Domain `travelnetwork.pk` Packages & Services** | `travelnetwork.pk/` & `/packages` | **4** packages / **3** services | — | Stale 2022 showcase cards + `3` gallery assets |

---

## 2. Airport Autocomplete Dictionary (`GET /ajax/airports?q=` — Verbatim 10-Row Sample)

Querying `GET /ajax/airports?q=` (`200 OK`, `959 B`, `581 ms`) returns the first **10** rows sorted ascending by `code`:

| # | `code` | `city_name` | `country_name` | `name` | Data Hygiene Audit |
| :-: | :---: | :--- | :--- | :--- | :--- |
| 1 | **`BBAA`** | `Balmaceda` | `CHILE` | `Teniente Vidal Airport` | **CORRUPTED 4-CHAR CODE** (true IATA = `BBA`, ICAO = `SCBA`) |
| 2 | `BWN` | `Bandar Seri Begawan` | `BRUNEI DARUSSALAM` | `Brunei International Airport` | Valid IATA |
| 3 | `CVF` | `Courchevel` | `FRANCE` | `Courchevel Airport` | Valid IATA |
| 4 | `ESC` | `Escanaba` | `UNITED STATES` | `Delta County` | Valid IATA |
| 5 | `GST` | `Glacier Bay` | `UNITED STATES` | `Gustavus Airport` | Valid IATA |
| 6 | `INA` | `Inta Airport` | `RUSSIA` | `Inta Airport` | Valid IATA (`city_name` duplicates airport name) |
| 7 | `KOI` | `Kirkwall` | `UNITED KINGDOM` | `Kirkwall Airport` | Valid IATA |
| 8 | `LWK` | `Lerwick` | `UNITED KINGDOM` | `Tingwall Airport` | Valid IATA |
| 9 | `MOV` | `Moranbah` | `AUSTRALIA` | `Moranbah Airport` | Valid IATA |
| 10 | `OCJ` | `Ocho Rios` | `JAMAICA` | `Boscobel Airport` | Valid IATA |

- **Frontend Preferred Geolocation Countries (`/Agent` `dashboard.html`)**: `var DEFAULT_COUNTRIES = ['pk', 'ae', 'sa']`.

---

## 3. Corporate Bank Accounts (5 Faisalabad Accounts) & 1Link PSID Specification

### 3.1 All 5 Corporate Bank Accounts (`/Agent/Banks/allBanks` & `#ibftForm` `debit_account_id`)

| # | COA `debit_account_id` | Bank Name & Code | Account Title | Account Number | IBAN (24-Char PK) | Branch City |
| :-: | :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | **`1142`** | `HABIB BANK LIMITED (HBL)` | `TRAVEL NETWORK & TOURS` | `0611-7900406403` | `PK05HABB0006117900406403` | `FAISALABAD` |
| 2 | **`1143`** | `BANK AL-FALAH LIMITED (BAFL)` | `TRAVEL NETWORK & TOURS` | `0107-1003080776` | `PK55ALFH0107001003080776` | `FAISALABAD` |
| 3 | **`1144`** | `MEEZAN BANK LIMITED (MZB)` | `TRAVEL NETWORK & TOURS` | `0401-0108013434` | `PK17MEZN0004010108013434` | `FAISALABAD` |
| 4 | **`1145`** | `FAYSAL BANK LIMITED (FBL)` | `TRAVEL NETWORK & TOURS` | `3709-301000004867` | `PK50FAYS3709301000004867` | `FAISALABAD` |
| 5 | **`1146`** | `UNITED BANK LIMITED (UBL)` | `TRAVEL NETWORK & TOURS` | `1940-337541852` | `PK12UNIL0109000337541852` | `FAISALABAD` |

### 3.2 1Link PSID Generation & Voucher Parameters (`/Agent/Banks/addPayment`)

| Parameter / Field | Direction | Type | Required | Description / Semantics |
| :--- | :---: | :--- | :---: | :--- |
| `customer_name` | Request & Response | `string` | Yes | Payer / agency contact name |
| `amount` | Request | `number` | Yes | Deposit amount in PKR |
| `customer_mobile` | Request & Response | `string` | No | Mobile number (`N/A` if null) |
| `customer_cnic` | Request & Response | `string` | No | 13-digit Pakistan CNIC (`N/A` if null) |
| `psid` | Response | `string` | — | 1Link Payer Service Identification number for bank-app bill payment |
| `voucher_number` | Response | `string` | — | Internal voucher reference number |
| `amount_wid_date` | Response | `decimal` | — | Payable PKR amount **Within Due Date** |
| `amount_ad_date` | Response | `decimal` | — | Payable PKR amount **After Due Date** |
| `issue_date` / `due_date` | Response | `date` | — | Formatted `DD-MM-YYYY` in UI; past `due_date` + `unpaid` renders `Expired` |
| `status` | Response | `enum` | — | `unpaid` \| `paid` (plus client-computed `Expired` badge) |
| **Shareable URL Pattern** | Client JS | `URL` | — | `https://travelsnetwork.pk/payment/psid/{psid}` (hidden via `.d-none`) |

---

## 4. Provider Codes & Hardcoded Airline Mappings

### 4.1 6 Configured GDS / Direct-API Providers

| Provider Key (`source`) | Search Route | JS Global Constant | Fare Expand / Review Key Type | Live Status (`2026-12-22`) |
| :--- | :--- | :--- | :--- | :--- |
| `travelport` | `/travelPortSearch` | `window.TP_URL` | Integer `0..N` (GDS `j1` / NDC `SV__CC01` throws HTTP 500!) | **Active** (`69` itins: `36` GDS + `33` NDC) |
| `airblue` | `/airBlueSearch` | `window.AB_URL` | Top-level `combinabilityCode` (`ab_combo_ab_1_0`; numeric `0` yields silent `200 OK / 0 RS`) | **Active** (`2` itins on `ISB-DXB`, `0` on `LHE-JED`) |
| `pia` | `/piaSearch` | `window.PIA_URL` | Integer `0..N` (string `pia_62f5e47a` yields silent `200 OK / 0 RS`) | **Active** (`1` itin on `ISB-DXB`, `0` on `LHE-JED`) |
| `airsial` | `/airSialSearch` | `window.AIRSIAL_URL` | Top-level `combinabilityCode` (`as_combo_as_0`; inner `as_0` yields silent `200 OK / 0 RS`) | **Active** (`2` itins: `1` `LHE-JED`, `1` `ISB-DXB`) |
| `oneapi` | `/oneapiSearch` | `window.ONEAPI_URL` (+ `ONEAPI_EXPAND_TPL`) | Top-level `combinabilityCode` + lazy expand `/oneapiExpandFares/{itineraryId}` | **Empty** (`Empty ONEAPI response`) |
| `flydubai` | `/flyDubaiSearch` | `window.FLYDUBAI_URL` | Top-level `combinabilityCode` (per `flight-listing` L2288–2289) | **Empty** (`No FlyDubai flights for these dates`) |

### 4.2 Complete 28-Carrier IATA Dictionary (`flight-listing` `var AIRLINES` + `allFlight` `airlines_f`)

| IATA | `flight-listing` JS Name (`27`) | `allFlight` Filter Label (`17`) | Observed Live (`11`)? | IATA | `flight-listing` JS Name (`27`) | `allFlight` Filter Label (`17`) | Observed Live (`11`)? |
| :---: | :--- | :--- | :---: | :---: | :--- | :--- | :---: |
| `PK` | `PIA` | `PIA (PK)` | **Yes (`12`)** | `J9` | `Jazeera Airways` | — | No |
| `FZ` | `Flydubai` | `Fly Dubai (FZ)` | No | `TK` | `Turkish Airlines` | — | No |
| `PA` | `Airblue` | `Airblue (PA)` | **Yes (`2`)** | `BA` | `British Airways` | — | No |
| `PF` | `AirSial` | `Air Sial (PF)` | **Yes (`2`)** | `MH` | `Malaysia Airlines` | — | No |
| `EK` | `Emirates` | `Emirates (EK)` | **Yes (`6`)** | `TG` | `Thai Airways` | `Thai Airways (TG)` | No |
| `QR` | `Qatar Airways` | `Qatar Airways (QR)` | **Yes (`20`)** | `UL` | `SriLankan Airlines` | `SriLankan Airlines (UL)` | No |
| `SV` | `Saudia` | `Saudi Arabian (SV)` | **Yes (`5`)** | `OD` | `Batik Air` | `Malindo Air (OD)` | No |
| `EY` | `Etihad` | `Etihad Airways (EY)` | **Yes (`15`)** | `CA` | `Air China` | — | No |
| `G9` | `Air Arabia` | — | No | `CZ` | `China Southern` | — | No |
| `XY` | `flynas` | `flynas (XY)` | **Yes (`1`)** | `HY` | `Uzbekistan Airways` | `Uzbekistan Airways (HY)` | No |
| `F3` | `flyadeal` | — | No | `IA` | `Iraqi Airways` | — | No |
| `WY` | `Oman Air` | `Oman Air (WY)` | **Yes (`6`)** | `J2` | `Azerbaijan Airlines` | — | No |
| `GF` | `Gulf Air` | `Gulf Air Bahrain (GF)` | **Yes (`2`)** | `9P` | `Fly Jinnah` | — | No |
| `KU` | `Kuwait Airways` | `Kuwait Airways (KU)` | **Yes (`3`)** | `ET` | *(absent from JS)* | `Ethiopian Airlines (ET)` | No |

---

## 5. Verbatim `calendarFares` Payload Matrices (`2026-12-22` – `2027-01-31`, PKR)

| Date | `LHE -> JED` `min_fare` (PKR) | `ISB -> DXB` `min_fare` (PKR) | Date | `LHE -> JED` `min_fare` (PKR) | `ISB -> DXB` `min_fare` (PKR) |
| :--- | ---: | ---: | :--- | ---: | ---: |
| `2026-12-22` | `114,342.00` | `235,800.00` | `2027-01-12` | `132,150.60` | *(omitted)* |
| `2026-12-23` | `111,678.00` | `118,200.00` | `2027-01-13` | **`101,359.60`** *(min)* | `186,756.00` |
| `2026-12-24` | `132,102.00` | `336,782.00` | `2027-01-14` | `200,922.00` | `237,095.00` |
| `2026-12-25` | `125,960.00` *(live: `98,414.9`!)* | **`398,452.00`** *(max)* | `2027-01-15` | `166,329.40` | `238,334.00` |
| `2026-12-26` | `169,107.20` | `167,275.00` | `2027-01-16` | `202,030.80` | `207,891.00` |
| `2026-12-27` | `125,960.00` | **`71,967.00`** *(min)* | `2027-01-17` | `202,030.80` | `126,510.00` |
| `2026-12-28` | `125,960.00` | `146,986.00` | `2027-01-18` | `102,576.00` | *(omitted)* |
| `2026-12-29` | `125,960.00` | `224,725.00` | `2027-01-19` | `102,576.00` | *(omitted)* |
| `2026-12-30` | `260,413.60` | `269,584.00` | `2027-01-20` | **`591,740.00`** *(max)* | `147,716.00` |
| `2026-12-31` | `126,182.00` | `265,932.00` | `2027-01-21` | `102,576.00` | `133,722.00` |
| `2027-01-01` | `108,422.00` | `262,301.00` | `2027-01-22` | `102,576.00` | `199,590.00` |
| `2027-01-02` | `159,787.20` | `263,194.00` | `2027-01-23` | `102,576.00` | `96,786.00` |
| `2027-01-03` | `111,382.00` | `224,762.00` | `2027-01-24` | `108,422.00` | *(omitted)* |
| `2027-01-04` | `106,867.20` | `156,858.00` | `2027-01-25` | `102,576.00` | *(omitted)* |
| `2027-01-05` | `111,382.00` | `188,747.00` | `2027-01-26` | `105,240.00` | `182,307.00` |
| `2027-01-06` | `119,818.00` | `283,268.00` | `2027-01-27` | `102,576.00` | `110,681.00` |
| `2027-01-07` | `117,302.00` | `181,415.00` | `2027-01-28` | `108,422.00` | *(omitted)* |
| `2027-01-08` | `108,422.00` | `137,804.00` | `2027-01-29` | `148,309.80` | *(omitted)* |
| `2027-01-09` | `108,422.00` | `121,744.00` | `2027-01-30` | `205,152.00` | `126,172.00` |
| `2027-01-10` | `201,619.40` | `221,014.00` | `2027-01-31` | `159,241.60` | `241,098.00` |
| `2027-01-11` | `130,676.40` | `208,361.00` | — | **41/41 dates** | **34/41 dates** (`7` gaps) |

---

## 6. Currency, Tax/Fee, Cabin, Passenger, Booking & SIM Enums

| Enum Domain | Extracted Values / Codes | Provenance |
| :--- | :--- | :--- |
| **Currencies** | `PKR` (100% of flight search, calendar, IBFT, PSID, ledger), `SAR` (stubbed `/Agent/UmrahPackages/Bookings` table header only) | Live JSONs & HTML tables |
| **AirBlue Itemized TaxCodes & FeeCodes** | Taxes (`17,930 PKR` sum on `ISB-DXB`): `RG` (`12,500`, PK FED), `YD` (`2,800`), `SP` (`2,000`), `ZR` (`380`), `N9` (`250`), `P2` (`0`), `SF` (`0`), `XZ` (`0`) · Fees (`29,260 PKR` sum): `Q1` (`29,260`, carrier fuel/YQ surcharge), `Q2` (`0`) | `ISB-DXB-airBlueSearch.json` (`rawAirItineraryPricingInfo`) |
| **Cabin & Fare-Type Codes** | Search `cabin`: `Economy` (RBD `Y`, `V`, `L`, `U`, etc.); AirBlue `FareType`: `EV` (`Economy Value`), `EF` (`Economy Flex`), `EE` (`Economy Extra`); Travelport `fare_name[]`: `AirlinePrivateFare`, `PublicFare` | `loading-*.json`, `airBlueSearch.json`, `traveller-details` |
| **Passenger Types & Titles** | PTC codes: `ADT` (`adults`), `CHD` (`children`), `INF` (`infants`); booking ticket type: `ticketType = "SITO"`, `action_type = "continue_hold"` | `loading`, `airBlueSearch`, `#travellerForm` |
| **Flight Booking Status (`status_f`)** | `1`=`Booked/Hold (PNR)`, `2`=`Issued`, `3`=`Refund`, `4`=`Cancel`, `5`=`Cancel without Issuance`, `6`=`Manual Cancel` (Dashboard donut buckets: `Hold`, `Ticketed`, `Unknown`, `Cancelled`) | `/Agent/Flights/allFlight`, `/Agent/dashboard` |
| **Payment & Umrah Statuses** | Payments `status`: `0`=`Un-Posted`, `1`=`Posted`; `deposit_type`: `Topup`; `payment_method`: `ibft` · Umrah `status`: `0`=`Pending`, `1`=`Confirmed`, `2`=`Cancelled`; `booking_type`: `1`=`MOFA/Umrah`, `2`=`Regular` | `viewPayment`, `addPayment`, `UmrahPackages/Bookings` |
| **SIM Operator Prefix Map (`traveller-details`)** | PK: `jazz` (`300–319` — **overlaps Zong `310–319`!**), `telenor` (`340–349`), `zong` (`310–319`, unreachable!), `ufone` (`330–339`) · UAE: `etisalat` (`50,52,54,56,58`), `du` (`55,57,59`) | Inline `SCRIPT 0` on `/traveller-details` |
| **Ynex Language Selector (UI Template Artifact)** | `1`=`English (En)`, `2`=`Española (ES)`, `3`=`Français (FR)`, `4`=`Deutsch (DE)`, `5`=`Italiana (IT)`, `6`=`Русский (RU)`, `7`=`عربي (AR)`, `8`=`한국인 (KO)` | Unedited Ynex header `#countryModal` |

---

## 7. Corporate Contact, Branch Metadata & Sister Domain Services

### 7.1 Corporate Entity Metadata Across Both Domains

| Attribute | `travelsnetwork.pk` ("Travel-Network-Live") | `travelnetwork.pk` ("Travel Network & Tours") |
| :--- | :--- | :--- |
| **Legal / Corporate Entity** | `TRAVEL NETWORK & TOURS` (all 5 bank accounts) | `Travel Network & Tours` |
| **City / Branch** | `FAISALABAD` (all 5 bank accounts; `/contactUs` mistakenly retains template `"25/B Milford, New York, USA"`) | `Faisalabad, Punjab, Pakistan` |
| **Public Phone / Landline** | Mobile/WhatsApp: `03116667424` (`wa.me/03116667424`) · Landline: `0412627103,4` | Landline: `041-262710/2/3` · Mobile (recorded in meta): `+92 300 7945433` |
| **Public Support Email** | `booking@travelsnetwork.pk` | `travel.network@hotmail.com` (Cloudflare `/cdn-cgi/l/email-protection`) |
| **Office Hours** | Template stub: `Mon - Sat (10.00AM - 05.30PM)` | `Mon - Sat 10.00 - 18.00. Sunday CLOSED` |
| **Software Vendor / Developer** | `TheCubixSolution` (`https://thecubixsolutions.com`) | Legacy Laravel build (links to defunct `https://travel-network.docs.buildwithfern.com`) |

### 7.2 Sister Domain `travelnetwork.pk` Public Services & Gallery Assets

- **Marketed Services (`travelnetwork.pk/`)**: (1) *Online Booking Services* (International & Domestic airline tickets), (2) *Hotel Booking* (*"more than 50,000 hotels worldwide"* brochure copy), (3) *Amazing Tour* (tailored sightseeing, cruises, Umrah & Hajj packages).
- **Static Public Packages (`travelnetwork.pk/packages`, `4` cards)**: `UMRAH PACKAGE 1` (`21 DYAS`, `PKR 110,000`), `UMRAH 2022` (`21 DAYS`, `PKR 210,000`), `Turkey` (`3 Days`, copy-pasted Umrah text, `PKR 250,000`), `Austria` (`5 Days`, `"asdasdasd"`, `PKR 350,000`).
- **Gallery Assets (`travelnetwork.pk/gallery`, `3` files)**: `/storage/gallery/1795703739.jpeg`, `/storage/gallery/1795703765.jpeg`, `/storage/gallery/1796985657.png` (plus `/storage/gallery/thumbnail/thumb_*` variants).
