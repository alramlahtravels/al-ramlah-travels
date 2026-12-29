# 04.3 — Group Airline Tickets Inventory, Seat Availability, Bookings & Airlines CRUD (`www.alhaidertravel.pk`)

> **Domain Scope**: **19 unique contracts** (**5 live-verified** across **`13` live HTTP requests** + **14 statically extracted**, zero write mutations executed).
> **Reconciliation**: Matches [README.md](./README.md) rows `#33`–`#51` 1:1.
> **CRITICAL SECURITY ALERT (OWASP API3:2023 / BOLA)**: `GET /admin/booking/groups?type=0&airline_id=0&dept_date=&sector_name=&sectors=true` (AJAX JSON) leaks **`166` third-party bookings** and **`196` passenger records (`176` live passport numbers, `171` DOBs, agency contacts, fares, discounts)** accounting for **`673,487 B` (`96.5%`) of the `697,861 B` wire payload**, plus live 6-char airline PNRs on **`22 / 22` (`100%`)** active blocks! Zero PII or live PNRs are reproduced below.

---

## 1. Domain Contract Summary (`19` Contracts)

| # | Method | Path (`www.alhaidertravel.pk`) | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 33 | `GET` | `/admin/booking/groups` | Session | **200 Live 8× + 401 Live 1×** | Dual HTML/JSON board; JSON returns `{ sectors, filteredRecords }` (CRITICAL BOLA leak!) |
| 34 | `GET` | `/admin/booking/create/{group_id}` | Session | **200 Live (#19: 29,571 B, 502 ms)** | Blade shell mounting `<bookings-create :group :auth :agencies>` (still leaks `pnr`!) |
| 35 | `POST` | `/check/available_seats` | Session | **200 Live (#26: 11 B, 614 ms)** | Read-only live seat probe `{ group_id: 3840 }` → `{"seats":3}` |
| 36 | `POST` | `/admin/booking/store` | Session | Static (**WRITE — NEVER CALLED**) | Creates HOLD (`status: 0`) booking (`bookings-create` `route` prop) |
| 37 | `GET` | `/admin/bookings` | Session | **200 Live (#11: 24,890 B, 376 ms)** | Blade shell mounting `<agent-bookings-index>` |
| 38 | `POST` | `/admin/bookings` | Session | **200 Live (#20: `?page=1`, 558 B, 431 ms)** | Read-only paginated booking search (`per_page: 15`, `total: 0` for `#3668`) |
| 39 | `GET` | `/admin/booking/show/{id}` | Session | Static (`agent-bookings-index`/`bookings-index`) | Booking detail Blade view |
| 40 | `POST` | `/admin/booking/show/{id}` | Session | Static (`agent-booking-show`/`bookings-show`) | Fetches `{ booking, admins?, me?, logs? }` JSON |
| 41 | `POST` | `/admin/booking/update/{id}` | Session/Admin | Static (**WRITE — NEVER CALLED**) | Multi-mode booking/passenger mutation (`6` `type` payloads) |
| 42 | `PATCH` | `/admin/booking/cancel/{id}` | Session | Static (**WRITE — NEVER CALLED**) | Agent hold cancellation (`status: 0 -> 3`) |
| 43 | `GET` | `/admin/ticket/{id}` | Session | Static (`agent-bookings-index`/`bookings-create`) | Printable e-ticket; add `?print_with_fares=yes` for invoice |
| 44 | `GET` | `/admin/get_filter_options` | Admin | Static (`bookings-index`/`booking-payments-index`) | Returns `{ admins, sectors }` for admin filter dropdowns |
| 45 | `POST` | `/admin/group/store` | Admin | Static (**WRITE — NEVER CALLED**) | Creates new group block + `group_details[]` (`groups-create`) |
| 46 | `GET` | `/admin/group/edit/{id}` | Admin | Static (`groups-index`) | Edit group block Blade view |
| 47 | `POST` | `/admin/group/edit/{id}` | Admin | Static (`groups-edit` `{ id }`) | Returns `{ airlines, group_info }` with nested `details[]` |
| 48 | `POST` | `/admin/group/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Updates `{ group_info, group_details }` (`groups-edit`) |
| 49 | `POST` | `/admin/group/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes group block `{ id }` (`groups-index`) |
| 50 | `GET` | `/admin/airline/edit/{id}` | Admin | Static (`airlines-index`) | Edit airline & 5 passenger requirement switches (`airlines-edit`) |
| 51 | `POST` | `/admin/airline/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes airline `{ id }` (`airlines-index`) |

---

## 2. Live-Verified Endpoints (`5` Contracts / `13` Live Requests)

### 2.1 `GET /admin/booking/groups` (`9` Live Calls — Dual HTML / AJAX JSON)
- **Content Negotiation**:
  - **HTML Mode** (`Accept: text/html`, `#4`–`#8`): Returns `~25.3 KB` Sneat Blade shell mounting `<available-groups type="..." airline_id="0" dept_date="" sector_name="">` (`mod 3519`).
  - **AJAX JSON Mode** (`X-Requested-With: XMLHttpRequest` + `Accept: application/json`, `#10`, `#17`, `#18`): Returns `{ sectors: string[], filteredRecords: AirlineWithGroups[] }`.
  - **Unauthenticated Security Test** (`#27`, no cookies, `Accept: application/json`): Returned **`401 Unauthorized`** (`50 B`, `446 ms`, `{"message":"Unauthenticated. Please login again."}`).
- **Query Parameters**:
  - `type`: `0` (All), `UMRAH`, `KSA ONEWAY`, `UAE`, `MUSCAT`.
  - `airline_id`: `0` (All) or airline integer ID.
  - `dept_date`: Optional `YYYY-MM-DD`.
  - `sector_name`: Optional exact sector string (or `0`/empty for all).
  - `sectors`: `true` to populate top-level `sectors[]` dropdown list.
- **Live Telemetry Across All `9` Calls**:

| Req # | Query Parameters | Mode | Status | Bytes | Latency (ms) | Airlines | Groups | `sectors[]` |
| :-: | :--- | :---: | :---: | ---: | ---: | ---: | ---: | ---: |
| 4 | `?type=0&airline_id=0` | HTML | `200` | 25,361 | 882 | — | Blade shell | — |
| 5 | `?type=UMRAH&airline_id=0` | HTML | `200` | 25,365 | 553 | — | Blade shell | — |
| 6 | `?type=KSA%20ONEWAY&airline_id=0` | HTML | `200` | 25,370 | 631 | — | Blade shell | — |
| 7 | `?type=UAE&airline_id=0` | HTML | `200` | 25,363 | 628 | — | Blade shell | — |
| 8 | `?type=MUSCAT&airline_id=0` | HTML | `200` | 25,366 | 534 | — | Blade shell | — |
| 10 | `?type=0&airline_id=0&dept_date=&sector_name=&sectors=true` | **JSON** | `200` | **697,861** | **3,952** | **5** | **22** | **9** |
| 17 | `?type=UMRAH&airline_id=0&dept_date=&sector_name=&sectors=true` | **JSON** | `200` | 35 | 599 | 0 | **0** | 0 |
| 18 | `?type=MUSCAT&airline_id=0&dept_date=&sector_name=&sectors=true` | **JSON** | `200` | 35 | 444 | 0 | **0** | 0 |
| 27 | `?type=0&airline_id=0&dept_date=&sector_name=&sectors=true` (Unauth) | **JSON** | **`401`** | 50 | 446 | — | Auth-gated | — |

- **Sanitized Response Specimen (`GET /admin/booking/groups?type=0&...`, `bookings[]` & `pnr` STRIPPED)**:
  ```json
  {
    "sectors": ["ISB-DMM", "ISB-DXB", "ISB-MCT-JED", "ISB-MCT-RUH", "ISB-RUH", "LHE-DMM", "LHE-MCT-JED", "LHE-RUH", "PEW-RUH"],
    "filteredRecords": [
      {
        "id": 6,
        "airline_name": "AIR SIAL",
        "short_name": "PF",
        "passenger_name_sequence": "given_name",
        "require_passport_number": true,
        "require_passport_issue_date": false,
        "require_passport_expiry_date": true,
        "require_birth_date": true,
        "require_nationality": true,
        "path_type": "upload",
        "logo_path": "airlines/1711450750.png",
        "status": 1,
        "logo_url": "https://www.alhaidertravel.pk/storage/airlines/1711450750.png",
        "groups": [
          {
            "id": 3840,
            "airline_id": 6,
            "sector": "ISB-DXB",
            "type": "UAE",
            "dept_date": "2027-01-06",
            "dept_time": "11:20:00",
            "arv_date": null,
            "price": 84000,
            "price_on_call": 0,
            "purchase_price": null,
            "no_of_pax": 3,
            "available_no_of_pax": 3,
            "baggage": null,
            "meal": "No",
            "pnr": "<REDACTED_PNR>",
            "entry_date": "2026-12-04",
            "cancel_after_hour": 0,
            "status": 1,
            "effective_dept_date": "2027-01-06",
            "details": [
              {
                "id": 77658,
                "group_id": 3840,
                "sr": 1,
                "flight_no": "PF-784",
                "flight_date": "2027-01-06",
                "origin": "Islamabad",
                "destination": "Dubai",
                "seats": 10,
                "baggage": "20+7",
                "dept_time": "11:20:00",
                "arv_time": "14:00:00"
              }
            ],
            "bookings": "[STRIPPED_IN_MEMORY_CRITICAL_BOLA_LEAK]"
          }
        ]
      }
    ]
  }
  ```

### 2.2 `GET /admin/booking/create/{group_id}`
- **Live Capture**: `#19` (`GET /admin/booking/create/3840`, `29,571 B`, `200 OK`, `502 ms`).
- **Behavior**: Renders HTML Blade view embedding JSON props into `<bookings-create route="https://www.alhaidertravel.pk/admin/booking/store" :group="..." :agencies="[own agency]" :auth="{...user + roles + permissions}" group_id="3840">`. Notice `:group` here does **NOT** include the BOLA `bookings[]` array, though it still exposes live `pnr` (`<REDACTED_PNR>`).

### 2.3 `POST /check/available_seats`
- **Live Capture**: `#26` (`2026-12-28T07:57:38.641Z`, `200 OK`, `11 B`, `614 ms`, read-only check).
- **Request Body**: `{ "group_id": 3840 }` (with `X-CSRF-TOKEN` / `X-XSRF-TOKEN`).
- **Response Body**: `{"seats":3}`.
- **Client Validation Rule (`bookings-create` `mod 3022`)**: Computes `needed = parseInt(adults || 0) + parseInt(child || 0)` (infants = `0` seats) and blocks passenger form expansion if `needed > seats` (*"Seats not available!"*).

### 2.4 `GET /admin/bookings` & `POST /admin/bookings?page={n}`
- **`GET /admin/bookings`** (`#11`, `24,890 B`, `200 OK`, `376 ms`): Renders `<agent-bookings-index :route="'https://www.alhaidertravel.pk/admin/bookings'" group_id="">` (`mod 1671`).
- **`POST /admin/bookings?page=1`** (`#20`, `558 B`, `200 OK`, `431 ms`):
  - **Request Body**: `{ "keyword": null, "dept_date": null, "status": { "label": "All", "value": "-1" } }` (allowed statuses: `-1` All, `0` Hold, `1` Confirmed, `3` Canceled; admin `bookings-index` adds `10` Partially Sold & `2` Refunded + `follower_admin`).
  - **Live Response (`#3668`)**: Standard Laravel paginator `{ "bookings": { "current_page": 1, "data": [], "per_page": 15, "total": 0, ... } }`.

---

## 3. Static-Only Contracts (`14` Contracts — Never Invoked)

### 3.1 Booking Commit, Detail, Multi-Mode Update, Cancel & E-Ticket (`7` Contracts)
1. **`POST /admin/booking/store`** (**WRITE — NEVER CALLED**, `bookings-create` `mod 3022`):
   - **Payload**: `{ group_id, agency_info: { group_id, agency_name, email, mobile, created_by_id, adults, child, infant, fares, agent_notes }, booking_details: [{ uid, type, surname, given_name, title, passport_no, doi, dob, doe, nationality }] }`.
   - **Behavior**: Creates booking in `HOLD` (`status = 0`), sets `source = "direct"`, returns `{ success: true, data: { id, auto_cancel_after } }`, displays SweetAlert with payment deadline, and opens `/admin/ticket/{id}` in a new tab.
2. **`GET /admin/booking/show/{id}`** & **`POST /admin/booking/show/{id}`** (`agent-booking-show` `mod 831`, `bookings-show` `mod 7525`):
   - HTML view loads Vue detail component, which fires `POST /admin/booking/show/{id}` returning `{ booking, admins, me, logs }`.
   - Client normalizes `nationality` (`null` or `"Pakistan"` → `"Pakistani"` when airline requires nationality).
3. **`POST /admin/booking/update/{id}`** (**WRITE — NEVER CALLED**): Single polymorphic mutation endpoint handling **6 distinct `type` modes**:
   - **Agent/Admin Bulk Passenger Edit** (`id = booking.id`): `{ type: "booking_details", booking_details: [...] }` (agent allowed ONLY while `status === 0 && dept_date >= today`).
   - **Agent/Admin Single Passenger Edit/Cancel/Refund** (`id = detail.id`): `{ type: "single_detail", detail: { ..., status?: 2|3 } }` (allowed when `booking_details.length > 1`).
   - **Admin Status Transition** (`id = booking.id`): `{ id, type: "status", status: 0|10|1|2|3, amount?: <float> }` (prompts optional receipt `amount <= payable_amount` when transitioning to `1` Sold or `10` Partially Sold).
   - **Admin Hold Expiry Override** (`id = booking.id`): `{ id, type: "auto_cancel_after", auto_cancel_after: "<YYYY-MM-DDTHH:mm>" }` (only while `status === 0`).
   - **Admin Follow-Up Assignment** (`id = booking.id`): `{ id, type: "follower_admin", booking: { admin_notes, follower_admin_id } }`.
   - **Admin Send Notification** (`id = booking.id`): `{ id, type: "notify" }`.
4. **`PATCH /admin/booking/cancel/{id}`** (**WRITE — NEVER CALLED**, `agent-booking-show` `mod 831`): Cancels an agent's own `HOLD` booking (`status === 0`), returning `{ success, message, data: { status: 3, canceled_at } }`.
5. **`GET /admin/ticket/{id}[?print_with_fares=yes]`**: Printable e-ticket (without fares) or commercial invoice (with `?print_with_fares=yes`), enabled when booking `status` is `0` (Hold), `1` (Confirmed), or `10` (Partially Sold).
6. **`GET /admin/get_filter_options`**: Admin-only lookup returning `{ admins: User[], sectors: string[] }` for `bookings-index` and `booking-payments-index`.

### 3.2 Admin Group Block & Airline Master CRUD (`7` Contracts)
- **`POST /admin/group/store`** (`groups-create` `mod 1601`): `{ group_info: { entry_date, dept_date, dept_time, arv_date, sector, status, airline_id, price, purchase_price, no_of_pax, baggage, meal, pnr, type, cancel_after_hour, price_on_call }, group_details: [{ sr, flight_no, flight_date, origin, destination, seats, baggage, dept_time, arv_time }] }`. Note the client sets `arv_date = group_details.length > 1 ? group_details[last].flight_date : null` — the exact code line causing 2-leg one-way connecting flights (`OV`) to populate same-day `arv_date`!
- **`GET /admin/group/edit/{id}`**, **`POST /admin/group/edit/{id}`** (`{ id }` → `{ airlines, group_info }` + `details[]`), **`POST /admin/group/update/{id}`** (`{ group_info, group_details }`), **`POST /admin/group/delete/{id}`** (`{ id }`): Extracted from `groups-edit` (`mod 7817`) and `groups-index` (`mod 5644`). Note `groups-edit` computes a schedule-variance banner (`Late:` / `Early:` / `On Time`) comparing `group_info.dept_time` ("Scheduled Dpt Time") vs `group_details[0].dept_time` (actual updated leg time).
- **`GET /admin/airline/edit/{id}`** & **`POST /admin/airline/delete/{id}`** (`{ id }`): Extracted from `airlines-index` (`mod 1767`). Airlines store `passenger_name_sequence` (`last_name` | `given_name`) and 5 boolean switches (`require_passport_number`, `require_passport_issue_date`, `require_passport_expiry_date`, `require_birth_date`, `require_nationality`).
