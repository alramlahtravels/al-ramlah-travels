# 04E — Package Calculator & Utility Endpoints

## 1. `GET /CRM/TRV/PackageCalculatorCB.aspx` *(4 Read-Only Pricing Queries + Pass-2 Root-Cause Proof)*

Powers `/CRM/TRV/PackageCalculator.aspx` (`568.6 KB` DevExpress custom land-package cost builder). Despite `dataType: "json"` in jQuery, the server responds with `Content-Type: text/html; charset=utf-8` containing raw JSON text.

### 1.1 Exact Parameter Signatures & Pass-1 / Pass-2 Live Verification

| # | `QueryType` | Exact Client JS Query Parameters (`03-package-calculator.html`) | Live Verified Response (Dec 2026 & Jan 2027 Peak Season) |
|---:|---|---|---|
| 1 | `GetVisaAmount` | `QueryType=GetVisaAmount&sAdults={n}&sChilds={n}&sInfants={n}&Package={PkgTierOid}&sBookingDate="{ISO}"&Customer={CustomerOid}&sTotalPax={n}` | Tested on `Standard` (Adult/Child/Infant, Dec 2026) AND `GROUP PACKAGE` + `Star` (`"2027-01-15T00:00:00.000Z"`): **`{ "Price": "0", "NetPrice": "0" }`** |
| 2 | `HotelCharges` | `QueryType=HotelCharges&Package={PkgTierOid}&sHotel={HotelOid}&sRoomType={RoomTypeOid}&sCheckin="{ISO}"&sBookingDate="{ISO}"&sVoucherDate="{ISO}"&Customer={CustomerOid}&sAdults={n}&sChilds={n}&sInfants={n}&sBeds={n}&sTotalPax={n}&sQty={rooms}&sNights={nights}` | **Tested live in Pass 2** with active Makkah Hotel `819d4712-1fb3-4e6e-84ec-a58b2a188bd9` (`EMAAR AL KHAIR GOLDEN`), `Quad Bed` (`bc68f0f6-...`), 4 Pax, 7 Nights, `sCheckin="2027-01-15T00:00:00.000Z"` across both `Standard` and `GROUP PACKAGE`: **`{ "Price": "0", "NetPrice": "0", "Breakup": "" }`** |
| 3 | `TransportCharges` | `QueryType=TransportCharges&sTransportRoute={RouteOid}&sTransportType={VehicleOid}&Package={PkgTierOid}&sBookingDate="{ISO}"&sVoucherDate="{ISO}"&Customer={CustomerOid}&sAdults={n}&sChilds={n}&sInfants={n}&sBeds={n}&sTotalPax={n}` | Tested on `Economy By Bus` & `Private Car` (`Standard`, `ECONOMY`, and `GROUP PACKAGE` on `"2027-01-15T00:00:00.000Z"`): **`{ "Price": "0", "NetPrice": "0" }`** |
| 4 | `ZiaratCharges` | `QueryType=ZiaratCharges&sno={1=Makkah\|2=Madinah}&Package={PkgTierOid}&sBookingDate="{ISO}"&sVoucherDate="{ISO}"&Customer={CustomerOid}&sAdults={n}&sChilds={n}&sInfants={n}&sBeds={n}&sTotalPax={n}` | Tested for `sno=1` (Makkah) and `sno=2` (Madinah): **`{ "Price": "0", "NetPrice": "0" }`** |

