# 04E — Public Pages, Sister Domain (`travelnetwork.pk`) & Defunct Fern Docs Catalog

> **Domain Scope**: **30** unique `METHOD + path` contracts (**25** live-verified via **27** HTTP calls + **5** statically extracted) spanning all three external ecosystems tied to Travel Network & Tours (Faisalabad):
> 1. **`https://travelsnetwork.pk`** (`11` contracts: `10` live + `1` static) — Public/unauthenticated root, Lorem Ipsum placeholder pages, broken ThemeWild contact form, and `404` SEO files.
> 2. **`https://travelnetwork.pk`** (`15` contracts: `11` live across `13` calls + `4` static) — Sister corporate domain (Cloudflare, Laravel `travel_network_tours_session`, separate auth DB) hosting 4 stale static tour packages and linking to Fern API docs.
> 3. **`https://travel-network.docs.buildwithfern.com`** (`4` contracts: `4` live `404`) — Unpublished/unclaimed Fern API documentation subdomain (`"This domain can be yours"`).
>
> **Static Asset Bundles Captured (`13` Additional `200 OK` GETs on `travelsnetwork.pk`)**: `8` Ynex JS files (`crm-dashboard.js` `17.2 KB`, `custom-switcher.min.js` `47.7 KB`, `custom.js` `17.6 KB`, `datatables.js` `3.5 KB`, `defaultmenu.min.js` `46.7 KB`, `main.js` `10.8 KB`, `select2.js` `6.6 KB`, `sticky.js` `0.4 KB`) and `5` CSS files (`style.css` `1,038.2 KB`, `styles.min.css` `685.4 KB`, `app.css` `85.6 KB`, `result.css` `22.5 KB`, `footer.css` `9.1 KB`). Static scan confirmed **0** custom API routes inside any external JS bundle.

---

## 1. `travelsnetwork.pk` Public, Placeholder & SEO Routes (11 Contracts)

| # | Method | Path | Status / Mode | Latency | Size | Forensic Evidence & Content Audit |
| :-: | :---: | :--- | :---: | ---: | ---: | :--- |
| 1 | `GET` | `/` | **302 Live** | `538 ms` | `394 B` | Immediately redirects unauthenticated visitors to `https://travelsnetwork.pk/Agent/login`. |
| 2 | `GET` | `/groups` | **200 Live** | `772 ms` | `22,091 B` | **CRITICAL NEGATIVE PROOF**: Title `Groups`, heading `Group Tickets`, body is 100% literal Latin **Lorem Ipsum** (*"Sed ac sollicitudin ipsum. Vivamus vulputate..."*). **Zero group tickets inventory.** |
| 3 | `GET` | `/flights` | **200 Live** | `535 ms` | `22,095 B` | Identical 22 KB Lorem Ipsum boilerplate (`Flight Tickets`). |
| 4 | `GET` | `/hotels` | **200 Live** | `550 ms` | `22,084 B` | Identical 22 KB Lorem Ipsum boilerplate (`Hotels`). |
| 5 | `GET` | `/visa` | **200 Live** | `579 ms` | `22,076 B` | Identical 22 KB Lorem Ipsum boilerplate (`Visa`). |
| 6 | `GET` | `/aboutUs` | **200 Live** | `756 ms` | `26,862 B` | Unedited ThemeWild Tavelo template (`"30+ Years Of Experience"`, `"We Are The World Best Travel Booking Agency Company"`, Lorem Ipsum, broken relative links `about.html` & `contact.html`). |
| 7 | `GET` | `/ourTeam` | **200 Live** | `761 ms` | `22,098 B` | Identical 22 KB Lorem Ipsum stub — developer forgot to change heading from `"Flight Tickets"`! |
| 8 | `GET` | `/contactUs` | **200 Live** | `744 ms` | `23,936 B` | Unedited ThemeWild Tavelo template displaying `"25/B Milford, New York, USA"`, `"+2 123 4565 789"`, and `"Mon - Sat (10.00AM - 05.30PM)"`. Topbar shows real support phone `03116667424` and `booking@travelsnetwork.pk`. |
| 9 | `POST` | `https://live.themewild.com/tavelo/assets/php/contact.php` | **Static** | — | — | Hardcoded `#contact-form` action on `/contactUs` (`name`, `email`, `subject`, `message`) — submits visitor inquiries directly to the third-party template vendor's demo server! |
| 10 | `GET` | `/robots.txt` | **404 Live** | `534 ms` | `2,848 B` | Missing `robots.txt`; serves an HTTrack-mirrored Spruko Ynex `401-error.html` page (mirrored `Tue, 14 Apr 2026 01:28:46 GMT`) titled `Error 404`. |
| 11 | `GET` | `/sitemap.xml` | **404 Live** | `538 ms` | `2,848 B` | Missing `sitemap.xml`; serves the exact same `2,848 B` HTTrack Ynex `Error 404` HTML. |

---

## 2. Sister Domain `travelnetwork.pk` Legacy Portal (15 Contracts)

