# 01 — Business Model, Upstream Aggregation & Multi-Layer Pricing / Margin Forensics

> **Evidence Basis**: Pass-1 + Pass-2 live captures across 39 endpoints (`/api/auth/profile`, `/api/sector/getMargin`, `/api/group-margin/all`, `/api/sector/getUnifiedGroups` [404 rows], unauthenticated `/api/sector/public/groups?stream=true` [357 rows], `/api/umrahpackages/` [604 rows], `/api/umrahpackages/:id` [500 CastError], `/api/group-ticketing` & `/:id` [21 rows], live IATI `/api/flight-search/search` [`LHE -> JED`, 249 flights / 8 PCCs] & `/flight-detail`, `/api/hotels/all` [30 rows], `/api/transport-route-rates` [62 rows], `/api/ummrah-visa` [2 rows], `/api/tour-visa-rates` [10 rows], `/api/payment/ledger/me`, `/api/zip-accounts/*`) plus 100% static decompilation of both the **3.41 MB Agency SPA** (`index-B5Df6QDt.js`) and **4.37 MB Admin Portal SPA** (`/admin-portal/assets/index-CkmpUoJf.js`).

---

## 1. B2B Business Model: 5-Portal Multi-Vendor Meta-Aggregator & Consolidator

**The Flight Centre Travel & Tours** (Gujranwala, Pakistan) operates a **five-portal hybrid B2C/B2B travel consolidator and meta-aggregator ecosystem** (see [09-sibling-portals-and-gds.md](09-sibling-portals-and-gds.md)). On its core B2B groups & Umrah platform (`https://groups.tfctours.com`), TFC combines **five supply verticals** for up to **2,000 active sub-agencies** (`ue = 2000` cap enforced in `/admin-portal/registered-agencies`):

