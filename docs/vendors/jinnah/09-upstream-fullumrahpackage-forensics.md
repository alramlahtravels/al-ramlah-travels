# 09 — Upstream `fullumrahpackage.com` (`FUP`) Forensics & eTravel CRM Lineage

> **Capture Date**: 2026-12-21 UTC (`04:11Z–04:15Z`) · **Method**: Strictly read-only (`GET`-only) sequential inspection of `https://fullumrahpackage.com` (`5–8s` pacing, `concurrency = 1`, `0` retries on `502`, zero `POST` mutations) + 1:1 diff across all **205** upstream `UG-*` groups (`3.86 MB`) and **3,443** `UP-*` packages (`6.26 MB`) against `api.jinnahtravel.com` and `rahimiagroup.pk`.  
> **Redaction Policy**: All phone numbers, placeholder/real contact strings, cookies, and personal identifiers are redacted as `<REDACTED>`.

---

## 1. Executive Summary: What `fullumrahpackage.com` Actually Is

Pass-1 inspection of `jinnahtravel.com` discovered that Jinnah's hotel photo URLs point to `https://fullumrahpackage.com/api/public/fup/v1/static/...` and its inventory uses `UG-*` / `UP-*` identifiers. Calm Pass-2 forensic inspection of `https://fullumrahpackage.com` (`FUP`) proves **four major architectural truths**:

1. **`fullumrahpackage.com` Is an Arch Tech (`archerpsoftware.com`) eTravel CRM Wholesaler Portal Wrapped in an invoXol Next.js App Router Facade**:
   - The underlying data engine and legacy `.aspx` page templates originate from **Arch Tech's commercial eTravel CRM** (`Provider: Arch Tech`, `http://archerpsoftware.com/`, explicitly credited in the `/default.aspx` footer) — the **exact same commercial software vendor** used by Rahimia Travel & Tours (`rahimiagroup.pk`).
   - However, **invoXol Private Limited** (the builder of `jinnahtravel.com`) wrapped and modernized `fullumrahpackage.com` behind **Cloudflare** (`server: cloudflare`) + a **Next.js App Router proxy/facade** (`Vary: Accept-Encoding, rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch`, `x-data-source: api`) that serves unauthenticated JSON APIs (`/api/meta`, `/api/groups`, `/api/packages`, `/api/tickets`, `/api/hotels`) while keeping legacy `.aspx` URLs (`/default.aspx`, `/GroupPackages.aspx`, `/GroupTickets.aspx`, `/HotelsPictures.aspx`) working seamlessly as adapted static HTML shells.
2. **100% Unbranded White-Label Wholesaler / Consolidator Feed (Zero Public Brand Contact Configured)**:
   - Every HTML page on `fullumrahpackage.com` injects `<script id="fup-wa-guard">` into `<head>`, which fetches `GET /api/meta` (`"whatsappNumber": null`) and intercepts any `wa.me/` click with the toast `"WhatsApp chat will be available soon."`, while keeping a `<div hidden>` template contact block (`<REDACTED_PLACEHOLDER_ADDRESS>`, `<REDACTED_PLACEHOLDER_PHONE>`).
   - This proves `fullumrahpackage.com` operates as an **unbranded B2B2C/sub-agent umbrella catalog & data hub** feeding downstream agency storefronts such as `jinnahtravel.com` (and providing unbranded sub-agent poster generators at `/GroupPackagePoster.aspx` and `/CustomGroupPoster.aspx`).
3. **Zero Price Markup Between `fullumrahpackage.com` and `jinnahtravel.com` (`0 PKR` Delta Across All `3,443` Packages!)**:
   - Cross-joining all **3,443** active `UP-*` records (`13,772` adult room prices + `6,886` child/infant prices) between `fullumrahpackage.com/api/packages` and `api.jinnahtravel.com/api/v1/packages` proves **100.00% byte-for-byte price identity (`0 PKR` delta)**.
   - **Correction to Pass-1 Inference**: Neither `.99` psychological rounding (`225,099`..`439,899`) nor the **4 `COMPLIMENTARY` Ziyarat gifts** (`Taif Ziyarat`, `Umrah from Taif`, `Makkah Ziyarat`, `Madina Ziyarat`) are added downstream by Jinnah's API — **both already exist verbatim inside `fullumrahpackage.com`!**
4. **`fullumrahpackage.com` and Rahimia (`rahimiagroup.pk`) Are 100% Separate, Independent eTravel CRM Tenants**:
   - While both run Arch Tech's eTravel CRM (sharing `UG-*`/`UP-*` prefixes, `Medinah*` spelling, `DepartureFligntNo` client JS typo, and seconds-since-midnight ETD/ETA integers), a 5-axis forensic diff proves they are **completely separate installations and databases** with zero shared `UG-*`/`UP-*` IDs, zero shared hotel DB records (`11/12` Rahimia & `15/16` FUP active hotels completely disjoint; only 1 real-world Makkah building `Mathar Al Jewar` vs `Mather Al Jiwar` contracted independently under distinct records/spellings), different gateways/airline allocations, and disjoint pricing conventions.

