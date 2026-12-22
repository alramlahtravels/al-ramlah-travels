# API Catalog — Umrah Calculator, Tour Calculator, Visas, Transport Rates & Cities (31 Endpoints)

> **Base URL**: `https://groups.tfctours.com/api`  
> **Reconciled Domain Totals**: **31 unique endpoints** — **5 verified live**, **12 in Agency SPA**, **19 Admin-only** (`/admin-portal/`).

---

## 1. Calculator Umrah Visa Rates (`/api/ummrah-visa*` — 5 Endpoints; note double-`m` spelling)

*(Distinct from native package visas `/api/visas/*` in [packages.md](packages.md).)*

### 1.1 `GET /api/ummrah-visa` *(Verified Live — HTTP 200, 776 B; Shared Agency + Admin)*
- **Auth**: Bearer · **Envelope**: Raw JSON array (NO `{ success, data }` wrapper!):
```json
[
  {
    "_id": "6a9909aa23ddf14302197728",
    "visaName": "umrahWithTransport",
    "supplierAccount": "Basma Emar",
    "adultVisaCost": 45000,
    "adultVisaSelling": 50000,
    "infantVisaCost": 40000,
    "infantVisaSelling": 45000,
    "childVisaCost": 450000,
    "childVisaSelling": 50000,
    "createdBy": "6a4d156311fa6f87c018c66e",
    "createdAt": "2026-09-03T05:46:18.811Z",
    "updatedAt": "2026-09-03T05:46:18.811Z",
    "__v": 0
  },
  {
    "_id": "6a7dbb7f5ddca9e754f83d96",
    "visaName": "umrahWithoutTransport",
    "supplierAccount": "Basma Emar",
    "adultVisaCost": 39500,
    "adultVisaSelling": 45000,
    "infantVisaCost": 39500,
    "infantVisaSelling": 45000,
    "childVisaCost": 39500,
    "childVisaSelling": 45000,
    "createdBy": "6a4d156311fa6f87c018c66e",
    "createdAt": "2026-08-13T12:41:35.992Z",
    "updatedAt": "2026-08-15T19:31:59.770Z",
    "__v": 0,
    "updatedBy": "6a4d156311fa6f87c018c66e"
  }
]
```
> **Forensic Notes**: Leaks internal `supplierAccount: "Basma Emar"`, wholesale `*VisaCost` fields, and `childVisaCost: 450000` (10× admin data-entry typo). Frontend `VISA_TYPE_LABELS` also anticipates group-size tiered visa keys (`umrahPax01`..`umrahPax30To47`, `pax01`..`pax30To47`, `infant`).

### 1.2 Admin Umrah Visa Rate CRUD (4 Static Endpoints — Admin SPA `/update-ummrah-visa/:id`)
- `POST /api/ummrah-visa` — Creates a calculator Umrah visa rate tier.
- `GET /api/ummrah-visa/:id` — Fetches single visa tier for edit form.
- `PUT /api/ummrah-visa/:id` — Updates buying/selling rates and supplier account.
- `DELETE /api/ummrah-visa/:id` — Deletes a calculator Umrah visa rate tier.

---

## 2. Tour Visa Rates (`/api/tour-visa-rates*` — 5 Endpoints)

### 2.1 `GET /api/tour-visa-rates` *(Verified Live — HTTP 200, 4,614 B, 10 countries; Shared)*
```json
{
  "success": true,
  "count": 10,
  "data": [
    {
      "supplierAccount": { "_id": "69fc45fdf239a0687ee66f22", "name": "TFC AS SUPPLIER" },
      "_id": "6a7b71fb4a3e458f690b754e",
      "visaTitle": "Umrah Only Visa 21 Days",
      "country": "SAUDI ARABIA",
      "adultBuyingPrice": 40000,
      "adultSellingPrice": 45000,
      "childBuyingPrice": 40000,
      "childSellingPrice": 45000,
      "infantBuyingPrice": 40000,
      "infantSellingPrice": 45000,
      "createdBy": "6a4d156311fa6f87c018c66e",
      "createdAt": "2026-08-11T19:03:23.569Z",
      "updatedAt": "2026-08-11T19:03:23.569Z",
      "__v": 0
    }
  ]
}
```
Live 10 entries: Saudi Arabia (Umrah Only 21d), Dubai (30d & 60d), Bahrain (14d Transit), Azerbaijan/Baku (30d), Thailand (30d), Malaysia (30d), Indonesia (30d), Sri Lanka (30d), Maldives (30d).

### 2.2 Admin Tour Visa Rate CRUD (4 Static Endpoints — Admin SPA `/tour-calculator/visa-rates*`)
- `POST /api/tour-visa-rates` — Creates country tour visa rate.
- `GET /api/tour-visa-rates/:id` — Fetches single tour visa rate.
- `PUT /api/tour-visa-rates/:id` — Updates country tour visa rate.
- `DELETE /api/tour-visa-rates/:id` — Deletes country tour visa rate.

---

## 3. Ground Transport Route Rates (`/api/transport-route-rates*` — 5 Endpoints)

