# Audit Report 09: Inquiry & Booking Traceability, Metadata Persistence & Post-Edit Forensics Audit

**Auditor**: `audit-public-inquiry` (Read-Only Codebase & Runtime Contract Audit)  
**Scope**: All public inquiry/booking/WhatsApp CTAs (`web/components/public/**`, `web/components/planner/**`, `web/components/seo/**`), Server Actions (`web/app/actions/public-booking.ts`, `web/app/actions/applications.ts`, `web/app/actions/quotes.ts`), Schema (`web/db/schema/applications.ts`), Itinerary & Voucher Loaders (`web/lib/domain/voucher-itinerary.ts`, `web/components/public/voucher-loader.ts`, `web/app/(public)/track/page.tsx`, `web/app/(public)/voucher/[token]/page.tsx`), and Admin Desk Dossier (`web/app/admin/(dashboard)/applications/[id]/page.tsx`, `web/components/admin/applications/**`)  
**Target Policy Benchmark**: **Strict Immutable Inquiry-Time Snapshot + Direct-Beats-Reseller + Backup Vendor Visibility**

---

## 1. Executive Verdict & Target-Policy Scorecard

**Overall Grade: `FAIL (Critical Operational Risk)`** against the user's target policy (**Strict Immutable Inquiry-Time Snapshot + Direct-Beats-Reseller + Backup Vendor Visibility**).

While Al Ramlah Travels has strong transactional seat locks (`SELECT ... FOR UPDATE` on `approved` transitions in `quotes.ts`), strong payment ledger reconciliation, and strong `staff` wholesale redaction (`T-061`), **the booking/inquiry data model stores ZERO immutable vendor/option snapshot**. Instead, bookings rely on **live mutable foreign keys** (`groupPackageId`, `groupDepartureId`, `groupTicketId`, `supplierId`), a **one-way non-invertible SHA-256 hash** (`selectedHotelOptionCode = OPT-8hex`), and a **staff-editable free-text string** (`customerPriceNotes`).

| Policy Dimension | Grade | Critical Reality Found in Code |
| :--- | :---: | :--- |
| **1. Vendor & Upstream Code Attribution (`Q-A`)** | **D-** | `applications` saves live `supplierId` FK, **ZERO `vendorKey`**, **ZERO `vendorExternalRef` (`UP-118733` / `UG-101863` / `UPV826` / `fixid=3817`)**, **ZERO `upstreamSource`**, and **ZERO raw `optionRef`**. `OPT-8hex` is a one-way SHA-256 hash (`flight-matrix-engine.ts:463-471`) that becomes permanently unresolvable the moment a vendor removes that option from `vendor_sync_items`. Direct WhatsApp CTAs drop even `optionCode`, `batchCode`, and `flightNumber`. |
| **2. Inquiry-Time Metadata Completeness (`Q-B`)** | **F** | **NO `inquiry_snapshot_json` column exists on `applications`.** Missing: unit retail/net prices, `childrenWithBed` vs `childrenWithoutBed` split (collapsed into a single `children` integer!), hotel IDs/nights/stars/distance/`orSimilar`, flight numbers/times/baggage/`giftedInclusions`, `commissionDeductionPkr`, `portalMeta`, and competing backup vendors. |
| **3. Admin Desk Visibility (`Q-A` / `Q-B`)** | **F** | On `/admin/applications/[id]` (`application-dossier.tsx:800-876`), the **"Pre-Arranged Package Accommodations"** and **"Standard Package Rates"** cards **literally display the package's LEAD/CHEAPEST master hotel & rates (with hardcoded `258299`/`275000` fallbacks)—NOT the customer's selected multi-hotel option (`OPT-8hex`)**! Staff only see the real hotel names buried inside the editable `Customer Price Notes` textarea. |
| **4. Post-Inquiry Mutation & Removal Safety (`Q-C`)** | **F** | **P0 Silent Hotel Substitution Disaster**: If a vendor removes 1 hotel combo (out of 18) AND staff edits `customerPriceNotes`, `voucher-itinerary.ts:410-563` misses Tier 2 & Tier 3 and **Tier 4 silently substitutes the package's lead/cheapest master hotel onto the customer's `/track` page AND official `/voucher/[token]`!** Zero drift alert on +PKR 15k vendor repricing; `swapApprovedApplicationInventoryAction` (`quotes.ts:2749-2765`) fails to update `supplierId`, `selectedHotelOptionCode`, or `supplierNetCostPkr`! |
| **5. Direct-Beats-Reseller & Backup Vendor Visibility** | **F** | Zero direct-vs-reseller priority anywhere in booking resolution (`flight-matrix-engine.ts:6747-6756`); **zero record of competing/backup vendors** saved on inquiry so if the chosen vendor sells out, staff has no instant backup vendor list. |

---

