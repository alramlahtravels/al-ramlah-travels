# 01 — Business Model, Ledger & Pricing Forensics

## 1. Dual-Domain B2B & Public Showcase Operating Model

Rahimia Group splits its web presence across **two separate domains and tech stacks**:

- **Closed B2B Wholesaler CRM (`https://www.rahimiagroup.pk` — IIS 10.0 / eTravel CRM 15–16)**:
  - Unauthenticated requests to `https://www.rahimiagroup.pk/` redirect immediately (`302`) to `/CRM/Login.aspx` (`/robots.txt` and `/sitemap.xml` return `404`). All live seat-allocated Umrah Group packages (`305` packages / `108` flight batches), agency reservation submission, voucher issuance, and ledger accounting happen exclusively here.
- **Public Corporate & Hotel Showcase Site (`https://rahimiagroup.com` — WordPress + Cloudflare, Discovered in Pass 2)**:
  - Serves static corporate marketing pages (`/umrah/`, `/hajj`, `/air-ticketing/`, `/makkah-hotels/`, `/madinah-hotels/`, `/contact-us`) built by Digital Otters (originally staged on Hostinger `darkgray-kudu-821267.hostingersite.com`; sibling domains `rahimiatravels.com`, `rahimiatravels.pk`, and `rahimiagroup.com.pk` return `NXDOMAIN`).
  - Does **not** expose live flight-group inventory or online booking (only a WordPress contact/appointment form), **but** `/makkah-hotels/` (`36` cards, `12` Elementor CSS photos in `post-497.css`) and `/madinah-hotels/` (`36` cards, `33` Elementor CSS photos in `post-538.css` = **`72` cards / `45` hosted photos**) publish indicative per-bed nightly **SAR** rates (`Sharing = RoomRate÷5`, `Quad = RoomRate÷4`, `Triple = RoomRate÷3`, `Double = RoomRate÷2`) and photos for **9 of Rahimia's 12 active Umrah feed hotels** (`Anwar Al Rayan` 125 SAR/rm, `Al Juhani Ajyad` 170 SAR/rm, `Emaar Al Khair` 180 SAR/rm, `Mather Al Jewar` 225 SAR/rm, `Manazil Al Marhjaan` 130 SAR/rm, `Diyar Safa` 160 SAR/rm, `Nozol Al Falah` 190 SAR/rm, `Alkeram Aljadid` 210 SAR/rm, and `Arjwan Al Madinah` 270 SAR/rm)!
- **Corporate Footprint** (verified across `MyAccount.aspx` ledger header and `rahimiagroup.com/contact-us`):
  - **Head Office**: `Rafi Plaza Mazdoor Pulli, Sahiwal` (`+92-312-3999753`)
  - **Lahore Branch**: `3rd Floor, Building #31-B, Block J-3, Johar Town, Lahore` (`+92-312-7025548`)
  - **Additional Desks / CRM Branches**: `Islamabad` (`ddlBranch` GUID `34895620-4e39-4d64-addd-8620b55b1f87`), Sialkot, and Faisalabad.
- **Agent Onboarding**: Sub-agencies are provisioned by Rahimia Head Office as `Customer` records in DevExpress XPO (`CustomerOid` GUID + numeric prefix code + `AccountCode` in the financial chart of accounts).
- **Manual Head-Office Fulfillment ("Request -> Approve -> Issue")**:
  - Submitting an Umrah Group reservation (`/UMR/SaveReservation`) or Ticket Group reservation (`/TIK/SaveReservationTyped`) does **not** auto-issue tickets or vouchers.
  - The post-submission confirmation explicitly states:
    - Umrah Groups: *"Your request for Umrah Group reservation is submitted to Head Office for further process."* (Prints hidden initially via `style="display:none"` on `#printTicketBtn` and `#printInvoiceBtn`.)
    - Ticket Groups: *"Your request for ticket reservation is submitted for review. You will be notified once your reservation is confirmed."*
  - Reservation numbers follow sequential prefixes: `UG-` (Umrah Group), `UP-` (Umrah Package), `UR-` (Umrah Reservation, e.g., `UR-100290`).

---

## 2. Dual-Currency Agent Credit & Deposit Ledger

Forensic inspection of `/CRM/DASH/UmrahDashbaord.aspx` and `/CRM/FIN/MyAccount.aspx` reveals a **dual-currency B2B accounting architecture**:

