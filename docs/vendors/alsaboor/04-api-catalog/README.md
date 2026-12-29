# 04 — Al-Saboor Portal Complete API Catalog Master Index (`alsaboorportal.com`)

> **Portal Origin**: `https://alsaboorportal.com` — **Dual-PHP Architecture** on **Hostinger `hpanel` / `hcdn`** (`HTTP/3`, `alt-svc: h3=":443"; ma=86400`, Brotli `br`, `1/6` HTTP security headers = **Grade F**, `PHPSESSID` sets `HttpOnly; Secure` but omits `SameSite` and is **not rotated on login**): **Journey Online PHP/MySQL ERP** (`journeyonline.pk` / `evoucher.pk`) running **End-of-Life `PHP/5.6.40`** at root & `/newusers/*` **PLUS** a white-labeled **Gondal Viaggi Live Sabre GDS + Sabre NDC Flight Engine** running modern **`PHP/8.5.14`** under `/flights/` (`<title>Gondal Viaggi -Travels</title>`, `gv-*` classes).
> **Reconciled Coverage**: **96 unique `METHOD + path` page/API contracts** across **5 domain catalog files** (**52 live-verified** across **`58`** paced read-only/login HTTP calls + **`1`** static JS asset fetch [`GET /js/scripts.js`] = **`59` total live HTTP requests** logged in `request-log.jsonl` [`45×200`, `6×302`, `8×404`, `5,584,846 B`, `concurrency=1`, `minGapSec=14.12s`, `medianGapSec=16.87s`, `2.39 req/min`, peak `4/60s`, `0` `429/403/5xx`/WAF/CAPTCHA/2FA, `0` write mutations] + **44 statically extracted** from HTML `<form>` elements, `<a href>` navigation, and inline `<script>` AJAX/fetch handlers).
> **Critical Architectural Highlights**:
> 1. **Dual-Engine Monolith**: Al-Saboor runs two distinct PHP applications sharing one `PHPSESSID` cookie on the same origin:
>    - **Root & `/newusers/*` (Journey Online ERP)**: Hosts all **`43` live Saudia (`SV`) Umrah Group Ticket blocks** on `/all-departure-umrah.php` (`747 KB`, 43 desktop + 43 mobile `<article>`s) and `/compact_view.php` (`160 KB`, 43-row stripped overview), plus `24` bank accounts, Debit ID ledger, and empty package/hotel/visa modules (`0` rows).
>    - **`/flights/*` (Gondal Viaggi Live Sabre GDS + NDC Engine)**: **ENABLED on Al Ramlah's account (`Hold: ON · Cancel: OFF · Issue: OFF`, zero 2FA!)**. A 2-hop search (`POST /flights/init-search.php` → `302 snrd.php?s_id=1` → `POST /flights/ajax_sabre_search.php`) returns **50 live itineraries / 114 branded fares across 12 airlines** (`25` Sabre EDIFACT GDS + `25` Sabre NDC offers incl. `3` direct `SV` flights), alongside a 31-day `sabre_ad7_multi` calendar (`ajax_calendar_fares.php`), ±3d strip (`ajax_sabre_alt_dates.php`), live fare rules (`ajax_fare_rules.php`), itemized fare breakdown + Passport MRZ OCR (`booking_detail.php`), and live airport search (`ajax_airlines.php`).
> 2. **100% Count Parity Guarantee**: Every single one of the **96** unique contracts appears exactly once in the Master Endpoint Matrix below, and every domain file reconciles identically (`15 + 15 + 29 + 25 + 12 = 96` total; `7 + 10 + 11 + 15 + 9 = 52` live; `8 + 5 + 18 + 10 + 3 = 44` static; `7 + 14 + 12 + 16 + 9 = 58` live page/API HTTP calls + `1` static JS call = **`59` total live HTTP requests**).
> 3. **Strict Redaction**: Zero passwords, session cookies, live 6-char airline PNRs, bank account numbers/IBANs, numeric ledger `acc_id`s, or personal phone numbers appear anywhere in this catalog.

---

## 1. Domain Catalog Summary