| Supply Vertical | Backing Engine / Upstream Sources | Live Inventory Snapshot (Dec 2026) | Verified Multi-Layer Commercial Model |
| :--- | :--- | :--- | :--- |
| **1. Group Flight Tickets & Umrah Seats** (`/dashboard/groups`, `/admin-portal/api-groups`) | **8 upstream adapters** aggregated by `GET /api/sector/getUnifiedGroups`: `mct` (`mcttravels.com`), `upsky` (`upsky.pk`), `al-haider` (`alhaidertravel.pk`), `amaar-shoaib` (`amaarshoaibtoursportal.com`), plus `admin`, `travelNetwork`, `skyPass`, `alSaboorGroups` (`ALSABOOR`). | **404 authenticated rows** (287 MCT, 47 UpSky, 40 Al Haider, 30 Amaar Shoaib); **357 unauthenticated public rows** (`upsky: 0` excluded!); **21 Private native rows** in `/api/group-ticketing` | **Layer A (Server)**: 3-scope additive `PricingRule` (`provider + sector + group` PKR markup) baked into `group.price`. **Layer B (Client)**: 4-tier React margin waterfall (**+PKR 1,000 flat** via `/api/sector/getMargin`). Native blocks carry **+PKR 5,000/pax** spread (`170k` buy → `175k` B2B sell). *(Owner-verified `2026-12-24`: group ticket commission is unconfirmed/variable → **`0` fixed automated deduction**.)* |
| **2. Fixed-Departure Umrah Packages** (`/dashboard/all-groups`, `/admin-portal/manage-package`) | **4 supported sources** in `GET /api/umrahpackages/`: `ecrm` (UUID `PackageOid`/`GroupOid`), `upsky`, `travel-network` (TNT), and native `local-db` (`umrahPackagemodel`). | **604 Public packages** (**305 `ecrm`** + **299 `upsky`**; **0 live native**, **0 live TNT**) | **Server-side Admin markup**: `PUT /api/umrahpackages/supplier-margin` (`upsky`, `ecrm`) + per-package override `PUT /package-margin` baked into `packageTotals`/`rooms` before serving to agencies (`incentive === 0` on 604/604 API rows). *(Owner-verified `2026-12-24`: **`15,000 PKR` offline commission deducted** from displayed Umrah package prices → `trueNet = portalPrice - 15,000`.)* |
| **3. Live GDS / NDC / LCC Flights** (`/dashboard/flights`, `agent.tfctours.com`) | **IATI (`iati.com`)** Office `3376` (`"TFC TOURS"`) across **8 PCCs** (`SABRE TFC`, `TFC NDC`, `Sabre Ndc TFC`, `GALILEO TFC`, `TFC NDC EK`, `TFC 1`, `PIA TFC`, `Air Blue AVT`). Multi-City opens `agent.tfctours.com`. | **249 live flights / 251 fares** captured on `LHE -> JED` (`2027-01-20`, `PKR 102,080` – `2,325,785`) | **Layer A (IATI PCC)**: Per-PCC `service_fee` (`0` / `1,000` / `1,200` / `1,500` / `2,000` PKR) + `supplement` (`0`–`37,000` PKR) inside `total_fare` (`agency_commission: 0`). **Layer B (Client)**: Sub-agency `user.marginType` (`Percentage`/`Amount`/`None`), zeroed by **"Remove Agency Commission"**. |
| **4. DIY Umrah & Tour Calculators** (`/dashboard/umrah-calculator`, `/dashboard/tour-calculator`) | Native MongoDB catalogs: `/api/hotels/all`, `/api/ummrah-visa`, `/api/tour-visa-rates`, `/api/transport-route-rates` (supplier: **Basma Emaar**), combined with `getUnifiedGroups`. *(Note: `www.tfctours.com` uses separate hardcoded SAR arrays!)* | **30 hotels** (24 Haramain + 6 intl), **62 transport routes**, **2 Umrah visa tiers**, **10 tour visa countries** | Component-level wholesale-to-B2B markups baked into `selling*` fields (while raw API responses **leak** `buying*` costs & FX ROEs!). Admin can override submitted inquiry rates via `PUT /api/{umrah,tour}-calculator/:id/rates`. |
| **5. ERP Accounting & Credit Ledger** (`/dashboard/payment`, `/dashboard/ledger`, `/admin-portal/flight-bookings/:id`) | **Zip Accounts** double-entry GL (`/api/zip-accounts/*`) linked to each agency via `user.zipId` (`assignedZipAccountId`). | **718 GL accounts** across 21 subheads; dynamic per-provider `expiresAt` hold slabs | Running `DR`/`CR` agency statement; deposit slips (`Un Posted` → `Posted` / `Rejected`); IATI ticketing auto-posts or manually posts double-entry vouchers (`Agency DR` / `Supplier CR` / `Ticket Income CR`). |

---

## 2. Exact Multi-Layer Margin, Commission & Markup Mechanics

Pass-2 static decompilation of `/admin-portal/assets/index-CkmpUoJf.js` combined with live API verification revealed **two previously hidden server-side Admin margin engines** sitting underneath the client-side React pricing formulas discovered in Pass 1:

### 2.1 Group Tickets: Two Stacked Margin Layers (Server `PricingRule` + Client 4-Tier Waterfall)

#### Layer A — Server-Side 3-Scope `PricingRule` Engine (`/admin-portal/api-groups` → `POST /api/pricing-rules`)
In `/admin-portal/api-groups` (`A7e`, offset `3,823,033`), TFC admins configure `isHidden: boolean` and `margin: number` (PKR) at three scopes simultaneously:
1. **`scope: "provider"`** — `key = group.source || "admin"` (e.g., `"mct"`, `"upsky"`, `"al-haider"`, `"amaar-shoaib"`).
2. **`scope: "sector"`** — `key = group.sector.toUpperCase().trim()` (e.g., `"LHE-JED-LHE"`).
3. **`scope: "group"`** — `key = "${group.source || 'admin'}:${group.id}"` (e.g., `"mct:12616"`).

When `GET /api/sector/getUnifiedGroups` (or `public/groups`) streams unified tickets (`viewMode: "customer-filtered"`), the backend:
- **Filters out** any row where `provider.isHidden || sector.isHidden || group.isHidden`.
- **Adds all three margins additively**:
  $$\text{apiGroupPrice} = \text{upstreamVendorPrice} + \text{provider.margin} + \text{sector.margin} + \text{group.margin}$$

