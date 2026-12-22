# 07 — Frontend Architecture & Chrome DevTools Forensics

## 1. Tech Stack & Hosting Topology

| Layer | Verified Technology / Vendor | Evidence |
| :--- | :--- | :--- |
| **Web Framework** | **Next.js App Router** (React 19, `useOptimistic`, `useSyncExternalStore`, RSC Flight streaming via `self.__next_f.push`) | `/_next/static/chunks/app/(public)/*`, `Vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch`, `?_rsc=...` prefetches |
| **UI Primitives & Styling** | **Base UI** (`data-base-ui-portal`), **Tailwind CSS v4** (`--tw-*` properties, `--al` CSS vars), **Lucide React** (inline SVG nodes), **Sonner** toasts (`o.oR.success` / `o.oR.error`) | `chunks_5506`, `chunks_737`, `chunks_5438`, `5d6a81caa613f7a9.css` |
| **Frontend Hosting / Edge** | **Hostinger HCDN** (`server: hcdn`, `platform: hostinger`, `panel: hpanel`, edge `kul-edge6`, HTTP/2 + HTTP/3 `alt-svc: h3=":443"`) | Response headers on `https://jinnahtravel.com/` |
| **Backend API Hosting** | **Railway** (`server: railway-hikari`, edge `sin1`), Node.js + Express + Helmet + PostgreSQL + Redis | Response headers on `https://api.jinnahtravel.com/api/v1/*` |
| **Software Vendor** | **invoXol Private Limited** | `<meta name="creator" content="invoXol Private Limited">`, footer `Powered by invoXol Private Limited` |
| **Fonts (Self-Hosted WOFF2 via `next/font`)** | **Manrope**, **Barlow**, **Playfair Display**, **Yellowtail**, **Noto Nastaliq Urdu** (7 preloaded `.woff2` files in `Link` header) | `27759f83e8f40546.css` & `Link:` preload headers |
| **Third-Party Domains** | `api.jinnahtravel.com`, `fullumrahpackage.com` (hotel photo CDN), `challenges.cloudflare.com` (Turnstile), `maps.google.com` (office embeds), `wa.me` (WhatsApp), `facebook.com/JinnahIntl`, `invoxol.com` | CSP + HTML/RSC URL extraction |

---

## 2. Design System Tokens & Airline Color Map

### Core CSS Custom Properties (`5d6a81caa613f7a9.css`)
```css
:root {
  --brand-primary: #08486b;        /* Deep Navy-Teal (also <meta name="theme-color">) */
  --brand-primary-dark: #053651;
  --brand-primary-deep: #032a40;
  --brand-primary-light: #b4dbe5;
  --brand-soft: #eaf5f8;
  --brand-secondary: #ff9502;      /* Warm Amber-Orange CTA accent */
  --brand-secondary-dark: #e07f00;
  --brand-secondary-soft: #fff3e0;
  --brand-ink: #0f2233;
  --background: #ffffff;
  --muted: #f5f8fa;
  --muted-foreground: #526070;
  --border: #dde7ec;
  --radius: 0.625rem;
}
```

### Dynamic Airline Card Theme Palette (Module `61943` in `chunks_3194`)
Group cards inject CSS custom properties (`--al`, `--al-dark`, `--al-soft`, `--al-line`) keyed by IATA airline code:

| IATA | Airline | `--al` (Main) | `--al-dark` | `--al-soft` | `--al-line` |
| :---: | :--- | :--- | :--- | :--- | :--- |
| `SV` | Saudi Arabian Airlines | `#13734a` | `#0d5636` | `#e9f5ef` | `#b9dfcb` |
| `PK` | Pakistan International Airlines | `#00573a` | `#003d28` | `#e8f4ee` | `#b8dccb` |
| `PA` | AirBlue | `#1b3a6b` | `#12284d` | `#eaf0f9` | `#c3d2ea` |
| `9P` | Fly Jinnah | `#d6003f` | `#a8002f` | `#fff0f4` | `#ffc2d3` |
| `FZ` | flydubai | `#d65f00` | `#a84a00` | `#fff3e8` | `#ffd2ad` |
| `QR` | Qatar Airways | `#6d0b3a` | `#4f0729` | `#f8ecf2` | `#e6c1d3` |
| *(default)* | Fallback | `#08486b` | `#053651` | `#eaf5f8` | `#b4dbe5` |

