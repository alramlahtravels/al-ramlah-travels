# 02 — Complete Sitemap, Navigation Architecture, RBAC Matrices & UI Flows

> **Evidence Basis**: 100% static extraction of the React Router trees across both `index-B5Df6QDt.js` (**74 Agency SPA route/query patterns** + **16 `SubAgent` permission keys**) and `/admin-portal/assets/index-CkmpUoJf.js` (**65 Admin SPA routes** = 51 functional + 14 TailAdmin demo/fallback routes + **56 Admin staff permission keys**), plus live visits across Agency, Admin, and Sibling portals ([09-sibling-portals-and-gds.md](09-sibling-portals-and-gds.md)).

---

## 1. Agency SPA — Public & Unauthenticated Routes (`https://groups.tfctours.com`)

| Route | Auth Guard | Component | Purpose & Key Calls |
| :--- | :--- | :--- | :--- |
| `/` and `/home` | Public | `Home` | Marketing landing page ("The Flight Center Travels and Tours- TFC."), hero carousel, 7 destination group cards, 6 service cards, Gujranwala office info, Tawk.to chat. Calls `GET /api/auth/profile` (`401` guest) + `GET /api/specialOffer/getSpecialOffers`. |
| `/auth/login` | Guest-only (→ `/dashboard` or `/admin-portal/`) | `Login` | Email + password login (`POST /api/auth/login`). Redirects `role === "Admin"` to `/admin-portal/`. **Also auto-submits credentials from URL query `?email=...&password=...&auto=true`!** |
| `/auth/register` | Guest-only (→ `/dashboard`) | `Register` | B2B agency self-registration (`POST /api/auth/register`). Has **no password field** — auto-generates `<10-char-base36>A1!` and submits both `password` and `plainPassword`! |
| `/auth/forgot-password` | Public | `ForgotPassword` | 2-step reset (`POST /api/auth/forgot-password` → `POST /api/auth/reset-password`). |
| `/umrah-packages` | Public | `AllGroups` (`headerType="frontend"`) | Public Umrah package catalog (`GET /api/umrahpackages/`, 604 rows). |
| `/groups` | Public (logged-in → `/dashboard/groups?...`) | `AllGroupsPackages` (`headerType="frontend"`) | Public group tickets board using unauthenticated NDJSON stream `GET /api/sector/public/groups?stream=true` (**357 rows; `upsky` excluded; displays PKR 1,000 lower prices than logged-in B2B!**). |
| `/all-groups`, `/banks`, `/payment`, `/profile` | Authenticated-only (guests → `/`) | Standalone wrappers | Legacy non-dashboard wrappers around `AllGroups`, `Bank`, `Payment`, and `Profile`. |
| `*` | Public | `NoPage` | 404 fallback page. |

---

## 2. Agency SPA — Authenticated Dashboard Sitemap (`/dashboard/*`)

All `/dashboard/*` routes render inside `DashboardLayout` with the sticky crimson topbar (`AgentHeader`, `height: 68px`), which polls `GET /api/payment/ledger/me` on every route transition.

### 2.1 Primary Navigation Groups (`NAV_GROUPS`)

