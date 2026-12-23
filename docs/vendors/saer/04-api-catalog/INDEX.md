# 04 — SAER.PK Complete API Catalog Master Index (`api.saer.pk` + `saer.pk`)

> **Primary API Base URL**: `https://api.saer.pk` (**FastAPI / Uvicorn** behind `via: 1.1 Caddy`, `alt-svc: h3=":443"`, MongoDB 24-hex ObjectId backend, `/openapi.json` disabled `404`).
> **Companion B2C Origin**: `https://saer.pk` (**SvelteKit** SSR behind Caddy, `saer_s` 12h `HttpOnly` cookie, 7 same-origin `/api/*` routes).
> **Auth Header (`api.saer.pk`)**: `Authorization: Bearer <REDACTED_JWT>` (HS256, 8h TTL, rotated every 12m via `POST /api/auth/refresh`, 21 live granted `agency.*` permissions).
> **Reconciled Coverage**: **121 unique `METHOD + path` route/mode contracts** across **6 domain catalog files** (**31 live-verified** via strictly read-only paced requests at `2.81 req/min` cumulative / peak `5 req/60s`, zero mutations + **90 statically decompiled** across 100% of `agent.saer.pk` [8 JS chunks] and `saer.pk` SvelteKit bundles).
> **Live Rate-Limit Proof**: Even at `2.81 req/min` (`13–19s` gap), `api.saer.pk` enforces an application-level **`~180–200 req/hr`** quota on `/api/public-packages/flight-board` (live `HTTP 429` at `10:54:59Z` with `retry-after: 2103` = `35m 03s` lockout; zero `X-RateLimit-*` warning headers on `200 OK` responses). See [../10-exhaustive-catalog-census-and-edge-cases.md](../10-exhaustive-catalog-census-and-edge-cases.md).
> **100% Count Parity Guarantee**: Every single one of the **121** contracts has exactly **1 dedicated row** in the Master Endpoint Matrix below, and every domain file's total and live-verified count sum identically (`28 + 19 + 15 + 30 + 17 + 12 = 121`; `10 + 8 + 5 + 0 + 4 + 4 = 31` live).

---

## 1. Domain Catalog Summary

| Domain File | Total Contracts | Live Verified | Static Only | Primary Sync / Operational Scope |
| :--- | :---: | :---: | :---: | :--- |
| **[auth-and-agency.md](./auth-and-agency.md)** | **28** | **10** | 18 | Unified login, 12m JWT refresh, 2FA TOTP, Admin impersonation, zero-CAPTCHA registration, profile/contacts/password/logo/email-OTP, display markup, **`NEW AGENCIES DISCOUNT` (`PKR 16k`)**, Direct-Agency KYC (7 docs), guides (7), notices (1), behavioral telemetry. |
| **[umrah-packages.md](./umrah-packages.md)** | **19** | **8** | 11 | **PRIMARY SYNC TARGET**: `flight-board` (`404` flights / `40` hotels / `71,850` combos, `403` unauth), `?flight=` per-flight expansion, `flight-board/match`, `public-packages/search` (`With-Flight` + `Land-Only` `207` pkgs), unauth `search-result/:sid`, `hotel-stays` (`19+21` SAR tariffs), `umrah-orders/{quote,read-passport,book,send-to-desk,cancel,own-flight,hotel-voucher}`, `umrah-bookings/` & public voucher JSON/PDF. |
| **[group-tickets.md](./group-tickets.md)** | **15** | **5** | 10 | **SECONDARY SYNC TARGET**: `flights/agency` (`689–691` tickets across 7 upstream portals; ignores `offset=`), `flights/seats` live check, `umrah-seats/summary` (`405` flights / `7,937` seats), admin `fare-offer`, `ticket-bookings/` CRUD/pay-ledger/PDF/6h remake & schedule alerts. |
| **[gds-flights.md](./gds-flights.md)** | **30** | **0** | 30 | Multi-GDS/NDC flight search, branded fares, validation, baggage/meal/seat-map ancillaries, PNR book/detail/issue/cancel/reprice/void/PDFs, 7-endpoint refund-request desk workflow, and `render-pdf`/`render-image` HTML brochure renderers *(not probed: account lacks `agency.flight_*` perms)*. |
| **[payments-and-ledger.md](./payments-and-ledger.md)** | **17** | **4** | 13 | Prepaid wallet balance (`0`), double-entry agency & branch statements (JSON/PDF), SAER & agency bank accounts (3 org accounts), bank-slip deposits (`[]`), and Area-Agent Pay-Public POS (`bank-transfers/*` & `public-pay/*`). |
| **[public-site-and-utilities.md](./public-site-and-utilities.md)** | **12** | **4** | 8 | Master airlines (`1,219` active via `others/flight-iata`), public airport lookup (`city-iata`), 5-platform marketing pixels, guide MP4 media, `saer.pk` B2C WhatsApp/Email OTP & `manage-booking`/`client-error`, and `/openapi.json` (`404`). |
| **Total** | **121** | **31** | **90** | **100% reconciled 1:1 across all 6 domain files and the 121-row matrix below.** |

