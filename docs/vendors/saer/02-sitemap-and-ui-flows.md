# 02 — Complete Sitemap, Navigation Architecture, RBAC Matrices & UI Flows

> **Evidence Basis**: 100% static decompilation of all **11 `agent.saer.pk` Vite SPA assets** (`index-1MepNEm2.js` [990,300 B], `UmrahPackagesPage-DnMlDaQp.js` [292,840 B], `HotelMap-D93jzGGt.js` [150,576 B], `BookingFlow-BL1plJjx.js` [50,229 B], `FlightResultsPage-DXnzWgzX.js` [28,690 B], `UmrahOrderForm-LGvj90eU.js` [27,178 B], `IssueTicketPage-CKFqqvsx.js` [11,265 B], `sliders-horizontal-ChJigSP2.js` [425 B], plus HTML/CSS), plus full SvelteKit route-dictionary extraction from `https://saer.pk/` (`entry__app.BwxDn8Me.js` — **39 routes / 42 compiled nodes `0`–`41`**), `robots.txt`, `sitemap.xml`, and live authenticated DevTools inspection.

---

## 1. Multi-Portal Domain Topology (`*.saer.pk`)

Saer Karo Travel and Tours (SMC-Private) Limited (`Saer.pk`, headquartered in Alipur Chatha, Punjab) operates a **4-surface web ecosystem** plus an Android app (`pk.saer.app`), all backed by a single FastAPI/Uvicorn API origin (`https://api.saer.pk`):

| Host / Surface | Tech Stack & Edge | Primary Audience | Entry & Discovery Notes |
| :--- | :--- | :--- | :--- |
| **`https://agent.saer.pk`** | React 19 + Vite custom History-API SPA on **LiteSpeed** | B2B Full Agencies & Area Agencies | Custom `window.history.pushState` router (zero React Router). `/robots.txt` falls back to SPA `index.html` (`200 OK`, `1,119 B`). |
| **`https://saer.pk`** | **SvelteKit** SSR + CSR behind **Caddy** (`via: 1.1 Caddy`, HTTP/3) | B2C Retail Flight & Umrah Customers | `robots.txt` (`227 B`, `9` `Disallow:` rules) + `sitemap.xml` (`1,588 B`, `14` static URLs) + **39 SvelteKit route patterns** (`42` compiled nodes `0`–`41`: `3` layout/error + `39` pages). |
| **`https://branch.saer.pk`** | Sibling Branch/Staff Portal *(referenced in `index-1MepNEm2.js@~978000`)* | Internal SAER Branches & Employees | `agent.saer.pk` actively blocks `user_type === "branch"` / `employee` logins with full-screen redirect card `tE` (*"Branches have their own portal — Sign in at branch.saer.pk"*). |
| **`https://blog.saer.pk`** | Subdomain alias rerouted inside `saer.pk` SvelteKit (`entry__app.BwxDn8Me.js`) | Content / Editorial Blog | SvelteKit `hooks.reroute` rewrites `/` -> `/blog` and `/*` -> `/blog/*` whenever `hostname` matches the blog host predicate `r(e.hostname)`. |
| **`https://api.saer.pk`** | FastAPI + Uvicorn behind **Caddy** (`X-Robots-Tag: noindex, nofollow, noarchive`) | Shared REST API for all portals & mobile app | `/` renders status page `"Saerpk 2.0 - Online"` (`9,887 B`); `/openapi.json` returns `404`. |

---

## 2. `agent.saer.pk` — Complete Sitemap, Nested Tabs & Deep Links

Unlike standard React Router apps, `agent.saer.pk` uses a **hand-written History API state router** (`nE`, `sE`, `G$`, `IN` in `index-1MepNEm2.js@953000..988000`) dispatching custom `portal:navigate` events alongside `popstate`.

### 2.1 Public / Unauthenticated Routes on `agent.saer.pk`