---

## 3. Notable Client-Side Engineering Patterns

1. **In-Browser `<canvas>` Package Snapshot Generator (`SnapshotButton`, module `87535`)**:
   - Clicking **"Copy"** on any package card renders a branded high-DPI summary card directly onto an HTML5 `<canvas>` (`canvas.toBlob(..., "image/png")`), writes it directly to the OS clipboard for instant pasting into WhatsApp, or falls back to a file download!
2. **Cross-Tab Reactive Shortlist & Compare (`useSyncExternalStore`, module `56334`)**:
   - Subscribes to `window.addEventListener("storage", ...)` so saving a package (`jt_shortlist`, cap 50) or adding to compare (`jt_compare`, cap 3) updates the header badge and bottom `CompareTray` immediately across open tabs.
3. **Full Bilingual i18n Dictionary (`chunks_3375`, `65.4 KB`)**:
   - Ships complete English (`en`, LTR) and Urdu (`ur`, RTL) string catalogs plus `Intl` date/money formatters and Ziyarat translation lookup tables directly in a shared chunk. Setting cookie `jt_lang=ur` flips `<html lang="ur" dir="rtl">` server-side on `router.refresh()`.
4. **Zero-Cookie First Load**:
   - Initial visits set **0 cookies** (no Google Analytics, no Meta Pixel, no third-party ad trackers!). All analytics are first-party via `POST /api/v1/page-views` and `POST /api/v1/events` using `localStorage["jt_sid"]`.

---

## 4. Chrome DevTools Forensics Summary

### Network & Performance Timing (`https://jinnahtravel.com/`, Cold Load)
| Metric | Measured Value | Notes |
| :--- | ---: | :--- |
| Protocol | `h2` (`alt-svc: h3`) | Gzipped HTML over Hostinger HCDN |
| DNS Lookup | `272 ms` | Cold resolution |
| TCP + TLS | `959 ms` | To Hostinger `kul-edge6` |
| TTFB | `667 ms` | Dynamic SSR (`x-hcdn-upstream-rt: 0.496s`, `x-hcdn-cache-status: DYNAMIC`) |
| HTML Transfer / Decoded | `45.5 KB` / `355.0 KB` | ~7.8× gzip compression (includes 127.6 KB decoded RSC flight payload) |
| Total Homepage Requests | `45` | 1 doc, 2 CSS (`157 KB` raw), 7 WOFF2 fonts, 21 JS chunks, 4 `/_next/image` WebPs, 9 RSC prefetches, 1 aborted `POST /page-views` |
| Unique JS Chunks Across Entire Site | **`44` unique JS chunks** (`5` core/polyfills + `17` App Router entries + `22` shared, plus `2` CSS, `7` WOFF2, `3` PWA assets = `100%` manifest coverage) | Includes per-route chunks for all **14** route pages + **3** layout/error shells (incl. `/alerts/confirm` & `/alerts/unsubscribe`) |
| API Latency (`api.jinnahtravel.com`) | `630–1,569 ms` | Railway `sin1` edge (typical `700–900 ms`) |

### Console & Errors
- **Page Errors**: `0` uncaught exceptions across all 15 captured pages!
- **Console Warnings**: `1` recurring warning on every page:
  - `Error with Permissions-Policy header: Unrecognized feature: 'interest-cohort'.` (deprecated FLoC directive in Hostinger/Next.js header config).
- **Console Errors**: Only the expected `Failed to load resource: net::ERR_FAILED` caused by our read-only safety harness aborting `POST /api/v1/page-views`.

### Structured Data (JSON-LD) & Image Assets
- **Global `TravelAgency` JSON-LD**: Emitted on every page with legal name, alternate name, founding year `2015`, both office addresses (Sargodha & Lahore), Facebook `sameAs`, and public contact info.
- **Page-Specific JSON-LD**:
  - `/` adds `FAQPage` (8 questions).
  - `/umrah-packages` & facet hubs add `BreadcrumbList` + `ItemList`.
  - `/umrah-packages/UP-*` adds `TouristTrip` (with nested `LodgingBusiness` itinerary items & `Offer` in `PKR` with `validThrough: departureDate`) + 4-level `BreadcrumbList`.