| Ledger Sub-Account | Currency | Covered Products | Tracked Buckets |
|---|---|---|---|
| **Account Summary (SAR)** | `SAR` | Custom Umrah land bookings, Umrah visas, Saudi hotels, ground transport, accommodation-only & transport-only vouchers | `Openings`, `Invoices`, `Payments`, `Adjustments`, `Balance` across `Bookings`, `Ticket Status`, `Refunds`, `Services`, `Reservations`, `Overseas`, `Only Accomodation`, `Only Transport` |
| **Ticket & Service Invoices Summary (PKR)** | `PKR` | Fixed **Umrah Group Packages** (`/UMR/UmrahGroups`), **Ticket Groups** (`/TIK/TicketGroups`), and local service/ticket invoices | `Ticket Status` (Invoices / Amount), `Refunds` (Invoices / Amount), `Services` (Invoices / Amount) |

- **Statement Generation (`/CRM/FIN/MyAccount.aspx`)**: Uses DevExpress `ASPxDocumentViewer` (XtraReports) passing `{ AccountCode, Category, Branch, StartDate, EndDate, Currency, Department }` to render a printable 9-column multi-page statement (`Date | Type | Trans.# | Particulars | Inv/Ref | Rate | Debit | Credit | Balance` + `Total Mofa PAX` / `Total Hotel PAX`, with drill-down to `/CRM/REP/ReportViewerDetail.aspx?QueryType=LoadReport&Code={sCode}`).
- **10-Year Historical Account Sweep (`2016-10-01` to `2027-12-31`, Verified in Pass 2)**: Exhaustive read-only queries across `MyAccount.aspx` (`2016-10-01`..`2026-12-21`), `BookingsCB.aspx?QueryType=SearchBooking` (`2024`..`2027`), `VouchersCB.aspx?QueryType=VoucherSearch` (`2024`..`2027`), `List.aspx?Type={Vouchers2Draft|Vouchers2Final|MutamerVoucherPending}`, `DevMasterCB.aspx?QueryType=SearchConfirmation&Confirmation=UR-`, and `UmrahDashbaord.aspx` confirmed **`0` historical bookings, `0` vouchers, and `0` posted ledger entries (`Balance: 0 PKR / 0 SAR`)** on our newly provisioned B2B sub-agency account. Consequently, no historical invoice or credit note exists inside the portal to reveal whether offline rebates are granted.
- **No Online Payment Gateway**: Zero Stripe, JazzCash, PayFast, or card-checkout integrations exist anywhere in the portal. Settlement is 100% **B2B agency ledger / bank transfer / cash deposit** posted by Rahimia's finance team into `Latest Payments` (`Date`, `Tran. #`, `Description`, `Credit`).
- **Automated Accounting Integration**: Operational screens (`Bookings.aspx`, `Vouchers.aspx`) expose internal back-office hooks for `/CRM/REP/AutoJV.aspx` (Auto Journal Voucher), `/CRM/TRV/BookingInvoice.aspx`, `/CRM/TRV/BookingInvoiceCost.aspx`, `/CRM/TRV/BookingPLS.aspx` (Profit & Loss Statement), and `/CRM/TRV/BookingAccounts.aspx`.

---

## 3. Commissions, Discounts & Markup Mechanics (Critical Findings)

A central forensic objective was determining whether Rahimia's quoted prices are **gross retail** (with an automatic sub-agent commission deduction) or **net B2B**, and whether agents have in-portal markup controls.

### 3.1 Verified Live Probe Results

1. **In-Portal Agent Markup Controls**: **NONE.** Neither `/CRM/profile/MyProfile.aspx`, `/UMR/UmrahGroups`, `/TIK/TicketGroups`, nor `/CRM/Default.aspx` exposes any user-configurable agent markup or commission setting.
2. **Server-Side Discount Endpoint (`GET /UMR/GetTotalDiscount/`)**:
   - Invoked automatically when opening `/UMR/Register?oid=<GroupOid>` with query parameters `packageOid` and `packageCode`.
   - Returns `{ "success": true, "saleMargin": number, "apiMargin": number, "totalDiscount": number }`.
   - **Live probe results across 4 distinct combinations** (Fly Jinnah `9P` 19N by `Oid`, Saudia `SV` 20N by `Oid`, Saudia `SV` 20N by `GroupOid`, and a `14N` package by `Oid`):
     ```json
     {"success":true,"saleMargin":0,"apiMargin":0,"totalDiscount":0}
     ```
   - Furthermore, client-side reservation code in `/UMR/Register` (line 827) explicitly suppresses `PackageDiscount` on local inventory:
     ```js
     PackageDiscount: isRemoteGroup ? totalDiscountAmount : 0, // Only save discount for remote groups
     ```
