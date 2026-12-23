# 04.2 — Umrah Packages, Group Tickets & Checkout API Catalog

> **Scope**: Primary Umrah matrix (`/package2/index.php`), legacy matrix (`/package/index.php`), all three checkout/detail forms (`confirm-package-old.php`, `confirm-ticket-only.php`, `/quick-package/confirm-package-old.php`), standalone group ticket boards (`/all-departure*.php`), economy packages (`/umrah-packages.php`), and group AJAX endpoints (`ajax_view_detail.php`, `ajax-book1.php`).
> **Reconciled Count**: **20 unique contracts** (**12 live-verified** across **`17`** live HTTP requests + **8 static-only**). Zero booking or seat-hold mutations were executed.
> **Platform Clarifications**:
> - **No `/confirm-package-tkt-visa.php`**: Ticket+Visa+Transport checkout is served at **`/quick-package/confirm-package-old.php`** (`room_type=package`), verified `3× HTTP 200`.
> - **No Server-Side `poster.php`**: Poster creation on `/package2/index.php` is **100% client-side** via `html2canvas` (`makePoster(btn, id)`), and WhatsApp sharing opens `https://wa.me/923041111326?text=<encoded>`.

---

## 1. Live-Verified Contracts (12 Contracts / 17 Live Requests)

### 1.1 `GET /package2/index.php` (#19) — **PRIMARY SYNC TARGET**
- **Observed**: `HTTP 200`, **`4,576,227 B` (`4.57 MB`)**, `3,090 ms`, `content-encoding: br`.
- **Payload Summary**: Renders **100% of KPT's live Umrah package inventory** in a single unpaginated HTML document:
  - **`66`** flight cards (`.pk-card`, `data-airline`, `data-duration`, `data-sector`, `data-date`, `data-price`).
  - **`594`** hotel combination rows (exactly **`9`** per flight card).
  - **`2,241`** priced room-tier cells (`shared`, `quad`, `triple`, `double`) + **`135`** omitted cells (`594 × 4 = 2,376`).
  - **`1,022`** total available seats across `25` Airblue (`MUX-JED`), `23` Saudia (`MUX-JED`), and `18` direct PIA (`MUX-MED-MUX`).
- **Outbound Navigation Hooks**:
  - Hotel tier click: `selectPackage(packageId, hotelid, roomType, price, entry_no)` -> `confirm-package-old.php?package_id=${packageId}&hotel_id=${hotelid}&room_type=${roomType}&price=${price}&entry_no=${entry_no}`.
  - Ticket-Only CTA: `confirm-ticket-only.php?package_id={id}&room_type=ticket_only&price={pkr}`.
  - Ticket+Visa+Transport CTA: `../quick-package/confirm-package-old.php?package_id={id}&room_type=package&price={pkr}.00`.

### 1.2 `GET /package/index.php` (#20)
- **Observed**: `HTTP 200`, **`4,095,204 B` (`4.09 MB`)**, `4,548 ms`.
- **Role**: Legacy template rendering the same `66`-flight Umrah matrix with older CSS and broken `/newusers/` navigation links. Sync runners MUST exclusively target `/package2/index.php` and never fetch `/package/index.php` (saves `4.1 MB` per scan).

### 1.3 `GET /package2/confirm-package-old.php` (#21)
- **Observed (2 live calls)**:
  1. `?package_id=890&hotel_id=11&room_type=shared&price=275750&entry_no=4864` -> `HTTP 200`, `51,846 B`, `952 ms` (Saudia `SV801/SV800` `20d`).
  2. `?package_id=916&hotel_id=20&room_type=shared&price=271150&entry_no=5098` -> `HTTP 200`, `51,798 B`, `873 ms` (PIA `PK715/PK716` `28d` `MUX-MED-MUX`).
- **Query Parameters**: `package_id` (int), `hotel_id` (int combo ID), `room_type` (`shared|quad|triple|double`), `price` (client-supplied PKR — **tamperable!**), `entry_no` (int combo-assignment PK).
- **Hidden-Input Disclosure (`137` hidden `<input>` fields)**: Exposes live airline PNR (`<REDACTED_PNR>`), wholesale ticket buy (`group_price`), internal package ticket sell (`s_price`), `df_roe=75`, direct airline `supplier_acc_id`/`supplier_acc_name` (`1081`, `2461`), all **3** hotel stay legs (`hotel_checkin[]`, `hotel_checkout[]`, `hotel_nights[]`, `buying_per[]`, `selling_per[]`, `buying_price[]`, `selling_price[]`), visa buy/sell (`530`/`550 SAR` -> `39,750`/`41,250 PKR`), and infant totals (`36,000` visa + `30,000` ticket = `66,000 PKR`).

### 1.4 `GET /package2/confirm-ticket-only.php` (#22)
- **Observed (3 live calls)**:
  1. `?package_id=890&room_type=ticket_only&price=182000` -> `HTTP 200`, `54,932 B`, `765 ms` (SV `177k` buy -> `182k` sell; Child `162k`; Infant `30k`).
  2. `?package_id=916&room_type=ticket_only&price=175000` -> `HTTP 200`, `54,894 B`, `767 ms` (PK `172k` buy -> `175k` sell; Child `160k`; Infant `30k`).
  3. `?package_id=933&room_type=ticket_only&price=164000` -> `HTTP 200`, `54,882 B`, `765 ms` (PA `157k` buy -> `164k` sell; Child `149k`; Infant `30k`).
