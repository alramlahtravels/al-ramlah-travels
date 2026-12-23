# 04F — Master Reference Lookups, Public B2C (`saer.pk`) & Utility Endpoints

> **Domain Scope**: **12** unique `METHOD + path` contracts (**4** live-verified via strictly read-only captures + **8** statically decompiled from `agent.saer.pk` and `saer.pk` SvelteKit bundles).

---

## 1. Master Reference Lookups & Marketing Pixels on `api.saer.pk` (4 Contracts)

### 1.1 `GET /api/others/flight-iata` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Query**: `?is_active=true`
- **Source**: `index-1MepNEm2.js@883339` (fetched in parallel with `/api/flights/agency`).
- **Observed Live Response (`200 OK`, `370,891 B`, `2,475 ms`)**: Array of **`1,219` active airlines** from MongoDB:
  ```json
  [
    {
      "_id": "6a2525bf541777d9c53128b6",
      "organization_id": null,
      "created_by": null,
      "updated_by": null,
      "created_at": "2026-06-07T13:03:11.000000+05:00",
      "updated_at": "2026-06-07T14:05:56.000000+05:00",
      "airline_name": "Saudia",
      "iata_code": "SV",
      "logo_url": "/uploads/airlines/SV.png",
      "is_active": true
    }
  ]
  ```
- **Logo Split**: **`314`** carriers host local logos at `/uploads/airlines/{IATA}.png` (including all 17 major Pakistan/Gulf carriers); **`905`** carriers use external `https://pics.avs.io/200/200/{IATA}@2x.png`.

### 1.2 `GET /api/public/city-iata` *(Live Verified — `200 OK`)*
- **Auth**: **Public** (no Bearer header required).
- **Query**: `?search=<query>` (case-insensitive substring match across `iata_code`, `city_name`, `airport_name`, `country_name`).
- **Source**: `index-1MepNEm2.js@713313, 736444`, `BookingFlow-BL1plJjx.js@44006`.
- **Observed Live Probes**:
  - `?search=LHE`: `200 OK`, `1,800 B` (**15** matches — `LHE` Lahore + substring hits such as `Sylhet [ZYL]`, etc.).
  - `?search=JED`: `200 OK`, `368 B` (**3** matches — `JED` Jeddah King Abdulaziz Int'l + `Masjed Soleyman [QMJ]`, etc.).
  - `?search=a`: `200 OK`, `2,081 B` (**18** matches — server caps autocomplete result size).
- **Item Schema**: `{ "city_name": "Lahore", "iata_code": "LHE", "airport_name": "Allama Iqbal International Airport", "country_name": "Pakistan" }`.

### 1.3 `GET /api/marketing/pixels/public` *(Live Verified — `200 OK`)*
- **Auth**: Public (`credentials: "omit"`, `cache-control: public, max-age=300`).
- **Source**: `index-1MepNEm2.js@260149`.
- **Observed Live Response (`200 OK`, `587 B`)**: Returns active tracking configuration for **5** platforms: `meta` (`pixel_id: "2812666925768581"`), `tiktok` (`DBEL9MRC77UDVG5KNH00`), `google` (`ga4_measurement_id: "G-XPTLGBBYMF"`, Ads `AW-18404707265` with 4 conversion labels), `openai` (`7b31877VSipCmtgX5gunDE`), and `clarity` (`zpni3umlmx`).

### 1.4 `GET /api/agency-guides/media/:filename` *(Static Asset Stream)*
- **Auth**: Referenced by `GET /api/agency-guides/my` (`video_url` `.mp4` + `poster_url` `_poster.jpg`).
- **Inventory**: **7** MP4 training videos + **7** JPG posters (`14` static media objects).

---

## 2. Public B2C SvelteKit (`https://saer.pk`) Endpoints (7 Contracts — Static)

Served directly by `saer.pk`'s SvelteKit server routes using the `saer_s` (`HttpOnly; Secure; SameSite=Lax; Max-Age=43200`) session cookie:

| # | Method | Path | Source Chunk & Offset | Request Body / Behavior |
| :-: | :---: | :--- | :--- | :--- |
| 5 | `POST` | `/api/auth/whatsapp/start` | `public/nodes__0.BUP4vQDV.js@37383` | `{ phone, country }`. Initiates WhatsApp-based passwordless B2C verification. |
| 6 | `POST` | `/api/auth/whatsapp/check` | `public/nodes__0.BUP4vQDV.js@37865` | `{ phone }`. Polled periodically while modal is visible; returns `{ verified: boolean, message? }`. |
| 7 | `POST` | `/api/auth/email/start` | `public/nodes__0.BUP4vQDV.js@37614, 38913` | `{ email }`. Dispatches 6-digit login OTP email (`30s` resend cooldown). |
| 8 | `POST` | `/api/auth/email/verify` | `public/nodes__0.BUP4vQDV.js@38690` | `{ email, otp }`. Verifies 6-digit email OTP and elevates `saer_s` cookie session. |
| 9 | `POST` | `/api/auth/signout` | `public/nodes__0.BUP4vQDV.js@12744, 51146` | Terminates `saer_s` session and reloads `/`. |
| 10 | `POST` | `/api/manage-booking` | `public/nodes__0.BUP4vQDV.js@47823` | `{ ref, contact }`. Public B2C booking lookup by reference + email/phone; routes to `/manage-booking/:id` or returns Umrah booking link. |
| 11 | `POST` | `/api/client-error` | `public/entry__app.BwxDn8Me.js@5301` | `keepalive: true` error reporter (capped at `8` deduplicated JS errors / 5xx HTTP failures per session; captures stack trace + CloudFront `x-amz-cf-id` / `x-cache` headers if present). |

---

## 3. Infrastructure & Discovery Probes (1 Contract)

### 3.1 `GET /openapi.json` (`https://api.saer.pk/openapi.json`) *(Live Verified — `404 Not Found`)*
- **Observed Live Response**: `404 Not Found` (`{"detail":"Not Found"}`, `server: uvicorn`, `via: 1.1 Caddy`, `x-robots-tag: noindex, nofollow, noarchive`). Confirms FastAPI's auto-generated Swagger/OpenAPI schema is disabled in production (`openapi_url=None`).
- **Companion Static Discovery Captures**:
  - `https://saer.pk/robots.txt`: `200 OK` (`227 B`, `9` `Disallow` rules + `Sitemap: https://saer.pk/sitemap.xml`).
  - `https://saer.pk/sitemap.xml`: `200 OK` (`1,588 B`, `14` public SEO URLs).
  - `https://agent.saer.pk/robots.txt`: `200 OK` (`1,119 B` SPA `index.html` fallback — no real `robots.txt`).