## 2. Complete Map of Every Public Inquiry, Booking & WhatsApp CTA Path

```mermaid
flowchart LR
    P1["/umrah-packages + Spokes + Detail"] -->|"Book CTA"| D1["UmrahOptionBookingDrawer"]
    P1 -->|"Direct WA CTA (Unlogged)"| WA1["wa.me (NO DB Row, NO OPT code, NO Vendor)"]
    P1 -->|"Legacy Modal"| M1["GroupBookingModal"]
    P2["/group-tickets + /[route]"] -->|"Book CTA"| M2["GroupTicketBookingModal"]
    P2 -->|"Corridor WA CTA (Unlogged)"| WA2["wa.me (Generic Origin/Dest Only)"]
    P3["/hotels/[city]/[hotelSlug]"] -->|"Embedded Flight Card"| D1
    P3 -->|"Request Room Rate"| D3["QuickHotelQuoteDrawer"]
    P4["/custom-umrah"] -->|"Submit Wizard"| W4["ReviewAndSubmitStep"]

    D1 -->|"createInstantCatalogBookingAction"| APP[("DB: applications (group_booking)")]
    M1 -->|"submitGroupBookingApplication"| APP
    M2 -->|"createInstantCatalogBookingAction"| APP_T[("DB: applications (group_ticket)")]
    D3 -->|"submitPublicContactInquiryAction"| MSG[("DB: contact_messages (Free Text Only!)")]
    W4 -->|"submitCustomApplication"| APP_C[("DB: applications + application_hotel_stays")]

    APP -->|"Post-Submit WA CTA"| WA_OK["wa.me (Has ART- Ref, NO Vendor/OPT)"]
    APP --> TRK["/track + /voucher/[token]"]
    APP --> DESK["/admin/desk + /admin/applications/[id]"]
```

### Exhaustive CTA & Submission Path Catalog

| # | Public Surface | Component & Exact Lines | Action / Target | DB Table Written | WhatsApp CTA Behavior | Critical Traceability Gap |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **1A** | `/umrah-packages`, city/duration/facet spokes, `/umrah-packages/[slug]`, `/hotels/[city]/[hotelSlug]` (embedded cards) | `UmrahOptionBookingDrawer` (`umrah-option-booking-drawer.tsx:1-1883`) | `createInstantCatalogBookingAction({ kind: "umrah_package" })` (`public-booking.ts:396-770`) | `applications` (`source: "group_booking"`, `status: "quoted"`) | Post-submit `wa.me` (`public-booking.ts:756`) includes `ART-...` ref, title, pax, PKR total, UTM suffix. | No `inquiry_snapshot_json`; collapses `childrenWithBed + childrenWithoutBed` into `children`; no `vendorExternalRef` or backup vendors; does NOT write `application_hotel_stays`. |
| **1B** | Legacy / Direct Group Package Modal | `GroupBookingModal` (`group-booking-modal.tsx:1-800`) | `submitGroupBookingApplication` (`applications.ts:1652-2177`) | `applications` (`source: "group_booking"`) | Post-submit `wa.me` with `ART-...` ref. | Discrepancy vs `1A`: under-min private rooms (`adults+children < minBeds`) are NOT blocked—saved as `pending_quote` (`PKR 0`) at `applications.ts:2025-2027`. |
| **1C** | **Unlogged Direct WhatsApp CTAs** on `/umrah-packages` & `/umrah-packages/[slug]` | 1) `umrah-package-detail-showcase.tsx:571-606`<br>2) `umrah-option-booking-drawer.tsx:819-836`<br>3) `umrah-flight-board.tsx:516-520` (mobile unpriced)<br>4) `umrah-flight-board.tsx:1545-1565` (desktop unpriced)<br>5) `umrah-flight-board.tsx:6509-6522` (detail matrix unpriced) | Direct `https://wa.me/...` link | **NONE (Zero DB row!)** | 1) Showcase: title, gateway, outbound date, hotel names+nights, room, pax, est. total.<br>2) Drawer: title, hotel names, room, pax.<br>3–5) Board unpriced: **ONLY title + Makkah hotel name!** | **ZERO `ART-` ref, ZERO `optionCode`, ZERO `packageId`/`slug`, ZERO `batchCode`, ZERO `flightNumber`, ZERO `returnDate`, ZERO vendor/upstream code.** Staff literally cannot identify which vendor or flight option the customer clicked! |
| **2A** | `/group-tickets` & `/group-tickets/[route]` | `GroupTicketBookingModal` (`group-ticket-booking-modal.tsx:1-800`) | `createInstantCatalogBookingAction({ kind: "group_ticket" })` (`public-booking.ts:772-952`) (and legacy `submitGroupTicketApplication` `applications.ts:2183-2482`) | `applications` (`source: "group_ticket"`, `status: "quoted"`) | Post-submit `wa.me` (`public-booking.ts:939`) has `ART-...` ref, ticketCode, sector, pax, total. Fallback WA (`group-ticket-booking-modal.tsx:453`) has ticketCode + sector. | No snapshot of `group_tickets` flight/date/baggage/net prices/vendor/upstreamSource; relies purely on mutable `groupTicketId` FK. |
| **2B** | `/group-tickets/[route]` Corridor WA CTA | `group-tickets/[route]/page.tsx:375-378` | Direct `https://wa.me/...` | **NONE** | Generic origin -> destination text only. | Zero flight, date, price, or vendor context. |
| **3** | `/hotels/[city]/[hotelSlug]` Quick Quote Drawer | `QuickHotelQuoteDrawer` (`quick-hotel-quote-drawer.tsx:1-735`) invoked from `hotel-detail-spoke-view.tsx:331, 420` | `submitPublicContactInquiryAction` (`applications.ts:3641-3735`) | `contact_messages` (NOT `applications`!) | Post-submit `wa.me` with hotel name, city, dates, pax. | Writes unstructured free-text into `contact_messages` (`subject` + `message`). **ZERO `hotelId` FK, ZERO `applications` tracking ref (`ART-`), ZERO link to `/admin/desk` pipeline or vendor hotel rates!** |
| **4** | `/custom-umrah` Wizard | `ReviewAndSubmitStep` (`review-and-submit-step.tsx:182-336`) | `submitCustomApplication` (`applications.ts:1035-1639`) | `applications` + `application_hotel_stays` + `application_transport_segments` (`source: "custom_builder"`) | Post-submit `wa.me` (`review-and-submit-step.tsx:440-463`) includes `ART-...` ref and itinerary. | `application_hotel_stays` references live `hotels.id` (renaming hotel mutates historical voucher); `visa_only` locks `lockedVisaRatePerPersonPkr`, while hotel/flight stays remain unquoted `PKR 0` until manual desk quote. |

