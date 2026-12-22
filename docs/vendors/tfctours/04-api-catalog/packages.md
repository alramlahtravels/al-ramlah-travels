# API Catalog — Umrah Packages, Umrah Bookings, Special Offers, Visas & Transports (33 Endpoints)

> **Base URL**: `https://groups.tfctours.com/api`  
> **Reconciled Domain Totals**: **33 unique endpoints** — **4 verified live**, **7 in Agency SPA**, **26 Admin-only** (`/admin-portal/`).

---

## 1. `GET /api/umrahpackages/` *(Verified Live — HTTP 200; Agency SPA)*
- **Auth**: Works both unauthenticated (public `/umrah-packages`) and with `Authorization: Bearer`.
- **Live Payload Size**: **1,220,984 bytes (1.22 MB)** returning **604 packages** in a single unpaginated JSON array (`meta.total: 604`).
- **Live Breakdown**: `305`× `packageSource: "ecrm"` + `299`× `packageSource: "upsky"` (`0` native `local-db`, `0` `travel-network`; all `604` have `internalStatus: "Public"`).
- **Hidden Server-Side Margin Layer Discovered in Pass 2**: Before returning `upsky` and `ecrm` packages on `GET /api/umrahpackages/`, TFC's backend bakes in Admin-configured **supplier margins** (`PUT /api/umrahpackages/supplier-margin`) and **per-package overrides** (`PUT /api/umrahpackages/package-margin`) and filters out hidden upstream IDs (`PUT /api/umrahpackages/supplier-visibility`)!

### Schema A — UpSky-Sourced Package (`packageSource: "upsky"`, 299 live rows)
```json
{
  "id": "upsky_725_1828",
  "_id": "upsky_725_1828",
  "packageName": "SAUDI ARABIAN AIRLINES SV21D-LHE",
  "logo": "https://...",
  "flightLogo": "https://...",
  "days": 21,
  "availableRooms": 3,
  "internalStatus": "Public",
  "packageSource": "upsky",
  "upsky_group_id": "725",
  "upsky_package_id": "725",
  "upskyRaw": {
    "booking_params": {},
    "from_date": "2026-12-31",
    "to_date": "2027-01-20",
    "route_code": "LHE-JED-LHE"
  },
  "flights": [
    {
      "airline": "SAUDI ARABIAN AIRLINES",
      "flightNo": "SV 733",
      "depDate": "2026-12-31T00:00:00.000Z",
      "depTime": "18:10",
      "arrDate": "2026-12-31T00:00:00.000Z",
      "arrTime": "21:50",
      "sectorFrom": "LHE",
      "sectorTo": "JED",
      "fromTerminal": "",
      "toTerminal": "",
      "flightClass": "",
      "baggage": "23 KG",
      "meal": "Meal Included"
    }
  ],
  "hotels": [
    {
      "name": "Mather Al Jewar (550m) or similar n",
      "supplier": { "name": "", "_id": "" },
      "location": { "city": "Makkah", "distance": "550" },
      "rating": 0,
      "nights": 13,
      "nightCount": 13,
      "sharedRoom": { "buyingPrice": 0, "buyingRoe": 1, "sellingPrice": 0, "sellingRoe": 1 },
      "doubleRoom": { "buyingPrice": 0, "buyingRoe": 1, "sellingPrice": 0, "sellingRoe": 1 },
      "tripleRoom": { "buyingPrice": 0, "buyingRoe": 1, "sellingPrice": 0, "sellingRoe": 1 },
      "quadRoom": { "buyingPrice": 0, "buyingRoe": 1, "sellingPrice": 0, "sellingRoe": 1 }
    }
  ],
  "transports": [],
  "visa": {
    "visaId": "",
    "visaType": "transport",
    "supplier": { "name": "", "_id": "" },
    "withTransport": true,
    "buyingPrice": 0,
    "buyingRoe": 1,
    "sellingPrice": 41250,
    "sellingRoe": 1,
    "currency": "PKR"
  },
  "packageTotals": {
    "double": 499900,
    "triple": 417200,
    "quad": 375800,
    "shared": 363500,
    "childWithoutBed": 0,
    "infant": 0,
    "incentive": 0
  },
  "createdAt": "2026-12-21T00:00:00.000Z",
  "updatedAt": "2026-12-21T00:00:00.000Z"
}
```
> **UpSky Quirks**: Omits `rooms` (prices live in `packageTotals`), omits top-level `airlineName`, sets `visa.withTransport: true` (`sellingPrice: 41250` on 261 rows / `40125` on 38 rows), leaves `transports: []` on 262/299 rows (populated on 37/299 rows), and sets `flights[].meal: "Meal Included"`.

