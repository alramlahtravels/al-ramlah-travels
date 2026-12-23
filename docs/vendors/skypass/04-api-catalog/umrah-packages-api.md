# 04.3 — Umrah Group Packages API, Hotels & PDF Engine (`skypass.pk`)

> **Domain Scope**: **9 unique contracts** (**7 live-verified** across **`8` live HTTP requests** + **2 statically extracted**, zero bookings or PDF batch posts invoked).
> **Reconciliation**: Matches [INDEX.md](./INDEX.md) rows `#20`–`#28` 1:1.
> **Upstream Lineage**: Consumes an **independent third Arch Tech (`archerpsoftware.com`) eTravel CRM tenant** via a server-side B2B API bridge (DevExpress XPO UUIDv4 `group_oid`/`package_oid`, `UP-*` flyer codes, `PK-Pakistan International`/`SV-Saudi Arabian Airlines`/`9P-FLY-JINNAH` carrier format — 100% distinct from both `rahimiagroup.pk` and `fullumrahpackage.com`/`jinnahtravel.com`; full proof in [06-inventory-catalog-and-inclusions.md](../06-inventory-catalog-and-inclusions.md)).

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 20 | `GET` | `/agents/book-umrah-packages-api` | Session | **200 Live (20,950,395 B, 1,277 ms)** | Single-GET SSR dump of all `195` departure cards × `15` hotel tiers = `2,925` rows |
| 21 | `GET` | `/agents/book-umrah-packages-api-bookings` | Session | **200 Live (32,080 B, 879 ms)** | Umrah API booking history page (`keyword`, `start_date`, `end_date`; `0` rows) |
| 22 | `GET` | `/agents/makkah-hotels` | Session | **200 Live (31,134 B, 570 ms)** | Makkah hotel gallery (`6` cards; `1` image; misfiles Madinah hotel `Hamouda al masi`!) |
| 23 | `GET` | `/agents/madinah-hotels` | Session | **200 Live (29,276 B, 696 ms)** | Madinah hotel gallery (`3` cards; `0` images; typo `HAMOUDA NEBRAS 182`) |
| 24 | `GET` | `/agents/bank_details?type=umrah` | Session | **200 Live (30,512 B, 679 ms)** | Separate Umrah settlement banks view (`0 bank accounts` configured) |
| 25 | `GET` | `/agents/book-umrah-packages-api/booking-details/<roomType>/<package_oid>/<group_oid>/<total_seats>` | Session | **200 Live 2× (39,802 B & 39,795 B)** | Package reservation form (`sharing` 21 seats & `quad` 9 seats probed) |
| 26 | `GET` | `/agents/book-umrah-packages-api/group/<group_oid>/pdf` | Session | **200 Live (909,552 B, 1,165 ms)** | `dompdf 2.0.3` 2-page PDF flyer (`Title: UP-110183`, `8` embedded images) |
| 27 | `POST` | `/agents/book-umrah-packages-api/booking-details/<roomType>/<package_oid>/<group_oid>/<total_seats>` | Session | Static (**WRITE — NEVER CALLED**) | Reservation submit (`id="apiBookingForm"`, `passengers[i][*]` array) |
| 28 | `POST` | `/agents/book-umrah-packages-api/filtered/pdf` | Session | Static (**NEVER CALLED**) | Multi-group filtered PDF export (`id="apiFilteredPdfForm"`, JSON `selection`) |

---

## 2. Live-Verified Endpoints (`7` Contracts / `8` Requests)

