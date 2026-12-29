# 04.2 — Group Airline Tickets & Umrah Packages API Catalog

> **Scope**: Live Umrah Group Tickets board (`/all-departure-umrah.php` — **PRIMARY CRON-SYNC TARGET**), compact schedule table (`/compact_view.php`), One-Way Group Tickets (`/all-departure.php`), live seat/detail AJAX (`POST /ajax_view_detail.php`), seat-reservation mutation (`POST /ajax-book1.php`), modern & legacy Umrah Package matrices (`/package2/index.php`, `/package2/index-v2.php`, `/package/index.php`), and absent legacy/B2C routes (`404`).
> **Reconciled Count**: **15 unique contracts** (**10 live-verified** across **`14`** live HTTP calls + **5 static-only**). Zero booking or seat-hold mutations were executed.
> **Sync Summary**: 100% of Al-Saboor's active cron-syncable inventory (`43` Saudia Umrah blocks, `772` available / `1,972` total seats, `PKR 185,000–190,000`) is served in a **single authenticated `GET /all-departure-umrah.php` (`747 KB`)**. One-Way groups (`0`) and Umrah packages (`0`) are empty.

---

## 1. Live-Verified Contracts (10 Contracts / 14 Live Requests)

### 1.1 `GET /all-departure-umrah.php` (#16) — **PRIMARY CRON-SYNC TARGET**
- **Observed (2 live calls)**:
  1. **Authenticated**: `HTTP 200`, **`747,475 B` (`747 KB`)**, `710 ms`, `<title>Airline Groups - AL-SABOOR GROUP</title>`.
  2. **Unauthenticated (`56-unauth-all-departure-umrah.html`)**: `HTTP 302` → `Location: https://alsaboorportal.com/agent-login.php?red=1`, `0 B`, `751 ms` (properly auth-gated; **zero public PNR leak**).
- **DOM Structure & Critical Desktop-vs-Mobile Warning**:
  - Renders **`86` `<article class="full-width departure">` elements** representing **`43` unique Saudia (`SV`) blocks**, duplicated twice:
    - **`43` Desktop articles** (inside `<span class="lap">`): carry exact `data-sector` (`LHE-JED-LHE` ×20, `MUX-JED-MUX` ×18, `ISB-JED-ISB` ×5), exact 24h `HH:MM` departure & arrival times (e.g. `01:35 05:15`), and per-leg baggage strings (`46-KG Baggage` or `23-KG Baggage`).
    - **`43` Mobile articles**: set `data-sector="UMRAH GROUP"` and **truncate/round EVERY flight time to the whole hour (`01:35` → `0100`, `05:15` → `0500`, `16:35` → `1600`, `19:55` → `1900`)** on `43/43` blocks! **Sync parsers MUST filter strictly to Desktop articles (`span.lap article.departure` or `data-sector !== "UMRAH GROUP"`) and NEVER read mobile DOM.**
- **`.booknow` Button `data-*` Attribute Schema (Exact Specimen `AG-806`, Redacted)**:
  ```html
  <a class="gradient_button btn booknow"
     data-tour_id="806"         data-fixid="806"
     data-agentid="43"          data-sup="IDARA AL HARMAIN PVT LTD"
     data-airline="SAUDI ARABIAN AIRLINES"
     data-group_name="SAUDI ARABIAN AIRLINES-LHE-JED-LHE"
     data-group_cat="UMRAH GROUP"
     data-currency="PKR"        data-reo="1"
     data-price="185000"        data-adult_pkr="185000"
     data-pchild="1"            data-child_pkr="1"
     data-pinfant="1"           data-infant_pkr="1"
     data-seat_check="1"        data-ava_seats="1"      data-tot_seats="51"
     data-pnr_1="<REDACTED_PNR>">
  ```
- **Observed Data Quirks & Leaks**:
  - **`SEC-02`**: Leaks live 6-char Saudia airline PNRs (`data-pnr_1`) and upstream supplier identity (`IDARA AL HARMAIN PVT LTD` [`agentid=43`, `24` blocks] and `ROD TRAVEL` [`agentid=44`, `19` blocks]) on **`43/43` blocks**.
  - **1 PKR Child/Infant Bug**: `data-pchild="1"`, `data-child_pkr="1"`, `data-pinfant="1"`, `data-infant_pkr="1"` on **`43/43` blocks** — client JS (`add_row_chlid`, `add_row_in`) literally multiplies `childs * 1` and `infants * 1`!
  - **Net B2B Equality**: `data-adult_pkr === data-price` on `43/43` blocks (`PKR 185,000` ×23, `PKR 190,000` ×20; zero wholesale-vs-sell spread leaked).
  - **Bare Numeric Flight Numbers**: `25/43` blocks omit the `SV` prefix (`739/734`, `801/800`, `727/722`, `723/726`).
  - **Client Age & Cap Rules**: Inline JS enforces `Child <= 4380 days` (`12y`) and `Infant <= 730 days` (`2y`) on departure date, with modal seat input clamped to `min=1, max=5`.

### 1.2 `GET /compact_view.php` (#17)
- **Observed**: `HTTP 200`, `160,560 B`, `689 ms`, `<title>Airline Groups - AL-SABOOR GROUP</title>`.
- **Role**: Renders all `43` Saudia Umrah blocks as a compact 8-column HTML `<table>` (`Airline` logo `alt="Fly Booking"`, `Flights` e.g. `739/734` / `SV735/738`, `Sector`, `OB` date, `IB` date, `Dept. time` e.g. `01:35/03:05`, `Days`, `Seats`).
- **Why NOT Suitable as Primary Sync Source**: Despite being `4.65×` smaller than `/all-departure-umrah.php`, `/compact_view.php` **omits `fixid`, PKR price, arrival times, per-leg baggage (`23-KG` vs `46-KG`), `tot_seats`, and upstream `data-sup`**. Useful only as an optional ultra-light availability change check.

