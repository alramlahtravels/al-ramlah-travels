# 04 — TravelsNetwork.pk Complete API Catalog Master Index (`travelsnetwork.pk` + `travelnetwork.pk` + Fern Docs)

> **Primary Portal Origin**: `https://travelsnetwork.pk` (**Laravel / PHP 8.3.38** on Hostinger hPanel / LiteSpeed, HTTP/3 `alt-svc: h3=":443"`, cookie `b2_session` + `XSRF-TOKEN` [3,600s Max-Age], guard `remember_B2G_*`, branded **"Travel-Network-Live"**, built by `TheCubixSolution` on Spruko **Ynex** Bootstrap 5 + ThemeWild **Tavelo** templates).
> **Sister Corporate Origin**: `https://travelnetwork.pk` (**Laravel** behind **Cloudflare** `cf-cache-status: DYNAMIC`, cookie `travel_network_tours_session` + `XSRF-TOKEN` [7,200s Max-Age], separate authentication database rejecting `travelsnetwork.pk` credentials with `"These credentials do not match our records."`).
> **Defunct API Docs Origin**: `https://travel-network.docs.buildwithfern.com` (linked in `travelnetwork.pk` footer; returns `HTTP 404` `2,028 B` `"This domain can be yours"` across `/`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`).
> **Reconciled Coverage**: **74 unique `METHOD + path` route contracts** across **5 domain catalog files** (**53 live-verified** via strictly read-only/login paced requests across `69` page/API calls + `13` static CSS/JS bundle fetches = **`82` total requests**, zero bookings/holds/mutations/retries/WAF hits + **21 statically extracted** from HTML `<form>` elements, inline Blade `<script>` blocks, `<a href>` routes, and all 13 JS/CSS bundles).
> **Critical Architectural Finding**: All `8` first-party JS bundles under `/public/assets/js/` (`crm-dashboard.js`, `custom-switcher.min.js`, `custom.js`, `datatables.js`, `defaultmenu.min.js`, `main.js`, `select2.js`, `sticky.js`) plus `travelnetwork.pk/js/main.js` are unmodified admin/frontend theme scripts containing **0** custom API routes — **100% of TravelsNetwork's application AJAX/fetch calls reside inside inline Blade `<script>` blocks**.
> **100% Count Parity Guarantee**: Every single one of the **74** unique contracts has exactly **1 dedicated row** in the Master Endpoint Matrix below, and every domain file's total, live-verified, and static-only counts sum identically (`13 + 13 + 8 + 10 + 30 = 74`; `7 + 11 + 5 + 5 + 25 = 53` live; `6 + 2 + 3 + 5 + 5 = 21` static).

---

## 1. Domain Catalog Summary

| Domain File | Total Contracts | Live Verified | Static Only | Live HTTP Calls | Primary Functional Scope |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **[auth-and-agent.md](./auth-and-agent.md)** | **13** | **7** | 6 | 7 | Agent session login (`b2_session`), registration redirect, CSRF-protected logout & 60m inactivity modal, `/Agent` search home, `/Agent/dashboard` KPIs + `/agent/dashboard/chart-data`, `/Agent/Announcements`, `/Agent/Profile/profile` & `profileUpdate/{agentId}`, 15m `/refresh-csrf`, and `/Admin/login`. |
| **[gds-and-ndc-search.md](./gds-and-ndc-search.md)** | **13** | **11** | 2 | 19 | **CORE ENGINE**: `/ajax/airports`, `/calendarFares` (`41` LHE-JED + `34` ISB-DXB dates), `POST /loading` (32-hex search token + `itr`), `/flight_listing`, `/search/status`, and all **6 live GDS/NDC providers** (`travelPortSearch`, `airBlueSearch`, `piaSearch`, `airSialSearch`, `oneapiSearch`, `flyDubaiSearch`), plus `/oneapiExpandFares/{itineraryId}` and `bigdatacloud.net` reverse geocoding. |
| **[booking-and-traveller-details.md](./booking-and-traveller-details.md)** | **8** | **5** | 3 | 11 | `/traveller-details/{itr}/{itId}/{src}/{fareKey}` (`5× 200 OK` + `2× 500` Ignition `APP_DEBUG=true` traces), static `POST /booking-confirmation-success/...` (`ticketType=SITO`, `action_type=continue_hold`, 600s hold timer — **NEVER CALLED**), `/Agent/Flights/allFlight` + `GET /getExpireTime` bulk expire poller, hidden legacy `/Agent/Flights/index`, empty `1 B` `/Agent/Hotels/getHotelBookings`, and empty `/Agent/UmrahPackages/Bookings`. |
| **[banks-psid-and-ledger.md](./banks-psid-and-ledger.md)** | **10** | **5** | 5 | 5 | `5` Faisalabad corporate bank accounts (`/Agent/Banks/allBanks`: HBL, BAFL, Meezan, Faysal, UBL), IBFT deposit slip upload (`/Agent/Banks/createPayment`), complete **1Link PSID** workflow (`generatePSID`, `getAgentPSIDs`, `getPSIDDetails/{psid}`, `/payment/psid/{psid}`), payment history (`/Agent/Banks/viewPayment`), and double-entry `/Agent/Accounts/ledger`. |
| **[sister-domain-and-public.md](./sister-domain-and-public.md)** | **30** | **25** | 5 | 27 | `travelsnetwork.pk` static Lorem Ipsum placeholders (`/groups`, `/flights`, `/hotels`, `/visa`, `/aboutUs`, `/ourTeam`, `/contactUs` -> external ThemeWild demo form, `404` `robots.txt`/`sitemap.xml`), sister `travelnetwork.pk` legacy portal (`/`, `/packages`, rejected `/login`, `/register`, `/about`, `/contact`, `/gallery`, `/robots.txt`, `404` `/sitemap.xml`), and `4× 404` Fern API docs evidence. |
| **Subtotal (API & Page Contracts)** | **74** | **53** | **21** | **69** | Plus **`13` static CSS/JS bundle fetches** on `travelsnetwork.pk` (`/public/assets/*`, `/public/front/*`, `/public/newfront/*`) = **`82` total audited HTTP requests** (`request-log.jsonl`). |

---

## 2. Complete Master Endpoint Matrix (All 74 Unique Contracts)

| # | Method | Host / Path | Surface | Auth | Observed Status / Mode | Domain File |
| :-: | :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | `GET` | `/Agent/login` | Portal Auth | Public | **200 Live (26,920 B, 741 ms; sets `b2_session` + `XSRF-TOKEN`)** | [auth-and-agent.md](auth-and-agent.md) |
| 2 | `POST` | `/Agent/login` | Portal Auth | Public + CSRF | **302 Live -> `/Agent` (370 B, 1,112 ms; guard `remember_B2G_*`)** | [auth-and-agent.md](auth-and-agent.md) |
| 3 | `GET` | `/Agent/register` | Portal Auth | Public / Redirect | **302 Live -> `/Agent` when auth'd (370 B, 678 ms)** | [auth-and-agent.md](auth-and-agent.md) |
| 4 | `POST` | `/Agent/logout` | Portal Auth | Session + CSRF | Static (`#logout-form` on all 24 authenticated HTML pages) | [auth-and-agent.md](auth-and-agent.md) |
| 5 | `GET` | `/Agent/logout` | Portal Auth | Session | Static (60m inactivity SweetAlert2 cancel redirect) | [auth-and-agent.md](auth-and-agent.md) |
| 6 | `GET` | `/Agent` | Agent Search Home | Session | **200 Live (119,141 B, 775 ms; `#flightForm` + calendar strip)** | [auth-and-agent.md](auth-and-agent.md) |
| 7 | `GET` | `/Agent/dashboard` | Agent Dashboard | Session | **200 Live (53,730 B, 782 ms; 3 ApexCharts + 3 hidden `d-none` links)** | [auth-and-agent.md](auth-and-agent.md) |
| 8 | `GET` | `/agent/dashboard/chart-data` | Agent Dashboard | Session | Static (AJAX `?type=`, lowercase `/agent/` prefix) | [auth-and-agent.md](auth-and-agent.md) |
| 9 | `GET` | `/Agent/Announcements` | Agent Comms | Session | **200 Live (41,530 B, 563 ms; 1 promo banner)** | [auth-and-agent.md](auth-and-agent.md) |
| 10 | `GET` | `/Agent/Profile/profile` | Agent Profile | Session | **200 Live (41,661 B, 1,387 ms; 7 readonly + 3 editable fields)** | [auth-and-agent.md](auth-and-agent.md) |
| 11 | `POST` | `/Agent/Profile/profileUpdate/{agentId}` | Agent Profile | Session + CSRF | Static (Mutation: `multipart/form-data`, password/logo/`show_agent`) | [auth-and-agent.md](auth-and-agent.md) |
| 12 | `GET` | `/refresh-csrf` | Session Keepalive | Session / Public | Static (15m `setInterval(..., 900000)` JSON `{token}` rotator) | [auth-and-agent.md](auth-and-agent.md) |
| 13 | `GET` | `/Admin/login` | Admin Auth | Public | Static (Linked from `/aboutUs` & `/contactUs` header/footer) | [auth-and-agent.md](auth-and-agent.md) |
| 14 | `GET` | `/ajax/airports` | GDS Search API | Session | **200 Live (959 B, 581 ms; `?q=` returns 10 rows, incl. `BBAA`)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 15 | `GET` | `/calendarFares` | GDS Search API | Session | **200 Live (2×: LHE-JED 2,101 B / 41d; ISB-DXB 1,723 B / 34d)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 16 | `POST` | `/loading` | GDS Search API | Session + CSRF | **200 Live (2×: 322 B each, 723/769 ms; mints 32-hex `token` + `itr`)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 17 | `GET` | `/flight_listing` | GDS Search UI | Session | **200 Live (140,670 B, 914 ms; `?token=`, 6-provider orchestrator)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 18 | `GET` | `/search/status` | GDS Search API | Session | **200 Live (40 B, 1,160 ms; `{"success":true,"expired":false,"itr":1}`)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 19 | `GET` | `/travelPortSearch` | Provider 1 (TP) | Session | **200 Live (2×: 257.9 KB / 36 itins + 292.1 KB / 33 itins; GDS+NDC)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 20 | `GET` | `/airBlueSearch` | Provider 2 (PA) | Session | **200 Live (2×: 100 B / 0 itins + 75.3 KB / 2 itins, 6 fares)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 21 | `GET` | `/piaSearch` | Provider 3 (PK) | Session | **200 Live (2×: 92 B / 0 itins + 16.9 KB / 1 itin, 3 fares)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 22 | `GET` | `/airSialSearch` | Provider 4 (PF) | Session | **200 Live (2×: 32.0 KB / 1 itin + 31.9 KB / 1 itin; 8 fares)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 23 | `GET` | `/oneapiSearch` | Provider 5 (1API) | Session | **200 Live (2×: 86 B each, `Empty ONEAPI response`, 0 itins)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 24 | `GET` | `/flyDubaiSearch` | Provider 6 (FZ) | Session | **200 Live (2×: 102 B each, `No FlyDubai flights`, 0 itins)** | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 25 | `GET` | `/oneapiExpandFares/{itineraryId}` | Provider 5 (1API) | Session | Static (`window.ONEAPI_EXPAND_TPL`, lazy fare-family expand) | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 26 | `GET` | `https://api.bigdatacloud.net/data/reverse-geocode-client` | External Geo | Public | Static (3rd-party browser geolocation -> city prefill in `/Agent`) | [gds-and-ndc-search.md](gds-and-ndc-search.md) |
| 27 | `GET` | `/traveller-details/{itr}/{itineraryId}/{source}/{fareKey}` | Booking Review | Session | **200 Live (5×: 91.8–105.5 KB) / 500 Live (2×: 2.11 MB Ignition)** | [booking-and-traveller-details.md](booking-and-traveller-details.md) |
| 28 | `POST` | `/booking-confirmation-success/{itr}/{itineraryId}/{source}/{fareKey}` | Booking Commit | Session + CSRF | Static (**WRITE — NEVER CALLED**; `action_type=continue_hold`, `ticketType=SITO`) | [booking-and-traveller-details.md](booking-and-traveller-details.md) |
| 29 | `GET` | `/Agent/Flights/allFlight` | Flight Bookings | Session | **200 Live (51,441 B, 696 ms; 17 airlines, 6 statuses, 0 rows)** | [booking-and-traveller-details.md](booking-and-traveller-details.md) |
| 30 | `POST` | `/Agent/Flights/allFlight` | Flight Bookings | Session + CSRF | Static (Server-side booking filter: dates, `airlines_f`, `status_f`) | [booking-and-traveller-details.md](booking-and-traveller-details.md) |
| 31 | `GET` | `/getExpireTime` | PNR Hold Sync | Session + CSRF | Static (Auto-runs 1.5s post-load on `allFlight`, 10m timeout; NOT CALLED) | [booking-and-traveller-details.md](booking-and-traveller-details.md) |
| 32 | `GET` | `/Agent/Flights/index` | Legacy Search UI | Session | **200 Live (129,193 B, 805 ms; hidden `d-none` legacy search)** | [booking-and-traveller-details.md](booking-and-traveller-details.md) |
| 33 | `GET` | `/Agent/Hotels/getHotelBookings` | Hotel Stub | Session | **200 Live (1 B literal `"0"`, 585 ms; hidden `d-none` stub)** | [booking-and-traveller-details.md](booking-and-traveller-details.md) |
| 34 | `GET` | `/Agent/UmrahPackages/Bookings` | Umrah Stub | Session | **200 Live (34,921 B, 544 ms; hidden `d-none`, empty SAR table)** | [booking-and-traveller-details.md](booking-and-traveller-details.md) |
| 35 | `GET` | `/Agent/Banks/allBanks` | Finance / Banks | Session | **200 Live (55,718 B, 618 ms; 5 Faisalabad corporate banks)** | [banks-psid-and-ledger.md](banks-psid-and-ledger.md) |
| 36 | `GET` | `/Agent/Banks/addPayment` | Finance / Funding | Session | **200 Live (63,981 B, 632 ms; IBFT + 1Link PSID + Card Coming Soon)** | [banks-psid-and-ledger.md](banks-psid-and-ledger.md) |
| 37 | `POST` | `/Agent/Banks/createPayment` | Finance / IBFT | Session + CSRF | Static (**WRITE — NEVER CALLED**; `multipart/form-data` deposit slip) | [banks-psid-and-ledger.md](banks-psid-and-ledger.md) |
| 38 | `GET` | `/Agent/Banks/getAgentPSIDs` | Finance / 1Link | Session | **200 Live (27 B, 699 ms: `{"success":true,"psids":[]}`)** | [banks-psid-and-ledger.md](banks-psid-and-ledger.md) |
| 39 | `POST` | `/Agent/Banks/generatePSID` | Finance / 1Link | Session + CSRF | Static (**WRITE — NEVER CALLED**; mints 1Link PSID voucher) | [banks-psid-and-ledger.md](banks-psid-and-ledger.md) |
| 40 | `GET` | `/Agent/Banks/getPSIDDetails/{psid}` | Finance / 1Link | Session | Static (AJAX voucher detail lookup for `#psidModal`) | [banks-psid-and-ledger.md](banks-psid-and-ledger.md) |
| 41 | `GET` | `/payment/psid/{psid}` | Public PSID Link | Public / Unknown | Static (`sharePSID()` shareable URL hidden behind `.d-none`) | [banks-psid-and-ledger.md](banks-psid-and-ledger.md) |
| 42 | `GET` | `/Agent/Banks/viewPayment` | Finance / History | Session | **200 Live (33,913 B, 640 ms; DataTable export, 0 rows)** | [banks-psid-and-ledger.md](banks-psid-and-ledger.md) |
| 43 | `POST` | `/Agent/Banks/viewPayment` | Finance / History | Session + CSRF | Static (Filter payments by `from_date`, `to_date`, `status: 0\|1`) | [banks-psid-and-ledger.md](banks-psid-and-ledger.md) |
| 44 | `GET` | `/Agent/Accounts/ledger` | Finance / Ledger | Session | **200 Live (34,008 B, 560 ms; Debit/Credit/Balance PKR, 0 rows)** | [banks-psid-and-ledger.md](banks-psid-and-ledger.md) |
| 45 | `GET` | `/` | `travelsnetwork.pk` | Public | **302 Live -> `/Agent/login` (394 B, 538 ms)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 46 | `GET` | `/groups` | `travelsnetwork.pk` | Public / Session | **200 Live (22,091 B, 772 ms; Lorem Ipsum boilerplate, 0 groups)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 47 | `GET` | `/flights` | `travelsnetwork.pk` | Public / Session | **200 Live (22,095 B, 535 ms; Lorem Ipsum boilerplate)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 48 | `GET` | `/hotels` | `travelsnetwork.pk` | Public / Session | **200 Live (22,084 B, 550 ms; Lorem Ipsum boilerplate)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 49 | `GET` | `/visa` | `travelsnetwork.pk` | Public / Session | **200 Live (22,076 B, 579 ms; Lorem Ipsum boilerplate)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 50 | `GET` | `/aboutUs` | `travelsnetwork.pk` | Public / Session | **200 Live (26,862 B, 756 ms; Lorem Ipsum template page)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 51 | `GET` | `/ourTeam` | `travelsnetwork.pk` | Public / Session | **200 Live (22,098 B, 761 ms; Lorem Ipsum `"Flight Tickets"` copy)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 52 | `GET` | `/contactUs` | `travelsnetwork.pk` | Public / Session | **200 Live (23,936 B, 744 ms; `"25/B Milford, New York"` stub)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 53 | `POST` | `https://live.themewild.com/tavelo/assets/php/contact.php` | External Template | Public | Static (Hardcoded external demo action on `/contactUs`) | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 54 | `GET` | `/robots.txt` | `travelsnetwork.pk` | Public | **404 Live (2,848 B, 534 ms; HTTrack Ynex `401-error.html`)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 55 | `GET` | `/sitemap.xml` | `travelsnetwork.pk` | Public | **404 Live (2,848 B, 538 ms; HTTrack Ynex `401-error.html`)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 56 | `GET` | `https://travelnetwork.pk/` | Sister Public | Public | **200 Live (18,822 B, 419 ms; Cloudflare, `travel_network_tours_session`)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 57 | `GET` | `https://travelnetwork.pk/packages` | Sister Public | Public | **200 Live (21,591 B, 1,114 ms; 4 legacy static tour cards)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 58 | `GET` | `https://travelnetwork.pk/login` | Sister Auth | Public | **200 Live (3×: 7,192 / 7,192 / 7,716 B; 373–1,030 ms)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 59 | `POST` | `https://travelnetwork.pk/login` | Sister Auth | Public + CSRF | **302 Live -> `/login` (733 B, 894 ms; credentials rejected)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 60 | `GET` | `https://travelnetwork.pk/register` | Sister Auth | Public | **200 Live (9,426 B, 307 ms; agency signup form)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 61 | `POST` | `https://travelnetwork.pk/register` | Sister Auth | Public + CSRF | Static (**WRITE — NEVER CALLED**; creates legacy portal account) | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 62 | `GET` | `https://travelnetwork.pk/password/reset` | Sister Auth | Public | Static (Linked from `travelnetwork.pk/login`) | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 63 | `GET` | `https://travelnetwork.pk/about` | Sister Public | Public | **200 Live (17,602 B, 433 ms; template CEO stubs)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 64 | `GET` | `https://travelnetwork.pk/contact` | Sister Public | Public | **200 Live (15,438 B, 657 ms; Faisalabad contact details)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 65 | `POST` | `https://travelnetwork.pk/contact` | Sister Public | Public | Static (**WRITE — NEVER CALLED**; self-post form, lacks `_token`) | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 66 | `GET` | `https://travelnetwork.pk/gallery` | Sister Public | Public | **200 Live (16,040 B, 558 ms; 3 gallery images)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 67 | `GET` | `https://travelnetwork.pk/js/main.js` | Sister Asset | Public | **200 Live (5,896 B, 340 ms; theme UI only, 0 API routes)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 68 | `GET` | `https://travelnetwork.pk/robots.txt` | Sister SEO | Public | **200 Live (24 B, 479 ms: `User-agent: * / Disallow:`)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 69 | `GET` | `https://travelnetwork.pk/sitemap.xml` | Sister SEO | Public | **404 Live (8,259 B, 409 ms; Laravel Not Found)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 70 | `GET` | `https://travelnetwork.pk/cdn-cgi/l/email-protection` | Cloudflare | Public | Static (Obfuscates `travel.network@hotmail.com`) | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 71 | `GET` | `https://travel-network.docs.buildwithfern.com/` | Fern Docs | Public | **404 Live (2,028 B, 1,967 ms: `"This domain can be yours"`)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 72 | `GET` | `https://travel-network.docs.buildwithfern.com/sitemap.xml` | Fern Docs | Public | **404 Live (2,028 B, 1,094 ms: unclaimed Fern domain)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 73 | `GET` | `https://travel-network.docs.buildwithfern.com/llms.txt` | Fern Docs | Public | **404 Live (2,028 B, 1,071 ms: unclaimed Fern domain)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
| 74 | `GET` | `https://travel-network.docs.buildwithfern.com/llms-full.txt` | Fern Docs | Public | **404 Live (2,028 B, 1,124 ms: unclaimed Fern domain)** | [sister-domain-and-public.md](sister-domain-and-public.md) |
