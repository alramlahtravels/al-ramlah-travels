# 06 — Live Inventory Catalog Census & Explicit vs Hidden Inclusions Matrix

> **Evidence Basis**: Pass-1 + Pass-2 offline forensic census of all live captures: `GET /api/umrahpackages/` (`604`), `GET /api/sector/getUnifiedGroups` (`404`), unauthenticated `GET /api/sector/public/groups?stream=true` (`357`), `GET /api/group-ticketing` & `/:id` (`21`), live IATI `POST /api/flight-search/search` (`LHE -> JED`, `249` flights / `251` fares across `8` PCCs), `/admin-portal/data/cities.json` (`465` global airports), `GET /api/hotels/all` (`30`), `GET /api/transport-route-rates` (`62`), `GET /api/ummrah-visa` (`2`), `GET /api/tour-visa-rates` (`10`), `GET /api/airline` (`7`), `GET /api/specialOffer/getSpecialOffers` (`4`), and `www.tfctours.com` static B2C calculator arrays (`13` hotels + `10` SAR transport tiers).

---

## 1. Live Inventory Quantitative Census (December 2026)

### 1.1 Fixed-Departure Umrah Packages (`GET /api/umrahpackages/` — 604 Live Public Packages)

| Dimension | UpSky Feed (`packageSource: "upsky"`) | eCRM Feed (`packageSource: "ecrm"`) | Combined Total |
| :--- | :---: | :---: | :---: |
| **Live Package Count** | **299** (49.5%) | **305** (50.5%) | **604** (100% `Public`; 0 Native, 0 TNT) |
| **`:id` Detail Endpoint Support** | **HTTP `500 CastError`** (`umrahPackagemodel`) | **HTTP `500 CastError`** (`umrahPackagemodel`) | **0 / 604** work on `GET /api/umrahpackages/:id` (list-only!) |
| **Airlines** | Saudi Arabian Airlines (155), Air Sial (140), `<blank>` (4) | Saudi Arabian Airlines (224), Fly Jinnah (81) | SV (379), PF (140), 9P (81), blank (4) |
| **Gateways / Sectors** | `LHE-JED-LHE` (144), `ISB-JED-ISB` (115), `MUX-JED-MUX` (40) | `LHE-JED-LHE` (260), `ISB-JED-ISB` (35), `MUX-JED-MUX` (6), `KHI-JED-KHI` (4) | LHE (404), ISB (150), MUX (46), KHI (4) — **100% JED arrival** |
| **Durations (Days)** | `15d` (17), `21d` (274), `28d` (8) | `14d` (16), `19d` (9), `20d` (279), `21d` (1) | 14d–28d (`20d` & `21d` = 91.7%) |
| **Lead Sharing Price (PKR)** | `265,400` – `368,500` | `239,999` – `384,999` | `239,999` – `384,999` *(includes server `supplier-margin`/`package-margin`)* |
| **Room Tiers Populated** | `shared`, `quad`, `triple`, `double` (**0 `quint`**) | `shared`/`sharing`, `quad`, `triple`, `double` (**0 `quint`**) | 4 adult tiers; **0/604 have Quint** |
| **Child Without Bed / Infant (`> 0`)** | **0 / 299** | **0 / 305** | **0 / 604** (100% `0` / On Request) |
| **Incentive (`> 0`)** | **0 / 299** | **0 / 305** | **0 / 604** |
| **Structured `visa` Object** | **299 / 299** (`withTransport: true`, `41,250` or `40,125` PKR) | **0 / 305** (`visa: null`) | 299 / 604 |
| **Non-empty `transports[]`** | **37 / 299** (74 legs) | **0 / 305** (`transports: []`) | 37 / 604 |
| **Shuttle Hotels (by name)** | **43 / 299** | **61 / 305** | **104 / 604** (17.2%) |
| **Flight Baggage Populated** | **299 / 299** (`46 KG` [317 legs], `20 KG` [280 legs], `23 KG` [1 leg]) | **6 / 305** (**598/610 legs empty!**) | Populated on UpSky; 98% empty on eCRM |
| **Flight Meal Populated** | **299 / 299** (`"Meal Included"` on all 598 legs) | **0 / 305** (empty on all 610 legs) | Populated on UpSky; 0% on eCRM |

### 1.2 Unified Group Tickets: Authenticated (`404`) vs Public Unauthenticated (`357`)