- **Image Pipeline**:
  - Local static assets optimized via Next.js Image Optimization (`/_next/image?url=%2Flogo.webp&w=256&q=75`, `/airlines/saudia.png`, `/airlines/airblue-logo.png`, `/images/ceo-<REDACTED>.png`, `/hotel-photos/<key>/<hash>.webp`, `/hotel-photos-own/land-premium-lolo-tauheed/*.webp`).
  - Upstream hotel cover images loaded directly from `https://fullumrahpackage.com/api/public/fup/v1/static/...` (plus 1 legacy `https://fullumrahpackage.com/HotelGallery/...` URL).

---

## 5. Pass-2 100% Next.js Webpack Chunk, Server Action, PWA & Bilingual i18n Sweep

### A. Build ID, Webpack Runtime & Zero Server Actions Proof
- **Next.js Build ID**: `0XTQQNCdnwKEAvjaNfxYf`.
- **Zero Lazy `import()` Chunks (`webpack-7ba0f8e3ad5b08c4.js`, `3,344 B`)**: The webpack dynamic chunk-URL resolver is compiled as `s.u = e => {}` (empty map), proving **zero client-side `import()` splits exist** in the production build! 100% of client JS modules are emitted directly as route-entry `<script>` tags and RSC `I[moduleId, [...chunks], exportName]` references.
- **Zero Custom Next.js Server Actions**: Scanning all **44** unique JS chunks for `createServerReference`, `callServer`, and `next-action` confirms the framework plumbing exists **only** inside Next.js router runtime `chunks/3794-83acfce05009cf38.js`; **zero application modules register a Next.js Server Action**. Every mutation targets `https://api.jinnahtravel.com/api/v1/*` via standard `fetch()`.

### B. Complete 44-Chunk Application & Framework Inventory (`5 + 17 + 22 = 44`, `100%` Captured & Parsed)
1. **Core Runtime & Polyfills (`5` chunks)**: `webpack-7ba0f8e3ad5b08c4.js` (`3.3 KB`), `polyfills-42372ed130431b0a.js` (`112.5 KB`), `main-app-4dcaa742f386af22.js` (`529 B`), `4bd1b696-8a4ab4fdf0ae305a.js` (`201.1 KB`, React 19 DOM), `3794-83acfce05009cf38.js` (`241.6 KB`, Next.js App Router).
2. **App Router Entry Chunks (`17` chunks = `3` layouts/error + `12` storefront pages + `2` alert token pages — `100%` of routes)**:
   - Layouts & Error (`3`): `app/layout-5e076b6dc1b90717.js` (`2.0 KB`, registers `/sw.js` via `ServiceWorker` module `87610`), `app/(public)/layout-4cbd6262e70d102d.js` (`26.3 KB`, `SiteHeader`, `CompareTray`, `PageViewTracker`, `RefTracker`, `PopupAnnouncement`), `app/(public)/error-1db1a83ee517e762.js` (`5.3 KB`).
   - Storefront Pages (`12`): `app/(public)/page-27cd68cdd1dfe6ef.js` (`16.0 KB`), `app/(public)/umrah-packages/page-4736f32d82acbef1.js`, `app/(public)/umrah-packages/[slug]/page-86e672041a5c3f79.js`, `app/(public)/umrah-packages/[slug]/[month]/page-4736f32...js`, `app/(public)/group-packages/page-15b64554cf5fa661.js`, `app/(public)/hotels/page-77fff7713dcf7386.js`, `app/(public)/posters/page-0f31b3ba9b15834f.js`, `app/(public)/shortlist/page-5a04803cc2d92011.js`, `app/(public)/compare/page-f02bd3c1f30dd731.js`, `app/(public)/about/page-a6b1e6ce58b44eba.js`, `app/(public)/contact/page-f23ead3aa8a9b1bb.js`, `app/(public)/[page]/page-8c7ec927471e9110.js` (`6.0 KB`, CMS guide shell — `0` guides currently published in footer RSC!).
   - Tokenized Alert Pages (`2`, *Discovered in Pass-2*): `app/(public)/alerts/confirm/page-315d14674852c3f1.js` (`139 B`, chunk ID `8448`) & `app/(public)/alerts/unsubscribe/page-27dcc20ab0f36df1.js` (`138 B`, chunk ID `701`), both booting module `30202` -> `AlertTokenAction` in `chunks/202-8701e56bc05782d9.js`.
