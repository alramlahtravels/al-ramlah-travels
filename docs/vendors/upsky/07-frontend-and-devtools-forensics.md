# 07 — Frontend Architecture & Chrome DevTools Forensics

## 1. Hosting, Transport & Caching Fingerprint

| Layer | Observed Value | Evidence |
| :--- | :--- | :--- |
| **Web Server / Edge** | Hostinger Web Server (`Server: hws`, `Platform: hostinger`) | Present on 100% of `upsky.pk` responses |
| **HTTP Protocol** | HTTP/2 + HTTP/3 advertised (`alt-svc: h3=":443"; ma=86400`) | All responses |
| **Compression** | Brotli (`content-encoding: br`) with `Vary: Accept-Encoding` | HTML, CSS, JS, AJAX |
| **Dynamic PHP Caching** | `cache-control: no-store, no-cache, must-revalidate`, `pragma: no-cache`, `expires: Thu, 19 Nov 1981 08:52:00 GMT` | Default PHP `session.cache_limiter = nocache` |
| **Static Asset Caching** | `cache-control: max-age=31536000` (1 year), weak/strong `ETag`, `Last-Modified: Sat, 05 Sep 2026` | First-party `/assets/*` CSS, JS, images |
| **Backend Processing Time** | `x-processing-time: 0.006s – 0.014s` (fast PHP pages & empty regional tabs) vs **`3.071s – 3.370s`** (`ajax-groups-new.php` on `db_type=Umrah` / `groups=all`) | Server-side upstream ticket aggregation timeout/failure (`tn_type`, `fam_type`, `api_type=amaar` with expired partner token) |

---

## 2. Frontend Technology Stack (Layered Across 4 Portal Generations)

UpSky is a **zero-bundler, server-rendered PHP monolith** with **unminified inline JavaScript** directly inside `.php` templates (up to 68.7 KB of inline JS per page!). Because modules were added over several years, **multiple conflicting library versions coexist across pages**:

| Layer / Page Family | CSS Framework & Icons | JS Libraries | Inline JS Footprint |
| :--- | :--- | :--- | ---: |
| **`agent-login.php`** | Bootstrap (local `assets-new`), AOS, GLightbox, Swiper, Boxicons, Remixicon, Font Awesome 6.2.0, Google Fonts (`Open Sans`, `Montserrat`, `Poppins`, `Playfair Display`, `DM Sans`) | jQuery, Bootstrap, AOS, Google Maps Embed | Medium |
| **`index.php` (Dashboard)** | Bootstrap `5.3.3` (jsDelivr), Font Awesome `6.5.1` (cdnjs), Google Fonts (`Cormorant Garamond`, `Playfair Display`, `DM Sans`) | Bootstrap `5.3.3` bundle | `2.2 KB` |
| **`all-departure-umrah.php` & `groups-by-filter-new.php`** | Legacy Bootstrap + custom inline styles | jQuery, jQuery UI Datepicker, Select2 | `56.0 KB` (V1) / `68.7 KB` (V2) |
| **`package2/index.php` & `confirm-package-old.php`** | Custom CSS variables + Tabler Icons (`@tabler/icons-webfont@latest` via jsDelivr) + Font Awesome | Vanilla ES6 JS (filters/markup/layout) + dynamic CDN-loaded **`html-to-image@1.11.11`** with **`html2canvas@1.4.1`** fallback + **SweetAlert2** (`Swal.fire`) + Select2 | `31.8 KB` (`index.php`), `~18 KB` (`confirm-package-old.php`) |
| **`package2/poster.php`** | Custom CSS variables (`--navy`, `--orange`, `--hh`, `--rad`, `--tfs`, `--rpad`) + Tabler Icons + Google Fonts (`Inter`, `Poppins`, `Playfair Display`) | Vanilla ES6 IIFE + **`html-to-image@1.11.11`** + custom `getFontCSS()` base64 Latin `@font-face` inliner + `setPointerCapture` drag stickers + `ResizeObserver` | `~21.5 KB` |
| **`package/index-v2.php`** | Custom inline CSS | Vanilla JS + custom HTML5 `<canvas>` 2D poster renderer (`840×1010 @2x`) | `30.9 KB` |
| **`umrah_calculator.php`** | Legacy Bootstrap + jQuery UI + LightSlider | **3 conflicting jQuery builds loaded on one page** (`jquery-3.5.1`, `jquery-3.1.0`, `jquery-1.12.4`) + jQuery UI Datepicker + Select2 + LightSlider | `31.4 KB` |
| **`newusers/*.php`** | Journey Online AdminLTE Theme (Bootstrap + custom `upsky-table`) | jQuery + **DataTables** (`dataTable no-footer`); `package-booking-full.php` inexplicably loads unused **`CesiumJS 1.78`** (3D WebGL globe engine!) + **`FlipClock.js`** | `1–8` inline scripts/page |

---

## 3. Chrome DevTools Network, Console & Error Forensics

### 3.1 Console Errors & Broken Third-Party Hotlinks (Observed on BOTH Login & Dashboard)

