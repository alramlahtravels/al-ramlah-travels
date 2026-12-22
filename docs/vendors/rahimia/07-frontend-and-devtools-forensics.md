# 07 — Frontend Architecture & Chrome DevTools Forensics

## 1. Tech Stack & Dual-Theme Split

Rahimia Group CRM exhibits a classic **mid-migration ASP.NET monolith** where two separate versions of the commercial **Porto Admin** template (`okler.net`) are served side by side:

| Layer | Legacy CRM Pages (`/CRM/*.aspx`) | Modern Group Portal (`/UMR/*`, `/TIK/*`) |
|---|---|---|
| **Server Framework** | ASP.NET WebForms (`4.0.30319`) + DevExpress WebForms (`DXR.axd`) + DevExtreme (`dx.web.js`) | ASP.NET MVC `5.3` (Razor views) + ASP.NET Web API 2 |
| **CSS Theme** | `/CRM/vendor/bootstrap/css/bootstrap.css` (Bootstrap 4) + `/CRM/css/theme.css` + `/CRM/DevExtreme/css/dx.light.css` | `/theme/vendor/bootstrap/css/bootstrap.css` (Bootstrap 5) + `/theme/css/layouts/modern.css` + Boxicons |
| **JS Architecture** | jQuery + DevExpress `ASPxClient*` controls + `WebForm_DoCallback` + `$.ajax` to `*CB.aspx` | Vanilla ES6 `fetch()` + inline 32–90 KB `<script>` blocks (Bootstrap 5 `bootstrap.Modal` / `collapse`) |
| **Third-Party CDNs** | `fonts.googleapis.com`, `fonts.gstatic.com`, `cdn.jsdelivr.net`, `cdnjs.cloudflare.com` | Same Google Fonts (`Open Sans`, `Shadows Into Light`) + CDN Bootstrap Icons / Font Awesome |

---

## 2. Console Errors, Uncaught Exceptions & Production Code Smells

Live DevTools capture across Stage 1 (`Login`, `Default`, `UmrahGroups`, `TicketGroups`) recorded **442 console entries** and **70 uncaught JavaScript `pageerror` exceptions**:

1. **70 Uncaught jQuery Load-Order Crashes on `/UMR/*` and `/TIK/*`**:
   - Every `/theme/vendor/*` jQuery plugin (`jquery.browser.mobile.js`, `bootstrap-datepicker.js`, `common.js`, `nanoscroller.js`, `jquery.magnific-popup.js`, `jquery.placeholder.js`, `jquery-ui.js`, `jquery.ui.touch-punch.js`, `jquery.vmap.js`, `morris.js`, `datatables`, etc.) throws **`ReferenceError: jQuery is not defined` / `TypeError: $ is not defined`** because the MVC `_Layout.cshtml` loads 30+ legacy Porto jQuery plugins without loading jQuery before them!
   - The pages only survive because the core Umrah/Ticket scripts are written in zero-jQuery Vanilla JS.
2. **8 Leftover `debugger;` Statements in Production HTML**:
   - `/UMR/UmrahGroups`: 6 live `debugger;` statements (page init, sort change, `loadGroups` ×3, `registerClicked`).
   - `/TIK/TicketGroups`: 2 live `debugger;` statements inside `loadGroups`.
   - `/UMR/Register`, `/TIK/TicketGroupRegister`, `/UMR/ViewHotelPictures`, `/CRM/TRV/PackageCalculator.aspx`: additional `debugger;` statements inside production handlers. (Opening Chrome DevTools interactively pauses execution repeatedly!)
3. **432 Production Debug Logs on `/UMR/UmrahGroups`**:
   - `renderGroupCard()` prints 4 `console.log()` objects per group × 108 groups on every filter change.
4. **Copy-Pasted Duplicate Filter Pass (`UmrahGroups` lines 553–600)**:
   - `renderGroups()` executes the exact same 23-line checklist + price-slider `.filter()` block **twice back-to-back** on every keystroke/slider drag!
5. **Unmodified Porto Admin Demo Template Artifacts in Production MVC Header**:
   - `/UMR/Register` and `/TIK/TicketGroupRegister` render hardcoded Porto Admin demo notifications in the top bar: *"Generating Sales Report 60%"*, *"Joseph Doe — Lorem ipsum dolor sit"*, *"Server is Down! Just now"*, *"Connection Restaured 10/10/2023"*, and broken `404` avatar URLs `/UMR/img/!sample-user.jpg` and `/TIK/img/!sample-user.jpg`.
6. **Permissions Policy Violation**:
   - DevExpress `/DXR.axd` triggers `Permissions policy violation: unload is not allowed in this document.` in modern Chromium.
