# 01 — Business Model, Dynamic Packaging Math, Discounts & Wallet Rules

## 1. Corporate Identity & Hybrid Reseller-Aggregator Operating Model

**SAER.PK** (legal entity **`Saer Karo Travel and Tours (SMC-Private) Limited`**, MongoDB `organization_id: "6a476b8806a5eb8f10d5bc53"`, mobile app `pk.saer.app`, 24/7 desk helpline `<SAER_HELPLINE>`) operates a **four-surface hybrid travel platform** spanning B2C retail (`https://saer.pk` — SvelteKit + PayFast IPG), B2B agency portal (`https://agent.saer.pk` — React 19 Vite SPA), internal branch portal (`https://branch.saer.pk`), and unified backend (`https://api.saer.pk` — FastAPI / Uvicorn + MongoDB behind Caddy).

### 1.1 Critical Provenance Discovery — SAER Is a **Multi-Portal Flight Reseller + Own Land-Inventory Dynamic Packager**

Contrary to `VENDOR_REGISTRY`'s prior `"direct"` classification, forensic fingerprinting of `flight-board.json` (`404` flights) and `flights-agency.json` (`689` group tickets) proves **100% (`404/404` & `689/689`) of SAER's group flight inventory is scraped/aggregated from 7 external upstream B2B consolidator portals** (`portal_<24hex>_*`), **NOT** held as SAER-owned airline seat allotments:

| Supply Layer | Ownership Model | Verified Forensic Evidence |
| :--- | :--- | :--- |
| **Group Airline Seats (`689–691` tickets / `404` Umrah flights)** | **100% Multi-Portal Aggregator / Reseller (`7` upstream `portal_<24hex>` feeds)** | Every single `_id` / `flight_id` carries a `portal_<24hex>_` prefix (`0` native SAER blocks). `portal_6a47f347cb7e30814815e0c6` is **confirmed 100% UpSky (`upsky.pk`)** — literally replicating UpSky's expired `2026-12-18` `fixid=3769` Airblue row (`PKR 175,000`), UpSky's corrupted `fixid=3797` row with `return_date (2027-01-04) < departure_date (2027-01-15)` (`-11 days`), and UpSky's exact `175k` child / `35k` infant pricing! Other feeds match SkyPass (`sky-<12hex>`), `al-haider` (`KSA ONEWAY`/`UAE`), and New Choudhary Travels (`nct-out-*` + hardcoded `trade.newchoudhary.com` airline PNG URLs in `index-1MepNEm2.js`). |
| **Haramain Hotels (`40` properties: `19` Makkah + `21` Madinah)** | **SAER-Contracted / Direct Land Tariff Engine (`MAK-*` / `MED-*`)** | SAER pairs its own **40 contracted Haramain hotels** (priced in exact integer **SAR/night × `75.50 PKR/SAR`** across `40/40` properties!) dynamically on top of the `404` aggregated upstream flights to synthesize **`71,850` Umrah package combinations** (`row_count` sum) plus **`207`** Land-Only combinations (`with_flight: false`) and **`40`** standalone Hotels-Only options (`POST /hotel-stays`). |
| **Umrah Visa & KSA Ground Transport** | **SAER-Supplied Bundled Land Base** | Fixed per-person land base (`69,025 PKR` Adult/Child/CWB; `42,230 PKR` Infant) bundled into both With-Flight and Land-Only packages (excluded from Hotels-Only). |
| **Multi-GDS / NDC Regular Flights** | **Multi-Supplier GDS Aggregator (`supplierCode` `2`/`11`)** | Gated behind `17` `agency.flight_*` permissions (not enabled on our account; 30 static endpoints in [04-api-catalog/gds-flights.md](./04-api-catalog/gds-flights.md)). |

> [!WARNING]
> **Al Ramlah Policy Impact (`Direct-Beats-Reseller` / `VENDOR_REGISTRY`)**: Because SAER aggregates UpSky (`portal_6a47f347cb7e30814815e0c6`) and `6` other upstream portals for **100% of its flight stock** and does **not hold airline seats until manual WhatsApp hotel confirmation + `send-to-desk`**, SAER is a **Hybrid Reseller (`aggregator` for flight tickets & With-Flight packages; `direct` only for Land-Only & Hotels-Only tariffs)**. Direct wholesalers (`upsky`, `rahimia`, `jinnah`) MUST take precedence over SAER on identical flight legs when prices tie or compete!

---