> **Infrastructure Fingerprint**: Proxied via **Cloudflare** (`server: cloudflare`, `cf-cache-status: DYNAMIC`, `cf-ray: *-MCT`, HTTP/3 `alt-svc: h3=":443"`), running a **separate Laravel installation** with cookie **`travel_network_tours_session`** (`HttpOnly; SameSite=Lax; Max-Age=7200` — notably missing the `Secure` attribute!).
> **Same Legal Entity Proof**: Header/footer display **`Travel Network & Tours`**, **`Faisalabad, Punjab, Pakistan`**, **`041-262710/2/3`** (matching `travelsnetwork.pk`'s `0412627103,4` landline and `TRAVEL NETWORK & TOURS` Faisalabad bank accounts), `Mon - Sat 10.00 - 18.00, Sunday CLOSED`, and footer `"API Docs"` linking directly to `https://travel-network.docs.buildwithfern.com`.

| # | Method | Path (`https://travelnetwork.pk...`) | Status / Mode | Latency | Size | Forensic Evidence & Notes |
| :-: | :---: | :--- | :---: | ---: | ---: | :--- |
| 12 | `GET` | `/` | **200 Live** | `419 ms` | `18,822 B` | Corporate landing page promoting Flights, Hotel Booking (*"50,000 hotels worldwide"*), Amazing Tours, Visa, Umrah & Hajj. Sets `travel_network_tours_session` (`7200s`). |
| 13 | `GET` | `/packages` | **200 Live** | `1,114 ms` | `21,591 B` | Displays **4 stale static tour cards** (`UMRAH PACKAGE 1` `21 DYAS` `PKR 110,000`, `UMRAH 2022` `21 DAYS` `PKR 210,000`, `Turkey 3 Days` with copy-pasted Makkah/Madinah Umrah text `PKR 250,000`, `Austria 5 Days` `"asdasdasd"` `PKR 350,000`). Zero dynamic search or booking engine. |
| 14 | `GET` | `/login` | **200 Live (`3×`)** | `373–1,030 ms` | `7,192–7,716 B` | Separate Laravel login form (`_token`, `email`, `password`, `remember`). Links to `/password/reset` and `/register`. |
| 15 | `POST` | `/login` | **302 Live** | `894 ms` | `733 B` | **SEPARATE AUTH DB PROOF**: Single coordinator-approved login test with `travelsnetwork.pk` credentials redirected `302 -> /login` (`7,716 B`) with validation error **`"These credentials do not match our records."`** (`0` retries). |
| 16 | `GET` | `/register` | **200 Live** | `307 ms` | `9,426 B` | Self-service B2B agency signup form (`Agency Name`, `Mobile Number*`, `City*`, `Email Address*`, `Password*`, `Re-Password*`). |
| 17 | `POST` | `/register` | **Static** | — | — | Form action (`_token`, `name`, `mobile_no`, `city`, `email`, `password`, `password_confirmation`) — **NEVER CALLED**. |
| 18 | `GET` | `/password/reset` | **Static** | — | — | Standard Laravel password reset link embedded on `/login`. |
| 19 | `GET` | `/about` | **200 Live** | `433 ms` | `17,602 B` | Corporate intro plus unedited template team cards (`anika mollik`, `jon smith`, `kolince jon` — all titled `"Chief CEO Officer"`). |
| 20 | `GET` | `/contact` | **200 Live** | `657 ms` | `15,438 B` | Displays `Faisalabad, Punjab, Pakistan`, `041-262710/2/3`, Cloudflare-obfuscated email `travel.network@hotmail.com`, and a contact form. |
| 21 | `POST` | `/contact` | **Static** | — | — | Self-posting form (`action=""`, `method="post"`: `name`, `email`, `subject`, `message` — missing `_token` hidden input!) — **NEVER CALLED**. |
| 22 | `GET` | `/gallery` | **200 Live** | `558 ms` | `16,040 B` | Displays `3` static images under `/storage/gallery/` (`1795703739.jpeg`, `1795703765.jpeg`, `1796985657.png` + thumbnails). |
| 23 | `GET` | `/js/main.js` | **200 Live** | `340 ms` | `5,896 B` | Theme UI helper (Slick sliders, waypoints, scroll-up); **0** API endpoints. |
| 24 | `GET` | `/robots.txt` | **200 Live** | `479 ms` | `24 B` | Verbatim: `User-agent: *` / `Disallow:` (open crawl). |
| 25 | `GET` | `/sitemap.xml` | **404 Live** | `409 ms` | `8,259 B` | Standard Laravel `Not Found` page. |
| 26 | `GET` | `/cdn-cgi/l/email-protection` | **Static** | — | — | Cloudflare email obfuscation endpoint (`#3f4b4d5e495a...` XOR `0x3f` -> `travel.network@hotmail.com`). |

---

## 3. Defunct Fern API Documentation Domain (4 Contracts — `100% HTTP 404`)

> **Discovery Provenance**: Linked globally in the footer of every `travelnetwork.pk` page (`<a href="https://travel-network.docs.buildwithfern.com">API Docs</a>`).
> **Response Headers**: `server: cloudflare`, `cf-ray: *-SIN`, `strict-transport-security: max-age=63072000; includeSubDomains; preload`, `x-content-type-options: nosniff`, `x-robots-tag: noindex, nofollow`, `set-cookie: __cf_bm=<REDACTED>`.

| # | Method | URL | Status | Latency | Size | Response Body Proof |
| :-: | :---: | :--- | :---: | ---: | ---: | :--- |
| 27 | `GET` | `https://travel-network.docs.buildwithfern.com/` | **`404`** | `1,967 ms` | `2,028 B` | `<title>This domain can be yours</title>` (Fern unclaimed/unpublished docs placeholder linking to `dashboard.buildwithfern.com/sign-up`). |
| 28 | `GET` | `https://travel-network.docs.buildwithfern.com/sitemap.xml` | **`404`** | `1,094 ms` | `2,028 B` | Identical `2,028 B` unclaimed-domain HTML 404. |
| 29 | `GET` | `https://travel-network.docs.buildwithfern.com/llms.txt` | **`404`** | `1,071 ms` | `2,028 B` | Identical `2,028 B` unclaimed-domain HTML 404. |
| 30 | `GET` | `https://travel-network.docs.buildwithfern.com/llms-full.txt` | **`404`** | `1,124 ms` | `2,028 B` | Identical `2,028 B` unclaimed-domain HTML 404. |
