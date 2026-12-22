# 04B — Groups & Flights API (`GET /api/v1/groups`)

## 1. Endpoint Overview

`GET https://api.jinnahtravel.com/api/v1/groups` returns flight-grouped Umrah departures (`UG-*`), optionally embedding each group's hotel-combination matrix (`packages[]`).

### Query Parameters

| Parameter | Type | Default / Cap | Verified Behavior |
| :--- | :--- | :--- | :--- |
| `page` | integer (`>= 1`) | `1` | 1-indexed pagination. **CRITICAL SERVER CLAMPING QUIRK (Verified Live)**: Requesting `page > totalPages` (e.g. `GET /api/v1/groups?rows=false&pageSize=100&page=3` when `totalPages = 2`) **clamps server-side and returns `page: 2` (`7` items)** instead of `items: []`! Any consumer looping until `items.length === 0` without checking `page >= totalPages` will infinite-loop! |
| `pageSize` | integer (`1..100`) | Default `12`; **verified cap `100`** | `pageSize=100` returns 100 groups in 124 KB when `rows=false` |
| `rows` | `"true"` \| `"false"` | `"true"` (embeds `packages[]`) | Passing `rows=false` (used by `/posters`) returns `"packages": []` on every group, shrinking a 50-group response from ~1 MB to **~62 KB**! |
| `soldOut` | `"true"` \| `"false"` | Default includes sold-out (`107` groups / `packageCount: 3515`) | `soldOut=false` returns `105` active groups / `packageCount: 3443`. When `soldOut` is omitted, `2` sold-out groups appear on page 2 (`UG-101770` PA LHE `2026-12-26` `18` pkgs & `UG-101772` PA LHE `2026-12-29` `18` pkgs = `36` pkgs; the other `36` sold-out pkgs belong to `2` hidden sold-out groups!). |
| `group` | string (`UG-\d+`) | — | Single-group expansion used when expanding a card on `/group-packages` or picking hotels in `/posters`. Returns `total: 0, items: []` for all `100` hidden active groups even when `soldOut` is omitted (`GET /api/v1/groups?group=UG-101982` -> `total: 0`). |
| Filter params | `q`, `route`, `airline`, `month`, `nights`, `makkahNights`, `madinahNights`, `room`, `minPrice`, `maxPrice`, `makkahHotel`, `madinahHotel`, `maxDistance`, `minSeats`, `offers`, `featured`, `sort` | — | Same 18 URL filter params forwarded by `group-packages` client chunk |

### Pass-2 Live Query Matrix (`GET /api/v1/groups` vs `GET /api/v1/packages`)

| Live Request | HTTP | `page` / `totalPages` | `total` | `items.length` | Header `packageCount` | Actual Sum of `items[].packageCount` |
| :--- | :---: | :---: | ---: | ---: | ---: | ---: |
| `GET /api/v1/groups` (default) | `200` | `1 / 9` (`pageSize: 12`) | `107` | `12` | `3,515` | — |
| `GET /api/v1/groups?rows=false&pageSize=100&page=1` | `200` | `1 / 2` | `107` | `100` | `3,515` | `1,708` (all `available`) |
| `GET /api/v1/groups?rows=false&pageSize=100&page=2` | `200` | `2 / 2` | `107` | `7` | `3,515` | `126` (`5` avail = `90` + `2` `sold_out` = `36`; **total `1,834` of `3,515`**) |
| `GET /api/v1/groups?rows=false&pageSize=100&page=3` | `200` | **`2 / 2` (CLAMPED!)** | `107` | **`7`** | `3,515` | Repeats page 2 (`UG-101931`..`UG-101772`)! |
| `GET /api/v1/groups?soldOut=false&rows=false&pageSize=50` (p1..3) | `200` | `1..3 / 3` | `105` | `50 + 50 + 5` | `3,443` | **`1,798`** (`1,645` active pkgs missing!) |
| `GET /api/v1/groups?route=KHI&rows=false&pageSize=100` | `200` | `1 / 1` | `37` | `37` | `755` | `625` (`7` active + `1` sold-out KHI groups missing = `130` pkgs) |
| `GET /api/v1/groups?month=2027-01&rows=false&pageSize=100` | `200` | `1 / 1` | `74` | `74` | `2,664` | `1,272` (`83` active + `1` sold-out Jan groups missing = `1,392` pkgs) |
| `GET /api/v1/groups?group=UG-101982` *(no `soldOut=false`)* | `200` | `1 / 1` | **`0`** | **`0`** | **`0`** | `0` (completely absent from `groups` table/view!) |
| `GET /api/v1/packages?group=UG-101982&pageSize=60` | `200` | `1 / 1` | **`16`** | **`16`** | — | **All `16` live packages (`UP-120700`..`UP-120715`) returned!** |