| Domain File | Total Contracts | Live Verified | Static Only | Live HTTP Calls | Primary Functional Scope |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **[auth-and-agent.md](./auth-and-agent.md)** | **15** | **7** | **8** | **7** | Single-step password-only `POST /agent-login.php` (zero 2FA, commented-out login CAPTCHA, session fixation), `/index.php` Shell A hub, `/agent-registration-new.php` (`113` cities, `10` consultants, active reCAPTCHA), `/newusers/{index,my-profile,change-password}.php`, hidden `update_query.php` modal, and root + `/flights/` logout/login redirects. |
| **[group-tickets-and-packages.md](./group-tickets-and-packages.md)** | **15** | **10** | **5** | **14** | **CRON-SYNC TARGET**: `/all-departure-umrah.php` (`747 KB`, `43` Saudia blocks / `772` avail of `1,972` seats, desktop vs buggy mobile DOM, `1 PKR` child/infant bug, `43/43` PNR leak), `/compact_view.php` (`43` stripped rows), `POST /ajax_view_detail.php` (`test=seats` & `testing=tabel`), uninvoked `POST /ajax-book1.php`, empty `/all-departure.php` & `/package2/*` (`comtype=0/1`, `index-v2.php`), legacy `/package/index.php` (`KPT` title), and `404` B2C/legacy paths. |
| **[sabre-gds-flights.md](./sabre-gds-flights.md)** | **29** | **11** | **18** | **12** | **ON-DEMAND LIVE SABRE GDS + NDC ENGINE**: `/flights/index.php` (`723 KB`, `169` airlines, `20` featured airports), `POST init-search.php` → `GET snrd.php?s_id=1` → `POST ajax_sabre_search.php` (`1.15 MB`, `50` itins / `114` branded fares), `POST ajax_sabre_alt_dates.php`, `GET ajax_calendar_fares.php` (`sabre_ad7_multi`), `POST ajax_fare_rules.php`, `GET booking_detail.php` (Base+Tax + MRZ OCR), `GET ajax_airlines.php`, `/flights/{flightBookingDashboard,all_bookings}.php`, `thankyou.php`, `ajax-sabre-pnr-action.php`, `final_ticket_pirnt.php`, `request.php`, currency/promo/filter AJAX, and `8` disabled NDC/LCC adapters. |
| **[bookings-and-ledger.md](./bookings-and-ledger.md)** | **25** | **15** | **10** | **16** | `/newusers/bank-details.php` (`24` banks incl. `Demo Bank`), `/newusers/pay_payments.php` (manual deposit slip upload), `/newusers/user_ledger.php` (Debit ID `PKR 0.00`), unexploited `/newusers/ledpdf.php?acc_id=<REDACTED>` IDOR surface, `/newusers/credit-history.php` (`module` & `action_type` audit enums), `8` booking tables (`0` rows, `KPT` & `Fly-Etimad` template leaks), and `404` `/users/*` topbar links. |
| **[hotels-visas-and-public.md](./hotels-visas-and-public.md)** | **12** | **9** | **3** | **9** | Empty `/makkah-hotels-rates.php` & `/madina-hotels-rates.php` (`0` rows, `0` dropdown hotels), broken `/umrah_calculator.php` (`302` auth loop even when logged in), empty `/all-visas.php` (`Agent1` title), `404` `/transport-rates.php`, `/about-us.php` & `/contact-us.php` (`Fly Etimad` titles), and `404` `/robots.txt` & `/sitemap.xml`. |
| **Subtotal (Page & API Contracts)** | **96** | **52** | **44** | **58** | Plus **`1` static JS asset fetch** (`GET /js/scripts.js`, `200`, `5,299 B`, `530 ms`) = **`59` total live HTTP requests** (`request-log.jsonl`). |

---

## 2. Complete Master Endpoint Matrix (All 96 Unique Contracts)

