# API Catalog — Group Tickets, Unified 8-Vendor Aggregator, Sectors & Seat Maps (18 Endpoints)

> **Base URL**: `https://groups.tfctours.com/api`  
> **Reconciled Domain Totals**: **18 unique endpoints** — **7 verified live**, **8 in Agency SPA**, **10 Admin-only** (`/admin-portal/`).

---

## 1. `GET /api/sector/getUnifiedGroups` *(Verified Live — HTTP 200; Shared Agency + Admin)*
- **Auth**: Bearer
- **Optional Query Params**:
  - `?stream=true` — Switches response from single buffered JSON (`618 KB`) to newline-delimited JSON (**NDJSON**) chunks (`{"type":"chunk","source":"mct","data":[...]}`, `{"type":"error",...}`, `{"type":"done","total":404,"sources":{...},"viewMode":"customer-filtered"}`).
  - `&category=<key>` — Used by `/admin-portal/api-groups?category=...` to filter unified groups server-side.
- **Hidden Server-Side `PricingRule` Layer Discovered in Pass 2**:
  - Before `/api/sector/getUnifiedGroups` emits rows, TFC's server applies 3-scope additive markups and visibility rules from `PricingRule` (`GET/POST /api/pricing-rules` in `/admin-portal/api-groups`): `effectiveServerPrice = upstreamPrice + providerMargin + sectorMargin + groupMargin`, and drops any row where `provider.isHidden || sector.isHidden || group.isHidden` (`viewMode: "customer-filtered"`).
  - After receiving `price`, the **Agency React UI** then adds the 4-tier client-side margin waterfall (`+PKR 1,000` via `/api/sector/getMargin`) on top!

### Live Envelope & 8-Source Registry (`200 OK`, 618,491 bytes)
```json
{
  "success": true,
  "total": 404,
  "viewMode": "customer-filtered",
  "sources": {
    "admin": 0,
    "alHaider": 40,
    "travelNetwork": 0,
    "skyPass": 0,
    "mct": 287,
    "upsky": 47,
    "alSaboorGroups": 0,
    "amaarShoaib": 30
  },
  "data": [ /* 404 unified group rows */ ]
}
```
- **Source-Specific Quirks**:
  - **`mct` (287 rows)**: Integer `id`, `sale_price`, `available_package_seats`, full raw `_mct` object, logos on `mcttravels.com`.
  - **`upsky` (47 rows)**: Numeric string `id`, trailing space in `flight_no` (`"SV 739 "`), logos on `upsky.pk`; **2 live rows have `arv_date < dept_date`**.
  - **`al-haider` (40 rows)**: Integer `id`, full city names (`"Islamabad"`, `"Muscat"`) instead of IATA codes in `details[].origin`/`destination`, hyphenated `"OV-564"`.
  - **`amaar-shoaib` (30 rows)**: Numeric string `id`, colon-separated `"SV:739"`, `groupPriceDetailId`.

---

## 2. `GET /api/sector/public/groups` *(Verified Live in Pass 2 — HTTP 200 Unauthenticated NDJSON!)*
- **Auth**: **Public** (tested with zero `Authorization` header and zero cookies: `GET /api/sector/public/groups?stream=true`).
- **Live Capture (`567,844` bytes — 4 NDJSON lines)**:
  - Line 1: `{"type":"chunk","source":"mct","data":[...287 rows...]}`
  - Line 2: `{"type":"chunk","source":"alHaider","data":[...40 rows...]}`
  - Line 3: `{"type":"chunk","source":"amaarShoaib","data":[...30 rows...]}`
  - Line 4: `{"type":"done","total":357,"sources":{"admin":0,"alHaider":40,"travelNetwork":0,"skyPass":0,"mct":287,"alSaboorGroups":0,"amaarShoaib":30,"upsky":0},"viewMode":"customer-filtered"}`

### Exact Pass-2 Forensic Diff: Unauthenticated `public/groups` vs Authenticated `getUnifiedGroups`

| Comparison Axis | Unauthenticated `GET /api/sector/public/groups?stream=true` | Authenticated `GET /api/sector/getUnifiedGroups` | Forensic Verdict |
| :--- | :---: | :---: | :--- |
| **Total Rows Returned** | **357** | **404** | **`upsky` (`47` Umrah rows) is completely excluded (`upsky: 0`) from the public stream!** |
| **Row Schema Keys (`mct` / `al-haider` / `amaar-shoaib`)** | `26` / `21` / `24` keys (`onlyInPublic: []`, `onlyInAuth: []`) | `26` / `21` / `24` keys | **100% identical JSON field schemas** across all 357 matched rows (including raw `_mct` upstream payload!). |
| **API `price` & `sale_price` Values** | **0 differences across 357 / 357 matched pairs (`priceDiffCount: 0`)** | Identical raw `price` & `sale_price` | Server sends the **exact same pre-client-waterfall `price`** to anonymous internet visitors and logged-in B2B agencies! |
| **Rendered UI Price Anomaly (`/groups` vs `/dashboard/groups`)** | Anonymous visitors skip `/api/sector/getMargin` (auth-gated) → UI adds **`+PKR 0`**! | Logged-in agencies fetch `/api/sector/getMargin` → UI adds **`+PKR 1,000`**! | **Inverted B2C vs B2B Pricing Bug**: Unauthenticated public visitors on `groups.tfctours.com/groups` see ticket prices **PKR 1,000 cheaper** than logged-in B2B travel agencies! |
| **Live Airline PNR Exposure (`pnr`)** | **`357 / 357` rows include real 6-char airline `pnr`!** | `404 / 404` rows include `pnr` | **HIGH SECURITY LEAK**: Anyone on the public internet can stream all 357 live upstream airline PNRs without logging in! |

