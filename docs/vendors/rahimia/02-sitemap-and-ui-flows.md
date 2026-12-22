# 02 — Complete Sitemap, Navigation Architecture & UI Flows

## 1. Dual-Domain & Dual-Engine Application Topology

Rahimia Group runs **two co-hosted ASP.NET applications under `https://www.rahimiagroup.pk` (`101.50.83.136`)**, plus a **separate public WordPress corporate showcase site on `https://rahimiagroup.com` (Cloudflare `104.21.44.197`)**:

1. **Legacy CRM WebForms Engine (`rahimiagroup.pk/CRM/**`)**: Master-page WebForms (`DevExpress.Web` v16-era controls, ASP.NET `4.8.4813.0`, Bootstrap 4 Porto Admin theme, jQuery + `*.aspx` callback endpoints like `BookingsCB.aspx`, `PackageCalculatorCB.aspx`, `DevMasterCB.aspx`).
2. **Modern Group Portal MVC 5.3 Engine (`rahimiagroup.pk/UMR/**`, `/TIK/**`, `/UmrahGroupsPdf/**`, `/Customers/**`, `/api/**`)**: Razor views (`UmrahGroups.cshtml`, `Register.cshtml`, `TicketGroups.cshtml`, `TicketGroupRegister.cshtml`, `ViewHotelPictures.cshtml`) using Bootstrap 5 Porto Admin layout and Vanilla JS `fetch()`.
3. **Sibling Public Marketing Site (`https://rahimiagroup.com`)**: WordPress brochure site (`/`, `/umrah/`, `/makkah-hotels/`, `/madinah-hotels/`, `/hajj`, `/hajj-package`, `/hajj-license/`, `/air-ticketing/`, `/star-hotels`, `/study-abroad`, `/travel-tour/`, `/iran-iraq/`, `/about-us/`, `/contact-us`) with Cloudflare Managed `robots.txt` (`Content-Signal: search=yes,ai-train=no,use=reference`). Sibling domains `rahimiatravels.com`, `rahimiatravels.pk`, and `rahimiagroup.com.pk` do **not** exist (`ENOTFOUND`).

---

## 2. Exhaustive Discovered Sitemap (46+ Routes)

### 2.1 Public & Authentication Routes

| Route | HTTP Status | Engine | Purpose |
|---|---:|---|---|
| `/` | `302` -> `/CRM/Login.aspx` (anon) or `/CRM/Default.aspx` (auth) | IIS / WebForms | Entry redirect — no public B2C site |
| `/CRM/Login.aspx` | `200` | WebForms | Porto Admin sign-in screen (`eTravel CRM 15`) |
| `/CRM/LoginVerify.aspx` | `200` | WebForms AJAX | Credential verification handler (GET query string) |
| `/CRM/Logout.aspx` | `302` | WebForms | Clears session & `.ASPXAUTH` cookie |
| `/CRM/Notice.aspx` | `200` | WebForms | EULA / important announcements interstitial (`Improtant Information`) |

### 2.2 Dashboards & Agent Account Routes

| Route | HTTP Status | Engine | Purpose |
|---|---:|---|---|
| `/CRM/Default.aspx` | `200` | WebForms | **Main Dashboard**: My Area shortcuts, OwlCarousel Announcements, Umrah Groups & Ticket Groups hero cards, global top-bar search |
| `/CRM/DASH/UmrahDashbaord.aspx` *(sic)* | `200` | WebForms + DevExpress | **Umrah Analytics Dashboard**: SAR Account Summary, PKR Ticket/Service Summary, Voucher status counts, Latest Vouchers/Payments grids, KSA arrival/departure/occupancy calendar |
| `/CRM/FIN/MyAccount.aspx` | `200` | WebForms + XtraReports | **Ledger Summary**: Date-range parameter picker + DevExpress `ASPxDocumentViewer` account statement |
| `/CRM/profile/MyProfile.aspx` | `200` | WebForms | Agent profile details (`Address1`, `Address2`, `City`, `Email`, `Mobile`, `Phone`) + links to Change Password & Change Logo |
| `/CRM/Profile/ChangePassword.aspx` | `200` (57 KB) | WebForms | Password policy enforcement (1 uppercase, 1 lowercase, etc.) |
| `/CRM/Profile/ChangeLogo.aspx` | **`200` (63.6 KB)** | WebForms + DevExpress | **Live verified in Pass 2**: Sub-agency voucher/invoice PNG logo uploader (`ASPxUploadControl1_Glass`, max `144×100px`) |

