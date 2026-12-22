# 04D — CRM Bookings, Vouchers, Lists, Reports & Financial Ledger Callbacks

All endpoints below belong to the legacy **ASP.NET WebForms + DevExpress (`/CRM/**`)** engine and require an active `.ASPXAUTH` + `ASP.NET_SessionId` session (expired sessions return literal `"{Logout}"`).

---

## 1. Financial Ledger Statement (`POST /CRM/FIN/MyAccount.aspx`) & Detail Drill-Down
- **Purpose**: DevExpress `ASPxDocumentViewer` (XtraReports) callback rendering the agency's multi-page financial ledger statement (exportable in 10 formats: `pdf`, `xls`, `xlsx`, `rtf`, `mht`, `html`, `txt`, `csv`, `png`).
- **Observed Live Call**: `POST /CRM/FIN/MyAccount.aspx` -> `200 OK` (`text/plain`, `61,192` bytes `0|/*DX*/(...)` HTML report payload).
- **Embedded Report Parameters & Header Proof** (redacted):
  ```json
  {
    "AccountCode": "<REDACTED_ACCOUNT_CODE>",
    "Category": null,
    "Branch": null,
    "StartDate": "2016-10-01",
    "EndDate": "2026-12-21T08:17:13",
    "Currency": "",
    "Department": null
  }
  ```
- **Rendered Ledger Table Schema (9 Columns)**: `Date | Type | Trans.# | Particulars | Inv/Ref | Rate | Debit | Credit | Balance` + footer counters (`Total Mofa PAX`, `Total Amount`, `Total Hotel PAX`).
- **Live 10-Year Historical Verification (`2016-10-01` to `2026-12-21`)**: Confirmed `Previous Balance: .00`, `Balance: 0 PKR`, `Total Mofa PAX: 0`, `Total Hotel PAX: 0` (`0` historical posted ledger rows on this newly provisioned B2B sub-agency account). Report header also prints Rahimia's official corporate addresses:
  - **Head Office**: `Rafi Plaza Mazdoor Pulli, Sahiwal` (`+92-312-3999753`)
  - **Branch Office**: `31-B J3 Johar Town, Lahore` (plus `Islamabad` branch GUID `34895620-4e39-4d64-addd-8620b55b1f87` in `ddlBranch`)
- **Drill-Down & Invoice Helper Routes** (extracted from `LoadDetailReport(sCode)` in `MyAccount.aspx` JS):
  - `GET /CRM/REP/ReportViewerDetail.aspx?QueryType=LoadReport&Code={sCode}` (active `window.open` drill-down)
  - `/CRM/FIN/VoucherInvoice.aspx?Oid={GUID}`, `ReportViewerDetail1.aspx`, `ReportViewer.aspx` (commented legacy drill-downs)

---

## 2. Umrah Analytics Dashboard (`GET` & `POST /CRM/DASH/UmrahDashbaord.aspx`)
- **Purpose**: Renders dual-currency account summaries (`Account Summary (SAR)` across 8 product buckets + `Ticket and Service Invoices Summary (PKR)` across 3 buckets), `Voucher Status` (`Un-Aproved`, `Approved`, `Pending`), `Latest Vouchers`, `Latest Payments`, and DevExpress `ASPxCallBackKSADataCallBack`.
- **Observed Live State**: All SAR, PKR, Booking, Voucher, and KSA arrival/checkin counters are `0` for this account (note: `Visa Status: 4` pie chart `#flotPie2` is **hardcoded demo JS data** — 1 each of `Mofa Received`, `Submitted for Visa`, `Visa Stamped`, `Visa Rejected`!).

---

## 3. Booking List Callbacks (`GET /CRM/TRV/BookingsCB.aspx`) & Broken `Bookings2.aspx`
Extracted verbatim from `/CRM/TRV/Bookings.aspx` (`#btnSearch`) and live-tested in Pass 2:
- **Exact `SearchBooking` Signature**:
  ```http
  GET /CRM/TRV/BookingsCB.aspx?QueryType=SearchBooking&BookingNo={str|null}&Branch={guid|null}&GroupName={str|null}&Customer={CustomerOid|null}&GroupNo={str|null}&status={""|0|1|2|null}&BookingFrom="{ISO}"&BookingTo="{ISO}"&ManualNo={str|null}&Records={TOP 50|TOP 100|TOP 250|TOP 500|ALL}
  ```
