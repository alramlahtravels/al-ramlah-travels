# API Catalog — Hotels Catalog, Global Sector Margin & Server-Side Pricing Rules (10 Endpoints)

> **Base URL**: `https://groups.tfctours.com/api`  
> **Reconciled Domain Totals**: **10 unique endpoints** — **3 verified live**, **7 in Agency SPA**, **3 Admin-only** (`/admin-portal/`).

---

## 1. `GET /api/hotels/all` *(Verified Live — HTTP 200, 101,211 B, 30 hotels; Shared)*
- **Auth**: Bearer
- **Live Composition (`count: 30`)**:
  - **24 Haramain Hotels** (`15` Makkah split across `"Makkah"` [9] + `"MAKKAH"` [6]; `9` Madinah split across `"Madinah"` [4] + `"MADINAH"` [5] — inconsistent MongoDB casing!).
  - **6 Generic Tour Calculator Placeholders** (`"Any Hotel"` in Dubai, Baku, Bali or Jakarta, Colombo, Bangkok, Kualalumpur; buying `8,000` → selling `10,000` PKR/night).

### Live Hotel Document Schema (SAR Rate-Slab Variant — 10 Haramain Hotels)
```json
{
  "_id": "6ae59fde7adf5248e0cc093a",
  "id": "6ae59fde7adf5248e0cc093a",
  "hotelName": "Kiswah Tower Hotel (shuttle service)",
  "name": "Kiswah Tower Hotel (shuttle service)",
  "city": "Makkah",
  "country": "SAUDI ARABIA",
  "location": { "city": "Makkah", "address": "" },
  "distance": 1000,
  "rating": 4,
  "mapUrl": "",
  "checkInTime": "14:00",
  "checkOutTime": "12:00",
  "contactNumber": "<REDACTED_PHONE>",
  "email": "hotel@tfctours.com",
  "isActive": true,
  "description": "",
  "amenities": [],
  "hotelImages": [],
  "hotelInfo": { "name": "Kiswah Tower Hotel (shuttle service)", "city": "Makkah", "rating": 4 },
  "roomOptions": [
    {
      "_id": "6aeec26fddd2e26a82e48b60",
      "name": "Standard Seprate Room",
      "sellingPricePerNight": 9240,
      "buyingPricePerNight": 7600,
      "sellingPrice": 9240,
      "sellingAmount": 120,
      "sellingCurrency": "SAR",
      "sellingRoe": 77,
      "buyingPrice": 100,
      "buyingCurrency": "SAR",
      "buyingRoe": 76,
      "capacity": 4,
      "amenities": []
    }
  ],
  "rateSlabs": [
    {
      "fromDate": "2026-11-01",
      "toDate": "2026-12-15",
      "roomOptions": [
        {
          "_id": "6aeec26fddd2e26a82e48b5f",
          "id": "6aeec26fddd2e26a82e48b5f",
          "name": "Standard Seprate Room",
          "sellingPricePerNight": 9240,
          "buyingPricePerNight": 7600,
          "sellingPrice": 9240,
          "sellingAmount": 120,
          "sellingCurrency": "SAR",
          "sellingRoe": 77,
          "buyingPrice": 100,
          "buyingCurrency": "SAR",
          "buyingRoe": 76,
          "capacity": 4,
          "amenities": []
        }
      ]
    }
  ],
  "createdAt": "2026-10-31T07:59:26.776Z",
  "updatedAt": "2026-11-07T06:17:19.203Z"
}
```
- **Date-Slab Engine (`getHotelStayRates`)**: Iterates night-by-night `[checkIn, checkOut)` (max 3,660 nights); requires **exactly 1 matching slab** per night (`rateSlabs: []` on 20/30 hotels falls back to unbounded `hotel.roomOptions`); only room names matching `/sharing/i` multiply by `occupancy` (`MAX_SHARING_PAX = 100`), while all private rooms bill per room per night.

---

## 2. Hotel Detail & Admin CRUD Endpoints (4 Static Endpoints)

*(Bundled in `hotelApi` across both Agency SPA and Admin SPA `/admin-portal/hotel`, except `GET /:id` which is only in Agency `hotelApi`.)*