| Route Pattern | Component / Symbol | Auth Required? | Purpose & Key API Calls |
| :--- | :--- | :---: | :--- |
| `/` *(when logged out)* | `i3` (`Login`) | Public | Username/email + password login (`POST /api/agencies/unified-login`), optional 2FA modal (`Q4` -> `POST /api/2fa/{activate,verify}`), checks `GET /api/agency-registration/config` to show/hide `"Register your agency"` link. |
| `/register` | `B3` (`Register`) | Public | Self-service B2B agency registration (`POST /api/agency-registration/register`). Checks `GET /api/agency-registration/config` (`enabled: true, auto_activate: true` live!). Fires Meta/TikTok/Google Ads conversion pixels + typo-checks 14 email domains (`gmial.com`, `hotmial.com`, etc.). |
| `/verify-booking/:token` | `Y$` -> `ZA` | **No** (Public QR) | Unauthenticated public Umrah hotel voucher viewer (`GET /api/umrah-bookings/public/voucher/:token` + `/pdf` download). |
| `/booking-details/:token` | `Y$` -> `ZA` | **No** (Public QR) | Alias for `/verify-booking/:token`. |
| `/?impersonate=<code>` | `t3()` pre-boot hook | One-time Admin Code | Strips `?impersonate=` via `replaceState`, clears `localStorage`, exchanges code via `POST /api/agencies/impersonate/exchange`, mounts amber staff banner `W$`. |
| `/?token=<JWT>` | `Wv` module-eval hook | **Unprotected Query Param** | Reads `?token=` at module load (`index-1MepNEm2.js@~976600`) and unconditionally persists it into `localStorage.access_token` (without stripping URL). |

### 2.2 Authenticated Portal Navigation (`z$` & `IN`)

The left sidebar (`M$`, `84px` icon rail on desktop / `280px` slide-over drawer on mobile) mounts **7 top-level sections**, filtered strictly by `(user_type, agency_type, permissions[])`. The 3 transactional search hubs (`Umrah Packages`, `Flights`, `Group Tickets`) are kept mounted with `display: none` (`bm`) once visited to preserve filter state across tab switches.