- **Pass-2 Historical Probe (`2024-01-01`..`2027-12-31`, own `CustomerOid`)**: Returned `200 OK` · `[]` (2 bytes, `0` historical bookings).
- **Commented Helper**: `QueryType=GetCustomers` -> `[{ "Oid": "<GUID>", "FullName": "..." }]`.
- **Expected Row Schema** (from table renderer): `{ Oid, Action, BookingNo, BookingDate, PAX, VoucherStatus ("Pending"|"Draft"|"Approved"|"Cancelled"), GroupNo, GroupName, Customer, VisaCompany, ManualNo }`.
- **Action Links Generated per Row**: `/CRM/TRV/NewBooking.aspx?BokOid={Oid}`, `/CRM/TRV/NewVoucherStart.aspx?Oid={Oid}`, `/CRM/TRV/VoucherPrint2.aspx?Oid={Oid}`, `/CRM/TRV/SendToUO.aspx?BokOid={Oid}`, `/CRM/TRV/BookingInvoice.aspx?Oid={Oid}`, `BookingInvoiceCost.aspx?Oid={Oid}`, `BookingPLS.aspx?Oid={Oid}`, `BookingAccounts.aspx?BokOid={Oid}`, `/CRM/REP/AutoJV.aspx?Oid={Oid}&rep=Auto JV - Booking`, `/CRM/HRS/AutoRoomReservation.aspx?BookingOid={Oid}`.
- **Security Leak (`SEC-09`)**: `Bookings.aspx` binds `ddlCustomer` (`CallbackPageSize=10`) without server-side tenant filtering, leaking 10 other B2B sub-agencies' `Oid`s, numeric codes, and names in initial HTML `itemsInfo` while merely calling `ddlCustomer.SetEnabled(false)` in jQuery!
- **Legacy `GET /CRM/TRV/Bookings2.aspx`** (referenced in `Login.aspx`): **Verified `500 Internal Server Error` (`Parser Error`)** — `Could not load type 'eCRM.WebApp.CRM.TRV.Bookings2'` (disclosing `Microsoft .NET Framework Version:4.0.30319; ASP.NET Version:4.8.4813.0`).

---

## 4. Quick Booking Callbacks (`GET` & `POST /CRM/TRV/NewQuickBookingCB.aspx`)
Extracted verbatim from `/CRM/TRV/NewQuickBooking.aspx` and captured live:
- `GET /CRM/TRV/NewQuickBookingCB.aspx?QueryType=Relations` — **Verified live (`200 OK`)**: Returns all **17 Mahram / Family Relation objects** (`[{ "Oid": "<GUID>", "Relation": "Brother" }, ...]`; full table in [09-master-reference-catalogs.md](../09-master-reference-catalogs.md)).
- `GET /CRM/TRV/NewQuickBookingCB.aspx?QueryType=NewBookingGrid&Oid={BookingOid}` — **Verified live (`200 OK`)**: Returns 16-field mutamer grid rows (`Oid`, `PassportNo`, `ExpiryDate`, `MutamerName`, `DOB`, `FamilyHead`, `Relation`, `Gender`, `MehramName`, `FirstName`, `FamilyName`, `MaritalStatus`, `Title`, `Education`, `PassportType`, `Duplicate`).
- `POST /CRM/TRV/NewQuickBookingCB.aspx` *(Create)* & `POST /CRM/TRV/NewQuickBookingCB.aspx?Oid={BokOid}` *(Update — WRITE, NEVER INVOKED)*:
  - Raw JSON body: `{ "SName": "DD/MM/YYYY", "SalePoint": "<CustomerOid>", "ManualBookingNo": "", "Package": "<PackageTierOid>", "BookingNotes": "", "Mutamers": [...] }`.
  - Success text format: `"...=<BookingNo>#<BookingOid>"` (redirects to `NewVoucher.aspx?Oid={BookingOid}` when `txtVoucher == "1"`).

