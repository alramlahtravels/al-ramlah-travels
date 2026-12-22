# 04E — System, Filters, Rate Limits & Error Contracts

## 1. `GET /api/v1/health`

- **Auth**: None · **Rate Limit**: **Exempt** (no `ratelimit-*` headers emitted) · **Cache**: Dynamic
- **Live Response (`HTTP 200`, 72 bytes, ~701 ms from PK -> Railway `sin1`)**:
```json
{
  "status": "ok",
  "db": "up",
  "redis": "up",
  "time": "2026-12-21T03:21:49.309Z"
}
```
Confirms both primary **Relational Database** (PostgreSQL) and **Redis** (cache / rate-limit / poster-book job queue & TTL store) are core runtime dependencies.

---

## 2. `GET /api/v1/filters`

- **Auth**: None · **Rate Limit**: `300` / window · **Cache**: `public, max-age=0, s-maxage=60, stale-while-revalidate=300`
- **Payload Size**: **`2,931` bytes** (identical byte length on both unfiltered and `?soldOut=false`) — returns complete live catalog facets in a single lightweight `GET`!
- **Note on Scope**: Default `GET /api/v1/filters` aggregates across **all `3,515` packages** (including **`72` sold-out packages across `4` sold-out groups** — `2` visible in `/groups` [`UG-101770`, `UG-101772`, `36` pkgs] + `2` hidden from `/groups` [`36` pkgs]); passing `?soldOut=false` (verified live in Pass-2, `2026-12-21T04:18:05Z`) scopes every facet strictly to the **`3,443` available packages**.

### A. Unfiltered `GET /api/v1/filters` (`total: 3515`, Incl. Sold-Out)
```json
{
  "total": 3515,
  "route": [
    { "value": "KHI", "label": "Karachi", "count": 755 },
    { "value": "LHE", "label": "Lahore", "count": 2473 },
    { "value": "MUX", "label": "Multan", "count": 287 }
  ],
  "airline": [
    { "value": "PA", "label": "AirBlue", "count": 512 },
    { "value": "PK", "label": "Pakistan International Airlines", "count": 516 },
    { "value": "SV", "label": "Saudi Arabian Airlines", "count": 2487 }
  ],
  "month": [
    { "value": "2026-12", "label": "December 2026", "count": 91 },
    { "value": "2027-01", "label": "January 2027", "count": 2664 },
    { "value": "2027-02", "label": "February 2027", "count": 760 }
  ],
  "nights": [
    { "value": "14", "label": "14 nights", "count": 253 },
    { "value": "18", "label": "18 nights", "count": 48 },
    { "value": "19", "label": "19 nights", "count": 152 },
    { "value": "20", "label": "20 nights", "count": 2926 },
    { "value": "21", "label": "21 nights", "count": 68 },
    { "value": "28", "label": "28 nights", "count": 68 }
  ],
  "makkahNights": [
    { "value": "7", "label": "7 nights", "count": 253 },
    { "value": "10", "label": "10 nights", "count": 256 },
    { "value": "11", "label": "11 nights", "count": 152 },
    { "value": "12", "label": "12 nights", "count": 2786 },
    { "value": "17", "label": "17 nights", "count": 68 }
  ],
  "madinahNights": [
    { "value": "7", "label": "7 nights", "count": 253 },
    { "value": "8", "label": "8 nights", "count": 2918 },
    { "value": "9", "label": "9 nights", "count": 68 },
    { "value": "10", "label": "10 nights", "count": 208 },
    { "value": "11", "label": "11 nights", "count": 68 }
  ],
  "makkahHotel": [
    { "value": "makkah-fundaq-haris-mohad-ba-haris", "label": "Fundaq Haris Mohad Ba Haris", "count": 1045 },
    { "value": "makkah-hadaya-kubra", "label": "Hadaya Kubra", "count": 40 },
    { "value": "makkah-land-premium-lolo-tauheed", "label": "Land Premium / Lolo Tauheed", "count": 62 },
    { "value": "makkah-mather-al-jiwar", "label": "Mather Al Jiwar", "count": 419 },
    { "value": "makkah-maysan-fiddi", "label": "Maysan Fiddi", "count": 418 },
    { "value": "makkah-mira-shaeb", "label": "Mira Shaeb", "count": 836 },
    { "value": "makkah-mukaram-hijra", "label": "Mukaram Hijra", "count": 627 },
    { "value": "makkah-zad-al-bait", "label": "Zad Al Bait", "count": 68 }
  ],
  "madinahHotel": [
    { "value": "madinah-abraj-tabah-silver", "label": "Abraj Tabah Silver", "count": 418 },
    { "value": "madinah-diyar-al-aws", "label": "Diyar Al Aws", "count": 626 },
    { "value": "madinah-mahad-al-madina-2", "label": "Mahad Al Madina 2", "count": 480 },
    { "value": "madinah-retaj-al-madina", "label": "Retaj Al Madina", "count": 249 },
    { "value": "madinah-shaza-aman", "label": "Shaza Aman", "count": 212 },
    { "value": "madinah-shaza-hijra", "label": "Shaza Hijra", "count": 274 },
    { "value": "madinah-shaza-munawra", "label": "Shaza Munawra", "count": 420 },
    { "value": "madinah-shaza-zafrani", "label": "Shaza Zafrani", "count": 836 }
  ],
  "maxDistance": [
    { "value": "300", "label": "Within 300 m", "count": 0 },
    { "value": "500", "label": "Within 500 m", "count": 836 },
    { "value": "800", "label": "Within 800 m", "count": 1882 },
    { "value": "1000", "label": "Within 1 km", "count": 2927 }
  ],
  "minStars": [
    { "value": "3", "label": "3+ stars", "count": 0 },
    { "value": "4", "label": "4+ stars", "count": 0 },
    { "value": "5", "label": "5+ stars", "count": 0 }
  ],
  "price": { "min": 225099, "max": 439899 },
  "featured": 0,
  "offers": 0
}
```