---

## 2. End-to-End Upstream-to-Storefront Topology

```mermaid
flowchart LR
    CRM["Arch Tech eTravel CRM (SQL Server + XPO Origin)"]
    FUP["fullumrahpackage.com (Cloudflare + invoXol Next.js Facade)"]
    RAIL["api.jinnahtravel.com (Railway Express + PostgreSQL + Redis)"]
    WEB["jinnahtravel.com (Hostinger HCDN Next.js Storefront)"]
    RAH["rahimiagroup.pk (Separate Arch Tech eTravel CRM Tenant)"]

    CRM -->|"Feeds 205 UG groups, 3,443 UP pkgs, 205 tickets, 23 hotel folders"| FUP
    FUP -->|"Periodic sync (loses 100 UG groups in /groups via PackageTitle collision)"| RAIL
    FUP -->|"Direct browser image loads (/api/public/fup/v1/static/...)"| WEB
    RAIL -->|"REST /api/v1/* (3,443 pkgs, 105 visible groups, 19 API hotels)"| WEB
    CRM -.->|"Same software vendor (archerpsoftware.com), ZERO shared DB or inventory"| RAH
```

---

## 3. Complete `fullumrahpackage.com` Route & Endpoint Inventory

### A. Verified Live `GET` Captures (`2026-12-21T04:11Z–04:15Z`)