---

## 3. Q-A: Vendor & Detail Attribution Audit (DB + WhatsApp + Admin Desk)

### 3.1 How Vendor Attribution Works Today (and Where It Breaks)
1. **On `/umrah-packages` booking (`public-booking.ts:396-770`)**:
   - Client sends `{ groupPackageId, groupDepartureId, selectedRoomType, selectedHotelOptionCode, adults, childrenWithBed, childrenWithoutBed, infants }` (`public-booking.ts:165-190`).
   - Server calls `resolveServerBookingOptionPricing(...)` (`flight-matrix-engine.ts:6720-6899`), which resolves `selectedHotelOptionCode` (`OPT-8hex`) against `groupPackageId` (or falls back to a sibling vendor package inside `contributingPackageIds` at `L6747-6756`).
   - Server persists `groupPackageId: resolvedPkgId`, `groupDepartureId: resolvedDepId`, `supplierId: pkg.supplierId`, `selectedHotelOptionCode: option.optionCode`, `agreedTotalPkr`, `supplierNetCostPkr`, `commissionPkr` (`public-booking.ts:675-733`).
   - **HOW DO WE KNOW WHICH VENDOR?** Only by joining `applications.supplierId -> suppliers.name` (visible ONLY to `super_admin` on `/admin/applications/[id]`; redacted to `null` for `staff` at `applications/[id]/page.tsx:359-360`).
   - **HOW DO WE KNOW WHICH UPSTREAM CODE (`UP-118733`, `UG-101863`, `UPV826`, `fixid=3817`)?**
     - **WE DON'T STORE IT ON `applications`!**
     - `group_packages.vendor_external_ref` holds ONLY the **package/flight-level** ref (e.g., `UP-118733` or flight batch ref), NOT the specific hotel combination's `optionRef` (unless it was the single lead combo).
     - `applications.selected_hotel_option_code` stores `OPT-<8hex>` = `SHA256("${packageId}:${rawKey}")` (`flight-matrix-engine.ts:463-471`, single colon `:`). **SHA-256 is one-way.** The only way to map `OPT-8hex` back to the vendor's actual `optionRef` / hotel combo is by scanning the **live, mutable** `vendor_sync_items.payload_json`! Once the vendor drops or re-indexes that option in a later sync, the upstream code is **permanently lost**.
2. **On `/group-tickets` booking (`public-booking.ts:772-952`)**:
   - Persists `groupTicketId`, `supplierId: ticket.supplierId`, `agreedTotalPkr`, `supplierNetCostPkr`, `commissionPkr`.
   - Upstream code (`group_tickets.vendor_external_ref`) and `upstreamSource` (`upsky`, `ecrm`, etc.) are ONLY readable by joining live `group_tickets`—and **NOT even displayed** in `ApplicationDossier` (`application-dossier.tsx:612-699`)!