#### Layer B — Client-Side 4-Tier React Margin Waterfall (`AllGroupsPackages` in `index-B5Df6QDt.js`)
Once the browser receives `apiGroupPrice`, `AllGroupsPackages` evaluates a **first-match-wins** client-side waterfall, plus any optional agent self-markup (`agentUiMarkup`):
1. **Tier 1 — Agency Profile Group Margin** (`user.groupMarginType` === `"Percentage"` or `"Amount"` when value `> 0`; `0` on our account).
2. **Tier 2 — Category Margin** (`GET /api/group-margin/all` → `group-category-<uae|ksa|muscat|umrah|uk>`; currently returns **HTTP `404`** on live backend, and is **completely omitted** in `BookingForm`!).
3. **Tier 3 — Per-Flight `individualMargin`** (`group.individualMargin`; unset on all 404 live rows).
4. **Tier 4 — Global Sector Margin** (`GET /api/sector/getMargin`, updated by Admin via `POST /api/sector/applyMargin`; live value: `{ value: 1000, type: "amount" }`; note lowercase `"percent"` enum check!).

> **Pass-2 Live Discovery — Inverted Public vs B2B Price Bug (`-PKR 1,000` Unauthenticated)**:  
> Live diff of unauthenticated `GET /api/sector/public/groups?stream=true` (357 rows; `upsky` excluded) vs authenticated `GET /api/sector/getUnifiedGroups` (404 rows) proved **`priceDiffCount === 0`** across all 357 matched rows — the backend returns the exact same `price` to both! However, when an unauthenticated visitor opens `https://groups.tfctours.com/groups`, `AllGroupsPackages` skips `GET /api/sector/getMargin` (because no `frontend_token` exists), adding **`+PKR 0`** instead of **`+PKR 1,000`**. As a result, **anonymous retail visitors see every group ticket PKR 1,000 cheaper than logged-in B2B travel agencies!**

### 2.2 Umrah Packages: Server-Side Supplier & Package Margins (`/admin-portal/manage-package`)

Pass-1 observed that `AllGroups` applies zero client-side margin to `GET /api/umrahpackages/`. Pass-2 decompilation of `/admin-portal/manage-package` (`b8e`, offset `4,042,970`) revealed how TFC marks up `upsky` and `ecrm` Umrah packages **server-side**:
- `GET /api/umrahpackages/admin` returns `{ data: Package[], margins: { upsky: number, ecrm: number } }`.
- `PUT /api/umrahpackages/supplier-margin` (`{ source: "upsky" | "ecrm", marginAmount: number }`) sets the default PKR markup per passenger for all packages from that upstream source.
- `PUT /api/umrahpackages/package-margin` (`{ source, packageId, packageName, marginAmount }`) sets a per-package PKR markup (`pkg.packageMargin`) overriding the supplier default:
  $$\text{effectiveAdminMarkup}(\text{pkg}) = \text{typeof pkg.packageMargin === "number"} \ ? \ \text{pkg.packageMargin} \ : \ \text{supplierMargins}[\text{pkg.packageSource}]$$
- `PUT /api/umrahpackages/supplier-visibility` (`{ source, packageIds, isVisible }`) hides/unhides specific upstream packages.
- All 604 live rows served by `GET /api/umrahpackages/` already include this server-side markup inside `packageTotals` / `rooms`, with `incentive: 0` across 100% of rows.

