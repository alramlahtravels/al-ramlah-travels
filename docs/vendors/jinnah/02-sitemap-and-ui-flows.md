# 02 — Complete Sitemap, Route Topology & UI User Flows

## 1. Robots & Sitemap Forensics

### `GET https://jinnahtravel.com/robots.txt` (`HTTP 200`, 86 bytes)
```txt
User-Agent: *
Allow: /
Disallow: /api/

Sitemap: https://jinnahtravel.com/sitemap.xml
```

### `GET https://jinnahtravel.com/sitemap.xml` (`HTTP 200`, 602,671 bytes, **3,463 `<loc>` URLs**)

| Route Pattern | URL Count | Examples / Notes |
| :--- | ---: | :--- |
| `/` | 1 | Homepage (hero search, 4 complimentary gifts strip, 8 best-value package cards, services, city/month hubs, testimonials, FAQ) |
| `/group-packages` | 1 | Flight-grouped departure board (shows 105 `/groups` cards; expands hotel matrix client-side) |
| `/umrah-packages` | 1 | Flat package explorer (filter sidebar + search + room-tier switcher + sort + pagination) |
| `/hotels` | 1 | Makkah (13), Madinah (10), and More (2) hotel gallery directory with lightbox modal |
| `/about` | 1 | Company profile, CEO vision, animated counters (`97%`, `300K`, `250+`, `15+`), Why Choose Us, Testimonials |
| `/contact` | 1 | Sargodha & Lahore office cards + Google Maps embeds + general Turnstile inquiry form |
| `/umrah-packages/{city}` | 3 | `/karachi` (737), `/lahore` (2,419), `/multan` (287) |
| `/umrah-packages/{month}` | 3 | `/december-2026` (55), `/january-2027` (2,628), `/february-2027` (760) |
| `/umrah-packages/{city}/{month}` | 8 | Every active `(city, month)` pair with >0 packages (Multan has no Dec 2026 departures, hence `3×3 - 1 = 8`) |
| `/umrah-packages/UP-{id}` | 3,443 | Every live available package (`UP-116213` through `UP-120940`, span 4,728 IDs) |
| **Total in Sitemap** | **3,463** | Matches exact count of live available `UP-*` packages! |

---

## 2. Complete Next.js App Router Route Table (Including Non-Sitemap Routes)

Extracted from live navigations + webpack App Router chunks (`app/(public)/**`):