### 3.1 `GET /api/transport-route-rates` *(Verified Live — HTTP 200, 19,936 B, 62 routes; Shared)*
```json
{
  "success": true,
  "data": [
    {
      "_id": "6af45704210aade75725745f",
      "staffName": "<REDACTED>",
      "staffNumber": "<REDACTED_PHONE>",
      "supplier": "Basma Emaar",
      "selectTransport": "Hiace 09 Seater",
      "route": "Makkah Ziyarat With Jurana",
      "buyingRate": 30500,
      "sellingRate": 35500,
      "status": "active",
      "createdAt": "2026-11-11T11:52:36.752Z",
      "updatedAt": "2026-11-11T11:52:36.752Z",
      "__v": 0
    }
  ]
}
```
- **5 Vehicle Classes**: `Hiace 09 Seater`, `Staria 6 Person`, `Private Car`, `Sharing By Bus`, `Private Gmc`.
- **21 Routes**: Includes airport/train transfers, full circuits (`JED-MAK-MED-MAK-JED`), **and paid Ziyarat add-ons** (`Makkah Ziyarat`, `Makkah Ziyarat With Jurana`, `Madinah Ziyarat`, `Makkah --> Madinah Via Badar Extra`, `Makkah --> Taif Visit`), leaking `buyingRate` vs `sellingRate` (+PKR 5,000 median spread).

### 3.2 Admin Transport Route Rate CRUD (4 Static Endpoints — Admin SPA `/transport-route-rates*`)
- `POST /api/transport-route-rates` — Creates a vehicle/route tariff row.
- `GET /api/transport-route-rates/:id` — Fetches single route tariff row.
- `PUT /api/transport-route-rates/:id` — Updates buying/selling rates or active status.
- `DELETE /api/transport-route-rates/:id` — Deletes route tariff row.

---

## 4. Umrah Calculator Inquiries & Admin Review (`/api/umrah-calculator*` — 9 Endpoints)

| Method | Path | Surface & Status | Purpose & Payload Contract |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/umrah-calculator/user` | Agency · **200 Live** (26 B) | `{ "success": true, "data": [] }`. Lists the logged-in agency's saved Umrah calculator bookings & queries (`status: "Pending" \| "On Process" \| "Confirm" \| "Cancel"`). |
| `GET` | `/api/umrah-calculator` | Admin · Static | Lists all agencies' and B2C guests' Umrah calculator submissions on `/admin-portal/umrah-calculator` and `/umrah-booking-queries`. |
| `POST` | `/api/umrah-calculator` | Agency · Static | Saves authenticated B2B calculator booking (`visaType`, `selectedGroup`, `customFlight?`, `passengerDetails`, `passengerCounts`, `totalCost`, `groupTicketPricing`, `visaDetails`, `transportList`, `roomType`, `hotelRooms` with `dateFormatVersion: "local"`). |
| `POST` | `/api/umrah-calculator/public` | Agency (Public) · Static *(`GET` probe → `500`)* | Unauthenticated B2C guest calculator submission (max 1 passenger, `contactEmail`, `contactPhone`, gated client-side by `localStorage.almamorah_b2c_booking_submitted` — proving codebase lineage from an "Al-Mamorah" portal!). |
| `GET` | `/api/umrah-calculator/:id` | Shared · Static | Loads single calculator record (`parseHotelDate` adds `+1 day` if legacy record lacks `dateFormatVersion: "local"`). |
| `GET` | `/api/umrah-calculator/:id/pdf` | Agency · Static | Server-generated PDF quote/voucher opened via `window.open(..., "_blank")`. |
| `PUT` | `/api/umrah-calculator/:id/status` | Admin · Static | Transitions calculator inquiry status (`"Pending" \| "On Process" \| "Confirm" \| "Cancel"`). |
| `PUT` | `/api/umrah-calculator/:id/rates` | Admin · Static | Admin rate override / re-pricing on a submitted Umrah calculator inquiry (adjusting custom hotel/flight/visa line items). |
| `DELETE` | `/api/umrah-calculator/:id` | Shared · Static | Deletes a saved Umrah calculator record. |

---

## 5. Tour Calculator Inquiries & City Lookup (`/api/tour-calculator*` & `/api/viewCity` — 7 Endpoints)

| Method | Path | Surface & Status | Purpose & Payload Contract |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/tour-calculator/user` | Agency · **200 Live** (26 B) | `{ "success": true, "data": [] }`. Lists the logged-in agency's saved Tour calculator records. |
| `GET` | `/api/tour-calculator` | Admin · Static | Lists all agencies' Tour calculator bookings on `/admin-portal/tour-calculator/bookings`. |
| `POST` | `/api/tour-calculator` | Agency · Static | Saves multi-country Tour calculator quote (`visaSelections`, `passengerCounts`, `hotelRooms`, `selectedGroupId?`, `groupTicketSnapshot?`, `groupTicketPricing?`, `customFlight?`). |
| `PUT` | `/api/tour-calculator/:id/status` | Admin · Static | Updates Tour calculator booking status (`"Pending" \| "On Process" \| "Confirm" \| "Cancel"`). |
| `PUT` | `/api/tour-calculator/:id/rates` | Admin · Static | Admin rate override / re-pricing on a Tour calculator booking. |
| `DELETE` | `/api/tour-calculator/:id` | Agency · Static | Deletes a saved Tour calculator record. |
| `POST` | `/api/viewCity` | Admin · Static | Lookup helper bundled in `/admin-portal/` for resolving country/city dropdown options during hotel/tour administration. |