| Sidebar Section (`id`) | Route Pattern(s) | Nested Tabs / Sub-Views | Account Types (`branch` / `full` / `area`) | Permission Gate (`px`) | Key API Endpoints |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **Umrah Packages** | `/umrah-packages`, `/umrah-packages/book/:sid` | 3 top modes (`$c`): **All Flights Board** (`board`), **With Flight** (`with`), **Without Flight / Land-Only** (`without`) + **Hotels-Only** stay picker + **Seat Summary** modal + **Hotel Detail / Leaflet Map / YouTube** modal + **Customer Flyer Export** modal | `branch`, `full` | Any of `agency.umrah_packages`, `agency.umrah_booking`, `agency.umrah_board`, `agency.umrah_with_flight`, `agency.umrah_without_flight` | `GET /api/public-packages/flight-board`, `?flight=`, `POST /flight-board/match`, `POST /public-packages/search`, `POST /hotel-stays`, `POST /hotel-stays/choose`, `GET /flights/umrah-seats/summary`, `GET /search-result/:sid`, `POST /umrah-orders/{quote,book,read-passport}`, `POST /flight-search/{render-pdf,render-image}` |
| **Flights** *(GDS/NDC/LCC)* | `/flights`, `/flights/results?...`, `/flights/book?...`, `/flights/book/extras?...`, `/flights/pay/:bookingId` | One Way / Return / Multi-City (`<=4` legs, `<=9` pax), Branded Fares drawer, Ancillary Baggage/Meal/Seat Map (`BookingFlow-BL1plJjx.js`), Direct/Offline Issue (`IssueTicketPage-CKFqqvsx.js`) | `branch`, `full` | `agency.flight_search`, `agency.flight_booking` *(NOT granted to Al Ramlah)* | `GET /api/public/city-iata`, `POST /api/flight-search/{agency-search,branded-fares,agency/validate,ancillary/baggage,ancillary/meal,seat-map,agency/validate-ancillary,agency/book}`, `GET /flight-search/bookings/:id`, `POST /issue` |
| **Group Tickets** | `/group-tickets`, `/group-tickets/book/:ticketId` | List vs Card view (`_e`), Sector/City/Airline/Date/Sort filters, Live Seat Recheck, Passenger Checkout Form, Admin-only **Set Fare Offer** modal (`D8` when `Cd() === true`) | `branch`, `full` | `agency.group_tickets`, `agency.group_history` | `GET /api/flights/agency?limit=1000&landing={0\|1}`, `GET /api/others/flight-iata?is_active=true`, `POST /api/flights/seats`, `GET /api/discounts/:id`, `POST /api/ticket-bookings/`, `PUT/DELETE /api/flights/:id/fare-offer` |
| **Payments** | `/payments`, `/payments?tab={deposit\|accounts\|ledger}`, `/payments/add`, `/payments/edit` | 3 tabs (`E6`): **Add deposit** (`deposit`), **Bank accounts** (`accounts`, legacy `/payments/add` & `/payments/edit` map here), **Ledger** (`ledger`) | `full`, `area` | `agency.deposits`, `agency.bank_accounts`, `agency.ledger`, `agency.wallet` | `GET /api/bank-accounts/?include_system=true`, `POST/PUT/DELETE /api/bank-accounts/*`, `GET/POST /api/payments/`, `GET /api/finance/reports/{agency-balance,agency-statement,agency-statement/pdf}` |
| **Pay Public** *(Counter POS)* | `/pay-public`, `/pay-public?tab={pay\|paid}`, `/paid-public` | 2 tabs (`J8`): **Pay an order** (`pay` — search `PFB-*` or 1Bill number, live fare check, Cash or Customer Bank Transfer slip), **Paid orders** (`paid` — paginated history) | **`area` ONLY** | `agency.pay_public`, `agency.paid_public` *(NOT granted to Al Ramlah)* | `GET /api/public-pay/lookup?ref=`, `POST /api/public-pay/:id/{check,pay}`, `GET /api/public-pay/paid?page=&per_page=`, `GET /api/bank-transfers/{accounts/:id,ref?ref=}`, `POST /api/bank-transfers/slip` |
| **Booking History** | `/booking-history`, `/booking-history?tab={group\|umrah\|flights}&status=&from=&to=`, `/booking-history/{group\|umrah\|flight}/:id` *(legacy aliases: `/voucher/:id`, `/invoice/:id`)* | 3 tabs (`Zp`): **Group tickets** (`group` — pay ledger, cancel, remake quote/confirm, invoice PDF), **Umrah** (`umrah` — 30s status poller, send-to-desk, own-flight edit, cancel, pay ledger, hotel voucher PDF), **Flight tickets** (`flights` — live PNR retrieve, seat map, reprice, issue, void, cancel, refund/reissue chat thread, e-ticket/invoice PDF) + CSV export | `branch`, `full` *(Area sees via fallback)* | `agency.group_history`, `agency.history_umrah`, `agency.flight_history` | `GET /api/ticket-bookings/`, `/api/umrah-bookings/`, `/api/flight-search/bookings`, detail & lifecycle action endpoints |
| **How to Use** | `/how-to-use` | Topic pills (`start`, `umrah`, `flights`, `group_tickets`, `payments`, `bookings`, `other`), Important pinned box, search, embedded YouTube-nocookie / Vimeo / Drive / MP4 modal (`g$`) | `branch`, `full`, `area` | *(Unrestricted — always visible)* | `GET /api/agency-guides/my` |
| **Profile** *(Topbar / Drawer menu)* | `/profile`, `/profile?tab={details\|contacts\|documents\|security\|markup}` | 5 tabs (`Z6`): **Agency details** (`details`), **Contacts** (`contacts`), **Documents / Direct-Agency Upgrade** (`documents`), **Login & security** (`security` — email OTP change, password change, Google Authenticator status), **Markup** (`markup` — hidden if `Mx().length === 0`) | `full`, `area` *(Branch shows blocked card)* | Authenticated agency (`markup` gated by product perms) | `GET/PUT /api/agencies/me`, `POST /me/logo`, `POST /me/email-change/{send-otp,verify}`, `GET/POST/DELETE /api/agency-direct/me*`, `GET/PUT /api/agencies/me/markup` |
| **Legacy / Redirect Aliases** | `/`, `/dashboard`, `/live`, `/live-system` | Immediately redirected to `Fs()` (first permitted default tab: `Umrah Packages` for full agencies, `Pay Public` for area agencies). | All | Same as target default | — |

### 2.3 Persistent Global Overlays & Modals (`sE`)
1. **Impersonation Banner (`W$`)**: Sticky amber top bar when JWT has `impersonated: true`, counting down `Ends in N min` (`30s` tick) with `Exit` button (`e3`).
2. **Flight Schedule Change Banner & Modal (`R$`)**: Polls `GET /api/ticket-bookings/my/schedule-alerts` every **5 minutes** (`300s`); displays amber banner + modal with per-booking or bulk `"I Have Read All"` (`POST /api/ticket-bookings/:id/schedule-change/acknowledge`).
3. **Office Notices Center & Popup Queue (`L$`)**: Polls `GET /api/agency-notices/my/all` every **10 minutes** (`600s`); auto-shows unread `should_popup` notices on login, supports `require_ack` non-dismissible notices, calls `POST .../seen` on open and `POST .../dismiss` on acknowledgment.
4. **24/7 Helpline Modal (`w$`)**: Accessible from topbar (`0300-<REDACTED>`), links to `https://wa.me/92<REDACTED>` and `tel:+92<REDACTED>`.

