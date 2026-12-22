# 04D — Leads, Price Alerts, Poster Studio & Telemetry APIs

> **Safety Notice**: Every mutation endpoint below was extracted strictly via **static dissection of captured Next.js client bundles** (`chunks_5186`, `chunks_8177`, `chunks/202-8701e56bc05782d9.js`, `chunks_459`, `posters_page`, `layout`, `group-packages_page`). Zero `POST` requests were permitted to reach `api.jinnahtravel.com` during inspection (all 12 automatic `POST /api/v1/page-views` beacons were aborted by our Playwright route guard).

---

## 1. Lead / Inquiry Submission (`POST /api/v1/leads`)

Extracted from `chunks_5186-39ae835b96a41e6f.js`. Used on `/umrah-packages/UP-*` (`source: "calculator"`) and `/contact` (`source: "inquiry_form"`).

### Request JSON Schema
```json
{
  "name": "string (required)",
  "phone": "string (required, Pakistani mobile/WhatsApp e.g. 0300...)",
  "email": "string | undefined",
  "city": "string | undefined",
  "message": "string | undefined",
  "adults": 1,
  "children": 0,
  "infants": 0,
  "packageCode": "UP-118398 (present when source === 'calculator')",
  "room": "sharing | quad | triple | double",
  "expectedUnitPrice": 226099,
  "acceptLowSeats": false,
  "source": "calculator | inquiry_form",
  "posterCode": "string | undefined (from localStorage jt_ref)",
  "utm": { "source": "string", "medium": "string", "campaign": "string" },
  "pagePath": "/umrah-packages/UP-118398",
  "turnstileToken": "string (Cloudflare Turnstile response token)"
}
```

### Status & Error Handling Contract
| HTTP Status | Body Shape / `code` | Client Behavior |
| :---: | :--- | :--- |
| **`201 Created`** | `{ "reference": "string", "quote": { "unitPrice": number, "total": number } }` | Shows confirmation screen with booking inquiry reference + "Continue on WhatsApp" CTA |
| **`409 Conflict`** | `{ "code": "PRICE_CHANGED" \| "SEATS_LOW" \| "SOLD_OUT" \| "ROOM_UNAVAILABLE", "error": "string", "quote": { "unitPrice": number, "total": number } \| null }` | `PRICE_CHANGED` updates unit price & prompts re-confirm; `SEATS_LOW` reveals `acceptLowSeats` checkbox; `SOLD_OUT` / `ROOM_UNAVAILABLE` blocks until changed |
| **`400 Bad Request`** | `{ "issues": [{ "path": "field", "message": "..." }] }` | Zod-style validation error; highlights `issues[0].path` |
| **`403 Forbidden`** | Turnstile verification failed | Displays *"Please complete the security check"* |
| **`429 Too Many Requests`** | IP rate limit exceeded | Displays *"Too many inquiries from this connection"* |

---

## 2. Price & Seat Drop Alerts (`POST /api/v1/alerts`)

Extracted from `chunks_8177-5a4cb0bf445ebbf6.js`. Triggered from package detail pages, group cards, and city/month hubs (`AlertButton`).

### Request JSON Schema
```json
{
  "...target": "package / group / route / month target fields passed by AlertButton",
  "channel": "WHATSAPP | EMAIL",
  "phone": "string (when channel === 'WHATSAPP')",
  "email": "string (when channel === 'EMAIL')",
  "name": "string | undefined",
  "targetPrice": 220000,
  "consent": true,
  "turnstileToken": "string"
}
```

### Response & Error Handling
- **`200` / `201`**: Returns alert state (`active` / `pending` / `requested`); double-opt-in confirmation and 1-click stop links (`/alerts/confirm?token=...` and `/alerts/unsubscribe?token=...`) are sent to the chosen channel (max 1 alert/day).
- **`429` with `code: "TOO_MANY_ALERTS"`**: Per-contact alert quota hit (*"You already have the most alerts allowed. Stop one first."*).
- **`429` (other)**: IP rate limit exceeded.

### Tokenized Double-Opt-In Confirmation & Unsubscribe Endpoints (Discovered in Pass-2 `chunks/202-8701e56bc05782d9.js`)
Decompiled directly from module `46170` (`AlertTokenAction({ action })`), shared by `/alerts/confirm` (`action: "confirm"`) and `/alerts/unsubscribe` (`action: "unsubscribe"`):

- **Endpoints**:
  1. `POST https://api.jinnahtravel.com/api/v1/alerts/confirm`
  2. `POST https://api.jinnahtravel.com/api/v1/alerts/unsubscribe`
- **Auth**: Public capability token (no Turnstile, `credentials` default). Two-step button click prevents email/WhatsApp link pre-fetch scanners from inadvertently confirming or unsubscribing alerts on `GET`!
- **Request JSON**:
  ```json
  { "token": "<opaque-token-from-query-string>" }
  ```
