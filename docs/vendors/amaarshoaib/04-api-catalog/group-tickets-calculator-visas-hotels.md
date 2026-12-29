# 04.2 — Group Tickets, Umrah Calculator, Hotels & Visas API Catalog

> **Scope**: All Group Airline Ticket boards (`/umrah-group-booking.php` **PRIMARY CRON-SYNC TARGET**, `/all-departure-umrah.php`, `/all-groups.php`, `/airline-groups.php` **[DO NOT SCRAPE — SWAPPED PRICE & `302` BODY LEAK!]**, `/compact_view.php`, empty OW boards, `/make-booking.php`, `POST /ajax_view_detail.php`, `POST /ajax-book1.php`), soft-404 package routes (`/umrah-packages.php`, `/package2/index.php`, `/package/index.php`), **live Umrah Calculator** (`/umrah_calculator.php`, `POST /ajax_index.php`, `POST /transport.php`, `POST /trate.php`), empty standalone hotel rate tables (`/makkah-hotels-rates.php`, `/madina-hotels-rates.php`), and `agent1.pk`-contaminated `/all-visas.php`.
> **Reconciled Count**: **37 unique contracts** (**22 live-verified** across **`34`** live HTTP calls + **15 static-only**) from our live read-only forensic capture (2026-12-28). Zero bookings or seat holds were executed.
> **Sync Summary**: 100% of Amaar Shoaib's live group ticket inventory (**`27` Saudia `SV` Umrah blocks**, `IDs 1215–1286`, `357` avail / `536` total seats, `100%` `ALTAQWA TRAVELS` [`agentId=53`], real Child `181k–190k` & Infant `32k` fares) is captured in **1 authenticated `GET /umrah-group-booking.php` (`317 KB`)**, plus optional `1/day` reference capture of **Umrah Visa `SAR 485 buy / SAR 500 sell`** and **Sharing Bus `SAR 65 buy / SAR 85 sell`** from `/umrah_calculator.php` + `/trate.php`.

---

## 1. Live-Verified Contracts (22 Contracts / 34 Live Requests)

