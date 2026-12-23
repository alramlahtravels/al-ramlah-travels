# 04D — Multi-GDS/NDC Flights, Refunds & Brochure Renderers API Catalog

> **Domain Scope**: **30** unique `METHOD + path` contracts (**0** live-probed — our agency JWT holds `21` permissions and **lacks** all `agency.flight_*` GDS permissions, so probing `/api/flight-search/*` was deliberately skipped per 403-safety rules; **100% statically decompiled** from `index-1MepNEm2.js`, `BookingFlow-BL1plJjx.js`, `FlightResultsPage-DXnzWgzX.js`, `IssueTicketPage-CKFqqvsx.js`, and `UmrahPackagesPage-DnMlDaQp.js`).
> **Architecture Note**: Request fields (`supplierCode || 2` [or `11` on `validate-ancillary`], `selectCredential`, `segmentGroup`, `supplierSpecific`, `sealed`, `brandedFareSeparate`, `tripDetailRS`) reveal a multi-GDS/NDC aggregator backend (distinct from SAER's MongoDB group-ticket aggregator).

---

## 1. Search, Branded Fares, Validation, Ancillaries & Booking Commit (9 Contracts)

| # | Method | Path | Source Chunk & Offset | Request Body / Key Parameters |
| :-: | :---: | :--- | :--- | :--- |
| 1 | `POST` | `/api/flight-search/agency-search` | `index-1MepNEm2.js@727375` | Multi-city / one-way / return leg array `{ origin, destination, departureDate }`, pax counts (`adt`, `chd`, `inf`), cabin class. Requires `agency.flight_search` permission. |
| 2 | `POST` | `/api/flight-search/branded-fares` | `FlightResultsPage-DXnzWgzX.js@7956` | `{ ...flightTokens, adults, children, infants, tripType: "R"\|"M"\|"O" }`. Invoked on demand when `brandedFareSeparate === true`; returns `{ brands: [...] }`. |
| 3 | `POST` | `/api/flight-search/agency/validate` | `BookingFlow-BL1plJjx.js@2105` | `{ searchKey, selectCredential, selectedBrands?, supplierCode \|\| 2, ... }`. Re-validates live GDS fare/seats prior to booking. |
| 4 | `POST` | `/api/flight-search/ancillary/baggage` | `BookingFlow-BL1plJjx.js@3800, 4029` | Dispatched via `qa.baggage`. Sends `{ supplierCode \|\| 2, supplierSpecific, segmentGroup, paxQuantity: { adt, chd, inf }, selectCredential }`. |
| 5 | `POST` | `/api/flight-search/ancillary/meal` | `BookingFlow-BL1plJjx.js@3800, 4029` | Dispatched via `qa.meal`. Same ancillary request payload as baggage. |
| 6 | `POST` | `/api/flight-search/seat-map` | `BookingFlow-BL1plJjx.js@3800, 4029` & `index-1MepNEm2.js@304906` | Dual-mode: pre-booking (`qa.seat` with `segmentGroup` + `paxQuantity`) and post-booking (`{ bookingRefId, supplierCode? }`). Returns `{ segments: [...] }`. |
| 7 | `POST` | `/api/flight-search/agency/validate-ancillary` | `BookingFlow-BL1plJjx.js@7392` | `{ supplierCode: ... \|\| 11, selectCredential, adt, chd, inf, tripType, travelerInfo, segmentGroup, supplierSpecific: [{ ondID, segID, seatData }] }`. |
| 8 | `POST` | `/api/flight-search/agency/book` | `BookingFlow-BL1plJjx.js@10323` | **WRITE**. `{ ..., issue: false, paymentMode: null, seat_requests?, seats_required_post_book? }`. Creates held GDS PNR. |
| 9 | `POST` | `/api/flight-search/update-ancillary` | `index-1MepNEm2.js@308184` | **WRITE**. `{ bookingRefId, travelerInfo: [{ ..., extras }], supplierCode? }`. Attaches post-book seats/ancillaries. |

---

## 2. GDS Booking Lifecycle, Issuance, Repricing, Void & PDFs (12 Contracts)

| # | Method | Path | Source Chunk & Offset | Notes & Exact Behavior |
| :-: | :---: | :--- | :--- | :--- |
| 10 | `GET` | `/api/flight-search/bookings` | `index-1MepNEm2.js@546441` | Paginated history (`limit=100` first page / `500` subsequent, max `5,000`, `newestFirst: true`). Gated on `agency.flight_history`. |
| 11 | `GET` | `/api/flight-search/bookings/:bookingId` | `index-1MepNEm2.js@346027`, `IssueTicketPage-CKFqqvsx.js@2253` | Loads stored GDS booking (`bookingRefId`, `pnr`, `eTicketNo`, `supplierCode`, `status`, `adt`/`chd`/`inf`). |
| 12 | `PATCH` | `/api/flight-search/bookings/:bookingId` | `index-1MepNEm2.js@347515` | **WRITE**. Client auto-syncs `{ eTicketNo, status: "TK" }` when live `booking-detail` (`tripDetailRS`) returns a newly issued ticket number. |
| 13 | `POST` | `/api/flight-search/booking-detail` | `index-1MepNEm2.js@346501` | `{ bookingRefId, supplierCode, scheduleUpdateConfirm?, sealed?, supplierSpecific? }`. Live supplier PNR refresh returning `response.content.tripDetailRS`. |
| 14 | `GET` | `/api/flight-search/bookings/:bookingId/issue-route` | `index-1MepNEm2.js@348390` | Returns `{ mode }` indicating direct auto-ticketing vs offline ticketing desk workflow. |
| 15 | `POST` | `/api/flight-search/bookings/:bookingId/issue` | `index-1MepNEm2.js@353390`, `IssueTicketPage-CKFqqvsx.js@2676` | **WRITE**. `{ mode? }`. Deducts ticket amount from wallet and issues ticket; returns **`HTTP 402`** (`Required: PKR ...`) on insufficient balance. |
| 16 | `POST` | `/api/flight-search/bookings/:bookingId/cancel` | `index-1MepNEm2.js@354678` | **WRITE**. `{ supplierSpecific: {...} }`. Cancels GDS PNR; returns `{ confirmedStatus }`. |
| 17 | `POST` | `/api/flight-search/bookings/:bookingId/reprice` | `index-1MepNEm2.js@350961` | Re-quotes an expired or fare-changed held GDS PNR. |
| 18 | `POST` | `/api/flight-search/bookings/:bookingId/reprice/apply` | `index-1MepNEm2.js@351447` | **WRITE**. Commits the repriced fare to the booking record. |
| 19 | `GET` | `/api/flight-search/bookings/:bookingId/void-eligibility` | `index-1MepNEm2.js@348557` | Checks whether an issued e-ticket is still inside the same-day BSP/NDC void window. |
| 20 | `POST` | `/api/flight-search/bookings/:bookingId/void-request` | `index-1MepNEm2.js@348735` | **WRITE**. `{ reason: "<trimmed>" }`. Submits void request to SAER's ticketing desk. |
| 21 | `GET` | `/api/flight-search/bookings/:bookingId/pdf/:docType` | `index-1MepNEm2.js@332867`, `IssueTicketPage-CKFqqvsx.js@441` | Binary PDF download (`:docType` = `"eticket"` \| `"invoice"`), carrying agency name & logo. |

---

## 3. GDS Refund / Reissue Desk Workflow (7 Contracts)

| # | Method | Path | Source Chunk & Offset | Request Body / Behavior |
| :-: | :---: | :--- | :--- | :--- |
| 22 | `GET` | `/api/flight-search/bookings/:bookingId/refund-request` | `index-1MepNEm2.js@349491` | Returns `{ request, history: [...] }` for the booking's refund/reissue ticket thread. |
| 23 | `POST` | `/api/flight-search/bookings/:bookingId/refund-request` | `index-1MepNEm2.js@358222` | **WRITE**. `{ request_type, details }` (`refund`, `reissue`, or `extra` services). |
| 24 | `POST` | `/api/flight-search/refund-requests/:reqId/agency-resolve` | `index-1MepNEm2.js@355542` | **WRITE**. Marks refund thread `agency_resolved: true, status: "completed"`. |
| 25 | `POST` | `/api/flight-search/refund-requests/:reqId/offer/accept` | `index-1MepNEm2.js@356053` | **WRITE**. Accepts SAER desk's refund/reissue fee quote (`status: "in_progress"`). |
| 26 | `POST` | `/api/flight-search/refund-requests/:reqId/offer/reject` | `index-1MepNEm2.js@356635` | **WRITE**. `{ reason }` — rejects desk quote and returns thread to `"pending"`. |
| 27 | `POST` | `/api/flight-search/refund-requests/:reqId/reply` | `index-1MepNEm2.js@357614` | **WRITE**. `{ text, image_path: "...\|null", from_agency: true, not_resolved: true }`. |
| 28 | `POST` | `/api/flight-search/refund-requests/:reqId/upload-image` | `index-1MepNEm2.js@357214` | **WRITE**. `multipart/form-data` (`file`); returns `{ path }` for attachment to `/reply`. |

---

## 4. Server-Side White-Label Flyer Renderers (2 Contracts — Used by Umrah & Flights)

### 4.1 `POST /api/flight-search/render-pdf` *(Static — Not Invoked, `SEC-03`)*
- **Source**: `UmrahPackagesPage-DnMlDaQp.js@48319, 76070, 92117`.
- **Auth**: Optional Bearer JWT.
- **Request Body**: `{ "html": "<!doctype html>...", "filename": "<agency>-umrah-<city>.pdf" }` (`1240px` layout, `@page { size: A4; margin: 8mm }`).
- **Response**: Binary `application/pdf` white-label customer brochure (zero `saer.pk` branding).

### 4.2 `POST /api/flight-search/render-image` *(Static — Not Invoked, `SEC-03`)*
- **Source**: `UmrahPackagesPage-DnMlDaQp.js@48359, 76070, 92117`.
- **Auth**: Optional Bearer JWT.
- **Request Body**: `{ "html": "<!doctype html>...", "filename": "<agency>-umrah-<city>.png", "width": 1240, "pages": true }`.
- **Response**: Binary PNG (or multi-page PNG archive) customer flyer for WhatsApp sharing.
