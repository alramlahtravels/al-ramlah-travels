# 04 — `api.jinnahtravel.com` Complete API Catalog Index

**Base URL**: `https://api.jinnahtravel.com/api/v1`  
**Runtime**: Node.js + Express + Helmet + PostgreSQL + Redis on Railway (`server: railway-hikari`, edge `sin1`)  
**Content Encoding**: Brotli (`br`) / Gzip · **Content-Type**: `application/json; charset=utf-8` (except HTML preview, PNG/ZIP/PDF poster downloads)  
**Total Endpoints Documented**: **22** (`7` verified live via `GET`, `11` public write/token/polling endpoints [`#8..#18`] extracted from 100% of client JS bundles including Pass-2 `chunks/202-8701e56bc05782d9.js`, `4` admin cookie-authenticated endpoints [`#19..#22`] extracted from shared Poster Studio bundle; `7 + 11 + 4 = 22`, plus `16` probed negative `404` paths documented in `system-and-rate-limits.md`).

---

## Master Endpoint Matrix

| # | Method | Path | Auth | Rate Limit | Discovery Source | Detailed Spec |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `GET` | `/api/v1/packages` | Public | `300` / window | Live `200` + `shortlist_page` JS | [packages.md](./packages.md) |
| 2 | `GET` | `/api/v1/packages/:code` | Public | `300` / window | Live `200` (`UP-118398`, `UP-119509`, `UP-120940`) | [packages.md](./packages.md) |
| 3 | `GET` | `/api/v1/filters` | Public | `300` / window | Live `200` | [system-and-rate-limits.md](./system-and-rate-limits.md) |
| 4 | `GET` | `/api/v1/groups` | Public | `300` / window | Live `200` (browser `/posters` + direct `GET`) | [groups-and-flights.md](./groups-and-flights.md) |
| 5 | `GET` | `/api/v1/hotels` | Public | `300` / window | Live `200` (19 hotels raw array) | [hotels.md](./hotels.md) |
| 6 | `GET` | `/api/v1/hotels/:slug` | Public | `300` / window | Live `200` + `hotels_page`/`group-packages` JS | [hotels.md](./hotels.md) |
| 7 | `GET` | `/api/v1/health` | Public | **Exempt** (`null`) | Live `200` (`db: up`, `redis: up`) | [system-and-rate-limits.md](./system-and-rate-limits.md) |
| 8 | `POST` | `/api/v1/leads` | Public + Turnstile | Tight IP bucket (`429`) | Static JS (`chunks_5186`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 9 | `POST` | `/api/v1/alerts` | Public + Turnstile | IP `429` + `TOO_MANY_ALERTS` | Static JS (`chunks_8177`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 10 | `POST` | `/api/v1/alerts/confirm` | Public (email/WA token) | `300` / window | Static JS (`chunks/202`, `/alerts/confirm`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 11 | `POST` | `/api/v1/alerts/unsubscribe` | Public (email/WA token) | `300` / window | Static JS (`chunks/202`, `/alerts/unsubscribe`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 12 | `POST` | `/api/v1/posters/preview` | Public (`omit`) | Per-minute (`429`) | Static JS (`chunks_459`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 13 | `POST` | `/api/v1/posters/render` | Public | Multi-minute (`429`) | Static JS (`posters_page`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 14 | `POST` | `/api/v1/posters/books` | Public (`omit`) | Per-hour (`429`) | Static JS (`chunks_459`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 15 | `GET` | `/api/v1/posters/books/:id` | Public (`omit`) | `300` / window | Static JS (`chunks_459`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 16 | `GET` | `/api/v1/posters/books/:id/file` | Public (`omit`) | `300` / window | Static JS (`chunks_459`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 17 | `POST` | `/api/v1/page-views` | Public (`keepalive`) | `300` / window | Observed live (aborted by harness) + `layout` JS | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 18 | `POST` | `/api/v1/events` | Public (`keepalive`) | `300` / window | Static JS (`layout`, `chunks_5186`, `group-packages`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 19 | `POST` | `/api/v1/admin/posters/preview` | Admin Cookie (`include`) | Admin policy | Static JS (`chunks_459`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 20 | `POST` | `/api/v1/admin/posters/books` | Admin Cookie (`include`) | Admin policy | Static JS (`chunks_459`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 21 | `GET` | `/api/v1/admin/posters/books/:id` | Admin Cookie (`include`) | Admin policy | Static JS (`chunks_459`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |
| 22 | `GET` | `/api/v1/admin/posters/books/:id/file` | Admin Cookie (`include`) | Admin policy | Static JS (`chunks_459`) | [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) |

---

## Domain Spec Files

- [packages.md](./packages.md) — Flat Umrah package catalog (`GET /packages`, batch `?code=`, `pageSize` cap `60`, all 18 filter params, single package `GET /packages/:code` with `alternatives[]`).
- [groups-and-flights.md](./groups-and-flights.md) — Flight-grouped departures (`GET /groups`), `rows=false` header mode, `pageSize` cap `100`, and **forensic proof of the 105-group / 47.8% missing-inventory discrepancy**.
- [hotels.md](./hotels.md) — Hotel directory (`GET /hotels` raw array of 19) & single hotel detail (`GET /hotels/:slug`), plus reconciliation with the 25 UI local galleries.
- [leads-alerts-posters-and-telemetry.md](./leads-alerts-posters-and-telemetry.md) — Turnstile-gated leads (with `409` concurrency conflicts), WhatsApp/Email price alerts, White-Label Poster Studio preview/render/async book jobs, and telemetry/attribution events.
- [system-and-rate-limits.md](./system-and-rate-limits.md) — `/health`, `/filters` facet counts, rate-limit headers, caching/ETag rules, CORS, negative `404` probes, and standard error envelopes.