### Schema B — eCRM-Sourced Package (`packageSource: "ecrm"`, 305 live rows)
```json
{
  "id": "ecrm_fc746d1a-68cd-4c4a-aece-865beaa656f5",
  "_id": "ecrm_fc746d1a-68cd-4c4a-aece-865beaa656f5",
  "packageName": "PKG#973 25FEB LHE  JED (9P)",
  "logo": "",
  "flightLogo": "",
  "airlineName": "Fly Jinnah",
  "airlineCode": "9P",
  "days": 19,
  "availableRooms": 40,
  "travelDate": "2027-02-25",
  "internalStatus": "Public",
  "packageSource": "ecrm",
  "ecrm_package_oid": "fc746d1a-68cd-4c4a-aece-865beaa656f5",
  "ecrm_group_oid": "89082552-6888-41c8-91c5-026e5d66f5cc",
  "ecrmRaw": { "PackageOid": "fc746d1a-...", "GroupOid": "89082552-..." },
  "flights": [
    {
      "airline": "Fly Jinnah",
      "flightNo": "9P 586",
      "depDate": "2027-02-25T00:00:00.000Z",
      "depTime": "17:30",
      "arrDate": "2027-02-25T00:00:00.000Z",
      "arrTime": "21:45",
      "sectorFrom": "LHE",
      "sectorTo": "JED",
      "baggage": ""
    }
  ],
  "hotels": [
    {
      "name": "RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH",
      "location": { "city": "Makkah", "distance": "" },
      "nights": 11
    },
    {
      "name": "MANAZIL AL MARJHAAN AL MADINA (1000 METER)",
      "location": { "city": "Madinah", "distance": "" },
      "nights": 8
    }
  ],
  "transports": [],
  "visa": null,
  "rooms": {
    "double": 363999,
    "triple": 328999,
    "quad": 315999,
    "sharing": 301999,
    "childWithoutPackage": 0,
    "InfantWithoutPackage": 0
  },
  "packageTotals": {
    "double": 363999,
    "triple": 328999,
    "quad": 315999,
    "shared": 301999,
    "childWithoutBed": 0,
    "infant": 0,
    "incentive": 0
  },
  "notes": ""
}
```

---

## 2. `GET /api/umrahpackages/:id` *(Verified Live in Pass 2 — HTTP 500 `CastError` on Upstream IDs!)*
- **Auth**: Bearer · **Surface**: Shared (`Agency` + `Admin`)
- **Pass-2 Live Verification on 2 Real Package IDs (`1` `ecrm` + `1` `upsky`)**:
  1. `GET /api/umrahpackages/ecrm_fc746d1a-68cd-4c4a-aece-865beaa656f5` → **HTTP `500 Internal Server Error` (`413 B`)**:
     ```json
     {
       "success": false,
       "message": "Error fetching package",
       "error": {
         "stringValue": "\"ecrm_fc746d1a-68cd-4c4a-aece-865beaa656f5\"",
         "valueType": "string",
         "kind": "ObjectId",
         "value": "ecrm_fc746d1a-68cd-4c4a-aece-865beaa656f5",
         "path": "_id",
         "reason": {},
         "name": "CastError",
         "message": "Cast to ObjectId failed for value \"ecrm_fc746d1a-68cd-4c4a-aece-865beaa656f5\" (type string) at path \"_id\" for model \"umrahPackagemodel\""
       }
     }
     ```
  2. `GET /api/umrahpackages/upsky_725_1828` → **HTTP `500 Internal Server Error` (`332 B`)** with the exact same `CastError` on Mongoose model **`"umrahPackagemodel"`**!