3. **Federated Supplier Margin (`addMargin()`)**:
   - In `/UMR/UmrahGroups`, eTravel CRM supports aggregating external partner eTravel portals via `/UMR/GetUmrAPIData`. Each federated API record carries a server-configured `Margin` (PKR), which the browser adds client-side to `Sharing`, `QuadRoom`, `TripleRoom`, and `DoubleRoom` via `addMargin(price, margin)`.
   - On Rahimia's live portal, `GET /UMR/GetUmrAPIData` returns `[]` (`0` remote feeds), so **`Margin` is `null` (`0`)** on all 305 packages.

### 3.2 Retail Charm-Pricing Anomaly (`*999` Ending)

Despite `totalDiscount = 0` in the portal API, statistical inspection of all 305 live packages reveals an unmistakable **retail charm-pricing signature**:

| Occupancy Tier | Active Count | Min (PKR) | Max (PKR) | Ending in `999` | Notes |
|---|---:|---:|---:|---:|---|
| **Sharing** | 304 / 305 | 239,999 | 384,999 | **304 / 304 (100%)** | 1 row (`VOCO HOTEL` / `NUSK AL MADINAH` 5-star) has `Sharing = 0` |
| **QuadRoom** | 305 / 305 | 244,999 | 413,999 | **305 / 305 (100%)** | Every row ends in `999` |
| **TripleRoom** | 305 / 305 | 254,999 | 462,999 | **294 / 305 (96.4%)** | Remaining 11 rows end in `998` (e.g., `363,998`, `401,998`) due to ÷3 rounding before `-1` |
| **DoubleRoom** | 305 / 305 | 275,999 | 559,999 | **305 / 305 (100%)** | Every row ends in `999` |
| **ChildWithoutBed** | 0 / 305 | — | — | — | `0` across all 305 rows |
| **InfantPrice** | 0 / 305 | — | — | — | `0` across all 305 rows |

> [!IMPORTANT]
> **Owner-Verified Offline Commercial Commission Policy (`2026-12-24`)**:
> Forensic inspection proved that Rahimia's portal API returns **`GetTotalDiscount = 0`** (`saleMargin = 0`, `apiMargin = 0`, `totalDiscount = 0`), forces `PackageDiscount = 0` for local groups, and shows `Margin = null` (`0`) across all `305` rows — while displaying unmistakable `*999` public-flyer retail charm pricing. The agency owner has explicitly confirmed that **offline ledger settlement** governs Rahimia's commercial pricing (commission is **INCLUDED** in the portal's displayed gross `*999` package price and **DEDUCTED** offline via Head Office invoice/JV to arrive at Al Ramlah's true B2B net payable cost):
> - **Complete Umrah Packages (`/UMR/UmrahGroups`, `/api/UmrGroupView`)**: **`25,000 PKR` fixed commission deducted** (`commissionDeductionPkr = 25000`, `priceBasis: "gross_commissionable"`, `trueNet = portalPrice - 25,000`).
> - **Group Tickets (`/TIK/TicketGroups`, `/api/TikGroupView`)**: **Variable commission confirmed at purchase** → **`0` fixed automated deduction** (`commissionDeductionPkr = 0`, `priceBasis: "b2b_net"` / manual confirmation at purchase).
> - **Reconciliation with Forensic Findings**: Both observations hold simultaneously — the portal API exposes **`0` automated discount (`GetTotalDiscount = 0`)** because Rahimia publishes public `*999` flyer rates directly in eTravel CRM and settles the **`PKR 25,000`** B2B sub-agent commission offline on Head Office invoicing.
> - **Al Ramlah Ingestion Rule**: Configure **`commissionDeductionPkr = 25000`** (`trueNet = portalPrice - 25,000`) for Rahimia complete Umrah packages and **`commissionDeductionPkr = 0`** for Rahimia group tickets.

---

## 4. Room-Tier Pricing Formulas & Occupancy Rules