### 2.3 Umrah Groups & Ticket Groups (Primary Inventory Portals)

| Route | HTTP Status | Engine | Purpose |
|---|---:|---|---|
| `/UMR/UmrahGroups` | `200` | MVC 5.3 | Live Umrah Group catalog (108 flights, 305 packages), filters, dual-handle price sliders, collapsible hotel/price tables, PDF flyer export |
| `/UMR/Register?oid={GroupOid}` | `200` | MVC 5.3 | Umrah Group reservation request form (pre-hydrated from `sessionStorage`), room type picker, passenger manifest, discount lookup |
| `/UMR/ViewHotelPictures?hotelOid={Oid}` | `200` | MVC 5.3 | Hotel photo gallery + lightbox slider (currently empty `[]` for tested hotels) |
| `/TIK/TicketGroups` | `200` | MVC 5.3 | Live Group Ticket catalog grouped by Departure Date / Sector / Airline (currently 0 active rows) |
| `/TIK/TicketGroupRegister?oid={GroupOid}` | `200` | MVC 5.3 | Ticket Group reservation request form (Adult/Child/Infant pax counts, dynamic terms box, passenger table) |

### 2.4 Legacy CRM Operations, Bookings, Vouchers & Calculators

| Route | HTTP Status | Engine | Purpose |
|---|---:|---|---|
| `/CRM/TRV/PackageCalculator.aspx` | `200` (568 KB) | WebForms + DevExpress | Modular land-package cost calculator (Visa, 3 Hotels, 4 Transport legs, Makkah/Madinah Ziyarat) + voucher save |
| `/CRM/TRV/Bookings.aspx` | `200` (123 KB) | WebForms + DevExpress | Booking List search (`Booking No`, `Date`, `Status: Draft/Final/Void`, `Group No`, `Group Name`, pagination `50/100/250/500/All`) |
| `/CRM/TRV/NewQuickBooking.aspx` | `200` (109 KB) | WebForms + DevExpress | Fast mutamer booking entry (`Booking Date`, `Package`, `Manual Booking No`, passport & relation grid) |
| `/CRM/TRV/Vouchers.aspx` | `200` (267 KB) | WebForms + DevExpress | Voucher List search (`Voucher No`, `Makkah/Madinah Hotel`, `Package`, `Status: Draft/Final/Void`, `Show only Without Booking Record`) |
| `/CRM/TRV/AccomodationVoucher.aspx` | `200` (1.34 MB) | WebForms + DevExpress | Full Umrah Accommodation + Flight + Transport voucher editor (embeds 16 Shirkas, 9 Room Views, 6 Meal Plans, 125 Airlines, 70 Airports) |
| `/CRM/TRV/TransferMutamer.aspx` | `200` (99 KB) | WebForms + DevExpress | Move or split mutamers across Bookings (Options 1–3) |
| `/CRM/UMR/TransferMutamer2.aspx` | `200` (112 KB) | WebForms + DevExpress | Move or split mutamers across Umrah Group Reservations (Options 1–2) |
| `/CRM/TRV/AssignMutamer.aspx` | **`500`** | WebForms + XPO | Assign mutamers to voucher — crashes with `CriteriaParserException` |
| `/CRM/TRV/Bookings2.aspx` | **`500`** | WebForms | **Live verified in Pass 2** (referenced in `Login.aspx`): Crashes with `Parser Error: Could not load type 'eCRM.WebApp.CRM.TRV.Bookings2'` |
| `/CRM/COM/List.aspx?Type=Vouchers2Draft` | **`200` (51.2 KB)** | WebForms | **Live verified in Pass 2**: Quick draft `Voucher List` (`VR No. \| Date \| Customer \| Package \| Status \| Saudi Company \| Arrival Date`) |
| `/CRM/COM/List.aspx?Type=Vouchers2Final` | **`200` (51.2 KB)** | WebForms | **Live verified in Pass 2**: Quick final `Voucher List` |
| `/CRM/COM/List.aspx?Type=MutamerVoucherPending` | **`200` (51.1 KB)** | WebForms | **Live verified in Pass 2**: Pending `Mutamer List` (`SNO \| Passport No \| Mutamer Name \| Group Name \| Booking No \| Visa Company`) |
| `/CRM/REP/KSAReports.aspx?report={Type}` | `200` (194 KB) | WebForms + DevExpress | 6 KSA operational reports (`ArrivalIntimation`, `DepartureIntimation`, `CheckinMakkah`, `CheckoutMakkah`, `CheckinMedinah`, `CheckoutMedinah` — live verified multiple `report=` query switches in Pass 2) |