3. **Shared Feature & Library Chunks (`22` chunks = `7` domain + `15` UI/library)**:
   - `202-8701e56bc05782d9.js` (`7.2 KB` — `AlertTokenAction` calling `POST /api/v1/alerts/confirm` & `POST /api/v1/alerts/unsubscribe`).
   - `459-1f0602ef57d74f4c.js` (Poster Studio public + `mode === "admin"` client & schemas).
   - `3194-d14c013ace3b3af3.js` (`16.5 KB` — room enum `["sharing","quad","triple","double"]`, 6-airline color map module `61943`, shortlist/compare stores).
   - `3375-afc6d2ee085244a4.js` (`65.4 KB` — complete `en` + `ur` i18n dictionaries, 12 Urdu city names, 5 Ziyarat Urdu translations, 18 `Intl` formatters).
   - `5186-39ae835b96a41e6f.js` (Family Price Calculator, Cloudflare Turnstile loader, `POST /api/v1/leads` + `409` conflict state machine).
   - `8177-5a4cb0bf445ebbf6.js` (18-filter sidebar/URL state, 6 `sort` modes, `AlertButton` -> `POST /api/v1/alerts` + `TOO_MANY_ALERTS`).
   - `9153-e65d35709d7fe08d.js` (`32.5 KB` — module `8620` static hotel photo manifests: `i.oW` `20` `/hotel-photos/*` folders + `s.o` `1` `/hotel-photos-own/*` folder).
   - Supporting UI/icon/primitive chunks (`15`): `301` (`9.1 KB`), `737` (`51.6 KB`, Base UI), `888` (`25.9 KB`), `2884`, `2934` (`10.1 KB`), `4446` (`74.1 KB`), `5438` (Sonner), `5506` (`11.8 KB`), `5544`, `6119` (`8.7 KB`), `6609` (`34.6 KB`), `6837` (`16.7 KB`), `7982` (`15.3 KB`), `8093`, `9515`.

### C. PWA Service Worker (`sw.js`) & Bilingual `en`/`ur` i18n Architecture
- **Network-Only Live Pricing PWA (`/manifest.webmanifest`, `/sw.js`, `/offline.html`)**:
  - `sw.js` (`CACHE = "jt-offline-v1"`) explicitly documents its design invariant in code comments: *"It caches nothing but a small offline page and the logo: pages, prices and seats always come from the network, so they are never stale."*
  - Only failed `request.mode === "navigate"` requests fall back to `/offline.html` (`noindex`, bilingual English + Urdu card with reload button and `tel:+92<REDACTED>` call CTA).
- **Complete Bilingual `en` (`ltr`) & `ur` (`rtl`) Localization (`chunks/3375`)**:
  - Contains full nested namespaces (`nav`, `hero`, `filters`, `sort`, `rooms`, `badges`, `card`, `detail`, `calculator`, `lead`, `alerts`, `shortlist`, `compare`, `posters`, `hotels`, `about`, `contact`, `footer`, `guide`, `popup`).
  - Translates **12 cities** (`Karachi` → `کراچی`, `Lahore` → `لاہور`, `Islamabad` → `اسلام آباد`, `Multan` → `ملتان`, `Peshawar` → `پشاور`, `Sialkot` → `سیالکوٹ`, `Faisalabad` → `فیصل آباد`, `Quetta` → `کوئٹہ`, `Jeddah` → `جدہ`, `Madinah` → `مدینہ`, `Makkah` → `مکہ`, `Taif` → `طائف`) and **5 Ziyarat keys** (`Taif Ziyarat` → `طائف زیارات`, `Umrah from Taif` → `طائف سے عمرہ`, `Makkah Ziyarat` → `مکہ زیارات`, `Madina Ziyarat` / `Madinah Ziyarat` → `مدینہ زیارات`).
