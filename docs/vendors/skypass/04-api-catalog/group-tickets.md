# 04.2 — Group Tickets Engine & Seat Hold API (`skypass.pk`)

> **Domain Scope**: **7 unique contracts** (**3 live-verified** across **`13` live HTTP requests** + **4 statically extracted**, zero seat holds or bookings triggered).
> **Reconciliation**: Matches [INDEX.md](./INDEX.md) rows `#13`–`#19` 1:1.
> **Proven SAER Origin**: This exact module is the **100% confirmed upstream source** of SAER's `portal_6a47f3cfcb7e30814815e0c8` (`5/5` exact `ticket_id === group_id`, `84/84` Umrah flights, `198/210` total flights, `0 PKR` median pass-through; full proof in [10-exhaustive-catalog-census-and-edge-cases.md](../10-exhaustive-catalog-census-and-edge-cases.md)).

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 13 | `GET` | `/agents/book-group-tickets` | Session | **200 Live (900,738 B, 2,494 ms)** | Default `All` category SSR board (`237` rows on initial load) |
| 14 | `POST` | `/agents/filter-groups` | Session | **200 Live 7× (1,106–383,899 B)** | Read-only category filter AJAX across all `7` top-filter categories (`238` raw / `236` unique) |
| 15 | `GET` | `/agents/book-tickets/booking-details/<encryptedId>` | Session | **200 Live 5× (84,679–85,699 B)** | Single-flight detail page exposing plaintext `ticket_id`, `var av`, `open_seats_slot`, commented child/infant prices |
| 16 | `GET` | `/agents/search-tickets` | Session | Static (Public `/` form target) | Public hero search form (`departure`, `destination`, `journey_date`, optional `return_date`) |
| 17 | `POST` | `/agents/check-seats-available` | Session | Static (**WRITE — NEVER CALLED**) | Soft-holds `quantity` seats for `2 * qty` min (`default 10m`) on `#adults` blur |
| 18 | `POST` | `/agents/release-seats` | Session | Static (**WRITE — NEVER CALLED**) | Releases `open_seats_slot` on countdown timeout or `window.onbeforeunload` |
| 19 | `POST` | `/agents/submit-ticket-booking` | Session | Static (**WRITE — NEVER CALLED**) | Commits booking (`id="myForm"`) with `ticket_id` and `adult[*][]` passenger arrays |

---

## 2. Live-Verified Endpoints (`3` Contracts / `13` Requests)

### 2.1 `GET /agents/book-group-tickets`
- **Live Capture**: `captures/auth/book-group-tickets.html` (`900,738 B`, `200 OK`, `2,494 ms`).
- **Rendered Board Structure**:
  - **Top Category Radio Bar (`.top-filter-btn`)**: `All` (default), `UAE-One-Way`, `KSA-One-Way`, `OM-One-Way`, `BAH-One-Way`, `Umrah`, `QATAR-One-Way`, `UK-One-Way`.
  - **Client-Side Left Filter Rail**: Flatpickr departure date (`#searchDatePicker`, format `d M Y`), free-text search (`#search`), airline checkboxes (`.airline-checkbox`), and sector checkboxes (`.sector-checkbox`).
  - **Table Columns (`8`)**: `Date`, `Flight#`, `Origin-Destination`, `Time`, `Baggage`, `Meal`, `Price`, `Action` (`Book Now` link to `/agents/book-tickets/booking-details/<laravelEncryptedId>`).
  - **Critical Omission**: **Seat counts are completely omitted from the list table.** An automated scraper (including SAER) MUST request `booking-details/<encryptedId>` per flight to discover live seat availability (`var av`).