### B. Available-Only `GET /api/v1/filters?soldOut=false` (`total: 3443`, Verified Live `2026-12-21T04:18Z`)
```json
{
  "total": 3443,
  "route": [
    { "value": "KHI", "label": "Karachi", "count": 737 },
    { "value": "LHE", "label": "Lahore", "count": 2419 },
    { "value": "MUX", "label": "Multan", "count": 287 }
  ],
  "airline": [
    { "value": "PA", "label": "AirBlue", "count": 458 },
    { "value": "PK", "label": "Pakistan International Airlines", "count": 516 },
    { "value": "SV", "label": "Saudi Arabian Airlines", "count": 2469 }
  ],
  "month": [
    { "value": "2026-12", "label": "December 2026", "count": 55 },
    { "value": "2027-01", "label": "January 2027", "count": 2628 },
    { "value": "2027-02", "label": "February 2027", "count": 760 }
  ],
  "nights": [
    { "value": "14", "label": "14 nights", "count": 253 },
    { "value": "18", "label": "18 nights", "count": 48 },
    { "value": "19", "label": "19 nights", "count": 152 },
    { "value": "20", "label": "20 nights", "count": 2854 },
    { "value": "21", "label": "21 nights", "count": 68 },
    { "value": "28", "label": "28 nights", "count": 68 }
  ],
  "makkahNights": [
    { "value": "7", "label": "7 nights", "count": 253 },
    { "value": "10", "label": "10 nights", "count": 256 },
    { "value": "11", "label": "11 nights", "count": 152 },
    { "value": "12", "label": "12 nights", "count": 2714 },
    { "value": "17", "label": "17 nights", "count": 68 }
  ],
  "madinahNights": [
    { "value": "7", "label": "7 nights", "count": 253 },
    { "value": "8", "label": "8 nights", "count": 2846 },
    { "value": "9", "label": "9 nights", "count": 68 },
    { "value": "10", "label": "10 nights", "count": 208 },
    { "value": "11", "label": "11 nights", "count": 68 }
  ],
  "makkahHotel": [
    { "value": "makkah-fundaq-haris-mohad-ba-haris", "label": "Fundaq Haris Mohad Ba Haris", "count": 1025 },
    { "value": "makkah-hadaya-kubra", "label": "Hadaya Kubra", "count": 40 },
    { "value": "makkah-land-premium-lolo-tauheed", "label": "Land Premium / Lolo Tauheed", "count": 56 },
    { "value": "makkah-mather-al-jiwar", "label": "Mather Al Jiwar", "count": 411 },
    { "value": "makkah-maysan-fiddi", "label": "Maysan Fiddi", "count": 410 },
    { "value": "makkah-mira-shaeb", "label": "Mira Shaeb", "count": 820 },
    { "value": "makkah-mukaram-hijra", "label": "Mukaram Hijra", "count": 615 },
    { "value": "makkah-zad-al-bait", "label": "Zad Al Bait", "count": 66 }
  ],
  "madinahHotel": [
    { "value": "madinah-abraj-tabah-silver", "label": "Abraj Tabah Silver", "count": 410 },
    { "value": "madinah-diyar-al-aws", "label": "Diyar Al Aws", "count": 614 },
    { "value": "madinah-mahad-al-madina-2", "label": "Mahad Al Madina 2", "count": 466 },
    { "value": "madinah-retaj-al-madina", "label": "Retaj Al Madina", "count": 245 },
    { "value": "madinah-shaza-aman", "label": "Shaza Aman", "count": 210 },
    { "value": "madinah-shaza-hijra", "label": "Shaza Hijra", "count": 266 },
    { "value": "madinah-shaza-munawra", "label": "Shaza Munawra", "count": 412 },
    { "value": "madinah-shaza-zafrani", "label": "Shaza Zafrani", "count": 820 }
  ],
  "maxDistance": [
    { "value": "300", "label": "Within 300 m", "count": 0 },
    { "value": "500", "label": "Within 500 m", "count": 820 },
    { "value": "800", "label": "Within 800 m", "count": 1846 },
    { "value": "1000", "label": "Within 1 km", "count": 2871 }
  ],
  "minStars": [
    { "value": "3", "label": "3+ stars", "count": 0 },
    { "value": "4", "label": "4+ stars", "count": 0 },
    { "value": "5", "label": "5+ stars", "count": 0 }
  ],
  "price": { "min": 225099, "max": 439899 },
  "featured": 0,
  "offers": 0
}
```
*(Exact Sold-Out Delta `3,515 - 3,443 = 72` packages: `KHI: 18` [`PA`], `LHE: 54` [`36 PA` = `UG-101770` + `UG-101772`, plus `18 SV` hidden], `2026-12: 36`, `2027-01: 36`, `100%` of which are `20N = 12N Makkah + 8N Madinah` = `4` sold-out groups × `18` packages/group!)*

