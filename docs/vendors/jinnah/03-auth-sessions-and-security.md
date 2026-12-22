# 03 — Authentication, Sessions, Anti-Bot & Security Posture

## 1. Authentication Architecture

### Public Storefront & Public Read/Write API (`credentials: "omit"`)
- **Zero login/signup flows on `jinnahtravel.com`**: There are no customer accounts, no B2B agent login portals, no JWT `Authorization: Bearer` headers, and no `x-api-key` headers anywhere in the public frontend or read API.
- **Anonymous Browser Session**: `localStorage["jt_sid"]` stores a client-generated `crypto.randomUUID()` sent in `POST /api/v1/events` payloads for funnel analytics (`whatsapp_click`, `calculator_quote`, `poster_scan`).

### Admin Surface (Discovered via Shared JS Chunks)
- Navigating to `https://jinnahtravel.com/admin` returns **`HTTP 404`** (falls through `app/(public)/[page]/page`).
- However, static analysis of `chunks_459-1f0602ef57d74f4c.js` (shared Poster Studio component) reveals an explicit **`mode === "admin"`** code path:
  - Endpoints: `POST /api/v1/admin/posters/preview`, `POST /api/v1/admin/posters/books`, `GET /api/v1/admin/posters/books/{id}`, `GET /api/v1/admin/posters/books/{id}/file`.
  - Auth mechanism: **`credentials: "include"`** (HttpOnly session cookie scoped to `api.jinnahtravel.com` / `.jinnahtravel.com`, paired with `Access-Control-Allow-Credentials: true` on `api.jinnahtravel.com`!).
  - Admin mode adds optional `name` field to poster book exports and omits the white-label `agency` block (meaning admin renders official Jinnah-branded posters, whereas public mode strips Jinnah branding for sub-agents!).
  - Conclusion: The admin dashboard is deployed as a **separate Next.js app or separate subdomain** sharing the same monorepo UI components and `api.jinnahtravel.com` backend.

---

## 2. Anti-Bot & Abuse Controls

| Layer | Mechanism | Exact Observed Details |
| :--- | :--- | :--- |
| **Form Anti-Bot** | **Cloudflare Turnstile** (explicit render) | Loaded dynamically (`https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`) with `NEXT_PUBLIC_TURNSTILE_SITE_KEY` on `POST /api/v1/leads` (`chunks_5186`) and `POST /api/v1/alerts` (`chunks_8177`). Failure returns `HTTP 403` (*"Please complete the security check"*). |
| **API Global Rate Limiter** | Express `ratelimit-*` headers (Redis-backed or per-replica) | Standard IETF draft headers: `ratelimit-limit: 300`, `ratelimit-remaining: <N>` on all `/api/v1/*` routes **except `/api/v1/health`** (which returns no `ratelimit-*` headers). Note: observed `ratelimit-remaining` fluctuated between `296–299` across sequential 5s requests across multiple `x-hikari-trace` edge nodes (`sin1.tr00`, `sin1.nzn2`, `sin1.462z`, `sin1.d1nj`, `sin1.98a6`, `sin1.hs0s`), indicating a short rolling window (~1 min) and/or multi-replica buckets. |
| **Specialized Endpoint Quotas** | Distinct HTTP `429` buckets verified in JS error handlers | (1) Leads (`POST /api/v1/leads`): `429` *"Too many inquiries from this connection"*; (2) Alerts (`POST /api/v1/alerts`): IP `429` + per-contact `429` with `code: "TOO_MANY_ALERTS"`; (3) Poster Preview: per-minute `429`; (4) Poster Render: multi-minute `429`; (5) Poster Books: per-hour `429`. |
| **Edge WAF / CDN** | Hostinger HCDN (web) + Railway Hikari (API) | No Cloudflare proxy/interstitial on `GET` browsing; normal browser `GET` requests pass directly to origin (`x-hcdn-cache-status: DYNAMIC`) with zero CAPTCHA friction. |

---

## 3. HTTP Security & CORS Header Audit

