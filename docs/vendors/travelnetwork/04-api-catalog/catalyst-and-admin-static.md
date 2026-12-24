# 04.5 — Catalyst ERP, Site Settings, Promo Gallery, Admin Static & Phase C `travelsnetwork.pk`

> **Domain Scope**: **36 unique contracts** (**6 live-verified** across **`6` live HTTP requests** [`2` on `travelnetwork.pk` + `4` on `travelsnetwork.pk`] + **30 statically extracted** [`12` on `travelnetwork.pk` + `18` on `travelsnetwork.pk`], zero writes/mutations invoked).
> **Reconciliation**: Matches [INDEX.md](./INDEX.md) rows `#91`–`#126` 1:1.

---

## 1. Domain Contract Summary

| # | Method | Host / Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 91 | `GET` | `travelnetwork.pk/admin/catalyst/ledger/report/from` | Session | **200 Live (#23: 32,200 B, 474 ms)** | Catalyst ERP statement date-range picker form (`from_date`, `to_date`) |
| 92 | `GET` | `travelnetwork.pk/admin/site_settings?type=contacts` | Session | **200 Live (#28: 1,593 B, 301 ms)** | Returns `9` official support/inquiry phone records JSON |
| 93 | `GET` | `travelsnetwork.pk/Agent/login` | Public | **200 Live (#43: 26,920 B, 649 ms)** | Phase C sister portal login UI (`Hostinger LiteSpeed PHP 8.3.38`) |
| 94 | `POST` | `travelsnetwork.pk/Agent/login` | Public | **302 Live (#44: 370 B, 708 ms -> `/Agent`)** | Phase C sister portal auth (`b2_session` + `XSRF-TOKEN` w/ `Secure`) |
| 95 | `GET` | `travelsnetwork.pk/Agent/dashboard` | Session | **200 Live (#45: 53,730 B, 600 ms)** | Phase C live GDS/NDC dashboard (`0` Group Tickets, `0` Umrah Pkgs) |
| 96 | `GET` | `travelsnetwork.pk/Agent/UmrahPackages/Bookings` | Session | **200 Live (#46: 34,556 B, 585 ms)** | Phase C sanity proof: `0` Umrah package bookings on sister portal |
| 97 | `GET` | `travelnetwork.pk/admin/catalyst/ledger/report` | Session | Static (Form target on `#23`) | Catalyst ERP ledger statement output (`from_date`, `to_date`, `customer_id`) |
| 98 | `GET` | `travelnetwork.pk/admin/catalyst/getCustomers` | Admin | Static (`users-create` & `users-edit`) | Syncs Catalyst ERP customer list (ID, balance, credit limit) |
| 99 | `GET` | `travelnetwork.pk/admin/catalyst/getSuppliers` | Admin | Static (`groups-create` & `groups-edit`) | Syncs Catalyst ERP airline/consolidator supplier list (`230000000000000xxx`) |
| 100 | `POST` | `travelnetwork.pk/admin/site_settings/store` | Admin | Static (**WRITE — NEVER CALLED**) | Creates `site_settings` key-value entry (`options-index`, `contact-us`) |
| 101 | `POST` | `travelnetwork.pk/admin/site_settings/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Updates `{ pk, values: { key?, value } }` (`options-index`, `contact-us`) |
| 102 | `DELETE` | `travelnetwork.pk/admin/site_settings/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes contact/setting row (`contact-us`) |
| 103 | `POST` | `travelnetwork.pk/admin/upload/image` | Admin | Static (**WRITE — NEVER CALLED**) | Uploads promo banner image (`gallery-create`, `multipart/form-data`) |
| 104 | `POST` | `travelnetwork.pk/admin/gallery/{id}/caption` | Admin | Static (**WRITE — NEVER CALLED**) | Edits gallery image caption (`gallery-index`) |
| 105 | `POST` | `travelnetwork.pk/admin/gallery/{id}/popup` | Admin | Static (**WRITE — NEVER CALLED**) | Toggles login popup banner inclusion & `popup_position` |
| 106 | `POST` | `travelnetwork.pk/admin/gallery/popup/order` | Admin | Static (**WRITE — NEVER CALLED**) | Persists drag-and-drop popup carousel `{ ids: [...] }` order |
| 107 | `POST` | `travelnetwork.pk/admin/gallery/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes gallery banner (`{ id }`) |
| 108 | `GET` | `travelnetwork.pk/admin/activity-logs/options` | Admin | Static (`activity-timeline` in `app.js`) | Audit log filter dropdowns (`?kind=<user\|module>&search=`) |
| 109 | `GET` | `travelsnetwork.pk/` | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | Sister portal public home (`NEVER CALLED`) |
| 110 | `GET` | `travelsnetwork.pk/flights` | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | Sister portal public flights link (`NEVER CALLED`) |
| 111 | `GET` | `travelsnetwork.pk/visa` | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | Sister portal public visa link (`NEVER CALLED`) |
| 112 | `GET` | `travelsnetwork.pk/hotels` | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | Sister portal public hotels link (`NEVER CALLED`) |
| 113 | `GET` | `travelsnetwork.pk/groups` | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | Sister portal public groups link (`NEVER CALLED`) |
| 114 | `GET` | `travelsnetwork.pk/aboutUs` | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | Sister portal public about link (`NEVER CALLED`) |
| 115 | `GET` | `travelsnetwork.pk/ourTeam` | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | Sister portal public team link (`NEVER CALLED`) |
| 116 | `GET` | `travelsnetwork.pk/contactUs` | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | Sister portal public contact link (`NEVER CALLED`) |
| 117 | `GET` | `travelsnetwork.pk/Agent/register` | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | Sister portal agent signup link (`NEVER CALLED`) |
| 118 | `GET` | `travelsnetwork.pk/Agent` | Session | Static (`302 Location` target on `#44` + sidebar link) | Sister portal post-login landing target (`NEVER CALLED`) |
| 119 | `POST` | `travelsnetwork.pk/Agent/logout` | Session | Static (**NEVER CALLED**; `#logout-form` on `#45`/`#46`) | Sister portal CSRF-protected logout form |
| 120 | `GET` | `travelsnetwork.pk/Agent/Profile/profile` | Session | Static (Sidebar link on `#45`/`#46`) | Sister portal agent profile view (`NEVER CALLED`) |
| 121 | `GET` | `travelsnetwork.pk/Agent/Flights/index` | Session | Static (Sidebar link on `#45`/`#46`) | Sister portal 6-provider live GDS/NDC flights (`NEVER CALLED`) |
| 122 | `GET` | `travelsnetwork.pk/Agent/Hotels/getHotelBookings` | Session | Static (Sidebar link on `#45`/`#46`) | Sister portal hotel bookings view (`NEVER CALLED`) |
| 123 | `GET` | `travelsnetwork.pk/Agent/Banks/allBanks` | Session | Static (Sidebar link on `#45`/`#46`) | Sister portal corporate banks list (`NEVER CALLED`) |
| 124 | `GET` | `travelsnetwork.pk/Agent/Banks/addPayment` | Session | Static (Sidebar link on `#45`/`#46`) | Sister portal add payment form (`NEVER CALLED`) |
| 125 | `GET` | `travelsnetwork.pk/Agent/Banks/viewPayment` | Session | Static (Sidebar link on `#45`/`#46`) | Sister portal view payments list (`NEVER CALLED`) |
| 126 | `GET` | `travelsnetwork.pk/Agent/Accounts/ledger` | Session | Static (Sidebar link on `#45`/`#46`) | Sister portal accounts ledger view (`NEVER CALLED`) |

---

## 2. Live-Verified Endpoints (`6` Contracts / `6` Requests)

### 2.1 `GET travelnetwork.pk/admin/catalyst/ledger/report/from` & `GET /admin/catalyst/ledger/report` (Static)
- **Live Capture**: `captures/portal/admin-catalyst-ledger.html` (`32,200 B`, `200 OK`, `474 ms`).
- **Form Structure**: Pure Blade + `<flat-pickr>` date-range form submitting `GET https://travelnetwork.pk/admin/catalyst/ledger/report` with `from_date` (`DD-MM-YYYY`), `to_date` (`DD-MM-YYYY`), and hidden `customer_id` (blank on the audit account because `users.catalyst_customer_id = null`). Note the vendor typo `from` (instead of `form`) in `/report/from` and page `<title>Catalyst Ledger From</title>`.

### 2.2 `GET travelnetwork.pk/admin/site_settings?type=contacts`
- **Live Capture**: `captures/api/site-settings-contacts.json` (`1,593 B`, `200 OK`, `301 ms`).
- **Response Schema**: Flat JSON array of **`9`** official support contact rows (`id: 8, 12, 13, 14, 15, 16, 18, 19, 20`) keyed by `<section>_<type>_<number>` (`8` `direct_*` instant-support numbers + `1` `inquiry_phone_*` accounts desk number; verbatim list in [09-master-reference-catalogs.md](../09-master-reference-catalogs.md)).

### 2.3 Phase C Sanity Probes on Sister Portal `travelsnetwork.pk` (`4` Live Calls: `#43`–`#46`)
Purpose: Verify whether `travelsnetwork.pk` (linked from `travelnetwork.pk`'s sidebar as *"System Ticketing [NEW]"*) duplicates Group Tickets / Umrah Packages or serves a separate vertical.

| Req # | Method | URL | Status | Bytes | Latency | Forensic Result |
| :-: | :---: | :--- | :---: | ---: | ---: | :--- |
| 43 | `GET` | `https://travelsnetwork.pk/Agent/login` | `200` | 26,920 | 649 ms | Separate Laravel app on Hostinger `LiteSpeed` (`PHP/8.3.38`), `#form-login`, `XSRF-TOKEN` + `b2_session` with `Secure` flag (`Max-Age=3600`) |
| 44 | `POST` | `https://travelsnetwork.pk/Agent/login` | `302` | 370 | 708 ms | Same agent credentials accepted -> `302 Location: https://travelsnetwork.pk/Agent` |
| 45 | `GET` | `https://travelsnetwork.pk/Agent/dashboard` | `200` | 53,730 | 600 ms | Spruko/MudBlazor template (`Dashboard \| Travel-Network-Live`). Sidebar contains **6-provider live GDS/NDC flight booking** (`/Agent/Flights/index`), Hotels (`/Agent/Hotels/getHotelBookings`), Umrah Package Bookings, Banks & Ledger — **zero Group Tickets menu or board** |
| 46 | `GET` | `https://travelsnetwork.pk/Agent/UmrahPackages/Bookings` | `200` | 34,556 | 585 ms | Filter form (`from_date`, `to_date`, `status`, `booking_type`) with **`0` booking rows** and no Umrah Package catalog browser |

**Division-of-Labor Proof**: `travelnetwork.pk` is **100% the canonical home** for Group Tickets (`233`) and Complete Umrah Packages (`443`), while `travelsnetwork.pk` is solely the sister live-GDS/NDC ticketing portal. Al Ramlah's vendor sync MUST target `https://travelnetwork.pk` exclusively.

---

## 3. Static-Only Contracts (`30` Contracts — Never Invoked)

### 3.1 Catalyst ERP, Site Settings, Promo Gallery & Audit Logs on `travelnetwork.pk` (`12` Contracts)
- **Catalyst ERP Bridge (`#97`–`#99`)**: `GET /admin/catalyst/ledger/report`, `GET /admin/catalyst/getCustomers` (returns `{ id, title, currentBalance, creditLimit }` mapped to `users.catalyst_customer_id`), and `GET /admin/catalyst/getSuppliers` (returns `{ id, title, supplierCode }` mapped to `groups.catalyst_supplier_id`, e.g., `230000000000000101`..`230000000000000651`).
- **Site Settings CRUD (`#100`–`#102`)**: `POST /admin/site_settings/store`, `POST /admin/site_settings/update/{id}`, `DELETE /admin/site_settings/delete/{id}` — stores contacts and default Umrah pricing parameters (`umrah_setting_roe`, `umrah_setting_commission`, `umrah_setting_profit_loss`).
- **Promo Gallery Carousel CRUD (`#103`–`#107`)**: `POST /admin/upload/image`, `POST /admin/gallery/{id}/caption`, `POST /admin/gallery/{id}/popup` (`{ popup_featured, popup_position }`), `POST /admin/gallery/popup/order` (`{ ids }`), and `POST /admin/gallery/delete/{id}` — manages the 3-slide login popup modal on `/admin/new/booking`.
- **Activity Logs (`#108`)**: `GET /admin/activity-logs/options?kind=<user|module>&search=` — feeds `activity-timeline` (`mod 6543`) embedded in `groups-edit` and `bookings-show`.

### 3.2 Sister Portal `travelsnetwork.pk` Static Routes (`18` Contracts: `#109`–`#126`)
- **Public (`9` routes, `#109`–`#117`)**: `GET /`, `/flights`, `/visa`, `/hotels`, `/groups`, `/aboutUs`, `/ourTeam`, `/contactUs`, `/Agent/register` (extracted from `sanity/tsn-login-get.html`).
- **Authenticated Agent Shell (`9` routes, `#118`–`#126`)**: `GET /Agent`, `POST /Agent/logout` (`#logout-form`), `GET /Agent/Profile/profile`, `GET /Agent/Flights/index`, `GET /Agent/Hotels/getHotelBookings`, `GET /Agent/Banks/allBanks`, `GET /Agent/Banks/addPayment`, `GET /Agent/Banks/viewPayment`, `GET /Agent/Accounts/ledger` (extracted from `sanity/tsn-dashboard.html` and `tsn-umrah-bookings.html`).

---

## 4. Blade Prop-Injected Admin Vue Endpoints (Unverified Literal Paths — Excluded from 126 Count)

Sixteen back-office Vue components compiled into `bundles/app.js` issue `axios` calls against Blade-injected route props (`this.route`, `this.store_route`, `this.get_route`, `this.carriers_route`, `this.show_route`, `this.submit_route`) rendered only on admin-only Blade views inaccessible to `role_id: 3`. Documented here for completeness without fabricating unverified URL literals:

| Vue Component (`modId`) | Method | Prop Expression | Request Payload / Purpose |
| :--- | :---: | :--- | :--- |
| `auto-cancel-policy` (`350`) | `GET` / `POST` | `this.get_route` / `this.store_route` | Fetches/saves 4-slab `cancellationPolicies[]` (`0–48h -> 45m`, `49–120h -> 180m`, `121h+ -> 360m`, fallback `0`) |
| `users-index` (`3013`) | `POST` | `this.route + "?page=" + p` | Paginated admin users list (`this.user_filter`) |
| `users-create` (`4935`) & `users-edit` (`5622`) | `POST` | `this.route` | Create/update user incl. `roles`, `permissions`, `catalyst_customer_id`, `api_access`, `umrah_api_access`, `skip_follow_up` |
| `airlines-index` (`234`) | `POST` | `this.route + "?page=" + p` | Paginated airline route-buckets table |
| `airlines-create` (`539`) & `airlines-edit` (`534`) | `GET` / `POST` | `this.carriers_route`, `this.show_route`, `this.route` | Loads carriers/airline and submits `multipart/form-data` logo + bucket metadata |
| `carriers-index` (`535`) & `carriers-form` (`6748`) | `GET` / `POST` | `this.route + "?page=" + p` / `this.submit_route` | Paginated canonical carriers list & `multipart/form-data` create/edit (`name`, `short_code`, `is_active`, `logo_file`) |
| `groups-index` (`6312`) & `groups-tier` (`2585`) | `POST` | `this.route + "?page=" + p` | Paginated admin group inventory & tier management (`this.filter`) |
| `packages-index` (`8774`) | `POST` | `this.route + "?page=" + p` | Paginated legacy tour packages list |
| `gallery-index` (`8020`) | `POST` | `this.route + "?page=" + p` | Paginated promo banners + `popup_images` array |
| `bookings-index` (`6485`) & `bookings-followup` (`542`) | `POST` | `this.route + "?page=" + p`, `this.store_route` | Admin bookings filter & quick payment recording (`{ booking_id, amount }`) |
| `booking-payments-index` (`7585`) | `POST` | `this.route + "?page=" + p` | Paginated recorded booking payments ledger |
| `payment-request-report` (`2880`) | `POST` | `this.route` | Printable agent payment report (`{ from_date, to_date, agent_id, status }`) |