- **Forensic Comparison vs List Endpoint (`GET /api/umrahpackages/`) & Live TFC Bug**:
  - `GET /api/umrahpackages/` merges native MongoDB `umrahPackagemodel` rows with live/cached `upsky` and `ecrm` feeds in memory, returning **100% of fields** directly in the list array (`DetailPage` renders entirely from `location.state` without calling `:id`).
  - `GET /api/umrahpackages/:id` runs `umrahPackagemodel.findById(req.params.id)` directly in Mongoose — so it **ONLY works for 24-hex native `local-db` ObjectIds** (`0` live rows currently exist) and crashes with `500 CastError` on all `604` live upstream packages!
  - **Live Frontend Bug in `UmrahBooking` (`index-B5Df6QDt.js` offset `2,726,950`)**: When opening an Umrah booking detail modal, TFC wrote `if (!["travel-network", "ecrm"].includes(kr.packageSource)) axiosInstance.get(\`/umrahpackages/${Va}\`)` — **forgetting `"upsky"`**, so inspecting any `upsky` Umrah booking lacking embedded `packageData` triggers a live `500 CastError`!

---

## 3. Admin Umrah Package Management & Margin Endpoints (8 Endpoints — Admin SPA)

Used by `/admin-portal/manage-package`, `/create-package`, and `/update-umrah-package/:id`:

| Method | Path | Purpose & Request / Response Contract |
| :---: | :--- | :--- |
| `GET` | `/api/umrahpackages/admin` | Returns `{ success: true, data: Package[], margins: { upsky: number, ecrm: number } }` — includes both `Public` and `Private` native packages plus upstream `upsky` and `ecrm` packages with `packageMargin` and `visibility` flags! |
| `POST` | `/api/umrahpackages/` | Creates a native `local-db` Umrah package linked to `selectedGroupTicketId`, native `hotels[]`, `visas`, and `transports[]`. |
| `PUT` | `/api/umrahpackages/:id` | Updates a native 24-hex ObjectId Umrah package. |
| `DELETE` | `/api/umrahpackages/:id` | Deletes a native 24-hex ObjectId Umrah package. |
| `PATCH` | `/api/umrahpackages/:id/internal-status` | Body: `{ "internalStatus": "Public" \| "Private" }`. Toggles public visibility of a native package. |
| `PUT` | `/api/umrahpackages/supplier-margin` | Body: `{ "source": "upsky" \| "ecrm", "marginAmount": number }`. Sets global PKR server-side markup added to every package from that upstream supplier! |
| `PUT` | `/api/umrahpackages/package-margin` | Body: `{ "source": "upsky" \| "ecrm", "packageId": string, "packageName": string, "marginAmount": number }`. Overrides the PKR server-side markup for one specific upstream package! |
| `PUT` | `/api/umrahpackages/supplier-visibility` | Body: `{ "source": "upsky" \| "ecrm", "packageIds": string[], "isVisible": boolean }`. Hides or reveals specific upstream packages before `GET /api/umrahpackages/` serves them to agencies. |

---

## 4. Agency & Admin Umrah Bookings Endpoints (11 Endpoints)