## 2. Exact Closed-Form Pricing Engine (Proven to `0.00 PKR` Error)

Cross-correlating `28-hotel-stays-makkah-madinah.json` (`40` hotels), `21-search-land-only-15d.json` (`207` Double), `22-search-land-only-family-cwb-infant.json` (`207` Triple + CWB + Infant), `29-quote-land-only.json`, `30-search-with-flight-jan-family.json`, `31-quote-with-flight-jan-family.json`, `flight-board.json` (`404` flights), and `flights-agency.json` (`689` tickets) yields SAER's **exact closed-form pricing equations**:

### 2.1 Hotel Tariff & SAR-to-PKR Exchange Rate (`ROE = 75.50 PKR/SAR`)
- **40 / 40 contracted hotels (`100.0%`)** divide by **`75.50 PKR/SAR`** to exact `.00` integer SAR nightly room rates:
  - Makkah (`19` hotels): **`50 SAR/night`** (`HOTEL NUMBER ONE 3`, `3,775 PKR/N`) through **`375 SAR/night`** (`AKABIR HIJRAH/...`, `28,312.50 PKR/N`).
  - Madinah (`21` hotels): **`125 SAR/night`** (`WAQAR SALMIYA`, `9,437.50 PKR/N`) through **`555 SAR/night`** (`ANY HOTEL IN MARKAZIA` & `RUA LUXURY`, `41,902.50 PKR/N`).
- **Room Occupancy Divisors**:
  - `Double` = `RoomCost_PKR ÷ 2`
  - `Triple` = `RoomCost_PKR ÷ 3` *(produces recurring decimals like `.34` / `.68` because SAR/3 is rounded to 2 decimal places before `× 75.50`!)*
  - `Quad` = `RoomCost_PKR ÷ 4`
  - `Sharing` = `RoomCost_PKR ÷ 5` *(5-bed sharing divisor; omitted completely on `39 / 207` [18.8%] premium/near-Haram hotel pairs!)*
  - `Single` & `Quint`: Supported in `POST /api/public-packages/search` (`ti = { Single: 1, Double: 2, Triple: 3, Quad: 4, Quint: 5 }`), **absent** from `flight-board`'s 4-tier summary (`room_types: ["sharing","double","triple","quad"]`).
- **Seasonal & Per-Tier Rate Slabs**: Across `4,764` `(flight × inline_row × tier)` checks on the `397` flights overlapping `flight-board` and `flights-agency`, `1,773` cells match the Jan 10–24 Double SAR baseline to `0.00 PKR`, while remaining cells reflect either `÷3` SAR rounding (`+1.01 PKR`), per-room-type SAR differentials (e.g., `+10 SAR` = `+755 PKR` on `QASAR AL SHARQ + WAQAR SALMIYA` Quad), or seasonal/Ramadan hotel tariff escalations in Feb 2027.

### 2.2 Exact Component Deconstruction (Verified Down to `0.01 PKR`)

| Product / Passenger Class | Exact Verified Formula (PKR) | Live Empirical Proof (`QASAR AL SHARQ` 7N + `WAQAR ROTANA` 7N, `Triple`, Flight `PK 759/760` `fa.adult_selling = 180,000`) |
| :--- | :--- | :--- |
| **Hotels-Only (`POST /hotel-stays`)** | `Σ (Hotel_SAR × Nights × 75.50)` | `36,995.00` (Makkah 7N) + `71,347.50` (Madinah 7N) = **`108,342.50 PKR`** per Double room (`54,171.25/adult`). Infants & CWB = **`0 PKR`** (*"free"*). |
| **Land-Only — Adult / Child With Bed** | `69,025.00 + HotelShare_PKR` | Double: `69,025.00 + 54,171.25` = **`123,196.25 PKR`** (`21-search-land-only` & `29-quote-land-only`). Triple: `69,025.00 + 36,820.60` = **`105,845.60 PKR`** (`22-search-land-only`). |
| **Land-Only — Child Without Bed (CWB)** | **`69,025.00 PKR`** (Fixed: Visa + Shared Transport + Net Land Margin) | Identical **`69,025.00 PKR`** across **207 / 207** Land-Only results (`22-search-land-only-family-cwb-infant.json`). |
| **Land-Only — Infant (`< 2y`)** | **`42,230.00 PKR`** (Fixed: Infant Umrah Visa, `0` bed, `0` bus seat) | Identical **`42,230.00 PKR`** across **207 / 207** Land-Only results (`package_discount_infant = 0`). |
| **With-Flight — Adult / Child With Bed** | `(GroupTicket.adult_selling - 1,000) + 69,025.00 + HotelShare_PKR` = **`GroupTicket.adult_selling + 68,025.00 + HotelShare_PKR`** | `179,000.00 + 105,845.60` = **`284,845.60 PKR`** (`30-search-with-flight` & `31-quote-with-flight`, matching `flight-board` to `0.01 PKR`!). Verified identically (`+68,025.00`) across **all 5 upstream portals** (`portal_6a64a79d`, `6a47f3cf`, `6a47f417`, `6a47f347` UpSky, `6a47f395`)! |
| **With-Flight — Child Without Bed (CWB)** | `(GroupTicket.adult_selling - 1,000) + 69,025.00` = **`GroupTicket.adult_selling + 68,025.00`** | `179,000.00 + 69,025.00` = **`248,025.00 PKR`** (`31-quote-with-flight-jan-family.json` — pays full bundled adult ticket fare + land visa/transport!). |
| **With-Flight — Infant (`< 2y`)** | **`42,230.00 (Infant Visa) + 30,000.00 (Infant Flight Fare) = 72,230.00 PKR`** *(when `infant_fare_pending: false`)* | `42,230.00 + 30,000.00` = **`72,230.00 PKR`** (`31-quote-with-flight-jan-family.json`), even though standalone `flights-agency` lists `infant_selling: 0` on `sky-b89e0279f915`! |

