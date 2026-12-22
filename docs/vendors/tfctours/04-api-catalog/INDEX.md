# 04 — API Catalog Master Index (`https://groups.tfctours.com/api` + Sibling Portals)

> **Primary Base URL**: `https://groups.tfctours.com/api`  
> **Transport**: Express.js REST JSON + NDJSON streaming (`?stream=true`) behind `nginx/1.24.0 (Ubuntu)` (`72.60.193.91`)  
> **Auth Headers**: `Authorization: Bearer <REDACTED>` — `localStorage.frontend_token` on Agency SPA (`index-B5Df6QDt.js`, 3.41 MB + 4 lazy chunks) and `localStorage.admin_token` on Admin SPA (`/admin-portal/assets/index-CkmpUoJf.js`, 4.37 MB + 2 lazy chunks)  
> **Reconciled Pass-2 Coverage**: **192 unique `METHOD + /api/...` endpoints** on `groups.tfctours.com` (**39 verified live** via strictly read-only captures + **153 statically extracted** across 100% of Agency & Admin bundles; **81** used by Agency SPA, **144** used by Admin SPA, **33** shared, **111** Admin-only) — **PLUS 14 sibling-portal endpoints** on `agent.tfctours.com` (11) and `www.tfctours.com` (3) documented in [../09-sibling-portals-and-gds.md](../09-sibling-portals-and-gds.md) (**206 total endpoints** across the 5-portal TFC ecosystem).  
> **100% Count Parity Guarantee**: Every single unique `METHOD + /api/...` pair has exactly **1 dedicated row** in the Master Endpoint Matrix below; zero wildcard or multi-method bundled rows exist, and the Domain Reference Summary sums identically (**`192` endpoints / `39` live-verified**).

---

## 1. Domain Reference Summary (`groups.tfctours.com/api`)

| Domain File | Endpoints | Live Verified | Agency SPA | Admin-Only | Scope |
| :--- | :---: | :---: | :---: | :---: | :--- |
| [auth.md](auth.md) | 49 | 7 | 19 | 30 | Login (`?auto=true` URL login), register (`plainPassword`!), profile, password reset/change, Agency sub-users (7), Admin sub-users (7, 56 perms), Admin agency directory & bulk controls (12), Excel/PDF agency exports (2), activity logs (`activity=all`, 822 logs) & types, team contacts CRUD (4), global marquee & per-provider booking-hold time slabs (6). |
| [packages.md](packages.md) | 33 | 4 | 7 | 26 | Umrah packages aggregator (`GET /api/umrahpackages/` — 604 pkgs) (1), `:id` (`500 CastError` on `ecrm_*`/`upsky_*`) (1), Admin `/umrahpackages/admin` + native CRUD + `internal-status` + `supplier-margin` / `package-margin` / `supplier-visibility` (8), Agency & Admin Umrah bookings + payment review + discounts + hold extension (11), Special offers CRUD (4), Package Visas CRUD (4), Package Transports CRUD (4). |
| [group-tickets.md](group-tickets.md) | 18 | 7 | 8 | 10 | Unified 8-vendor group tickets (`getUnifiedGroups` + `?stream=true`, 404 rows), unauthenticated `public/groups?stream=true` (357 rows, `upsky: 0`, 357 PNRs leaked!), SkyPass seat hold, native `group-ticketing` list (21 Private) & `:id` detail + Admin CRUD (5), Sector CRUD & drag-sort order (5), Airlines list + Admin CRUD (3), Booked seat maps (2). |
| [flights-iati.md](flights-iati.md) | 20 | 5 | 12 | 8 | Live-verified IATI airport lookup (`/airports`), live `LHE -> JED` search (`/search`, 249 flights / 8 PCCs / `office_id: 3376` / `audit.request_ip`), live `/flight-detail`, `/fare`, `/option` hold, `/order/:orderId`, Agency flight bookings & ISSUE/CANCEL request, `GET/POST /api/saved-passengers`, and 8 Admin IATI booking, manual ticket, `ZIP_VOUCHER_PRECHECK` issuance & Zip Accounts supplier ledger endpoints. |
| [calculators.md](calculators.md) | 31 | 5 | 12 | 19 | Umrah visa rates (`GET /api/ummrah-visa` + 4 Admin CRUD) (5), Tour visa rates (5), Transport route rates (5), Umrah calculator Agency/Public/PDF + Admin status & rate-override endpoints (9), Tour calculator Agency + Admin status & rate-override endpoints (6), Admin `POST /api/viewCity` (1). |
| [hotels-and-margins.md](hotels-and-margins.md) | 10 | 3 | 7 | 3 | Hotels catalog (`GET /api/hotels/all` — 30 hotels, SAR `rateSlabs`, `roomOptions`) + single/Admin CRUD (5), Global sector margin (`GET /api/sector/getMargin` + Admin `POST /api/sector/applyMargin`), Category margins (`GET /api/group-margin/all` → 404), and Admin 3-scope server-side `PricingRule` engine (`GET/POST /api/pricing-rules`). |
| [bookings-and-ledger.md](bookings-and-ledger.md) | 31 | 8 | 16 | 15 | Group ticket bookings Agency CRUD/cancel/counts/upload + 6 Admin status/discount/extend-hold/ticket-number/refund/bulk-price-on-call endpoints (14), Bank accounts list + 4 Admin CRUD/toggle endpoints (5), Payments & Agency/Admin ledger statements + CSV/Excel exports (9), and complete Zip Accounts ERP endpoints (3). |
| **Total (`groups.tfctours.com/api`)** | **192** | **39** | **81** | **111** | **100% reconciled 1:1 with the 192-row Master Endpoint Matrix below.** |

