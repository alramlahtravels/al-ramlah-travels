# 07 — 100% Multi-Chunk Static Bundle & Chrome DevTools Forensics

> **Evidence Basis**: 100% enumeration and offline decompilation of **every `.js`, `.css`, and `.json` chunk** across both `https://groups.tfctours.com/` (main `3.41 MB` JS + `240 KB` CSS + **all 4 lazy chunks**) and `https://groups.tfctours.com/admin-portal/` (main **`4.37 MB`** JS + `253 KB` CSS + **all 2 lazy chunks** + `290 KB` `cities.json`), plus sibling portal chunks (`agent.tfctours.com` jQuery scripts & `www.tfctours.com` 17 Next.js 16 Turbopack chunks) and Network/Console/Storage HAR telemetry.

---

## 1. Complete Static Chunk Manifest (`groups.tfctours.com` Agency + Admin SPAs)

| Surface | Asset Path | Exact Size | Role & Decompiled Contents |
| :--- | :--- | :---: | :--- |
| **Agency SPA** (`/`) | `/assets/index-B5Df6QDt.js` | `3,408,287 B` (`3.41 MB`) | Monolithic React 19 + React Router v6 entry bundle: `82` `axiosInstance` occurrences (`81` unique endpoints including lazy `je.get("/bank")` + `fetch` NDJSON + `window.open` PDF), 74 route/query patterns, 16 `SubAgent` permissions, `jsPDF` + `html2canvas`, `react-date-range`, `B2C_BOOKING_LOCK_KEY = "almamorah_b2c_booking_submitted"` (**Al-Mamorah codebase lineage!**). |
| **Agency SPA** | `/assets/index-4A_3hy1N.css` | `240,296 B` (`240 KB`) | Tailwind CSS v4 stylesheet + Crimson/Cream theme variables (`#B91C1C`, `#7F1D1D`, `#fdf0d5`). |
| **Agency Lazy Chunk 1** | `/assets/passportOcr-BINgqHvD.js` | `39,857 B` (`39.9 KB`) | **100% On-Device Tesseract.js v7.0.0 Passport OCR & ICAO TD3 MRZ Engine** (`scanPassportImage`, `MIN_FILL_CONFIDENCE = 60`, `HIGH_CONFIDENCE = 85`). Zero backend API calls — spawns worker from `https://cdn.jsdelivr.net/npm/tesseract.js@v7.0.0/dist/worker.min.js`! |
| **Agency Lazy Chunk 2** | `/assets/flightQuotationPDF-DDEcfqc1.js` | `13,713 B` (`13.7 KB`) | **Client-Side Multi-Option Quotation PDF Generator** (`createFlightQuotation`): builds branded `Flight-Quotation-TFC-<base36>.pdf`, `Group-Ticket-Quotation-TFC-*.pdf`, and `Umrah-Package-Quotation-TFC-*.pdf` using `jsPDF` + `jspdf-autotable` and 600px downscaled canvas airline/agency logos (zero API calls). |
| **Agency Lazy Chunk 3** | `/assets/index.es-liV1JvA-.js` | `158,354 B` (`158 KB`) | **`canvg` ES module** (SVG-to-HTML5 Canvas renderer, dynamically preloaded by `jsPDF`). |
| **Agency Lazy Chunk 4** | `/assets/purify.es-DrLDRNlj.js` | `21,841 B` (`21.8 KB`) | **`DOMPurify` ES module** (HTML sanitizer dynamically preloaded by `jsPDF.html()`). |
| **Admin SPA** (`/admin-portal/`) | `/admin-portal/assets/index-CkmpUoJf.js` | **`4,363,443 B` (`4.37 MB`)** | Monolithic React 19 **TailAdmin (`PimjoHQ`)** back-office bundle (`Last-Modified: Fri, 11 Dec 2026`): `$e` Axios client (`183` call sites → `144` unique `/api/*` endpoints, **`111` Admin-only**), 65 routes (51 functional + 14 demo/fallback), **56 Admin permission keys**, 30-min idle auto-logout, 2,000-agency cap, `/api-groups` 3-scope `PricingRule` UI, Umrah `supplier-margin`/`package-margin` UI, and IATI `ZIP_VOUCHER_PRECHECK` ticketing desk. |
| **Admin SPA** | `/admin-portal/assets/index-ZJeMDw-1.css` | `253,260 B` (`253 KB`) | TailAdmin Tailwind CSS v4 stylesheet (with dark-mode classes `dark:bg-gray-900`). |
| **Admin Lazy Chunks (2)** | `/admin-portal/assets/index.es-QA7xaQME.js` & `purify.es-BwoZCkIS.js` | `159,161 B` & `22,028 B` | Admin-bundle copies of `canvg` and `DOMPurify` for `jsPDF` exports. |
| **Admin Static Data** | `/admin-portal/data/cities.json` | `290,056 B` (`290 KB`) | Static JSON catalog of **465 global airports** (`airportCode`, `cityEn`, `countryISO`, `latitude`, `longitude`, `regionName`). |

---

## 2. Deep Dive: Lazy Chunk `passportOcr-BINgqHvD.js` (Tesseract.js v7.0.0 Pipeline)

