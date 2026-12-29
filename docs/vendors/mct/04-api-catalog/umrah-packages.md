# 04.3 — Complete Umrah Packages, Templates, Hotels & Visas API (`mcttravels.com`)

> **Domain Scope**: **29 unique contracts** (**2 live-verified** across **`3` live HTTP calls** + **27 statically extracted**, zero write mutations invoked).
> **Reconciliation**: Matches [README.md](./README.md) rows `#45`–`#73` 1:1.
> **MAJOR SUPPLY-CHAIN DISCOVERY**: **`100%` (`175 / 175` groups, `2,625 / 2,625` packages)** served by `GET /admin/booking/groups?type=UMRAH%20PACKAGE` carry `supplier: "ecrm"`, `gms_id: 4` (**Travel Store International**), and `UP-112628..UP-115747` package codes. Offline cryptographic cross-matching against our `2026-12-22` SkyPass audit proves **`174 / 175` (`99.43%`) departure groups and `2,610 / 2,625` (`99.43%`) packages match SkyPass's Umrah Packages API (`skypass.pk`) on exact 128-bit Arch Tech eTravel CRM `UUIDv4` (`supplier_id === group_oid / package_oid`)** — delivered here in a single clean **`4.21 MB` JSON GET** (vs. SkyPass's `20.95 MB` HTML dump)!

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 45 | `GET` | `/admin/booking/groups?type=UMRAH%20PACKAGE` | Session | **200 Live 2× (#6 HTML 24.6 KB; #15 JSON 4.21 MB)** | Dual HTML/JSON board; JSON delivers all `175` eCRM groups / `2,625` packages in `1` GET |
| 46 | `GET` | `/admin/booking/create/{groupId}/{packageId}` | Session | **200 Live (#31 JSON: 3,381 B, 501 ms; `13013/714`)** | Package-root booking detail JSON (`UP-112634`) |
| 47 | `GET` | `/admin/get/umrah_groups` | Admin | Static (`create-umrah-package.js`) | Native Umrah departure groups lookup |
| 48 | `GET` | `/admin/default/rates` | Admin | Static (`create-umrah-package.js` & `templates`) | Default `umrah_setting_roe`, `commission`, `profit_loss`, `infant_*_fare` |
| 49 | `GET` | `/admin/lookups/hotels` | Admin | Static (`create-umrah-package.js`, `groups-edit.js`, `templates`) | Native Makkah/Madinah hotels + seasonal SAR room tariffs |
| 50 | `GET` | `/admin/lookups/getVisaDetails` | Admin | Static (`create-umrah-package.js`, `groups-edit.js`, `templates`) | Native Umrah visa companies + SAR `visa_rate` |
| 51 | `GET` | `/admin/lookups/umrahPackageTemplates` | Admin | Static (`create-umrah-package.js` & `groups-edit.js`) | Saved hotel-combo templates lookup |
| 52 | `POST` | `/admin/store/umrah_package` | Admin | Static (**WRITE — NEVER CALLED**) | Create native Umrah package (`create-umrah-package.js`) |
| 53 | `PUT` | `/admin/update/umrah_package/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Update native Umrah package |
| 54 | `DELETE` | `/admin/delete/umrah_package/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Delete native Umrah package (`create-umrah-package.js` / `groups-edit.js`) |
| 55 | `GET` | `/admin/hotels` | Admin | Static (`hotels-crud.js` `?page=`) | Paginated native hotels directory |
| 56 | `POST` | `/admin/hotels` | Admin | Static (**WRITE — NEVER CALLED**) | Create hotel + seasonal SAR `pricing[]` slabs |
| 57 | `PUT` | `/admin/hotels/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Update hotel + seasonal SAR `pricing[]` slabs |
| 58 | `DELETE` | `/admin/hotels/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Delete hotel record |
| 59 | `GET` | `/admin/visas` | Admin | Static (`visa-crud.js`) | Visa companies CRUD list |
| 60 | `POST` | `/admin/visas` | Admin | Static (**WRITE — NEVER CALLED**) | Create visa company (`{company_name, visa_rate}`) |
| 61 | `PUT` | `/admin/visas/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Update visa company |
| 62 | `DELETE` | `/admin/visas/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Delete visa company |
| 63 | `GET` | `/admin/umrah-package-templates` | Admin | Static (`umrah-package-templates.js` `?page=` / `?all=1`) | Saved hotel-combination templates CRUD list |
| 64 | `POST` | `/admin/umrah-package-templates` | Admin | Static (**WRITE — NEVER CALLED**) | Create Umrah package template |
| 65 | `PUT` | `/admin/umrah-package-templates/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Update Umrah package template |
| 66 | `DELETE` | `/admin/umrah-package-templates/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Delete Umrah package template |
| 67 | `GET` | `/admin/umrah-package-templates/groups` | Admin | Static (`umrah-package-templates.js`) | Departure groups eligible for bulk template expansion |
| 68 | `POST` | `/admin/umrah-package-templates/bulk-packages` | Admin | Static (**WRITE — NEVER CALLED**) | Bulk-generates Umrah packages across selected groups from a template |
| 69 | `POST` | `/admin/package/store` | Admin | Static (**WRITE — NEVER CALLED**) | Create legacy B2C brochure package (`multipart/form-data`) |
| 70 | `GET` | `/admin/package/edit/{id}` | Admin | Static (`packages-index.js`) | Edit legacy B2C package view |
| 71 | `POST` | `/admin/package/edit/{id}` | Admin | Static (`packages-edit.js`) | Load legacy B2C package JSON (`{id}`) |
| 72 | `POST` | `/admin/package/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Update legacy B2C package (`multipart/form-data`) |
| 73 | `POST` | `/admin/package/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Delete legacy B2C package (`{id}`) |

---

## 2. Live-Verified Endpoints (`2` Contracts / `3` Requests)

### 2.1 `GET /admin/booking/groups?type=UMRAH%20PACKAGE` (`2` Live Calls)
- **Live Captures**:
  - `#6` (`Accept: text/html`): `24,606 B`, `200 OK`, `451 ms` — Blade shell mounting `<available-groups type="UMRAH PACKAGE" airline_id="0" dept_date="" sector_name="" :can-view-provider="false">`.
  - `#15` (`Accept: application/json`, `?type=UMRAH%20PACKAGE&keyword=&airline_id=0&dept_date=&sector_name=&sectors=true`): **`4,206,191 B`**, `200 OK`, `3,414 ms` — returns `{ "sectors": string[7], "filteredRecords": UmrahGroup[175] }` containing **`2,625` live bookable Umrah packages** (`15` hotel combos per group, `5,668` available seats across `6,406` allocated seats).
- **Critical Schema & Sync Observations**:
  1. **Zero BOLA Leak on Umrah Feed**: Unlike `?type=0`, `?type=UMRAH%20PACKAGE` does **not** serialize `bookings[]` (`0` leaked third-party bookings/passengers). However, it still exposes raw `pnr` (`UG-*` / airline code, `175/175`), `purchase_price`, `gms_id: 4`, `supplier: "ecrm"`, `supplier_connection` (constant SHA-256 hash), and `supplier_id` (UUIDv4).
  2. **Real Seats Column (`available_no_of_pax`, NOT `available_package_seats`)**: On all `175/175` eCRM groups, `packages_no_of_pax === 0` and `available_package_seats === 0`, while real seat inventory lives in `group.available_no_of_pax`, `pkg.available_seats`, and `pkg.supplier_available_seats` (`1`–`51` seats/group, sum `5,668`; `0` discrepancies between group and package seat counts).
  3. **All-Inclusive Pricing Fields**: All `2,625 / 2,625` rows are exact `500 PKR` multiples with `ziarat: true`, `transport_type: "sharing"`, `currency: "PKR"`, `supplier_bookable: true`, `manually_disabled: false`, `supplier_removed: false`, CWB (`206,000` on `105` rows / `220,000` on `2,520` rows), and flat Infant (`75,000 PKR` on `2,625/2,625`). Sharing is cleanly omitted on `350 / 2,625` rows (`2` Madinah Markazia combos per group — **never** emitted as a clickable `0` button).
  4. **Sync Cadence Proof**: Every group's `supplier_synced_at` refreshed on the `10`-minute mark (`2026-12-28 12:46` PKT during capture `#15`, then `12:56:11` PKT 10 minutes later during `#31`).
  5. **Note on Space vs. Underscore**: Unlike `travelnetwork.pk` (`type=UMRAH_PACKAGE`), MCT's query value uses a literal space (`type=UMRAH%20PACKAGE`), even though the stored database `groups.type` column on returned rows reads `"UMRAH_PACKAGE"`.

### 2.2 `GET /admin/booking/create/{groupId}/{packageId}` (`1` Live Call)
- **Live Capture**: `#31` (`GET /admin/booking/create/13013/714`, `Accept: application/json`): `3,381 B`, `200 OK`, `501 ms`.
- **Sanitized Response Specimen (`13013/714` — `UP-112634`)**:
```json
{
  "id": 714,
  "group_id": 13013,
  "makkah_nights": 6,
  "madina_nights": 8,
  "ziarat": true,
  "transport_type": "sharing",
  "rate_of_exchange": null,
  "commission": null,
  "profit": null,
  "pricing_details": {
    "sharing": { "adult": 273500, "child": 220000, "infant": 75000 },
    "quad":    { "adult": 280500, "child": 220000, "infant": 75000 },
    "triple":  { "adult": 291000, "child": 220000, "infant": 75000 },
    "double":  { "adult": 311500, "child": 220000, "infant": 75000 }
  },
  "status": "active",
  "supplier": "ecrm",
  "supplier_id": "e55e7844-3bb9-41f4-b6e6-1042bb7379fd",
  "supplier_available_seats": 1,
  "supplier_bookable": true,
  "package_code": "UP-112634",
  "currency": "PKR",
  "available_seats": 1,
  "makkah": { "id": "supplier:80b2f799...", "name": "LAND PREMIUM / LOLO TOHEED / SIMILAR", "distance": "1100" },
  "madina": { "id": "supplier:27abf68b...", "name": "QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN ", "distance": "Shuttle" },
  "group": {
    "id": 13013,
    "gms_id": 4,
    "sector": "ISB-JED-ISB",
    "type": "UMRAH_PACKAGE",
    "dept_date": "2027-01-01",
    "arv_date": "2027-01-15",
    "price": 267500,
    "purchase_price": 283500,
    "no_of_pax": 15,
    "available_no_of_pax": 1,
    "baggage": "20 KG",
    "meal": "No",
    "pnr": "<REDACTED_PNR>",
    "supplier": "ecrm",
    "supplier_id": "d0bf3b77-ff95-4089-969a-0bcb95e41671",
    "details": [
      { "sr": 1, "flight_no": "718", "flight_date": "2027-01-01", "origin": "ISB", "destination": "JED", "baggage": "20 KG", "dept_time": "21:20:00", "arv_time": "01:20:00" },
      { "sr": 2, "flight_no": "719", "flight_date": "2027-01-15", "origin": "JED", "destination": "ISB", "baggage": "30 KG", "dept_time": "02:45:00", "arv_time": "09:45:00" }
    ]
  }
}
```
*(Notice: `bookings-create.js` enforces **4 additional requirements** when `umrahPackage.supplier` is truthy (`ecrm`): (1) non-empty `agency_info.mobile`, (2) `familyHeadIndex !== null` -> `family_head`, (3) passenger Gender (`Male`/`Female`), and (4) passport Date of Issue `doi` (`doiRequired` returns `true`). Booking commit uses shared `POST /admin/booking/store` [Contract `#36`].)*

---

## 3. Static-Only Contracts (`27` Contracts — Admin-Only Builder & Legacy CMS)

- **Native Umrah Package Builder (`#47`–`#54` — `create-umrah-package.js`)**:
  - Currently `0` live native packages exist (`100%` of live packages are `ecrm`), but the full admin calculator is compiled into `/js/app.js`.
  - **Decompiled Native Formula**:
    ```js
    adult = child = Math.round(
      (makkahHotelSar + madinaHotelSar + visaRateSar + (ziarat === "yes" ? ziaratRateSar : 0))
      * rateOfExchange + commissionPkr + profitPkr + localTicketRatePkr
    );
    infant = Number(infant_ticket_fare) + Number(infant_package_fare);
    ```
  - Supports 3-leg stay sequences (`makkah -> madina -> makkah`, `order: 0, 1, 2`) and `isCalculator` mode for internal desk staff.
- **Native Hotels & Visas CRUD (`#55`–`#62` — `hotels-crud.js`, `visa-crud.js`)**:
  - `GET/POST/PUT/DELETE /admin/hotels` manages `{ city: "makkah"|"madina", name, distance, rate_of_exchange, pricing: [{ start_date, end_date, sharing_rate, quad_rate, triple_rate, double_rate }] }` (SAR tariffs).
  - `GET/POST/PUT/DELETE /admin/visas` manages `{ company_name, visa_rate }`.
- **Umrah Package Templates & Bulk Generator (`#63`–`#68` — `umrah-package-templates.js`)**:
  - Distinct from `travelnetwork.pk` (which lacked template bulk generation): allows admins to save hotel pairings and batch-apply them across multiple flight groups via `POST /admin/umrah-package-templates/bulk-packages` (`{ template_id, groups: [{ group_id, makkah_stays, madina_stays, ... }] }`).
- **Legacy B2C Packages CMS (`#69`–`#73` — `packages-create/edit/index.js`)**:
  - Static brochure CMS (`package_name`, `duration`, `travel_date`, `price`, `details`, `status`, `image`) backing the currently empty public `/packages` page. *(Prop-injected list route: `packages-index.js` `POST this.route?page=`.)*