### 2.2 `POST /agents/filter-groups` (All 7 Categories Live-Verified)
- **Trigger**: `$('.top-filter-btn').on('change')` sends `application/x-www-form-urlencoded` body `top_filters=<category>` with `X-CSRF-TOKEN: <REDACTED_CSRF>` and `dataType: 'json'`.
- **Response JSON Envelope**:
```json
{
  "view": "<div class=\"table-responsive settable-view\">...</table></div>",
  "top_filters": ["BAH", "One", "Way"],
  "airlines_list": [
    {
      "id": 10,
      "name": "Fly Jinnah",
      "image": "1702383592.png",
      "order": "9P",
      "route": "ISB-BAH"
    }
  ]
}
```
- **Notable Quirks**:
  1. `top_filters` in the JSON response is split on hyphens into an array of tokens (e.g. `["QATAR", "One", "Way"]`, `["Umrah"]`).
  2. `airlines_list` is **not deduplicated** — it returns one `{ id, name, image, order, route }` object per rendered flight row (`238` total objects across the 7 calls), exposing the MySQL `airlines.id` primary keys (`1, 7, 8, 10, 12, 22, 24, 26, 27, 28`) and IATA codes (`order`)!
  3. **7-Category Live Telemetry**:

| Category (`top_filters`) | Status | Response Bytes | Latency (ms) | `airlines_list` Rows | Unique Flights | Notes |
| :--- | :---: | ---: | ---: | ---: | ---: | :--- |
| `Umrah` | `200` | 383,899 | 1,797 | 96 | 95 | 1 duplicate block (`11 Jan 2027` `PK 859/860` `LHE-JED-LHE`); +1 new `PF 718/719` vs initial `All` load |
| `KSA-One-Way` | `200` | 319,294 | 1,889 | 83 | 82 | 1 duplicate (`30 Dec 2026` `9P 710` `ISB-DMM`: `"20+10 kg KG"` vs `"20+10 KG"`); includes `14` 1-stop 2-leg flights |
| `UAE-One-Way` | `200` | 135,181 | 1,584 | 36 | 36 | Direct Pakistan -> `DXB`/`SHJ`/`RKT` |
| `OM-One-Way` | `200` | 68,627 | 1,417 | 18 | 18 | Direct Pakistan -> `MCT` |
| `BAH-One-Way` | `200` | 19,755 | 1,667 | 5 | 5 | `Fly Jinnah` `ISB-BAH` only |
| `QATAR-One-Way` | `200` | 1,109 | 1,405 | 0 | 0 | Empty table header HTML + `airlines_list: []` |
| `UK-One-Way` | `200` | 1,106 | 1,332 | 0 | 0 | Empty table header HTML + `airlines_list: []` |
| **Total (7 Calls)** | **7× 200** | **928,971** | **1,584 avg** | **238** | **236** | Reconciled 1:1 with `skypass-inventory-parsed.json` |

### 2.3 `GET /agents/book-tickets/booking-details/<encryptedId>` (`5` Live Samples)
- **URL Token Format**: Base64-encoded Laravel `Crypt::encrypt()` JSON envelope `{ "iv": "...", "value": "...", "mac": "...", "tag": "" }` encrypting the integer `group_tickets.id`.
- **Plaintext Leaks Inside Rendered HTML/JS**: Despite encrypting the URL parameter, the returned page renders the raw integer primary key in THREE places (`<input type="hidden" name="ticket_id" value="12982">`, `group_id: '12982'` inside `check-seats-available` & `release-seats` JS) PLUS the exact live remaining seat count in inline JS (`var av = Number(5);`) PLUS the newly pre-allocated seat-hold slot ID (`open_seats_slot: '30985'`) PLUS commented-out database child and infant prices!

