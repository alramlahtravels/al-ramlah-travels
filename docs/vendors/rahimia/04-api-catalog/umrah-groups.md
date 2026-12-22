# 04B — Umrah Groups API Catalog (`/UMR/*`, `/api/Umr*`, `/UmrahGroupsPdf/*`)

This is the **core inventory integration surface** for Al Ramlah Travels.

---

## 1. `GET /UMR/GetUmrGroupViewData` *(Primary Authenticated Inventory Feed)*
- **Purpose**: Returns the complete list of active local Umrah Group package rows from Rahimia's DevExpress XPO database.
- **Auth Required**: **Yes** (unauthenticated requests redirect `302` -> `/CRM/Login.aspx`).
- **Headers**: `Cookie: ASP.NET_SessionId=<REDACTED>; .ASPXAUTH=<REDACTED>`
- **Pagination**: None — returns all **305 rows** (`548,547` bytes uncompressed) in a single JSON array.
- **Status Code**: `200 OK` · `Content-Type: application/json; charset=utf-8`
- **Exact Redacted Live Response Schema (61 Fields)**:
  ```json
  [
    {
      "Oid": "fc746d1a-68cd-4c4a-aece-865beaa656f5",
      "GroupOid": "89082552-6888-41c8-91c5-026e5d66f5cc",
      "GroupTitle": "PKG#973 25FEB LHE  JED (9P)",
      "TermsAndConditions": "",
      "ShortDescription": "PKG#973 25FEB LHE  JED (9P)",
      "DisplayOrderGroup": 1,
      "Active": true,
      "MakkahHotel": "RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH",
      "MakkahHotelOid": "ac8c3b8f-b860-4654-b192-feb8078d1860",
      "MakkahHotelDistance": "",
      "MakkahHotelThumbnail": "",
      "MedinahHotel": "MANAZIL AL MARJHAAN AL MADINA (1000 METER)",
      "MedinahHotelOid": "9e615e4f-b814-4f6b-bcb6-3fdb7382367d",
      "MedinahHotelDistance": "",
      "MedinahHotelThumbnail": "",
      "BookingStartDate": "/Date(1796670000000)/",
      "GroupCode": "UG-101084",
      "BookingEndDate": "/Date(1803495600000)/",
      "Airline": "9P-FLY-JINNAH",
      "AirlineID": "9P",
      "MakkahNights": 11,
      "MedinahNights": 8,
      "TravelDate": "/Date(1803495600000)/",
      "TravelDateString": "25 Feb",
      "TotalSeats": 40,
      "ReservedSeats": 0,
      "AvailableSeats": 40,
      "DoubleRoom": 363999,
      "TripleRoom": 328999,
      "QuadRoom": 315999,
      "Sharing": 301999,
      "SectorFrom": "LHE",
      "SectorTo": "JED",
      "AirlineOid": "2a715dfb-74f5-4182-8af6-254159deda7e",
      "SectorFromOid": "2171e2a9-3f33-49c8-a4cb-07e4aa160eed",
      "SectorToOid": "29453879-614f-4ab3-b7f8-620459693220",
      "Nights": 19,
      "CurrencyId": "PKR",
      "DisplayOrderPackage": 1,
      "PackageCode": "UP-101532",
      "DisableForCustomer": false,
      "Latitude": 0,
      "Longitude": 0,
      "DepartureDate": "/Date(1803495600000)/",
      "DepartureDateString": "25 Feb",
      "DepartureFligntNo": "586",
      "DepartureSectorFrom": "LHE",
      "DepartureSectorTo": "JED",
      "DepartureETD": 63000,
      "DepartureETA": 78300,
      "ArrivalDate": "/Date(1805137200000)/",
      "ArrivalDateString": "16 Mar",
      "ArrivalFligntNo": "587",
      "ArrivalSectorFrom": "JED",
      "ArrivalSectorTo": "LHE",
      "ArrivalETD": 81900,
      "ArrivalETA": 20100,
      "DepartureBaggage": "",
      "ArrivalBaggage": "",
      "ChildWithoutBed": 0,
      "InfantPrice": 0
    }
  ]
  ```
- **Notable Field Quirks**:
  - **Spelling typos in JSON keys**: `DepartureFligntNo` and `ArrivalFligntNo` (`Flignt`, not `Flight`!), and `Medinah*` (`Medinah`, not `Madinah`).
  - **ETD/ETA encoding**: Seconds since `00:00` (e.g., `63000 / 3600 = 17.5` -> `17:30`; `78300` -> `21:45`; `20100` -> `05:35`).
  - **Row Granularity**: One JSON object per `(GroupOid, PackageCode)` hotel-combination tier; multiple rows share the same `GroupOid` / `GroupCode` (flight departure batch).