### 2.1 `GET /agents/book-umrah-packages-api` (`20.95 MB` Unpaginated Monolith)
- **Live Capture**: `captures/auth/book-umrah-packages-api.html` (`20,950,395 B`, `200 OK`, `1,277 ms` — Brotli-compressed over wire, expands to ~21 MB of DOM HTML).
- **Client-Side Filtering Only**: All **6** filter controls (`#apiDepartureDateFilter` Flatpickr `Y-m-d`, `#apiKeywordFilter`, `#apiSectorFilter`, `#apiAirlineFilter`, `#apiMakkahHotelFilter`, `#apiMadinahHotelFilter`) run **100% client-side** in DOM JS (`filterPackageCards()`) over the pre-rendered `195` `<section class="package-card api-package-card">` nodes and `2,925` `<tr class="api-package-row">` nodes. Zero pagination or server-side filter AJAX exists!
- **Card & Row DOM Contract**:
  - Card attributes: `data-group-oid="<uuidv4>-<32-hex-md5>"`, `data-departure-date="YYYY-MM-DD"`, `data-sector="lhe-jed-lhe"`, `data-airline="pk-pakistan international "`.
  - Card header: Airline logo + name, outbound & return legs (`.route-airport`, `.route-city`, `.route-date`, `.route-line__flight`, `.route-line__duration`), `.route-baggage` (`Departure 30 KG | Arrival 30 KG`), `.package-nights` (`21 Days`), `.starting-price` (`PKR 268,000`), and `.api-package-price-extras` (`Child Without Bed`, `Infant`).
  - Expandable table (`6` columns: `Makkah Hotel`, `Madinah Hotel`, `Sharing`, `Quad`, `Triple`, `Double`): each `<tr class="api-package-row">` carries `data-package-oid="<uuidv4>"`, `data-makkah-hotel`, `data-madinah-hotel`, `data-room-types="sharing|double|triple|quad"`, plus per-room-type `Book Now` links embedding the trailing integer `total_seats` (`/<roomType>/<package_oid>/<group_oid>/<total_seats>`).
- **Critical Defect (`Sharing = 0` Clickable Links)**: Across **390 rows** (`2` `Madinah Markazia / Similar` tiers × `195` groups), the Sharing cell displays `"0 Book Now"` with an active booking link priced at `0 PKR`!

### 2.2 `GET /agents/book-umrah-packages-api-bookings`
- **Live Capture**: `captures/auth/umrah-api-bookings.html` (`32,080 B`, `200 OK`, `879 ms`).
- **Filter Form (`GET` self-submit)**: `keyword`, `start_date`, `end_date` — **notice NO `pnr_num` select dropdown exists here**, so the `11,574`-PNR leak (`SEC-01`) is confined to the Group Tickets booking queues and does NOT affect the Umrah API bookings page.

### 2.3 `GET /agents/makkah-hotels` & `GET /agents/madinah-hotels`
- **Live Captures**: `captures/auth/makkah-hotels.html` (`31,134 B`, `570 ms`, `6` cards) and `captures/auth/madinah-hotels.html` (`29,276 B`, `696 ms`, `3` cards).
- **Data Integrity Findings**:
  - **Only 1 of 9 hotel cards has an image** (`Hamouda al masi` → `https://skypass.pk/uploads/hotel_images/hotel_6a29ac8c807d78.82811508.jpg`); the other 8 render `<div>No image</div>`. Zero Google Maps links, distances, or star ratings appear on these pages.
  - **City Misclassification Bug**: `Hamouda al masi` is listed under `/agents/makkah-hotels` even though `HAMOUDA AL MASI / SIMILAR (650 M)` is exclusively a **Madinah** hotel across all `2,925` live Umrah API rows!
  - **Catalog Drift**: `TARA MAJD` (Makkah gallery) and `MUKHTARA DIAMOND` (Madinah gallery) have `0` live packages, whereas `LAND PREMIUM / LOLO TOHEED / SIMILAR` (`585` rows) and `Madinah Markazia / Similar` (`390` rows) exist in live packages but are absent from the hotel galleries.

### 2.4 `GET /agents/bank_details?type=umrah`
- **Live Capture**: `captures/auth/bank_details_umrah.html` (`30,512 B`, `200 OK`, `679 ms`).
- **Payload State**: Renders `"Umrah Banks Detail — 0 bank accounts — No bank details available. Bank account information will appear here once it has been added."` (proving the Umrah API module is a recently launched vertical whose dedicated settlement accounts are not yet populated in the `bank_details` table).

### 2.5 `GET /agents/book-umrah-packages-api/booking-details/<roomType>/<package_oid>/<group_oid>/<total_seats>` (`2` Live Samples)
- **Live Captures**:
  - Sample #1 (`captures/details/umrah-api-detail-1.html`, `39,802 B`, `2,802 ms`): `/sharing/4ca656f9-c2b3-4ff1-924f-337449534fe2/82117f36-424f-404d-9d0d-385ffedb4398/21`
  - Sample #2 (`captures/details/umrah-api-detail-2.html`, `39,795 B`, `2,846 ms`): `/quad/d620ef64-e622-4f96-82d7-a75455e62a82/cc641700-cee5-4f25-85e6-d9ef157d5778/9`