Every load of `agent-login.php` and `index.php` produces **2 deterministic network/console errors** from broken third-party wallpaper hotlinks:
1. `GET https://c1.wallpaperflare.com/preview/258/515/614/lahore-lahore-city-lhr-lahore-pakistan.jpg` → **`net::ERR_BLOCKED_BY_RESPONSE.NotSameOrigin`** (hotlink blocked by `Cross-Origin-Resource-Policy: same-origin`).
2. `GET https://w0.peakpx.com/wallpaper/823/785/HD-wallpaper-clock-tower-art-beautiful-faisalabad-landmark-landscape-monument-pakistan-punjab.jpg` → **`net::ERR_NAME_NOT_RESOLVED`** (dead domain).
3. Plus debug noise from Google Maps embed: `"Search endpoint requested!"` (`maps.gstatic.com/maps-api-v3/embed/js/67/5c/init_embed.js:303`).
4. Zero uncaught `pageerror` exceptions observed on initial page loads.

### 3.2 Complete Third-Party Host Inventory (17 Live External Origins + 2 Commented Sister Portals)

- **CDNs**: `cdn.jsdelivr.net`, `cdnjs.cloudflare.com`, `code.jquery.com`, `ajax.googleapis.com`, `fonts.googleapis.com`, `fonts.gstatic.com`, `cesium.com` (`CesiumJS 1.78` on `newusers/package-booking-full.php`)
- **Maps**: `www.google.com`, `maps.googleapis.com`, `maps.gstatic.com`
- **External Media / Hotlinked Stock & Competitor Assets**:
  - `images.pexels.com` *(sets 3rd-party Cloudflare cookies `__cf_bm` & `_cfuvid`!)*
  - `images.unsplash.com`
  - `ak-d.tripcdn.com` *(Trip.com CDN hotlink!)*
  - `images.trvl-media.com` *(Expedia CDN hotlinked in `package2/poster.php` `"Makkah 2"` hero preset)*
  - `t4.ftcdn.net` *(Adobe Stock watermarked preview hotlinked in `package2/poster.php` `"Madinah"` hero preset)*
  - `wallpapercave.com` *(CSS mobile hero fallback `wp6735625.jpg`)*
  - **`flywingsagent.com`** *(Another Pakistani B2B travel portal hotlinked directly by `upsky.pk`!)*
  - Commented HTML links to Journey Online sister portals **`agent1.pk`** and **`flypakistan.pk`** inside legacy headers/footers.
- **Analytics**: Google Analytics 4 (`G-NTPV70YV4M`) is present in `agent-login.php` **but commented out** — zero live telemetry beacons fire.

---

## 4. Performance & Payload Size Forensics

| Page | Uncompressed HTML | Key Bottleneck / Observation |
| :--- | ---: | :--- |
| `/index.php` | `~71 KB` (`13.6 KB` br) | `TTFB: 690 ms`, `DOMContentLoaded: 3,024 ms`, `Load: 6,095 ms` (stalled by broken third-party images & Maps iframe). |
| `/package2/index.php` | **`1,510.3 KB` (1.51 MB!)** | Zero pagination or lazy loading: all 123 cards + 299 `.api-detail-tr` hotel-combo blocks + **`1,196`** booking cells (`299 × 4`) ship in one synchronous HTML document! |
| `/all-departure-umrah.php` | **`722.3 KB`** | Duplicates all 46 flights twice in the DOM (desktop + mobile markup = 92 buttons). |
| `/ajax-groups-new.php` (Umrah / `groups=all`) | **`298.4 KB`** | Server-side PHP takes **`3,071–3,370 ms`** (`x-processing-time: 3.071` / `3.370`) waiting on failing upstream aggregator calls vs `6–14 ms` (`54.1 KB`) on empty regional tabs. |
| `/package2/confirm-package-old.php` | `114.9–117.2 KB` | Bloated by **`141–165` hidden economic `<input>` elements** (`90–102` distinct field names) and inline CSS/JS. |
| `/newusers/*.php` | `10.5 – 37.4 KB` | Lightweight server-rendered DataTables pages. |

---

## 5. White-Label Template DNA & Developer Artifacts

Forensic inspection of HTML titles, comments, and scripts unambiguously proves UpSky runs a customized deployment of **Journey Online** (`journeyonline.pk`, *Accounting World Software*):
- **Cross-Client Residual Titles**:
  - `newusers/change-password.php` & `newusers/view_received.php` → `"Kahror Pacca Travels Pakistan"`
  - `newusers/all-hotelbooking.php` & `newusers/all-visabooking.php` → `"Fly-Etimad"`
  - `madina-hotels-rates.php` → `"MADINA Hotel Rates for Umrah package 2022 Pakistan - UPSKY"`
  - `newusers/ledpdf.php` → `"Account Details at Accounting World Software by JourneyOnline"`
  - `package2/poster.php` → `"Powered by JO"`
- **Developer Comments in Roman Urdu**: `confirm-package-old.php` contains live Roman Urdu comments (`// confirm ho chuka, submit hone do`, `// Sirf naye rows add karo, purane data ko chhedo mat`, `// shared/quad: purana wala free logic`, `// 👈 yeh naya line add karo`).
- **Asset Hotlinking**: `package/index.php` still references insecure `http://upsky.pk/assets/assets-new/img/upsky-logo.png`, and `agent-login.php` / `index.php` hotlink assets from `flywingsagent.com`.