### 1.2 Definitive Root Cause of `0` Calculator Rates (Proven in Pass 2)
1. **Dynamic `ddlHotel1` DevExpress Callback Is Empty**: On `PackageCalculator.aspx`, `ddlHotel1..3` use DevExpress lazy callback loading (`isHasFakeRow: true`, `WebForm_DoCallback('ctl00$MainPane$MainContent$pnlMain$ASPxCallbackPanelAccomodation$ddlHotel1', ...)`). Triggering `ddlHotel1.ShowDropDown()` live in Chromium executed the server callback and returned **`0` hotels (`count: 0, items: []`)**!
2. **Valid Active Hotel OIDs Still Return `Price: "0", Breakup: ""`**: Even when bypassing the empty dropdown and supplying a verified active Makkah hotel `Oid` (`819d4712-...`), valid `Quad Bed` `Oid`, and peak-season January 2027 check-in dates (`"2027-01-15T00:00:00.000Z"` — matching Rahimia's active Umrah Group season), `HotelCharges`, `GetVisaAmount`, `TransportCharges`, and `ZiaratCharges` all return `"0"`.
3. **Operational Reality**: Rahimia Group does **not** maintain standalone land/hotel/transport tariff cards in eTravel CRM's legacy `PackageCalculator` module. All self-service B2B pricing is published exclusively through the fixed `/UMR/UmrahGroups` catalog (`305` packages), while custom land/visa packages are quoted manually by Rahimia's Sahiwal/Lahore desk.

---

## 2. `POST /CRM/TRV/PackageCalculatorCB.aspx` *(WRITE — NEVER INVOKED)*
- **Purpose**: Saves a calculated custom package as a draft voucher and returns a printable voucher identifier.
- **Request JSON Schema** (reconstructed from `#btnSaveVH` click handler):
  ```json
  {
    "Customer": "<REDACTED_CUSTOMER_OID>",
    "Package": "<PackageTierOid>",
    "BookingDate": "<ISO>",
    "VoucherDate": "<ISO>",
    "FamilyHead": "<REDACTED_NAME>",
    "Adults": 2,
    "Childs": 0,
    "Infants": 0,
    "Beds": 2,
    "TotalPax": 2,
    "visaRequired": true,
    "visaAmount": 0,
    "ZiaratMAK": false,
    "ZiaratMAKDays": 0,
    "ZiaratMED": false,
    "ZiaratMEDDays": 0,
    "Hotel": [
      { "Hotel": "<HotelOid>", "RoomType": "<RoomTypeOid>", "QTY": 1, "Checkin": "<ISO>", "Nights": 7, "Checkout": "<ISO>" }
    ],
    "Transport": [
      { "seqId": 1, "TransportRoute": "<RouteOid>", "TransportType": "<VehicleOid>" }
    ]
  }
  ```
- **Two Production Client Bugs Found in `PackageCalculator.aspx`**:
  1. **`else if` Multi-Row Drop Bug**: Both `getHotelsData()` and `getTransportsData()` chain `if (...) {} else if (...) {}` instead of separate `if` blocks — silently dropping Hotel 2/3 and Transport 2/3/4 on save!
  2. **`GetTransportCharges(5)` Off-By-One Event Handler Bug**: When `txtAdults` or `ddlPackage` changes, the inline event handler calls `GetTransportCharges(1); GetTransportCharges(2); GetTransportCharges(3); GetTransportCharges(5);` — skipping leg `4` (`ddlTransportRoute4`) and calling non-existent leg `5`!
- **Response Parsing**: Expects `{ "message": "...saved...=<VoucherNo>#<VoucherOid>" }`, opening `PackageInvoice.aspx?Oid=<VoucherOid>`.

---

## 3. Deprecated / Broken Utility Endpoints (Live Verified)
- `GET /CRM/TRV/HotelGallery.aspx?sOid={HotelOid}` -> **Verified `404 Not Found`** (legacy popup referenced by `PackageCalculator.aspx`).
- `GET /CRM/TRV/AssignMutamer.aspx` -> **Verified `500 Internal Server Error`** (`DevExpress.Data.Filtering.Exceptions.CriteriaParserException` due to malformed leading `AND` in XPO criteria string).
- `GET /CRM/TRV/Bookings2.aspx` -> **Verified `500 Internal Server Error`** (`Parser Error: Could not load type 'eCRM.WebApp.CRM.TRV.Bookings2'`).