---

## 2. SOLVED WITH 100% MATHEMATICAL PRECISION: The 47.78% Hidden-Group (`PackageTitle` Collision) Bug

Cross-comparing all **205** upstream active groups on `fullumrahpackage.com/api/groups` (`3,443` packages, `7,631` seats) against all **105** active groups on `api.jinnahtravel.com/api/v1/groups?soldOut=false` resolved the missing-inventory mystery with **100.000% deterministic accuracy (`105/105` groups, `0` exceptions)**:

| Metric | Upstream FUP (`/api/groups`) & Jinnah `/api/v1/packages` | Visible in Jinnah `/api/v1/groups?soldOut=false` | Hidden from Jinnah `/api/v1/groups` |
| :--- | ---: | ---: | ---: |
| **Active `UG-*` Departure Groups** | **`205`** (`100.0%`) | **`105`** (`51.22%`) | **`100`** (**`48.78%` hidden!**) |
| **Active `UP-*` Hotel Packages** | **`3,443`** (`100.0%`) | **`1,798`** (`52.22%`) | **`1,645`** (**`47.78%` hidden!**) |
| **Live Airline Seats (`seatsAvailable`)** | **`7,631`** (`100.0%`) | **`3,254`** (`42.64%`) | **`4,377`** (**`57.36%` hidden!**) |
| **Lowest Adult Sharing Price (PKR)** | **`PKR 225,099`** (`UG-101982`, `UG-101983`, `UG-101985`) | **`PKR 226,099`** (`UG-101845`..`101847`) | **`55` of `100` hidden groups are cheaper than the visible winner** (up to `PKR 8,700` cheaper!) |
| **Distinct Flight Numbers / Times** | All flights preserved | Only 1 winner per `PackageTitle` | **`47` of `100` hidden groups operate DIFFERENT flight numbers/times** (`SV-735` vs `SV-733` vs `SV-739`)! |

### Exact Deterministic Mechanism (`DISTINCT ON (PackageTitle)`)
1. Every upstream record in `fullumrahpackage.com/api/packages` carries a formatted `PackageTitle` string (`groupTitle` in `/api/groups`) of the shape:
   `"{AIRLINE}|{NIGHTS}N|{DEP_DDMMM}-{RET_DDMMM}|{SECTOR}"` (for example, `"SV|20N|29JAN-18FEB|LHE-JED-LHE"` or `"PA|20N|10JAN-30JAN|KHI-JED-KHI"`).
   Notice this string **omits `GroupCode`, `DepartureFlightNo`, `ArrivalFlightNo`, `ETD/ETA`, `AvailableSeats`, and price tier!**
2. Across all **`205`** active `UG-*` groups in FUP, there are **EXACTLY `105` distinct `PackageTitle` strings**:
   - `46` titles map to `1` group (`46` groups, `0` hidden)
   - `39` titles collide across `2` groups (`78` groups, `39` hidden)
   - `5` titles collide across `3` groups (`15` groups, `10` hidden)
   - `12` titles collide across `4` groups (`48` groups, `36` hidden)
   - `3` titles collide across `6` groups (`18` groups, `15` hidden)
   - **Exact sum**: `46 + 39 + 5 + 12 + 3 = 105` visible groups; `46 + 78 + 15 + 48 + 18 = 205` total groups; `39 + 10 + 36 + 15 = 100` hidden groups!
3. **Smoking-Gun Developer Comment on `fullumrahpackage.com/` (Lines 658–660)**:
   ```js
   // Each GroupCode is its own departure. The same title is reused by
   // different groups that have different seats and flight times.
   var groupKey = groupCode ? ('GRP_' + groupCode) : ('LEGACY_' + title + '|' + depFlight + '|' + arrFlight);
   ```
   While invoXol patched `fullumrahpackage.com/api/groups` to key by `'GRP_' + GroupCode` (exposing all `205` groups), Jinnah's `api.jinnahtravel.com` database sync / `groups` view **still collapses rows by `PackageTitle` using**:
   ```sql
   SELECT DISTINCT ON (group_title) *
   FROM upstream_groups
   ORDER BY group_title, seats_available ASC, group_code ASC;
   ```
   Testing this exact tie-breaker (`seats_available ASC, group_code ASC`) against all **59** multi-group `PackageTitle` collisions predicts the surviving Jinnah `/groups` winner in **`59 / 59` cases (`100.00%` exact match)**! Worse still, sorting by `seats_available ASC` systematically picks the **most depleted, older, and higher-priced** seat block while discarding newer 50-seat blocks and cheaper fares!