| # | URL | Status | Size | Key Headers | Forensic Findings |
| :-: | :--- | :---: | ---: | :--- | :--- |
| 1 | `GET /robots.txt` | `200` | `1,248 B` | `server: cloudflare`, `Vary: rsc, next-router-state-tree, ...` | Cloudflare managed `robots.txt` template (EU Directive 2019/790 reservation + `Content-Signal: search=yes,ai-train=no`; allows `User-agent: *`, blocks AI training bots `GPTBot`, `ClaudeBot`, `Bytespider`, `CCBot`, `Google-Extended`, `Amazonbot`, `meta-externalagent`). No `Sitemap:` directive. |
| 2 | `GET /sitemap.xml` | `404` | `9 B` | `content-type: text/plain` | Literal `"Not found"` — FUP intentionally does not publish an XML sitemap for search engines. |
| 3 | `GET /` (alias of `/GroupPackages.aspx`) | `200` | `247,355 B` | `x-data-source: api`, `cache-control: private, no-cache, no-store, max-age=0, must-revalidate` | Unbranded **"Umrah Group Packages"** Bootstrap 5.3 + FontAwesome 6.4 Explorer. Header banner displays the **4 Complimentary Gifts** (`Taif Ziyarat`, `Umrah from Taif`, `Makkah Ziyarat`, `Madina Ziyarat`); client JS fetches `GET /api/groups` and renders all **205** flight departures + expandable hotel tables! |
| 4 | `GET /api/meta` | `200` | `195 B` | `content-type: application/json`, `x-data-source: api` | `{"staticBase":"/api/public/fup/v1/static/","contact":{"whatsappNumber":null},"counts":{"packages":3443,"groups":205,"tickets":205,"hotels":23},"generatedAt":"2026-12-21T04:11:27.818Z","source":"api"}` |
| 5 | `GET /api/groups` | `200` | `3,859,267 B` | `content-type: application/json` | Raw JSON array of **all `205` active `UG-*` departure groups**, each embedding its `15–19` `packages[]` rows (**`3,443` total embedded packages**, **`7,631` total seats**). |
| 6 | `GET /api/packages` | `200` | `6,258,227 B` | `content-type: application/json` | Raw unpaginated JSON array of **all `3,443` active `UP-*` packages** in PascalCase Arch Tech eTravel CRM format (`48` fields per object). |
| 7 | `GET /default.aspx` | `200` | `163,849 B` | `content-type: text/html; charset=utf-8` | Flat package card explorer (`GET /api/packages`), featuring announcement modal (`kh_announcement_dismissed`), newsletter modal (`kh_newsletter_dismissed`), and footer explicit credit: **`Provider: Arch Tech` (`http://archerpsoftware.com/`)**. |
| 8 | `GET /GroupTickets.aspx` | `200` | `159,675 B` | `content-type: text/html; charset=utf-8` | **Flight-only Group Tickets Explorer** (*"Browse live group flight seat allocations across routes and airlines"* — **a product line Jinnah does NOT expose on `jinnahtravel.com`!**). Consumes `GET /api/tickets` (`205` ticket rows) and submits inquiries to `POST /api/inquiries` (`source: "group-tickets"`). |
| 9 | `GET /HotelsPictures.aspx` | `200` | `6,741 B` | `content-type: text/html; charset=utf-8` | Clean Tailwind/Alpine-style **Hotel Picture Gallery** (`23` folders via `GET /api/hotels`) with lightbox and 1-click **`.zip` folder download** (client-side `JSZip` over `/api/public/fup/v1/static/HotelGallery/...`). |
| 10 | `GET /CRM/Login.aspx` | `502` | `155 B` | `content-type: application/json`, `cf-ray: ...-SIN` | Cloudflare JSON `{"error":"origin_bad_gateway","status":502}` — unmigrated legacy ASP.NET CRM admin path is unreachable/blocked behind the Next.js facade. *(Halted immediately with `0` retries per safety policy.)* |
| 11 | `GET /api/tickets` | `200` | `175,937 B` | `content-type: application/json` | `{ success: true, total: 205, data: [...] }` (`32` keys/row) — **205 / 205 (`100%`) live-priced standalone flight-only group tickets** (`0` `"Fare on Request"` rows!) across **`7,623` live seats** (`LHE-JED: 144`, `KHI-JED: 44`, `MUX-JED: 17` on `SV: 147`, `PK: 31`, `PA: 27`): `adultFare` **`PKR 137,000–193,000`**, `childFare` **`PKR 132,000–177,000`** (`205/205`), `infantFare` **`PKR 28,500`** (`205/205`), DevExpress XPO `oid` GUIDs, and initial block `totalSeats` (`22`–`39`, stripped by Jinnah's `/groups`). Matches 1:1 with all `205` `UG-*` Umrah flight groups, exposing Jinnah's exact **Airfare vs Land-Package PKR split** (`packagePrice - ticket.adultFare`)! |
| 12 | `GET /api/hotels` | `200` | `48,488 B` | `content-type: application/json` | `{ name, images, pictureCount, showInIndex, hasGallery }[]` across all **`23` hotel folders** (`20` populated folders totaling **`311` hosted photos**, `3` empty `0`-photo folders `HADAYA KUBRA`, `LAND PREMIUM / LOLO TAUHEED`, `MAYSAN FIDDI`). Includes 7 historical/extra folders with real photos (`NAZEEL AL MASHAER - LAND PREMIUM OR SIMILAR` = `9` photos usable for `Land Premium`, `ARJAWAN MADINA OR SIMILAR` = `7` photos, `HIBA HIJRA 6` = `8`+`8`, `HOTEL NUMBER ONE 3` = `15`, `SHAZA AMAN SHAZA BARKA` = `19`, `MATHER AL JIWAR OR SIMILAR41` = `14`). |

### B. Additional Routes & Endpoints Extracted from FUP HTML/JS Bundles (Zero Mutation Calls Fired)

| Route / Endpoint | Type | Purpose Extracted from FUP Client Code |
| :--- | :--- | :--- |
| `/GroupPackages.aspx` | HTML Page | Canonical `.aspx` path identical to `/` (`GroupPackages.aspx` active nav item). |
| `/GroupPackagePoster.aspx?group=UG-*` | HTML Page | Single-group printable PNG/poster generator linked from every group card's *"Poster"* button on `/GroupPackages.aspx` — the direct ancestor of Jinnah's `/posters` studio! |
| `/CustomGroupPoster.aspx` | HTML Page | Multi-group custom poster builder linked from the top header (*"Create Custom Poster"*). |
| `/HotelGallery.aspx?hotel=...` | HTML Page | Single-hotel gallery view referenced in `MakkahHotelUrl` / `MadinahHotelUrl` fields on `/api/packages`. |
| `/default_v2.aspx` | HTML Page | Alternate flat package view referenced in navigation helpers. |
| `GET /api/tickets` | JSON API | Returns `205` standalone group flight ticket blocks (`counts.tickets: 205` in `/api/meta`) with adult/child/infant ticket-only fares (`GroupTickets.aspx`). |
| `GET /api/hotels` | JSON API | Returns `23` hotel gallery folders (`counts.hotels: 23` in `/api/meta`) with photo file lists (`HotelsPictures.aspx`). |
| `POST /api/inquiries` | Mutation API | Public inquiry receiver called by `GroupPackages.aspx` (`source: "group-packages"`) and `GroupTickets.aspx` (`source: "group-tickets"`). *(Never invoked.)* |
| `GET /api/public/fup/v1/static/*` | Asset Proxy | Proxies upstream `/CRM/img/airlines/*.png`, `/CRM/img/makkah.png`, and `/HotelGallery/<FOLDER>/<IMAGE>` directly to both `fullumrahpackage.com` and `jinnahtravel.com`. |

### C. The `<script id="fup-wa-guard">` White-Label Guard Mechanism
Every HTML response on `fullumrahpackage.com` includes an injected head script (`#fup-wa-guard`) supplied by invoXol's Next.js wrapper:
- On load, it fetches `/api/meta` (`cache: "no-store"`).
- When `contact.whatsappNumber` is `null` (current live state), it intercepts any click on `a[href*="wa.me/"]` or `a[href*="api.whatsapp.com"]`, calls `event.preventDefault()`, and renders a floating bottom toast: `"WhatsApp chat will be available soon."`

---

## 4. Field-by-Field Schema Mapping: FUP `/api/packages` → Jinnah `/api/v1/packages`

`GET https://fullumrahpackage.com/api/packages` returns **3,443** PascalCase objects (`48` keys each) directly mirroring Arch Tech's eTravel CRM SQL view, while `GET https://fullumrahpackage.com/api/groups` returns **205** camelCase group objects (`30` keys each, with `groupKey: "GRP_UG-XXXXXX"`).

### Verbatim Upstream Sample Record (`UP-118733` inside `UG-101863` — Hidden from Jinnah's `/groups`!)
```json
{
  "PackageId": 1,
  "BadgeText": "Available",
  "IsActive": true,
  "AvailableSeats": 39,
  "TravelDate": "2027-01-29T00:00:00",
  "NightsCount": 20,
  "MakkahNights": 12,
  "MadinahNights": 8,
  "AirlineLogoUrl": "/api/public/fup/v1/static/CRM/img/airlines/SV.png",
  "AirlineName": "Saudi Arabian Airlines",
  "RouteStart": "LHE",
  "RouteEnd": "JED",
  "PackageTitle": "SV|20N|29JAN-18FEB|LHE-JED-LHE",
  "MakkahHotel": "FUNDAQ HARIS MOHAD BA HARIS OR SIMILAR",
  "MadinahHotel": "DIYAR AL AWS OR SIMILAR",
  "MakkahHotelDistance": "850 METRE IBRAHIM KHALIL ROAD (INSIDE QUBRI)",
  "MedinahHotelDistance": "400 METER - 450 METER ENTERANCE OF QUBA STREET",
  "MakkahHotelImageUrl": "/api/public/fup/v1/static/HotelGallery/FUNDAQ%20HARIS%20MOHAD%20BA%20HARIS%20OR%20SIMILAR/WhatsApp%20Image%202026-03-25%20at%204.37.54%20PM.jpeg",
  "MadinahHotelImageUrl": "/api/public/fup/v1/static/HotelGallery/DIYAR%20AL%20AWS%20OR%20SIMILAR/20260511190025433_WhatsApp%20Image%202026-03-25%20at%204.27.52%20PM.jpeg",
  "MakkahHotelUrl": "HotelGallery.aspx?hotel=FUNDAQ+HARIS+MOHAD+BA+HARIS+OR+SIMILAR",
  "MadinahHotelUrl": "HotelGallery.aspx?hotel=DIYAR+AL+AWS+OR+SIMILAR",
  "MakkahHotelLocationUrl": "https://www.google.com/maps/search/?api=1&query=FUNDAQ+HARIS+MOHAD+BA+HARIS+OR+SIMILAR",
  "MadinahHotelLocationUrl": "https://www.google.com/maps/search/?api=1&query=DIYAR+AL+AWS+OR+SIMILAR",
  "PriceSharing": 334599,
  "PriceQuad": 346299,
  "PriceTriple": 374599,
  "PriceDouble": 431199,
  "GroupCode": "UG-101863",
  "PackageCode": "UP-118733",
  "DepartureDate": "2027-01-29T00:00:00",
  "DepartureFlightNo": "735",
  "DepartureETD": "41100",
  "DepartureETA": "54300",
  "ArrivalDate": "2027-02-18T00:00:00",
  "ArrivalFlightNo": "738",
  "ArrivalETD": "62100",
  "ArrivalETA": "86100",
  "Airline": "SV",
  "InfantPrice": 75000,
  "ChildWithoutBed": 210000,
  "DepartureBaggage": "23",
  "ArrivalBaggage": "23+23",
  "DepartureSectorFrom": "LHE",
  "DepartureSectorTo": "JED",
  "ArrivalSectorFrom": "JED",
  "ArrivalSectorTo": "LHE",
  "IsFeatured": false,
  "FeaturedTag": "Special Offer"
}
```

### Key Transformation Rules & Upstream Data Loss in Jinnah's Sync Worker

| Upstream FUP Field(s) | Jinnah API Field(s) | Exact Transformation & Forensic Quirk |
| :--- | :--- | :--- |
| `PackageTitle` (`"SV\|20N\|29JAN-18FEB\|LHE-JED-LHE"`) | *(Dropped from JSON, used as `/groups` dedup key!)* | **Root cause of the 47.8% missing `/groups` bug!** Across `205` active `UG-*` groups, there are **exactly `105` unique `PackageTitle` strings**. Jinnah's `groups` table/query deduplicates on `PackageTitle` (`ORDER BY seats_available ASC, group_code ASC`), silently dropping **100 of 205 active groups (`4,377` of `7,631` seats = `57.4%`)**! Even FUP's own `/` HTML lines 658–660 contain the developer comment: `// Each GroupCode is its own departure. The same title is reused by different groups that have different seats and flight times.` |
| `DepartureETD: "41100"`, `DepartureETA: "54300"` | `outbound.departTime: "11:25"`, `arriveTime: "15:05"`, `arrivesNextDay` | Stored in Arch Tech eTravel CRM as **seconds since midnight** (`41100 / 3600 = 11h 25m`; `86100 / 3600 = 23h 55m`). When `ETA < ETD` (e.g. `SV-704` `19:35` -> `01:20`), Jinnah sets `arrivesNextDay: true`. |
| `Airline: "SV"`, `DepartureFlightNo: "735"` | `outbound.flightNo: "SV-735"` | Concatenates `${Airline}-${DepartureFlightNo}`; note Jinnah drops `AirlineLogoUrl` (`logoUrl: null`) in favor of local `/airlines/*.png` assets. |
| `PriceSharing`, `PriceQuad`, `PriceTriple`, `PriceDouble`, `ChildWithoutBed`, `InfantPrice` | `prices.{sharing,quad,triple,double,childNoBed,infant}.price` | **1:1 unmodified integer copy (`0 PKR` markup!)**. All `13,772` adult prices (`3,443 × 4`) ALREADY end in `...99` PKR inside FUP! |
| `MakkahHotel` / `MadinahHotel` (`"... OR SIMILAR"`) | `hotel.{slug, name, orSimilar, photoFolder}` | Preserves raw uppercase string as `photoFolder`; strips trailing `" OR SIMILAR"` (`orSimilar: true`), Title-Cases `name`, and prefixes city slug (`makkah-...` / `madinah-...`). |
| `MakkahHotelDistance` / `MedinahHotelDistance` *(note `Medinah` spelling!)* | `hotel.{distanceMeters, hasShuttle}` | Jinnah extracts the integer before `METER`/`METRE` and **discards the rich street/gate landmark text**! Crucially: (1) on ranges like `"400 METER - 450 METER ENTERANCE OF QUBA STREET"`, Jinnah takes the upper bound (`450`); (2) on `"850 MERTER IBRAHIM KHALIL ROAD"` (`Zad Al Bait`), **FUP's typo `MERTER` breaks Jinnah's regex**, resulting in `distanceMeters: null` on Jinnah's API! (3) Jinnah sets `hasShuttle: true` whenever the string contains `SHUTTLE` OR `distanceMeters > 1000` (`1100` on `Land Premium / Lolo Tauheed`). |
| `FeaturedTag: "Special Offer"`, `IsFeatured: false` | `featured: false`, `tag: null` | Because `IsFeatured` is `false` on all `3,443` rows, Jinnah clears `tag` to `null` instead of leaking FUP's default `"Special Offer"` placeholder string. |

### Rich Upstream Street & Gate Descriptions Lost by Jinnah's Parser (All 16 Active Hotels)

| City | Upstream FUP `MakkahHotel` / `MadinahHotel` | Verbatim FUP Distance & Landmark String | Jinnah `distanceMeters` | Jinnah `hasShuttle` | Active Pkgs |
| :--- | :--- | :--- | :---: | :---: | ---: |
| **Makkah** | `MIRA SHAEB OR SIMILAR` | `"450 METER HARAM FACING FRONT ROW GAZA SIDE"` | `450` | `false` | `820` |
| **Makkah** | `MATHER AL JIWAR OR SIMILAR` | `"550 METER HIJRA ROAD"` | `550` | `false` | `411` |
| **Makkah** | `MUKARAM HIJRA OR SIMILAR` | `"650-METRE HIJRAH ROAD"` | `650` | `false` | `615` |
| **Makkah** | `FUNDAQ HARIS MOHAD BA HARIS OR SIMILAR` | `"850 METRE IBRAHIM KHALIL ROAD (INSIDE QUBRI)"` | `850` | `false` | `1,025` |
| **Makkah** | `ZAD AL BAIT OR SIMILAR` | **`"850 MERTER IBRAHIM KHALIL ROAD"`** *(typo `MERTER`!)* | **`null`** *(regex miss!)* | `false` | `66` |
| **Makkah** | `LAND PREMIUM / LOLO TAUHEED OR SIMILAR` | `"1100 METER HIJRA ROAD"` | `1100` | `true` | `56` |
| **Makkah** | `MAYSAN FIDDI OR SIMILAR` | `"SHUTTLE SERVICE IBRAHIM KHALIL ROAD"` | `null` | `true` | `410` |
| **Makkah** | `HADAYA KUBRA OR SIMILAR` | `""` *(empty string)* | `null` | `false` | `40` |
| **Madinah** | `ABRAJ TABAH SILVER OR SIMILAR` | `"200 METER MARKAZIA"` | `200` | `false` | `410` |
| **Madinah** | `SHAZA ZAFRANI OR SIMILAR` | `"350 METER - 400 METER SHAHRAH SALAM SIDE"` | `400` | `false` | `820` |
| **Madinah** | `DIYAR AL AWS OR SIMILAR` | `"400 METER - 450 METER ENTERANCE OF QUBA STREET"` | `450` | `false` | `614` |
| **Madinah** | `MAHAD AL MADINA 2 OR SIMILAR` | `"500 METER NEAR BILAL MASJID"` | `500` | `false` | `466` |
| **Madinah** | `SHAZA AMAN OR SIMILAR` | `"750 METER SHAHRA SALAM SIDE"` | `750` | `false` | `210` |
| **Madinah** | `SHAZA MUNAWRA OR SIMILAR` | `"800 METER KING FAHAD ROAD"` | `800` | `false` | `412` |
| **Madinah** | `SHAZA HIJRA OR SIMILAR` | `"850 METER SHAHRAH SALAM SIDE"` | `850` | `false` | `266` |
| **Madinah** | `RETAJ AL MADINA OR SIMILAR` | `"1200 METER SHUTTLE AWALI SIDE"` | `1200` | `true` | `245` |

---

## 5. Definitive Forensic Proof: `fullumrahpackage.com` vs Rahimia (`rahimiagroup.pk`)

Because Rahimia Travel & Tours (`rahimiagroup.pk`, HQ **Sahiwal** + **Lahore** + **Islamabad** branches) **also** uses `UG-*` group codes and `UP-*` package codes, Pass-2 performed a direct code-and-data comparison between `fullumrahpackage.com` and the Rahimia Pass-2 dossier.

### A. Proof of Shared Commercial Software Vendor (**Arch Tech eTravel CRM**)
1. **Explicit Vendor Attribution**: `fullumrahpackage.com/default.aspx` footer explicitly credits `Provider: Arch Tech` (`http://archerpsoftware.com/`), the exact creator of **eTravel CRM 15/16** running on `rahimiagroup.pk` (DevExpress XPO + ASP.NET WebForms / MVC 5.3 / Web API 2).
2. **Identical Schema & Typo Fingerprints**:
   - Both generate `UG-10XXXX` group codes and `UP-1XXXXX` package codes.
   - Both store flight departure/arrival times (`DepartureETD`, `DepartureETA`, `ArrivalETD`, `ArrivalETA`) as **integer seconds from midnight** (e.g. `"41100"` = `11:25`).
   - Both mix `MadinahHotel` with **`MedinahHotelDistance`** (`Medinah` with an `e`) and even carry the exact same legacy client-side JS fallback typo **`DepartureFligntNo` / `ArrivalFligntNo`** (`Flignt` instead of `Flight`) inside `default.aspx` and `GroupTickets.aspx`!
   - Both serve airline/placeholder icons from `/CRM/img/...` and legacy `.aspx` filenames (`default.aspx`, `GroupPackages.aspx`, `GroupTickets.aspx`, `HotelsPictures.aspx`).

### B. 5-Point Proof That FUP and Rahimia Are **100% Separate, Independent Installations**

| Forensic Dimension | `fullumrahpackage.com` (`FUP` → Jinnah Travels) | `rahimiagroup.pk` (Rahimia Group — Sahiwal HQ, Lahore & Islamabad) | Verdict |
| :--- | :--- | :--- | :--- |
| **1. Hosting & Runtime Wrapper** | **Cloudflare + invoXol Next.js App Router Facade** (`Vary: rsc, ...`, `/api/groups`, `/api/packages`, `<script id="fup-wa-guard">`) | **Direct Windows IIS 10.0 + ASP.NET 4.8** (`GET /UMR/GetUmrGroupViewData` ASP.NET MVC 5.3 & `GET /api/UmrGroupView` Web API 2 + DevExpress WebForms `*CB.aspx`) | **Different stacks & hosts** |
| **2. Sequence ID Ranges & Volume** | `UG-101727`..`UG-101996` (**`205`** active groups) · `UP-116213`..`UP-120940` (**`3,443`** active packages, **`7,631`** live seats) | `UG-100908`..`UG-101127` (**`108`** active groups, **`3,577`** total / **`3,137`** avail seats) · `UP-100929`..`UP-101591` (**`305`** active packages) | **`0` overlapping `UG-*` or `UP-*` IDs (`100%` disjoint)** |
| **3. Gateways & Airlines** | **`LHE` (`2,419`), `KHI` (`737`), `MUX` (`287`) only** (`0` `ISB`) · **`SV` (`2,469`), `PK` (`516`), `PA` (`458`)** (`0` Fly Jinnah `9P`) | **`LHE` (`260`), `ISB` (`35`), `MUX` (`6`), `KHI` (`4`)** · **`SV` (`224`) + Fly Jinnah `9P` (`81`)** (`0` `PK`, `0` `PA`) | **Distinct airline & gateway allocations** |
| **4. Hotel Catalog Overlap** | `16` active hotels (`Mira Shaeb`, `Fundaq Haris`, `Mukaram Hijra`, `Mather Al Jiwar`, `Maysan Fiddi`, `Zad Al Bait`, `Hadaya Kubra`, `Land Premium / Lolo Tauheed`, `Shaza Zafrani`, `Diyar Al Aws`, `Abraj Tabah Silver`, `Mahad Al Madina 2`, `Shaza Munawra`, `Shaza Hijra`, `Retaj Al Madina`, `Shaza Aman`) | `12` active feed hotels (`Emaar Al Khair Golden`, `Anwar Al Rayan`, `Rawafed Al Asmiah Shuttle`, `Al Juhani Ajyad / Shabab Delma 2`, `Mathar Al Jewar`, `Voco Hotel`, `Manazil Al Marjhaan`, `Diyar Safa`, `Shuqaq Falah Awali / Nozol Falah Awali`, `Arjwan Al Madinah`, `Alkeram Aljadid / Alkiram Alfidi`, `Nusk Al Madinah`) | **`0` shared DB records (`11/12` Rahimia & `15/16` FUP completely disjoint; only 1 Makkah property `Mathar Al Jewar` vs `Mather Al Jiwar` contracted independently under distinct spelling)** |
| **5. Retail Rounding & Child/Infant Pricing** | Adult tiers end in **`...99` PKR** (`225,099`); `ChildWithoutBed` (`180k–210k`) and `InfantPrice` (`75k–78k`) **100% populated** | Adult tiers end in **`...999` PKR** (`284,999`, plus `11` `*998` `TripleRoom` rows); `ChildWithoutBed: 0` and `InfantPrice: 0` across **100% of packages** | **Separate commercial operators** |

> **Strategic Implication for Al Ramlah Travels**: Jinnah Travels (`jinnahtravel.com`) is a modernized invoXol Next.js storefront sitting atop the `fullumrahpackage.com` wholesaler eTravel CRM tenant (strongest in **Lahore `SV`**, **Karachi `PK`/`PA`**, and **Multan `PA`**, plus `205` unexposed standalone group tickets on `fullumrahpackage.com/GroupTickets.aspx`). Because `api.jinnahtravel.com/api/v1/packages` already exposes all `3,443` packages with `0 PKR` markup over `fullumrahpackage.com` in clean paginated JSON (`pageSize=60`) — whereas `fullumrahpackage.com/api/packages` dumps a `6.26 MB` unpaginated payload behind Cloudflare — Al Ramlah's Two-Phase drip sync over `api.jinnahtravel.com/api/v1/packages` remains the cleanest, lowest-bandwidth ingestion path for Umrah packages.

---

## 6. Live JSON Verification of `GET /api/tickets` (`205` Blocks) & `GET /api/hotels` (`23` Folders)

### A. `GET https://fullumrahpackage.com/api/tickets` (`175,937 B` — `{ success: true, total: 205, data: [...] }`)
- **100% Live-Priced Flight-Only Inventory**: All **205 / 205** active flight departure blocks carry live integer PKR fares (`0` `"Fare on Request"` rows) across **`7,623` available seats** (out of initial block capacity `totalSeats`), matching 1:1 via `groupCode` (`UG-101727`..`UG-101996`) with the `205` Umrah groups in `GET /api/groups`.
- **32-Key Ticket DTO Schema**: `oid` (DevExpress XPO GUID, e.g. `"C49C9427-24B9-43CA-A5BB-D0845529E10A"`), `groupCode`, `groupTitle`, `airlineCode`, `airlineName`, `airlineLogoUrl`, `sector`, `departureSectorFrom`, `departureSectorTo`, `arrivalSectorFrom`, `arrivalSectorTo`, `departureDate`, `departureDateFormatted`, `arrivalDate`, `arrivalDateFormatted`, `departureFlightNo`, `arrivalFlightNo`, `departureETD`, `departureETA`, `arrivalETD`, `arrivalETA`, `departureBaggage`, `arrivalBaggage`, `adultFare`, `childFare`, `infantFare`, `taxes` (`0` — all-inclusive), `availableSeats`, `totalSeats`, `totalNights`, `ticketDate`, `hasLiveSchedule` (`true`).
- **Airfare vs. Land-Package Decomposition**: Subtracting `ticket.adultFare` from `package.PriceQuad` on the same `GroupCode` yields the exact upstream PKR land-package valuation (Saudi Umrah e-Visa + Makkah/Madinah Hotels + Shared Bus Transport + 4 Complimentary Ziyarats).

| Sector | Airline | Nights | Flight Blocks | Available / Total Seats | Adult Ticket Fare | Child Ticket Fare | Infant Ticket Fare | Baggage (OB / IB) |
| :--- | :---: | :---: | ---: | ---: | :--- | :--- | :--- | :---: |
| `LHE-JED` | `SV` | `20N` | 128 | 5,473 / 6,039 | PKR 181,500 – 193,000 | PKR 161,500 – 173,000 | PKR 28,500 | `23 / 23+23` |
| `KHI-JED` | `PK` | `20N` | 19 | 557 / 570 | PKR 145,000 – 161,000 | PKR 130,000 – 146,000 | PKR 28,500 | `30 / 30` |
| `LHE-JED` | `SV` | `14N` | 15 | 570 / 609 | PKR 181,500 – 193,000 | PKR 161,500 – 173,000 | PKR 28,500 | `23 / 23+23` |
| `KHI-JED` | `PA` | `20N` | 12 | 344 / 360 | PKR 137,000 – 142,000 | PKR 137,000 – 142,000 | PKR 28,500 | `20 / 20` |
| `KHI-JED` | `PK` | `19N` | 9 | 234 / 270 | PKR 145,000 – 161,000 | PKR 130,000 – 146,000 | PKR 28,500 | `30 / 30` |
| `MUX-JED` | `PA` | `20N` | 6 | 120 / 120 | PKR 165,000 – 166,000 | PKR 165,000 – 166,000 | PKR 28,500 | `20 / 20` |
| `MUX-JED` | `PA` | `28N` | 4 | 80 / 80 | PKR 165,000 – 166,000 | PKR 165,000 – 166,000 | PKR 28,500 | `20 / 20` |
| `MUX-JED` | `PA` | `21N` | 4 | 75 / 80 | PKR 165,000 – 166,000 | PKR 165,000 – 166,000 | PKR 28,500 | `20 / 20` |
| `KHI-JED` | `PK` | `18N` | 3 | 90 / 90 | PKR 145,500 – 151,000 | PKR 130,500 – 136,000 | PKR 28,500 | `30 / 30` |
| `MUX-JED` | `SV` | `20N` | 3 | 72 / 75 | PKR 186,000 | PKR 166,000 | PKR 28,500 | `23 / 23+23` |
| `KHI-JED` | `SV` | `20N` | 1 | 1 / 39 | PKR 152,000 | PKR 132,000 | PKR 28,500 | `23 / 23+23` |
| `LHE-JED` | `PA` | `20N` | 1 | 7 / 22 | PKR 177,000 | PKR 177,000 | PKR 28,500 | `20 / 30` |

### B. `GET https://fullumrahpackage.com/api/hotels` (`48,488 B` — All `23` Media Vault Folders / `311` Photos)

| # | Upstream FUP Folder `name` | `pictureCount` | `showInIndex` | `hasGallery` | Active in `3,443` Feed? | Forensic Note |
| :-: | :--- | ---: | :---: | :---: | :---: | :--- |
| 1 | `ABRAJ TABAH SILVER OR SIMILAR` | 13 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 2 | `DIYAR AL AWS OR SIMILAR` | 6 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 3 | `FUNDAQ HARIS MOHAD BA HARIS OR SIMILAR` | 28 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 4 | `HADAYA KUBRA OR SIMILAR` | 0 | `false` | `false` | **Yes** | Empty folder (`/CRM/img/makkah.png` fallback) |
| 5 | `LAND PREMIUM / LOLO TAUHEED OR SIMILAR` | 0 | `false` | `false` | **Yes** | Empty folder (`/CRM/img/makkah.png` fallback) |
| 6 | `MAHAD AL MADINA 2 OR SIMILAR` | 9 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 7 | `MATHER AL JIWAR OR SIMILAR` | 14 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 8 | `MAYSAN FIDDI OR SIMILAR` | 0 | `false` | `false` | **Yes** | Empty folder (`/CRM/img/makkah.png` fallback) |
| 9 | `MIRA SHAEB OR SIMILAR` | 13 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 10 | `MUKARAM HIJRA OR SIMILAR` | 5 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 11 | `RETAJ AL MADINA OR SIMILAR` | 58 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 12 | `SHAZA AMAN OR SIMILAR` | 13 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 13 | `SHAZA HIJRA OR SIMILAR` | 18 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 14 | `SHAZA MUNAWRA OR SIMILAR` | 18 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 15 | `SHAZA ZAFRANI OR SIMILAR` | 33 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 16 | `ZAD AL BAIT OR SIMILAR` | 13 | `true` | `true` | **Yes** | Live hotel gallery proxied to Jinnah |
| 17 | `ARJAWAN MADINA OR SIMILAR` | 7 | `true` | `true` | No | Provides 7 real supplier photos usable for `Arjwan Al Madinah` |
| 18 | `HIBA HIJRA 6  BHRIGHT HOTEL` | 8 | `true` | `true` | No | Extra/historical vault folder |
| 19 | `HIBA HIJRA 6 OR SIMILAR` | 8 | `true` | `true` | No | Extra/historical vault folder |
| 20 | `HOTEL NUMBER ONE 3` | 15 | `true` | `true` | No | Extra/historical vault folder |
| 21 | `MATHER AL JIWAR OR SIMILAR41` | 14 | `true` | `true` | No | Extra/historical vault folder |
| 22 | `NAZEEL AL MASHAER - LAND PREMIUM OR SIMILAR` | 9 | `true` | `true` | No | Provides 9 real supplier photos usable for `Land Premium` |
| 23 | `SHAZA AMAN   SHAZA BARKA OR SIMILAR` | 19 | `true` | `true` | No | Extra/historical vault folder |
