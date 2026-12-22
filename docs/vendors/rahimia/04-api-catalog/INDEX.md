# 04 — Complete API, AJAX & WebForms Callback Catalog (`INDEX`)

Rahimia Group CRM exposes **56 distinct server endpoints and callback operations** spanning four ASP.NET transport styles (exhaustively extracted across 100% of `.aspx`, `.cshtml`, and client JS scripts in Pass 1 & Pass 2):

1. **ASP.NET MVC 5.3 JSON/Action Endpoints** (`/UMR/*`, `/TIK/*`, `/UmrahGroupsPdf/*`, `/Customers/*`) — Returns JSON serialized via `JavaScriptSerializer` (`/Date(epochMs)/` date format) or binary PDF.
2. **ASP.NET Web API 2 Endpoints** (`/api/UmrGroupView`, `/api/UmrGroupView/customer`, `/api/TikGroupView`, `/api/TikGroupView/customer`, `/api/UmrReservation`, `/api/UmrReservation/external`, `/api/help` `404`) — Returns JSON serialized via `Newtonsoft.Json` (ISO-8601 local PKT dates, 4-decimal SQL `money` floats).
3. **Legacy WebForms AJAX Callbacks (`*CB.aspx`)** (`/CRM/DevMasterCB.aspx` [8 `QueryType`s], `/CRM/TRV/PackageCalculatorCB.aspx` [4 GET `QueryType`s + 1 POST], `BookingsCB.aspx` [2 `QueryType`s], `VouchersCB.aspx` [2 `QueryType`s], `NewQuickBookingCB.aspx` [2 GET `QueryType`s + 2 POST modes], `TransferMutamerCB.aspx` [2 GET + 2 POST modes], `TransferMutamerCB2.aspx` [4 GET + 3 POST modes], `KSAReportsCB.aspx` [1 `QueryType`], `ReportsCB.aspx` [1 `QueryType`]) — Uses `QueryType=<Operation>` query strings over HTTP `GET` (and raw JSON `POST` for mutations). Returns literal `"{Logout}"` when session expires.
4. **DevExpress WebForms Postback / Callback Endpoints** (`ASPxCallbackPanel`, `ASPxDocumentViewer`, `ASPxUploadControl`, `ASPxComboBox` `WebForm_DoCallback`) — `POST` to the `.aspx` page itself returning `0|/*DX*/(...)` payloads (`MyAccount.aspx`, `UmrahDashbaord.aspx`, `PackageCalculator.aspx` `ddlHotel1` / `ASPxCallbackMutamer`, `AccomodationVoucher.aspx`, `ChangeLogo.aspx`).

---

## Domain Catalog Directory

| Catalog File | Endpoints / Operations Covered | Sync Relevance |
|---|---:|---|
| **[auth-and-crm.md](./auth-and-crm.md)** | 16 | Login (`LoginVerify.aspx`), Logout, global quick-search & EULA (`DevMasterCB.aspx` ×8 `QueryType`s), profile/password/logo upload (`ChangeLogo.aspx`), customer autocomplete (`/Customers/SearchCustomers`), public probe matrix (`/robots.txt`, `/sitemap.xml`, `/swagger`, `/api/help`) |
| **[umrah-groups.md](./umrah-groups.md)** | 10 | **PRIMARY SYNC TARGET**: `/UMR/GetUmrGroupViewData`, `/api/UmrGroupView`, `/UMR/GetUmrAPIData`, `/UMR/GetTotalDiscount/`, `/UMR/GetRoomTypes`, `/UMR/GetHotelPictures` (12/12 tested), `/UmrahGroupsPdf/Download/`, `/UMR/SaveReservation`, `/api/UmrReservation` |
| **[ticket-groups.md](./ticket-groups.md)** | 8 | **SECONDARY SYNC TARGET**: `/TIK/GetTicketGroupViewData`, `/api/TikGroupView` (newly discovered unauthenticated Web API!), `/TIK/GetTikAPIData`, `/api/TikGroupView/customer`, `/TIK/GetTicketGroupTerms` (×2), `/TIK/GetTermsAndConditions`, `/TIK/SaveReservationTyped`, `/CRM/TIK/TikPrint.aspx` |
| **[bookings-and-ledger.md](./bookings-and-ledger.md)** | 15 | `BookingsCB.aspx`, `Bookings2.aspx` (`500`), `NewQuickBookingCB.aspx`, `VouchersCB.aspx`, `List.aspx` (×3 `Type` views), `TransferMutamerCB.aspx`, `TransferMutamerCB2.aspx`, `KSAReportsCB.aspx`, `ReportsCB.aspx`, `MyAccount.aspx` + `ReportViewerDetail.aspx`, `UmrahDashbaord.aspx` |
| **[utilities.md](./utilities.md)** | 7 | `PackageCalculatorCB.aspx` (4 GET rate queries tested across Dec 2026 & Jan 2027 + `ddlHotel1` DevExpress callback + 1 POST save), `HotelGallery.aspx` (`404`), `AssignMutamer.aspx` (`500`), print & invoice views |

- **Field-by-Field Schema & MVC-vs-WebAPI Diff**: See **[10-umrah-feed-data-dictionary-and-diff.md](../10-umrah-feed-data-dictionary-and-diff.md)**.
- **Embedded Master Lookup GUIDs**: See **[09-master-reference-catalogs.md](../09-master-reference-catalogs.md)**.

---

## Global Conventions & Pagination Notes

- **Pagination**: Neither `/UMR/GetUmrGroupViewData` (`305` rows, `548.5 KB`), `/api/UmrGroupView` (`305` rows, `586.4 KB`), `/TIK/GetTicketGroupViewData`, nor `/api/TikGroupView` uses pagination! The entire active catalog is returned in a **single HTTP `GET` request** (`gzip`-compressed over the wire). Legacy CRM `Bookings.aspx` and `Vouchers.aspx` use `Records={TOP 50 | TOP 100 | TOP 250 | TOP 500 | ALL}`.
- **Date Formats**:
  - MVC (`GetUmrGroupViewData`): Microsoft AJAX `/Date(1803495600000)/` (UTC epoch milliseconds of **PKT `UTC+5` local midnight** — `1,525 / 1,525` date cells verified 100% identical to Web API when shifted by `+05:00`!).
  - Web API (`/api/UmrGroupView`): Standard ISO-8601 local wall-clock timestamp `"2027-02-25T00:00:00"`.
  - Legacy `*CB.aspx` (`PackageCalculatorCB`, `BookingsCB`, `VouchersCB`, `KSAReportsCB`): Expects `JSON.stringify(Date)` URL-encoded with literal surrounding double quotes (`%222027-01-15T00%3A00%3A00.000Z%22`) or `null`.
- **Time-of-Day Format (Umrah Flights)**: `DepartureETD`, `DepartureETA`, `ArrivalETD`, `ArrivalETA` are **integers representing seconds since midnight** (e.g., `63000` -> `17:30`, `78300` -> `21:45`).
- **Rate Limits**: No `X-RateLimit-*` headers or WAF throttling observed during `5.3–7.6s` sequential crawling; enforce strict `concurrency = 1` and human-paced drip sync (`CONST-SYNC-01`).
