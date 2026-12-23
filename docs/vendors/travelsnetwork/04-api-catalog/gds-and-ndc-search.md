# 04B — Live Multi-Provider GDS & NDC Flight Search API Catalog

> **Domain Scope**: **13** unique `METHOD + path` contracts (**11** live-verified across **19** read-only HTTP calls covering two routes: `LHE -> JED 2026-12-25` and `ISB -> DXB 2026-12-27` + **2** statically extracted from `/Agent` and `/flight_listing` inline JS).
> **Architecture**: Stateful 2-step Laravel search-token orchestration (`POST /loading` -> `GET /flight_listing?token=<32hex>` -> 6 concurrent browser `GET` provider endpoints sharing the same `?token=`, each carrying a `120,000 ms` AJAX timeout). Every search mints a server-cached token with a **600-second (10-minute) TTL** (`window.TOKEN_TTL_SECONDS = 600`) and monotonically incrementing integer `itr` (`1`, `2`, ...).
> **Total Live Inventory Captured**: **74 itineraries** and **157 fare options** across **4 active returning providers** (`travelport` GDS + NDC, `airsial`, `airblue`, `pia`) and **2 empty-returning providers** (`oneapi`, `flydubai`).

---

## 1. Reference Lookups & Search Session Orchestration (6 Contracts)

### 1.1 `GET /ajax/airports` *(Live Verified — `200 OK`, `959 B`, `581 ms`)*
- **Auth**: Authenticated `b2_session` (`X-Requested-With: XMLHttpRequest`).
- **Query Params**: `?q=<search_string>` (empty `q=` returns first 10 rows sorted alphabetically by `code`).
- **Observed Live Response (`q=`, `10` rows)**:
  ```json
  [
    { "code": "BBAA", "city_name": "Balmaceda", "country_name": "CHILE", "name": "Teniente Vidal Airport" },
    { "code": "BWN",  "city_name": "Bandar Seri Begawan", "country_name": "BRUNEI DARUSSALAM", "name": "Brunei International Airport" }
  ]
  ```