Pass-2 decompilation of `passportOcr-BINgqHvD.js` reveals a sophisticated, zero-server-upload browser computer-vision pipeline invoked by `PassportScanner` (`MAX_FILE_BYTES = 15 MB`):
1. **Multi-Crop Image Preprocessing**: Downscales uploaded passport photo onto offscreen `<canvas>`, applies grayscale + **Otsu adaptive binarization thresholding**, and extracts multiple horizontal bottom-band crops for the 2-line 44-char ICAO TD3 Machine Readable Zone (`<<<`) plus a visual inspection zone crop.
2. **Tesseract.js v7.0.0 Worker**: Dynamically loads `tesseract.js@v7.0.0` worker from jsDelivr CDN (`OEM.LSTM_ONLY`) with an uppercase + `<` + `0-9` character whitelist on MRZ bands.
3. **ICAO `[7, 3, 1]` Mod-10 Check-Digit Verification & Single-Char Repair**: Validates all 4 ICAO check digits (`passport`, `birth`, `expiry`, `composite`) and attempts single-character OCR confusion substitutions (`O↔0`, `I↔1`, `B↔8`, `S↔5`, `G↔6`, `Z↔2`) to repair 1-char misreads until check digits pass (`confidence: 99` when verified vs `30` when failed).
4. **Visual-Zone Cross-Check & Nationality Heuristics**: Compares MRZ `surName`/`givenName` (which lack ICAO check digits) against full-page visual OCR tokens via Levenshtein similarity (boosting confidence to `92–95`, or flagging damaged names at `45`), maps 115 ISO-3166 Alpha-3 codes (`ALPHA3_TO_ALPHA2`), and even includes a country-specific issue-date derivation heuristic (e.g., 5-year vs 10-year validity calculation when `issuingDate` is not printed or readable, scored `60` vs `80`).

---

## 3. Media Hosting, Third-Party CDNs & DevTools Telemetry

- **7 External Media/Script Origins**: Same-origin `/assets/*` (including unoptimized **3.41 MB** `footerbg1-BW_-h3gP.jpg`), **Cloudinary** (`res.cloudinary.com/dpzqadrxs/...`), **Wway.io** (`img.wway.io/pics/root/${IATA}@png`), **jsDelivr** (`tesseract.js@v7.0.0`), **cdnjs** (`pdfobject/2.1.1`), **Tawk.to** (`embed.tawk.to/692287f803014c195ddddaef/1jane69dv`), and **direct competitor B2B hotlinks** (`mcttravels.com`, `alhaidertravel.pk`, `amaarshoaibtoursportal.com`, `upsky.pk`, `api.skypass.pk`, `matchlesstravels.com`)!
- **Heavy Unpaginated Payloads**: `GET /api/umrahpackages/` (`1.22 MB`), `POST /api/flight-search/search` (`960.4 KB` for 249 `LHE -> JED` offers), `GET /api/zip-accounts/accounts/categorized` (`886.5 KB`), `GET /api/sector/getUnifiedGroups` (`618.5 KB`), `GET /api/sector/public/groups?stream=true` (`567.8 KB`), `/admin-portal/data/cities.json` (`290.1 KB`), `GET /api/hotels/all` (`101.2 KB`).

---

## 4. Complete Catalog of 9 Verified Live Frontend & Backend Bugs

1. **Live `500 CastError` Crash on `upsky_*` Umrah Booking Details (`index-B5Df6QDt.js` offset `2,726,950`)**: `UmrahBooking` skips `GET /api/umrahpackages/:id` for `["travel-network", "ecrm"]` but **forgot `"upsky"`**, causing Mongoose (`umrahPackagemodel`) to throw a live `HTTP 500 CastError` whenever an `upsky` package ID (`upsky_725_1828`) is queried!
2. **Inverted Public vs B2B Group Ticket Pricing (`-PKR 1,000`)**: Unauthenticated `/groups` streams identical `price` values (`priceDiffCount: 0` across 357 rows) as `/dashboard/groups`, then skips `/api/sector/getMargin` (`+PKR 1,000`), showing retail visitors lower fares than logged-in B2B agencies!
3. **Dead Endpoint Spam (`404` on `GET /api/group-margin/all`)**: Called on every `/dashboard/groups` visit and recorded as a `404` failure in `/api/activity-logs`.
4. **Mislabeled Filter Tab**: `"Kuwait (KWI)"` pill filters `OMAN ONE WAY GROUP` (`Mascat Groups`).
5. **Margin Waterfall Asymmetry**: `AllGroupsPackages` evaluates 4 client tiers while `BookingForm` omits Tier 2 (`/api/group-margin/all`).
6. **Corrupted Airport Coordinates in MongoDB**: Live `POST /api/flight-search/airports` (`search: "LHE"`) returns `latitude: 5, longitude: 31.521564` (Lahore's latitude stored in `longitude` and truncated to `5` in `latitude`!).
7. **Corrupted Upstream Return Dates & Visa Cost Typos**: 2 of 47 live UpSky unified group rows have `arv_date < dept_date` (`2026-12-13` < `2026-12-24`); `/api/ummrah-visa` has `childVisaCost: 450000` (10× typo vs `50000` selling).
8. **Legacy Timezone Off-by-One Workaround (`parseHotelDate`)**: Calculator records lacking `dateFormatVersion: "local"` have `+1 day` added client-side to patch an old UTC/PKT bug.
9. **Non-Bookmarkable `location.state` Checkout Screens & Leftover TailAdmin Rickroll**: Reloading `/dashboard/pkg-detail`, `/dashboard/book-umrah`, or `/dashboard/booking` breaks the page; `/admin-portal/videos` ships PimjoHQ's demo Rickroll (`dQw4w9WgXcQ`).