---

## 2. Companion & Sibling Portal Endpoints (Documented in Module 09)

| Portal Origin | Endpoints | Live Verified | Stack | Reference |
| :--- | :---: | :---: | :--- | :--- |
| `https://agent.tfctours.com` | 11 | 3 | White-labeled **IATI B2B Java EE / Spring Security** Multi-City GDS portal (`server: b2bi20`, Office `3800` / `3376`) | [../09-sibling-portals-and-gds.md](../09-sibling-portals-and-gds.md) |
| `https://www.tfctours.com` | 3 | 0 *(POST mutations)* | **Next.js 16 App Router (Turbopack)** on Vercel (`POST /api/contact`, `/api/umrah-quote`, `/api/tour-quote` + Turnstile + Resend) | [../09-sibling-portals-and-gds.md](../09-sibling-portals-and-gds.md) |
| `https://www.theflightcentre.pk` | — | Landing verified | White-labeled **IATI AeroBilet** B2C flight/hotel/transfer OTA (`server: aerobileti102`) | [../09-sibling-portals-and-gds.md](../09-sibling-portals-and-gds.md) |

---

## 3. Complete Master Endpoint Matrix (All 192 Unique `groups.tfctours.com/api` Endpoints)

| # | Method | Path | Surface | Auth | Observed Status / Mode | Domain File |
| :-: | :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | `GET` | `/api/activity-logs` | Shared (`Agency` + `Admin`) | Bearer (Parent/Admin) | **200 Live (822 total logs w/ activity=all)** | [auth.md](auth.md) |
| 2 | `GET` | `/api/activity-logs/types` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 3 | `GET` | `/api/activity-logs/users` | Shared (`Agency` + `Admin`) | Bearer (Parent/Admin) | **200 Live (1 user)** | [auth.md](auth.md) |
| 4 | `GET` | `/api/agent-sub-users` | Agency SPA (`/`) | Bearer (Parent/Admin) | **200 Live (0 rows)** | [auth.md](auth.md) |
| 5 | `POST` | `/api/agent-sub-users` | Agency SPA (`/`) | Bearer (Parent/Admin) | Static (Mutation / Detail) | [auth.md](auth.md) |
| 6 | `DELETE` | `/api/agent-sub-users/:id` | Agency SPA (`/`) | Bearer (Parent/Admin) | Static (Mutation / Detail) | [auth.md](auth.md) |
| 7 | `PUT` | `/api/agent-sub-users/:id` | Agency SPA (`/`) | Bearer (Parent/Admin) | Static (Mutation / Detail) | [auth.md](auth.md) |
| 8 | `GET` | `/api/agent-sub-users/:id/credentials` | Agency SPA (`/`) | Bearer (Parent/Admin) | Static (Mutation / Detail) | [auth.md](auth.md) |
| 9 | `POST` | `/api/agent-sub-users/:id/reset-password` | Agency SPA (`/`) | Bearer (Parent/Admin) | Static (Mutation / Detail) | [auth.md](auth.md) |
| 10 | `POST` | `/api/agent-sub-users/:id/send-credentials` | Agency SPA (`/`) | Bearer (Parent/Admin) | Static (Mutation / Detail) | [auth.md](auth.md) |
| 11 | `POST` | `/api/auth/admin/change-user-password` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 12 | `POST` | `/api/auth/change-password` | Shared (`Agency` + `Admin`) | Bearer | Static (Mutation / Detail) | [auth.md](auth.md) |
| 13 | `POST` | `/api/auth/forgot-password` | Shared (`Agency` + `Admin`) | Public | Static (Mutation / Detail) | [auth.md](auth.md) |
| 14 | `POST` | `/api/auth/login` | Shared (`Agency` + `Admin`) | Public | **200 Live (Pass 1 & 2)** | [auth.md](auth.md) |
| 15 | `POST` | `/api/auth/logout` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [auth.md](auth.md) |
| 16 | `GET` | `/api/auth/profile` | Shared (`Agency` + `Admin`) | Bearer | **401 Guest / 200 Live** | [auth.md](auth.md) |
| 17 | `PUT` | `/api/auth/profile` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [auth.md](auth.md) |
| 18 | `POST` | `/api/auth/register` | Agency SPA (`/`) | Public | Static (Mutation / Detail) | [auth.md](auth.md) |
| 19 | `POST` | `/api/auth/reset-password` | Shared (`Agency` + `Admin`) | Public | Static (Mutation / Detail) | [auth.md](auth.md) |
| 20 | `GET` | `/api/auth/users` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 21 | `DELETE` | `/api/auth/users/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 22 | `GET` | `/api/auth/users/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 23 | `PUT` | `/api/auth/users/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 24 | `PATCH` | `/api/auth/users/:id/price-on-call` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 25 | `PATCH` | `/api/auth/users/:id/recover` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 26 | `POST` | `/api/auth/users/:id/send-credentials` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 27 | `PATCH` | `/api/auth/users/:id/show-booking-now` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 28 | `PATCH` | `/api/auth/users/:id/status` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 29 | `PATCH` | `/api/auth/users/bulk-show-booking-now` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 30 | `GET` | `/api/auth/users/deleted` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 31 | `GET` | `/api/export/users/excel` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 32 | `GET` | `/api/export/users/pdf` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 33 | `GET` | `/api/global-settings` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 34 | `POST` | `/api/global-settings/booking-hold/time-slabs` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 35 | `DELETE` | `/api/global-settings/booking-hold/time-slabs/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 36 | `PUT` | `/api/global-settings/booking-hold/time-slabs/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 37 | `GET` | `/api/global-settings/marquee` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (443 B)** | [auth.md](auth.md) |
| 38 | `PUT` | `/api/global-settings/marquee` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 39 | `GET` | `/api/sub-users` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 40 | `POST` | `/api/sub-users` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 41 | `DELETE` | `/api/sub-users/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 42 | `GET` | `/api/sub-users/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 43 | `PUT` | `/api/sub-users/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 44 | `PATCH` | `/api/sub-users/:id/activate` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 45 | `POST` | `/api/sub-users/:id/send-credentials` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 46 | `GET` | `/api/team-contacts` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (8 contacts)** | [auth.md](auth.md) |
| 47 | `POST` | `/api/team-contacts` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 48 | `DELETE` | `/api/team-contacts/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 49 | `PUT` | `/api/team-contacts/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [auth.md](auth.md) |
| 50 | `POST` | `/api/specialOffer/createSpecialOffer` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 51 | `DELETE` | `/api/specialOffer/deleteSpecialOffer` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 52 | `GET` | `/api/specialOffer/getSpecialOffers` | Shared (`Agency` + `Admin`) | Public / Bearer | **200 Live (4 offers)** | [packages.md](packages.md) |
| 53 | `PUT` | `/api/specialOffer/updateSpecialOffer` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 54 | `GET` | `/api/transports/all` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 55 | `POST` | `/api/transports/create` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 56 | `DELETE` | `/api/transports/delete/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 57 | `PUT` | `/api/transports/update/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 58 | `POST` | `/api/umrah-bookings` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [packages.md](packages.md) |
| 59 | `PATCH` | `/api/umrah-bookings/:id/extend-hold` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 60 | `PATCH` | `/api/umrah-bookings/:id/hotel-status` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 61 | `PATCH` | `/api/umrah-bookings/:id/overall-status` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 62 | `POST` | `/api/umrah-bookings/:id/submit-payment` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [packages.md](packages.md) |
| 63 | `PATCH` | `/api/umrah-bookings/:id/visa-status` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 64 | `GET` | `/api/umrah-bookings/:id/voucher-pdf` | Shared (`Agency` + `Admin`) | Bearer | Static (Mutation / Detail) | [packages.md](packages.md) |
| 65 | `GET` | `/api/umrah-bookings/admin/all` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 66 | `GET` | `/api/umrah-bookings/my-bookings` | Agency SPA (`/`) | Bearer | **200 Live (0 rows)** | [packages.md](packages.md) |
| 67 | `PATCH` | `/api/umrah-bookings/payment/:id/review` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 68 | `PATCH` | `/api/umrah-bookings/savePassengerDiscounts` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 69 | `GET` | `/api/umrahpackages/` | Agency SPA (`/`) | Public / Bearer | **200 Live (1.22 MB, 604 pkgs)** | [packages.md](packages.md) |
| 70 | `POST` | `/api/umrahpackages/` | Admin SPA (`/admin-portal/`) | Public / Bearer | Static (Admin SPA) | [packages.md](packages.md) |
| 71 | `DELETE` | `/api/umrahpackages/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 72 | `GET` | `/api/umrahpackages/:id` | Shared (`Agency` + `Admin`) | Bearer | **500 Live CastError on ecrm_* & upsky_* (ObjectId-only)** | [packages.md](packages.md) |
| 73 | `PUT` | `/api/umrahpackages/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 74 | `PATCH` | `/api/umrahpackages/:id/internal-status` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 75 | `GET` | `/api/umrahpackages/admin` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 76 | `PUT` | `/api/umrahpackages/package-margin` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 77 | `PUT` | `/api/umrahpackages/supplier-margin` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 78 | `PUT` | `/api/umrahpackages/supplier-visibility` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 79 | `GET` | `/api/visas/all` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 80 | `POST` | `/api/visas/create` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 81 | `DELETE` | `/api/visas/delete/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 82 | `PUT` | `/api/visas/update/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [packages.md](packages.md) |
| 83 | `GET` | `/api/airline` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (7 airlines)** | [group-tickets.md](group-tickets.md) |
| 84 | `PUT` | `/api/airline/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [group-tickets.md](group-tickets.md) |
| 85 | `POST` | `/api/airline/add` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [group-tickets.md](group-tickets.md) |
| 86 | `GET` | `/api/bookings/getBookedSeats` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (23 groups)** | [group-tickets.md](group-tickets.md) |
| 87 | `GET` | `/api/bookings/my-booked-seats` | Agency SPA (`/`) | Bearer | **200 Live (0 rows)** | [group-tickets.md](group-tickets.md) |
| 88 | `GET` | `/api/group-ticketing` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (32.5 KB, 21 Private rows)** | [group-tickets.md](group-tickets.md) |
| 89 | `POST` | `/api/group-ticketing` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [group-tickets.md](group-tickets.md) |
| 90 | `DELETE` | `/api/group-ticketing/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [group-tickets.md](group-tickets.md) |
| 91 | `GET` | `/api/group-ticketing/:id` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (1.58 KB Private row detail)** | [group-tickets.md](group-tickets.md) |
| 92 | `PUT` | `/api/group-ticketing/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [group-tickets.md](group-tickets.md) |
| 93 | `GET` | `/api/sector` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [group-tickets.md](group-tickets.md) |
| 94 | `DELETE` | `/api/sector/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [group-tickets.md](group-tickets.md) |
| 95 | `PUT` | `/api/sector/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [group-tickets.md](group-tickets.md) |
| 96 | `POST` | `/api/sector/add` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [group-tickets.md](group-tickets.md) |
| 97 | `GET` | `/api/sector/getUnifiedGroups` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (618 KB / 404 rows + NDJSON stream)** | [group-tickets.md](group-tickets.md) |
| 98 | `POST` | `/api/sector/holdSkyPassSeats` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [group-tickets.md](group-tickets.md) |
| 99 | `GET` | `/api/sector/public/groups` | Agency SPA (`/`) | Public | **200 Live Unauth NDJSON (568 KB / 357 rows; upsky=0)** | [group-tickets.md](group-tickets.md) |
| 100 | `POST` | `/api/sector/updateSectorOrder` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [group-tickets.md](group-tickets.md) |
| 101 | `GET` | `/api/flight-search/admin/bookings` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [flights-iati.md](flights-iati.md) |
| 102 | `GET` | `/api/flight-search/admin/bookings/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [flights-iati.md](flights-iati.md) |
| 103 | `PATCH` | `/api/flight-search/admin/bookings/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [flights-iati.md](flights-iati.md) |
| 104 | `POST` | `/api/flight-search/admin/bookings/:id/ledger` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [flights-iati.md](flights-iati.md) |
| 105 | `POST` | `/api/flight-search/admin/bookings/:id/orders/:orderId/book` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [flights-iati.md](flights-iati.md) |
| 106 | `POST` | `/api/flight-search/admin/bookings/:id/orders/:orderId/cancel` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [flights-iati.md](flights-iati.md) |
| 107 | `POST` | `/api/flight-search/admin/bookings/:id/orders/:orderId/refresh` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [flights-iati.md](flights-iati.md) |
| 108 | `GET` | `/api/flight-search/admin/suppliers` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [flights-iati.md](flights-iati.md) |
| 109 | `POST` | `/api/flight-search/airports` | Agency SPA (`/`) | Bearer | **200 Live (380 B, LHE synced record)** | [flights-iati.md](flights-iati.md) |
| 110 | `GET` | `/api/flight-search/bookings` | Agency SPA (`/`) | Bearer | **200 Live (0 rows)** | [flights-iati.md](flights-iati.md) |
| 111 | `GET` | `/api/flight-search/bookings/:id` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [flights-iati.md](flights-iati.md) |
| 112 | `POST` | `/api/flight-search/bookings/:id/cancel` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [flights-iati.md](flights-iati.md) |
| 113 | `POST` | `/api/flight-search/fare` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [flights-iati.md](flights-iati.md) |
| 114 | `POST` | `/api/flight-search/flight-detail` | Agency SPA (`/`) | Bearer | **200 Live (3.71 KB fare & baggage detail)** | [flights-iati.md](flights-iati.md) |
| 115 | `POST` | `/api/flight-search/option` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [flights-iati.md](flights-iati.md) |
| 116 | `POST` | `/api/flight-search/option/:orderId/request` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [flights-iati.md](flights-iati.md) |
| 117 | `GET` | `/api/flight-search/order/:orderId` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [flights-iati.md](flights-iati.md) |
| 118 | `POST` | `/api/flight-search/search` | Agency SPA (`/`) | Bearer | **200 Live (960 KB, 249 LHE->JED offers across 8 PCCs)** | [flights-iati.md](flights-iati.md) |
| 119 | `GET` | `/api/saved-passengers` | Agency SPA (`/`) | Bearer | **200 Live (0 passengers)** | [flights-iati.md](flights-iati.md) |
| 120 | `POST` | `/api/saved-passengers` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [flights-iati.md](flights-iati.md) |
| 121 | `GET` | `/api/tour-calculator` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 122 | `POST` | `/api/tour-calculator` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [calculators.md](calculators.md) |
| 123 | `DELETE` | `/api/tour-calculator/:id` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [calculators.md](calculators.md) |
| 124 | `PUT` | `/api/tour-calculator/:id/rates` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 125 | `PUT` | `/api/tour-calculator/:id/status` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 126 | `GET` | `/api/tour-calculator/user` | Agency SPA (`/`) | Bearer | **200 Live (0 rows)** | [calculators.md](calculators.md) |
| 127 | `GET` | `/api/tour-visa-rates` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (10 countries)** | [calculators.md](calculators.md) |
| 128 | `POST` | `/api/tour-visa-rates` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 129 | `DELETE` | `/api/tour-visa-rates/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 130 | `GET` | `/api/tour-visa-rates/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 131 | `PUT` | `/api/tour-visa-rates/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 132 | `GET` | `/api/transport-route-rates` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (62 routes)** | [calculators.md](calculators.md) |
| 133 | `POST` | `/api/transport-route-rates` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 134 | `DELETE` | `/api/transport-route-rates/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 135 | `GET` | `/api/transport-route-rates/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 136 | `PUT` | `/api/transport-route-rates/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 137 | `GET` | `/api/ummrah-visa` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (2 tiers)** | [calculators.md](calculators.md) |
| 138 | `POST` | `/api/ummrah-visa` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 139 | `DELETE` | `/api/ummrah-visa/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 140 | `GET` | `/api/ummrah-visa/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 141 | `PUT` | `/api/ummrah-visa/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 142 | `GET` | `/api/umrah-calculator` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 143 | `POST` | `/api/umrah-calculator` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [calculators.md](calculators.md) |
| 144 | `DELETE` | `/api/umrah-calculator/:id` | Shared (`Agency` + `Admin`) | Bearer | Static (Mutation / Detail) | [calculators.md](calculators.md) |
| 145 | `GET` | `/api/umrah-calculator/:id` | Shared (`Agency` + `Admin`) | Bearer | Static (Mutation / Detail) | [calculators.md](calculators.md) |
| 146 | `GET` | `/api/umrah-calculator/:id/pdf` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [calculators.md](calculators.md) |
| 147 | `PUT` | `/api/umrah-calculator/:id/rates` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 148 | `PUT` | `/api/umrah-calculator/:id/status` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 149 | `POST` | `/api/umrah-calculator/public` | Agency SPA (`/`) | Public | 500 Live on GET probe (POST mutation not fired) | [calculators.md](calculators.md) |
| 150 | `GET` | `/api/umrah-calculator/user` | Agency SPA (`/`) | Bearer | **200 Live (0 rows)** | [calculators.md](calculators.md) |
| 151 | `POST` | `/api/viewCity` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [calculators.md](calculators.md) |
| 152 | `GET` | `/api/group-margin/all` | Agency SPA (`/`) | Bearer | **404 Live (API endpoint not found)** | [hotels-and-margins.md](hotels-and-margins.md) |
| 153 | `GET` | `/api/hotels/:id` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [hotels-and-margins.md](hotels-and-margins.md) |
| 154 | `GET` | `/api/hotels/all` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (101 KB, 30 hotels)** | [hotels-and-margins.md](hotels-and-margins.md) |
| 155 | `POST` | `/api/hotels/create` | Shared (`Agency` + `Admin`) | Bearer | Static (Mutation / Detail) | [hotels-and-margins.md](hotels-and-margins.md) |
| 156 | `DELETE` | `/api/hotels/delete/:id` | Shared (`Agency` + `Admin`) | Bearer | Static (Mutation / Detail) | [hotels-and-margins.md](hotels-and-margins.md) |
| 157 | `PUT` | `/api/hotels/update/:id` | Shared (`Agency` + `Admin`) | Bearer | Static (Mutation / Detail) | [hotels-and-margins.md](hotels-and-margins.md) |
| 158 | `GET` | `/api/pricing-rules` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [hotels-and-margins.md](hotels-and-margins.md) |
| 159 | `POST` | `/api/pricing-rules` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [hotels-and-margins.md](hotels-and-margins.md) |
| 160 | `POST` | `/api/sector/applyMargin` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [hotels-and-margins.md](hotels-and-margins.md) |
| 161 | `GET` | `/api/sector/getMargin` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (value: 1000, type: amount)** | [hotels-and-margins.md](hotels-and-margins.md) |
| 162 | `GET` | `/api/bank` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (2 active ABL accounts)** | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 163 | `DELETE` | `/api/bank/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 164 | `PUT` | `/api/bank/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 165 | `POST` | `/api/bank/add` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 166 | `PATCH` | `/api/bank/toggleStatus/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 167 | `GET` | `/api/bookings` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (0 rows + pagination)** | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 168 | `POST` | `/api/bookings` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 169 | `DELETE` | `/api/bookings/:id` | Shared (`Agency` + `Admin`) | Bearer | Static (Mutation / Detail) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 170 | `GET` | `/api/bookings/:id` | Shared (`Agency` + `Admin`) | Bearer | Static (Mutation / Detail) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 171 | `PUT` | `/api/bookings/:id` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 172 | `PATCH` | `/api/bookings/:id/cancel` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 173 | `PATCH` | `/api/bookings/:id/discounts` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 174 | `PATCH` | `/api/bookings/:id/extend-hold` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 175 | `POST` | `/api/bookings/:id/refund` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 176 | `PATCH` | `/api/bookings/:id/status` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 177 | `PATCH` | `/api/bookings/:id/ticket-number` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 178 | `PATCH` | `/api/bookings/bulkTogglePriceOnCall` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 179 | `GET` | `/api/bookings/my-counts` | Agency SPA (`/`) | Bearer | **200 Live (0/0/0/0)** | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 180 | `POST` | `/api/bookings/upload-document` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 181 | `GET` | `/api/payment` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 182 | `GET` | `/api/payment/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 183 | `PUT` | `/api/payment/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 184 | `POST` | `/api/payment/add` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 185 | `GET` | `/api/payment/ledger/:id` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 186 | `GET` | `/api/payment/ledger/:id/export/:format` | Admin SPA (`/admin-portal/`) | Bearer (Admin) | Static (Admin SPA) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 187 | `GET` | `/api/payment/ledger/me` | Agency SPA (`/`) | Bearer | **200 Live (0 rows, opening/closing=0)** | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 188 | `GET` | `/api/payment/ledger/me/export/:format` | Agency SPA (`/`) | Bearer | Static (Mutation / Detail) | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 189 | `GET` | `/api/payment/me` | Agency SPA (`/`) | Bearer | **200 Live (0 rows)** | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 190 | `GET` | `/api/zip-accounts/accounts/categorized` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (886 KB, 718 GL accounts!)** | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 191 | `GET` | `/api/zip-accounts/accounts/payment-banks` | Agency SPA (`/`) | Bearer | **200 Live (10 bank accounts)** | [bookings-and-ledger.md](bookings-and-ledger.md) |
| 192 | `GET` | `/api/zip-accounts/consultants` | Shared (`Agency` + `Admin`) | Bearer | **200 Live (4 consultants)** | [bookings-and-ledger.md](bookings-and-ledger.md) |