3. **What Staff Actually Sees on `/admin/desk` & `/admin/applications/[id]` (CRITICAL BUG)**:
   - **`ApplicationQuickDrawer` (`application-quick-drawer.tsx:282-361`)**: Shows ONLY `groupPackage.title`, dates, pax, and PKR totals—**NO supplier name, NO `selectedHotelOptionCode`, NO selected hotels!**
   - **`ApplicationDossier` (`application-dossier.tsx:237-260, 702-879`)**:
     - Header (`L237-260`): Shows `Hotel Tier: OPT-XXXXXXXX` (opaque hash) and `Supplier: {name}` (only for `super_admin`). **NEVER displays `vendorExternalRef` or `upstreamSource` even for `super_admin`!**
     - **WRONG HOTELS & WRONG RATES BUG (`application-dossier.tsx:800-876`)**:
       - Lines `800–841` ("Pre-Arranged Package Accommodations") render `application.groupPackage.makkahHotel.name` & `madinahHotel.name`—**the package's LEAD/CHEAPEST hotel, NOT the customer's chosen `selectedHotelOptionCode`!**
       - Lines `844–876` ("Standard Package Rates") render `application.groupPackage.sharingPricePkr` / `quadPricePkr` / `triplePricePkr` / `doublePricePkr` with hardcoded fallbacks (`|| 258299`, `|| 275000`, `|| 295000`, `|| 325000`)—**NOT the rates of the customer's selected hotel option!**
       - The ONLY place on the entire Admin screen where staff can read which hotels the pilgrim actually booked is inside the raw editable `Customer Price Notes` textarea (`BookingPricingAndPaymentCard`, `booking-pricing-and-payment-card.tsx:237-239`)!

---

## 4. Q-B: Metadata Completeness Matrix (Saved vs NOT Saved at Inquiry Creation)

| Metadata Field | Required for Ops / Forensics? | Saved on `applications`? | Where Stored / Missing Evidence | Mutable or Immutable? |
| :--- | :---: | :---: | :--- | :--- |
| `referenceNumber` (`ART-YYYYMMDD-XXXX`) | Yes | **YES** | `applications.reference_number` (`public-booking.ts:678`) | Immutable |
| `groupPackageId` / `groupDepartureId` / `groupTicketId` | Yes | **YES** | `applications.{group_package_id, group_departure_id, group_ticket_id}` (`public-booking.ts:717-718, 865`) | **Mutable FK** (target rows overwritten by sync; swapped without clearing stale fields in `quotes.ts:2749`) |
| `supplierId` | Yes | **YES** | `applications.supplier_id` (`public-booking.ts:721, 868`) | Live FK (not updated on inventory swap!) |
| `vendorKey` (`upsky`/`tfctours`/`jinnah`/`saer`) | Yes | **NO** | Not stored as snapshot column | Missing |
| `vendorExternalRef` (`UP-118733`, `UG-101863`, `UPV826`, `fixid=3817`) | **CRITICAL** | **NO** | Not stored on `applications`; only live on `group_packages`/`group_tickets` | **Lost on option removal** |
| Raw `optionRef` (invertible hotel-combo ID) | **CRITICAL** | **NO** | Only one-way SHA-256 `selectedHotelOptionCode` (`OPT-8hex`) is stored (`public-booking.ts:720`) | **Uninvertible after sync overwrite** |
| `upstreamSource` (`commission`/`non_commission`/`ecrm`/`upsky`) | **CRITICAL** | **NO** | Not stored on `applications` | Missing |
| `commissionDeductionPkr` / `markupMode` / `markupValue` / `portalMeta` | **CRITICAL** | **NO** | Not stored on `applications` | Missing |
| `agreedTotalPkr` (Total Retail at Inquiry) | Yes | **YES** | `applications.agreed_total_pkr` (`public-booking.ts:722, 907`) | Frozen until staff edits |
| `supplierNetCostPkr` & `commissionPkr` (Total Net & Margin) | Yes | **YES** | `applications.{supplier_net_cost_pkr, commission_pkr}` (`public-booking.ts:726-727, 909-910`) | Frozen until staff edits (NOT updated on swap!) |
| Unit Breakdown (`unitRetailPkr`, `unitNetPkr`, `cwbRetailPkr`, `cwbNetPkr`, `infantRetailPkr`, `infantNetPkr`) | **CRITICAL** | **NO** | Computed transiently in `public-booking.ts:547-637` and discarded! | Missing |
| `childrenWithBed` vs `childrenWithoutBed` split | **CRITICAL** | **NO (CORRUPTED)** | `public-booking.ts:525` sums `totalChildren = childrenWithBed + childrenWithoutBed` and `L696` saves `children: totalChildren` into ONE column! Impossible to audit CWB vs CNB pricing later. | **Lossy** |
| `selectedRoomType` (`sharing`/`quad`/`triple`/`double`/`quint`) | Yes | **YES** | `applications.selected_room_type` (`public-booking.ts:719`) | Frozen |
| Makkah & Madinah Hotel IDs, Names, Stars, Distance, `isShuttle`, `orSimilar` | **CRITICAL** | **NO (FRAGILE TEXT ONLY)** | NO structured columns and NO `application_hotel_stays` rows written for `group_booking`. Only hotel names appended inside editable free-text `customerPriceNotes` (`public-booking.ts:654-671`)! | **Staff-overwritable (`quotes.ts:962`)** |
| Option-Specific `makkahNights` / `madinahNights` & 3-Leg Split (`MAK->MAD->MAK`) | **CRITICAL** | **NO** | `resolveServerBookingOptionPricing` (`flight-matrix-engine.ts:6805-6806`) returns package-level nights instead of option-level nights; 3-leg split not modeled at all. | Missing / Wrong |
| Flight Numbers, Times, Routing, `baggageAllowance`, `mealIncluded`, `giftedInclusions` | **CRITICAL** | **NO** | Read LIVE from `group_departures` / `group_packages` / `group_tickets` on every `/track`, `/admin`, and `/voucher` load! | **Mutates silently on sync** |
| `includeVisa` / `includeTransport` / `includeZiyarat` at Inquiry | Yes | **YES (Package-level)** | `applications.{include_visa, include_transport, include_ziyarat}` (`public-booking.ts:700, 703-704`)—inherits `G-02`/`G-03` bugs if package flags were corrupted. | Frozen |
| **Competing / Backup Vendors Snapshot** (other vendors, prices, seats on same flight at inquiry time) | **CRITICAL** | **NO** | Never recorded anywhere (`contributingPackageIds` discarded after booking). | Missing |
| UTM & Acquisition Attribution (7 columns) | Yes | **YES** | `applications.{utm_source..http_referrer}` (`public-booking.ts:688-694`) | Immutable |