### 1.1 `GET /umrah-group-booking.php` (#18) — **PRIMARY CRON-SYNC TARGET**
- **Observed (2 live calls)**:
  1. **Authenticated (Req #20)**: `HTTP 200`, **`316,964 B` (`317 KB`)**, `4,175 ms`, `<title>Amaar Shoaib Travels</title>`.
  2. **Unauthenticated (Req #63)**: `HTTP 302` → `Location: agent-login.php`, `1 B`, `556 ms` (calls `exit;` cleanly — **zero unauth PNR leak**).
- **Why PREFERRED Over `/airline-groups.php` and `/all-departure-umrah.php`**:
  - `33%` lighter than `/all-departure-umrah.php` (`317 KB` vs `476 KB`) and has **zero `.one-third` mobile `:00`-rounded duplicate articles**.
  - Every row renders clean desktop leg times (`HH:MM`), exact `MUX-JED` / `JED-RUH` / `RUH-LHE` routes, AND `.booknow` attributes where **`data-price` is the TRUE selling price** (`179500` on `AG-1230`, `185000` on `AG-1286`) while **`data-adult_pkr` is the leaked wholesale buying cost** (`185000` on `AG-1230`, `177000` on `AG-1286`)!
  - **Parser Note**: Each of the `27` rows emits `2` hidden `<button class="... d-none booknow">` elements (`54` total buttons) beside the visible `<a href="make-booking.php?id=...&grp=UMRAH GROUP">Book Now</a>` link — deduplicate strictly by integer `data-fixid`.
- **Exact `.booknow` Button Attribute Schema (Specimen `AG-1230`, Redacted)**:
  ```html
  <button type="button" class="btn btn-primary btn-sm d-none booknow"
          data-tour_id="1230"        data-fixid="1230"
          data-agentid="53"          data-airline="SAUDI ARABIAN AIRLINES"
          data-group_name="SAUDI ARABIAN AIRLINES-LHE-JED-LHE"
          data-group_cat="UMRAH GROUP"
          data-currency="PKR"        data-reo="1"
          data-price="179500"        data-adult_pkr="185000"
          data-pchild="183000"       data-child_pkr="185000"
          data-pinfant="32000"       data-infant_pkr="32000"
          data-seat_check="1"        data-ava_seats="2"      data-tot_seats="11"
          data-departure="31 Dec 2026" data-deph="31-12-2026"
          data-pnr_1="<REDACTED_PNR>" data-pnr_2="">
  ```
- **Filter Dropdown Artifacts**: `dep_date` lists `29` dates including stray future row `2028-07-23`; `airline` lists `10` carriers (`AIR ARABIA`, `AIR CANADA`, `PIA`, `JAZEERA AIRWAYS`, `FLY JINNAH`, `AIRBLUE`, `AIR SIAL`, `SERENE AIR`, `SALAM AIR`, `SAUDI ARABIAN AIRLINES`); `sector` lists **ONLY** `value="4"` = `Lahore-jeddah-Lahore` (root cause of hardcoded `LHE-JED-LHE` on Multan rows!).

### 1.2 `GET /all-departure-umrah.php` (#19) & `GET /all-groups.php` (#20)
- **`/all-departure-umrah.php` (Req #28)**: `HTTP 200`, **`476,082 B`**, `4,260 ms`, `<title>Airline Groups - Amaar Shoaib Travels</title>` — alternative full-fidelity scrape target; renders `54` `<article class="... departure">` elements (`27` desktop with `HH:MM` + `27` mobile `.one-third` cards rounding EVERY time to `:00` [`21:15→2100`, `00:55→0000`] and setting `data-sector="UMRAH GROUP"`). Also exposes `data-sup="ALTAQWA TRAVELS"` on desktop `<article>` tags and hotlinks `b2b-kpttravels.com/assets/img/loader-plane.gif`.
- **`/all-groups.php` (Req #24)**: `HTTP 200`, `308,540 B`, `4,157 ms` — unified board mirroring the identical `27` Saudia Umrah blocks (`0` OW blocks).

### 1.3 `GET /airline-groups.php` (#21) — **CRITICAL `302` BODY LEAK & SWAPPED PRICE TRAP (DO NOT SCRAPE!)**
- **Observed (6 live calls)**:
  - Auth default (Req #6): `200`, `289,525 B`, `1,078 ms` (`27` blocks).
  - Auth `?type=umrah` (Req #7): `200`, `289,545 B`, `916 ms` (`27` blocks).
  - Auth `?type=ksa` / `uae` / `mus` (Reqs #8–#10): `200`, `47,419 B` each (`0` blocks).
  - **Unauthenticated (Req #62)**: `HTTP 302` → `Location: agent-login.php` **WITH FULL `288,895 B` INVENTORY BODY LEAKED (`AST-SEC-01`)**! Missing PHP `exit;` after `header("Location: ...")` dumps all `27` blocks, `54` `data-sup="ALTAQWA TRAVELS"` tags, wholesale costs, and selling prices to any unauthenticated HTTP client that does not follow redirects!
- **Two Severe Parser Traps**:
  1. **Swapped `data-price` vs `data-category` (`AST-BUG-01`)**: `<article>` sets `data-price` to **wholesale buying cost** (`185000` on `AG-1230`, `177000` on `AG-1286`, `183000` on `AG-1249`, `190000` on `AG-1241/1245`), while `data-category` holds the **selling price with a trailing comma** (`"179500,"`, `"185000,"`, `"181000,"`, `"191000,"`)!
  2. **Hardcoded `data-sector="LHE-JED-LHE"` (`AST-BUG-02`)**: Emits `data-sector="LHE-JED-LHE"` even on all `3` Multan blocks (`AG-1249`, `AG-1248`, `AG-1217` — legs `SV:801 MUX-JED` / `SV:800 JED-MUX`). Also loads `5` conflicting jQuery versions on one page!

### 1.4 `GET /compact_view.php` (#22) & Empty One-Way Boards (#23–#26)
- **`/compact_view.php` (Req #29)**: `200`, `118,222 B`, `4,292 ms` — renders `27` stripped `<tr>` rows (`Flights`, `Sector`, `OB`, `IB`, `Dept. time`, `Days`, `Seats`) omitting `fixid`, prices, arrival times, and baggage. Contains `https://agent1.pk/my-profile.php` & `b2b-kpttravels.com` loader GIF.
- **Empty One-Way Boards (`0` rows each)**: `/oneway-group-booking.php` (#23, Req #18: `97,826 B`), `/uaeoneway-group-booking.php` (#24, Req #19: `97,912 B`), `/muscat-group-booking.php` (#25, Req #25: `98,027 B`), `/all-departure.php` (#26, Req #21: `95,496 B`, `8`-airline sidebar).

### 1.5 `GET /make-booking.php` (#27) & `POST /ajax_view_detail.php` (#28)
- **`/make-booking.php` (3 live calls)**:
  - `?id=1230&grp=UMRAH` (Req #16: `48,760 B`) & `?id=1286&grp=UMRAH` (Req #17: `48,762 B`): **FAILS DB lookup** because server requires exact `grp=UMRAH%20GROUP` — renders blank prices, `Dep Date Thu 01 Jan 1970`, and **negative seat counts (`seats=-9` / `-28`)** (`AST-BUG-07`).
  - `?id=1230&grp=UMRAH%20GROUP` (Req #22: `48,853 B`): Loads valid `#sector_form` (`20` fields) leaking editable hidden `adult_price=179500`, `child_price=183000`, `infant_price=32000`, `s_currency=PKR`, `seats=2`, `agent_id=1010`, `pnr_1=<REDACTED_PNR>` (`AST-SEC-04`), plus `2` bugs: JS `max = ava_seats - (child_count + infant_count)` wrongly deducts seatless infants from seats, and payment deadline prints **`Thu 01 Jan 1970 05:00`** (`AST-BUG-05`).
- **`POST /ajax_view_detail.php` (2 live calls on `AG-1230`)**:
  - `group_id=1230&test=seats` (Req #43): `200`, `1 B` (`"\n"` — blank response, unlike Al-Saboor's numeric seat echo).
  - `fixid=1230&testing=tabel` (Req #44): `200`, `2,858 B` HTML fragment echoing swapped `data-price="185000"` (cost) vs `data-category="179500,"` (sell), `data-sup="ALTAQWA TRAVELS"`, `data-agent="53"`, `alt="Kahror Pacca"`, and desktop legs `SV:737 23-KG` / `SV:738 46-KG`.

### 1.6 Soft-404 Package Routes (#29–#31)
- `GET /umrah-packages.php` (#29, Req #23), `GET /package2/index.php` (#30, Req #26), `GET /package/index.php` (#31, Req #27): All return `HTTP 200`, `46,395 B` (`.htaccess` soft-404 rewrite to `/index.php`; **`0` live Umrah packages**).

### 1.7 Live Umrah Calculator & AJAX Rate Endpoints (#32–#35) — **Live SAR Reference Rates!**
- **`GET /umrah_calculator.php` (#32, Req #11)**: `HTTP 200`, `66,258 B`, `576 ms` — LIVE calculator (unlike Al-Saboor's broken `302` loop!). Renders `38`-field form → `POST confirm-package.php` leaking:
  - **Umrah Visa (`value="1,Umrah"`)**: `data-adult-buy="485"` / `data-adult-sell="500"` / `data-child-buy="485"` / `data-child-sell="500"` **SAR** (`+15 SAR` margin leaked in DOM, `AST-SEC-07`).
  - **Cities**: `57 = MAKKAH`, `58 = MADINA` (`nights` `1..30`, `room_row_type = private | sharing`).
  - **Transport Vehicle**: `data-id="1"`, `value="1-Sharing Bus"` (`Sharing Bus`).
- **`POST /ajax_index.php` (#33, 4 live calls — Reqs #40, #41, #51, #52)**: `{ city_id: 57|58, test: "city", type: "private"|"sharing" }` → returns `38 B` `<option value=''>Select Hotel</option>` (Private) and `44 B` `<option value=''>No Hotel Available</option>` (Sharing) for both cities (**`0` live calculator hotels**). Also supports `{ hotel_id, test, type }` room lookup.
- **`POST /transport.php` (#34, Req #42)**: `{ vehicle: 1 }` → `200`, `103 B`, `840 ms`:
  ```html
  <option value=''>Select Route</option><option value='jed mak med mak jed'>jed mak med mak jed</option>
  ```
- **`POST /trate.php` (#35, Req #50)**: `{ route: "jed mak med mak jed", vehicle: 1 }` → `200`, `37 B`, `796 ms` (`AST-SEC-07` wholesale leak):
  ```json
  {"rate":"65.00","selling_rate":"85"}
  ```

### 1.8 Empty Hotels & Agent1-Contaminated Visas (#36–#39)
- **`GET /makkah-hotels-rates.php` (#36, Req #12)** & **`POST /makkah-hotels-rates.php` (#37, Req #53)**: `200`, `21,189 B` / `21,206 B` — **`0` hotel rate rows** even after filtering on dropdown artifact `Badar Al Masa` (`distances: 600.00, 200.00`).
- **`GET /madina-hotels-rates.php` (#38, Req #13)**: `200`, `21,188 B` — **`0` hotel rate rows**; dropdown holds residual artifact `kayan al masi` (`distances: 600.00, 200.00`).
- **`GET /all-visas.php` (#39, Req #69)**: `200`, `67,823 B`, `561 ms`, **`<title>All Visas Suppliers Rates at Agent1 | Best B2b Marketplace for Travel Agents</title>`** — `0` live visas and `4` active JS redirects to `https://agent1.pk/all-visas.php`.

---

## 2. Static-Only Contracts (15 Contracts — NEVER CALLED)

| # | Method | Path | Source Pages | Payload / Mutation Semantics |
| :-: | :---: | :--- | :--- | :--- |
| 40 | `POST` | `/ajax-book1.php` | All group boards | **WRITE (Seat Hold)**: `{ booked_seats, seat_rs, agent_id, fix_dep_id }`. Zero CSRF. |
| 41 | `POST` | `/make-booking.php` | `/make-booking.php` | **WRITE (Group Booking Commit)**: `#sector_form` (`20` fields incl. editable hidden `adult_price`, `child_price`, `infant_price`, `pnr_1`, `agent_id`, `group_id` — `AST-SEC-04`). |
| 42 | `POST` | `/umrah-group-booking.php` | `/umrah-group-booking.php` | **WRITE**: `#form_submit` `19`-field `multipart/form-data` booking modal. |
| 43 | `POST` | `/all-departure-umrah.php` | `/all-departure-umrah.php` | **WRITE**: `#form_submit` `19`-field `multipart/form-data` booking modal. |
| 44 | `POST` | `/all-groups.php` | `/all-groups.php` | **WRITE**: `#form_submit` `19`-field `multipart/form-data` booking modal. |
| 45 | `POST` | `/oneway-group-booking.php` | `/oneway-group-booking.php` | **WRITE**: `#form_submit` `19`-field `multipart/form-data` booking modal. |
| 46 | `POST` | `/uaeoneway-group-booking.php` | `/uaeoneway-group-booking.php` | **WRITE**: `#form_submit` `19`-field `multipart/form-data` booking modal. |
| 47 | `POST` | `/muscat-group-booking.php` | `/muscat-group-booking.php` | **WRITE**: `#form_submit` `19`-field `multipart/form-data` booking modal. |
| 48 | `POST` | `/all-departure.php` | `/all-departure.php` | **WRITE**: `#form_submit` `19`-field `multipart/form-data` booking modal. |
| 49 | `POST` | `/compact_view.php` | `/compact_view.php` | **WRITE**: `#form_submit` `19`-field `multipart/form-data` booking modal. |
| 50 | `POST` | `/confirm-package.php` | `/umrah_calculator.php` | **WRITE**: `38`-field `multipart/form-data` calculator package checkout (`adults`, `childs`, `visa_type`, `avisa_selling`, `avisa_buying`, `city[]`, `hotel[]`, `nights[]`, `vehicle`, `route`, `rates`, `rate`, `form_submit`). |
| 51 | `POST` | `/madina-hotels-rates.php` | `/madina-hotels-rates.php` | Sidebar filter self-POST (`rating`, `distance`, `hotel`, `subtn`). |
| 52 | `POST` | `/all-visas.php` | `/all-visas.php` | **WRITE**: `14`-field `multipart/form-data` `book_now_visa` + `2` legacy admin description forms. |
| 53 | `GET` | `/ticket-print.php` | `/make-booking.php` | Printable ticket link (`?booking_id=&demo=1&cust=1`). |
| 54 | `GET` | `/all_ticket-new-last.php` | `/*-group-booking.php`, `/all-groups.php` | Printable group voucher link (`?booking_id=&demo=1&cust=1`). |