---

## 3. Rate-Limiting & Infrastructure Behavior

- **Edge & Origin**: `server: railway-hikari`, `x-railway-edge: sin1`, unique `x-railway-request-id` per request, rotating `x-hikari-trace` edge nodes (`sin1.tr00`, `sin1.nzn2`, `sin1.462z`, `sin1.d1nj`, `sin1.98a6`, `sin1.hs0s`).
- **Rate Limit Headers**:
  - `ratelimit-limit: 300`
  - `ratelimit-remaining: <int>` (no `ratelimit-reset` or `ratelimit-policy` header emitted on `200`/`404` responses!)
  - Decrements by 1 per request on `/api/v1/*` (including `404` responses under `/api/v1/*`, excluding `/api/v1/health` and root paths outside `/api/v1/*`).
  - Observed `ratelimit-remaining` reset back toward `299` across ~60s windows during our 5s-paced crawl.
- **Caching**: All public catalog GETs emit `cache-control: public, max-age=0, s-maxage=60, stale-while-revalidate=300` + weak Express `ETag: W/"<hex-len>-<hash>"`.

---

## 4. Standard Error Envelopes & Verified Negative Probes (`HTTP 404`)

All non-existent routes return clean JSON (no HTML stack traces or Express default `Cannot GET`):
- Generic 404: `{"error":"Not found","code":"NOT_FOUND"}`
- Missing package 404: `{"error":"Package not found","code":"NOT_FOUND"}`

### Probed Paths Confirmed Non-Existent (`HTTP 404` on `2026-12-21`)
| Path | Status | Body | Notes |
| :--- | :---: | :--- | :--- |
| `GET /health` | 404 | `{"error":"Not found","code":"NOT_FOUND"}` | Health is strictly under `/api/v1/health` |
| `GET /openapi.json` | 404 | `{"error":"Not found","code":"NOT_FOUND"}` | No public OpenAPI spec |
| `GET /api/v1/docs` | 404 | `{"error":"Not found","code":"NOT_FOUND"}` | No public Swagger UI |
| `GET /api/v1/packages/filters` | 404 | `{"error":"Package not found","code":"NOT_FOUND"}` | Matched `:code` param; real route is `/api/v1/filters` |
| `GET /api/v1/announcements` | 404 | `{"error":"Not found","code":"NOT_FOUND"}` | Popup announcement likely fetched server-side via internal/SSR route or `/api/v1/popup` |
| `GET /api/v1/popups`, `/settings`, `/services`, `/site`, `/pages`, `/meta`, `/status`, `/auth/me` | 404 | `{"error":"Not found","code":"NOT_FOUND"}` | Not exposed at these public paths |