---

## 5. Voucher List Callbacks (`GET /CRM/TRV/VouchersCB.aspx`) & Quick List Views (`/CRM/COM/List.aspx`)
- **Exact `VoucherSearch` Signature**:
  ```http
  GET /CRM/TRV/VouchersCB.aspx?QueryType=VoucherSearch&VoucherNo={str|null}&FamilyHead={str|null}&GroupName={str|null}&Branch={guid|null}&Customer={CustomerOid|null}&Package={guid|null}&Status={""|0|1|2|null}&MakHot={guid|null}&MadHot={guid|null}&VisaCmp={guid|null}&RoomType={guid|null}&ReturnFrom="{ISO}"&ReturnTo="{ISO}"&VoucherFrom="{ISO}"&VoucherTo="{ISO}"&CreatedFrom="{ISO}"&CreatedTo="{ISO}"&withoutBooking={true|false}&Records={TOP 50|...|ALL}
  ```
- **Pass-2 Historical Probe (`2024-01-01`..`2027-12-31`, own `CustomerOid`)**: Returned `200 OK` · `[]` (`0` historical vouchers).
- **Expected Row Schema**: `{ Oid, Action, BookingNo, ManualNo, CustName, VoucherDate, VoucherStatusDesc, DepartureDate, ArrivalDate, WithoutBooking, TotalPax, Adults, Childs, Infants, Package, Nights, GroupName, VisaCompany }`.
- **Action Links**: `AccomodationVoucher.aspx?Oid=` (when `WithoutBooking == true`), `NewVoucher.aspx?Oid=`, `NewVoucher2.aspx?VoucherOid=`, `UpdateBRN.aspx?Oid=`, `VoucherPrint.aspx?Oid=`, `VoucherPrint2.aspx?Oid=`, `BookingInvoice.aspx?Oid=`, `/CRM/REP/AutoJV.aspx?Oid={Oid}&rep=Auto JV - Hotel Voucher`, `BookingAccounts.aspx?BokOid=`.
- **Dashboard Quick-List Views (`/CRM/COM/List.aspx`, Live Verified in Pass 2)**:
  - `GET /CRM/COM/List.aspx?Type=Vouchers2Draft` -> **`200 OK`** (`51,225` B): Renders `Voucher List` (`VR No. | Date | Customer | Package | Status | Saudi Company | Arrival Date`), `0` rows.
  - `GET /CRM/COM/List.aspx?Type=Vouchers2Final` -> **`200 OK`** (`51,225` B): Renders `Voucher List`, `0` rows.
  - `GET /CRM/COM/List.aspx?Type=MutamerVoucherPending` -> **`200 OK`** (`51,123` B): Renders `Mutamer List` (`SNO | Passport No | Mutamer Name | Group Name | Booking No | Visa Company`), `0` rows.

---

## 6. Mutamer Transfer & Split Callbacks (`TransferMutamerCB.aspx` & `TransferMutamerCB2.aspx`)

### 6.1 Legacy Booking Transfer (`/CRM/TRV/TransferMutamerCB.aspx`)
- `GET ?QueryType=SearchMutamers&Booking={BookingOid}` -> JSON mutamer rows (`Oid`, `PassportNo`, `MutamerName`, `Mofa`, `GroupName`).
- `GET ?QueryType=SavePassport&DeliveryMethod=...&PassportStatus=...&ReferenceNo=...&ContactNo=...&PassportNo=...&UID=...&ENO=...&Date="{ISO}"` *(commented legacy passport-custody writer — never invoked)*.
- `POST /CRM/TRV/TransferMutamerCB.aspx` *(WRITE — NEVER INVOKED)*:
  - Move to existing booking (`#btnSave`): `{ "IsBookingSplit": false, "Booking": "<TargetBookingOid>", "Customer": "<CustomerOid|null>", "Passports": ["<MutamerOid>", ...] }`.
  - Split into new booking (`#btnSplitBooking`): `{ "IsBookingSplit": true, "Booking": "<SourceBookingOid>", "Customer": "<CustomerOid|null>", "Passports": ["<MutamerOid>", ...] }`.