---

## 2. `GET /api/UmrGroupView` & `GET /api/UmrGroupView/customer` *(Web API 2 Feed)*
- **Purpose**: Web API 2 / federated partner mirror of `UmrGroupViewDto`.
- **Auth Required**: **NONE observed on `/api/UmrGroupView`!** Returned `200 OK` (`586,368` bytes, all 305 rows) both authenticated and completely unauthenticated.
- **Federated Customer Variant**: `GET /api/UmrGroupView/customer?customerOid={GUID}&domainToken={TOKEN}` (used by remote eTravel CRM instances when aggregating partner stock).
- **Schema Differences vs `/UMR/GetUmrGroupViewData`**:
  - Adds 6 federation/alias fields: `EndPoint`, `Margin`, `Supplier`, `DomainToken`, `CustomerOid`, `PackageOid` (equal to `Oid`).
  - Dates use clean ISO-8601 strings (`"2027-02-25T00:00:00"`) instead of `/Date(ms)/`.
  - Prices are 4-decimal SQL `money` floats (`301999.0000`).

---

## 3. `GET /UMR/GetUmrAPIData`
- **Purpose**: Lists configured remote/federated eTravel CRM partner feeds to merge into `/UMR/UmrahGroups`.
- **Auth Required**: Session cookie (`credentials: 'include'`).
- **Observed Live Response**: `200 OK` · `[]` (2 bytes — zero remote partners configured).
- **Expected Item Schema** (reconstructed from `UmrahGroups.cshtml` JS):
  ```json
  [
    {
      "EndPoint": "https://<partner-host>",
      "CustomerOid": "<GUID>",
      "Token": "<REDACTED_DOMAIN_TOKEN>",
      "Margin": 5000,
      "SupplierCode": "SUP01",
      "SupplierOid": "<GUID>"
    }
  ]
  ```

---

## 4. `GET /UMR/GetTotalDiscount/`
- **Purpose**: Queries server-side per-pax sales margin, API margin, and agent discount for a selected package on `/UMR/Register`.
- **Auth Required**: Session cookie.
- **Query Parameters**:
  - `packageOid`: GUID (page passes `GroupOid`, verified with both `Oid` and `GroupOid`)
  - `packageCode`: String (e.g., `UP-101532`)
- **Observed Live Response (4/4 tested packages)**:
  ```json
  {
    "success": true,
    "saleMargin": 0,
    "apiMargin": 0,
    "totalDiscount": 0
  }
  ```

---

## 5. `GET /UMR/GetRoomTypes`
- **Purpose**: Returns the master XPO `RoomType` lookup table used to populate `#roomType` on `/UMR/Register`.
- **Auth Required**: **None** (returns `200 OK` unauthenticated).
- **Observed Live Response (Exact)**:
  ```json
  [
    { "Oid": "638835bf-c560-4d82-aecb-8fe4d09ce899", "Title": "Double Bed", "ID": "2" },
    { "Oid": "bc68f0f6-10b5-4a9d-9e5a-488d36631137", "Title": "Quad Bed",   "ID": "4" },
    { "Oid": "65912ce2-4c92-4581-b661-7c1f98ab3e1e", "Title": "Quint Bed",  "ID": "5" },
    { "Oid": "e2d35e11-2e44-431b-9606-3937e41305b4", "Title": "Sharing",    "ID": "1" },
    { "Oid": "cfb23725-96f8-4a8d-aac1-b10262f64cf9", "Title": "Six Bed",    "ID": "6" },
    { "Oid": "6c747e58-4ff5-4bc2-8c7a-d21ff4f5a2bd", "Title": "Triple Bed", "ID": "3" }
  ]
  ```

---

## 6. `GET /UMR/GetHotelPictures?hotelOid={GUID}` *(Exhaustively Probed Across All 12 / 12 Live Hotels)*
- **Purpose**: Fetches gallery images for `/UMR/ViewHotelPictures?hotelOid={GUID}&hotelName={Name}`.
- **Pass-2 Exhaustive Verification**: Probed live across **100% of all 12 distinct `HotelOid` GUIDs** (`6` Makkah + `6` Madinah) present in the 305-package Umrah feed:
  - Makkah (`6/6` -> `200 OK []`): `ac8c3b8f-...` (`RAWAFED AL ASMIAH`), `819d4712-...` (`EMAAR AL KHAIR GOLDEN`), `3c5c0bf9-...` (`ANWAR AL RAYAN`), `f636243f-...` (`MATHAR AL JEWAR`), `f9001585-...` (`AL JUHANI AJYAD / SHABAB DELMA 2`), `17d9e365-...` (`VOCO HOTEL`).
  - Madinah (`6/6` -> `200 OK []`): `9e615e4f-...` (`MANAZIL AL MARJHAAN`), `6c3f5f3e-...` (`DIYAR SAFA`), `6ab77b72-...` (`SHUQAQ FALAH AWALI`), `e5c66db1-...` (`ARJWAN AL MADINAH`), `be851f6d-...` (`ALKERAM ALJADID`), `eadb5dfd-...` (`NUSK AL MADINAH`).