| App Router File Pattern | Public URL(s) | In Sitemap? | Rendering Mode | Purpose |
| :--- | :--- | :---: | :--- | :--- |
| `app/(public)/page` | `/` | Yes | SSR RSC | Hero search, 4 complimentary gifts banner, 8 featured/best-value packages, 7 all-inclusive service cards, 3 city hubs, 3 month links, 5-step process, testimonials, 8 FAQs, announcement popup |
| `app/(public)/umrah-packages/page` | `/umrah-packages` | Yes | SSR RSC + URL-synced client filters | Paginated flat catalog of all 3,443 packages with 18 query params (`q`, `route`, `airline`, `month`, `nights`, `makkahNights`, `madinahNights`, `room`, `minPrice`, `maxPrice`, `makkahHotel`, `madinahHotel`, `maxDistance`, `minSeats`, `offers`, `featured`, `group`, `sort`) |
| `app/(public)/umrah-packages/[slug]/page` | `/umrah-packages/UP-*`, `/umrah-packages/{city}`, `/umrah-packages/{month}` | Yes | SSR RSC (polymorphic `[slug]` dispatcher!) | **Single dynamic segment handles 3 entity types**: (1) `UP-\d+` renders Package Detail + Family Calculator + Lead Form + Price Alert + Sibling Alternatives table; (2) `karachi`/`lahore`/`multan` renders City Hub; (3) `december-2026` etc. renders Month Hub |
| `app/(public)/umrah-packages/[slug]/[month]/page` | `/umrah-packages/{city}/{month}` | Yes | SSR RSC | City × Month faceted landing page with city/month `AlertButton` |
| `app/(public)/group-packages/page` | `/group-packages`, `/group-packages?group=UG-*` | Yes | SSR RSC + lazy client expand | Displays 105 `/api/v1/groups` flight cards; clicking *"Show N hotel combinations"* fetches `GET /api/v1/groups?group=UG-*&soldOut=false` client-side; clicking a hotel opens `GET /api/v1/hotels/:slug` lightbox |
| `app/(public)/hotels/page` | `/hotels` | Yes | SSR RSC + lazy modal | Renders 25 curated hotel cards (13 Makkah, 10 Madinah, 2 More); clicking *"View photos"* opens photo lightbox & fetches `/api/v1/hotels/:slug` for description/coordinates |
| `app/(public)/posters/page` | `/posters`, `/posters?group=UG-*` | **No** (in nav) | Client-heavy (`useEffect` paginates `/groups`) | White-label **Umrah Poster Studio** (Single PNG poster 1–12 departures, or ZIP/PDF Poster Book up to 40 departures; 4 sizes, 5 themes, 3 languages, custom agency footer, live HTML preview) |
| `app/(public)/shortlist/page` | `/shortlist` | **No** (in header heart) | Client (`localStorage` + API) | Reads up to 50 saved codes from `jt_shortlist`, batch-hydrates live prices via `GET /api/v1/packages?code=...&pageSize=50`, flags expired/departed items, one-click Compare |
| `app/(public)/compare/page` | `/compare?codes=UP-1,UP-2,UP-3` | **No** (from CompareTray) | SSR RSC + client sync | Side-by-side comparison of up to 3 packages (prices with *"Lowest"* highlight, trip dates, flights, baggage, hotels with *"Closest"* highlight, 4 complimentary gifts, WhatsApp CTAs) |
| `app/(public)/about/page` | `/about` | Yes | SSR RSC | CEO letter, 4 values pillars, scroll-triggered stats (`97%`, `300K`, `250+`, `15+`), Why Choose Us, testimonials |
| `app/(public)/contact/page` | `/contact` | Yes | SSR RSC + Turnstile form | Sargodha & Lahore addresses, 2 embedded Google Maps iframes, general inquiry form (`POST /api/v1/leads` with `source: "inquiry_form"`) |
| `app/(public)/[page]/page` | Dynamic CMS guide slugs | **No** (`0` published — proven!) | SSR RSC catch-all | Verified by chunk `app/(public)/[page]/page-8c7ec927471e9110.js` (`6,016 B`) + `SiteFooter` RSC Flight payload (`Company` column `children: [[7 static nav links], []]`), proving **`0` CMS guide slugs are currently published** in production. Unmatched paths (`/admin`, `/alerts/stop`) fall through here and return `HTTP 404` (`notFound`). |
| `app/(public)/alerts/confirm/page` | `/alerts/confirm?token=...` | **No** (`noindex`) | SSR shell + Client `AlertTokenAction` | **Verified live (`HTTP 200`, `63,354 B`)**! Loads `chunks/202-8701e56bc05782d9.js` + `app/(public)/alerts/confirm/page-315d14674852c3f1.js` (`139 B`). Without `?token=`, safely renders `r.alerts.badLink`; on click, sends `POST /api/v1/alerts/confirm` `{ token }`. |
| `app/(public)/alerts/unsubscribe/page` | `/alerts/unsubscribe?token=...` | **No** (`noindex`) | SSR shell + Client `AlertTokenAction` | **Verified live (`HTTP 200`, `63,343 B`)**! Title: `"Stop an alert \| Jinnah Travels"`. Loads `chunks/202-8701e56bc05782d9.js` + `app/(public)/alerts/unsubscribe/page-27dcc20ab0f36df1.js` (`138 B`). Sends `POST /api/v1/alerts/unsubscribe` `{ token }`. *(Note: `/alerts/stop` returns `HTTP 404`!)* |
| `app/manifest.ts` (PWA Manifest) | `/manifest.webmanifest` | **No** | Next.js Metadata Route (`HIT`) | **Verified live (`HTTP 200`, `918 B`)**: `display: "standalone"`, `theme_color: "#08486b"`, 3 icons (`/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`), 3 app shortcuts (`/umrah-packages`, `/group-packages`, `/hotels`). |
| `public/sw.js` & `public/offline.html` | `/sw.js`, `/offline.html` | **No** (`noindex`) | Static PWA Service Worker + Fallback | **Verified live (`HTTP 200`, `1,148 B` & `1,888 B`)**: Registered by `ServiceWorker` component (module `87610` in `app/layout`); caches ONLY `CACHE = "jt-offline-v1"` (`["/offline.html", "/logo.webp"]`) so prices/seats are never served stale from SW cache, showing bilingual EN/UR offline fallback card with `tel:+92<REDACTED>` button when offline. |

