# 04A — Packages API (`GET /api/v1/packages` & `GET /api/v1/packages/:code`)

> **Critical Ground Truth**: `/api/v1/packages` is the **ONLY authoritative endpoint** that exposes 100% of Jinnah's live Umrah inventory (**3,443** available packages / **3,515** including `72` sold-out across **`205` active + `4` sold-out = `209` `UG-*` seat blocks**). Unlike `/api/v1/groups` (which drops `100` active + `2` sold-out groups due to `PackageTitle` deduplication), `/api/v1/packages` preserves every single `UG-*` block — and **even `?group=UG-101982` returns all `16` packages (`UP-120700`..`UP-120715`) of a hidden group!**

---

## 1. `GET /api/v1/packages`

### Query Parameters (All 21 Verified from Live Probes + `chunks_8177` + `shortlist_page`)

| Parameter | Type | Default / Cap | Verified Behavior |
| :--- | :--- | :--- | :--- |
| `page` | integer (`>= 1`) | `1` | 1-indexed page number |
| `pageSize` | integer (`1..60`) | **Clamped to `60` server-side!** | Requesting `pageSize=100` silently returns `pageSize: 60` (`totalPages: 59` for `3,515` items) |
| `soldOut` | `"true"` \| `"false"` | **Default includes sold-out (`3,515`)** | Passing `soldOut=false` filters strictly to `status: "available"` (`3,443` items, `58` pages at `pageSize=60`) |
| `code` | CSV string | — | Batch lookup used by `/shortlist`: `?code=UP-118398,UP-119509&pageSize=50` |
| `group` | string (`UG-\d+`) | — | Filter packages belonging to a specific group code. **Verified Pass-2 breakthrough**: `GET /api/v1/packages?group=UG-101982&pageSize=60` returns **`HTTP 200` with all `16` packages (`total: 16`)** even when `GET /api/v1/groups?group=UG-101982` returns `total: 0`! |
| `route` | string (`KHI`, `LHE`, `MUX`) | — | Departure gateway airport code |
| `airline` | string (`SV`, `PK`, `PA`, `9P`, `FZ`, `QR`) | — | Airline IATA code |
| `month` | string (`YYYY-MM`) | — | Departure month (e.g. `2026-12`, `2027-01`, `2027-02`) |
| `nights` | integer | — | Total nights (`14`, `18`, `19`, `20`, `21`, `28`) |
| `makkahNights` | integer | — | Makkah hotel nights (`7`, `10`, `11`, `12`, `17`) |
| `madinahNights` | integer | — | Madinah hotel nights (`7`, `8`, `9`, `10`, `11`) |
| `makkahHotel` | string (hotel slug) | — | e.g. `makkah-mira-shaeb` |
| `madinahHotel` | string (hotel slug) | — | e.g. `madinah-abraj-tabah-silver` |
| `maxDistance` | integer (meters) | — | Makkah hotel max distance to Masjid al-Haram (`300`, `500`, `800`, `1000`) |
| `room` | enum | `sharing` | Room tier used for `minPrice`/`maxPrice` filtering and price sorting (`sharing`, `quad`, `triple`, `double`) |
| `minPrice` | integer (PKR) | — | Minimum adult per-person price for selected `room` |
| `maxPrice` | integer (PKR) | — | Maximum adult per-person price for selected `room` |
| `minSeats` | integer | — | Minimum remaining seats on departure |
| `offers` | `"true"` | — | Only packages with active discount (`was != null`) |
| `featured` | `"true"` | — | Only staff-featured packages |
| `q` | string | — | Free-text search (city, airline, hotel, flight no., date, or package code) |
| `sort` | enum | `"date"` (departure date asc; omitted from URL when active) | **All 6 exact enum strings extracted from `chunks_8177`**: `"date"` (default), `"price_asc"`, `"price_desc"`, `"seats"` (most seats), `"duration"` (shortest trip), `"distance"` (closest to Haram). **Pass-2 Empirical Proof (`?soldOut=false&sort=price_asc&page=1..3&pageSize=60`)**: Out of the **180 lowest-priced packages** across Jinnah's entire catalog, **`39` packages (`21.7%`)** belong to `7` hidden groups (`UG-101982`, `UG-101985`, `UG-101983`, `UG-101987`, `UG-101981`, `UG-101971`, `UG-101980`) absent from `/api/v1/groups`! |

### Caching & Rate-Limit Headers (Observed Live)
- `cache-control: public, max-age=0, s-maxage=60, stale-while-revalidate=300`
- `ratelimit-limit: 300`, `ratelimit-remaining: 298`
- `etag: W/"..."`, `content-encoding: br`