---

## 3. Complete `agent.saer.pk` RBAC Permission Matrix (42 Keys)

Extracted verbatim from `index-1MepNEm2.js` (`qj`, `Fj`, `Vm`, `_x`, `ba`, `ia`, `U3`, `o2`, `px`, `Zp`, `E6`, `J8`) and cross-checked against our account's live **21 granted permissions** from `POST /api/agencies/unified-login`:

```js
// Prefix-hierarchical matcher in index-1MepNEm2.js@276100..276400
function _x() { if (Vm()) return true; const a = Fj(); return a.length === 0 || a.includes("*"); }
function ba(a) { return !a || _x() ? true : Fj().some(l => l === a || l.startsWith(a + ".") || a.startsWith(l + ".")); }
```
Because `ba()` performs bidirectional dot-prefix matching, a JWT grant of `"agency.umrah_packages.view"` satisfies UI check `ba("agency.umrah_packages")`, and a wildcard/parent grant satisfies child actions.

| Domain | Permission Key(s) Referenced in Bundle | Granted to Al Ramlah (`21` live JWT perms)? | UI Controls Gated |
| :--- | :--- | :---: | :--- |
| **Umrah Packages (9)** | `agency.umrah_packages`, `agency.umrah_board`, `agency.umrah_with_flight`, `agency.umrah_without_flight`, `agency.umrah_booking`, `agency.umrah_pay` *(JWT)*, `agency.history_umrah`, `agency.umrah_invoice` *(JWT)*, `agency.umrah_voucher` | **8/9 Granted** (`.view` suffix on all 8; `agency.umrah_with_flight` is NOT in JWT, yet `U3()` hides the `With Flight` tab unless granted — board & without-flight ARE granted!) | Sidebar Umrah tab, 3 Umrah mode tabs (`U3`), Book button (`gT`), Booking History Umrah tab, voucher download, Umrah markup input |
| **Group Tickets (6)** | `agency.group_tickets`, `agency.group_history`, `agency.group_remake`, `agency.group_cancel`, `agency.group_invoice`, `agency.group_ticket` | **6/6 Granted** (`.view` suffix on all 6) | Sidebar Group Tickets tab, History Group tab, Remake Quote/Confirm, Cancel booking, Invoice PDF, Ticket PDF, Group Tickets markup input |
| **Finance & Wallet (8)** | `agency.deposits`, `agency.deposits.add`, `agency.bank_accounts`, `agency.bank_accounts.add`, `agency.bank_accounts.update`, `agency.bank_accounts.delete`, `agency.ledger`, `agency.wallet` | **7/8 Granted** (missing ONLY `agency.bank_accounts.delete`!) | Sidebar Payments tab, Deposit tab + submit, Bank Accounts CRUD (Delete button hidden), Ledger tab + PDF, Header/Drawer live balance widget |
| **Live GDS Flights (17)** | `agency.flight_search`, `agency.flight_booking`, `agency.flight_history`, `agency.flight_view_booking`, `agency.flight_pay`, `agency.flight_issue`, `agency.flight_issue_direct`, `agency.flight_issue_offline`, `agency.flight_eticket`, `agency.flight_invoice`, `agency.flight_cancel`, `agency.flight_void`, `agency.flight_refund`, `agency.flight_reissue`, `agency.flight_reprice`, `agency.flight_baggage`, `agency.flight_seats` | **0/17 Granted** | Entire **Flights** sidebar item, History Flights tab, Flights markup input, all GDS booking/ticketing/refund/reissue/seat-map actions |
| **Pay Public / Area Agency (2)** | `agency.pay_public`, `agency.paid_public` | **0/2 Granted** *(Area Agency feature)* | Entire **Pay Public** sidebar item, `PFB-*` order lookup, counter cash/bank payment, Paid Orders tab |

---

## 4. `saer.pk` Public B2C SvelteKit Complete Sitemap (39 Routes)