- **Supported Room Types in XPO (`GET /UMR/GetRoomTypes`)**: Six room tiers exist in the database (`Sharing`, `Double Bed`, `Triple Bed`, `Quad Bed`, `Quint Bed`, `Six Bed`), but `UmrGroupViewDto` only exposes **four** adult bed columns: `Sharing`, `QuadRoom`, `TripleRoom`, `DoubleRoom`. **`Quint` and `Six Bed` are NOT priced in the Umrah Group DTO** (`Quint` must be synced as `null`).
- **Zero-Price Disabling**: When a tier is `0` or `null` (as on `UP-101365`, the 5-star `VOCO HOTEL` + `NUSK AL MADINAH` package where `Sharing = 0`), the UI disables that tier's `Book Now` button and excludes `0` from the card's `"From PKR ..."` minimum price calculation.
- **Seasonal / Ramadan Escalation**:
  - Late Dec 2026 – Jan 2027 20-night economy packages start around **`239,999–291,999` PKR** (Sharing).
  - Late Feb 2027 departures (`25–26 Feb 2027`, overlapping Ramadan 1448 AH) escalate to **`343,999–384,999` PKR** (Sharing) and up to **`559,999` PKR** (Double).
- **Single-Room-Type Reservation Constraint**: On `/UMR/Register`, a single reservation selects **one** `RoomTypeOid` and **one** `PAX` count (`1..50`, capped at `AvailableSeats`), and submits `TotalAmount = getSelectedRoomPrice()` (note: client code sends single-pax unit room price as `TotalAmount` rather than `roomPrice * paxCount` — server-side Head Office recalculates the final invoice).

---

## 5. Child, Infant, Baggage & Hold/Cancellation Rules

| Policy Area | Verified Implementation in Rahimia CRM |
|---|---|
| **Child Without Bed (CWB)** | `UmrGroupViewDto` exposes `ChildWithoutBed` (currently `0` on all 305 live rows). `/UMR/Register` provides a per-passenger `childWithoutBed` boolean checkbox passed in `Mutamers[].ChildWithoutBed`. Final CWB pricing is confirmed offline by Head Office. |
| **Infant Pricing** | `UmrGroupViewDto` exposes `InfantPrice` (currently `0` on all 305 live rows). On Ticket Groups (`/TIK/TicketGroupRegister`), `Infants` is a separate dropdown (`0..9`) mapped to `PAX = 3` (Adult=`1`, Child=`2`, Infant=`3`), with default fallback DOB set to `today - 1 year` when validation is off. |
| **Infant Seat-Count Quirk (Tickets)** | In `/TIK/TicketGroupRegister` (`updatePassengers()`), `total = adults + childs + infants` is checked against `AvailableSeats`, meaning the client UI mistakenly counts infants toward aircraft seat capacity! |
| **Additional Baggage** | `/UMR/Register` includes a per-passenger `additionalBaggage` boolean checkbox (`Mutamers[].AdditionalBaggage`), with surcharge quoted offline by Head Office. |
| **Passport Validation on Hold** | Both `ClientValidationEnabled` (Umrah Register) and `tikClientValidationEnabled` (Ticket Register) are set to **`false`** in `Web.config`, allowing agents to submit seat-hold requests with only `FamilyHead` + `PAX` count (blank passport fields) or partial passenger data. When `issueDate` is filled on Umrah Register, `expiryDate` auto-populates to `+5 years`. |
| **Hold Expiry & Cancellation Rules** | **Not encoded in API or UI.** `TermsAndConditions` is empty (`""`) on all 305 live Umrah rows, and `/CRM/Notice.aspx` contains no published cancellation/hold-timeout schedule (only an empty *"Improtant Information"* shell with a `Continue` button). Ticket Groups attempt to load T&Cs dynamically from `/TIK/GetTicketGroupTerms?groupOid=`. All hold time-limits (note `(T.L)` tags on some Saudia packages, e.g., `PKG#994 26FEB LHE JED (T.L)`) and cancellation penalties are governed offline by Rahimia Head Office. |
| **Standalone Package Calculator** | `/CRM/TRV/PackageCalculator.aspx` models modular land-only pricing (`Visa` + up to 3 `Hotels` + up to 4 `Transport` legs + `Makkah/Madinah Ziarat`) across 4 package tiers (`Star`, `ECONOMY`, `Standard`, `GROUP PACKAGE`). Pass-2 deep verification proved **why** `PackageCalculatorCB.aspx` returns `0`: triggering `ddlHotel1.ShowDropDown()` executes a DevExpress callback returning `0` tariff-contracted hotels (`items: []`), and even passing a valid active Makkah `HotelOid` (`819d4712-...`) + `Quad Bed` `Oid` + peak-season `"2027-01-15T00:00:00.000Z"` dates across `Standard`, `GROUP PACKAGE`, and `Star` returns `{ "Price": "0", "NetPrice": "0", "Breakup": "" }`. Rahimia simply leaves CRM custom land rate cards unpopulated and prices custom land quotes manually. |