---

## 3. `POST /api/sector/holdSkyPassSeats` *(Static — Agency SPA Mutation, NOT invoked)*
- **Auth**: Bearer · Body: `{ "ticketId": string, "quantity": number, "openSeatsSlot": number }` → `{ "bal_seats": number }`.
- **Safety Warning**: Auto-fires on `BookingForm` mount when `source === "skypass"`.

---

## 4. Native Group Ticketing (`/api/group-ticketing*`) (5 Endpoints)

### 4.1 `GET /api/group-ticketing` *(Verified Live — HTTP 200, 32.5 KB, 21 Private rows; Shared)*
Returns `{ success: true, count: 21, data: [...] }` — all 21 native Umrah seat blocks have `internalStatus: "Private"`, `showSeat: false`, and full wholesale `price.buyingAdultPrice: 170000` vs `sellingAdultPriceB2B: 175000`.

### 4.2 `GET /api/group-ticketing/:id` *(Verified Live in Pass 2 — HTTP 200, 1,581 B; Shared)*
- **Live Probe**: `GET /api/group-ticketing/6b07dd234d15207003a20da4` returned `200 OK` (`1,581` bytes) even though the record is `internalStatus: "Private"`.
- **Exact Field-by-Field Diff vs `GET /api/group-ticketing` List**:
  - **Envelope**: `{ "success": true, "data": { ... } }` (omits `count` key present on list).
  - **Document Keys**: **100% identical 26-key Mongoose document** (`onlyInSingle: []`, `onlyInList: []`): `_id`, `user` (`{ _id: "69fc45fdf239a0687ee66f22", name: "TFC AS SUPPLIER" }`), `voucher_id`, `groupBookingId`, `evoucherAccount`, `sector`, `airline`, `groupCategory`, `groupName`, `totalSeats`, `showSeat`, `hidePartial`, `partialSeats`, `totalSeatsAfterPartial`, `groupType`, `flights[]`, `passengers`, `price` (including `buying*` costs!), `payments[]`, `pnr`, `internalStatus`, `createdAt`, `updatedAt`, `__v`.

### 4.3 Admin Group Ticketing CRUD (3 Static Endpoints — Admin SPA `/admin-portal/group-ticketing*`)
- `POST /api/group-ticketing` — Creates a native TFC seat block (`voucher_id`, `groupBookingId`, `evoucherAccount` linked to Zip Accounts supplier, `flights[]` using `/admin-portal/data/cities.json`, `totalSeats`, `hidePartial`, `partialSeats`, `price.buying*`, `price.selling*B2B`, `internalStatus`).
- `PUT /api/group-ticketing/:id` — Updates a native group ticket block.
- `DELETE /api/group-ticketing/:id` — Deletes a native group ticket block.

---

## 5. Admin Sector Master & Ordering Endpoints (`/api/sector*`) (5 Endpoints — Admin SPA)

Used by `/admin-portal/sector` and `/admin-portal/manage-sectors`:

| Method | Path | Purpose |
| :---: | :--- | :--- |
| `GET` | `/api/sector` | Lists native configured flight sectors and their display sort order. |
| `POST` | `/api/sector/add` | Creates a new flight sector (e.g., `LHE-JED-LHE`, category, active flag). |
| `PUT` | `/api/sector/:id` | Updates sector name/category/status. |
| `DELETE` | `/api/sector/:id` | Deletes a sector record. |
| `POST` | `/api/sector/updateSectorOrder` | Persists drag-and-drop display ordering of sectors on the group board. |

---

## 6. Airline Master Endpoints (`/api/airline*`) (3 Endpoints)

- **`GET /api/airline`** *(Verified Live — HTTP 200, 2,527 B, 7 airlines; Shared)*: `PF`, `9P`, `PA`, `PK`, `TG`, `UL`, `SV` (`"Saudia Airlnes"` *[sic]*) with IATA code, 3-digit ticket prefix `shortCode`, and Cloudinary `logo`.
- **`POST /api/airline/add`** *(Static — Admin SPA `/admin-portal/airline`)*: `multipart/form-data` upload of airline name, `airlineCode`, `shortCode`, and logo.
- **`PUT /api/airline/:id`** *(Static — Admin SPA)*: Updates airline record/logo.

---

## 7. Booked Seat Availability Maps (2 Endpoints — Verified Live)

- **`GET /api/bookings/getBookedSeats`** *(Verified Live — HTTP 200, 4,266 B; Shared)*: Platform-wide booked seat aggregation `data.breakdown.byGroup[]` (`groupId`, `groupType`, `totalSeats`, `totalAdults`, `totalChildren`, `totalInfants`, `directGroupTicketBookings`, `umrahPackageBookings`) across 23 active groups.
- **`GET /api/bookings/my-booked-seats`** *(Verified Live — HTTP 200, 26 B; Agency SPA)*: Authenticated agency's own booked seats (`{ flightNo, date, seats }`).