> [!IMPORTANT]
> **Owner-Verified Offline Commercial Commission Policy (`2026-12-24`)**:
> Forensic inspection proved that `GET /api/umrahpackages/` returns **`incentive: 0`** on `604/604` live Umrah rows (with TFC's server-side `supplier-margin` / `package-margin` baked into `packageTotals`/`rooms`) and `GET /api/sector/getUnifiedGroups` exposes no automated commission deduction. Distinguishing API-level fields (`0` in portal) from confirmed offline B2B settlement, the agency owner has verified TFC Tours' real commercial commission structure (commission is **INCLUDED** in TFC's displayed Umrah package gross price and **DEDUCTED** offline to compute Al Ramlah's true B2B net payable cost):
> - **Umrah Packages (`/api/umrahpackages/`)**: **`15,000 PKR` fixed commission deducted** (`commissionDeductionPkr = 15000`, `priceBasis: "gross_commissionable"`, `trueNet = portalPrice - 15,000`).
> - **Group Tickets (`/api/sector/getUnifiedGroups`, `/api/group-ticketing`)**: **Unconfirmed / variable commission** → **`0` fixed automated deduction** (`commissionDeductionPkr = 0`, `priceBasis: "b2b_net"` / manual confirmation at purchase).
> - **Al Ramlah Ingestion Rule**: Apply **`commissionDeductionPkr = 15000`** (`trueNet = portalPrice - 15,000`) to TFC Umrah packages and **`commissionDeductionPkr = 0`** to TFC group tickets.

### 2.3 Live IATI Flights: 8-PCC `service_fee` / `supplement` & True `"Remove Agency Commission"` Math

Pass-2 live execution of `POST /api/flight-search/search` (`LHE -> JED`, `2027-01-20`, `249` flights / `251` fares) + `POST /api/flight-search/flight-detail` + decompilation of `FlightSearch` (`offset 2,230,793`) proved the exact end-to-end IATI pricing equation:
1. **Upstream IATI PCC Markup (`price_info`)**:
   $$\text{total\_fare} = \text{base\_fare} + \text{tax} + \text{supplement} + \text{service\_fee}$$
   - Across all 251 live fares, `agency_commission` is **`0`**.
   - TFC embeds its own wholesale GDS/NDC markup inside IATI's per-credential `service_fee` and `supplement`:
     - `SABRE TFC` (87 flights): `service_fee = 1,000` PKR (`supplement = 0` or `3,644–4,088` PKR)
     - `TFC NDC` (60 flights): `service_fee = 2,000` PKR
     - `Sabre Ndc TFC` (40 flights): `service_fee = 1,000` or `1,500` PKR
     - `GALILEO TFC` (30 flights): `service_fee = 1,200` PKR
     - `TFC NDC EK` (15 flights): `service_fee = 1,000` PKR
     - `TFC 1` (10 flights): `service_fee = 1,000` PKR (`supplement = 700–22,820.97` PKR)
     - `PIA TFC` (6 flights): `service_fee = 0`, `supplement = 21,020` PKR
     - `Air Blue AVT` (1 flight / 3 fares): `service_fee = 1,000` PKR, `supplement = 37,000` PKR
2. **Client-Side Sub-Agency Retail Markup & `"Remove Agency Commission"` Checkbox**:
   - In `FlightSearch`, `const ir = useMemo(() => removeCommission ? { ...user, marginType: "None" } : user, [removeCommission, user])`.
   - `applyFlightMargin(total_fare, ir)` adds the **logged-in sub-agency's own profile markup** (`user.flightMarginPercent` or `user.flightMarginAmount`).
   - Checking **"Remove Agency Commission"** simply overrides `user.marginType` to `"None"` so the sub-agency views its raw TFC B2B net purchase fare (`total_fare`) instead of its B2C customer-facing marked-up fare!

### 2.4 Calculator Catalogs: Exposed Wholesale Cost vs B2B Selling Spreads

| Catalog Endpoint | Wholesale Cost Structure (Leaked) | B2B Selling Structure | Observed TFC Markup / Spread |
| :--- | :--- | :--- | :--- |
| **`/api/hotels/all`** (30 hotels; 10 SAR-slab + 20 PKR-fixed) | SAR hotels: `buyingPrice` (SAR) × `buyingRoe: 76` = `buyingPricePerNight` (PKR). PKR hotels: `buyingPricePerNight` (`buyingRoe: 1`). | SAR hotels: `sellingAmount` (SAR) × `sellingRoe: 77` = `sellingPricePerNight` (PKR). PKR hotels: `sellingPricePerNight`. | **+15 to +20 SAR/night rate markup PLUS +1 PKR/SAR FX spread** (`76 → 77`; e.g., Kiswah Tower `7,600` buy → `9,240` sell = **+21.6%**). PKR hotels: **+PKR 400 to +2,000/night**. |
| **`/api/transport-route-rates`** (62 routes; `Basma Emaar`) | `buyingRate` (PKR) | `sellingRate` (PKR) | **+PKR 5,000 flat** on 32/62 routes (`+4,970`–`5,960` on 28/62 routes). |
| **`/api/ummrah-visa`** (2 tiers; `Basma Emar`) | `umrahWithTransport`: Adult `45k`, Infant `40k`, Child `450k` *(typo)*; `umrahWithoutTransport`: `39.5k`. | `umrahWithTransport`: Adult/Child `50k`, Infant `45k`; `umrahWithoutTransport`: `45k`. | **+PKR 5,000/pax** (with transport) and **+PKR 5,500/pax** (without transport). |
| **`/api/tour-visa-rates`** (10 countries; `TFC AS SUPPLIER`) | `adultBuyingPrice` / `childBuyingPrice` / `infantBuyingPrice` | `adultSellingPrice` / `childSellingPrice` / `infantSellingPrice` | **+PKR 3,500 to +PKR 7,500/pax** (`40k → 45k` Saudi 21d; `22.5k → 28k` Dubai 30d; `35k → 42.5k` Dubai 60d). |
| **`/api/group-ticketing`** (21 native `Private` blocks) | `buyingAdultPrice: 170,000`, `buyingChildPrice: 150,000`, `buyingInfantPrice: 30,000` | `sellingAdultPriceB2B: 175,000`, `sellingChildPriceB2B: 155,000`, `sellingInfantPriceB2B: 35,000` | **+PKR 5,000/pax** across Adult, Child, and Infant tiers. |

*(Note: On sibling B2C site `www.tfctours.com/umrah-calculator`, transport + visa packages are hardcoded in JS at `570–950 SAR` and hotel prices are omitted for manual phone/email quotation — see [09-sibling-portals-and-gds.md](09-sibling-portals-and-gds.md).)*

---

## 3. Dynamic Per-Provider Hold Slabs & Double-Entry Zip Accounts Accounting

1. **Per-Provider Time-of-Day Hold Slabs (`/admin-portal/global-settings`)**:
   - `expiresAt` on new bookings is governed by `booking_hold_duration` `timeSlabs` (`GET /api/global-settings?getAll=true`), where Admin defines `timeFrom` (`AM`/`PM`), `timeTo` (`AM`/`PM`), and `holdDurationHours` separately per upstream `apiKey` (`admin`, `al-haider`, `travel-network`, `skypass`, `mct`, `upsky`, `ecrm`, `ALSABOOR`). Admins can manually extend active holds via `PATCH /api/bookings/:id/extend-hold` and `PATCH /api/umrah-bookings/:id/extend-hold`.
2. **Zip Accounts Double-Entry Voucher Lifecycle**:
   - **Agency Activation**: Activating a `Pending` agency (`PATCH /api/auth/users/:id/status`) creates or links `assignedZipAccountId` (`user.zipId`) under Zip Accounts' `Customers` / `Travel Agents` subhead.
   - **Deposit Vouchers**: Agency posts `POST /api/payment/add` (`status: "Un Posted"`); Admin approves via `PUT /api/payment/:id` (`status: "Posted"`), crediting the agency's ledger and debiting the receiving bank head.
   - **IATI Ticket Vouchers (`ZIP_VOUCHER_PRECHECK`)**: When Admin issues an held IATI order (`POST /api/flight-search/admin/bookings/:id/orders/:orderId/book`) or posts manual ticket cost (`POST /api/flight-search/admin/bookings/:id/ledger` with `{ supplierId, buyingCost }`), TFC posts a 3-leg double-entry voucher into Zip Accounts: **Debit Agency (`sellingTotal`)**, **Credit Supplier (`buyingCost`)**, and **Credit `Ticket Income` (`sellingTotal - buyingCost`)**!
