# 04C — Ticket Groups API Catalog (`/TIK/*`, `/api/TikGroupView/*`)

Although Rahimia currently has **0 active ticket groups published** (`[]`), complete endpoint contracts and response/request DTOs were extracted verbatim from `/TIK/TicketGroups` (38.8 KB inline JS) and `/TIK/TicketGroupRegister` (32.6 KB inline JS).

---

## 1. `GET /TIK/GetTicketGroupViewData`
- **Purpose**: Returns all active local standalone Ticket Group flight-segment rows.
- **Auth Required**: **None observed** (`200 OK []` even without cookies — same auth-gap pattern as Web API).
- **Observed Live Response**: `200 OK` · `Content-Type: application/json; charset=utf-8` · `[]` (2 bytes).
- **Exact Expected Row Schema** (reconstructed from `TicketGroups.cshtml` normalization at lines 562–589):
  ```json
  [
    {
      "Oid": "<GUID>",
      "GroupOid": "<GUID>",
      "GroupNo": "TG-10012",
      "GroupTitle": "LHE-JED-LHE 15 DAYS",
      "PackageCode": "TP-10012",
      "Airline": "SV-Saudi Arabian Airlines",
      "AirlineName": "Saudi Arabian Airlines",
      "AirlineID": "SV",
      "FlightNo": "SV735",
      "SectorTitle": "LHE-JED",
      "SectorRoute": "LHE-JED-LHE",
      "SectorFrom": "LHE",
      "SectorTo": "JED",
      "GroupDepartureDate": "/Date(1803495600000)/",
      "DepartureDate": "/Date(1803495600000)/",
      "DepartureTime": "17:30",
      "ArrivalDate": "/Date(1803495600000)/",
      "ArrivalTime": "21:45",
      "Baggage": "23+23 KG",
      "Days": 15,
      "AdultFare": 165000,
      "FareOnCall": false,
      "CurrencyId": "PKR",
      "AvailableSeats": 18
    }
  ]
  ```
- **Multi-Leg Grouping Behavior**: Round-trip ticket groups return **two rows** sharing the same `GroupNo` / `GroupOid` (one outbound leg, one return leg). The frontend merges `Group No`, `Airline`, `Fare` (computed as `avgFare` across rows of the same `GroupNo` — or `"ON Call"` when `FareOnCall === true`), `Seats`, and `SELECT` button via `rowspan`.

---

## 2. `GET /api/TikGroupView`, `GET /TIK/GetTikAPIData` & `GET {EndPoint}/api/TikGroupView/customer`
- **`GET /api/TikGroupView` (Pass-2 Newly Discovered Local Web API 2 Feed)**:
  - **Auth Required**: **NONE!** Just like `GET /api/UmrGroupView`, `GET /api/TikGroupView` returns `200 OK` (`Content-Type: application/json; charset=utf-8`, body `[]`, 2 bytes) in a zero-cookie unauthenticated context!
- **`GET /TIK/GetTikAPIData` & `GET {EndPoint}/api/TikGroupView/customer`**:
  - Lists remote federated eTravel Ticket Group suppliers (`EndPoint`, `ServiceProvider`, `CustomerOid`, `Token`), then queries each remote supplier's `/api/TikGroupView/customer?customerOid={GUID}&domainToken={TOKEN}` (parsing `parsed.Items`, `parsed.value`, or top-level array).
  - **Observed Live Response (`/TIK/GetTikAPIData`)**: `200 OK` · `[]` (2 bytes).

---

## 3. Ticket Group Terms & Conditions Endpoints (3 Fallback Variants)
On `/TIK/TicketGroupRegister`, `loadTerms(group)` sequentially probes three endpoints until non-empty text is returned:
1. `GET /TIK/GetTicketGroupTerms?groupOid={Oid}`
2. `GET /TIK/GetTicketGroupTerms?oid={Oid}`
3. `GET /TIK/GetTermsAndConditions?groupOid={Oid}`
- **Response Formats Supported**: Plain text OR JSON (`{ "Terms" | "Text" | "Data": "..." }`).

---

## 4. `POST /TIK/SaveReservationTyped` *(WRITE — NEVER INVOKED)*
- **Purpose**: Submits a standalone Ticket Group reservation request (server handles remote federation forwarding when `EndPoint` / `DomainToken` are populated before saving locally).
- **Request Headers**: `Content-Type: application/json`, `credentials: 'include'`
- **Exact Request Payload**:
  ```json
  {
    "GroupOid": "<GUID>",
    "GroupNo": "TG-10012",
    "CustomerOid": "<REDACTED_CUSTOMER_OID>",
    "ApiCustomerOid": "",
    "FamilyHead": "<REDACTED_NAME>",
    "Adults": 1,
    "Childs": 0,
    "Infants": 0,
    "TotalPAX": 1,
    "EndPoint": "",
    "DomainToken": "",
    "ServiceProvider": "",
    "Notes": "",
    "PAX": [
      {
        "SurName": "<REDACTED_SURNAME>",
        "GivenName": "<REDACTED_GIVEN_NAME>",
        "PassportNo": "<REDACTED_PASSPORT>",
        "DOB": "2001-12-21",
        "ExpiryDate": "2030-01-01",
        "IssueDate": null,
        "TicketNo": "",
        "NetFare": 0,
        "NetCost": 0,
        "PAX": 1
      }
    ]
  }
  ```
- **`PAX` Type Enum**: `1 = Adult`, `2 = Child`, `3 = Infant`.
- **Expected Success Response**: `{ "success": true, "Oid": "<GUID>", "ReservationNo": "TR-...", "TotalFare": 165000 }`.

---

## 5. `GET /CRM/TIK/TikPrint.aspx?ResOid={GUID}`
- **Purpose**: Opens printable ticket confirmation in a new browser tab after reservation confirmation.