### Live Response Envelope (`GET /api/v1/packages?page=1&pageSize=3`)
```json
{
  "items": [
    {
      "code": "UP-116231",
      "groupCode": "UG-101727",
      "status": "available",
      "airline": { "code": "SV", "name": "Saudi Arabian Airlines", "logoUrl": null },
      "origin": { "code": "KHI", "city": "Karachi" },
      "destination": { "code": "JED", "city": "Jeddah" },
      "departureDate": "2026-12-24",
      "returnDate": "2027-01-13",
      "nights": 20,
      "seatsAvailable": 1,
      "daysToDeparture": 3,
      "outbound": {
        "flightNo": "SV-701",
        "from": { "code": "KHI", "city": "Karachi" },
        "to": { "code": "JED", "city": "Jeddah" },
        "date": "2026-12-24",
        "departTime": "10:20",
        "arriveTime": "12:45",
        "arrivesNextDay": false,
        "baggage": "23"
      },
      "return": {
        "flightNo": "SV-704",
        "from": { "code": "JED", "city": "Jeddah" },
        "to": { "code": "KHI", "city": "Karachi" },
        "date": "2027-01-13",
        "departTime": "19:35",
        "arriveTime": "01:20",
        "arrivesNextDay": true,
        "baggage": "23+23"
      },
      "makkahNights": 12,
      "madinahNights": 8,
      "makkahHotel": {
        "slug": "makkah-maysan-fiddi",
        "name": "Maysan Fiddi",
        "city": "MAKKAH",
        "orSimilar": true,
        "distanceMeters": null,
        "hasShuttle": true,
        "starRating": null,
        "imageUrl": "https://fullumrahpackage.com/api/public/fup/v1/static/CRM/img/makkah.png",
        "staffImages": false,
        "photoFolder": "MAYSAN FIDDI OR SIMILAR"
      },
      "madinahHotel": {
        "slug": "madinah-retaj-al-madina",
        "name": "Retaj Al Madina",
        "city": "MADINAH",
        "orSimilar": true,
        "distanceMeters": 1200,
        "hasShuttle": true,
        "starRating": null,
        "imageUrl": "https://fullumrahpackage.com/api/public/fup/v1/static/HotelGallery/RETAJ%20AL%20MADINA%20OR%20SIMILAR/20260511203329139_554827241.jpg",
        "staffImages": false,
        "photoFolder": "RETAJ AL MADINA OR SIMILAR"
      },
      "prices": {
        "sharing": { "price": 240099, "was": null, "discountLabel": null },
        "quad": { "price": 245799, "was": null, "discountLabel": null },
        "triple": { "price": 255199, "was": null, "discountLabel": null },
        "double": { "price": 274099, "was": null, "discountLabel": null },
        "childNoBed": { "price": 200000, "was": null, "discountLabel": null },
        "infant": { "price": 78000, "was": null, "discountLabel": null }
      },
      "featured": false,
      "tag": null,
      "badges": ["few_seats", "departs_soon"],
      "services": [
        { "slug": "taif-ziyarat", "name": "Taif Ziyarat", "kind": "COMPLIMENTARY", "icon": "mountain", "description": null },
        { "slug": "umrah-from-taif", "name": "Umrah from Taif", "kind": "COMPLIMENTARY", "icon": "landmark", "description": null },
        { "slug": "makkah-ziyarat", "name": "Makkah Ziyarat", "kind": "COMPLIMENTARY", "icon": "map-pin", "description": null },
        { "slug": "madina-ziyarat", "name": "Madina Ziyarat", "kind": "COMPLIMENTARY", "icon": "map-pin", "description": null }
      ]
    }
  ],
  "page": 1,
  "pageSize": 3,
  "total": 3515,
  "totalPages": 1172
}
```

---

## 2. `GET /api/v1/packages/:code`

- **Path format**: `UP-\d+` (e.g. `/api/v1/packages/UP-118398`). Non-existent codes (or wrong segments like `/api/v1/packages/filters`) return `HTTP 404` `{"error":"Package not found","code":"NOT_FOUND"}`.
- **Direct object response** (no `{ item }` wrapper!).
- **Key Additions vs List Endpoint**:
  1. `makkahHotel` and `madinahHotel` are **expanded** with `description`, `amenities[]`, `latitude`, `longitude`, and `images: [{ url, alt }]`.
  2. **`alternatives[]`** (Array of **15–18 sibling hotel packages** sharing the exact same `groupCode` / flight!).
     - Each `alternatives[i]` has the compact group-embedded shape: `{ code, status, makkahNights, madinahNights, makkahHotel, madinahHotel, prices, featured, tag, badges }`.
     - **Strategic Value**: Because `GET /api/v1/groups?group=UG-101982` returns `[]` for hidden package-only groups, calling `GET /api/v1/packages/UP-120700` returns the full departure **plus all 15–17 sibling hotel options in a single `GET`**!
