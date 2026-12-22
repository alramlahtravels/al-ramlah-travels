# 04C — Group Airline Ticket Endpoints

## 1. `GET /all-departure-umrah.php` (Group Tickets V1 — Full SSR)

- **Auth**: Session
- **Observed Live Response**:
  - Status: `200 OK`, `722.3 KB` HTML.
  - Renders **46 unique Umrah round-trip group flights** (`92` `.booknow` buttons = 46 desktop + 46 mobile).
  - **Wholesale Cost & PNR Leak**: Every `.booknow` button exposes both selling prices (`data-price`, `data-pchild`, `data-pinfant`) AND UpSky's internal buying costs (`data-adult_pkr`, `data-child_pkr`, `data-infant_pkr`), plus `data-pnr_1="<REDACTED_PNR>"`, `data-ava_seats`, `data-tot_seats`, `data-agentid="<REDACTED>"`.
  - **V1 (`46` flights) vs V2 (`47` flights) Exact Diff**: V1 enforces a strict `departure_date >= CURDATE()` filter (`24 Dec 2026` onwards), whereas V2 (`ajax-groups-new.php`) leaks 1 additional **3-day-expired past departure**: `fixid=3769` (`AIRBLUE-LHE-JED-LHE`, `PA 470 / PA 471`, `20d`, `18 Dec 2026`, `1/6` seats, `PKR 175,000` buy = `175,000` sell).
  - **`.callnow` Forensics**: `.callnow` exists **only** in a dead shared CSS rule (`.booknow,.callnow { font-size: 8px; }`); `0` `.callnow` buttons or JS click listeners exist in V1 or V2 (`100%` of rows render `.booknow`).

---

## 2. `GET /groups-by-filter-new.php` (Group Tickets V2 Shell & Regional Sub-Tab Bars)

- **Auth**: Session
- **3 Conflicting Sub-Navigation Bars Discovered in HTML**:
  1. **Desktop Bar (`.desk-view`)**: Renders 4 visible tabs (`All Groups`, `Umrah`, `KSA One Way`, `UAE One Way`) + **2 commented-out tabs** (`Oman One Way`, `UK One Way`).
  2. **Mobile Bar (`.mob-view`)**: Renders **all 6 tabs live** (`All Groups`, `Umrah`, `KSA One Way`, `UAE One Way`, `Oman One Way`, `UK One Way`) with **different `db_type` strings** than desktop!
  3. **Commented Legacy Bar inside `ajax-groups-new.php`**: Contains `Bahrain One Way` with a broken empty `href="?top_filters="` (`0` Qatar or Kuwait tabs exist anywhere in the codebase).
- **Critical `groups-by-filter-new.php` JS Forwarding Bug**: The parent page's inline jQuery loader extracts ONLY `groups`, `top_filters`, `tn_type`, `fam_type`, and `db_type` from `window.location.search` and **silently drops `select_option=1` and `api_type=amaar`** when calling `ajax-groups-new.php`!

| Navigation Source | `groups` | `top_filters` | `tn_type` | `fam_type` | `db_type` | Extra URL Params (Dropped by JS) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Navbar `Umrah Group Tickets` (V2 link)** | `""` | `Umrah` | `UMRAH` | `UMRAH` | `Umrah` | — |
| **In-Page `.desk-view` / `.mob-view` `All Groups`** | `all` | `""` | `""` | `""` | `""` | — |
| **In-Page `.desk-view` / `.mob-view` `Umrah` Tab (BROKEN!)** | `""` | `Umrah` | `UMRAH` | `UMRAH` | `UMRAH GROUP` | `select_option=1&api_type=amaar` |
| **Navbar `KSA Oneway`** | `""` | `KSA-One-Way` | `KSA ONEWAY` | `KSA ONEWAY` | `KSA-One-Way` | — |
| **In-Page `.desk-view` / `.mob-view` `KSA One Way`** | `""` | `KSA-One-Way` | `KSA ONEWAY` | `KSA ONEWAY` | `ONE WAY GROUP` | `select_option=1&api_type=amaar` |
| **Navbar `UAE Oneway`** | `""` | `UAE-One-Way` | `UAE` | `UAE` | `UAE-One-Way` | — |
| **In-Page `.desk-view` / `.mob-view` `UAE One Way`** | `""` | `UAE-One-Way` | `UAE` | `UAE` | `UAE ONE WAY GROUP` | `select_option=1&api_type=amaar` |
| **Commented `.desk-view` `Oman One Way`** | `""` | `OM-One-Way` | `""` | `""` | `OM-One-Way` | — |
| **Live `.mob-view` `Oman One Way`** | `""` | `OM-One-Way` | `""` | `""` | `OMAN ONE WAY GROUP` | — |
| **Commented `.desk-view` `UK One Way`** | `""` | `UK-One-Way` | `""` | `""` | `UK-One-Way` | — |
| **Live `.mob-view` `UK One Way`** | `""` | `UK-One-Way` | `""` | `""` | `UK ONE WAY GROUP` | — |
| **Commented `ajax-groups-new.php` `Bahrain One Way`** | `""` | `""` | `""` | `""` | `""` | — |

