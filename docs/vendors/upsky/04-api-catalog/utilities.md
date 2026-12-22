# 04F — Portal Home, Crawler & Static Asset Endpoints

## 1. `GET /index.php`, `GET /contact-us.php` & Legacy Root Redirects

- **`GET /index.php` (Authenticated Agent Home)**:
  - **Auth**: Session (`302 → agent-login.php` when unauthenticated)
  - **Observed Live Response**: `200 OK`, `text/html; charset=UTF-8`, `71,556 B` (`~13.6 KB` br transfer size; `DOMContentLoaded: 3,024 ms`, `load: 6,095 ms`).
  - **Role**: Navigation launcher hub (`upsky-navbar` + hero quick-action pills); contains no dynamic inventory JSON/XHR calls.
- **`GET /contact-us.php` (Legacy Contact & Corporate Info Page)**:
  - **Observed Live Response**: `200 OK`, `44,641 B` HTML (`<title>Contact Us - Up Sky</title>`). Renders legacy `slimmenu` navigation, Kohinoor City Faisalabad office details, support phone/email, and newsletter `<form method="post">` (`email`).
- **`GET /my-bookings.php` (Legacy Root Bookings Shortcut)**:
  - **Observed Live Response**: `302 Found → /index.php` (linked inside `package/index.php` and `package/index-v2.php` headers; superseded by `/newusers/package-booking-full.php`).

---

## 2. Crawler & Discovery Files

| URL | Status | Size | Observed Behavior |
| :--- | :-: | :-: | :--- |
| `GET /robots.txt` | `404` | `546 B` | No `robots.txt` configured on Hostinger docroot. |
| `GET /sitemap.xml` | `200` | `71,556 B` | **Not valid XML** — server returns the HTML `index.php` document (`0` `<loc>` entries). |

---

## 3. First-Party Static Media & Asset Endpoints

All first-party static files are served directly from Hostinger `hws` with aggressive immutable caching (`Cache-Control: max-age=31536000`, `ETag`, `Last-Modified`, Brotli `br` for CSS/JS):

| Path Pattern | Content-Type | Observed Files / Usage |
| :--- | :--- | :--- |
| `/assets/assets-new/img/upsky-logo.png` | `image/png` | Brand logo (`29,274 B`, `Last-Modified: Sat, 05 Sep 2026`). |
| `/assets/img/airline-logo/<file>` | `image/jpeg` / `image/png` | Mapped via client JS `airlineLogos`: `"saudi arabian airlines": "saudia.jpeg"`, `"airblue": "air-blue.png"`, `"air sial": "air-sial.png"`, fallback `"default.png"` / `"default-img.png"`. |
| `/assets/img/mecca.webp` & `/assets/img/madina.webp` | `image/webp` | Generic Haramain thumbnails rendered on every `package2/index.php` hotel row (individual hotels do **not** have property-specific photos!). |
| `/assets/img/makkah-hero-cache.jpg` | `image/jpeg` | First-party Makkah hero background preset used by `package2/poster.php`. |
| `/images/favicon.ico` | `image/x-icon` | Site favicon across root & `package2/` pages. |
| `/assets/assets-new/vendor/*` | CSS/JS | Bootstrap, AOS, Bootstrap Icons, Boxicons, GLightbox, Remixicon, Swiper (used on `agent-login.php`). |
