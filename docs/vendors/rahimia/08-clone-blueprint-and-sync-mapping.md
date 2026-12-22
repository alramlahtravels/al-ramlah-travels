# 08 — Clone Blueprint & Al Ramlah Sync Architecture Mapping

## 1. Exact Replica Blueprint ("How to Build a Clean Clone")

To replicate Rahimia Group CRM's full B2B capabilities cleanly without legacy WebForms/XPO debt:

### 1.1 Recommended Modern Stack
- **Backend / API**: Next.js App Router (or ASP.NET Core 8 Minimal API) + PostgreSQL + Drizzle/EF Core (UUID PKs mirroring XPO `Oid`, `bigint` PKR + `integer` SAR columns).
- **Auth**: Cookie-based `POST` login with `HttpOnly; Secure; SameSite=Lax`, CSRF tokens, strict `[Authorize]` on **every** `/api/*` and `/UMR/*` / `/TIK/*` route (fixing Rahimia's `LoginVerify.aspx` GET-password leak and unauthenticated `/api/UmrGroupView`).
- **Core Modules**:
  1. **Master Catalog**: `airlines`, `airports`, `hotels` (+ real gallery + coordinates + distance meters), `room_types` (6 tiers), `package_tiers`, `transport_routes`, `transport_vehicles`, `iata_shirkas`.
  2. **Group Inventory Engine**: `umrah_groups` (`UG-*`, flight legs + seat pool + `SELECT ... FOR UPDATE` hold lock) -> `umrah_packages` (`UP-*`, Makkah/Madinah hotel pairs + 4–6 room tiers + CWB/Infant) + `ticket_groups` (`TG-*`, multi-leg segments + `AdultFare` / `FareOnCall`).
  3. **B2B Federation Gateway**: `partner_api_feeds` (`endpoint`, `customer_oid`, `domain_token`, `margin_pkr`, `supplier_code`) fetched **server-side** (never exposing `DomainToken` or adding `Margin` in client JS!).
  4. **Reservation & Approval Workflow**: `umrah_reservations` (`UR-*`) + `mutamers` -> Head Office approval queue -> auto-generates `Booking` + `Voucher` + `BRN` + `AutoJV` ledger debit + printable PDF ticket/invoice.
  5. **Dual-Currency Agency Ledger**: Separate `PKR` (Groups & Tickets) and `SAR` (Custom Umrah Land/Visa/Vouchers) ledger accounts with server-rendered PDF statements.
  6. **Server-Side PDF Brochure Generator**: Clean HTML-to-PDF (Playwright/WeasyPrint) replacing `/UmrahGroupsPdf/Download/`.

---

## 2. Clean Greenfield Sync Architecture for Al Ramlah Travels

Rahimia Group is **by far the cleanest HTTP sync target** among Pakistani B2B Umrah portals: **one authenticated `GET /UMR/GetUmrGroupViewData` call returns all 305 live Umrah packages (108 flight groups) as structured JSON**, and **one `GET /TIK/GetTicketGroupViewData` call returns all active Ticket Groups** — requiring **zero HTML scraping and zero headless browser overhead**!

### 2.1 Transport & Authentication Flow (`rahimia-mcp` / Drip Runner)

```mermaid
flowchart LR
    A["1. GET /CRM/Login.aspx (warm session cookie)"] -->|"wait 4-6s"| B["2. GET /CRM/LoginVerify.aspx (masked URL in logs)"]
    B -->|"verify success; capture .ASPXAUTH + ASP.NET_SessionId"| C["3. GET /UMR/GetUmrGroupViewData (305 packages, 108 flights)"]
    C -->|"wait 4-6s"| D["4. GET /UMR/GetTotalDiscount/ (spot-check 1 sample pkg for active discounts)"]
    D -->|"wait 4-6s"| E["5. GET /TIK/GetTicketGroupViewData (active ticket groups)"]
    E --> F["6. Normalize to AlRamlahVendorSyncPayloadV2 + SHA-256 delta filter"]
    F --> G["7. POST /api/admin/vendor-sync (>=2.6s chunk pacing)"]
```

- **Anti-Ban & Safety Compliance (`CONST-SYNC-01..03`)**:
  - Total requests per full sync cycle: **4–5 lightweight HTTP `GET` calls** (spaced `4–8s` apart, `concurrency = 1`, `0` retries on `429`/`403`/`5xx`).
  - **NEVER** store or print `LoginVerify.aspx` full query URL in logs (redact `username` & `password` strictly!).
  - **Do NOT depend on unauthenticated `/api/UmrGroupView`** as primary transport — authenticate properly via `LoginVerify.aspx` so `DisableForCustomer`, account-specific pricing, and `GetTotalDiscount` stay accurate even if Rahimia patches `/api/UmrGroupView`. (Optionally cross-check ISO date parsing against `/api/UmrGroupView` or convert PKT UTC+5 dates cleanly.)
  - **Discount Change Canary**: Spot-check `GET /UMR/GetTotalDiscount/` on 1 package per cycle; if `totalDiscount > 0` ever appears in the future, emit a warning in `portalMeta` so Admin can review pricing!

---

## 3. Exact Schema Mapping to Al Ramlah Database (`web/db/schema/`)

### 3.1 Supplier Registration (`suppliers` & `vendorAdapterEnum`)
Required schema & runner additions (note: `repo-auditor` flagged the 4-vendor hardcode across schema/validations/runner):
- Add `"rahimia_mcp"` to `vendorAdapterEnum` (`web/db/schema/suppliers.ts`) and `"rahimia"` to `alRamlahVendorSyncPayloadV2Schema.vendor` (`web/lib/validations/vendor-sync.ts`) and `RUNNER_VENDOR_KEYS` (`web/lib/vendor-sync-runner/types.ts`).
- Seed `suppliers` row:
  - `slug`: `"rahimia"`
  - `name`: `"Rahimia Group"`
  - `codePrefix`: `"RHM"`
  - `vendorAdapter`: `"rahimia_mcp"`
  - `umrahMarkupMode`: `"fixed_pkr"`, `umrahMarkupValue`: `20000` (admin-configurable)
  - `ticketMarkupMode`: `"fixed_pkr"`, `ticketMarkupValue`: `4000`
  - **`commissionDeductionPkr`: `0`** *(CRITICAL: verified `totalDiscount = 0` in portal; do NOT deduct any assumed commission until confirmed on a live Rahimia invoice!)*

### 3.2 Umrah Package Mapping (`GetUmrGroupViewData` -> `AlRamlahVendorSyncPackageV2` -> `vendor_sync_items` / `group_packages` / `group_departures`)

Group the flat 305 rows by `GroupOid` (108 flight batches -> 1 `AlRamlahVendorSyncPackageV2` per `GroupOid`, with all its `UP-*` rows in `hotelOptions[]` and the cheapest positive-`Sharing` row promoted as primary):

| Rahimia JSON Field | Transformation / Parser Rule | Target `AlRamlahVendorSyncPackageV2` / DB Column |
|---|---|---|
| `GroupCode` (`UG-101084`) | `rahimia:${GroupCode}` (or `rahimia:${GroupOid}`) | `vendorExternalRef` (`vendor_sync_items.vendor_external_ref`, `group_departures.vendor_external_ref`) |
| `PackageCode` (`UP-101532`) | `rahimia:${PackageCode}` | `hotelOptions[].optionRef` (`group_packages.multi_hotel_options[].vendorExternalRef`) |
| `AirlineID`, `DepartureFligntNo`, `DepartureDate`, `SectorFrom`, `SectorTo` | Canonical flight key `${SectorFrom}-${SectorTo}:${AirlineID}:${depIso}:${retIso}` (note typo `DepartureFligntNo`!) | `flightGroupKey` (enables cross-vendor dedup with UpSky/TFC/Jinnah!) |
| `Active`, `DisableForCustomer` | Filter out rows where `!Active \|\| DisableForCustomer` | Pre-ingestion guard |
| `Nights` | `durationDays = Nights + 1` (e.g., `20N` -> `21` days; verify `retDate - depDate`) | `durationDays` (`group_packages.duration_days`) |
| `MakkahNights`, `MedinahNights` | Direct integers (`12`, `8`) | `makkahNights`, `madinahNights` (`group_packages.makkah_nights`, `madinah_nights`) |
| `SectorFrom`, `SectorTo` | Uppercase IATA (`LHE`, `ISB`, `MUX`, `KHI` -> `JED`) | `gatewayCode`, `arrivalAirportCode`, `returnAirportCode = ArrivalSectorFrom` |
| `Airline`, `AirlineID` | `AirlineID` (`SV`, `9P`) -> canonical airline lookup | `airlineIataCode`, `airlineName` (`airlines.iata_code`) |
| `DepartureDate` (`"/Date(ms)/"`) | Convert epoch ms in **Asia/Karachi (UTC+5)** -> `YYYY-MM-DD` (avoid UTC-1 day shift!) | `outboundFlight.departureDate` (`group_departures.departure_date`) |
| `ArrivalDate` (`"/Date(ms)/"`) | Convert epoch ms in **Asia/Karachi (UTC+5)** -> `YYYY-MM-DD` | `returnFlight.departureDate` (`group_departures.return_date`) |
| `DepartureFligntNo` / `ArrivalFligntNo` | Prefix with `AirlineID` if numeric-only (`"586"` -> `"9P586"`, `"735"` -> `"SV735"`) | `outboundFlight.flightNumber`, `returnFlight.flightNumber` |
| `DepartureETD`, `DepartureETA`, `ArrivalETD`, `ArrivalETA` | Convert seconds-from-midnight to `HH:MM` (`Math.floor(s/3600):Math.floor((s%3600)/60)`); set `arrivesNextDay = eta < etd` | `outboundFlight.departureTime/arrivalTime`, `returnFlight.departureTime/arrivalTime` |
| `DepartureBaggage`, `ArrivalBaggage` | Pass non-empty string (`"20 KG"`, `"30 KG"`) or `null` (never fabricate!) | `outboundFlight.baggage`, `returnFlight.baggage` (`group_departures.baggage_allowance`) |
| `AvailableSeats`, `TotalSeats` | `seatsAvailable = AvailableSeats` (filter `>= 0`) | `seatsAvailable` -> `group_departures.vendor_reported_seats` & `total_seats` |
| `MakkahHotel`, `MedinahHotel` | Strip trailing `(\d+(?:-\d+)?\s*METER)` -> parse `distanceMeters` (use upper or midpoint, e.g., `500-550 METER` -> `550`); detect `/shuttle/i` -> `isShuttle`; detect `/\/|SIMILER|SIMILAR/i` -> `orSimilar: true`; map clean base name via `hotel_aliases` (`vendorHotelRef = MakkahHotelOid / MedinahHotelOid`) | `makkahHotel`, `madinahHotel` -> `hotels` + `hotel_aliases` |
| `Sharing`, `QuadRoom`, `TripleRoom`, `DoubleRoom` | Convert `<= 0` to `null` (handles `VOCO HOTEL` `Sharing: 0`!); positive values -> `Math.round(val)` | `trueNetPkr.{sharing, quad, triple, double}` (`group_packages.net_*_pkr`) |
| *(Quint absent in DTO)* | Always `null` | `trueNetPkr.quint = null` |
| `ChildWithoutBed`, `InfantPrice` | Convert `<= 0` to `null` (currently `0` on all 305 rows -> `null`!) | `trueNetPkr.childWithoutBed`, `trueNetPkr.infant` |
| Inclusions (`Visa`, `Transport`, `Ziyarat`) | `includesVisa: true`, `includesTransport: true`, **`includesZiyarat: false`** (unverified), `giftedInclusions: []` | `group_packages.includes_*`, `gifted_inclusions` |

### 3.3 Ticket Group Mapping (`GetTicketGroupViewData` -> `AlRamlahVendorSyncTicketV2` -> `group_tickets`)
When Rahimia publishes standalone ticket groups in the future:
- Cluster rows by `GroupNo` / `GroupOid` and sort legs chronologically (`DepartureDate`).
- **Skip `FareOnCall === true` or `AdultFare <= 0`** (Al Ramlah's `group_tickets` CHECK constraint requires `adult_price_pkr > 0`).
- Map `rows.length >= 2` -> `isRoundTrip: true` (`rows[0]` = outbound, `rows[1]` = return); `rows.length === 1` -> `isRoundTrip: false`.
- Classify `category` from `originCode`/`destinationCode` (`JED`/`MED` round-trip -> `"umrah"`, one-way KSA -> `"ksa_one_way"`, UAE -> `"uae_one_way"`, etc.).
- Map `trueNetPkr.adult = Math.round(avgFare)`, `child = null`, `infant = null` (ticket feed only exposes `AdultFare`).

### 3.4 Critical Edge-Case Guards for the Rahimia Adapter
1. **Timezone Off-By-One Bug Prevention**: Notice in Stage 1/2A that `BookingEndDate` / `TravelDate` `/Date(1803495600000)/` represents `2027-02-25 00:00:00 PKT (UTC+5)` which is `2027-02-24T19:00:00Z` in UTC! Using `.toISOString().slice(0, 10)` in UTC produces **`2027-02-24` (1 day early!)**, which even happened on Rahimia's own `/UMR/Register` page (`Travel: 24/02/2027` vs `25 Feb`!) when run in a non-PKT browser timezone! **ALWAYS format `/Date(ms)/` timestamps in `Asia/Karachi` (`UTC+5`)**!
2. **Zero-Sharing 5-Star Guard**: `UP-101365` (`VOCO HOTEL` + `NUSK AL MADINAH`) has `Sharing: 0` while `QuadRoom: 349999`. Never treat `Sharing: 0` as a `0 PKR` package or crash `Math.min`; convert `<= 0` to `null`.
3. **Key Typo Resilience**: Support both `DepartureFligntNo` / `DepartureFlightNo` and `ArrivalFligntNo` / `ArrivalFlightNo` in case eTravel CRM ever fixes the spelling typo!
4. **Hotel Distance & Alias Normalization**: Only 12 unique hotels exist in Rahimia's live Umrah stock today (**`12 / 12`** match both the `Vouchers.aspx` 95-Makkah / 94-Madinah and `KSAReports.aspx` 138-hotel master dropdown GUIDs in [09-master-reference-catalogs.md](./09-master-reference-catalogs.md), including dual-named `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2` `f9001585-8d40-476a-a3c6-7fe78c1d1f7d`); seeding `hotel_aliases` with their exact `MakkahHotelOid` / `MedinahHotelOid` GUIDs guarantees 100% instant canonical matching to Al Ramlah's verified `hotels` catalog (with Google Maps coordinates and verified photography that Rahimia lacks — `Latitude`/`Longitude` are `0` on `304/305` rows and `null` on `UP-101365`).
5. **Drop-Ratio Breaker Safety**: Because all 305 Umrah packages arrive in one atomic JSON array, if `/UMR/GetUmrGroupViewData` returns an empty HTML redirect or `0` rows due to session expiry, **throw an auth-expired error** (never push `packages: []` to reconciliation!).
6. **Return-Date vs `Nights` Integrity Quarantine (`UP-101570` 48-Day Bug — Discovered in Pass 2)**: Exhaustive 305-row inspection ([10-umrah-feed-data-dictionary-and-diff.md](./10-umrah-feed-data-dictionary-and-diff.md)) caught live row `UP-101570` (`UG-101106`, `PKG#998 02FEB LHE JED (SV)`) declaring `Nights: 20` (`12M + 8Md`) with `DepartureDate: 2027-02-02` yet `ArrivalDate: 2027-03-22` (**48 calendar days** — a vendor data-entry month typo!). Always validate `Math.abs(diffCalendarDays(depIso, retIso) - row.Nights) <= 2`; when violated, quarantine or flag the row in `portalMeta.warnings` so broken return dates never auto-publish to the storefront!