| Method | Path | Surface | Purpose |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/hotels/:id` | Agency SPA | Fetches a single hotel record by 24-hex ObjectId. |
| `POST` | `/api/hotels/create` | Shared (`Agency` helper + `Admin` UI) | Creates a hotel record (supports `multipart/form-data` images + JSON `roomOptions` & `rateSlabs`). |
| `PUT` | `/api/hotels/update/:id` | Shared (`Agency` helper + `Admin` UI) | Updates hotel metadata, `isActive`, `roomOptions`, and seasonal `rateSlabs`. |
| `DELETE` | `/api/hotels/delete/:id` | Shared (`Agency` helper + `Admin` UI) | Deletes a hotel record. |

---

## 3. Global Client-Side Sector Margin (`/api/sector/getMargin` & `/applyMargin` — 2 Endpoints)

- **`GET /api/sector/getMargin`** *(Verified Live — HTTP 200, 93 B; Shared)*:
  ```json
  {
    "success": true,
    "data": {
      "value": 1000,
      "type": "amount",
      "appliedAt": "2026-12-18T06:45:25.717Z"
    }
  }
  ```
  Tier 4 fallback margin applied **client-side** in `AllGroupsPackages` and `BookingForm`. Exact `type` enum: `"amount"` or **`"percent"`** (lowercase!).
- **`POST /api/sector/applyMargin`** *(Static — Admin SPA `/` Dashboard, gated by `dashboard_apply_margin`)*:
  Body: `{ "value": number, "type": "amount" | "percent" }`. Updates the global singleton returned by `GET /api/sector/getMargin`.

---

## 4. `GET /api/group-margin/all` *(Verified Live — HTTP 404; Agency SPA)*
- **Live Response (`404 Not Found`, 36 B)**: `{ "message": "API endpoint not found" }`.
- **Why It 404s**: Legacy Tier 2 category-margin route (`group-category-umrah`, `group-category-ksa`, etc.) called on every `/dashboard/groups` visit, superseded on the backend by the new **3-scope `PricingRule` engine** (`/api/pricing-rules`) below!

---

## 5. Pass-2 Discovery: Server-Side 3-Scope `PricingRule` Engine (`/api/pricing-rules` — 2 Endpoints, Admin SPA)

Decompiled from `/admin-portal/api-groups` (`A7e` at `admin_portal__index-CkmpUoJf.js` offset `3,823,033`), gated by permission `api_groups`:

| Method | Path | Purpose & Exact Schema |
| :---: | :--- | :--- |
| `GET` | `/api/pricing-rules` *(called as `/pricing-rules/`)* | Returns `{ success: true, data: Array<{ _id, scope: "provider" \| "sector" \| "group", key: string, isHidden: boolean, margin: number, label?: string }> }`. |
| `POST` | `/api/pricing-rules` | Upserts a rule: `{ "scope": "provider" \| "sector" \| "group", "key": string, "isHidden": boolean, "margin": number, "label": string }`. |

### Exact Server-Side Additive Margin & Visibility Formula (`G(group, sector)` in `A7e`)
For every external unified group (`source` in `["admin", "al-haider", "travel-network", "upsky", "mct", "ALSABOOR", "amaar-shoaib", "skypass"]`):
- **Provider Key**: `scope = "provider"`, `key = group.source || "admin"` (e.g., `"mct"`, `"upsky"`, `"al-haider"`).
- **Sector Key**: `scope = "sector"`, `key = group.sector.toUpperCase().trim()` (e.g., `"LHE-JED-LHE"`).
- **Group Key**: `scope = "group"`, `key = "${group.source || 'admin'}:${group.id}"` (e.g., `"mct:12616"`).
- **Additive Server Markup**:
  $$\text{serverAddedMarginPkr} = \text{rule}_{\text{provider}}.\text{margin} + \text{rule}_{\text{sector}}.\text{margin} + \text{rule}_{\text{group}}.\text{margin}$$
- **Disjunctive Hide Filter**:
  $$\text{isHiddenFromAgencies} = \text{rule}_{\text{provider}}.\text{isHidden} \lor \text{rule}_{\text{sector}}.\text{isHidden} \lor \text{rule}_{\text{group}}.\text{isHidden}$$

This means TFC applies **two stacked margin layers** on unified group tickets: (1) the **server-side 3-scope additive `PricingRule` markup** baked into `group.price` inside `/api/sector/getUnifiedGroups`, followed by (2) the **client-side 4-tier waterfall** (`+PKR 1,000` `/api/sector/getMargin`) in the browser!