| Upstream Source | Auth `getUnifiedGroups` | Unauth `public/groups` | Group Types (`raw.type`) | Raw API Price Range (PKR) | Live PNR Leaked |
| :--- | :---: | :---: | :--- | :---: | :---: |
| **`mct`** (`mcttravels.com`) | **287** | **287** *(identical prices)* | `KSA ONEWAY` (113), `UMRAH` (76), `UAE ONEWAY` (71), `OMAN ONEWAY` (22), `BAHRAIN ONEWAY` (5) | `59,000` – `189,000` | **287 / 287** *(public & auth!)* |
| **`upsky`** (`upsky.pk`) | **47** | **0** *(excluded from public!)* | `UMRAH GROUP` (47) *(2 have `arv_date < dept_date`)* | `175,000` – `187,000` | 47 / 47 *(auth only)* |
| **`al-haider`** (`alhaidertravel.pk`) | **40** | **40** *(identical prices)* | `KSA ONEWAY` (37), `UAE` (3) | `72,000` – `120,000` | **40 / 40** *(public & auth!)* |
| **`amaar-shoaib`** (`amaarshoaibtoursportal.com`) | **30** | **30** *(identical prices)* | `UMRAH GROUP` (30) | `179,500` – `190,000` | **30 / 30** *(public & auth!)* |
| **`admin` / `travelNetwork` / `skyPass` / `alSaboorGroups`** | **0** | **0** | *(Configured in API `sources` map, 0 live rows)* | — | 0 |
| **Total Unified** | **404** | **357** | **153 Umrah seats** (`106` public) + **251 One-Way Gulf** | **`59,000` – `190,000`** *(+1k client margin when logged in; +0 when public!)* | **404 auth / 357 public** |

- **Native Group Ticketing (`GET /api/group-ticketing` & `/:id`)**: **21 rows**, all `Umrah Groups`, `internalStatus: "Private"`, `showSeat: false`, Saudia & Fly Jinnah (`LHE`/`ISB`/`MUX` ↔ `JED`), buying `170,000` → B2B selling `175,000` (+5k), child `150k → 155k`, infant `30k → 35k`.

### 1.3 Pass-2 Live IATI GDS/NDC/LCC Census (`POST /api/flight-search/search`, `LHE -> JED`, `2027-01-20`)
- **249 Itineraries / 251 Fare Options** under IATI Office `3376` (`"TFC TOURS"`):
  - **8 PCCs**: `SABRE TFC` (87), `TFC NDC` (60), `Sabre Ndc TFC` (40), `GALILEO TFC` (30), `TFC NDC EK` (15), `TFC 1` (10), `PIA TFC` (6), `Air Blue AVT` (1).
  - **Price Span**: `PKR 102,080` (`SABRE TFC`) to `PKR 2,325,785` (`SABRE TFC` multi-cabin/business).
  - **Cabin Classes Returned**: `"ECONOMY"`, `"ECOHIGH"` (Premium Economy), `"BUSINESS"`, `"PROMO"`.
  - **Baggage Allowances Returned**: Structured per leg (`legs[].baggages` / `cabin_baggages`) and per passenger (`pax_fares[].baggage_allowances`) as `{ amount: 0|20|30|40|50, type: "KILO", alternative_type: "K" }` and `{ amount: 1|2, type: "PIECE", alternative_type: "P" }`.
- **Static Airport Reference (`/admin-portal/data/cities.json`)**: **465 global airports** (`290 KB`) used by Admin group-ticketing forms, separate from the IATI MongoDB airport cache (`POST /api/flight-search/airports`, where LHE has corrupted `latitude: 5, longitude: 31.521564`).

### 1.4 Calculator Catalogs (`groups.tfctours.com` vs `www.tfctours.com`)
- **`groups.tfctours.com` MongoDB Catalogs**: **30 hotels** (`15` Makkah, `9` Madinah, `6` international `"Any Hotel"` placeholders; `10` SAR-slab `76 → 77` ROE + `20` flat PKR; `7` shuttle-labeled Haramain hotels), **2 Umrah visas** (`50,000` with transport / `45,000` without transport, supplier `Basma Emar`), **10 Tour visas** (`5,000`–`45,000` PKR), **62 Transport routes** (`5` vehicles × `21` routes, supplier `Basma Emaar`).
- **`www.tfctours.com` Hardcoded B2C JS Arrays** (disconnected from MongoDB!): `8` Makkah hotels, `5` Madinah hotels, and `10` SAR transport+visa tiers (`570 SAR` 40–47 pax bus up to `950 SAR` 1-pax car).

---

## 2. Exhaustive Explicit vs Hidden / Free Inclusions Matrix