- **Bundle Ticket Discount (`-1,000 PKR`)**: Every standalone Group Ticket in `/api/flights/agency` carries `PKR +1,000` more than its ticket component inside `/api/public-packages/flight-board` and `/search` (`180,000` standalone vs `179,000` inside package), proving SAER adds a `1,000 PKR` standalone ticket fee on Group Tickets that is waived when bundled with SAER's own Umrah land package.
- **PKR Display Rounding**: Backend returns exact 2-decimal floats (e.g., `279,299.34`, `271,807.50`); the React SPA formats all display amounts via `Math.round(val).toLocaleString("en-PK")`, while `/umrah-orders/quote` sums unrounded line amounts (`1,174,791.80` vs `/search` `group_total: 1,174,791.79` — `0.01 PKR` float drift).

---

## 3. Agency Discounts (`PKR 16,000 Off`), Commissions & Display Markup (Definitive Proof)

A primary audit objective was resolving how SAER's active notice (*"Umrah packages PKR 16,000 off + group tickets final payable"*) and `discount_group_id: "6b26e22d5fda651e281e9a1f"` interact with API prices and `/api/agencies/me/markup`:

1. **`GET /api/discounts/6b26e22d5fda651e281e9a1f` (`NEW AGENCIES DISCOUNT`, updated `2026-12-20`)**:
   - `ticket_discount`: **`0 PKR`** (`fixed`) -> Group Ticket prices in `/api/flights/agency` are **final net payable**.
   - `package_discount` (Adult): **`16,000 PKR`** (`fixed`).
   - `package_discount_child` (CWB-with-bed): **`16,000 PKR`**.
   - `package_discount_child_no_bed` (CWB-no-bed): **`16,000 PKR`**.
   - `package_discount_infant`: **`0 PKR`**.
   - `hotel_discounts`: `[]` (no per-hotel override).
2. **Proof That `PKR 16,000` Is ALREADY Pre-Deducted in Authenticated API Responses**:
   - Comparing `flight-board` (`279,735.00`), `POST /public-packages/search` (`279,735.01` / `284,845.60`), and `POST /umrah-orders/quote` (`base_total = total = 1,174,791.80`, `adult.each = 284,845.60`) proves **ZERO additional `16,000 PKR` deduction occurs at `/quote` or checkout!**
   - The backend evaluates the caller's Bearer JWT `discount_group_id` server-side when serving `flight-board` (hence why `GET /api/public-packages/flight-board` returns `403 Not authenticated` without a Bearer token!) and `POST /public-packages/search`, subtracting `16,000 PKR` from the pre-discount B2C land base (`~85,025 PKR` -> **`69,025 PKR` net B2B** for Adult/Child/CWB, while leaving Infant at full `42,230 PKR` because `package_discount_infant = 0`)!