### A. Frontend (`https://jinnahtravel.com/` — Hostinger HCDN)
| Header | Observed Value | Assessment |
| :--- | :--- | :--- |
| `strict-transport-security` | `max-age=31536000; includeSubDomains` | Strong (1-year HSTS; no `preload`) |
| `content-security-policy` | `default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://api.jinnahtravel.com https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com https://maps.google.com https://www.google.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` | Well-scoped (`frame-ancestors 'none'`, `object-src 'none'`); minor header bug: `upgrade-insecure-requests` is duplicated on a second line. |
| `x-frame-options` | `DENY` | Strong clickjacking protection |
| `x-content-type-options` | `nosniff` | Standard |
| `referrer-policy` | `strict-origin-when-cross-origin` | Standard |
| `cross-origin-opener-policy` | `same-origin` | Strong |
| `permissions-policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()` | Triggers 1 harmless Chrome console warning (`Unrecognized feature: 'interest-cohort'`) |
| `cache-control` | `private, no-cache, no-store, max-age=0, must-revalidate` | Dynamic per-request SSR (`x-hcdn-cache-status: DYNAMIC`) |

### B. Backend API (`https://api.jinnahtravel.com/api/v1/*` — Railway Hikari + Express Helmet)
| Header | Observed Value | Assessment |
| :--- | :--- | :--- |
| `access-control-allow-origin` | `https://jinnahtravel.com` (reflected only for trusted origins; `vary: Origin, Accept-Encoding`) | Strict origin allowlist |
| `access-control-allow-credentials` | `true` | Supports admin session cookies |
| `access-control-expose-headers` | `Content-Disposition` | Allows frontend JS to read `filename="..."` on `/posters/render` PNG downloads |
| `cache-control` (GET catalog) | `public, max-age=0, s-maxage=60, stale-while-revalidate=300` | 60s shared cache + 5m SWR; `ETag: W/"..."` present on every response |
| `cross-origin-resource-policy` | `same-site` | Restricts cross-site subresource embedding (allows `jinnahtravel.com` ↔ `api.jinnahtravel.com`) |
| `x-powered-by` | *(stripped by Helmet)* | Good hygiene |
| Helmet defaults | `x-dns-prefetch-control: off`, `x-download-options: noopen`, `x-permitted-cross-domain-policies: none`, `x-xss-protection: 0`, `origin-agent-cluster: ?1`, `referrer-policy: no-referrer`, `x-frame-options: SAMEORIGIN` | Confirms **Express + Helmet v7/v8** stack |
| OpenAPI / Swagger exposure | `/openapi.json` → `404`, `/api/v1/docs` → `404`, `/health` → `404` | Properly disabled in production |

---

## 4. Complete Client Storage & Cookie Inventory

| Mechanism | Key Name | Format / Value | Scope & Purpose |
| :--- | :--- | :--- | :--- |
| **Cookie** | `jt_lang` | `"en"` \| `"ur"` (`path=/; max-age=31536000; samesite=lax`) | Bilingual EN/UR SSR + client language preference (0 cookies set on initial unswitched visit) |
| **`localStorage`** | `jt_shortlist` | JSON array of `{ code: string, label: string }` (max **50**) | Saved packages shortlist; cross-tab synced via `useSyncExternalStore` + `storage` event |
| **`localStorage`** | `jt_compare` | JSON array of `{ code: string, label: string }` (max **3**) | Sticky compare tray state (`/compare?codes=...`) |
| **`localStorage`** | `jt_ref` | String (max 40 chars) from `?ref=` query param | Poster QR/link attribution (`posterCode` sent on leads & events) |
| **`localStorage`** | `jt_utm` | JSON `{ source, medium, campaign }` from `utm_*` params | Marketing attribution attached to `POST /api/v1/leads` |
| **`localStorage`** | `jt_sid` | `crypto.randomUUID()` | Anonymous session UUID attached to `POST /api/v1/events` |
| **`sessionStorage`** | `jt_popup_<uuid>` | JSON `{"version":"<iso>","at":<epochMs>}` | Tracks whether current announcement popup version was already shown this session |
| **`sessionStorage`** | `jt_scan_<posterCode>` | `"1"` | Deduplicates `poster_scan` event once per session per poster ref code |