> **Architectural Insight on Upstream Consolidator Feeds**: The query parameters expose the **3 upstream external B2B ticket APIs** wired into Journey Online's multi-source aggregator (`data-api="2"`): `tn_type` (**TravelNeedz / Travel Network**), `fam_type` (**FAM / Fly Al-Madinah**), and `api_type=amaar` (**Amaar Travels**), alongside `db_type` (UpSky's local MySQL table, `data-api="0"`).

- **Observed Live Response**: `200 OK`, `~138–310 KB` shell HTML + skeleton loader; immediately calls `GET /ajax-groups-new.php` via jQuery `.load()`.

---

## 3. `GET /ajax-groups-new.php` (Group Tickets V2 AJAX Hydrator — All 12 Combos Verified)

- **Auth**: Session
- **Query Params**: `groups`, `top_filters`, `tn_type`, `fam_type`, `db_type` (plus tested directly with `select_option=1&api_type=amaar`).
- **Exhaustive Pass-2 Live Matrix (12/12 Parameter Combinations)**:
  - **`?groups=all`** (`298,422 B`, `x-processing-time: 3.370s`) and **`?top_filters=Umrah&tn_type=UMRAH&fam_type=UMRAH&db_type=Umrah`** (`298,422 B`, `x-processing-time: 3.071s`): Both return the **exact same 47 Umrah rows** (`43` Saudia + `4` Airblue; `data-api="0"` on `47/47` rows; `0` non-Umrah rows exist anywhere in `groups=all`).
  - **In-Page `"Umrah"` Tab (`?top_filters=Umrah&tn_type=UMRAH&fam_type=UMRAH&db_type=UMRAH+GROUP&select_option=1&api_type=amaar`)**: Returns **`54,136 B` (`0` rows, `x-processing-time: 0.014s`)**! Because `ajax-groups-new.php` filters SQL `WHERE goup_type = $_GET['db_type']` (which is `"Umrah"`, whereas `"UMRAH GROUP"` is `group_cat`), clicking the `"Umrah"` sub-tab inside `groups-by-filter-new.php` wipes out all 47 flights!
  - **All KSA, UAE, Oman, UK & Bahrain Variants** (`db_type=KSA-One-Way`, `ONE WAY GROUP`, `UAE-One-Way`, `UAE ONE WAY GROUP`, `OM-One-Way`, `OMAN ONE WAY GROUP`, `UK-One-Way`, `UK ONE WAY GROUP`, and empty `?top_filters=`): All return **`200 OK`, `54,136 B` (`0` ticket rows, `x-processing-time: 0.006s – 0.010s`)**.
- **`.booknow` Button Schema (V2)**:
  `data-api` (`"0"` on all 47 live rows; JS only branches on `api == 2` vs `else` native DB — `data-api="1"` does not exist), `data-tour_id`, `data-fixid`, `data-adult_pkr`, `data-child_pkr`, `data-infant_pkr`, `data-reo`, `data-pchild`, `data-pinfant`, `data-currency`, `data-group_name`, `data-group_cat` (`"UMRAH GROUP"`), `data-seat_check`, `data-ava_seats`, `data-tot_seats`, `data-agentid` (`"<REDACTED>"`), `data-price`, `data-pnr_1` (`<REDACTED_PNR>`), `data-pnr_2`, `data-airline`, `data-goup_type` (`"Umrah"` — typo in UpSky HTML), `data-departure`, `data-deph` (`DD-MM-YYYY`), `data-group_price_detail_id` (`""` on all 47 rows).

---

## 4. `POST /ajax_view_detail.php` (Read-Only Flight Details & Live Seat Count)

- **Auth**: Session
- **Content-Type**: `application/x-www-form-urlencoded`

