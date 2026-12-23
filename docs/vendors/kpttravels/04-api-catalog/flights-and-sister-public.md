# 04.5 — GDS Flights Module & Public / Sister-Domain API Catalog

> **Scope**: Authenticated Travelport GDS Flight Search & Request module (`/flights/*`), public marketing/SEO pages on `b2b-kpttravels.com` (`/`, `/about-us.php`, `/contact-us.php`, `/faqs.php`, `/robots.txt`), and the sister corporate SPA at `https://kpttravels.com` (`/`, `/robots.txt`, `/sitemap.xml`).
> **Reconciled Count**: **21 unique contracts** (**11 live-verified** across **`11`** live HTTP requests + **10 static-only**). Zero GDS search commits or contact form posts were executed.

---

## 1. Live-Verified Contracts (11 Contracts / 11 Live Requests)

### 1.1 `GET /flights/index.php` (#89)
- **Observed**: `HTTP 200`, **`537,133 B` (`537 KB`)**, `1,512 ms`.
- **Architecture**: Standalone Travelport GDS flight-booking UI (`flights/css/main.css` `225 KB`, `flights/js/main.js` `61 KB`, `flights/fare_calendar.js` `12.6 KB`) embedded inside the B2B portal. Supports One-Way, Round-Trip, and Multi-City searches with Economy/Premium/Business cabins and Adult/Child/Infant counts.
- **Hidden/Embedded Tabs**: Also contains hotel/destination autocomplete wiring (`new-destination.php`, `get-hotels.php`, commented `city_srch2.php`) and a `comingsoon.php` placeholder tab.

### 1.2 `GET /flights/flights_booking.php` (#90)
- **Observed**: `HTTP 200`, `138,540 B`, `1,024 ms`.
- **Role**: GDS flight booking requests dashboard (`SEARCH MY REQUESTS` `GET` filter form with `date_from`, etc.; `0` live rows). Exposes the 2nd hardcoded Google Maps API key (`<REDACTED_GMAPS_KEY>`, `SEC-03`).

### 1.3 `GET /flights/ajax_airlines.php` (#91)
- **Observed**: `HTTP 200`, `98 B`, `749 ms`, `Content-Type: application/json; charset=utf-8`, `x-processing-time: 0.016`.
- **Request**: `?term=JED` (triggered when input length `>= 2`).
- **Response (verbatim)**:
  ```json
  [{"code":"JED","name":"Jeddah International","city_name":"JEDDAH","country_name":"SAUDI ARABIA"}]
  ```

### 1.4 `GET /` on `b2b-kpttravels.com` (#92)
- **Observed**: `HTTP 500`, `14,859 B`, `957 ms` (public unauthenticated).
- **Failure**: Identical mid-render fatal PHP crash as authenticated `GET /index.php` (#3), terminating immediately after `<!-- Payment Alert Modal -->`.

### 1.5 `GET /about-us.php` (#93), `GET /contact-us.php` (#94), `GET /faqs.php` (#95)
- **`/about-us.php`**: `HTTP 200`, `14,961 B`, `718 ms` — public corporate profile (`About Us - KPT Travels`).
- **`/contact-us.php`**: `HTTP 200`, `18,961 B`, `727 ms` — displays KPT Islamabad details (`+92 304 111 1326`, `+92 300 4823242`, `info@b2b-kpttravels.com`, `Support@kpttravels.com`) alongside a commented/leftover `Agent1.pk` Faisalabad block (`res@Agent1.pk`, `Majeed Plaza, Faisalabad`) and footer credit `Designed and Developed by Journey Online | +92 310 0007901`.
- **`/faqs.php`**: `HTTP 200`, `15,149 B`, `751 ms` — `<title>` reads **`Fly-Etimad | Travel & Tours Pakistan`** (`KPT-BUG-06`).

### 1.6 `GET /robots.txt` on `b2b-kpttravels.com` (#96)
- **Observed**: `HTTP 404`, `546 B`, `943 ms` — no crawler directive file.

### 1.7 `GET https://kpttravels.com/` (#97), `/robots.txt` (#98), `/sitemap.xml` (#99)
- **`https://kpttravels.com/`**: `HTTP 200`, `136,173 B`, `1,120 ms`, `0/6` HTTP security headers. Single-file client-side HTML SPA (`Powered by Relyma Solutions`, `https://relymasolutions.com/`) bundling Home, Services, About, Blog, FAQ, Contact, and a client-side AI chat widget (`Ask KPT AI Assistant` — no backend API calls observed in static shell). Links directly to `https://b2b-kpttravels.com/package2/index.php` and `https://b2b-kpttravels.com/agent-registration-new.php`.
- **`https://kpttravels.com/robots.txt`**: `HTTP 404`, `796 B`, `472 ms`.
- **`https://kpttravels.com/sitemap.xml`**: `HTTP 404`, `796 B`, `493 ms`.

---

## 2. Static-Only Contracts (10 Contracts — NEVER CALLED)

| # | Method | Path | Source Files | Parameters / Purpose |
| :-: | :---: | :--- | :--- | :--- |
| 100 | `POST` | `/flights/loading.php` | `auth/flights-index.html` | **Travelport GDS Search Submit** (`#form1`): `type`, `cabin`, `adult`, `child`, `infant`, `stop`, `write_dep[]`, `origin[]`, `write_arr[]`, `destination[]`, `depDate[]`. |
| 101 | `GET` | `/flights/ajax_fare_calendar.php` | `bundles/flights_fare_calendar.js` | **Travelport Monthly Lowest-Fare Calendar** (commented in Roman Urdu: `"Fare Calendar (Kahror Pacca Travels, Travelport)"`). Query: `from`, `to`, `cabin`, `start` (`YYYY-MM-01`), `end` (`YYYY-MM-DD`), optional `dep` (for round-trip return fares). Expects JSON `{ok, fares: {[date]: number}, airlines: {[date]: code}, currency}`. 30m client cache (`120s` timeout). |
| 102 | `GET` | `/flights/new-destination.php` | `auth/flights-index.html` | Hotel/region autocomplete (`?keyword=` / `?term=`, min 3 chars) for `#region-title`. |
| 103 | `GET` | `/flights/city_srch2.php` | `auth/flights-index.html` | Commented-out predecessor city autocomplete for `#region-title`. |
| 104 | `GET` | `/flights/get-hotels.php` | `auth/flights-index.html` | Hotel autocomplete (`?keyword=${kw}&region=${reg}`, min 2 chars) returning JSON list. |
| 105 | `GET` | `/flights/flightBookingDashboard.php` | `auth/flights-bookings.html` | Linked GDS booking dashboard sub-page. |
| 106 | `GET` | `/flights/requests.php` | `auth/flights-bookings.html` | Linked GDS passenger/ticket requests sub-page. |
| 107 | `GET` | `/flights/comingsoon.php` | `auth/flights-index.html` | Placeholder tab link for unlaunched vertical. |
| 108 | `POST` | `/api/newsletter` | `auth/flights-index.html` | Commented-out example `$.post('/api/newsletter', {email})` replaced by fake `setTimeout` toast. |
| 109 | `POST` | `/contact-us.php` | `public/contact-us.html` | Newsletter / contact form self-POST (`email`). |