### 2.5 Discovered Sub-Views, Print Views, Drill-Downs & Missing Metadata Endpoints

- **Booking / Voucher Detail & Prints**: `/CRM/TRV/NewBooking.aspx?BokOid=`, `/CRM/TRV/BookingNew.aspx?BokOid=`, `/CRM/TRV/NewVoucherStart.aspx?Oid=`, `/CRM/TRV/NewVoucher.aspx?Oid=`, `/CRM/TRV/NewVoucher2.aspx?VoucherOid=`, `/CRM/TRV/UpdateBRN.aspx?Oid=`, `/CRM/TRV/SendToUO.aspx?BokOid=`, `/CRM/TRV/VoucherPrint.aspx?Oid=`, `/CRM/TRV/VoucherPrint2.aspx?Oid=`, `/CRM/TRV/BookingInvoice.aspx?Oid=`, `/CRM/TRV/BookingInvoiceCost.aspx?Oid=`, `/CRM/TRV/BookingPLS.aspx?Oid=`, `/CRM/TRV/BookingAccounts.aspx?BokOid=`, `/CRM/TRV/PackageInvoice.aspx?Oid=`, `/CRM/TRV/HotelGallery.aspx?sOid=` (`404` on live test).
- **Group Prints**: `/CRM/UMR/PrintTicket.aspx?Oid=`, `/CRM/UMR/PrintInvoice.aspx?Oid=`, `/CRM/TIK/TikPrint.aspx?ResOid=`.
- **Ledger Drill-Down & Back-Office**: `/CRM/REP/ReportViewerDetail.aspx?QueryType=LoadReport&Code=`, `/CRM/FIN/VoucherInvoice.aspx?Oid=`, `/CRM/REP/AutoJV.aspx?Oid=&rep=`, `/CRM/HRS/AutoRoomReservation.aspx?BookingOid=`.
- **Dead / Missing `.pk` Discovery Paths & Demo Leftovers**: `/robots.txt` (`404`), `/sitemap.xml` (`404`), `/swagger` (`404`), `/swagger/docs/v1` (`404`), `/api/help` (`404` JSON error), plus dead Porto template anchors `pages-recover-password.html` and `pages-search-results.html`.

---

## 3. Role-Gated Top Mega-Menu Structure

The global header mega-menu renders two primary dropdowns (**Umrah** and **Reports**), a hidden `#btnAdmin` (`Administration`, `visibility:hidden` for B2B agent accounts), a global quick-search bar (`Passport #`, `Voucher No`, `Mutamer Name`, `Booking No`, `Confirmation No` -> `/CRM/DevMasterCB.aspx`), and the agent profile menu.

Several mega-menu section headers appear **empty** for B2B agent logins (indicating back-office staff/admin role gating):
- Under **Umrah**: `Umrah Groups` (sub-nav empty — accessed instead via Dashboard card `/UMR/UmrahGroups`) and `Self Hotel Transport` (empty).
- Under **Reports**: `Reports` (empty) and `Views/Analysis -> Hotel Occupancy` (empty).