---

## 3. Core User Flows & State Transitions

### Flow A: Homepage Search → Package Discovery → Detail → Family Calculator → Lead
1. **Homepage Hero Search**: 3 custom dropdowns (`Flying from`: All cities / Karachi / Lahore / Multan; `Travel month`: All months / Dec 2026 / Jan 2027 / Feb 2027; `Trip length`: Any / 15 days / 19–29 days) -> navigates to `/umrah-packages` (or city/month route) with query params.
2. **Listing Exploration**:
   - Instant URL-driven filters using React 19 `useOptimistic` + `useTransition` (updating any filter clears `page` and pushes URL without scrolling).
   - Room-type pill switcher (`Sharing` | `Quad` | `Triple` | `Double`) dynamically changes displayed prices AND price-range slider scope.
   - Card actions: **Save** (`jt_shortlist`, max 50), **Compare** (`jt_compare`, max 3, opens sticky bottom `CompareTray`), **Copy** (client-side `<canvas>` renders shareable PNG card to clipboard/download!).
3. **Package Detail (`/umrah-packages/UP-*`)**:
   - Displays flight leg cards (with `+1` overnight badge, direct duration, per-leg baggage), Makkah & Madinah hotel cards (`or similar` badge, distance/shuttle, *"View on map →"*), **Family Price Calculator** (room selector + Adults/Children/Infants steppers), **What's Included** (flights + nights + 4 complimentary Ziyarat gifts), **Documents Checklist**, and **"Other hotels on the same flights"** (`alternatives[]` table linking sibling `UP-*` packages).
   - Sticky/inline **Lead Form** sends `POST /api/v1/leads` with Turnstile token & `expectedUnitPrice` optimistic concurrency check.

### Flow B: Group Packages (`/group-packages`)
- Renders 105 SSR flight cards (`UG-*`) sorted by departure date.
- Cards intentionally ship with `packages: []` (lightweight) and display a `"Show N hotel combinations & room prices"` toggle.
- Expanding a card fires `GET /api/v1/groups?group=UG-XXXXXX&soldOut=false` (preserving active hotel/distance/price filters from URL) and renders the inline matrix of 16–19 hotel pairs with all 4 room prices + Child/Infant rates.
- Each group card includes a direct `"Poster"` button deep-linking to `/posters?group=UG-XXXXXX`.

### Flow C: White-Label Poster Studio (`/posters`)
1. On mount, client loops `GET /api/v1/groups?soldOut=false&rows=false&pageSize=50&page=1..10` until `page >= totalPages` (currently 3 requests -> 105 groups).
2. User chooses mode (`One poster`: 1–12 departures; `Poster book`: up to 40 departures in `zip` or `pdf`).
3. Optional per-group hotel subset selection triggers `GET /api/v1/groups?group=UG-XXXXXX&soldOut=false` to let user tick specific `UP-*` hotel rows.
4. Design step: `format` (`A4`, `SQUARE`, `STORY`, `LANDSCAPE`), `theme` (`classic`, `premium`, `ramadan`, `economy`, `family`), `language` (`EN`, `UR`, `BILINGUAL`), `rooms[]`, `priceDisplay` (`table` | `from`), `headline`, `ribbon`, `notes`, `validTill`, `hideCodes`, and white-label `agency` (`name`, `phone`, `note`).
5. Debounced live preview fires `POST /api/v1/posters/preview` (returns rendered HTML shown in scaled iframe/container).
6. Export fires `POST /api/v1/posters/render` (synchronous PNG download with `Content-Disposition: filename="..."`) OR `POST /api/v1/posters/books` -> polls `GET /api/v1/posters/books/{id}` every 1.5s until `state === "ready"` -> downloads `GET /api/v1/posters/books/{id}/file` (stored 6 hours).

### Flow D: Bilingual English / Urdu (`RTL`) Switching
- Clicking `اردو` / `English` in the header writes `document.cookie = "jt_lang=ur; path=/; max-age=31536000; samesite=lax"` and calls `router.refresh()`.
- Server re-renders `<html lang="ur" dir="rtl">`, applies `Noto Nastaliq Urdu` typography, and translates all UI labels, city names, and complimentary Ziyarat names (`طائف زیارات`, `طائف سے عمرہ`, `مکہ زیارات`, `مدینہ زیارات`).