---

## 5. Q-C: Post-Inquiry Mutation & Removal Forensics (5 Live Scenarios)

Every scenario below traces exact execution across **PostgreSQL**, **`/track` (`applications.ts:2771-3155`)**, **`/admin/desk` & `/admin/applications/[id]` (`quotes.ts`, `application-dossier.tsx`)**, **`/voucher/[token]` (`voucher-loader.ts`, `voucher-itinerary.ts`)**, and **`SELECT ... FOR UPDATE` seat holds (`quotes.ts:526-718`)**.

```mermaid
flowchart TD
    SYNC_EDIT["Vendor Sync Overwrites vendor_sync_items.payload_json (1 Hotel Combo Removed)"]
    V_LOAD["/track or /voucher/[token] calls resolveApplicationVoucherItinerary (voucher-itinerary.ts)"]
    T1["Tier 1 (L335-407): groupPackage.multiHotelOptions JSONB (Empty for uncurated synced group_booking)"]
    T2["Tier 2 (L410-475): Lookup OPT-8hex in LIVE vendor_sync_items.payload_json"]
    T3["Tier 3 (L478-502): Regex-parse applications.customerPriceNotes"]
    T4["Tier 4 (L504-563): Fallback to LIVE group_packages LEAD MASTER HOTEL!"]

    SYNC_EDIT --> V_LOAD
    V_LOAD --> T1
    T1 --> T2
    T2 -->|"MISS (Option removed or re-indexed)"| T3
    T3 -->|"Hit (ONLY if staff never edited notes)"| DEG["Degraded Display (0 stars, no distance, package-level nights)"]
    T3 -->|"MISS (Staff edited customerPriceNotes in Desk!)"| T4
    T4 --> DISASTER["P0 DISASTER: Wrong Cheapest Lead Hotel Printed on Official Voucher!"]
```

### Scenario 1: Vendor Increases or Decreases Package Price by PKR 15,000 (10 mins or 3 days after inquiry)
- **PostgreSQL**: Sync updates `group_packages` & `vendor_sync_items.payload_json`. The customer's `applications` row keeps its inquiry-time `agreedTotalPkr`, `supplierNetCostPkr`, and `commissionPkr` frozen.
- **`/track`**: Continues showing the original `agreedTotalPkr`. Customer can click **"Accept Quote"** (`respondToApplicationQuoteAction`, `applications.ts:3340-3460`) with **zero price-freshness revalidation** against current vendor net cost!
- **`/admin/desk` & `/admin/applications/[id]`**:
  - `BookingPricingAndPaymentCard` shows ONLY the old inquiry-time `supplierNetCostPkr` (`booking-pricing-and-payment-card.tsx:247-252`). **Zero live drift warning** comparing `applications.supplierNetCostPkr` against current `vendor_sync_items` net cost!
  - Meanwhile, `ApplicationDossier` (`application-dossier.tsx:844-876`) displays the LIVE updated `groupPackage` lead rates—creating silent contradiction with the frozen `agreedTotalPkr` on the right card.
  - **Approval Risk**: Staff clicks `Approve` (`saveDirectBookingPricingAction` in `quotes.ts:1160`). `BELOW_NET_COST_FORBIDDEN` checks `agreedTotalPkr < supplierNetCostPkr` using the **stale** `supplierNetCostPkr`! Al Ramlah confirms the booking at the old retail price and **silently absorbs a PKR 15,000+ net loss** (or fails to pass/capture a PKR 15,000 price drop).