| Topbar Pill | Section | Route | Component | Live Observed Data / Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **Flight Search** *(CTA + "NEW" until 2027-01-01)* | — | `/dashboard/flights` | `FlightSearch` | IATI GDS/NDC/LCC live search (`POST /api/flight-search/airports`, `/search`, `/flight-detail`, `/fare`, `/option`). Multi-City opens `https://agent.tfctours.com/`. Client-side toggles: Direct only, **Remove Agency Commission** (`marginType: "None"`), Refundable only, With Baggage only. |
| **Flight Bookings** | — | `/dashboard/my-bookings?type=flight` *(+ `status=...`)* | `MyBookings` | Lists IATI flight bookings (`GET /api/flight-search/bookings?limit=1000`), live IATI order refresh, admin `ISSUE`/`CANCEL` request (`POST /flight-search/option/:orderId/request`), cancel, A4 voucher print (`printIatiBooking` → lazy `GET /api/bank`). |
| | Detail | `/dashboard/flight-booking/:id` | `IatiFlightBookingDetail` | Detailed IATI booking view (`GET /api/flight-search/bookings/:id` + `GET /api/flight-search/order/:orderId`). |
| **Group Tickets** | Tickets | `/dashboard/groups` *(+ `?group_type=...`)* | `AllGroupsPackages` | NDJSON-streamed unified group board (`GET /api/sector/getUnifiedGroups?stream=true`, 404 rows). Self-markup modal, WhatsApp/PDF quotation cart (`flightQuotationPDF-DDEcfqc1.js`). |
| | Bookings | `/dashboard/my-bookings` *(+ `status=on%20hold`, `confirmed`, `cancelled`)* | `MyBookings` | Lists group bookings (`GET /api/bookings?limit=1000`). Edit (`on hold`), cancel, delete, `printGDSBooking`. |
| | Checkout / Detail | `/dashboard/booking`, `/dashboard/edit-booking/:id`, `/dashboard/booking-detail/:id` | `BookingForm`, `BookingDetail` | Seat validation (`Adults + Children <= available`, `Infants <= Adults`), 6-month passport check, lazy **Tesseract.js v7.0.0 Passport OCR/MRZ Scanner** (`passportOcr-BINgqHvD.js`), document upload, and **auto-fired `POST /api/sector/holdSkyPassSeats` on mount for SkyPass rows**! |
| **Umrah** *(Kaaba icon)* | — | `/dashboard/groups?group_type=UMRAH%20GROUP` | `AllGroupsPackages` | Filtered view of Umrah seat blocks (`153` live seats). |
| | — | `/dashboard/all-groups` | `AllGroups` | Complete 604-package catalog (`14d`–`28d` tabs, Airline/Sector sidebar, Date Picker, WhatsApp/PDF quotation cart, Bulk PDF Brochure Export). |
| | Detail & Checkout | `/dashboard/pkg-detail`, `/dashboard/book-umrah` | `DetailPage`, `UmrahBookingPage` | `DetailPage` renders from `location.state` with hardcoded `IncludesCard` (`Visa`, `Tickets`, `Hotel`, `Transport`). `UmrahBookingPage` enforces room occupancy (`Double=2`, `Triple=3`, `Quad=4`, `Quint=5`, `Sharing=1..availableRooms`), 7-month passport warning, Passport OCR, and `multipart/form-data` POST. |
| | Bookings | `/dashboard/umrah-booking`, `/dashboard/umrah-pkg-booking` | `UmrahBooking` | 4-axis status tracker (`overallStatus`, `paymentStatus`, `visaStatus`, `hotelStatus`), 1s `expiresAt` timer, payment slip modal, PDF voucher download. *(Has live `500 CastError` bug when fetching `/api/umrahpackages/:id` on `upsky_*` IDs!)* |
| **Calculators** | Umrah Calculator | `/dashboard/umrah-calculator` | `UmrahPackageCalculator` | 4-module custom builder (`/api/ummrah-visa`, `/api/hotels/all`, `/api/transport-route-rates`, `/api/sector/getUnifiedGroups` + Custom Hotel/Flight modals). |
| | Umrah Calc Records | `/dashboard/my-umrah-calculator` *(+ `?status=...`)*, `/dashboard/my-umrah-calculator-detail/:id`, `/dashboard/my-umrah-calculator-q` | `MyUmrahCalculator`, `UmrahCalculatorDetail`, `UmrahRecords` | Saved calculator bookings & queries (`GET /api/umrah-calculator/user`), PDF download (`/api/umrah-calculator/:id/pdf`), delete. |
| | Tour Calculator | `/dashboard/tour-calculator`, `/dashboard/my-tour-calculator` | `TourCalculator`, `MyTourCalculator` | Multi-country tour builder (`/api/tour-visa-rates`, non-Haramain `/api/hotels/all`, `getUnifiedGroups`). |
| **Finance** | — | `/dashboard/banks`, `/dashboard/payment`, `/dashboard/ledger` | `Bank`, `Payment`, `Ledger` | Active ABL bank accounts (`GET /api/bank`), deposit slip upload (`POST /api/payment/add` + `/api/zip-accounts/accounts/payment-banks`), and A4 ledger statement (`GET /api/payment/ledger/me` + CSV/Excel/PDF exports). |

### 2.2 Account Dropdown (`ACCOUNT_ITEMS`)
`/dashboard` (`Dashboard`), `/dashboard/profile` (`Profile`), `/dashboard/sub-agents` (`SubAgents` — parent Agency/Admin only), `/dashboard/team-contacts` (`TeamContacts`), `/dashboard/activity-logs` (`ActivityLogs` — parent Agency/Admin only, `activity=actions` vs `activity=all`), `/dashboard/change-password` (`ChangePassword`).

---

## 3. Hidden Admin Portal Sitemap (`https://groups.tfctours.com/admin-portal/*`)

Pass-2 extracted the complete **65-route** React Router tree from `/admin-portal/assets/index-CkmpUoJf.js` (`51` functional TFC back-office routes + `14` unremoved TailAdmin demo/fallback routes; full endpoint mapping in [09-sibling-portals-and-gds.md](09-sibling-portals-and-gds.md)):