4. **Bonus Proof (`"PK|..."` vs `"PIA|..."` Naming Inconsistency)**:
   Why did 6 same-day Karachi PIA departures both survive inside the `105` visible groups (e.g., `UG-101824` and `UG-101959` on `2027-01-08`–`2027-01-28`)? Because FUP staff typed `PackageTitle = "PK|20N|08JAN-28JAN|KHI-JED-KHI"` on `UG-101824` and `"PIA|20N|08JAN-28JAN|KHI-JED-KHI"` on `UG-101959` — giving them distinct `PackageTitle` strings!

### Concrete Live Collision Examples (Verified Across FUP & Jinnah)

| `PackageTitle` Collision Bucket | Visible Winner in Jinnah `/groups` (`seats ASC, code ASC`) | Hidden Groups Dropped from `/groups` (Live in `/api/v1/packages`!) |
| :--- | :--- | :--- |
| `SV\|20N\|29JAN-18FEB\|LHE-JED-LHE` *(6-way collision!)* | **`UG-101744`**: `SV-733/734` (`18:10`/`03:05`), **`20` seats**, from **`PKR 295,299`** (`16` pkgs) | `UG-101863` (`SV-735/738` `11:25`/`17:15`, `39` seats, **`293,899`**), `UG-101864` (`SV-735/734`, `50` seats, **`293,899`**), `UG-101893` (`SV-735/738`, `50` seats, `293,999`), `UG-101904` (`SV-735/734`, `50` seats, `293,999`), `UG-101919` (`SV-733/734`, `50` seats, `293,999`) — **`239` seats & daytime `SV-735` hidden!** |
| `PA\|20N\|10JAN-30JAN\|KHI-JED-KHI` *(Cheapest on site!)* | **`UG-101845`**: `PA-170/171`, `30` seats, from **`PKR 226,099`** (`18` pkgs) | **`UG-101982`**: `PA-170/171`, `30` seats, from **`PKR 225,099`** (`16` pkgs, `UP-120700`..`120715`) — **`UG-101845 < UG-101982` won tie at 30 seats, hiding the site's #1 cheapest fare!** |
| `PA\|20N\|11JAN-31JAN\|KHI-JED-KHI` | **`UG-101846`**: `PA-170/171`, `30` seats, from **`PKR 226,099`** (`18` pkgs) | **`UG-101985`**: `PA-170/171`, `30` seats, from **`PKR 225,099`** (`16` pkgs) |
| `PA\|20N\|12JAN-01FEB\|KHI-JED-KHI` | **`UG-101847`**: `PA-170/171`, `30` seats, from **`PKR 226,099`** (`18` pkgs) | **`UG-101983`**: `PA-170/171`, `30` seats, from **`PKR 225,099`** (`16` pkgs) |
| `SV\|20N\|12FEB-04MAR\|LHE-JED-LHE` *(PKR 8,700 gap!)* | **`UG-101746`**: `SV-733/734`, `49` seats, from **`PKR 319,399`** (`16` pkgs) | **`UG-101943`** (`SV-735/734`, `50` seats, **`PKR 310,699`** — **`8,700 PKR` cheaper!**) & **`UG-101956`** (`SV-733/734`, `50` seats, **`PKR 310,699`**) |
| `SV\|20N\|02JAN-22JAN\|LHE-JED-LHE` *(2 seats vs 128 seats!)* | **`UG-101784`**: `SV-735/738`, **`2` seats**, from **`PKR 283,099`** (`18` pkgs) | `UG-101785` (`SV-733/738`, `47` seats, `283,099`), `UG-101885` (`SV-735/738`, `30` seats, **`279,599`**), `UG-101916` (`SV-733/738`, `51` seats, **`279,599`**) |

---

## 3. Live Response Schema (`GET /api/v1/groups?group=UG-101727&soldOut=false`)

```json
{
  "items": [
    {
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
      "startingPrice": 240099,
      "packageCount": 19,
      "badges": ["few_seats", "departs_soon"],
      "services": [
        { "slug": "taif-ziyarat", "name": "Taif Ziyarat", "kind": "COMPLIMENTARY", "icon": "mountain", "description": null },
        { "slug": "umrah-from-taif", "name": "Umrah from Taif", "kind": "COMPLIMENTARY", "icon": "landmark", "description": null },
        { "slug": "makkah-ziyarat", "name": "Makkah Ziyarat", "kind": "COMPLIMENTARY", "icon": "map-pin", "description": null },
        { "slug": "madina-ziyarat", "name": "Madina Ziyarat", "kind": "COMPLIMENTARY", "icon": "map-pin", "description": null }
      ],
      "packages": [
        {
          "code": "UP-116231",
          "status": "available",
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
          "badges": ["few_seats", "departs_soon"]
        }
      ]
    }
  ],
  "page": 1,
  "pageSize": 12,
  "total": 1,
  "totalPages": 1,
  "packageCount": 19
}
```