7. **Package Calculator Multi-Row Serialization & Leg-5 Bugs**:
   - In `PackageCalculator.aspx`, `getHotelsData()` and `getTransportsData()` chain `else if` instead of independent `if` statements, silently dropping Hotel 2/3 and Transport 2/3/4 when saving.
   - In addition, `ddlPackage` / `txtAdults` change handlers invoke `GetTransportCharges(1); GetTransportCharges(2); GetTransportCharges(3); GetTransportCharges(5);` — skipping leg `4` and calling non-existent leg `5`!
8. **Additional WebForms Production Bugs Uncovered in Pass 2**:
   - **`UmrahDashbaord.aspx` Hardcoded Demo Chart (`Visa Status: 4`)**: `#flotPie2` renders hardcoded JS array `flotPieData` (`Mofa Received (1)`, `Submitted for Visa (1)`, `Visa Stamped (1)`, `Visa Rejected (1)` = `4`) even when the agency has `0` bookings and `0` vouchers!
   - **`TransferMutamer2.aspx` Undefined Control Crash**: `#btnReset` and `#btnBookingCustomer` reference `ddlBooking.SetSelectedIndex(-1)` / `ddlBooking.GetValue()`, throwing `ReferenceError: ddlBooking is not defined` because the control on `TransferMutamer2.aspx` is named `ddlBooking1`!
   - **`NewQuickBooking.aspx` Invalid XPO Gender Default**: `onInitNewRow` sets `rowInfo.data.Gender = 1` (integer) even though the column's `MutGender` lookup uses XPO GUID strings (`0FD93307-350A-45A3-8A21-76F5872738CA`).
   - **Sibling Public Site (`rahimiagroup.com`) Staging Hotlinks**: WordPress pages on `https://rahimiagroup.com/` hotlink media directly from a temporary Hostinger staging domain (`https://darkgray-kudu-821267.hostingersite.com/wp-content/uploads/...`) and leave `[email protected]` headings visible in Elementor hero blocks.

---

## 3. Network, Performance & Payload Budgets

Captured navigation timings (`performance.getEntriesByType('navigation')`) and document/API sizes:

| Page / Endpoint | HTML / Body Size | Gzip Transfer | TTFB (`responseStart`) | `DOMContentLoaded` | `loadEventEnd` |
|---|---:|---:|---:|---:|---:|
| `/CRM/Login.aspx` | 10.8 KB | 3.7 KB | 2,094 ms *(cold)* | 3,485 ms | 3,518 ms |
| `/CRM/Default.aspx` | 61.6 KB | 15.3 KB | 252 ms | 3,279 ms | 3,300 ms |
| `/UMR/UmrahGroups` | 126.6 KB | 31.3 KB | 160 ms | 2,881 ms | 2,885 ms |
| `GET /UMR/GetUmrGroupViewData` | **548.5 KB** | gzipped | fast single-shot | — | — |
| `GET /api/UmrGroupView` | **586.4 KB** | gzipped | fast single-shot | — | — |
| `/TIK/TicketGroups` | 68.4 KB | 18.0 KB | 348 ms | 1,149 ms | 1,692 ms |
| `/CRM/TRV/PackageCalculator.aspx` | **568.6 KB** | gzipped | — | — | — |
| `/CRM/TRV/AccomodationVoucher.aspx` | **1,344.4 KB (1.34 MB!)** | gzipped | — | — | — |

- **DOM Weight Warning**: `/UMR/UmrahGroups` renders **413 HTML `<table>` elements** synchronously into the DOM on load (one outer package table + nested 4-column price sub-table per package row across 108 group cards!).
- **Stage 1 Request Breakdown** (across 4 pages): 145 scripts, 68 stylesheets, 20 images, 18 fonts, 5 documents, 4 fetch, 1 XHR.

---

## 4. Static Asset & Media Forensics

Observed first-party image paths:
- Brand logo: `/CRM/img/logo.png`, `/img/logo.png`
- Airline logos (keyed by `AirlineID` IATA code): `/CRM/img/airlines/SV.png`, `/CRM/img/airlines/9P.png` (pattern: `/CRM/img/airlines/{AirlineID}.png`)
- UI Icons: `/CRM/img/airlines/departure.png`, `/CRM/img/groupreservation/makkah.png`, `/CRM/img/groupreservation/madinah.png`, `/CRM/img/price.png`, `/CRM/img/kuser.png`, `/CRM/img/arrival.png`, `/CRM/img/plane.gif`, `/crm/img/Searching.gif`
- **Hotel Media**: Zero real hotel photos exist in the `.pk` B2B portal (`MakkahHotelThumbnail`/`MedinahHotelThumbnail` empty on `305/305` rows; `/UMR/GetHotelPictures` tested across **12 / 12** distinct active `HotelOid`s in Pass 2 -> `[]` on all 12; `/CRM/TRV/HotelGallery.aspx` returns `404`). Al Ramlah must rely on its own canonical `hotels` image library via `hotel_aliases` matching!
