# 07 — 100% Multi-Chunk Static Bundle, Client Formulas & DevTools Forensics

> **Evidence Basis**: 100% offline enumeration and static decompilation of **all 11 `agent.saer.pk` production Vite assets** (`1,700,980 B` total across 8 JS chunks, 2 CSS files, and `index.html`), plus `saer.pk` SvelteKit core entry/route bundles (`index.html` [167.8 KB], `entry__start`, `entry__payload`, `entry__app` [42 compiled nodes `0`–`41` / 39 routes / 193 mapDeps assets], `nodes__0`, `nodes__3`) and live Chrome DevTools Network/Console/Storage telemetry.

---

## 1. Complete Static Asset & Chunk Manifest

### 1.1 `https://agent.saer.pk/` (11/11 Production Assets — 100% Decompiled)

Built with **React 19** (`react.transitional.element`) + **Vite** (`__vite__mapDeps`) + **Tailwind CSS v4** (`Last-Modified: Sat, 19 Dec 2026 21:03:12 GMT`, served Brotli-compressed by **LiteSpeed**):

| Asset Path | Exact Size | Load Mode | Decompiled Role & Contents |
| :--- | ---: | :--- | :--- |
| `/index.html` | `1,119 B` | Entry HTML | Sets `maximum-scale=1.0, user-scalable=no` (anti-iOS zoom), loads Google Fonts (`Eczar`, `Roboto Slab`), runs inline `<script>` reading `localStorage.agency_name` to customize `document.title`. |
| `/assets/index-1MepNEm2.js` | `990,300 B` | Entry JS | Monolithic React 19 shell + custom History API router + **42-key RBAC engine** + 2FA (`Q4`) + Admin Impersonation (`t3`/`W$`) + 12-min JWT refresh + global `fetch` 401 guard + **Group Tickets (`O8`)** + **Booking History (`XA`)** + **Payments/Ledger (`R6`)** + **Pay Public POS (`W8`)** + **Profile/Direct-Agency/Markup (`sT`/`J6`)** + **Guides (`v$`)** + **Notices (`L$`)** + **Schedule Alerts (`R$`)** + **5-pixel attribution (`m3`/`g3`/`w3`)** + **Telemetry batcher (`Vi`/`Rm`)** + GDS flight search shell & PNR detail (`q_`). Contains **`115`** of the `130` `/api/` call sites (`6` in `UmrahPackagesPage`, `5` in `BookingFlow`, `3` in `IssueTicketPage`, `1` in `FlightResultsPage`)! |
| `/assets/index-DCs4u9Wb.css` | `133,321 B` | Entry CSS | Tailwind CSS v4 bundle + `745` CSS custom-property declarations (`231` unique variable names: `--color-brand-navy`, `--color-brand-blue`, `--color-brand-gold`, semantic status tokens, responsive typography scale). |
| `/assets/UmrahPackagesPage-DnMlDaQp.js` | `292,840 B` | Lazy (`requestIdleCallback` preloaded) | Complete **Umrah Packages** workspace: All Flights Board (`Ro`), 19 Makkah / 21 Madinah hotel & road/distance/airline/duration facet filters, `flight-board/match` client, **Board-to-Search price-drift guard modal (`Ko`)**, room-occupancy splitter (`si`/`Uo`/`Ci`), **With Flight** & **Without Flight (Land-Only)** search (`POST /public-packages/search`), **Hotels-Only Stay Picker** (`POST /hotel-stays` + `/choose`), **Umrah Seats Summary modal** (`GET /flights/umrah-seats/summary`), and **White-Label Customer Flyer/Poster HTML builder** (`Gr`/`to`/`eo` -> `POST /flight-search/{render-pdf,render-image}`). |
| `/assets/HotelMap-D93jzGGt.js` | `150,576 B` | Lazy (on Hotel modal open) | Bundled **Leaflet** map library + custom navy teardrop `divIcon` marker (`#1a4484`) over **`https://tile.openstreetmap.org/{z}/{x}/{y}.png`** (zoom `16`, `maxZoom: 19`, `scrollWheelZoom: false`, `dragging: !mobile`). |
| `/assets/HotelMap-Dgihpmma.css` | `15,037 B` | Lazy CSS | Leaflet base stylesheet paired with `HotelMap-D93jzGGt.js`. |
| `/assets/BookingFlow-BL1plJjx.js` | `50,229 B` | Lazy (GDS Flights) | Multi-step GDS/NDC/LCC flight checkout: fare validation (`POST /flight-search/agency/validate`), ancillary baggage/meal/seat-map (`qa = { baggage: "ancillary/baggage", meal: "ancillary/meal", seat: "seat-map" }`), ancillary validation (`POST /agency/validate-ancillary`), booking commit (`POST /agency/book`), and airport country lookup (`GET /public/city-iata`). |
| `/assets/FlightResultsPage-DXnzWgzX.js` | `28,690 B` | Lazy (GDS Flights) | GDS flight results renderer + on-demand branded fare fetcher (`POST /api/flight-search/branded-fares` when `brandedFareSeparate` is true). |
| `/assets/UmrahOrderForm-LGvj90eU.js` | `27,178 B` | Lazy (preloaded with Umrah) | `/umrah-packages/book/:sid` checkout: 1-hour expiry timer (`20s` tick), `sessionStorage` draft persistence (`umrahOrderForm:<sid>`), **server-side Passport OCR** (`POST /api/umrah-orders/read-passport`), 180-day passport expiry validation (`fe`), optional Ziyarat live re-quote (`POST /api/umrah-orders/quote`), own-flight form (for land-only), hotels-only guest-only form (`ue`), and 2-stage booking commit (`POST /api/umrah-orders/book`). |
| `/assets/IssueTicketPage-CKFqqvsx.js` | `11,265 B` | Lazy (GDS Flights) | `/flights/pay/:bookingId` ticket issuance screen (`GET /api/flight-search/bookings/:id`, `POST .../issue`, `GET .../pdf/{eticket,invoice}`). |
| `/assets/sliders-horizontal-ChJigSP2.js` | `425 B` | Lazy Icon Chunk | Single shared Lucide `SlidersHorizontal` SVG icon split out by Vite. |

