# 04 — SkyPass Complete API Catalog Master Index (`skypass.pk` + Separate `skypassair.com`)

> **Primary B2B Portal Origin**: `https://skypass.pk` (**SKY PASS TRAVEL AND TOURS PVT LTD**, Blue Area, Islamabad; Laravel PHP Blade SSR behind **Sucuri/Cloudproxy** `x-sucuri-id: 18012`, HTTP/3 `alt-svc: h3=":443"`, Brotli, `skypass_travel_tours_session` + `XSRF-TOKEN` cookies **missing `Secure` flag** over HTTPS).
> **Separate Public Entity Checked (`GET`-Only)**: `https://www.skypassair.com` (**Skypass Air Travels**, Batkhela KP, `0932-411653`, `bookings@skypassair.com`, built by **Cubix Solution** on Hostinger `hcdn` / `hpanel`, PHP `8.3.38`, `b2_session` with `Secure` flag, `/Agent/login`) — **100% confirmed unrelated business entity** with zero shared database, session, or inventory with `skypass.pk`.
> **Reconciled Coverage**: **61 unique first-party `METHOD + host + path` page/API contracts** across **5 domain catalog files** (**38 live-verified** across **`50`** read-only/login paced requests + **`15`** static JS/CSS bundle fetches = **`65` total live HTTP requests** logged verbatim in `request-log.jsonl`, zero bookings/holds/mutations/retries/WAF blocks + **23 statically extracted** from HTML `<form>` elements, `<a href>` links, inline `<script>` AJAX handlers, and `302 Location` headers across all captures).
> **Critical Architectural Findings**:
> 1. **Zero API Routes Inside External JS Bundles**: All **15** captured first-party CSS/JS bundles (`captures/bundles/*`, `1,241,888 B` total) contain **`0` API route references** (`apiRouteHints: []` in `capture-index.json`). Every AJAX call (`filter-groups`, `check-seats-available`, `release-seats`, `cancel_booking`, `get_agent_payment_form`, `booking_details/<id>`, `count-notification`, `get-notification`, `update-notification-view`) lives inside Blade-rendered inline `<script>` blocks.
> 2. **Dual-Engine Split Architecture**: `skypass.pk` splits post-login navigation at `/agent-dashboard` into two isolated sub-applications with distinct sidebars: **Engine A (Group Tickets)** (`236` unique flights, MySQL integer `ticket_id` === SAER `portal_6a47f3cfcb7e30814815e0c8` `group_id`, encrypted booking URLs, `open_seats_slot` soft holds) and **Engine B (Umrah Group Packages API)** (`20.95 MB` single-GET SSR page rendering `195` departure cards × `15` hotel tiers = `2,925` rows via an upstream **Arch Tech eTravel CRM** UUIDv4 `group_oid`/`package_oid` bridge + `dompdf 2.0.3` `UP-*` flyers).
> 3. **100% Count Parity Guarantee**: Every single one of the **61** unique page/API contracts has exactly **1 dedicated row** in Section 2 below, and all 5 domain files sum identically (`12 + 7 + 9 + 13 + 20 = 61` total; `8 + 3 + 7 + 9 + 11 = 38` live-verified; `4 + 4 + 2 + 4 + 9 = 23` static-only; `9 + 13 + 8 + 9 + 11 = 50` live page/API HTTP calls + `15` static bundle fetches = **`65` total live HTTP requests**).

---

## 1. Domain Catalog Summary