### 4.1 `robots.txt` (`227 B`) & `sitemap.xml` (`1,588 B`)
- **`robots.txt`** disallows **9 private/transactional prefixes**: `/account`, `/checkout`, `/trip/`, `/manage-booking/`, `/signin`, `/api/`, `/pay/`, `/r/`, `/umrah-confirmed/`.
- **`sitemap.xml`** lists **14 core static URLs**: `/` (`daily`, `1.0`), plus `13` (`monthly`, `0.6`) informational/hub pages (`/about`, `/airlines`, `/cancellation-charges`, `/chargeback-policy`, `/cities`, `/contact`, `/delete-account`, `/fare-report`, `/help`, `/press`, `/privacy`, `/refund-policy`, `/terms`). Programmatic `/flights/*`, `/airlines/*`, `/blog/*`, and `/umrah` spokes are linked in SSR HTML (77 internal `href`s on homepage alone!) rather than enumerated in `sitemap.xml`.

### 4.2 Full 39-Route SvelteKit Dictionary (`entry__app.BwxDn8Me.js`, `42` Nodes `0`–`41`)

| Category | Compiled SvelteKit Routes (`dictionary` keys) | Node IDs | Notes |
| :--- | :--- | :--- | :--- |
| **Core & Flight Search (5)** | `/`, `/flights`, `/flights/[city=city]`, `/flights/[route]`, `/cities` | `3, 29, 30, 31, 24` | `[city=city]` uses custom param matcher `/^[a-z]+(?:-[a-z]+)*$/` excluding `-to-` (separating `/flights/lahore` from `/flights/lahore-to-jeddah`). Homepage links **16 airlines** + **60+ city/route pages**. |
| **B2C Checkout & Booking (5)** | `/booking`, `/checkout`, `/trip/[voyage]`, `/manage-booking/[id]`, `/forms/[slug]` | `20, 23, 39, 34, 32` | `S[20]` imports `../chunks/BvRk9kiK.js`; PayFast IPG (`ipg1.apps.net.pk`) + 1Bill / JazzCash / Easypaisa / Area Agency counter pay (`Pay Public`). |
| **B2C Umrah (2)** | **`/umrah`**, **`/umrah-confirmed/[ref]`** | `40, 41` | Public B2C Umrah landing/search and confirmation pages (distinct from `agent.saer.pk/umrah-packages`). |
| **Customer Account (6)** | `/account`, `/account/bookings/[id]`, `/account/profile`, `/account/travellers`, `/account/travellers/[id]`, `/account/wallet` | `5, 6, 7, 8, 9, 10` *(layout `2`)* | Authenticated via `saer_s` HttpOnly cookie (WhatsApp OTP or Email OTP in `nodes__0`). |
| **Airlines & Fare Reports (4)** | `/airlines`, `/airlines/[airline]`, `/fare-report`, `/fare-report/[month]` | `11, 12, 27, 28` | Live fare-index editorial pages (homepage SSR hydrates live `board[]` lowest fares & search counts!). |
| **Editorial Blog (7)** | `/blog`, `/blog/[slug]`, `/blog/by/[handle]`, `/blog/guidelines`, `/blog/topic/[topic]`, `/blog/write`, `/blog/write/[id]` | `13, 14, 15, 16, 17, 18, 19` | Accessible both at `saer.pk/blog/*` and `https://blog.saer.pk/*` via SvelteKit `reroute`. |
| **Corporate, Help & Legal (10)** | `/about`, `/contact`, `/help`, `/press`, `/privacy`, `/terms`, `/refund-policy`, `/cancellation-charges`, `/chargeback-policy`, `/delete-account` | `4, 25, 33, 35, 36, 38, 37, 21, 22, 26` | Matches `sitemap.xml` static pages 1:1. *(Plus `3` non-route layout/error nodes `0`, `1`, `2` -> `3 + 39 = 42` total `nodes[]` entries.)* |

---

## 5. End-to-End Core User Flows (`agent.saer.pk`)

### 5.1 Umrah Packages Discovery, Board-to-Search Price Guard & Order Lifecycle