- **Notable Findings**:
  - Notice `group_oid` in the booking-detail URL is the **bare 36-char UUIDv4** (without the `-<32-hex-md5>` suffix appended on the listing card and PDF URL!).
  - Notice latency (`2,802–2,846 ms` vs `~680 ms` for local MySQL pages) — proving Laravel makes a **live synchronous upstream API call** to the Arch Tech eTravel CRM server on each booking-detail GET!
  - **Parameter Tampering Surface**: `total_seats` (`21`, `9`) is passed in the URL path and echoed into `<input name="total_seats" id="apiTotalSeats">`, governing client-side seat limit checks (`#apiSeatLimitAlert`).

### 2.6 `GET /agents/book-umrah-packages-api/group/<group_oid>/pdf`
- **Live Capture**: `captures/details/umrah-api-sample-group.pdf` (`909,552 B`, `200 OK`, `1,165 ms`, `application/pdf`).
- **URL Path Parameter**: Accepts the full `<uuidv4>-<32-hex-md5>` composite `group_oid` (`82117f36-424f-404d-9d0d-385ffedb4398-11be962ffbc68ce15465bf0fc0ff8239`).
- **PDF Metadata**:
  - Header: `%PDF-1.7` · Producer: `dompdf 2.0.3 + CPDF` · CreationDate: `2026-12-22 23:19:55 +05:00` (PKT)
  - Document Title: **`UP-110183`** (Arch Tech eTravel CRM `PackageCode` series — distinct from Rahimia `UP-101xxx` and FUP/Jinnah `UP-118xxx`!)
  - Structure: `2` pages, `8` embedded images (airline logo + Makkah/Madinah icons + footer assets), full 15-row hotel tier matrix including Sharing/Quad/Triple/Double + Child Without Bed (`220,000`) + Infant (`75,000`) + explicit inclusion line: `(Includes Visa, Ticket, Accommodation & Transport)`.

---

## 3. Static-Only Contracts (`2` Contracts — Never Invoked)

### 3.1 `POST /agents/book-umrah-packages-api/booking-details/<roomType>/<package_oid>/<group_oid>/<total_seats>` (**WRITE — NEVER CALLED**)
- **Form**: `<form id="apiBookingForm" method="POST" action="...self...">`.
- **Top-Level Fields**: `_token`, `package_oid` (hidden UUIDv4), `group_oid` (hidden UUIDv4), `total_seats` (hidden int), `family_head` (text), `adults` (int), `children` (int), `infants` (int).
- **Dynamic Passenger Matrix (`passengers[i][*]`, generated by `rowTemplate()`)**:
  - `passengers[i][family_name]` (Surname, required)
  - `passengers[i][first_name]` (Given Name, required)
  - `passengers[i][passport_no]` (required)
  - `passengers[i][gender]` (`Male` / `Female`, required)
  - `passengers[i][dob]` (`YYYY-MM-DD`, required)
  - `passengers[i][issue_date]` (`YYYY-MM-DD`, required — **extra field absent from Group Tickets!**)
  - `passengers[i][expiry_date]` (`YYYY-MM-DD`, required)
  - *(Note: Passenger `Title` `<select class="api-passenger-title">` has **NO `name` attribute** in the DOM template — it is displayed in the confirmation modal preview but omitted from the POST body!)*

### 3.2 `POST /agents/book-umrah-packages-api/filtered/pdf` (**NEVER CALLED**)
- **Form**: `<form id="apiFilteredPdfForm" method="POST" action="https://skypass.pk/agents/book-umrah-packages-api/filtered/pdf">`.
- **Fields**: `_token`, `selection` (hidden JSON string serialized on submit as `[{ "group": "<group_oid>", "packages": ["<package_oid>", ...] }]` containing only the currently visible filtered cards/rows). Button `#apiPrintFilteredPdf` becomes visible only when at least one client-side filter is active and `visibleCards > 0`.