| Domain File | Total Contracts | Live Verified | Static Only | Live HTTP Calls | Primary Functional Scope |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **[auth-and-agent.md](./auth-and-agent.md)** | **12** | **8** | **4** | **9** | Laravel session auth (`GET/POST /login`, 0 CAPTCHA/2FA), agency registration (`GET/POST /register`, 10 fields), `/forgot-password` & auth `302 -> /dashboard`, dual-card `/agent-dashboard`, `/logout`, and agent notifications (`/notification_agent`, `count-notification`, `get-notification`, `update-notification-view`). |
| **[group-tickets.md](./group-tickets.md)** | **7** | **3** | **4** | **13** | **ENGINE A (SAER `portal_6a47f3cfcb7e30814815e0c8` ORIGIN)**: `/agents/book-group-tickets` (`900.7 KB`, `237` initial rows), `POST /agents/filter-groups` across all `7` categories (`238` raw / `236` unique flights), `booking-details/<encryptedId>` (`ticket_id`, `var av`, `open_seats_slot`, commented `childPriceInput`/`infantsPriceInput`), `check-seats-available` (`2*qty` min hold), `release-seats`, `submit-ticket-booking`, and `/agents/search-tickets`. |
| **[umrah-packages-api.md](./umrah-packages-api.md)** | **9** | **7** | **2** | **8** | **ENGINE B (ARCH TECH eTRAVEL CRM BRIDGE)**: `/agents/book-umrah-packages-api` (`20.95 MB`, `195` cards × `15` tiers = `2,925` rows, `6,776` seats), `book-umrah-packages-api-bookings`, `makkah-hotels` (`6` cards, misfiled Madinah hotel!), `madinah-hotels` (`3` cards), `bank_details?type=umrah` (`0` banks), `GET/POST booking-details/<tier>/<package_oid>/<group_oid>/<total_seats>`, single-group `dompdf 2.0.3` `/group/<group_oid>/pdf` (`UP-110183`), and `POST filtered/pdf`. |
| **[bookings-and-ledger.md](./bookings-and-ledger.md)** | **13** | **9** | **4** | **9** | All `7` ticketing booking status queues (`/agents/agent-all-pending` through `/agents/all-on-hold-bookings` — **CRITICAL `SEC-01` leaking `11,574` platform-wide PNRs / `524 KB` in `<select name="pnr_num">`**), `/agents/ledger` + `GET /agents/booking_details/<id>`, `/agents/bank_details?type=ticketing` (`3` corporate banks: HBL/Meezan/UBL), and modal payment/cancel endpoints (`get_agent_payment_form`, `adjust_payment_booking`, `cancel_booking`). |
| **[public-and-skypassair.md](./public-and-skypassair.md)** | **20** | **11** | **9** | **11** | `skypass.pk` AndTour public site (`/`, `/about`, `/packages`, `/contact` with leftover `andit.co` form action, `404` `/robots.txt` & `/sitemap.xml`, broken `/contact.html` & `/index.html`) + separate **Skypass Air Travels** (`www.skypassair.com`: `5` live `GET`s + `7` static Cubix Solution routes `/Agent/login`, `/Agent/register`, `/Agent/forgot-password`, `/index`, `/about`, `/destinations`). |
| **Subtotal (Page & API Contracts)** | **61** | **38** | **23** | **50** | Plus **`15` static JS/CSS bundle fetches** (`15× 200` listed in Section 3 below) = **`65` total live HTTP requests** (`request-log.jsonl`). |

---

## 2. Complete Master Endpoint Matrix (All 61 Unique Contracts)