- **Hidden-Input Disclosure (`101` hidden `<input>` fields)**: Sets `is_ticket_only="1"`, `booking_type="package"`, `adult_price`, `child_price`, and two conflicting `infant_price` hidden inputs (`30000` for ticket-only vs `66000` legacy full-package residual), alongside full airline buy/sell & visa fields.

### 1.5 `GET /quick-package/confirm-package-old.php` (#23)
- **Observed (3 live calls — Ticket + Visa + Ground Transport without hotel)**:
  1. `?package_id=890&room_type=package&price=253250.00` -> `HTTP 200`, `52,373 B`, `784 ms` (`212,000` `s_price` + `41,250` visa/transport = `253,250`).
  2. `?package_id=916&room_type=package&price=243250.00` -> `HTTP 200`, `52,347 B`, `776 ms` (`202,000` `s_price` + `41,250` = `243,250`).
  3. `?package_id=933&room_type=package&price=233250.00` -> `HTTP 200`, `52,331 B`, `771 ms` (`192,000` `s_price` + `41,250` = `233,250`).
- **Hidden-Input Disclosure (`104` hidden `<input>` fields)**: Identical flight/visa/supplier economics as #21 with empty `selling_price[]`/`buying_price[]` hotel arrays and a visible `#select2` `agent` selector.

### 1.6 `GET /all-departure.php` (#24) & `GET /all-departure-b2c.php` (#25)
- **Observed**: `HTTP 200`, `127,928 B` (`1,037 ms`) and `129,403 B` (`2,023 ms`).
- **Live Inventory**: Exactly **`1`** live One-Way row (`AG-915`, `LHE-SHJ`, `Sun 28 Feb 2027`, `6/10` seats, `80,000 PKR` sell vs `data-adult_pkr="70000"` wholesale buy, `data-pnr_1="<REDACTED_PNR>"`), severely corrupted (`KPT-BUG-02`: labels AirSial `PF746` as `AIR ARABIA`, desktop times `13:54–16:54` vs mobile `1300–1600`, empty `-KG Baggage`).

### 1.7 `GET /all-departure-umrah.php` (#26) & `GET /all-departure-umrah-b2c.php` (#27)
- **Observed**: `HTTP 200`, `99,942 B` (`1,292 ms`) and `104,837 B` (`1,115 ms`).
- **Live Inventory**: **`0`** flight rows (all active Umrah groups live exclusively in `/package2/index.php`).

### 1.8 `GET /umrah-packages.php` (#28) & `GET /all-packages-new.php` (#29)
- **`/umrah-packages.php`**: `HTTP 200`, `75,495 B`, `1,029 ms` — **`0`** economy packages rendered.
- **`/all-packages-new.php`**: `HTTP 404`, `25 B`, `1,165 ms` — broken link in `/package2/` navbar.

### 1.9 `POST /ajax_view_detail.php` (#30)
- **Observed**: `HTTP 200`, `3,554 B`, `737 ms`, `x-processing-time: 0.016`.
- **Request Payload**: `fixid=915` (`application/x-www-form-urlencoded`; commented code also references `{group_id, test: 'seats'}` for live seat-cap recheck).
- **Response**: HTML `<article>` card fragment for `AG-915` confirming `data-price="70000"`, `data-p_child="80000"`, `data-p_infants="40000"`, `data-airline="AIR ARABIA"`, `PF746 28FEB LHE-SHJ 13:54 16:54 -KG Baggage`, `Seats Available: 6` (and commented-out `Total Seats: 10`).

---

## 2. Static-Only Contracts (8 Contracts — NEVER CALLED)

| # | Method | Path | Source Files | Payload / Mutation Semantics |
| :-: | :---: | :--- | :--- | :--- |
| 31 | `POST` | `/package2/confirm-package-old.php` | `details/confirm-hotelpkg-*.html` | **WRITE**: `multipart/form-data` self-POST booking commit (`137` hidden fields + `title[]`, `first_name[]`, `pass_no[]`, `passport_photo[]`, `infant_*[]`). |
| 32 | `POST` | `/package2/confirm-ticket-only.php` | `details/confirm-ticket-*.html` | **WRITE**: `multipart/form-data` self-POST ticket-only commit (`101` hidden fields + pax arrays + `is_ticket_only=1`). |
| 33 | `POST` | `/quick-package/confirm-package-old.php` | `details/confirm-package-*.html` | **WRITE**: `multipart/form-data` self-POST ticket+visa commit (`104` hidden fields + `agent` + pax arrays). |
| 34 | `GET` | `/package/confirm-package-old.php` | `auth/package-index.html` | Legacy JS `selectPackage()` checkout target (`?package_id=&room_type=&price=`). |
| 35 | `POST` | `/ajax-book1.php` | `auth/all-departure*.html` | **WRITE**: Reserves group seats via AJAX (`booked_seats`, `seat_rs`, `agent_id`, `fix_dep_id`) -> JSON `{"success":"1"}`. |
| 36 | `POST` | `/all-departure.php` | `auth/all-departure.html` | **WRITE**: Finalizes One-Way group ticket passenger names/passports (`#form_submit`, self-POST). |
| 37 | `POST` | `/all-departure-umrah.php` | `auth/all-departure-umrah.html` | **WRITE**: Finalizes Umrah group ticket passenger booking (`#form_submit`, self-POST). |
| 38 | `POST` | `/umrah-packages.php` | `auth/umrah-packages.html` | Economy Umrah package filter/inquiry self-POST. |