| Method | Path | Surface & Status | Purpose & Contract |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/umrah-bookings/my-bookings` | Agency · **200 Live** (36 B) | Unpaginated `{ "success": true, "count": 0, "data": [] }` (verified with historical params `?page=1&limit=50&from=2020-01-01&to=2027-12-31&all=true` — ignores query params and returns all bookings for the authenticated agency). |
| `POST` | `/api/umrah-bookings` | Agency · Static | `multipart/form-data`: `packageId`, `packageName`, `packageSource`, `roomType`, `specialRequests`, `pricing[*]`, `packageData`, `passengers[i][*]`, `passportFile_i`. |
| `POST` | `/api/umrah-bookings/:id/submit-payment` | Agency · Static | `multipart/form-data`: `amount`, `method`, `receiptNumber`, `notes`, `receiptFile`, `bankAccountId`. |
| `GET` | `/api/umrah-bookings/:id/voucher-pdf` | Shared · Static | Downloads `application/pdf` blob (`umrah-voucher-{bookingNumber}.pdf`). |
| `GET` | `/api/umrah-bookings/admin/all` | Admin · Static | Lists all agencies' Umrah package bookings across the platform (`{ success: true, data: UmrahBooking[] }`). |
| `PATCH` | `/api/umrah-bookings/:id/overall-status` | Admin · Static | Transitions `overallStatus` (`"Pending" \| "On Hold" \| "In Progress" \| "Confirmed" \| "Completed" \| "Cancelled"`). |
| `PATCH` | `/api/umrah-bookings/:id/visa-status` | Admin · Static | Updates independent `visaStatus.status` axis on an Umrah booking. |
| `PATCH` | `/api/umrah-bookings/:id/hotel-status` | Admin · Static | Updates independent `hotelStatus.status` axis on an Umrah booking. |
| `PATCH` | `/api/umrah-bookings/:id/extend-hold` | Admin · Static | Extends `expiresAt` hold deadline on an unpaid Umrah booking. |
| `PATCH` | `/api/umrah-bookings/payment/:id/review` | Admin · Static | Approves or rejects an uploaded Umrah payment receipt slip. |
| `PATCH` | `/api/umrah-bookings/savePassengerDiscounts` | Admin · Static | Applies per-passenger PKR discounts and recalculates Umrah booking totals. |

---

## 5. Special Offers, Package Visas & Package Transports CRUD (12 Endpoints)

### 5.1 Promotional Special Offers (`/api/specialOffer/*` — 4 Endpoints)
- **`GET /api/specialOffer/getSpecialOffers`** *(Verified Live — HTTP 200, 1,045 B; Shared)*: Returns 4 Cloudinary banner cards (`"Umrah Visa Only"`, `"Tour Package 3 in 1"`, `"Tour Package 4 in 1"`, `"Tour Package 5 in 1"`).
- **Admin CRUD (3 Static — `/admin-portal/special-offers`)**:
  - `POST /api/specialOffer/createSpecialOffer` (`multipart/form-data` image upload to Cloudinary `dpzqadrxs`)
  - `PUT /api/specialOffer/updateSpecialOffer`
  - `DELETE /api/specialOffer/deleteSpecialOffer`

### 5.2 Native Package Visa Components (`/api/visas/*` — 4 Endpoints, Admin SPA `/visaManagement` & `/add-visa`)
*(Distinct from Calculator `/api/ummrah-visa`! Used when assembling native `local-db` Umrah packages in `/admin-portal/create-package`.)*
- `GET /api/visas/all` — Lists native package visa templates (split into `"Umrah Visa — Without Transport"` and `"Umrah Visa — With Transport"`, buying vs selling prices & supplier).
- `POST /api/visas/create` — Creates a native package visa template.
- `PUT /api/visas/update/:id` — Updates a native package visa template.
- `DELETE /api/visas/delete/:id` — Deletes a native package visa template.

### 5.3 Native Package Transport Components (`/api/transports/*` — 4 Endpoints, Admin SPA `/transport`)
*(Distinct from Calculator `/api/transport-route-rates`! Used when assembling native `local-db` Umrah packages.)*
- `GET /api/transports/all` — Lists native package transport templates (`transportType`, `route`, supplier, buying/selling price).
- `POST /api/transports/create` — Creates a native package transport template.
- `PUT /api/transports/update/:id` — Updates a native package transport template.
- `DELETE /api/transports/delete/:id` — Deletes a native package transport template.