| # | Method | Host / Path | Surface | Auth | Observed Status / Mode | Domain File |
| :-: | :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | `GET` | `skypass.pk/login` | Portal Login UI | Public | **200 Live (21,928 B, 920 ms; Laravel CSRF, 0 CAPTCHA/2FA)** | [auth-and-agent.md](./auth-and-agent.md) |
| 2 | `POST` | `skypass.pk/login` | Session Login | Public | **302 Live -> `/agent-dashboard` (382 B, 1,004 ms; sets session)** | [auth-and-agent.md](./auth-and-agent.md) |
| 3 | `GET` | `skypass.pk/register` | Agency Signup UI | Public | **Live 2× (Unauth: 200 61,498 B; Auth: 302 -> `/dashboard` 358 B)** | [auth-and-agent.md](./auth-and-agent.md) |
| 4 | `GET` | `skypass.pk/forgot-password` | Password Reset UI | Public | **302 Live -> `/dashboard` (358 B, 688 ms; auth guest middleware)** | [auth-and-agent.md](./auth-and-agent.md) |
| 5 | `GET` | `skypass.pk/agent-dashboard` | Dual-Engine Hub | Session | **200 Live (30,536 B, 685 ms; 2 cards: Group Tickets & Umrah API)** | [auth-and-agent.md](./auth-and-agent.md) |
| 6 | `GET` | `skypass.pk/notification_agent` | Notifications UI | Session | **200 Live (25,047 B, 624 ms; 4-col table, 0 rows)** | [auth-and-agent.md](./auth-and-agent.md) |
| 7 | `GET` | `skypass.pk/agents/count-notification` | Unread Count AJAX | Session | **200 Live (11 B, 765 ms; JSON `{"count":0}`)** | [auth-and-agent.md](./auth-and-agent.md) |
| 8 | `GET` | `skypass.pk/agents/get-notification` | Alerts List AJAX | Session | **200 Live (34 B, 879 ms; JSON `{"error":false,"notifications":""}`)** | [auth-and-agent.md](./auth-and-agent.md) |
| 9 | `POST` | `skypass.pk/register` | Agency Signup Commit | Public | Static (**WRITE — NEVER CALLED**; 10-field agent onboarding form) | [auth-and-agent.md](./auth-and-agent.md) |
| 10 | `GET` | `skypass.pk/logout` | Session Logout | Session | Static (**NEVER CALLED**; linked across 24 authenticated pages) | [auth-and-agent.md](./auth-and-agent.md) |
| 11 | `GET` | `skypass.pk/agents/update-notification-view` | Mark Alerts Read | Session | Static (**STATE MUTATION — NEVER CALLED**; `#notification-btn` AJAX) | [auth-and-agent.md](./auth-and-agent.md) |
| 12 | `GET` | `skypass.pk/dashboard` | Guest-Redirect Target | Session | Static (`Location` header target on auth `302` from `/register` & `/forgot-password`) | [auth-and-agent.md](./auth-and-agent.md) |
| 13 | `GET` | `skypass.pk/agents/book-group-tickets` | Group Tickets Hub | Session | **200 Live (900,738 B, 2,494 ms; 237 initial rows, 10 airlines, 27 sectors)** | [group-tickets.md](./group-tickets.md) |
| 14 | `POST` | `skypass.pk/agents/filter-groups` | Category Filter AJAX | Session | **200 Live 7× (1,106–383,899 B; `top_filters` across 7 categories, 238 raw / 236 unique)** | [group-tickets.md](./group-tickets.md) |
| 15 | `GET` | `skypass.pk/agents/book-tickets/booking-details/<encryptedId>` | Flight Detail & Seats | Session | **200 Live 5× (84,679–85,699 B; `ticket_id`, `var av`, `open_seats_slot`)** | [group-tickets.md](./group-tickets.md) |
| 16 | `GET` | `skypass.pk/agents/search-tickets` | Public Hero Search | Session | Static (Linked from `/` search forms: `departure`, `destination`, `journey_date`) | [group-tickets.md](./group-tickets.md) |
| 17 | `POST` | `skypass.pk/agents/check-seats-available` | Soft Seat Hold AJAX | Session | Static (**WRITE — NEVER CALLED**; locks `quantity` seats for `2*qty` min) | [group-tickets.md](./group-tickets.md) |
| 18 | `POST` | `skypass.pk/agents/release-seats` | Seat Release AJAX | Session | Static (**WRITE — NEVER CALLED**; `onbeforeunload` / timeout release) | [group-tickets.md](./group-tickets.md) |
| 19 | `POST` | `skypass.pk/agents/submit-ticket-booking` | Ticket Booking Commit | Session | Static (**WRITE — NEVER CALLED**; `id="myForm"`, passenger arrays) | [group-tickets.md](./group-tickets.md) |
| 20 | `GET` | `skypass.pk/agents/book-umrah-packages-api` | Umrah API Matrix | Session | **200 Live (20,950,395 B, 1,277 ms; 195 cards × 15 tiers = 2,925 rows)** | [umrah-packages-api.md](./umrah-packages-api.md) |
| 21 | `GET` | `skypass.pk/agents/book-umrah-packages-api-bookings` | Umrah API Bookings | Session | **200 Live (32,080 B, 879 ms; filter form, 0 rows)** | [umrah-packages-api.md](./umrah-packages-api.md) |
| 22 | `GET` | `skypass.pk/agents/makkah-hotels` | Makkah Hotel Gallery | Session | **200 Live (31,134 B, 570 ms; 6 cards, 1 photo, misfiled Madinah hotel)** | [umrah-packages-api.md](./umrah-packages-api.md) |
| 23 | `GET` | `skypass.pk/agents/madinah-hotels` | Madinah Hotel Gallery | Session | **200 Live (29,276 B, 696 ms; 3 cards, 0 photos)** | [umrah-packages-api.md](./umrah-packages-api.md) |
| 24 | `GET` | `skypass.pk/agents/bank_details?type=umrah` | Umrah Bank Details | Session | **200 Live (30,512 B, 679 ms; 0 bank accounts configured)** | [umrah-packages-api.md](./umrah-packages-api.md) |
| 25 | `GET` | `skypass.pk/agents/book-umrah-packages-api/booking-details/<roomType>/<package_oid>/<group_oid>/<total_seats>` | Umrah Booking Detail | Session | **200 Live 2× (39,802 B & 39,795 B; `sharing` 21 seats & `quad` 9 seats)** | [umrah-packages-api.md](./umrah-packages-api.md) |
| 26 | `GET` | `skypass.pk/agents/book-umrah-packages-api/group/<group_oid>/pdf` | Group Flyer PDF | Session | **200 Live (909,552 B, 1,165 ms; `dompdf 2.0.3`, Title `UP-110183`, 2 pp)** | [umrah-packages-api.md](./umrah-packages-api.md) |
| 27 | `POST` | `skypass.pk/agents/book-umrah-packages-api/booking-details/<roomType>/<package_oid>/<group_oid>/<total_seats>` | Umrah Booking Commit | Session | Static (**WRITE — NEVER CALLED**; `id="apiBookingForm"`, `passengers[i][*]`) | [umrah-packages-api.md](./umrah-packages-api.md) |
| 28 | `POST` | `skypass.pk/agents/book-umrah-packages-api/filtered/pdf` | Multi-Pkg PDF Export | Session | Static (**NEVER CALLED**; `id="apiFilteredPdfForm"`, JSON `selection`) | [umrah-packages-api.md](./umrah-packages-api.md) |
| 29 | `GET` | `skypass.pk/agents/agent-all-pending` | Pending Bookings | Session | **200 Live (571,179 B raw / 46,517 B scrubbed; 11,574-PNR leak, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 30 | `GET` | `skypass.pk/agents/agent-on-hold-partial` | Partial On-Hold | Session | **200 Live (571,183 B raw / 46,521 B scrubbed; 11,574-PNR leak, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 31 | `GET` | `skypass.pk/agents/agent-all-on-hold` | On-Hold Bookings | Session | **200 Live (571,179 B raw / 46,517 B scrubbed; 11,574-PNR leak, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 32 | `GET` | `skypass.pk/agents/agent-credit-given` | Credit-Given Bookings | Session | **200 Live (571,180 B raw / 46,518 B scrubbed; 11,574-PNR leak, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 33 | `GET` | `skypass.pk/agents/agent-all-on-confirm` | Confirmed Bookings | Session | **200 Live (571,182 B raw / 46,520 B scrubbed; 11,574-PNR leak, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 34 | `GET` | `skypass.pk/agents/agent-all-on-cancelled` | Cancelled Bookings | Session | **200 Live (571,184 B raw / 46,522 B scrubbed; 11,574-PNR leak, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 35 | `GET` | `skypass.pk/agents/all-on-hold-bookings` | All Bookings Queue | Session | **200 Live (571,178 B raw / 46,516 B scrubbed; 11,574-PNR leak, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 36 | `GET` | `skypass.pk/agents/ledger` | Agent Statement | Session | **200 Live (33,925 B, 1,115 ms; 6-col ledger + 11-col modal, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 37 | `GET` | `skypass.pk/agents/bank_details?type=ticketing` | Ticketing Banks | Session | **200 Live (38,050 B, 691 ms; 3 banks: HBL, Meezan, UBL)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 38 | `POST` | `skypass.pk/agents/get_agent_payment_form` | Payment Modal AJAX | Session | Static (**NEVER CALLED**; relative `url: 'get_agent_payment_form'`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 39 | `POST` | `skypass.pk/agents/adjust_payment_booking` | Payment Adjust Commit | Session | Static (**WRITE — NEVER CALLED**; payment adjustment modal form) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 40 | `POST` | `skypass.pk/agents/cancel_booking` | Booking Cancel AJAX | Session | Static (**WRITE — NEVER CALLED**; SweetAlert2 `confirmCancellation()`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 41 | `GET` | `skypass.pk/agents/booking_details/<bookingId>` | Ledger Detail AJAX | Session | Static (**NEVER CALLED**; relative `url: 'booking_details/' + id`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 42 | `GET` | `skypass.pk/` | Public Home | Public | **200 Live (56,303 B, 610 ms; AndTour template, 2 search forms)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 43 | `GET` | `skypass.pk/about` | Public About | Public | **200 Live (47,013 B, 716 ms; Islamabad corporate overview)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 44 | `GET` | `skypass.pk/packages` | Public Packages | Public | **200 Live (31,669 B, 730 ms; stale 2023 demo cards)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 45 | `GET` | `skypass.pk/contact` | Public Contact | Public | **200 Live (30,090 B, 739 ms; Blue Area address, `andit.co` form bug)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 46 | `GET` | `skypass.pk/robots.txt` | Crawler Policy | Public | **404 Live (6,603 B, 617 ms; Laravel custom 404 page)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 47 | `GET` | `skypass.pk/sitemap.xml` | XML Sitemap | Public | **404 Live (6,603 B, 564 ms; Laravel custom 404 page)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 48 | `GET` | `www.skypassair.com/` | Separate Portal Home | Public | **200 Live (55,019 B, 1,103 ms; Batkhela KP Cubix Solution, `b2_session`)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 49 | `GET` | `www.skypassair.com/aboutUs` | Separate About | Public | **200 Live (23,966 B, 616 ms; Skypass Air Travels)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 50 | `GET` | `www.skypassair.com/contactUs` | Separate Contact | Public | **200 Live (18,114 B, 711 ms; `0932-411653`, `bookings@skypassair.com`)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 51 | `GET` | `www.skypassair.com/robots.txt` | Separate Robots | Public | **404 Live (2,844 B, 650 ms; Hostinger/Laravel 404)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 52 | `GET` | `www.skypassair.com/sitemap.xml` | Separate Sitemap | Public | **404 Live (2,844 B, 613 ms; Hostinger/Laravel 404)** | [public-and-skypassair.md](./public-and-skypassair.md) |
| 53 | `GET` | `skypass.pk/contact.html` | Template Dead Link | Public | Static (Leftover AndTour template link across 6 public pages) | [public-and-skypassair.md](./public-and-skypassair.md) |
| 54 | `GET` | `skypass.pk/index.html` | Template Dead Link | Public | Static (Leftover AndTour template link on `/login` & `/register`) | [public-and-skypassair.md](./public-and-skypassair.md) |
| 55 | `GET` | `www.skypassair.com/Agent/login` | Separate Agent Login | Public | Static (Linked across all 3 `skypassair.com` pages — NEVER CALLED) | [public-and-skypassair.md](./public-and-skypassair.md) |
| 56 | `POST` | `www.skypassair.com/Agent/login` | Separate Login Submit | Public | Static (**NEVER CALLED**; hero login form on `skypassair.com/`) | [public-and-skypassair.md](./public-and-skypassair.md) |
| 57 | `GET` | `www.skypassair.com/Agent/register` | Separate Signup | Public | Static (Linked across all 3 `skypassair.com` pages — NEVER CALLED) | [public-and-skypassair.md](./public-and-skypassair.md) |
| 58 | `GET` | `www.skypassair.com/Agent/forgot-password` | Separate Reset | Public | Static (Linked from hero login card on `skypassair.com/` — NEVER CALLED) | [public-and-skypassair.md](./public-and-skypassair.md) |
| 59 | `GET` | `www.skypassair.com/index` | Separate Home Alias | Public | Static (Navbar home alias linked across all 3 `skypassair.com` pages) | [public-and-skypassair.md](./public-and-skypassair.md) |
| 60 | `GET` | `www.skypassair.com/about` | Separate About Alias | Public | Static (Secondary link inside `/aboutUs`) | [public-and-skypassair.md](./public-and-skypassair.md) |
| 61 | `GET` | `www.skypassair.com/destinations` | Separate Destinations | Public | Static (Secondary link inside `/aboutUs`) | [public-and-skypassair.md](./public-and-skypassair.md) |

*(Note: External template leftover `GET https://andit.co/projects/html/and-tour/demo/!#` on `skypass.pk/contact` and malformed Blade `href="/callto:+{){ \App\Helpers\SiteHelper::website("` on `skypassair.com` are documented as template defects in [public-and-skypassair.md](./public-and-skypassair.md) and excluded from the 61 first-party endpoint contracts.)*

---

## 3. Captured First-Party Static JS/CSS Bundles (All 15 Assets — 0 Hidden API Routes)

All **15** first-party static bundles on `skypass.pk` (`request-log.jsonl` rows `#46`–`#60`, totaling `1,241,888 B`) were downloaded sequentially (`>=16.34s` gap) and scanned offline for API route hints. **Zero** backend route strings exist inside these 15 files — confirming all portal AJAX logic resides in Blade inline `<script>` tags.

| Req # | Method | Path | Status | Size (B) | Latency (ms) | Bundle Role & API Route Hints |
| :-: | :---: | :--- | :---: | ---: | ---: | :--- |
| 46 | `GET` | `/admin-assets/css/main.css` | `200` | 254,199 | 554 | GoTrip/Agent admin layout stylesheet (`0` API hints) |
| 47 | `GET` | `/admin-assets/css/style.css` | `200` | 111,852 | 441 | Custom SkyPass admin overrides (`0` API hints) |
| 48 | `GET` | `/admin-assets/css/vendors.css` | `200` | 96,966 | 440 | Admin vendor CSS bundle (`0` API hints) |
| 49 | `GET` | `/admin-assets/js/chart.min.js` | `200` | 195,090 | 588 | Chart.js minified library (`0` API hints) |
| 50 | `GET` | `/admin-assets/js/main.js` | `200` | 51,813 | 462 | Admin template UI helpers & sidebar toggles (`0` API hints) |
| 51 | `GET` | `/admin-assets/js/timer.js` | `200` | 14,799 | 433 | `syotimer` countdown plugin used for booking expiry badges (`0` API hints) |
| 52 | `GET` | `/admin-assets/js/vendors.js` | `200` | 318,840 | 592 | Bundled admin UI vendor JS (`0` API hints) |
| 53 | `GET` | `/assets/css/navber.css` | `200` | 37,730 | 440 | Public AndTour navbar stylesheet (`0` API hints) |
| 54 | `GET` | `/assets/css/responsive.css` | `200` | 11,932 | 423 | Public AndTour responsive breakpoints (`0` API hints) |
| 55 | `GET` | `/assets/css/style.css` | `200` | 122,958 | 572 | Public AndTour main stylesheet (`0` API hints) |
| 56 | `GET` | `/assets/js/add-form.js` | `200` | 10,587 | 529 | Public search form passenger/row widget (`0` API hints) |
| 57 | `GET` | `/assets/js/custom.js` | `200` | 10,137 | 420 | Public AndTour carousel/UI init (`0` API hints) |
| 58 | `GET` | `/assets/js/form-dropdown.js` | `200` | 2,182 | 430 | Public flight search dropdown helper (`0` API hints) |
| 59 | `GET` | `/toast/css/sh_toaster.css` | `200` | 841 | 424 | `sh_toaster` toast notification CSS (`0` API hints) |
| 60 | `GET` | `/toast/js/sh_toaster.js` | `200` | 1,962 | 527 | `sh_toaster` `Toast.success/danger()` plugin (`0` API hints) |

---

## 4. Global Transport, Authentication & CSRF Conventions

| Dimension | `skypass.pk` (Primary Audited Portal) | `www.skypassair.com` (Separate Entity) |
| :--- | :--- | :--- |
| **Edge / WAF** | **Sucuri/Cloudproxy** (`server: Sucuri/Cloudproxy`, `x-sucuri-id: 18012`, `x-sucuri-cache: MISS`), HTTP/3 `alt-svc: h3=":443"`, Brotli (`br`) | **Hostinger HCDN** (`server: hcdn`, `platform: hostinger`, `panel: hpanel`, `x-powered-by: PHP/8.3.38`), HTTP/3, Brotli (`br`) |
| **Session Cookie** | `skypass_travel_tours_session` (`HttpOnly; SameSite=Lax; Max-Age=7200; path=/` — **MISSING `Secure` flag**) | `b2_session` (`HttpOnly; Secure; SameSite=Lax; Max-Age=7200; path=/`) |
| **CSRF Token Cookie** | `XSRF-TOKEN` (`Max-Age=7200; path=/; SameSite=Lax` — **MISSING `Secure` flag**) | `XSRF-TOKEN` (`Max-Age=7200; path=/; Secure; SameSite=Lax`) |
| **CSRF Transport** | HTML forms submit hidden `_token`; jQuery AJAX passes header `X-CSRF-TOKEN: <REDACTED_CSRF>` (with `cancel_booking` passing `_token` in POST body instead) | HTML forms submit hidden `_token` |
| **Security Headers** | `content-security-policy: upgrade-insecure-requests;`, `x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN` (missing HSTS, Referrer-Policy, Permissions-Policy) | `content-security-policy: upgrade-insecure-requests` (missing HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy) |
| **Pacing Compliance** | `60` requests over `22.4m`, `minGapSec = 16.07s`, `median = 18.68s`, `avg = 2.67 req/min`, peak `4 req/60s`, **`0` 429/403/5xx/CF blocks** | `5` `GET`s over `34.89s`, `minGapSec = 7.59s`, `median = 9.22s`, **`0` blocks** |