### 1.2 `https://saer.pk/` (SvelteKit B2C Public Frontend)
- **Framework**: **SvelteKit** (Vite build version `1797448056040`, `X-SvelteKit-Page: true`), `167,755 B` SSR homepage HTML with `70` `<link rel="modulepreload">` / stylesheet preloads, **42 compiled nodes (`0`–`41` inclusive: `3` layout/error + `39` route pages, with `S[20]` importing `../chunks/BvRk9kiK.js`)**, and `193` entries in `entry__app.BwxDn8Me.js`'s `__vite__mapDeps` table.
- **Custom Client Telemetry (`entry__app.BwxDn8Me.js`)**: Wraps `window.fetch`, `error`, and `unhandledrejection` to report up to **8 deduplicated crashes / 5xx HTTP errors per session** to **`POST /api/client-error`** (`keepalive: true`), including CloudFront `x-amz-cf-id` and `x-cache` headers if present.
- **Homepage SSR Hydration (`index.html` script #1, `6,580 B`)**: Pre-hydrates `analytics` config (all 5 pixel IDs + Google Ads conversion labels) and a live **`board[]` lowest-fare ticker** (with `lowestFare`, `airline`, `stops`, `searches` count, and `lastSeen` ISO timestamp — e.g., `KHI->ISB` `PKR 23,257` `673` searches, `LHE->JED` `PKR 90,999` `349` searches!).
- **Structured Data (JSON-LD)**: Single `@graph` emitting `TravelAgency` (`legalName: "Saer Karo Travel and Tours (SMC-Private) Limited"`, `openingHours: "Mo-Su 00:00-23:59"`, Google Business Profile + Play Store `pk.saer.app` + Facebook + Instagram `sameAs`) and `WebSite`.

---

## 2. Design System Tokens & Visual Architecture (`index-DCs4u9Wb.css`)

```css
:root {
  --color-brand-navy: #0B1A28;       /* Desktop sidebar rail & dark accents */
  --color-brand-blue: #1a4484;       /* Primary CTA, active nav pill, Leaflet pin */
  --color-brand-blue-hover: #123060;
  --color-brand-blue-active: #24529a;
  --color-brand-blue-muted: #eef4ff;
  --color-brand-blue-border: #b0cfff;
  --color-brand-gold: #f0c14b;       /* Brand gold highlight */
  --color-success: #059669;  --color-warning: #d97706;  --color-error: #dc2626;
  --color-page-bg: #ffffff;  --color-page-sunken: #f0f2f5;
  --color-text-primary: #0f172a;  --color-text-secondary: #475569;  --color-text-muted: #94a3b8;
  --font-brand-saer: "Eczar", serif;          /* Wordmark 'Saer' */
  --font-brand-pk: "Roboto Slab", serif;      /* Wordmark '.pk' */
  --font-heading: "Montserrat", sans-serif;
  --font-body: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: "Courier New", Consolas, monospace;
}
```
*(Note: `saer.pk` sets `<meta name="theme-color" content="#123060">` and self-hosts font CSS `latin-700`/`latin-900` under `/_app/immutable/assets/`.)*

---

## 3. Exact Client-Side Pricing, Markup, Discount & Occupancy Formulas

Every formula below is extracted verbatim from the compiled JS bundles, directly answering all pricing/markup/rounding/occupancy questions for Al Ramlah's sync engine:

### 3.1 Agency Display Markup (`index-1MepNEm2.js@437831..439600`, `668920`)
- **Ground Truth — API Prices Are NET**: The UI explicitly states: *"Added to the prices you see while searching, so the screen is ready to show a customer. You always pay our price — the booking and payment pages show it."*
- **Three Independent Markup Buckets** (`o2`): `flights`, `group_tickets`, `umrah` — stored server-side via `GET/PUT /api/agencies/me/markup`, mirrored to `localStorage["agency_markup:<sub>"]`, capped at `av = 1,000,000` PKR, rounded via `Math.max(0, Math.round(Number(val) || 0))`.
- **Suppression Rule**: `Rx(bucket)` returns **`0`** whenever the user is a branch (`Vm()`) or an impersonating SAER staff member (`Cd()`), or lacks the bucket's permission.
- **Per-Product Application**:
  - **Umrah Packages**: `+ Rx("umrah")` per adult, per child-with-bed, and per child-without-bed (`UmrahPackagesPage@43394, 47223`); **NOT added to infants** (`{ label: "Infant", price: M.infant }`).
  - **Hotels-Only Stays**: Proportional night-weighted split `lc(Rx("umrah"), stayNights[])`, added per stay leg (`UmrahPackagesPage@181400`).
  - **Group Tickets**: `adult_selling + Rx("group_tickets")` and `child_selling + Rx("group_tickets")` (`index@447520, 777109`); **NOT added to infants**.
  - **GDS Flights**: `Rx("flights") * (adults + children)` added to `fee` and `payable` (`index@813573`); **NOT added to infants**.

### 3.2 Group Ticket Agency Discount & Fare-Offer Override (`index-1MepNEm2.js@866452..867700`)
- At `/group-tickets/book/:ticketId`, the client fetches `GET /api/agencies/me` -> `GET /api/discounts/:discount_group_id`:
  ```js
  const adultRate = Number(ticket.adult_selling || 0);
  const childRate = Number(ticket.child_selling || 0) || adultRate; // fallback to adult if child_selling is 0/null
  const subtotal  = counts.Adult * adultRate + counts.Child * childRate; // Infants = 0 at checkout ("on-request")
  const hasOffer  = Boolean(ticket.fare_offer);
  const discount  = (!hasOffer && discountGroup?.ticket_discount)
    ? (discountGroup.ticket_discount_type === "percentage"
        ? Math.round(subtotal * discountGroup.ticket_discount / 100)
        : Number(discountGroup.ticket_discount))
    : 0;
  const grandTotal = Math.max(0, subtotal - discount);
  ```
- **Critical Rule**: When an admin sets a time-limited `fare_offer` (`PUT /api/flights/:id/fare-offer`, `5` to `10,080` minutes), agency `discount_group_id` discounts are **disabled** (`!hasOffer`), and `discount_group_id: null, discount_amount: 0` is sent on `POST /api/ticket-bookings/`.

### 3.3 Umrah Room Occupancy, Room-Split & Board-to-Search Formulas (`UmrahPackagesPage-DnMlDaQp.js@17501, 142900..147600`)
- **Room Capacities**: `ti = { Single: 1, Double: 2, Triple: 3, Quad: 4, Quint: 5 }` (`Is = 5`). Notice **the board summary pills show 4 room types (`Sharing`, `Double`, `Triple`, `Quad`), while `Single` and `Quint` exist in the booking modal & search engine!**
- **Auto Room Distribution (`si(paxWithBeds, roomCount)`)**:
  ```js
  // Evenly distributes (adults + childrenWithBed) across roomCount rooms, max 5/room:
  const base = Math.floor(pax / rooms), rem = pax % rooms;
  return rem
    ? (base >= 5 ? { Quint: rooms } : { ...(rooms - rem ? { [ja[base]]: rooms - rem } : {}), [ja[base + 1]]: rem })
    : { [ja[Math.min(base, 5)]]: rooms };
  ```
- **Room Count Bounds (`Uo({ adults, children })`)**: `min = Math.max(1, Math.ceil((adults + children) / 5))`; `max = adults <= 1 ? 1 : (children > 0 ? Math.min(adults + children, adults) : adults)` (ensuring at least 1 adult per room when children are present!).
- **Children Room Split (`Ci(roomDistribution, childrenWithBed)`)**: Places children into the largest rooms first (descending capacity `Quint -> Quad -> Triple -> Double`), capping at `(capacity - 1)` children per room (`Single` gets `0`).
- **Duration Snap (`Wo(flight, row)`)**: Uses `Number(flight.package_days)` if present, else snaps `row.num_days` to the nearest of `[14, 21, 28]`!
- **Board-to-Search Price Drift Guard (`ie` in `Ko`)**: Clicking Book on any board card runs `POST /api/public-packages/search` with `flight_id` and compares `Math.round(live.prices[r].adult) !== Math.round(boardRow.prices[r])`. Any `>= PKR 1` difference halts checkout and renders the `"The price has changed"` interstitial!
- **PKR Display Rounding**: Everywhere across the app (`pt`, `nt`, `Cs`, `fo`, `Gs`), PKR amounts are formatted via `Math.round(Number(val) || 0).toLocaleString("en-PK")` (standard half-up rounding to integer PKR; fractional `.5`/`.12` values from backend SAR×ROE conversions are rounded to nearest rupee on display).

### 3.4 Customer Flyer / Poster Markup Formula (`Qe` in `UmrahPackagesPage-DnMlDaQp.js@52001, 203800`)
- Supports **Flat PKR** or **Percentage (`%`)** margin, PLUS optional **manual flight fare injection** (`add`, `addInfant`) for Land-Only (`Without Flight`) packages!
  ```js
  // Qe(basePrice, markupCfg, paxType = "adult")
  const extra = paxType === "infant" ? Number(cfg.addInfant ?? cfg.add ?? 0) : Number(cfg.add ?? 0);
  const sub   = basePrice + extra;
  const final = cfg.amount ? (cfg.mode === "percent" ? sub * (1 + cfg.amount / 100) : sub + cfg.amount) : sub;
  ```
- Pre-populates the flyer margin input with `Rx("umrah")`. For multi-stay lists (`t[0].share != null`) in flat mode, scales the flat margin by `t[0].share`. Posts compiled HTML (`1240px` sheet width, `A4` `@page { margin: 8mm }`) to `POST /api/flight-search/render-pdf` or `/render-image`.

---

## 4. Third-Party Services, Media Origins & Marketing Pixels

| Service / Origin | Portal(s) | Exact Identifiers & Evidence |
| :--- | :--- | :--- |
| **Meta Pixel** (`connect.facebook.net/en_US/fbevents.js`) | Both | `agent.saer.pk`: hardcoded `1035909589258654` (`m3`); `saer.pk`: `2812666925768581` (from `/api/marketing/pixels/public`). Tracks `PageView`, `InitiateCheckout`, `Purchase`, `SubmitApplication`, `CompleteRegistration`. |
| **TikTok Pixel** (`analytics.tiktok.com/i18n/pixel/events.js`) | Both | `agent.saer.pk`: hardcoded `DANEBMJC77U88MSNSFBG` (`g3`); `saer.pk`: `DBEL9MRC77UDVG5KNH00`. |
| **Google Ads / GA4** (`googletagmanager.com/gtag/js`) | Both | Shared Google Ads **`AW-18404707265`** (with 5 conversion labels across signup, search, fare, checkout, booking) + GA4 **`G-XPTLGBBYMF`** on `saer.pk`. |
| **Microsoft Clarity** (`scripts.clarity.ms`, `*.clarity.ms`) | `saer.pk` | Project ID **`zpni3umlmx`** (in `/api/marketing/pixels/public` & `saer.pk` CSP). |
| **OpenAI Attribution Pixel** (`bzr.openai.com`, `bzrcdn.openai.com`) | `saer.pk` | Pixel ID **`7b31877VSipCmtgX5gunDE`** + `oppref` query attribution param captured in `saer_signup_source`. |
| **PayFast Pakistan IPG** (`ipg1.apps.net.pk`, `ipguat.apps.net.pk`) | `saer.pk` | Permitted in `saer.pk` CSP `form-action` for B2C card/wallet checkout. |
| **Cloud / Analytics Endpoints in `saer.pk` CSP** | `saer.pk` | `k6-e4e4123be8e54363900a90353991ca93.ecs.us-west-1.on.aws` (AWS ECS) & `cvw425zxroht.cloud.run` (Google Cloud Run — likely server-side GTM / CAPI relay!). |
| **OpenStreetMap Tiles** (`tile.openstreetmap.org`) | `agent.saer.pk` | Rendered inside `HotelMap-D93jzGGt.js` via Leaflet. |
| **YouTube / Vimeo / Google Drive Embeds** | `agent.saer.pk` | Hotel videos (`img.youtube.com`, `youtube.com/embed`) & Agency Guides (`youtube-nocookie.com/embed`, `player.vimeo.com`, `drive.google.com/file/d/*/preview`). |
| **Airline Logo Origins** | `agent.saer.pk` | Primary: `https://api.saer.pk/uploads/airlines/{IATA}.png`; Legacy hardcoded fallback/map (`6` refs): **`https://trade.newchoudhary.com/flight/images/airlines/{EK,FZ,G9,PF,QR}.png`** + base prefix `https://trade.newchoudhary.com/flight/images/airlines/`! |
| **Error Monitoring (`Sentry`)** | Neither | **Zero Sentry SDK** present in either `agent.saer.pk` or `saer.pk` (regex false-positive was minified variable `brandsEntry`!). `saer.pk` uses its own first-party `POST /api/client-error`. |

---

## 5. Chrome DevTools Telemetry, Network Budget & Observed Quirks

### 5.1 Live Authenticated DevTools Capture (`agent.saer.pk/umrah-packages`)
- **Console Logs & Uncaught Page Errors**: **`0` console logs, `0` page errors** — remarkably clean production hygiene compared to TFC Tours and Rahimia!
- **Login-to-Board Network Waterfall (`31` total requests, `31/31` HTTP `200 OK`)**:
  - `agent.saer.pk` (`8` reqs): HTML + entry JS/CSS + lazy `UmrahPackagesPage`, `UmrahOrderForm`, `sliders-horizontal`, favicon.
  - `api.saer.pk` (`17` reqs): `registration/config` (`37 B`), `unified-login` (`3,095 B`), `pixels/public` (`587 B`), `agency-balance` (`15 B`), `agency-notices/my/all` (`926 B`), `schedule-alerts` (`13 B`), **`flight-board` (`2,638,163 B` / `2.64 MB` uncompressed JSON!)**, plus `10` airline PNG logos (`/uploads/airlines/{XY,SV,PK,PF,PA,FZ,9P,...}.png`).
  - Google Ads (`6` reqs): `www.google.com` (`4`), `googleads.g.doubleclick.net` (`1`), `www.google.com.pk` (`1`).
- **Heavy Unpaginated Payloads**:
  - `GET /api/public-packages/flight-board`: **`2.64 MB`** (`404` flights, summary `3` rows/flight, `40` hotels; triggers `1.42 MB` serialized write into `localStorage.umrahBoardCache` — approaching the ~5 MB browser `localStorage` quota!).
  - `GET /api/flights/agency?limit=1000&landing=0`: **`1.69 MB`** (`689` group tickets in a single unpaginated response).

### 5.2 Notable Frontend Bugs, Quirks & Engineering Findings
1. **Duplicate `localStorage` Caching vs Quota Risk**: Caching `1.42 MB` of `flight-board` JSON inside `localStorage.umrahBoardCache` (UTF-16 = ~`2.84 MB` of browser storage quota) risks silent `QuotaExceededError` (swallowed by `catch{}` in `q$`) if the board doubles in size during Ramadan/peak season.
2. **Double Initials Bug in Live Header DOM**: `devtools-forensics.json` captured rendered header text `"AL AL RAMLAH TRAVELS Agency Portal"` and `"ALAL RAMLAH TRAVELSView profile"` because the avatar computes `agency_name.substring(0, 2).toUpperCase()` (`"AL"`) directly adjacent to `"AL RAMLAH TRAVELS"`.
3. **Hardcoded IATA Alias Map (`dC` in `index-1MepNEm2.js@440200`) & Country Map (`uC`)**: Maps **`34`** Pakistani/Gulf city-alias keys to **`27`** distinct 3-letter IATA codes (`RAWALPINDI -> ISB`, `FAISALABAD -> LYP`, `MEDINA/MEDINAH/MADINA -> MED`) and **`48`** destination-alias keys to **`10`** country buckets (`Australia`, `Bahrain`, `Canada`, `KSA`, `Malaysia`, `Oman`, `Qatar`, `Turkey`, `UAE`, `UK`) for Group Ticket sector classification.
4. **Upstream Consolidator Provenance Confirmed in Frontend Assets**: Hardcoded references to `https://trade.newchoudhary.com/flight/images/airlines/*.png` corroborate the `nct-out-*` flight IDs observed in `flight-board.json` — proving SAER aggregates external B2B consolidator feeds (New Choudhary Travels, UpSky, etc.) behind `portal_<24hex>_*` prefixes (detailed further in [01-business-model-and-pricing.md](01-business-model-and-pricing.md) and [08-clone-blueprint-and-sync-mapping.md](08-clone-blueprint-and-sync-mapping.md)).
5. **150ms Hover Prefetch on Flight Cards (`UmrahPackagesPage@126126`)**: Simply hovering over a collapsed Umrah flight card for `150ms` fires `GET /api/public-packages/flight-board?flight=<id>` automatically in the background (deduplicated via in-flight map `vr`).
6. **`landing=1` vs `landing=0` Analytics Signal (`O8` @ `index-1MepNEm2.js@883267`)**: `landing=1` is sent ONLY when Group Tickets is the user's initial landing section before any tab switch (`fN("Group Tickets")`); subsequent tab navigations and refreshes send `landing=0`.
7. **GDS Supplier Default Fallback (`supplierCode || 2` vs `11`)**: `FlightResultsPage` and `BookingFlow` default `supplierCode` to `2` for flight validation/booking/detail, and to `11` for `validate-ancillary` (`BookingFlow@7494`), using `rawData`, `supplierSpecific`, `selectCredential`, `dealCode`, and `sealed` tokens characteristic of a multi-GDS/NDC aggregator backend.