---

## 2. Complete Master Endpoint Matrix (All 121 Unique Contracts)

| # | Method | Path | Surface | Auth | Observed Status / Mode | Domain File |
| :-: | :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | `POST` | `/api/agencies/unified-login` | Agent SPA | Public | **200 Live (3,095 B, 21 perms, HS256 8h JWT)** | [auth-and-agency.md](auth-and-agency.md) |
| 2 | `POST` | `/api/auth/login` | Headless / Legacy Client (`saer-mcp`) | Public | **200 Live (`request-log.jsonl` #11, 2,524 ms)** | [auth-and-agency.md](auth-and-agency.md) |
| 3 | `POST` | `/api/auth/refresh` | Agent SPA | Bearer | Static (12m Bearer-to-Bearer rotation) | [auth-and-agency.md](auth-and-agency.md) |
| 4 | `POST` | `/api/2fa/activate` | Agent SPA | Setup Token | Static (Mutation: 6-digit TOTP setup) | [auth-and-agency.md](auth-and-agency.md) |
| 5 | `POST` | `/api/2fa/verify` | Agent SPA | Challenge Token | Static (Mutation: 6-digit TOTP verify) | [auth-and-agency.md](auth-and-agency.md) |
| 6 | `POST` | `/api/agencies/impersonate/exchange` | Agent SPA | Impersonate Code | Static (Admin `?impersonate=` exchange) | [auth-and-agency.md](auth-and-agency.md) |
| 7 | `GET` | `/api/agency-registration/config` | Agent SPA | Public | **200 Live (37 B: enabled=true, auto_activate=true)** | [auth-and-agency.md](auth-and-agency.md) |
| 8 | `POST` | `/api/agency-registration/register` | Agent SPA | Public | Static (Mutation: zero-CAPTCHA signup) | [auth-and-agency.md](auth-and-agency.md) |
| 9 | `GET` | `/api/agencies/me` | Agent SPA | Bearer | **200 Live (1,034 B: profile + discount_group_id)** | [auth-and-agency.md](auth-and-agency.md) |
| 10 | `PUT` | `/api/agencies/me` | Agent SPA | Bearer | Static (Mutation: details / contacts / password) | [auth-and-agency.md](auth-and-agency.md) |
| 11 | `POST` | `/api/agencies/me/logo` | Agent SPA | Bearer | Static (Mutation: multipart `<=2MB` logo) | [auth-and-agency.md](auth-and-agency.md) |
| 12 | `POST` | `/api/agencies/me/email-change/send-otp` | Agent SPA | Bearer | Static (Mutation: one-time email change OTP) | [auth-and-agency.md](auth-and-agency.md) |
| 13 | `POST` | `/api/agencies/me/email-change/verify` | Agent SPA | Bearer | Static (Mutation: 6-digit email OTP verify) | [auth-and-agency.md](auth-and-agency.md) |
| 14 | `GET` | `/api/agencies/me/markup` | Agent SPA | Bearer | **200 Live (29 B: `{group_tickets:0, umrah:0}`)** | [auth-and-agency.md](auth-and-agency.md) |
| 15 | `PUT` | `/api/agencies/me/markup` | Agent SPA | Bearer | Static (Mutation: display markup `0..1M`) | [auth-and-agency.md](auth-and-agency.md) |
| 16 | `GET` | `/api/discounts/:discountGroupId` | Agent SPA | Bearer | **200 Live (478 B: NEW AGENCIES DISCOUNT 16,000 PKR)** | [auth-and-agency.md](auth-and-agency.md) |
| 17 | `GET` | `/api/agency-direct/me` | Agent SPA | Bearer | **200 Live (1,499 B: status=none, 7 KYC doc types)** | [auth-and-agency.md](auth-and-agency.md) |
| 18 | `GET` | `/api/agency-direct/me/agreement-template` | Agent SPA | Bearer | **200 Live (264 B: PDF template metadata)** | [auth-and-agency.md](auth-and-agency.md) |
| 19 | `GET` | `/api/agency-direct/me/agreement-template/file` | Agent SPA | Bearer | Static (Binary PDF download, `75,284 B`) | [auth-and-agency.md](auth-and-agency.md) |
| 20 | `POST` | `/api/agency-direct/me/documents` | Agent SPA | Bearer | Static (Mutation: multipart KYC doc upload) | [auth-and-agency.md](auth-and-agency.md) |
| 21 | `DELETE` | `/api/agency-direct/me/documents/:docId` | Agent SPA | Bearer | Static (Mutation: delete uploaded KYC doc) | [auth-and-agency.md](auth-and-agency.md) |
| 22 | `POST` | `/api/agency-direct/me/apply` | Agent SPA | Bearer | Static (Mutation: submit Direct-Agency KYC) | [auth-and-agency.md](auth-and-agency.md) |
| 23 | `POST` | `/api/agency-direct/me/withdraw` | Agent SPA | Bearer | Static (Mutation: withdraw pending KYC) | [auth-and-agency.md](auth-and-agency.md) |
| 24 | `GET` | `/api/agency-guides/my` | Agent SPA | Bearer | **200 Live (14,591 B: 7 video training guides)** | [auth-and-agency.md](auth-and-agency.md) |
| 25 | `GET` | `/api/agency-notices/my/all` | Agent SPA | Bearer | **200 Live (926 B: 1 active PKR 16k notice)** | [auth-and-agency.md](auth-and-agency.md) |
| 26 | `POST` | `/api/agency-notices/my/:noticeId/seen` | Agent SPA | Bearer | Static (Mutation: mark notice seen) | [auth-and-agency.md](auth-and-agency.md) |
| 27 | `POST` | `/api/agency-notices/my/:noticeId/dismiss` | Agent SPA | Bearer | Static (Mutation: dismiss notice) | [auth-and-agency.md](auth-and-agency.md) |
| 28 | `POST` | `/api/agency-activity/events` | Agent SPA | Bearer | Static (Mutation: 2s batched telemetry) | [auth-and-agency.md](auth-and-agency.md) |
| 29 | `GET` | `/api/public-packages/flight-board` | Agent SPA | Bearer (`403` unauth) | **200 Live (2.64 MB, 404 flights, 40 hotels) / 403 Unauth** | [umrah-packages.md](umrah-packages.md) |
| 30 | `GET` | `/api/public-packages/flight-board?flight=:flightId` | Agent SPA | Bearer | **200 Live (Full per-flight hotel matrix expansion)** | [umrah-packages.md](umrah-packages.md) |
| 31 | `POST` | `/api/public-packages/flight-board/match` | Agent SPA | Bearer | **200 Live (51.6 KB, hotel/room facet match)** | [umrah-packages.md](umrah-packages.md) |
| 32 | `POST` | `/api/public-packages/search` | Agent SPA | Bearer (Optional) | **200 Live (With-Flight + Land-Only 207 pkgs, CWB/Inf)** | [umrah-packages.md](umrah-packages.md) |
| 33 | `GET` | `/api/public-packages/search-result/:sid` | Agent SPA | **Public (No Auth!)** | **200 Live Unauth (1,468 B) & Auth (4,530 B, 1h TTL)** | [umrah-packages.md](umrah-packages.md) |
| 34 | `POST` | `/api/public-packages/hotel-stays` | Agent SPA | Bearer | **200 Live (21.6 KB: 19 Makkah + 21 Madinah rates)** | [umrah-packages.md](umrah-packages.md) |
| 35 | `POST` | `/api/public-packages/hotel-stays/choose` | Agent SPA | Bearer | Static (Commits multi-stay choices into `sid`) | [umrah-packages.md](umrah-packages.md) |
| 36 | `POST` | `/api/umrah-orders/quote` | Agent SPA | Bearer | **200 Live (Land 177 B & With-Flight 412 B itemized lines)** | [umrah-packages.md](umrah-packages.md) |
| 37 | `POST` | `/api/umrah-orders/read-passport` | Agent SPA | Bearer | Static (Mutation/OCR: multipart passport scan) | [umrah-packages.md](umrah-packages.md) |
| 38 | `POST` | `/api/umrah-orders/book` | Agent SPA | Bearer | Static (Mutation: places order prior to desk confirm) | [umrah-packages.md](umrah-packages.md) |
| 39 | `GET` | `/api/umrah-orders/:orderId` | Agent SPA | Bearer | Static (Umrah order detail) | [umrah-packages.md](umrah-packages.md) |
| 40 | `POST` | `/api/umrah-orders/:orderId/send-to-desk` | Agent SPA | Bearer | Static (Mutation: holds ledger funds & sends to desk) | [umrah-packages.md](umrah-packages.md) |
| 41 | `POST` | `/api/umrah-orders/:orderId/cancel` | Agent SPA | Bearer | Static (Mutation: free cancel pre-desk) | [umrah-packages.md](umrah-packages.md) |
| 42 | `PUT` | `/api/umrah-orders/:orderId/own-flight` | Agent SPA | Bearer | Static (Mutation: attach own-flight PNR/legs) | [umrah-packages.md](umrah-packages.md) |
| 43 | `GET` | `/api/umrah-orders/:orderId/hotel-voucher` | Agent SPA | Bearer | Static (Binary Hotel Voucher PDF) | [umrah-packages.md](umrah-packages.md) |
| 44 | `GET` | `/api/umrah-bookings/` | Agent SPA | Bearer | **200 Live (2 B: `[]` empty history)** | [umrah-packages.md](umrah-packages.md) |
| 45 | `POST` | `/api/umrah-bookings/:bookingId/pay-ledger` | Agent SPA | Bearer | Static (Mutation: settle Umrah booking via ledger) | [umrah-packages.md](umrah-packages.md) |
| 46 | `GET` | `/api/umrah-bookings/public/voucher/:token` | Agent SPA (Public) | Public | Static (Public voucher verification JSON, `SEC-08`) | [umrah-packages.md](umrah-packages.md) |
| 47 | `GET` | `/api/umrah-bookings/public/voucher/:token/pdf` | Agent SPA (Public) | Public | Static (Public binary Hotel Voucher PDF) | [umrah-packages.md](umrah-packages.md) |
| 48 | `GET` | `/api/flights/agency` | Agent SPA | Bearer | **200 Live (689–691 tickets, ignores `offset=`)** | [group-tickets.md](group-tickets.md) |
| 49 | `POST` | `/api/flights/seats` | Agent SPA | Bearer | **200 Live (484 B: batch real-time seat check)** | [group-tickets.md](group-tickets.md) |
| 50 | `GET` | `/api/flights/umrah-seats/summary` | Agent SPA | Bearer (Optional) | **200 Live (128 KB: 58 dates, 405 flights, 7,937 seats)** | [group-tickets.md](group-tickets.md) |
| 51 | `PUT` | `/api/flights/:flightId/fare-offer` | Agent SPA (Imp) | Bearer (Admin Imp) | Static (Mutation: admin time-limited fare offer) | [group-tickets.md](group-tickets.md) |
| 52 | `DELETE` | `/api/flights/:flightId/fare-offer` | Agent SPA (Imp) | Bearer (Admin Imp) | Static (Mutation: withdraw fare offer) | [group-tickets.md](group-tickets.md) |
| 53 | `GET` | `/api/ticket-bookings/` | Agent SPA | Bearer | **200 Live (2 B: `[]` empty history)** | [group-tickets.md](group-tickets.md) |
| 54 | `POST` | `/api/ticket-bookings/` | Agent SPA | Bearer | Static (Mutation: create group ticket booking) | [group-tickets.md](group-tickets.md) |
| 55 | `GET` | `/api/ticket-bookings/:bookingId` | Agent SPA | Bearer | Static (Group ticket booking detail) | [group-tickets.md](group-tickets.md) |
| 56 | `DELETE` | `/api/ticket-bookings/:bookingId` | Agent SPA | Bearer | Static (Mutation: free cancel pre-desk) | [group-tickets.md](group-tickets.md) |
| 57 | `POST` | `/api/ticket-bookings/:bookingId/pay-ledger` | Agent SPA | Bearer | Static (Mutation: send to desk & deduct wallet) | [group-tickets.md](group-tickets.md) |
| 58 | `GET` | `/api/ticket-bookings/:bookingId/invoice-pdf` | Agent SPA | Bearer | Static (Binary PDF: `?show_prices=true\|false`) | [group-tickets.md](group-tickets.md) |
| 59 | `GET` | `/api/ticket-bookings/:bookingId/remake-quote` | Agent SPA | Bearer | Static (6h expired-booking remake quote) | [group-tickets.md](group-tickets.md) |
| 60 | `POST` | `/api/ticket-bookings/:bookingId/remake` | Agent SPA | Bearer | Static (Mutation: `?accept_price_change=true\|false`) | [group-tickets.md](group-tickets.md) |
| 61 | `GET` | `/api/ticket-bookings/my/schedule-alerts` | Agent SPA | Bearer | **200 Live (13 B: `{alerts:[]}`, 5m poll)** | [group-tickets.md](group-tickets.md) |
| 62 | `POST` | `/api/ticket-bookings/:bookingId/schedule-change/acknowledge` | Agent SPA | Bearer | Static (Mutation: acknowledge schedule change) | [group-tickets.md](group-tickets.md) |
| 63 | `POST` | `/api/flight-search/agency-search` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (GDS multi-city/return/one-way search) | [gds-flights.md](gds-flights.md) |
| 64 | `POST` | `/api/flight-search/branded-fares` | Agent SPA (GDS) | Bearer (Optional) | Static (On-demand GDS branded fare families) | [gds-flights.md](gds-flights.md) |
| 65 | `POST` | `/api/flight-search/agency/validate` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Pre-book GDS fare validation) | [gds-flights.md](gds-flights.md) |
| 66 | `POST` | `/api/flight-search/ancillary/baggage` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (GDS ancillary baggage options) | [gds-flights.md](gds-flights.md) |
| 67 | `POST` | `/api/flight-search/ancillary/meal` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (GDS ancillary meal options) | [gds-flights.md](gds-flights.md) |
| 68 | `POST` | `/api/flight-search/seat-map` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Pre/post-book GDS aircraft seat map) | [gds-flights.md](gds-flights.md) |
| 69 | `POST` | `/api/flight-search/agency/validate-ancillary` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Validate GDS ancillaries, `supplierCode\|\|11`) | [gds-flights.md](gds-flights.md) |
| 70 | `POST` | `/api/flight-search/agency/book` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: create GDS PNR) | [gds-flights.md](gds-flights.md) |
| 71 | `POST` | `/api/flight-search/update-ancillary` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: post-book seat/ancillary) | [gds-flights.md](gds-flights.md) |
| 72 | `GET` | `/api/flight-search/bookings` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Paginated GDS bookings history) | [gds-flights.md](gds-flights.md) |
| 73 | `GET` | `/api/flight-search/bookings/:bookingId` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (GDS booking record) | [gds-flights.md](gds-flights.md) |
| 74 | `PATCH` | `/api/flight-search/bookings/:bookingId` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: sync `eTicketNo` & `status: "TK"`) | [gds-flights.md](gds-flights.md) |
| 75 | `POST` | `/api/flight-search/booking-detail` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Live `tripDetailRS` supplier refresh) | [gds-flights.md](gds-flights.md) |
| 76 | `GET` | `/api/flight-search/bookings/:bookingId/issue-route` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Direct vs offline ticketing mode) | [gds-flights.md](gds-flights.md) |
| 77 | `POST` | `/api/flight-search/bookings/:bookingId/issue` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: issue e-ticket, `402` if short) | [gds-flights.md](gds-flights.md) |
| 78 | `POST` | `/api/flight-search/bookings/:bookingId/cancel` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: cancel GDS PNR) | [gds-flights.md](gds-flights.md) |
| 79 | `POST` | `/api/flight-search/bookings/:bookingId/reprice` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Reprice held GDS booking) | [gds-flights.md](gds-flights.md) |
| 80 | `POST` | `/api/flight-search/bookings/:bookingId/reprice/apply` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: apply repriced GDS fare) | [gds-flights.md](gds-flights.md) |
| 81 | `GET` | `/api/flight-search/bookings/:bookingId/void-eligibility` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Check same-day ticket void window) | [gds-flights.md](gds-flights.md) |
| 82 | `POST` | `/api/flight-search/bookings/:bookingId/void-request` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: request ticket void) | [gds-flights.md](gds-flights.md) |
| 83 | `GET` | `/api/flight-search/bookings/:bookingId/pdf/:docType` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Binary PDF: `eticket` / `invoice`) | [gds-flights.md](gds-flights.md) |
| 84 | `GET` | `/api/flight-search/bookings/:bookingId/refund-request` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Fetch refund/reissue thread & history) | [gds-flights.md](gds-flights.md) |
| 85 | `POST` | `/api/flight-search/bookings/:bookingId/refund-request` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: open refund/reissue request) | [gds-flights.md](gds-flights.md) |
| 86 | `POST` | `/api/flight-search/refund-requests/:reqId/agency-resolve` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: mark refund thread resolved) | [gds-flights.md](gds-flights.md) |
| 87 | `POST` | `/api/flight-search/refund-requests/:reqId/offer/accept` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: accept refund/reissue offer) | [gds-flights.md](gds-flights.md) |
| 88 | `POST` | `/api/flight-search/refund-requests/:reqId/offer/reject` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: reject refund/reissue offer) | [gds-flights.md](gds-flights.md) |
| 89 | `POST` | `/api/flight-search/refund-requests/:reqId/reply` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: post reply to refund thread) | [gds-flights.md](gds-flights.md) |
| 90 | `POST` | `/api/flight-search/refund-requests/:reqId/upload-image` | Agent SPA (GDS) | Bearer (`flight_*`) | Static (Mutation: attach image to refund thread) | [gds-flights.md](gds-flights.md) |
| 91 | `POST` | `/api/flight-search/render-pdf` | Agent SPA | Bearer (Optional) | Static (HTML->PDF flyer renderer, `SEC-03`) | [gds-flights.md](gds-flights.md) |
| 92 | `POST` | `/api/flight-search/render-image` | Agent SPA | Bearer (Optional) | Static (HTML->PNG flyer renderer, `SEC-03`) | [gds-flights.md](gds-flights.md) |
| 93 | `GET` | `/api/finance/reports/agency-balance` | Agent SPA | Bearer | **200 Live (15 B: `{balance: 0}`)** | [payments-and-ledger.md](payments-and-ledger.md) |
| 94 | `GET` | `/api/finance/reports/agency-statement` | Agent SPA | Bearer | **200 Live (168 B: 0 rows, opening/current=0)** | [payments-and-ledger.md](payments-and-ledger.md) |
| 95 | `GET` | `/api/finance/reports/agency-statement/pdf` | Agent SPA | Bearer | Static (Binary `Account-Statement.pdf`) | [payments-and-ledger.md](payments-and-ledger.md) |
| 96 | `GET` | `/api/finance/reports/branch-statement` | Agent SPA (Branch) | Bearer (Branch) | Static (Branch-persona ledger statement) | [payments-and-ledger.md](payments-and-ledger.md) |
| 97 | `GET` | `/api/bank-accounts/` | Agent SPA | Bearer | **200 Live (1,428 B: `?include_system=true`, 3 banks)** | [payments-and-ledger.md](payments-and-ledger.md) |
| 98 | `POST` | `/api/bank-accounts/` | Agent SPA | Bearer | Static (Mutation: create agency bank account) | [payments-and-ledger.md](payments-and-ledger.md) |
| 99 | `PUT` | `/api/bank-accounts/:accountId` | Agent SPA | Bearer | Static (Mutation: update agency bank account) | [payments-and-ledger.md](payments-and-ledger.md) |
| 100 | `DELETE` | `/api/bank-accounts/:accountId` | Agent SPA | Bearer | Static (Mutation: delete agency bank account) | [payments-and-ledger.md](payments-and-ledger.md) |
| 101 | `GET` | `/api/payments/` | Agent SPA | Bearer | **200 Live (2 B: `[]` deposit history)** | [payments-and-ledger.md](payments-and-ledger.md) |
| 102 | `POST` | `/api/payments/` | Agent SPA | Bearer | Static (Mutation: multipart deposit slip) | [payments-and-ledger.md](payments-and-ledger.md) |
| 103 | `GET` | `/api/bank-transfers/accounts/:agencyOrScope` | Agent SPA (Area POS) | Bearer | Static (Saved payer accounts for POS) | [payments-and-ledger.md](payments-and-ledger.md) |
| 104 | `GET` | `/api/bank-transfers/ref` | Agent SPA (Area POS) | Bearer | Static (`?ref=` transfer ref duplicate check) | [payments-and-ledger.md](payments-and-ledger.md) |
| 105 | `POST` | `/api/bank-transfers/slip` | Agent SPA (Area POS) | Bearer | Static (Mutation: upload POS bank transfer slip) | [payments-and-ledger.md](payments-and-ledger.md) |
| 106 | `GET` | `/api/public-pay/lookup` | Agent SPA (Area POS) | Bearer (`pay_public`) | Static (`?ref=` B2C order lookup) | [payments-and-ledger.md](payments-and-ledger.md) |
| 107 | `POST` | `/api/public-pay/:bookingId/check` | Agent SPA (Area POS) | Bearer (`pay_public`) | Static (Live fare re-check pre-settlement) | [payments-and-ledger.md](payments-and-ledger.md) |
| 108 | `POST` | `/api/public-pay/:bookingId/pay` | Agent SPA (Area POS) | Bearer (`pay_public`) | Static (Mutation: settle B2C order via cash/bank) | [payments-and-ledger.md](payments-and-ledger.md) |
| 109 | `GET` | `/api/public-pay/paid` | Agent SPA (Area POS) | Bearer (`paid_public`) | Static (`?page=&per_page=` settled POS log) | [payments-and-ledger.md](payments-and-ledger.md) |
| 110 | `GET` | `/api/others/flight-iata` | Agent SPA | Bearer | **200 Live (371 KB: `?is_active=true`, 1,219 airlines)** | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 111 | `GET` | `/api/public/city-iata` | Agent SPA | Public | **200 Live (`?search=LHE[15]/JED[3]/a[18]`)** | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 112 | `GET` | `/api/marketing/pixels/public` | Agent SPA | Public | **200 Live (587 B: 5 tracking platforms)** | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 113 | `GET` | `/api/agency-guides/media/:filename` | Agent SPA | Public / Asset | Static (7 MP4 videos + 7 JPG posters) | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 114 | `POST` | `/api/auth/whatsapp/start` | Public Site (`saer.pk`) | Public (`saer_s`) | Static (B2C WhatsApp OTP start) | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 115 | `POST` | `/api/auth/whatsapp/check` | Public Site (`saer.pk`) | Public (`saer_s`) | Static (B2C WhatsApp OTP poll) | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 116 | `POST` | `/api/auth/email/start` | Public Site (`saer.pk`) | Public (`saer_s`) | Static (B2C Email OTP start) | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 117 | `POST` | `/api/auth/email/verify` | Public Site (`saer.pk`) | Public (`saer_s`) | Static (B2C Email 6-digit OTP verify) | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 118 | `POST` | `/api/auth/signout` | Public Site (`saer.pk`) | Cookie (`saer_s`) | Static (B2C SvelteKit signout) | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 119 | `POST` | `/api/manage-booking` | Public Site (`saer.pk`) | Public (`saer_s`) | Static (B2C lookup by ref + contact) | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 120 | `POST` | `/api/client-error` | Public Site (`saer.pk`) | Public | Static (B2C error telemetry, max 8/session) | [public-site-and-utilities.md](public-site-and-utilities.md) |
| 121 | `GET` | `/openapi.json` | API Probe | Public | **404 Live (Swagger/OpenAPI disabled in prod)** | [public-site-and-utilities.md](public-site-and-utilities.md) |