- **Forensic Quirk**: Hard-capped at `10` rows per query; contains corrupted 4-character non-IATA code **`BBAA`** (Balmaceda's IATA is `BBA`). Full 10-row verbatim extract in [../09-master-reference-catalogs.md](../09-master-reference-catalogs.md).

### 1.2 `GET /calendarFares` *(Live Verified — `200 OK`, `2×`: `2,101 B` / `1,299 ms` & `1,723 B` / `730 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Query Params**: `?from={IATA}&to={IATA}&start_date={YYYY-MM-DD}&end_date={YYYY-MM-DD}`.
- **Live Captures**:
  - `LHE -> JED` (`2026-12-22`..`2027-01-31`): **`41 / 41`** dates populated (`min_fare`: `101,359.6` – `591,740` PKR; `15` fractional PKR dates).
  - `ISB -> DXB` (`2026-12-22`..`2027-01-31`): **`34 / 41`** dates populated (**`7` dates omitted**: `2027-01-12, 18, 19, 24, 25, 28, 29`; `min_fare`: `71,967` – `398,452` PKR; `0` fractional dates).
- **Schema**:
  ```json
  {
    "success": true,
    "data": {
      "2026-12-25": { "min_fare": 125960, "currency": "PKR" },
      "2026-12-26": { "min_fare": 169107.2, "currency": "PKR" }
    }
  }
  ```
- **Stale/Cache Drift Proof**: On `2026-12-25` (`LHE->JED`), `/calendarFares` quotes `min_fare: 125,960 PKR`, while live `/travelPortSearch` returned `98,414.9 PKR` (Saudia NDC) and `108,927.4 PKR` (Saudia GDS) — proving `/calendarFares` serves cached/historical GDS minimums, **not** live NDC/LCC quotes.

### 1.3 `POST /loading` *(Live Verified — `200 OK`, `2×`: `322 B` each, `723 ms` & `769 ms`)*
- **Auth**: Authenticated `b2_session` + `X-CSRF-TOKEN` + `X-Requested-With: XMLHttpRequest`.
- **Purpose**: Read-only search-session initializer (zero bookings/mutations). Persists search parameters in Laravel session/cache keyed by a newly minted 32-hex `token` and increments per-session search counter `itr`.
- **Request Form Params** (`#flightForm`): `_token`, `trip` (`oneway` \| `return` \| `multicity`), `from`, `from_code`, `to`, `to_code`, `depart` (`YYYY-MM-DD`), `return` (optional), `adults`, `children`, `infants`, `cabin` (`Economy`, etc.), `flight_type`.
- **Observed Live Response (`322 B`)**:
  ```json
  {
    "success": true,
    "token": "<REDACTED_32HEX_TOKEN>",
    "itr": 1,
    "redirect": "https://travelsnetwork.pk/flight_listing?token=<REDACTED_32HEX_TOKEN>",
    "search": {
      "tripType": "oneway", "totalLegs": 1, "from": "LHE", "to": "JED",
      "depDate": "2026-12-25", "retDate": "", "adults": 1, "children": 0, "infants": 0, "cabin": "Economy"
    }
  }
  ```

### 1.4 `GET /flight_listing` *(Live Verified — `200 OK`, `140,670 B`, `914 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Query Params**: `?token=<32hex>`.
- **Architecture**: Server-rendered HTML shell containing a `105.5 KB` inline Blade `<script>` orchestrator that defines `window.ITR`, `window.SEARCH_TOKEN`, `window.TOKEN_VALID`, `window.REVIEW_URL_TPL`, `window.ONEAPI_EXPAND_TPL`, `window.STATUS_URL`, a hardcoded `27`-carrier `AIRLINES` dictionary, `PAGE_SIZE = 30`, client-side fare normalizers for all 6 heterogeneous provider JSON schemas, and fires all 6 provider `GET` endpoints concurrently with `timeout: 120000`.

### 1.5 `GET /search/status` *(Live Verified — `200 OK`, `40 B`, `1,160 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Query Params**: `?token=<32hex>`.
- **Observed Live Response (`40 B`)**:
  ```json
  { "success": true, "expired": false, "itr": 1 }
  ```
- **Purpose**: Lightweight heartbeat verifying whether the 600-second search token is still valid in Laravel cache/session before navigating to `/traveller-details`.

### 1.6 `GET https://api.bigdatacloud.net/data/reverse-geocode-client` *(Static — External Geolocation)*
- **Auth**: Public (third-party browser AJAX in `/Agent` `dashboard.html`).
- **Purpose**: Resolves browser GPS coordinates to a city name, then queries `/ajax/airports?q={city}` to pre-fill the departure airport input.

---

## 2. Live 6-Provider GDS / NDC / Direct-Carrier Endpoints (7 Contracts)

### 2.1 Comparative Performance, Volume & Schema Matrix

| # | Endpoint (`?token=<32hex>`) | `source` | `LHE->JED` (`2026-12-25`) | `ISB->DXB` (`2026-12-27`) | Fare Array Key | Segment Array Key | Top-Level Price Key | `ContentSource` Value |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `GET /travelPortSearch` | `travelport` | **36 itins** (`66` fares), `257.9 KB`, `5,380 ms` | **33 itins** (`74` fares; **7 `XNB` bus!**), `292.1 KB`, `4,409 ms` | `fares[]` | `legs[].segments[]` | `fare.total` + `legPrice.{base,taxes,fees,total}` | `"GDS"` (`36`) / `"NDC"` (`33`) |
| 2 | `GET /airBlueSearch` | `airblue` | `0` itins, `100 B`, `3,459 ms` | **2 itins** (`6` fares), `75.3 KB`, `2,845 ms` | `matchedFares[]` | `legs[].flights[]` | **`itineraryTotal`** (NO top-level `total`!) + `legFares[].fare.legPrice` | `"GDS"` *(misleading!)* |
| 3 | `GET /piaSearch` | `pia` | `0` itins, `92 B`, `1,386 ms` | **1 itin** (`3` fares), `16.9 KB`, `2,303 ms` | `fares[]` | `legs[].segments[]` | `fare.total` + `legPrice.{base,taxes,fees,total}` | *(omitted; `source:"pia"`)* |
| 4 | `GET /airSialSearch` | `airsial` | **1 itin** (`4` fares), `32.0 KB`, `1,901 ms` | **1 itin** (`4` fares), `31.9 KB`, `1,985 ms` | `matchedFares[]` | `legs[].segments[]` | `itineraryTotal` & `total` & `base/taxes/fees` | `"GDS"` *(misleading!)* |
| 5 | `GET /oneapiSearch` | `oneapi` | `0` itins, `86 B`, `706 ms` | `0` itins, `86 B`, `631 ms` | N/A (`[]`) | N/A | N/A (`Empty ONEAPI response`) | N/A |
| 6 | `GET /flyDubaiSearch` | `flydubai` | `0` itins, `102 B`, `1,281 ms` | `0` itins, `102 B`, `1,133 ms` | N/A (`[]`) | N/A | N/A (`No FlyDubai flights for these dates`) | N/A |
| 7 | `GET /oneapiExpandFares/{itineraryId}` | `oneapi` | *(Static)* | *(Static)* | Lazy brand expand | N/A | Invoked on click via `window.ONEAPI_EXPAND_TPL` | N/A |

### 2.2 `GET /travelPortSearch` *(Live Verified — `200 OK`, `69` Itineraries / `140` Fares)*
- **Top-Level Envelope**: `{ success: true, source: "travelport", token, tripType: "ONE_WAY", totalLegs: 1, totalResults, itineraries: [...], search: {...} }`.
- **Dual ContentSource Architecture**: Returns both **Travelport GDS** (`36` itins, `87` fares; `combinabilityCode` `"j1"`..`"jN"`, `brandCode` populated e.g. `"NBASICE"`, `"LT"`, raw baggage text `"UPTO50LB/23KG..."`) and **Travelport NDC** (`33` itins, `53` fares; `combinabilityCode` `"SV__CC01"`, empty `brandCode: ""`, `checkedText: null`) inside the same `itineraries[]` array.
- **Zero-Fee Convention**: `legPrice.fees === 0` across **140 / 140 (`100%`)** Travelport fares (all carrier surcharges folded into `taxes`).
- **Critical Airport & Pricing Quirks**:
  - **Etihad Coach (`XNB`) Leakage**: On `ISB -> DXB`, **`7 / 33`** Travelport GDS itineraries (`it_2`..`it_8`) terminate at **`XNB`** (Dubai Bus Station) via Abu Dhabi (`AUH`) with second-segment `equip: "BUS"` (`EY 5412–5422`).
  - **Extreme Uncapped NDC Outliers**: `LHE -> JED` NDC returns `it_36` (`EY 285/3200`) at **`1,704,372 PKR`** and `it_35` (`EY 285/641/GF 183`) at **`1,601,528 PKR`** in Economy!
  - **Integer Fare-Index Trap**: Passing `combinabilityCode` (`j1` / `SV__CC01`) to `/traveller-details` triggers HTTP 500 (`Undefined array key 2`); Travelport requires the zero-based integer fare index (`0`, `1`, ...).

### 2.3 `GET /airBlueSearch` *(Live Verified — `200 OK`, `2` Itineraries / `6` Fares)*
- **Empty Route Response (`LHE-JED`)**: `{"success":false,"source":"airblue","message":"No AirBlue flights for these dates","itineraries":[]}` (`100 B`).
- **Active Route Response (`ISB-DXB`, `75,251 B`)**: Returns `2` direct flights (`PA 210` & `PA 212`, `equip: "A320NX"`) × `3` branded fares (`Economy Value`, `Economy Flex`, `Economy Extra` = `6` fares; `74,550–98,110 PKR`).
- **Schema Divergences**:
  - Stores flight segments under `legs[].flights[]` (NOT `segments[]`) and bundles raw OTA XML-to-JSON blobs (`rawAirItinerary`, `rawAirItineraryPricingInfo` with itemized `TaxCode` `P2, RG, SF, SP, XZ, YD, ZR, N9` and `FeeCode` `Q1=29,260, Q2=0`) inside every fare object — inflating payload size to **37.6 KB per itinerary**!
  - Omits top-level `total` on `matchedFares[]`; uses `itineraryTotal` at top level and `legFares[0].fare.legPrice.{base,taxes,fees,total}`.
  - Hardcodes `ContentSource: "GDS"` despite being AirBlue's direct OTA XML API.

### 2.4 `GET /piaSearch` *(Live Verified — `200 OK`, `1` Itinerary / `3` Fares)*
- **Empty Route Response (`LHE-JED`)**: `{"success":false,"source":"pia","message":"No PIA flights for these dates","itineraries":[]}` (`92 B`).
- **Active Route Response (`ISB-DXB`, `16,877 B`)**: Returns `1` direct flight (`PK 233`, `equip: "32S"`) × `3` branded fares (`ECO LIGHT` `70,844.7`, `SMART` `72,755.6`, `FREEDOM` `74,656.8` PKR — all fractional PKR!).
- **Upstream Hitit Crane NDC Fingerprint**: Exposes `ShoppingResponseRefID`, `OwnerCode: "PK"`, `fareBasis` (`VOWNBAG`, etc.), and a base64-encoded `offerId` embedding the upstream Hitit Crane load-balancer persistence cookie (`ckPAXpersist=...; HttpOnly; Secure; SameSite=None`).
- **Critical Timezone Bug**: Stamps **`+05:00`** on **both** departure (`2026-12-27T03:25:00+05:00` ISB) and arrival (`2026-12-27T06:15:00+05:00` DXB — Dubai is UTC+4, not UTC+5!).
- **Fare Key Requirement**: Per `flight-listing` L2288–2289, `/traveller-details` expects PIA's zero-based **integer fare index (`0..N`)** like Travelport — sending `pia_62f5e47a` (`combinabilityCode`) silently returned `HTTP 200 OK` with empty legs and `Grand Total 0 RS`.

### 2.5 `GET /airSialSearch` *(Live Verified — `200 OK`, `2` Itineraries / `8` Fares)*
- **Active Responses**:
  - `LHE -> JED` (`31,983 B`, `1,901 ms`): `1` non-stop flight (`PF 716`, `equip: "Aircraft"`, `375 min`) × `4` brands (`NIL BAGGAGE` `198,990`, `STANDARD` `200,490`, `VALUE` `203,490`, `PLUS` `206,490` PKR).
  - `ISB -> DXB` (`31,942 B`, `1,985 ms`): `1` non-stop flight (`PF 784`, `equip: "Aircraft"`, `225 min`) × `4` brands (`NIL BAGGAGE` `70,885`, `STANDARD` `72,385`, `VALUE` `75,385`, `PLUS` `77,485` PKR).
- **Schema Quirks**:
  - Returns `equip: "Aircraft"` placeholder instead of IATA equipment code (`320`).
  - Uses `YYYY-MM-DDTHH:MM` timestamps without seconds (`2026-12-25T21:20`), embeds a 26-key `raw` object per fare plus `_flightMeta` and `_fares` on `legs[0]`, and labels `ContentSource: "GDS"`.
  - Sets `refundable: false` with `type: "Allowed with Applicable Fee"` (contradictory boolean vs text!) and `changeable: null`.
  - `/traveller-details` expects AirSial's top-level `combinabilityCode` (`as_combo_as_0`, per `flight-listing` L2288–2289); sending inner-leg `as_0` silently returns `HTTP 200 OK` with empty legs and `Grand Total 0 RS`.

### 2.6 `GET /oneapiSearch` & `GET /oneapiExpandFares/{itineraryId}` *(Live `2×` Empty + Static Expand)*
- **Observed Live Response (`2×`, `86 B`, `706 ms` & `631 ms`)**:
  ```json
  { "success": false, "source": "oneapi", "message": "Empty ONEAPI response", "itineraries": [] }
  ```
- **Static Lazy Expansion Contract**: `flight-listing` defines `window.ONEAPI_EXPAND_TPL = 'https://travelsnetwork.pk/oneapiExpandFares/__ITID__'` appended with `?token={SEARCH_TOKEN}` via `makeExpandUrl(itineraryId)` to fetch branded fare families lazily when a OneAPI itinerary card is expanded.

### 2.7 `GET /flyDubaiSearch` *(Live Verified — `2×` Empty)*
- **Observed Live Response (`2×`, `102 B`, `1,281 ms` & `1,133 ms`)**:
  ```json
  { "success": false, "source": "flydubai", "message": "No FlyDubai flights for these dates", "itineraries": [] }
  ```
- **Note**: Returned empty even on `ISB -> DXB` (`2026-12-27`), where FlyDubai operates scheduled service — suggesting either route/date unavailability or an inactive/misconfigured direct FlyDubai API credential on `travelsnetwork.pk`.