- **Expected Item Schema** (from `ViewHotelPictures` JS): `[{ "Title": "...", "PicSmall": "...", "PicLarge": "..." }]` (falls back to `/images/placeholder.png` when empty).
- **Full Field-by-Field Data Dictionary & 1:1 MVC-vs-WebAPI Diff**: See **[10-umrah-feed-data-dictionary-and-diff.md](../10-umrah-feed-data-dictionary-and-diff.md)**.

---

## 7. `POST /UmrahGroupsPdf/Download/` *(Not Executed — Documented from Client JS)*
- **Purpose**: Generates a downloadable `UmrahGroups.pdf` brochure from the currently filtered package list.
- **Request Headers**: `Content-Type: application/json`
- **Request Payload**:
  ```json
  {
    "Title": "Umrah Groups",
    "FileName": "UmrahGroups.pdf",
    "SortMode": "Travel Date (Nearest)",
    "Groups": [
      {
        "GroupOid": "...", "GroupTitle": "...", "GroupCode": "...", "ShortDescription": "...",
        "TravelDate": "25 Feb", "Airline": "...", "SectorFrom": "LHE", "SectorTo": "JED",
        "DepartureInfoText": "...", "ArrivalInfoText": "...", "DepartureBaggage": "", "ArrivalBaggage": "",
        "Nights": 19, "AvailableSeats": 40, "MakkahHotel": "...", "MakkahHotelDistance": "",
        "MakkahNights": 11, "MedinahHotel": "...", "MedinahHotelDistance": "", "MedinahNights": 8,
        "Sharing": 301999, "QuadRoom": 315999, "TripleRoom": 328999, "DoubleRoom": 363999,
        "PackageCode": "UP-101532", "PackageOid": "..."
      }
    ]
  }
  ```
- **Response**: Binary `application/pdf` blob (`UmrahGroups.pdf`).

---

## 8. `POST /UMR/SaveReservation` & `POST /api/UmrReservation(/external)` *(WRITE — NEVER INVOKED)*
- **Purpose**: Submits an Umrah Group seat reservation request to Head Office (`UR-*`).
- **Routing Rule**: Local packages post to `POST /UMR/SaveReservation`. Remote federated packages post first to `{EndPoint}/api/UmrReservation/external` (when `DomainToken` is set) and then mirror the saved `ReservationNo` into `POST /UMR/SaveReservation` with `ServiceProviderReservationNo`.
- **Exact Request JSON Schema** (reconstructed verbatim from `/UMR/Register` JS):
  ```json
  {
    "GroupOid": "<GUID>",
    "PackageOid": "<GUID>",
    "PackageTitle": "UP-101532",
    "ReservationNo": "",
    "ReservationDate": "2026-12-21T03:00:00.000Z",
    "CustomerOid": "<REDACTED_CUSTOMER_OID>",
    "FamilyHead": "<REDACTED_NAME>",
    "RoomTypeOid": "e2d35e11-2e44-431b-9606-3937e41305b4",
    "RoomTypeName": "Sharing",
    "PAX": 1,
    "RoomQty": null,
    "TotalAmount": 301999,
    "Margin": 0,
    "PackageDiscount": 0,
    "TravelingDate": null,
    "Notes": "",
    "Supplier": null,
    "EndPoint": null,
    "DomainToken": null,
    "UserId": null,
    "Mutamers": [
      {
        "ReservationOid": null,
        "PassportNo": "<REDACTED_PASSPORT>",
        "FamilyName": "<REDACTED_SURNAME>",
        "FirstName": "<REDACTED_GIVEN_NAME>",
        "PNR": "",
        "TicketNo": "",
        "Gender": "Male",
        "ChildWithoutBed": false,
        "AdditionalBaggage": false,
        "DOB": "1990-01-01T00:00:00.000Z",
        "IssueDate": "2023-01-01T00:00:00.000Z",
        "ExpiryDate": "2028-01-01T00:00:00.000Z",
        "ContactNo": ""
      }
    ]
  }
  ```
- **Expected Success Response (`200 OK` / `201 Created`)**: `{ "Oid": "<GUID>", "ReservationNo": "UR-100290" }`.
- **Related Print Views**: `/CRM/UMR/PrintTicket.aspx?Oid={Oid}` and `/CRM/UMR/PrintInvoice.aspx?Oid={Oid}`.