### 1.3 `GET /all-departure.php` (#18)
- **Observed**: `HTTP 200`, `108,906 B`, `830 ms`, `<title>Airline Groups - AL-SABOOR GROUP</title>`.
- **Live Inventory**: **`0`** live One-Way group ticket blocks (sidebar lists only `SAUDI ARABIAN AIRLINES`; shares identical `#form_submit` booking modal and `ajax_view_detail.php` / `ajax-book1.php` wiring).

### 1.4 `POST /ajax_view_detail.php` (#19)
- **Observed (2 live read-only modes verified on `fixid=806`)**:
  1. **Live Seat-Count Recheck (`26-ajax-view-detail-seats-806.txt`)**:
     - Request (`application/x-www-form-urlencoded`): `group_id=806&test=seats`
     - Response: `HTTP 200`, `2 B`, `517 ms` → verbatim plain text `"\n1"` (remaining seat integer, checked right before `ajax-book1.php`).
  2. **Booking Modal Detail Fragment (`27-ajax-view-detail-tabel-806.html`)**:
     - Request (`application/x-www-form-urlencoded`): `fixid=806&testing=tabel`
     - Response: `HTTP 200`, `4,046 B`, `693 ms` → single `<article class="full-width departure">` HTML fragment confirming `data-price="185000"`, `data-p_child="1"`, `data-p_infants="1"`, `data-sup="IDARA AL HARMAIN PVT LTD"`, `data-agent="43"`, both legs (`739 02JAN LHE-JED 01:35 05:15 46-KG Baggage` / `734 22JAN JED-LHE 03:05 09:45 46-KG Baggage`), `Seats Available: 1`, commented `<!--Total Seats: 51-->`, and leftover KPT `alt="Kahror Pacca"` on the airline logo `<img>`.

### 1.5 `GET /package2/index.php` (#20)
- **Observed (3 live calls)**:
  - Default (`08-package2-index.html`): `HTTP 200`, `53,055 B`, `533 ms`.
  - `?comtype=0` (`29-package2-comtype0.html`): `HTTP 200`, `53,055 B`, `693 ms`.
  - `?comtype=1` (`30-package2-comtype1.html`): `HTTP 200`, `53,055 B`, `577 ms`.
- **Finding**: Identical `53,055 B` response across all three variants (`comtype` ignored); **`0` live Umrah packages**. `<title>Umrah Packages 1447 Hijri | Alsaboor Travels</title>`.

### 1.6 `GET /package2/index-v2.php` (#21)
- **Observed**: `HTTP 200`, `77,109 B`, `626 ms`, `<title>Umrah Packages 1447 Hijri | Alsaboor Travels</title>`.
- **Finding**: **`0` live Umrah packages**. Adds a client-side PKR markup calculator input (`#markupAmount`) and links checkout JS to `confirm-package-old.php?package_id=...`.

### 1.7 `GET /package/index.php` (#22)
- **Observed**: `HTTP 200`, `70,551 B`, `870 ms`, `<title>Umrah Packages - KPT</title>` (cross-portal KPT template contamination). **`0` live packages**.

### 1.8 Absent Legacy & B2C Routes (#23–#25)
- `GET /umrah-packages.php` (#23): `HTTP 404`, `4,511 B`, `699 ms`.
- `GET /all-departure-b2c.php` (#24): `HTTP 404`, `4,511 B`, `693 ms`.
- `GET /all-departure-umrah-b2c.php` (#25): `HTTP 404`, `4,511 B`, `917 ms`.

---

## 2. Static-Only Contracts (5 Contracts — NEVER CALLED)

| # | Method | Path | Source Files | Payload / Mutation Semantics |
| :-: | :---: | :--- | :--- | :--- |
| 26 | `POST` | `/ajax-book1.php` | `05/06/07-all-departure*.html` | **WRITE (Seat Hold)**: `application/x-www-form-urlencoded` `{ booked_seats, seat_rs, agent_id, fix_dep_id }` → JSON `{"success":"1"}`. Invoked right after `ajax_view_detail.php` `test=seats` confirms `t_seat >= total_seat_in`. Zero CSRF token (`SEC-05`). |
| 27 | `POST` | `/all-departure-umrah.php` | `06-all-departure-umrah.html` | **WRITE (Umrah Group Booking Commit)**: `#form_submit` (`multipart/form-data`) posting `19` hidden inputs (`no_of_seat`, `seat_rs`, `agent_id`, `fix_dep_id`, `p_child`, `p_infant`, `price`, `adult_pkr`, `child_pkr`, `infant_pkr`, `reo`, `group_cat_hid`, `group_name_hid`, `airline`, `departure`, `currency`, `pnr_1`, `pnr_2`, `book_now`) + dynamically appended Adult/Child/Infant passport fields & file attachments. |
| 28 | `POST` | `/all-departure.php` | `05-all-departure.html`, `40-flights-search-hop1.html` (`#gb_form`) | **WRITE (OW Group Booking Commit)**: Identical 19-hidden-input `multipart/form-data` commit; also embedded as `#gb_form` inside `/flights/snrd.php`. |
| 29 | `POST` | `/compact_view.php` | `07-compact-view.html` | **WRITE**: Identical `#form_submit` self-POST booking modal. |
| 30 | `GET` | `/package2/confirm-package-old.php` | `08/09/29/30-package2-*.html` | Package checkout target (`?package_id=&hotel_id=&room_type=&price=`); currently unreachable because `0` packages are active. |