| # | Method | Path (`alsaboorportal.com`) | Surface / Engine | Auth | Observed Status / Mode | Domain File |
| :-: | :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | `GET` | `/agent-login.php` | Shell A · Auth | Public | **200 Live (`67,694 B`, `597 ms`; sets `PHPSESSID`, 0 CSRF, CAPTCHA commented)** | [auth-and-agent.md](./auth-and-agent.md) |
| 2 | `POST` | `/agent-login.php` | Shell A · Auth | Public | **302 Live -> `index.php` (`0 B`, `822 ms`; 0 `Set-Cookie` = Session Fixation)** | [auth-and-agent.md](./auth-and-agent.md) |
| 3 | `GET` | `/index.php` | Shell A · Home | Session | **200 Live (`58,286 B`, `605 ms`; authenticated B2B landing)** | [auth-and-agent.md](./auth-and-agent.md) |
| 4 | `GET` | `/agent-registration-new.php` | Shell A · Signup | Public | **200 Live (`69,192 B`, `456 ms`; 113 cities, 10 consultants, active reCAPTCHA)** | [auth-and-agent.md](./auth-and-agent.md) |
| 5 | `GET` | `/newusers/index.php` | Shell C · Back-Office | Session | **200 Live (`24,666 B`, `754 ms`; AdminLTE 3.1.0 dashboard)** | [auth-and-agent.md](./auth-and-agent.md) |
| 6 | `GET` | `/newusers/my-profile.php` | Shell C · Back-Office | Session | **200 Live (`21,866 B`, `695 ms`; agency profile & logo upload)** | [auth-and-agent.md](./auth-and-agent.md) |
| 7 | `GET` | `/newusers/change-password.php` | Shell C · Back-Office | Session | **200 Live (`18,817 B`, `464 ms`; password update form, 0 CSRF)** | [auth-and-agent.md](./auth-and-agent.md) |
| 8 | `POST` | `/agent-registration-new.php` | Shell A · Signup | Public | Static (**WRITE — NEVER CALLED**; `registration_btn` & `sendpassword`) | [auth-and-agent.md](./auth-and-agent.md) |
| 9 | `POST` | `/newusers/index.php` | Shell C · Back-Office | Session | Static (**WRITE — NEVER CALLED**; multipart inline profile update) | [auth-and-agent.md](./auth-and-agent.md) |
| 10 | `POST` | `/newusers/my-profile.php` | Shell C · Back-Office | Session | Static (**WRITE — NEVER CALLED**; multipart profile/logo update) | [auth-and-agent.md](./auth-and-agent.md) |
| 11 | `POST` | `/newusers/change-password.php` | Shell C · Back-Office | Session | Static (**WRITE — NEVER CALLED**; `oldpass`, `newpass`, `repass`) | [auth-and-agent.md](./auth-and-agent.md) |
| 12 | `POST` | `/newusers/update_query.php` | Shell C · Back-Office | Session | Static (**WRITE — NEVER CALLED**; hidden modal `user_id`, `ntn`, `stn`, `activation`) | [auth-and-agent.md](./auth-and-agent.md) |
| 13 | `GET` | `/logout.php` | Shell A/B/C · Auth | Session | Static (**NEVER CALLED**; terminates root & `/newusers/` `PHPSESSID`) | [auth-and-agent.md](./auth-and-agent.md) |
| 14 | `GET` | `/flights/log_out.php` | Shell D · Sabre GDS | Session | Static (**NEVER CALLED**; `/flights/` session teardown) | [auth-and-agent.md](./auth-and-agent.md) |
| 15 | `GET` | `/flights/login.php` | Shell D · Sabre GDS | Public | Static (Unauth `302` redirect target from `GET /flights/index.php`) | [auth-and-agent.md](./auth-and-agent.md) |
| 16 | `GET` | `/all-departure-umrah.php` | Shell B · Group Tickets | Session | **Live 2× (Auth: 200 `747,475 B` `710 ms`, 43 SV blocks; Unauth: 302 -> `agent-login.php?red=1`)** | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 17 | `GET` | `/compact_view.php` | Shell B · Group Tickets | Session | **200 Live (`160,560 B`, `689 ms`; 43 stripped table rows, no price/baggage/fixid)** | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 18 | `GET` | `/all-departure.php` | Shell B · Group Tickets | Session | **200 Live (`108,906 B`, `830 ms`; 0 live One-Way blocks)** | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 19 | `POST` | `/ajax_view_detail.php` | Shell B · Group AJAX | Session | **200 Live 2× (`test=seats`: `2 B` `"1"`; `testing=tabel`: `4,046 B` HTML card)** | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 20 | `GET` | `/package2/index.php` | Shell A · Packages | Session | **200 Live 3× (default, `?comtype=0`, `?comtype=1`; `53,055 B` each, 0 packages)** | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 21 | `GET` | `/package2/index-v2.php` | Shell A · Packages | Session | **200 Live (`77,109 B`, `626 ms`; 0 packages, adds `#markupAmount` input)** | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 22 | `GET` | `/package/index.php` | Shell B · Legacy Pkgs | Session | **200 Live (`70,551 B`, `870 ms`; 0 packages, `<title>Umrah Packages - KPT</title>`)** | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 23 | `GET` | `/umrah-packages.php` | Shell B · Legacy Pkgs | Session | **404 Live (`4,511 B`, `699 ms`; absent route)** | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 24 | `GET` | `/all-departure-b2c.php` | Shell B · B2C Mirror | Session | **404 Live (`4,511 B`, `693 ms`; absent route)** | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 25 | `GET` | `/all-departure-umrah-b2c.php` | Shell B · B2C Mirror | Session | **404 Live (`4,511 B`, `917 ms`; absent route)** | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 26 | `POST` | `/ajax-book1.php` | Shell B · Group AJAX | Session | Static (**WRITE — NEVER CALLED**; reserves group seats -> `{"success":"1"}`) | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 27 | `POST` | `/all-departure-umrah.php` | Shell B · Group Commit | Session | Static (**WRITE — NEVER CALLED**; `#form_submit` multipart 19-hidden + pax submit) | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 28 | `POST` | `/all-departure.php` | Shell B · Group Commit | Session | Static (**WRITE — NEVER CALLED**; `#form_submit` OW commit; also `/flights/snrd.php` `#gb_form`) | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 29 | `POST` | `/compact_view.php` | Shell B · Group Commit | Session | Static (**WRITE — NEVER CALLED**; `#form_submit` self-POST modal) | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 30 | `GET` | `/package2/confirm-package-old.php` | Shell A · Pkg Detail | Session | Static (`?package_id=&hotel_id=&room_type=&price=`; unreachable — 0 packages) | [group-tickets-and-packages.md](./group-tickets-and-packages.md) |
| 31 | `GET` | `/flights/index.php` | Shell D · Sabre GDS | Session | **Live 2× (Auth: 200 `723,931 B` `787 ms`, 169 airlines; Unauth: 302 -> `login.php`)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 32 | `POST` | `/flights/init-search.php` | Shell D · Sabre GDS | Session | **302 Live -> `snrd.php?s_id=1` (`0 B`, `546 ms`; 18-field search initializer)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 33 | `GET` | `/flights/snrd.php` | Shell D · Sabre GDS | Session | **200 Live (`?s_id=1`, `815,212 B`, `467 ms`; Sabre-only adapter shell)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 34 | `POST` | `/flights/ajax_sabre_search.php` | Shell D · Sabre GDS | Session | **200 Live (`1,154,143 B`, `5,330 ms`; 50 itins / 114 branded fares, 25 GDS + 25 NDC)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 35 | `POST` | `/flights/ajax_sabre_alt_dates.php` | Shell D · Sabre GDS | Session | **200 Live (`20,395 B`, `2,911 ms`; ±3d 7-day lowest-fare HTML strip)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 36 | `GET` | `/flights/ajax_calendar_fares.php` | Shell D · Sabre GDS | Session | **200 Live (`3,080 B`, `2,877 ms`; JSON `sabre_ad7_multi` 31-day Jan 2027 fares)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 37 | `POST` | `/flights/ajax_fare_rules.php` | Shell D · Sabre GDS | Session | **200 Live (`1,835 B`, `4,738 ms`; JSON `Sabre Live Fare Rules`, 8 tax refund lines)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 38 | `GET` | `/flights/booking_detail.php` | Shell D · Sabre GDS | Session | **200 Live (`292,409 B`, `1,552 ms`; Base+Tax breakdown + MRZ OCR scanner)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 39 | `GET` | `/flights/ajax_airlines.php` | Shell D · Sabre GDS | Session | **200 Live (`?term=JED`, `150 B`, `486 ms`; JSON airport autocomplete)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 40 | `GET` | `/flights/flightBookingDashboard.php` | Shell D · Sabre GDS | Session | **200 Live (`150,454 B`, `640 ms`; `<title>Gondal Viaggi -Travels</title>`)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 41 | `GET` | `/flights/all_bookings.php` | Shell D · Sabre GDS | Session | **200 Live (`193,689 B`, `553 ms`; 0 GDS PNRs; wires PNR action buttons)** | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 42 | `POST` | `/flights/thankyou.php` | Shell D · Sabre Commit | Session | Static (**WRITE — NEVER CALLED**; `?count_id=&bk_id=`, multipart Sabre PNR hold) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 43 | `POST` | `/flights/ajax-sabre-pnr-action.php` | Shell D · Sabre PNR | Session | Static (**WRITE — NEVER CALLED**; `action=issue\|cancel`, `m_id` -> JSON) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 44 | `GET` | `/flights/final_ticket_pirnt.php` | Shell D · Sabre Print | Session | Static (`?fk_master_id=` e-ticket PDF/HTML print; misspelled `pirnt`) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 45 | `GET` | `/flights/request.php` | Shell D · Sabre Issue | Session | Static (**WRITE — NEVER CALLED**; `?req=iss&fb_id=` manual ticketing request) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 46 | `POST` | `/flights/set_currency.php` | Shell D · Sabre UI | Session | Static (`currency=<ISO>` session display currency switcher) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 47 | `GET` | `/flights/ajax_set_airline_filter.php` | Shell D · Sabre UI | Session | Static (Dynamic sidebar airline filter HTML refresher in `snrd.php`) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 48 | `POST` | `/flights/ajax-get-promo.php` | Shell D · Sabre UI | Session | Static (`airline=<IATA>` promo code lookup) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 49 | `POST` | `/flights/ajax_tk_promo.php` | Shell D · Disabled NDC | Session | Static (Commented out in Sabre-only mode for Turkish Airlines promos) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 50 | `POST` | `/flights/loading.php` | Shell D · Legacy Search | Session | Static (Fallback/commented search form action in `snrd.php`) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 51 | `POST` | `/flights/ajax_pia_ndc.php` | Shell D · Disabled NDC | Session | Static (Disabled in `snrd.php`: `pia_ndc_ajax_call="disabled"`) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 52 | `POST` | `/flights/ajax_tk_ndc_search.php` | Shell D · Disabled NDC | Session | Static (Disabled in `snrd.php`: `tk_ajax_call="disabled"`) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 53 | `POST` | `/flights/ajax_ek_calendar.php` | Shell D · Disabled NDC | Session | Static (Disabled in `snrd.php`: `em_ajax_call="disabled"`) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 54 | `POST` | `/flights/ajax_tk_calendar.php` | Shell D · Disabled NDC | Session | Static (Disabled in `snrd.php`: `tk_ajax_call="disabled"`) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 55 | `POST` | `/flights/ajax_alt_date_find_flight.php` | Shell D · Legacy GDS | Session | Static (Commented-out legacy alt-dates endpoint in `snrd.php`) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 56 | `POST` | `/flights/ajax_view_detail.php` | Shell D · Group Bridge | Session | Static (Group-seat preview modal inside `snrd.php`, `{fixid, testing:'tabel'}`) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 57 | `GET` | `/flights/new-destination.php` | Shell D · Hotel Stub | Session | Static (Destination autocomplete in `snrd.php`, min 3 chars) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 58 | `GET` | `/flights/city_srch2.php` | Shell D · Hotel Stub | Session | Static (Legacy destination autocomplete in `flights/index.php`) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 59 | `GET` | `/flights/get-hotels.php` | Shell D · Hotel Stub | Session | Static (`?keyword=&region=` hotel autocomplete JSON loader) | [sabre-gds-flights.md](./sabre-gds-flights.md) |
| 60 | `GET` | `/newusers/bank-details.php` | Shell C · Payments | Session | **200 Live (`54,532 B`, `705 ms`; 24 bank cards incl. `Demo Bank`)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 61 | `GET` | `/newusers/pay_payments.php` | Shell C · Payments | Session | **200 Live (`32,358 B`, `587 ms`; 24 bank options `1..24`, deposit slip upload)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 62 | `GET` | `/newusers/user_ledger.php` | Shell C · Ledger | Session | **Live 2× (Auth: 200 `25,952 B` `549 ms`, `PKR 0.00`; Unauth: 302 -> `agent-login.php?red=1`)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 63 | `GET` | `/newusers/credit-history.php` | Shell C · Ledger | Session | **200 Live (`22,699 B`, `476 ms`; 0 rows, `module` & `action_type` enums)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 64 | `GET` | `/newusers/view_received.php` | Shell C · Payments | Session | **200 Live (`24,150 B`, `568 ms`; `<title>Kahror Pacca Travels Pakistan</title>`, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 65 | `GET` | `/newusers/all-flight-booking.php` | Shell C · Bookings | Session | **200 Live (`27,096 B`, `681 ms`; 0 GDS flight bookings)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 66 | `GET` | `/newusers/all-airline_booking.php` | Shell C · Bookings | Session | **200 Live (`26,452 B`, `580 ms`; 0 One-Way group bookings)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 67 | `GET` | `/newusers/all-airline_booking-umrah.php` | Shell C · Bookings | Session | **200 Live (`26,474 B`, `488 ms`; 0 Umrah group bookings)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 68 | `GET` | `/newusers/package-booking.php` | Shell C · Bookings | Session | **200 Live (`23,611 B`, `506 ms`; 0 package bookings)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 69 | `GET` | `/newusers/quick-package-booking.php` | Shell C · Bookings | Session | **200 Live (`23,618 B`, `530 ms`; 0 quick package bookings)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 70 | `GET` | `/newusers/all-umrah_booking.php` | Shell C · Bookings | Session | **200 Live (`25,456 B`, `491 ms`; 0 calculator bookings)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 71 | `GET` | `/newusers/all-hotelbooking.php` | Shell C · Bookings | Session | **200 Live (`30,845 B`, `476 ms`; `<title>Fly-Etimad</title>`, 0 rows, CRUD modals)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 72 | `GET` | `/newusers/all-visabooking.php` | Shell C · Bookings | Session | **200 Live (`21,207 B`, `494 ms`; `<title>Fly-Etimad</title>`, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 73 | `GET` | `/users/all-umrah_booking.php` | Broken `/users/` Link | Session | **404 Live (`4,511 B`, `779 ms`; dead `/flights/` topbar link)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 74 | `GET` | `/users/all-mofa-vouchers.php` | Broken `/users/` Link | Session | **404 Live (`4,511 B`, `1,088 ms`; dead `/flights/` topbar link)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 75 | `GET` | `/newusers/ledpdf.php` | Shell C · Ledger PDF | Session | Static (`?acc_id=<REDACTED>&prid=&from=&to=` — **SEC-04 IDOR, UNEXPLOITED**) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 76 | `POST` | `/newusers/pay_payments.php` | Shell C · Payments | Session | Static (**WRITE — NEVER CALLED**; `submit_pay` slip upload, `filter`, `upload_visa`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 77 | `POST` | `/newusers/user_ledger.php` | Shell C · Ledger | Session | Static (`filter` date range & `update_pay` voucher modal) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 78 | `POST` | `/newusers/view_received.php` | Shell C · Payments | Session | Static (`filter` date range & `update_pay` payment modal) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 79 | `POST` | `/newusers/all-flight-booking.php` | Shell C · Bookings | Session | Static (`date_from`, `date_to`, `filter` self-POST) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 80 | `POST` | `/newusers/all-airline_booking.php` | Shell C · Bookings | Session | Static (`date_from`, `date_to`, `group_cat`, `filter` self-POST) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 81 | `POST` | `/newusers/all-airline_booking-umrah.php` | Shell C · Bookings | Session | Static (`date_from`, `date_to`, `group_cat`, `filter` self-POST) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 82 | `POST` | `/newusers/all-umrah_booking.php` | Shell C · Bookings | Session | Static (`date_from`, `date_to`, `type`, `group_cat`, `filter` self-POST) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 83 | `POST` | `/newusers/all-hotelbooking.php` | Shell C · Bookings | Session | Static (**WRITE — NEVER CALLED**; legacy `update_brand` & `del_brand` modals) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 84 | `POST` | `/newusers/all-visabooking.php` | Shell C · Bookings | Session | Static (**WRITE — NEVER CALLED**; legacy `upload_visa` & `del_brand` modals) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 85 | `GET` | `/makkah-hotels-rates.php` | Shell B · Hotels | Session | **200 Live (`35,625 B`, `521 ms`; 0 live rows, 0 dropdown hotels)** | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 86 | `GET` | `/madina-hotels-rates.php` | Shell B · Hotels | Session | **200 Live (`35,413 B`, `544 ms`; 0 live rows, 0 dropdown hotels)** | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 87 | `GET` | `/umrah_calculator.php` | Shell B · Calculator | Session | **302 Live -> `/agent-login.php?red=1` (`2 B`, `462 ms` EVEN WHILE AUTHENTICATED)** | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 88 | `GET` | `/all-visas.php` | Shell B · Visas | Session | **200 Live (`84,064 B`, `930 ms`; `<title>...Agent1...</title>`, 0 live visas)** | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 89 | `GET` | `/transport-rates.php` | Shell B · Transport | Session | **404 Live (`4,511 B`, `712 ms`; absent route)** | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 90 | `GET` | `/about-us.php` | Shell B · Public | Public | **200 Live (`38,031 B`, `660 ms`; `<title>About Us - Fly Etimad</title>`)** | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 91 | `GET` | `/contact-us.php` | Shell B · Public | Public | **200 Live (`42,241 B`, `686 ms`; `<title>Contact Us - Fly Etimad</title>`)** | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 92 | `GET` | `/robots.txt` | Root · SEO | Public | **404 Live (`4,511 B`, `529 ms`; Hostinger 404 HTML page)** | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 93 | `GET` | `/sitemap.xml` | Root · SEO | Public | **404 Live (`4,511 B`, `481 ms`; Hostinger 404 HTML page)** | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 94 | `POST` | `/makkah-hotels-rates.php` | Shell B · Hotels | Session | Static (Sidebar filter self-POST: `rating`, `distance`, `hotel`, `subtn`) | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 95 | `POST` | `/madina-hotels-rates.php` | Shell B · Hotels | Session | Static (Sidebar filter self-POST: `rating`, `distance`, `hotel`, `subtn`) | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |
| 96 | `POST` | `/all-visas.php` | Shell B · Visas | Session | Static (**WRITE — NEVER CALLED**; `book_now_visa` multipart + `book_now` forms) | [hotels-visas-and-public.md](./hotels-visas-and-public.md) |

---

## 3. Captured Static Asset Fetch & Excluded Template Artifacts

### 3.1 Static Asset Fetch Reconciling Request #56 of 59
| # | Method | Path (`alsaboorportal.com`) | Status | Bytes | Latency | Forensic Note |
| :-: | :---: | :--- | :-: | --: | --: | :--- |
| S1 | `GET` | `/js/scripts.js` | `200` | `5,299` | `530 ms` | Verbatim Book Your Travel jQuery theme bundle (identical byte-for-byte `5,299 B` to `b2b-kpttravels.com/js/scripts.js`!); exposes generic `#contactform` `$.post(action, ...)` helper and `.datepicker` / `#slider` / `#nav.slimmenu` initializers. |

### 3.2 Excluded Third-Party Template Contamination URLs (Never Contacted)
Because `alsaboorportal.com` shares the Pakistani **Journey Online** PHP codebase with KPT Travels, Fly-Etimad, Agent1, and Al-Saqib Travels, two cross-domain artifacts appear verbatim in HTML templates and are excluded from Al-Saboor's `96`-contract count:
- `https://agent1.pk/all-visas.php` (hardcoded link inside `/all-visas.php`)
- `https://alsaqibtravels.com/assets/img/makkah-card.jpg` (hotlinked promotional card image on authenticated `/index.php`, `SEC-07`)