| Sample File | `ticket_id` (= SAER `group_id`) | `open_seats_slot` | `var av` (Live Seats) | `adultPriceInput` | Commented `childPriceInput` | Commented `infantsPriceInput` | Sector & Flight |
| :--- | :---: | :---: | :---: | ---: | ---: | ---: | :--- |
| `gt-bah-flyjinnah.html` | `12982` | `30985` | `5` | `78,000` | `78,000` | `34,000` | `ISB-BAH` (`9P 764`) |
| `gt-ksa-1stop-salamair.html` | `13496` | `31240` | `1` | `86,000` | `84,000` | `34,000` | `ISB-MCT-RUH` (`OV 564`) |
| `gt-uae-airarabia.html` | `14293` | `31762` | `1` | `44,000` | `44,000` | `34,000` | `PEW-SHJ` (`G9 557`) |
| `gt-umrah-pia-or-flynas.html` | `14398` | `31739` | `12` | `180,000` | `180,000` | `35,000` | `LYP-JED-LYP` (`PK 763`) |
| `gt-umrah-saudia-rt.html` | `14362` | `31638` | `35` | `182,000` | `184,000` | `35,000` | `MUX-JED-MUX` (`SV 801`) |

- **Inline Policy Variables Observed on All 5 Samples**: `seats_policy = Number(0)`, `agent_overbooking = Number(0)` (falls back to `av`), `max_child = Number(0)`, `timeToRefresh = 10` (default minutes before `#adults` blur).

---

## 3. Static-Only Contracts (`4` Contracts — Never Invoked)

### 3.1 `POST /agents/check-seats-available` (**WRITE — NEVER CALLED**)
- **Trigger**: `$('#adults').on('blur')` on `booking-details/<encryptedId>`.
- **Request**: `POST https://skypass.pk/agents/check-seats-available`, header `X-CSRF-TOKEN: <REDACTED_CSRF>`, body:
  - `group_id`: integer string (e.g. `'12982'`)
  - `open_seats_slot`: integer string pre-assigned on page render (e.g. `'30985'`)
  - `quantity`: integer adult seat count entered in `#adults`
- **Client Hold Timer Math**: Computes `timeToRefresh = 2 * Number(quantity)` minutes (default `10` min prior to blur). On `{ error: false }`, invokes `setRefreshTimeout()` scheduling `POST /agents/release-seats` after `timeToRefresh * 60 * 1000` ms followed by `location.reload()`. On `{ error: true, message }`, resets `#adults` to `0` and displays `#top-alert-message`. HTTP `400` reads `xhr.responseJSON.error`.

### 3.2 `POST /agents/release-seats` (**WRITE — NEVER CALLED**)
- **Triggers**: (1) Expiry of `setRefreshTimeout()` (`2 * qty` min), AND (2) `window.onbeforeunload` when navigating away or closing the tab.
- **Request**: `POST https://skypass.pk/agents/release-seats`, header `X-CSRF-TOKEN`, body `{ group_id, open_seats_slot }`.
- **Reliability Risk**: `async: false` is commented out inside `window.onbeforeunload` (`// async: false`), meaning modern browsers frequently abort the XHR on tab close, leaving seats soft-held until server-side expiry!

### 3.3 `POST /agents/submit-ticket-booking` (**WRITE — NEVER CALLED**)
- **Form**: `<form id="myForm" method="POST" action="https://skypass.pk/agents/submit-ticket-booking">`.
- **Static Fields**: `_token`, `ticket_id` (hidden int), `adult` (qty), `child` (hidden/readonly), `infants` (qty), `correct_data_confirmation` (checkbox inside confirmation modal).
- **Dynamic Passenger Arrays (generated by `createAdultFields()` for `i = 1..numAdults`)**:
  - `adult[title][]` (`Mr`, `Mrs`, `Ms`)
  - `adult[sur_name][]`, `adult[given_name][]`, `adult[passport_number][]`
  - `adult[dob][]` (Flatpickr `d M Y`, `maxDate: today`)
  - `adult[passport_expiry][]` (Flatpickr `d M Y`)
  - `adult[nationality][]` (autocomplete text input)

### 3.4 `GET /agents/search-tickets` (Static)
- **Origin**: Referenced as the `action` of both One-Way (`departure`, `destination`, `journey_date`) and Round-Trip (`+ return_date`) search forms on unauthenticated `https://skypass.pk/`. Placed under `/agents/*` middleware, so unauthenticated submissions redirect to `/login`.