- **Response Contract**:
  - **`200 OK`**: `{ "label": "Karachi · January 2027" }` (falls back to `r.alerts.yourAlert` if `label` is omitted) -> transitions UI to `CircleCheck` confirmation state (`onTitle` / `offTitle`) with link to `/umrah-packages`.
  - **`4xx` (`400` / `404` / `410`)**: `{ "error": "Invalid or expired link" }` -> displayed directly in English (`locale === "en" && s.error`) or mapped to `r.alerts.linkFailed` in Urdu.
  - **Network error**: Displays `r.alerts.offlineRetry`.

---

## 3. Umrah Poster Studio APIs (Public White-Label + Admin Branded)

Extracted from `chunks_459-1f0602ef57d74f4c.js` and `posters_page-0f31b3ba9b15834f.js`.

### Shared Poster Spec Request Body
```json
{
  "items": [
    { "groupCode": "UG-101727", "packageCodes": ["UP-116231", "UP-116230"] }
  ],
  "format": "A4 | SQUARE | STORY | LANDSCAPE",
  "theme": "classic | premium | ramadan | economy | family",
  "language": "EN | UR | BILINGUAL",
  "rooms": ["sharing", "quad", "triple", "double"],
  "priceDisplay": "table | from",
  "headline": "string | null",
  "ribbon": "string | null",
  "notes": "string | null",
  "validTill": "YYYY-MM-DD | null",
  "hideCodes": false,
  "agency": {
    "name": "string | null (max 80 chars — public mode only)",
    "phone": "string | null (max 40 chars — public mode only)",
    "note": "string | null (max 120 chars — public mode only)"
  }
}
```
- **Format dimensions**: `A4` (`794×1123`), `SQUARE` (`1080×1080`), `STORY` (`1080×1920`), `LANDSCAPE` (`1200×628`).
- **Themes**: `classic` (`#053651`/`#ff9502`), `premium` (`#0a0a0a`/`#c9a227`), `ramadan` (`#1e0b4b`/`#f4b942`), `economy` (`#c1121f`/`#ffd60a`), `family` (`#0f766e`/`#fb923c`).

### Endpoints

| Method | Path | Mode / Credentials | Request / Response Behavior |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/posters/preview` | Public (`omit`) | Debounced live HTML preview; returns raw `text/html` rendered into preview frame (`429`: per-minute limit) |
| `POST` | `/api/v1/posters/render` | Public | Synchronous single/combined PNG render (1–12 departures); returns `image/png` with `Content-Disposition: filename="..."` exposed via CORS (`429`: multi-minute limit) |
| `POST` | `/api/v1/posters/books` | Public (`omit`) | Async bulk job (up to 40 departures); appends `"output": "zip" \| "pdf"`; returns `{ id, state, done, total, fileName, ... }` (`429`: per-hour limit) |
| `GET` | `/api/v1/posters/books/:id` | Public (`omit`, `cache: "no-store"`) | Polled every `1500ms` until `state === "ready"` or `"failed"` (~3s per poster; file retained 6 hours) |
| `GET` | `/api/v1/posters/books/:id/file` | Public (`omit`) | Binary blob download (`.zip` of PNGs or `.pdf` booklet) |
| `POST` | `/api/v1/admin/posters/preview` | Admin (`include` cookie) | Same as public preview but omits `agency` override (renders official Jinnah branding) |
| `POST` | `/api/v1/admin/posters/books` | Admin (`include` cookie) | Same as public books + optional `"name"` field for saved campaign books |
| `GET` | `/api/v1/admin/posters/books/:id` | Admin (`include` cookie, `cache: "no-store"`) | Admin async poster-book job status polling (`queued` / `running` / `ready` / `failed`) |
| `GET` | `/api/v1/admin/posters/books/:id/file` | Admin (`include` cookie) | Admin binary blob download (`.zip` or `.pdf`) |

---

## 4. Telemetry & Funnel Attribution Beacons

Both use `fetch(..., { method: "POST", keepalive: true, headers: { "content-type": "application/json" } })` with silent `.catch(() => undefined)`.

### `POST /api/v1/page-views`
Fired on every route transition via `app/(public)/layout` (`PageViewTracker`).
```json
{ "path": "/umrah-packages/UP-118398" }
```
*(Special case: on `/group-packages?group=UG-*`, preserves the `?group=` query string in `path`.)*

### `POST /api/v1/events`
Fired on key funnel interactions (`RefTracker`, `SiteHeader`, `WhatsAppButton`, `FamilyCalculator`, `GroupCard`).
```json
{
  "kind": "poster_scan | whatsapp_click | calculator_quote",
  "posterCode": "string (optional, for poster_scan)",
  "packageCode": "UP-118398 (optional)",
  "groupCode": "UG-101845 (optional)",
  "pagePath": "/umrah-packages/UP-118398",
  "sessionId": "<REDACTED_UUID_FROM_jt_sid>"
}
```
