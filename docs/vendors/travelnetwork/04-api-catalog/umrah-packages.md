# 04.3 — Complete Umrah Packages, Hotels, Visas & Posters API (`travelnetwork.pk`)

> **Domain Scope**: **27 unique contracts** (**3 live-verified** across **`5` live HTTP requests** + **24 statically extracted**, zero writes/mutations invoked).
> **Reconciliation**: Matches [INDEX.md](./INDEX.md) rows `#37`–`#63` 1:1.
> **Pricing Architecture**: Every live Umrah package row (`443/443`) exposes **GROSS retail prices** computed via `Math.round((makkah_hotel_sar + madina_hotel_sar + visa_rate_sar + ziarat_rate_sar) * rate_of_exchange + commission + profit + ticket_price)` with `rate_of_exchange = 76`, `visa_rate = 550 SAR`, and **`commission = 30,000 PKR` embedded in the displayed price** (corroborated by the official login popup banner `"UMRAH PACKAGE — DISCOUNT PKR 30,000"`). Deduct **`30,000 PKR`** from adult Sharing/Quad/Triple/Double prices to compute true B2B net!

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 37 | `GET` | `/admin/carrier/options?available_umrah_packages=1` | Session | **200 Live (#7: 243 B, 294 ms)** | Returns `4` active Umrah package carriers (`FZ`, `XY`, `PK`, `SV`) |
| 38 | `GET` | `/admin/booking/groups?type=UMRAH_PACKAGE` | Session | **200 Live 2× (#10 JSON 1.09 MB; #17 HTML 30.9 KB)** | Dual HTML/JSON Complete Umrah Packages feed (`69` groups / `443` variants) |
| 39 | `GET` | `/admin/booking/create/{groupId}/{packageId}` | Session | **200 Live 2× (#31 HTML 34.0 KB; #32 JSON 3.2 KB)** | Dual HTML/JSON single Umrah package detail (`12634/1779`) |
| 40 | `GET` | `/admin/umrah/posters` | Session | Static (`available-groups` / `umrah-poster-page`) | Client-side Canvas/HTML poster builder (gated by `:poster_enabled`) |
| 41 | `GET` | `/admin/get/umrah_groups` | Admin | Static (`create-umrah-package` in `app.js`) | Umrah departure groups selector for package builder |
| 42 | `GET` | `/admin/group/{id}/accommodation-schedule` | Admin | Static (`create-umrah-package` in `app.js`) | Auto-derived Makkah/Madinah check-in/out stays for a group |
| 43 | `GET` | `/admin/default/rates` | Admin | Static (`groups-edit` & `create-umrah-package`) | Returns `{umrah_setting_roe, umrah_setting_commission, umrah_setting_profit_loss}` |
| 44 | `GET` | `/admin/lookups/hotels` | Admin | Static (`groups-edit` & `create-umrah-package`) | Master hotel list with date-slab SAR room tariffs |
| 45 | `GET` | `/admin/lookups/getVisaDetails` | Admin | Static (`create-umrah-package` in `app.js`) | Master visa providers (`visa_detail_id`, `company_name`, `visa_rate`) |
| 46 | `POST` | `/admin/store/umrah_package` | Admin | Static (**WRITE — NEVER CALLED**) | Create new Umrah package variant (`create-umrah-package`) |
| 47 | `PUT` | `/admin/update/umrah_package/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Update existing Umrah package variant |
| 48 | `POST` | `/admin/toggle/umrah_package/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Toggle Umrah package `status` (`active` / `inactive`) |
| 49 | `DELETE` | `/admin/delete/umrah_package/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Delete Umrah package variant |
| 50 | `GET` | `/admin/hotels` | Admin | Static (`hotels-crud` `?page=` in `app.js`) | Paginated hotel CRUD directory |
| 51 | `POST` | `/admin/hotels` | Admin | Static (**WRITE — NEVER CALLED**) | Create hotel + seasonal SAR `pricing[]` slabs |
| 52 | `PUT` | `/admin/hotels/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Update hotel + seasonal SAR `pricing[]` slabs |
| 53 | `DELETE` | `/admin/hotels/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Delete hotel record |
| 54 | `GET` | `/admin/visas` | Admin | Static (`visa-crud` in `app.js`) | Visa providers CRUD list |
| 55 | `POST` | `/admin/visas` | Admin | Static (**WRITE — NEVER CALLED**) | Create visa provider (`company_name`, `visa_rate`) |
| 56 | `PUT` | `/admin/visas/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Update visa provider (`company_name`, `visa_rate`) |
| 57 | `DELETE` | `/admin/visas/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Delete visa provider |
| 58 | `GET` | `/admin/packages` | Admin | Static (`packages-create` in `app.js`) | Legacy static tour packages list UI |
| 59 | `POST` | `/admin/package/store` | Admin | Static (**WRITE — NEVER CALLED**) | Create legacy static package (`multipart/form-data`) |
| 60 | `GET` | `/admin/package/edit/{id}` | Admin | Static (`packages-index` in `app.js`) | Edit legacy static package UI |
| 61 | `POST` | `/admin/package/edit/{id}` | Admin | Static (`packages-edit` in `app.js`) | Fetch legacy static package JSON (`{ id }`) |
| 62 | `POST` | `/admin/package/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Update legacy static package (`multipart/form-data`) |
| 63 | `POST` | `/admin/package/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Delete legacy static package (`{ id }`) |

---

## 2. Live-Verified Endpoints (`3` Contracts / `5` Requests)

### 2.1 `GET /admin/carrier/options?available_umrah_packages=1`
- **Live Capture**: `captures/api/carrier-options-umrah.json` (`243 B`, `200 OK`, `294 ms`).
- **Trigger**: Fired by `available-groups` (`mod 3165`) and `available-groups-legacy` (`mod 1413`) to populate the Airline / Carrier filter `<select>` on the Umrah Packages browser.
- **Verbatim Response**:
```json
[
  { "id": 7, "name": "FLYDUBAI", "short_code": "FZ", "logo_url": null },
  { "id": 8, "name": "FLYNAS", "short_code": "XY", "logo_url": null },
  { "id": 1, "name": "PIA", "short_code": "PK", "logo_url": null },
  { "id": 4, "name": "SAUDI AIRLINE", "short_code": "SV", "logo_url": null }
]
```

### 2.2 `GET /admin/booking/groups?type=UMRAH_PACKAGE` (`2` Live Calls)
- **Live Captures**:
  - `#10` (`Accept: application/json`): `captures/api/groups-umrah-package.json` (**`1,089,426 B`**, `200 OK`, `1,817 ms`) — returns **`69` departure groups** (`52` shared with `type=0` + **`17` package-exclusive** groups where `available_no_of_pax = 0`) containing **`443` Umrah package variants** across `4` sectors (`sectors[]`).
  - `#17` (`Accept: text/html`): `captures/portal/groups-umrah-package-page.html` (`30,898 B`, `200 OK`, `310 ms`) — Blade shell mounting `<available-groups type="UMRAH_PACKAGE" :poster_enabled="false" ...>`.
- **Top-Level JSON Schema**:
  - Unlike `type=0` (which groups flights inside `134` airline buckets), `type=UMRAH_PACKAGE` returns `{ "filteredRecords": UmrahGroup[], "sectors": string[] }` where each element of `filteredRecords` is a **group departure** embedding `airline`, `details[]` (`2` or `4` flight legs), `umrah_package_price_plans: []`, and `umrah_packages[]` (`4`–`8` hotel-paired variants per group).
- **Critical Pricing & Display Quirks (Verified in `app.js` `mod 6389` & `mod 1837`)**:
  1. **UI Display Rounding (`100 PKR`)**: `show-umrah-packages` rounds displayed prices to the nearest `100 PKR` via `100 * Math.round(price / 100)`, while the JSON API and `?active_price=` link preserve exact unrounded integers (e.g., `284,632` → displayed `284,600`).
  2. **Bundled `ticket_price` Override**: In `type=UMRAH_PACKAGE`, `group.price` is set equal to `group.ticket_price` (`155,000`–`187,000`), which differs from standalone `type=0` `group.price` on **`52 / 52` shared groups** (by `+2,000` to `+6,000 PKR` on `49` groups, and `-2,000 PKR` on `3` groups: `10975`, `10979`, `12650`).
  3. **Legacy Fallback Helper (`mod 1837`)**: Frontend prefers `group.umrah_package_price_plans[]` if non-empty, otherwise reads `package.pricing_details`. Across all `443/443` live variants, `umrah_package_price_plans` is empty (`[]`) and `pricing_details` is authoritative.
  4. **Sensitive Leaks**: All `69/69` Umrah departure groups expose raw `pnr` (`[REDACTED_PNR]`), and `13/69` expose wholesale `purchase_price` (`151,272`–`160,440 PKR`).

### 2.3 `GET /admin/booking/create/{groupId}/{packageId}` (`2` Live Calls)
- **Live Captures**:
  - `#31` (`Accept: text/html`): `GET /admin/booking/create/12634/1779?room_type=sharing&active_price=284632` (`34,016 B`, `200 OK`, `936 ms`) → mounts `<bookings-create route="https://travelnetwork.pk/admin/booking/store" group_id="12634" package_id="1779" ...>`.
  - `#32` (`Accept: application/json`): `GET /admin/booking/create/12634/1779` (`3,231 B`, `200 OK`, `385 ms`) → returns the inverted package-root JSON object embedding `makkah`, `madina`, `accommodation_segments`, `intercity_transfers`, `pricing_details`, and nested `group` (with `airline`, `details`, `umrah_package_price_plans`).
- **Sanitized JSON Sample (`GET /admin/booking/create/12634/1779`)**:
```json
{
  "id": 1779,
  "group_id": 12634,
  "makkah_hotel_id": 48,
  "makkah_nights": "12",
  "makkah_stays": [{ "from": "2026-12-31", "to": "2027-01-05" }, { "from": "2027-01-13", "to": "2027-01-20" }],
  "madina_hotel_id": 66,
  "madina_nights": "8",
  "madina_stays": [{ "from": "2027-01-05", "to": "2027-01-13" }],
  "ziarat": false,
  "ziarat_rate": 0,
  "transport_type": "sharing",
  "transport_fare": 0,
  "rate_of_exchange": 76,
  "commission": 30000,
  "profit": 0,
  "visa_detail_id": 8,
  "visa_rate": 550,
  "pricing_details": {
    "sharing": { "adult": 284632, "child": 284632, "infant": 70000 },
    "quad":    { "adult": 291016, "child": 291016, "infant": 70000 },
    "triple":  { "adult": 303784, "child": 303784, "infant": 70000 },
    "double":  { "adult": 329320, "child": 329320, "infant": 70000 }
  },
  "infant_ticket_fare": 30000,
  "infant_package_fare": 40000,
  "child_without_bed_rate": "230000.00",
  "available_seats": 10,
  "accommodation_start_date": "2026-12-31",
  "accommodation_end_date": "2027-01-20",
  "makkah": { "id": 48, "name": "MAYSAN AL FIDDI SHUTTLE SERVICE OR SIMILER", "distance": "SHUTTLE" },
  "madina": { "id": 66, "name": "SAFEER SAKNI-2 700 METER OR SIMILER", "distance": "700 METER" },
  "group": { "id": 12634, "sector": "LAHORE-JEDDAH-LAHORE", "price": 180000, "ticket_price": 180000, "pnr": "[REDACTED_PNR]" }
}
```
*(Note: Booking submission for Umrah packages uses `POST /check/available_seats` [Contract `#26`] and `POST /admin/booking/store` [Contract `#27`] documented in [group-tickets.md](./group-tickets.md).)*

---

## 3. Static-Only Contracts (`24` Contracts — Never Invoked)

### 3.1 Poster Builder (`1` Contract)
- **`GET /admin/umrah/posters`**: Linked by `available-groups` (`mod 3165`) when `:poster_enabled="true"` (currently `false` on the audit agent account). Mounts `umrah-poster-page` (`mod 9135`), which fetches `GET /admin/booking/groups` with active filters, stores agency branding in `localStorage["umrah-poster-branding:<accountId>"]`, and renders 3-row or 4-card downloadable WhatsApp posters client-side.

### 3.2 Admin Umrah Package Builder & Lookups (`9` Contracts — `create-umrah-package` `mod 4150`)
- **`GET /admin/get/umrah_groups`**, **`GET /admin/group/{id}/accommodation-schedule`**, **`GET /admin/default/rates`** (`umrah_setting_roe`, `umrah_setting_commission`, `umrah_setting_profit_loss`), **`GET /admin/lookups/hotels`**, **`GET /admin/lookups/getVisaDetails`**: Hydrate the Umrah package calculator form.
- **`POST /admin/store/umrah_package`**, **`PUT /admin/update/umrah_package/{id}`**, **`POST /admin/toggle/umrah_package/{id}`**, **`DELETE /admin/delete/umrah_package/{id}`**: Full CRUD + active/inactive toggle on `umrah_packages`.

### 3.3 Admin Hotels & Visas CRUD (`8` Contracts — `hotels-crud` `mod 8289` & `visa-crud` `mod 25`)
- **`GET /admin/hotels?page=<n>`**, **`POST /admin/hotels`**, **`PUT /admin/hotels/{id}`**, **`DELETE /admin/hotels/{id}`**: Manages hotels with `{ id, city ("makkah"|"madina"), name, tag, distance, rate_of_exchange, pricing: [{ start_date, end_date, sharing_rate, quad_rate, triple_rate, double_rate }] }`.
- **`GET /admin/visas`**, **`POST /admin/visas`**, **`PUT /admin/visas/{id}`**, **`DELETE /admin/visas/{id}`**: Manages Umrah visa suppliers (`{ company_name, visa_rate }`).

### 3.4 Legacy Static Tour Packages CRUD (`6` Contracts — `packages-create/edit/index`)
- **`GET /admin/packages`**, **`POST /admin/package/store`**, **`GET /admin/package/edit/{id}`**, **`POST /admin/package/edit/{id}`**, **`POST /admin/package/update/{id}`**, **`POST /admin/package/delete/{id}`**: Legacy brochure-style tour package CMS (`package_name`, `duration`, `price`, `details`, `status`, `image`) distinct from the dynamic `umrah_packages` engine.