### Mode A — Flight Leg Details Table (`testing=tabel`)
- **Requests Verified Live**: `fixid=3663&testing=tabel` (Saudia), `fixid=3817&testing=tabel` (Airblue ISB), `fixid=3769&testing=tabel` (expired V2-only Airblue LHE).
- **Observed Live Responses**: `200 OK`, `4,011 – 4,056 bytes` HTML fragment containing:
  - **Saudia (`fixid=3663`)**: `<article data-price="175000" data-p_child="185000" data-p_infants="35000" data-sup="MAHAM" data-airline="SAUDI ARABIAN AIRLINES" data-sector="UMRAH GROUP" data-agent="<REDACTED>" data-category="185000,">` — `21` days, `assets/img/airline-logo/saudia.jpeg`, `1) SV 739 24DEC LHE-JED 01:35 05:15 23-KG Baggage`, `2) SV 738 13DEC JED-LHE 17:15 23:55 46-KG Baggage`, `Seats Available: 1`, `Dep Date: Thu 24 Dec 2026`.
  - **Airblue (`fixid=3817`)**: `<article data-price="179000" data-p_child="182000" data-p_infants="34999" data-sup="MAHAM" data-airline="AIRBLUE" data-sector="UMRAH GROUP" data-agent="<REDACTED>" data-category="182000,">` — `21` days, `assets/img/airline-logo/air-blue.png`, **`1) PA 270 27DEC ISB-JED 23:30 03:45 20-KG Baggage`**, **`2) PA 271 16JAN JED-ISB 05:00 12:10 30-KG Baggage`**, `Seats Available: 4`, `Dep Date: Sun 27 Dec 2026` (wholesale adult buy `179,000` vs sell `182,000` = `+3,000`; child buy `159,000` vs sell `182,000` = `+23,000`).
  - **Airblue Expired V2-Only (`fixid=3769`)**: `data-sup="MAHAM"`, `20` days, `1) PA 470 18DEC LHE-JED 23:00 03:15 20-KG Baggage`, `2) PA 471 07JAN JED-LHE 04:30 11:35 30-KG Baggage`, `Seats Available: 1` (commented `Total Seats: 6`), `Dep Date: Fri 18 Dec 2026`.

### Mode B — Live Remaining Seat Check (`test=seats`)
- **Requests Verified Live**: `group_id=3663&test=seats` → `" 1"` (`2 B`); `group_id=3817&test=seats` → `" 4"` (`2 B`).

---

## 5. `POST /ajax_api_call.php` (External Aggregator Slot & Hold Proxy — `data-api="2"`)

### Mode A — Fetch Open Seats Slot (Read-Only — Live Probed in Pass 2)
- **Request**: `fixid=3663&test=for%20seats%20slot`
- **Observed Live Response**: `200 OK`, `26 bytes` JSON:
  ```json
  {"error":"Invalid token."}
  ```
- **Forensic Proof**: UpSky's upstream partner API bearer token configured inside `ajax_api_call.php` / `ajax-groups-new.php` is currently **expired/invalid** (`{"error":"Invalid token."}`), which explains both why `ajax-groups-new.php` stalls for `3.07–3.37s` on Umrah/all queries and why `0` `data-api="2"` partner tickets are currently returned!
- **Client JS Expected Success Shape** (from `groups-by-filter-new.php` inline script):
  ```json
  { "message": "success", "tickets": { "open_seats_slot": "<slot_token>" } }
  ```

### Mode B — Hold Seats *(Mutating — Documented Statically Only, NEVER Invoked)*
- **Request**: `ticket_id=<fix_dep_id>&quantity=<total_seat_in>&open_seats_slot=<slot>&test=for%20hold%20seats`
- **Expected JSON Response**:
  ```json
  { "status": "success", "message": "...", "bal_seats": 10 }
  ```

---

## 6. `GET /compact_view.php`, `GET /all-departure.php` & Dead `GET /uaeoneway-group-booking.php`

- **`GET /compact_view.php`**: `200 OK`, `139.8 KB` HTML — printable single-table schedule of 46 Umrah group flights (`Airline | Flights | Sector | OB | IB | Dept. time | Days | Seats`), plus `window.print()` button and `#exampleModal` booking modal.
- **`GET /all-departure.php`**: `200 OK`, `107.2 KB` HTML — legacy One-Way Group Tickets V1 page (`0` active one-way flights; references `uaeoneway-group-booking.php` and `oneway-group-api.php` in inline script).
- **`GET /uaeoneway-group-booking.php`**: **`404 Not Found`** (`25 B`) — dead legacy endpoint referenced by `all-departure.php`.

---

## 7. `POST /ajax-book1.php` & Self-POST Modal Booking *(Mutating — Documented Statically Only)*

- **`POST /ajax-book1.php`**: Legacy quick-reserve AJAX (`booked_seats`, `seat_rs`, `agent_id`, `fix_dep_id` → JSON `{"success":"1"}`).
- **Self-POST on `all-departure-umrah.php` / `groups-by-filter-new.php` (`#form_submit`)**: Submits passenger arrays (`type[]` [`Mr`/`Mrs`/`Ms`/`Mstr`/`Miss`/`INF`], `given_name[]`, `sur_name[]`, `human_type[]` [`1`=Adult, `2`=Child, `3`=Infant], `pass_no[]`, `dob[]`, `doi[]`, `doe[]`, `attach[]`) alongside 25+ hidden group/price/PNR fields.
