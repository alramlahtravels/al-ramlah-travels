# 04 — UpSky Complete Endpoint & API Catalog (Index)

UpSky (`https://upsky.pk`) does **not** expose a versioned REST/OpenAPI JSON backend. Instead, it combines **server-rendered PHP HTML documents**, **HTML-fragment AJAX endpoints** (`jQuery .load()` / `$.ajax`), **selective JSON AJAX endpoints** (`trate.php`, `ajax_api_call.php`, `ajax-book1.php`), and **multipart/urlencoded PHP form POST handlers**.

All endpoints below require an authenticated `Cookie: PHPSESSID=<REDACTED>` unless marked **Public**.

---

## Domain Endpoint Index (49 Distinct PHP/Crawler Paths / 71 HTTP Route-Mode Contracts)

| Domain File | Endpoints Covered | Paths | Contracts |
| :--- | :--- | :-: | :-: |
| **[auth.md](./auth.md)** | `GET /`, `GET /agent-login.php`, `POST /agent-login.php` (`2` modes: login & `sendpassword` recovery), `GET /agent-registration-new.php`, `GET /logout.php`, `GET/POST /newusers/change-password.php`, `GET/POST /newusers/my-profile.php` | **6** | **10** |
| **[packages.md](./packages.md)** | `GET /package2/index.php`, `GET /package2/confirm-package-old.php` (9 diverse samples & all 90–102 hidden input names), `POST /package2/confirm-package-old.php` *(mutating, static)*, `GET /package2/poster.php` (full DOM/template/export spec), `GET /package/index.php`, `GET /package/index-v2.php` | **5** | **6** |
| **[tickets.md](./tickets.md)** | `GET/POST /all-departure-umrah.php` (SSR + `#form_submit`), `GET/POST /groups-by-filter-new.php` (V2 shell + `#form_submit`), `GET /ajax-groups-new.php` (all 12 regional query combinations), `POST /ajax_view_detail.php` (`2` modes: `testing=tabel` & `test=seats`), `POST /ajax_api_call.php` (`2` modes: `for seats slot` verified live & `for hold seats` static), `GET /compact_view.php`, `GET /all-departure.php`, `GET /uaeoneway-group-booking.php` (`404`), `POST /ajax-book1.php` *(legacy mutating)* | **9** | **13** |
| **[hotels-and-calculator.md](./hotels-and-calculator.md)** | `GET /umrah_calculator.php`, `POST /ajax_index.php` (`2` modes: `for hotels` & `for rooms` verified live), `POST /transport.php` (all 3 vehicles), `POST /trate.php` (100% of vehicle × route JSON rates), `POST /confirm-package.php` *(mutating, static)*, `GET/POST /makkah-hotels-rates.php` (`POST` verified live), `GET/POST /madina-hotels-rates.php` (`POST` verified live) | **7** | **10** |
| **[bookings-and-ledger.md](./bookings-and-ledger.md)** | `GET/POST /newusers/index.php` (dashboard + inline profile `POST`), `GET/POST /newusers/all-bookings.php`, `GET/POST /newusers/all-airline_booking.php`, `GET/POST /newusers/all-airline_booking-umrah.php`, `GET /newusers/package-booking.php`, `GET /newusers/package-booking-full.php`, `GET/POST /newusers/all-umrah_booking.php`, `GET /newusers/bank-details.php`, `GET/POST /newusers/pay_payments.php` (`GET` + `3` `POST` forms: `submit_pay`, `filter`, `upload_visa`), `GET/POST /newusers/user_ledger.php` (`GET` + `filter` `2024–2027` + admin `update_pay`), `GET /newusers/ledpdf.php`, `GET /newusers/view_received.php`, `GET /newusers/all-hotelbooking.php`, `GET /newusers/all-visabooking.php`, `GET /newusers/all-tours.php`, `GET /newusers/all-airline_circular.php`, `GET /newusers/all-excrusion.php` (`302`) | **17** | **27** |
| **[utilities.md](./utilities.md)** | `GET /index.php`, `GET /contact-us.php`, `GET /my-bookings.php` (`302`), `GET /robots.txt` (`404`), `GET /sitemap.xml` (`200` HTML fallback) *(plus 6 first-party `/assets/*` & `/images/*` static asset families)* | **5** | **5** |
| **Total** | **100% reconciled across all 6 domain files** | **49** | **71** |

> **Total**: **71 distinct HTTP route/mode contracts** across **49 distinct PHP & crawler paths** (`6 + 5 + 9 + 7 + 17 + 5 = 49` paths; `10 + 6 + 13 + 10 + 27 + 5 = 71` contracts), plus 6 static asset path families in [utilities.md](./utilities.md).
> **Read-Only Guarantee**: Every live test in this catalog executed ONLY `GET` requests or read-only lookup/filter `POST` requests (`ajax_view_detail.php`, `ajax_api_call.php` `for seats slot` mode, `ajax_index.php`, `transport.php`, `trate.php`, `*-hotels-rates.php` filter, `newusers/*` date filters). All mutating `POST` endpoints (`confirm-package-old.php` POST, `ajax-book1.php`, `ajax_api_call.php` hold mode, `pay_payments.php` submit, `confirm-package.php`) were documented exclusively via static HTML/JS form forensics without ever firing a write request.