| Inclusion / Rule | Umrah Packages (`/umrahpackages/`) | Group Tickets (`/getUnifiedGroups`) | Umrah / Tour Calculators | Forensic Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **Umrah Visa** | **UI Hardcodes Included (`IncludesCard`: `"Visa"`).** UpSky (299/299) sets `visa.withTransport: true` (`40,125`–`41,250` PKR); eCRM (305/305) sends `visa: null` (bundled upstream). | **Excluded** (voucher T&C: *"All Visa and Travel Document are Traveler Own Responsibility"*). | **Explicit paid line item** (`/api/ummrah-visa`: `45k` / `50k` PKR). | **Included on all 604 Umrah packages** (even when `ecrm` sends `visa: null`!). Never included on standalone tickets. |
| **Ground Transport (KSA)** | **UI Hardcodes Included (`IncludesCard`: `"Transport"`).** UpSky sets `visa.withTransport: true` (299/299) + `transports[]` on 37/299; eCRM leaves `transports: []` and `visa: null` (305/305). | **Excluded**. | **Optional paid add-on** (`/api/transport-route-rates` or `umrahWithTransport` +5k PKR). | **Included (shared bus) on all 604 Umrah packages**, despite empty `transports[]` on 567/604 rows! |
| **Ziyarat (Makkah / Madinah / Taif / Badr)** | **0 / 604 packages mention Ziyarat.** `IncludesCard` does **NOT** list Ziyarat; 0 occurrences of `"ziyarat"` in `index-B5Df6QDt.js`. *(Note: `www.tfctours.com/llms-full.txt` B2C marketing prose mentions Ziyarat on custom retail packages, NOT B2B `groups.tfctours.com` feeds!)* | **Excluded**. | **EXPLICIT PAID ADD-ON** in `/api/transport-route-rates`: `Makkah Ziyarat`, `Makkah Ziyarat With Jurana` (`35,500` Hiace), `Madinah Ziyarat`, `Via Badar Extra` (`25,800`), `Taif Visit`. | **NOT a free inclusion on B2B `groups.tfctours.com`!** Keep `includesZiyarat: false` unless purchased as a transport route. |
| **Meals (Flight vs Hotel)** | **Flight Meals**: UpSky sends `"Meal Included"` on all 598 legs; eCRM leaves `meal` empty on all 610 legs. **Hotel Meals**: **Room Only** (0 meal fields). | **Explicit per-leg boolean**: `meal: "Yes"` (416), `"YES"` (32), `"No"` (158). | Custom Hotel modal offers `Room Only` / `Breakfast` / `Half Board` / `Full Board`; `/api/hotels/all` is **Room Only**. | Flight meals vary by carrier; hotel stays are **Room Only** across all B2B catalogs. |
| **Baggage Allowance (kg)** | **UpSky**: `23 KG` outbound / `46 KG` return (SV) and `20 KG` (PF). **eCRM**: **598/610 legs empty** (`""`), 12 legs `20 KG` / `30 KG`. | **Explicit on 100% of 404 rows** across 21 string formats (`46`, `20+7`, `23+23+7`, `1PC X 23`, etc.). | IATI live flights use structured `KILO` (`0`–`50`) & `PIECE` (`1`–`2`) arrays per leg & pax. | Watch for asymmetric return baggage on SV (`23 KG` → `46 KG`) and empty eCRM baggage strings. |
| **Zamzam Water** | **0 / 604 mentions** in API or JS bundles. | **0 / 404 mentions**. | **0 mentions**. | **Not explicitly guaranteed or tracked** by TFC. |
| **Hotel Shuttle Service** | **No boolean field.** Encoded in hotel name strings on **104 / 604 packages** (`43` UpSky + `61` eCRM). | N/A | **No boolean field.** Encoded in names on **7 / 30 hotels** (including `Kiswah Tower Hotel (shuttle service)` at **`1000m`**!). | Check hotel name regex first — `Kiswah Tower` is a shuttle hotel at `1000m`, while `Anwar Al Rayan (1200 M)` has no shuttle label! |
| **Child & Infant Rules** | **0 / 604 live packages** set `childWithoutBed > 0` or `infant > 0`. Private rooms require exact adult counts (`Double=2`..`Quint=5`). | **0 / 404 unified tickets** set `childPrice > 0` or `infantPrice > 0` (only native `Private` blocks set `155k` / `35k`). `Infants` consume **0 seats**. | Visas price Adult/Child/Infant separately; hotels multiply by pax only when room name matches `/sharing/i`. | **100% of live Umrah packages and unified tickets treat Child W/O Bed & Infant as `0` (On Request).** |