- **Auth & Account (5)**: `/signin`, `/signup`, `/forgot-password`, `/profile`, `/change-password`
- **Dashboard, Settings & Audit (3)**: `/`, `/global-settings` (marquee + per-provider `booking-hold/time-slabs`), `/activity-logs`
- **Agency & Staff RBAC (7)**: `/registered-agencies` (2,000-agency cap + `?auto=true` agency impersonation + Excel/PDF export), `/registered-agencies/:id`, `/manage-user-passwords`, `/create-sub-user`, `/manage-sub-users`, `/edit-sub-user/:id`, `/team-contacts`
- **Unified API Groups & Native Ticketing (8)**: `/api-groups` (3-scope `PricingRule` margin & hide engine), `/local-groups`, `/group-ticketing`, `/group-ticketing/create`, `/group-ticketing/edit/:id`, `/sector`, `/manage-sectors`, `/airline`
- **Group & IATI Flight Bookings (4)**: `/all-bookings`, `/booking-detail/:id`, `/flight-bookings`, `/flight-bookings/:id` (direct IATI issuance with `ZIP_VOUCHER_PRECHECK`, manual ticket override, supplier Zip Accounts posting)
- **Umrah Packages & Bookings (7)**: `/create-package`, `/manage-package` (`upsky`/`ecrm` `supplier-margin`, `package-margin`, `supplier-visibility`), `/update-umrah-package/:id`, `/umrah-pkg-bookings`, `/umrah-booking-detail/:id`, `/umrah-package-queries`, `/umrah-booking-queries`
- **Catalogs & Calculators (12)**: `/hotel`, `/visaManagement`, `/add-visa`, `/update-ummrah-visa/:id`, `/transport`, `/transport-route-rates`, `/transport-route-rates/:id`, `/umrah-calculator`, `/tour-calculator/bookings`, `/tour-calculator/visa-rates`, `/tour-calculator/visa-rates/:id`, `/special-offers`
- **Finance & Zip Accounts (5)**: `/add-bank`, `/view-payment-voucher`, `/view-payment-voucher/edit/:id`, `/ledger/:id`, `/view-accounts` (full 718-account Zip Accounts GL viewer)
- **Unremoved TailAdmin Demo Scaffolding (14)**: `/calendar`, `/blank`, `/test-email`, `/form-elements`, `/basic-tables`, `/alerts`, `/avatars`, `/badge`, `/buttons`, `/images`, `/videos` (Rickroll embed!), `/line-chart`, `/bar-chart`, `*`

*(For sibling portals `agent.tfctours.com` [11 routes/endpoints] and `www.tfctours.com` [34 bilingual sitemap URLs + 2 unlisted spokes], see [09-sibling-portals-and-gds.md](09-sibling-portals-and-gds.md).)*

---

## 4. Dual RBAC Permission Architecture (16 Agency Keys vs 56 Admin Keys)

1. **Agency `SubAgent` RBAC (`16` keys in `AGENT_ACCESS_OPTIONS`)**:
   `dashboard`, `flight_search`, `flight_bookings`, `group_tickets`, `group_bookings`, `umrah_seats`, `umrah_packages`, `umrah_bookings`, `umrah_calculator`, `tour_calculator`, `bank`, `payment`, `ledger`, `profile`, `team_contacts`, `change_password` (plus legacy macro aliases `bookings`, `calculators`, `payments`).
2. **Internal TFC Staff Sub-User RBAC (`56` keys in `admin_portal__index-CkmpUoJf.js`)**:
   Fine-grained view/create/manage/action-button permissions across Dashboard (`6`), Agencies & Sub-Users (`8`), Groups/Sectors/Airlines (`11`), Bookings (`5`), Umrah Packages/Bookings (`5`), Catalogs (`13`), and Finance/System (`8`) — enumerated verbatim in [09-sibling-portals-and-gds.md](09-sibling-portals-and-gds.md#23-the-56-granular-admin-rbac-permission-keys).

---

## 5. Notable UI Quirks & Client-Side Workflows

1. **`Kuwait (KWI)` → `OMAN ONE WAY GROUP` Bug**: The 5th pill in `Frontend.groupTypes` maps label `"Kuwait (KWI)"` to `value: "OMAN ONE WAY GROUP"` (`ownGroupType: "Mascat Groups"`).
2. **Non-Bookmarkable `location.state` Checkout Pages**: Reloading `/dashboard/pkg-detail`, `/dashboard/book-umrah`, or `/dashboard/booking` loses React Router state and fails with `"No package data found."`
3. **100% On-Device Tesseract.js v7.0.0 Passport OCR + ICAO TD3 MRZ Scanner (`passportOcr-BINgqHvD.js`)**: Lazily loaded (`39.9 KB` + jsDelivr worker) inside `BookingForm` and `UmrahBookingPage`; runs Otsu thresholding, `[7,3,1]` mod-10 check-digit single-character repair, and Levenshtein visual-zone name verification on the user's device without uploading passport images during scan.
4. **Client-Side Branded PDF Quotation Builder (`flightQuotationPDF-DDEcfqc1.js`)**: Lazily loaded (`13.7 KB`) from `GroupFlightCart`, generating multi-option `Flight-Quotation-TFC-*.pdf`, `Group-Ticket-Quotation-TFC-*.pdf`, and `Umrah-Package-Quotation-TFC-*.pdf` documents with agency branding.