3. **No Back-Office Commission (`commission_group_id: null`)**: Our agency carries `commission_group_id: null` and `service_charge_group_id: "6aa2fbfca5c0f48e65b6fc6e"`.
4. **Agency Display Markup (`GET/PUT /api/agencies/me/markup`)**: Returns `{ "group_tickets": 0, "umrah": 0 }`. Confirmed in `index-1MepNEm2.js@437831` and `10-agency-guides-my.json` to be **100% client-side display-only** (*"When you book, you pay our real price"*).

> [!IMPORTANT]
> **Owner-Verified Commercial Commission Confirmation (`2026-12-24`) & Mandatory Al Ramlah Sync Rule**:
> The agency owner explicitly confirmed that SAER carries **`0` further offline commission deduction** (`commissionDeductionPkr = 0`, `priceBasis: "b2b_net"`) across both Umrah packages and Group Tickets because SAER's **`PKR 16,000` `NEW AGENCIES DISCOUNT`** (`discount_group_id: "6b26e22d5fda651e281e9a1f"`) is **already pre-subtracted server-side** in authenticated API responses (`flight-board`, `?flight=`, `public-packages/search`, `flights/agency`), with `commission_group_id = null` and `ticket_discount = 0`. Authenticated SAER API prices are **100% FINAL NET B2B PAYABLE** — **NEVER subtract `16,000 PKR` a second time!** Doing so would under-price Al Ramlah's retail packages by `PKR 16,000/pax`!

---

## 4. Prepaid Wallet, Hold Timers, Manual Desk Gate & Cancellation Rules

Authoritatively verified from `10-agency-guides-my.json` (`7` official SAER guides), `11-bank-accounts-system.json`, `13-agency-statement.json`, and `UmrahOrderForm-LGvj90eU.js`:

| Operational Policy | Umrah Packages (`All Flights` & `Custom Umrah`) | Group Airline Tickets (`/api/flights/agency`) |
| :--- | :--- | :--- |
| **Payment & Credit Model** | **100% Prepaid Portal Wallet** (`credit_limit: 0`, `available_credit: 0`, `balance: 0`). *"Credit limits are not available yet."* Top-up via bank transfer slip (mandatory slip photo/PDF), cash, or cheque to SAER's active **UBL** account (`SAER KARO TRAVEL & TOUR SMC PVT LTD`), manually approved by SAER accounts. | Same 100% prepaid portal wallet. |
| **Quote / Price Hold Window** | **1 hour (`3,600s`)** from `POST /public-packages/search` (`sid` expires with `HTTP 410`/`404`). | Real-time seat count re-verified via `POST /api/flights/seats`; held until payment deadline shown on booking. |
| **Seat Hold & Manual Desk Gate** | **CRITICAL RISK — SEATS ARE NOT HELD ON ORDER CREATION!** Agency must place order (`POST /umrah-orders/book`, `0` charge), then **WhatsApp SAER desk** (*"Booking bana di hai, hotels confirm kar dein"* + booking ref), wait for manual hotel confirmation email, and THEN click **Send to desk** (`POST /umrah-orders/:id/send-to-desk`) to hold wallet funds and lock group seats! | `POST /api/ticket-bookings/` **holds seats immediately** at `0` charge until the booking deadline; **exception**: flights departing within **3 days** require immediate wallet payment at booking! |
| **Expired Booking Remake** | None — must run a fresh `/search`. | **6-Hour Remake Window**: Expired unpaid group ticket bookings may be remade within `6h` via `/remake-quote` + `/remake?accept_price_change=true\|false`. |
| **Free Cancellation Policy** | **Free cancellation** (`POST /umrah-orders/:id/cancel`) strictly **before** `send-to-desk`. Post-desk cancellations handled offline by 24/7 desk. | **Free cancellation** (`DELETE /api/ticket-bookings/:id`) strictly **before** `pay-ledger` (send-to-desk). |
| **Passport & Document Requirements** | **With-Flight & Land-Only**: Passport scan (server OCR `/read-passport`), **manual issue date required**, minimum **6-month expiry after travel**. Land-Only ALSO requires passenger's own flight airline, PNR, flight numbers, dates & times (`/own-flight`). **Hotels-Only**: Guest name & gender only (passport optional, no flight needed). | Exact passport name, passport number, DOB, issue date & expiry date required on booking. |
| **Historical Account Ledger Check** | Verified live on `2026-12-22`: `0` Umrah bookings (`[]`), `0` ticket bookings (`[]`), `0` deposits (`[]`), `0` ledger rows (`opening_balance: 0`, `current_balance: 0`). | Same (`balance: 0`). |