---

## 4. End-to-End UI User Flows

### 4.1 Umrah Groups Discovery & Booking Flow

```mermaid
flowchart TD
    A["/CRM/Login.aspx - Enter username and password"] -->|"GET /CRM/LoginVerify.aspx"| B["/CRM/Default.aspx - Main Dashboard"]
    B -->|"Click Umrah Groups Card"| C["/UMR/UmrahGroups"]
    C -->|"Parallel fetch()"| D["GET /UMR/GetUmrGroupViewData (305 rows) + GET /UMR/GetUmrAPIData ([])"]
    D --> E["Client-side grouping by GroupOid (108 cards) with Sector, Nights, Date, Airline, Hotel, and Sharing filters"]
    E -->|"Click 'Show Details'"| F["Expand Bootstrap Collapse Table: Makkah/Madinah Hotels + Sharing/Quad/Triple/Double + CWB/Infant"]
    F -->|"Click 'Show Location'"| G["Bootstrap #mapModal - Google Maps embed (lat/lng or hotel name fallback)"]
    F -->|"Click 'Download PDF'"| H["POST /UmrahGroupsPdf/Download/ - Downloads filtered UmrahGroups.pdf"]
    F -->|"Click 'Book Now' on Room Tier"| I["Save selectedUmrGroup_{oid}, roomType, baseUrl to sessionStorage -> /UMR/Register?oid={GroupOid}"]
    I -->|"On Load"| J["GET /UMR/GetRoomTypes + GET /UMR/GetTotalDiscount/"]
    J --> K["Fill Family Head, PAX (1..AvailableSeats), Mutamer rows (CWB, Additional Baggage), Accept T&C"]
    K -->|"Click Register (NOT TESTED)"| L["Local: POST /UMR/SaveReservation; Remote: POST {EndPoint}/api/UmrReservation/external + local mirror"]
    L --> M["Success Card: UR-xxxxxx - Submitted to Head Office for further process"]
```

### 4.2 Ticket Groups Flow (`/TIK/TicketGroups`)

1. Page calls `GET /TIK/GetTicketGroupViewData` and `GET /TIK/GetTikAPIData` (plus remote `${EndPoint}/api/TikGroupView/customer?customerOid=...&domainToken=...` for any configured APIs).
2. Supports three **Group By** modes: `Departure Date` (default, one card per `GroupNo`), `Sector` (clusters `GroupNo` by `SectorRoute`), and `Airline`.
3. Top controls filter by `Sector`, `Days`, `Travel Date` (`Any` / `This Week` / `This Month` / `Next Month+`), and free-text search; left sidebar builds dynamic checkboxes for the active grouping axis.
4. Clicking `SELECT` writes `selectedTicketGroup_{GroupOid}` and `selectedTicketGroup_baseUrl_{GroupOid}` to `sessionStorage` and redirects to `/TIK/TicketGroupRegister?oid={GroupOid}`.
5. Register page attempts 3 Terms endpoints (`/TIK/GetTicketGroupTerms?groupOid=`, `?oid=`, `/TIK/GetTermsAndConditions?groupOid=`), lets agent pick `Adults` (`0..49`), `Childs` (`0..9`), `Infants` (`0..9`), renders passenger table, auto-fills default DOBs if blank, and posts to `POST /TIK/SaveReservationTyped`.

### 4.3 Critical `sessionStorage` Dependency Warning

Both `/UMR/Register?oid=...` and `/TIK/TicketGroupRegister?oid=...` **do NOT fetch group details by `oid` from the server on page load**! They read the full serialized DTO strictly from `sessionStorage.getItem('selectedUmrGroup_' + oid)` (or `'selectedTicketGroup_' + oid`). Deep-linking directly to `/UMR/Register?oid=...` in a fresh tab fails with: *"Selected record not found in session storage. Please go back and select a group."*