```mermaid
flowchart TD
    A["/umrah-packages (Default Landing)"] -->|"Idle preload + 24h localStorage umrahBoardCache"| B["GET /api/public-packages/flight-board (404 flights, 40 hotels)"]
    B -->|"Sidebar hotel/distance/road/room filter"| C["POST /api/public-packages/flight-board/match {sets, rooms}"]
    B -->|"Hover (150ms) or Expand flight card"| D["GET /api/public-packages/flight-board?flight=ID (full hotel matrix)"]
    D -->|"Click Hotel Name"| E["Hotel Detail Modal + Lazy Leaflet HotelMap-D93jzGGt.js (OSM tiles) + YouTube"]
    D -->|"Click Send to Customer"| F["Customer Flyer Modal (Flat PKR / % margin + optional manual flight) -> POST /api/flight-search/render-pdf or render-image"]
    D -->|"Click Book on Room Tier"| G["Pax & Room Modal (Ko): auto room split si(pax, rooms) -> POST /api/public-packages/search"]
    G -->|"Price drifted vs board"| H["Price Changed Interstitial (was vs now per room type)"]
    G -->|"Price matched + sid issued (1h TTL)"| I["/umrah-packages/book/:sid (UmrahOrderForm-LGvj90eU.js)"]
    I -->|"Upload passport photo/PDF"| J["POST /api/umrah-orders/read-passport (Server OCR -> auto-fill + 180d expiry check)"]
    I -->|"Toggle optional Ziyarat"| K["POST /api/umrah-orders/quote {sid, ziyarat_selections}"]
    I -->|"Confirm modal -> Place order"| L["POST /api/umrah-orders/book (Stage 1: $0 charged; hotels confirmed first)"]
    L --> M["/booking-history/umrah/:id (30s poller -> Send to Desk -> Pay Ledger -> Hotel Voucher PDF)"]
```

### 5.2 Group Tickets Flow (`/group-tickets`)
1. On mount, `O8` fires parallel `GET /api/flights/agency?limit=1000&landing={1|0}` (where `landing=1` only on initial session entry before any tab switch via `fN("Group Tickets")`) and `GET /api/others/flight-iata?is_active=true`.
2. Renders list/card rows with client-side agency markup (`+ Rx("group_tickets")`) applied to `adult_selling` and `child_selling` (never `infant`, which shows `"on-request"` or raw rate). Rows with `adult_selling === 0` or `call_to_book === true` show `"Call to Book"`.
3. If `fare_offer.ends_at` is active on any row, schedules an exact `setTimeout` refresh 1s after the earliest expiry timestamp. Only impersonating SAER staff (`Cd() === true`) see the `"Set Fare"` button (`PUT/DELETE /api/flights/:id/fare-offer`, hold `5 min` to `7 days`).
4. Clicking **Book Now** navigates to `/group-tickets/book/:ticketId`, immediately runs **three background calls**: `POST /api/flights/seats` `{ ids: [ticketId] }` (live seat recheck), `GET /api/agencies/me`, and (if `discount_group_id` is set) `GET /api/discounts/:discount_group_id`.
5. Computes checkout subtotal `I = Adults * adult_selling + Children * (child_selling || adult_selling)`, applies `ticket_discount` (percentage or flat PKR **ONLY when `fare_offer` is absent!**), and posts `POST /api/ticket-bookings/` with `booking_status: "underprocess"`, then routes to `/booking-history/group/:id`.

### 5.3 Land-Only (`Without Flight`) & Hotels-Only Umrah Flows
- **Without Flight (`with_flight: false`)**: Calls `POST /api/public-packages/search` with `return_date`, `arrival_airport` (`JED`/`MED`), `exit_airport`, and `custom_nights: [{ city, nights }]`. At checkout (`UmrahOrderForm`), requires the agent to enter the travellers' own flight (`own_flight`: airline, PNR, sectors, dates) — editable post-order via `PUT /api/umrah-orders/:id/own-flight`.
- **Hotels-Only Stay Picker**: Calls `POST /api/public-packages/hotel-stays` -> agent picks 1 hotel per stay leg (`Makkah` / `Madinah`) with proportional per-night markup allocation (`lc(umrahMarkup, stayNights[])`) -> commits via `POST /api/public-packages/hotel-stays/choose` -> opens `UmrahOrderForm` in `hotels_only: true` mode (no passport scan, visa, transport, or flight required; infants and CWB are free!).

### 5.4 Area Agency Counter-Payment Flow (`/pay-public`)
- Walk-in retail customers who booked on `saer.pk` present an order code (`PFB-261021-AB12` or 1Bill number).
- Area agency runs `GET /api/public-pay/lookup?ref=...`, optionally re-verifies live fare via `POST /api/public-pay/:id/check` (`409` auto-refreshes), collects either Cash or Bank Transfer (with duplicate-TRN check `GET /api/bank-transfers/ref?ref=`, saved customer bank lookup `GET /api/bank-transfers/accounts/:customerId`, and slip upload `POST /api/bank-transfers/slip`), and settles via `POST /api/public-pay/:id/pay` deducting from the area agency's ledger.