### Scenario 2: Vendor Removes ONLY That 1 Hotel Combination (Out of 18) While Keeping the Flight Open
- **PostgreSQL**: Sync overwrites `vendor_sync_items.payload_json` in place (`vendor-sync.ts:1471`), permanently deleting the removed combo's entry from `payload_json`. `group_departures.status` stays `"open"`.
- **`/track` & `/voucher/[token]` (`voucher-itinerary.ts:410-563`)**:
  - **Tier 2 (`L410-475`)** scans live `vendor_sync_items.payload_json` for `OPT-8hex` -> **MISS!**
  - **Tier 3 (`L478-502`)** tries to regex-extract hotel names from `applications.customerPriceNotes` (`[Option OPT-XXXX: Makkah & Madinah]`).
    - If untouched: renders hotel names ONLY, with `starRating: null`, `distanceLabel: null`, `isShuttle: false`, and package-level `makkahNights`/`madinahNights` (wrong if the option had custom nights).
    - **If staff EVER edited `customerPriceNotes`** (e.g., to write bank transfer instructions or a discount note in `BookingPricingAndPaymentCard` -> `quotes.ts:962, 978`) and dropped the bracketed `[Option OPT-XXXX: ...]` tag: Tier 3 **MISSES**!
  - **Tier 4 (`L504-563`) — P0 SILENT HOTEL SUBSTITUTION**: Falls back to `groupPackage.makkahHotel` & `groupPackage.madinahHotel` (the package's cheapest/lead master hotel!). The customer's **`/track` portal AND printable `/voucher/[token]` silently replace e.g. 5-Star Swissotel with 3-Star Economy Shuttle Hotel** without any error or warning!
- **Seat Hold & Approval (`quotes.ts:526-611`)**: `adjustSeatInventoryOnTransitionTx` checks ONLY `group_packages.isActive`, `group_departures.status`, `departureDate`, and `seatsRemaining`. It **NEVER checks whether `selectedHotelOptionCode` still exists in `vendor_sync_items`**. Staff can approve the booking, lock seats, and issue a voucher for a **deleted hotel combination**!

### Scenario 3: Vendor Removes or Sells Out (`availableSeats = 0`) the Entire Flight Departure
- **PostgreSQL**: Sync updates `group_departures.status = "closed"` (or `"sold_out"` / `bookedSeats = totalSeats`), or sets `group_packages.isActive = false` (or `group_tickets.isActive = false` / `status = "closed"`).
- **`/track` (`applications.ts:2771-3155`)**:
  - `lookupApplicationStatus` does **NOT** warn the customer that the flight is now closed/sold out—it still renders `"Official Quotation Ready"` with an active `"Accept Quote"` button!
  - Only when the customer clicks `"Accept Quote"` (`respondToApplicationQuoteAction`, `applications.ts:3400-3446`) does it fail with `"This group package is no longer active"` or `"Selected departure batch is sold out or closed"`.
- **`/admin/desk` Approval (`quotes.ts:526-718`)**:
  - **STRONG GUARD**: `adjustSeatInventoryOnTransitionTx` locks the row with `SELECT ... FOR UPDATE` and properly **blocks approval** with explicit error codes: `PACKAGE_INACTIVE`, `BATCH_CLOSED`, `BATCH_EXPIRED`, `INSUFFICIENT_SEATS` (or `TICKET_INACTIVE`, `TICKET_CLOSED`, `TICKET_EXPIRED`).
- **Already-Approved Booking (`voucher-loader.ts:174-280`)**:
  - If the booking was already `approved` before the vendor closed the flight, `/voucher/[token]` continues serving `200 OK` with **zero alert** to staff or customer, and continues reading live mutable `group_departures` fields (`flightScheduleSummary`, `baggageAllowance`, `outboundFlightNumber`)—meaning a sync change silently alters an issued voucher!

### Scenario 4: Vendor Renames Hotel (`"Mira Shaeb"` -> `"Mira Shaeb Or Similar"`) or Ingestion Creates a New Canonical Row
- **Same `optionRef`, Renamed Hotel Text**: `OPT-8hex` still matches in Tier 2 (`voucher-itinerary.ts:410-475`), so `/track` and `/voucher/[token]` **silently mutate** the customer's hotel name to `"Mira Shaeb Or Similar"` after booking without consent or audit trail.
- **Re-indexed `optionRef` or New Canonical Package Row**: `OPT-8hex` hash changes (`SHA256("${packageId}:${newOptionRef}")`), so Tier 2 misses -> falls to Tier 3 -> **falls to Tier 4 Silent Hotel Substitution** if `customerPriceNotes` was modified.
- **Custom Builder (`application_hotel_stays`)**: `hotelId` has `onDelete: "restrict"`, preventing deletion, but renaming `hotels.name` or changing `starRating`/`distanceLabel` in catalog (`hotels` table) silently mutates all historical custom booking vouchers (`voucher-loader.ts:374`).

### Scenario 5: Staff Approves, Swaps Inventory, or Issues Voucher on `/admin/desk` for Expired / Closed / Repriced / Deleted-Option Package
1. **Approval Gate (`quotes.ts:526-718`, `1160`)**:
   - **Expired / Closed / Inactive / Sold-Out Departure or Ticket**: Properly **BLOCKED** under `FOR UPDATE` locks (`BATCH_EXPIRED`, `BATCH_CLOSED`, `PACKAGE_INACTIVE`, `INSUFFICIENT_SEATS`, `TICKET_*`).
   - **Repriced Package (+PKR 15k) or Deleted Single Hotel Combo**: **NOT BLOCKED**—approves cleanly with stale net cost and broken `OPT-8hex`!
2. **Voucher Issuance (`issueApplicationVoucherTokenAction`, `quotes.ts:2846-3006`)**:
   - Strictly gates on `status === "approved"` AND `agreedTotalPkr > 0` AND verified ledger `paymentStatus IN ("deposit_paid", "paid_in_full")`.
   - Does **NOT** re-check whether the departure is still active/unexpired or whether `selectedHotelOptionCode` still resolves cleanly (can mint a voucher URL that prints a Tier-4-substituted wrong hotel!).
3. **CRITICAL BUG IN `swapApprovedApplicationInventoryAction` (`quotes.ts:2401-2840`)**:
   - Designed for staff to move an already-approved booking from a closed/sold-out departure onto a replacement departure (`targetDep`).
   - At `quotes.ts:2749-2765`, the transaction updates ONLY `groupDepartureId`, `groupPackageId`, `groupTicketId`, `ksaArrivalDate`, `ksaDepartureDate`, `agreedTotalPkr`, `commissionPkr`, payment fields, and `voucherToken`.
   - **IT FORGETS TO UPDATE**:
     - `applications.supplierId` (still points to the OLD vendor even if `targetDep` belongs to a different vendor!).
     - `applications.selectedHotelOptionCode` (still holds the OLD package's `OPT-8hex` hash, which **guarantees a Tier-2 miss** on the new package!).
     - `applications.supplierNetCostPkr` (still holds the OLD vendor's net cost, making `nextCommissionPkr = nextAgreedTotalPkr - oldSupplierNet` at `L2738-2739` **financially wrong**!).
     - `applications.customerPriceNotes` & `departureCityId` (still describe the old package/batch/option!).

---

## 6. Target Architecture Blueprint: Immutable Inquiry Snapshot + Drift Detection + Backup Vendors

*(Design blueprint only — zero code modified in this read-only audit.)*

### 6.1 Add `applications.inquiry_snapshot_json` (`jsonb`, Write-Once Immutable)
Populate atomically inside `createInstantCatalogBookingAction` (`public-booking.ts`), `submitGroupBookingApplication` (`applications.ts`), `submitGroupTicketApplication`, and `submitCustomApplication`:
```json
{
  "schemaVersion": 1,
  "capturedAtIso": "2026-12-21T12:00:00Z",
  "inventoryType": "umrah_package",
  "vendor": {
    "supplierId": "uuid",
    "vendorKey": "upsky",
    "adapter": "upsky_mcp",
    "isDirectVendor": true,
    "vendorExternalRef": "UP-118733",
    "rawOptionRef": "UP-118733::opt-14",
    "optionCode": "OPT-345BD902",
    "upstreamSource": "commission",
    "commissionDeductionPkr": 22000,
    "markupMode": "fixed_pkr",
    "markupValue": 20000,
    "portalMeta": { "priceBasis": "gross_minus_commission" }
  },
  "flight": {
    "batchCode": "ART-SV735-20260415",
    "gatewayCode": "LHE",
    "airlineIata": "SV",
    "outboundFlightNumber": "SV735",
    "outboundDate": "2026-04-15",
    "outboundTime": "11:45",
    "returnFlightNumber": "SV738",
    "returnDate": "2026-04-30",
    "returnTime": "02:15",
    "baggageAllowance": "Out: 46 KG · Ret: 46 KG",
    "mealIncluded": true,
    "seatsRemainingAtInquiry": 14
  },
  "hotels": {
    "stays": [
      { "leg": 1, "city": "makkah", "hotelId": "uuid", "name": "Swissotel Al Maqam", "stars": 5, "distanceMeters": 50, "isShuttle": false, "orSimilar": true, "nights": 5 },
      { "leg": 2, "city": "madinah", "hotelId": "uuid", "name": "Pullman Zamzam Madinah", "stars": 5, "distanceMeters": 150, "isShuttle": false, "orSimilar": true, "nights": 5 },
      { "leg": 3, "city": "makkah", "hotelId": "uuid", "name": "Swissotel Al Maqam", "stars": 5, "distanceMeters": 50, "isShuttle": false, "orSimilar": true, "nights": 4 }
    ],
    "inclusions": { "visa": true, "transport": true, "ziyarat": false, "giftedInclusions": [] }
  },
  "pricing": {
    "selectedRoomType": "quad",
    "pax": { "adults": 3, "childrenWithBed": 1, "childrenWithoutBed": 0, "infants": 1 },
    "unitRetailPkr": 310000,
    "unitNetPkr": 290000,
    "cwbRetailPkr": 215000,
    "cwbNetPkr": 195000,
    "infantRetailPkr": 77000,
    "infantNetPkr": 72000,
    "totalRetailPkr": 1317000,
    "totalNetPkr": 1232000
  },
  "backupVendors": [
    {
      "supplierId": "uuid-tfc",
      "vendorKey": "tfctours",
      "isDirectVendor": false,
      "vendorExternalRef": "UG-101863",
      "rawOptionRef": "UG-101863::opt-09",
      "unitRetailPkr": 315000,
      "unitNetPkr": 295000,
      "seatsRemaining": 22
    }
  ]
}
```

### 6.2 Five Mandatory Engineering Controls
1. **Make `inquiry_snapshot_json` the Tier-1 Source of Truth for `/track`, `/admin/applications/[id]`, and `/voucher/[token]`**:
   - Rewrite `voucher-itinerary.ts` so `inquiry_snapshot_json` is read **FIRST** (never mutated by subsequent syncs or staff `customerPriceNotes` edits!), completely eliminating the Tier-4 Silent Hotel Substitution bug.
   - Fix `ApplicationDossier` (`application-dossier.tsx:800-876`) to render the customer's actual booked hotels, room tier, unit prices, `vendorExternalRef`, `upstreamSource`, and `backupVendors` (super-admin gated per `T-061`) from `inquiry_snapshot_json` instead of the package's lead master hotels.
2. **Add Live Sync Drift Panel + Pre-Approval Gate on `/admin/applications/[id]`**:
   - On dossier load (`applications/[id]/page.tsx`) and inside `saveDirectBookingPricingAction` (`quotes.ts`) when transitioning to `approved`, compare `inquiry_snapshot_json` against live `vendor_sync_items` / `group_departures` / `group_tickets`:
     - Surface an explicit **Drift Banner**: `"Vendor Net Cost Changed (+PKR 15,000)"`, `"Selected Hotel Option Removed by Vendor"`, or `"Departure Sold Out — 2 Backup Vendors Available"`.
     - Require explicit `super_admin` acknowledgement (`confirmVendorDrift: true`) before approving a booking whose net cost increased or whose hotel option disappeared from live vendor sync.
3. **Fix `swapApprovedApplicationInventoryAction` (`quotes.ts:2749-2765`)**:
   - Atomically update `supplierId`, `selectedHotelOptionCode`, `supplierNetCostPkr`, `departureCityId`, and append a versioned `swapHistory` entry inside `inquiry_snapshot_json` whenever an approved booking is moved to a replacement departure/ticket.
4. **Harden ALL Direct WhatsApp CTAs & `QuickHotelQuoteDrawer`**:
   - Embed deterministic compact identifiers (`Ref/Pkg`, `OPT-8hex`, `Flight#`, `Date`, `Room`, `Pax`, `PKR`) in every direct pre-booking `wa.me` CTA (`umrah-package-detail-showcase.tsx`, `umrah-option-booking-drawer.tsx`, `umrah-flight-board.tsx`), OR route them through a lightweight `logPublicWhatsappIntentAction` returning an `ART-WA-...` short code.
   - Upgrade `QuickHotelQuoteDrawer` to store `hotelId` FK (or create a structured `applications` row with `presetMode: "hotels_only"`) instead of unstructured `contact_messages` free text.
5. **Enforce Direct-Beats-Reseller & Preserve `childrenWithBed` vs `childrenWithoutBed`**:
   - Persist `childrenWithBed` and `childrenWithoutBed` separately (inside `inquiry_snapshot_json` and/or explicit column) so CWB/CNB billing is auditable.
   - Apply `VENDOR_PRIORITY` (`direct > reseller`) inside `resolveServerBookingOptionPricing` and capture all remaining sibling vendors into `inquiry_snapshot_json.backupVendors`.