### 6.2 Umrah Group Reservation Transfer (`/CRM/UMR/TransferMutamerCB2.aspx`)
- `GET ?QueryType=SearchMutamers&Booking={ReservationOid}` -> JSON mutamer rows (`Oid`, `PassportNo`, `FirstName`, `FamilyName`, `PAX`).
- `GET ?QueryType=LoadReservations2&sOid={ReservationOid}` -> Target reservations `[{ "oid": "<GUID>", "ReservationNo": "UR-...", "PAX": 4 }]`.
- `GET ?QueryType=LoadPackages&sOid={ReservationOid}` -> Eligible group packages `[{ "PackageCode": "UP-...", "ShortDescription": "..." }]`.
- `GET ?QueryType=GetReservationInfo&sOid={ReservationOid}` -> Current reservation info `{ "PackageCode": "UP-...", "PackageOid": "<GUID>", "RoomTypeOid": "<GUID>" }`.
- `POST /CRM/UMR/TransferMutamerCB2.aspx` *(WRITE — NEVER INVOKED)*:
  - Option 1 Transfer (`#btnTransfer`): `{ "IsBookingSplit": false, "Booking1": "<SrcOid>", "Booking2": "<DstOid>", "Passports": [...] }`.
  - Option 2 Split with Package/Room (`#btnSplitBooking`): `{ "IsBookingSplit": true, "Booking1": "<SrcOid>", "Customer": null, "Passports": [...], "Package": "<PackageCode>", "RoomType": "<RoomTypeOid>" }`.
  - Option 3 Split to Customer (`#btnBookingCustomer`): `{ "IsBookingSplit": true, "Booking": "<SrcOid>", "Customer": "<CustomerOid>", "Passports": [...] }` *(note client bug: `ddlBooking` is undefined on `TransferMutamer2.aspx` where the control is named `ddlBooking1`!)*.

---

## 7. KSA Intimation Reports (`ReportsCB.aspx` & `KSAReportsCB.aspx`)
- **`GET /CRM/REP/ReportsCB.aspx?QueryType=LoadPackages`** (**Live verified in Pass 2**: `200 OK`, `265` B):
  ```json
  [
    { "Oid": "5f8dc8b2-7fcd-4887-b8ef-584ccd7a42b5", "Title": "ECONOMY" },
    { "Oid": "52e479db-fc12-477a-ac6e-90bc91dd173e", "Title": "GROUP PACKAGE" },
    { "Oid": "d551ae02-6078-4b11-a7a4-591e5d732f9b", "Title": "Standard" },
    { "Oid": "2d5e2ecd-400e-41f4-899b-1a993efb8a21", "Title": "Star" }
  ]
  ```
- **`GET /CRM/REP/KSAReportsCB.aspx` (Exact JS Signature)**:
  ```http
  GET /CRM/REP/KSAReportsCB.aspx?QueryType=ShowGridReport&type={ArrivalIntimation|DepartureIntimation|CheckinMakkah|CheckoutMakkah|CheckinMedinah|CheckoutMedinah}&visaCompany={GUID|null}&status={Both|Final|Draft}&customer={CustomerOid}&hotel={GUID|null}&city={0|1|null}&TodayDuration={bool}&TomorrowDuration={bool}&CustomDuration={bool}&sTransfer={0|1|2}&fromDate="{ISO}"&toDate="{ISO}"
  ```
  - **Server Parsing Quirk Verified Live**: Passing `sTransfer=null` instead of integer `'0'` (`Both`), `'1'` (`City`), or `'2'` (`Airport`) throws HTTP `500` `System.FormatException: Input string was not in a correct format.` (`int.Parse(Request["sTransfer"])`).
