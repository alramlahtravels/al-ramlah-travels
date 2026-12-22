# 05 — Inferred Database & Domain Model (DevExpress XPO / SQL Server)

Rahimia Group CRM runs on **DevExpress XPO (eXpress Persistent Objects)** backed by **Microsoft SQL Server** (evidenced by `Oid` `uniqueidentifier` GUID primary keys, 4-decimal SQL `money` serialization `301999.0000` in `/api/UmrGroupView`, and `DevExpress.Data.Filtering.CriteriaParserException` stack traces).

---

## 1. Reconstructed Entity-Relationship Diagram (Mermaid ERD)

```mermaid
erDiagram
    CUSTOMER ||--o{ UMR_RESERVATION : submits
    CUSTOMER ||--o{ TIK_RESERVATION : submits
    CUSTOMER ||--o{ BOOKING : owns
    CUSTOMER ||--o{ VOUCHER : owns
    CUSTOMER ||--o{ LEDGER_ENTRY : posts_to

    AIRLINE ||--o{ UMR_GROUP : operates
    AIRLINE ||--o{ TIK_GROUP : operates
    AIRPORT ||--o{ UMR_GROUP : sector_from_to
    AIRPORT ||--o{ TIK_GROUP_SEGMENT : sector_from_to

    UMR_GROUP ||--|{ UMR_PACKAGE : offers_hotel_tiers
    HOTEL ||--o{ UMR_PACKAGE : makkah_hotel
    HOTEL ||--o{ UMR_PACKAGE : medinah_hotel
    HOTEL ||--o{ HOTEL_PICTURE : has_gallery

    UMR_GROUP ||--o{ UMR_RESERVATION : receives
    UMR_PACKAGE ||--o{ UMR_RESERVATION : selects
    ROOM_TYPE ||--o{ UMR_RESERVATION : books_tier
    UMR_RESERVATION ||--|{ UMR_MUTAMER : manifests

    TIK_GROUP ||--|{ TIK_GROUP_SEGMENT : has_flight_legs
    TIK_GROUP ||--o{ TIK_RESERVATION : receives
    TIK_RESERVATION ||--|{ TIK_PAX : manifests

    UMR_API_PARTNER ||--o{ UMR_RESERVATION : federated_upstream
    TIK_API_PARTNER ||--o{ TIK_RESERVATION : federated_upstream

    BOOKING ||--o{ VOUCHER : generates
    IATA_SHIRKA ||--o{ VOUCHER : issues_mofa
    PACKAGE_TIER ||--o{ VOUCHER : classifies
    TRANSPORTER ||--o{ VOUCHER : provides_bus

    CUSTOMER {
        uniqueidentifier Oid PK
        nvarchar AccountCode
        nvarchar FullName
        nvarchar City
        nvarchar Email
        nvarchar Mobile
        bit IsCustomer
    }

    UMR_GROUP {
        uniqueidentifier Oid PK
        nvarchar GroupCode UK "UG-101084"
        nvarchar GroupTitle
        nvarchar ShortDescription
        nvarchar TermsAndConditions
        int DisplayOrderGroup
        bit Active
        bit DisableForCustomer
        uniqueidentifier AirlineOid FK
        uniqueidentifier SectorFromOid FK
        uniqueidentifier SectorToOid FK
        datetime BookingStartDate
        datetime BookingEndDate
        datetime TravelDate
        int TotalSeats
        int ReservedSeats
        int AvailableSeats
        datetime DepartureDate
        nvarchar DepartureFligntNo
        int DepartureETD "seconds from 00:00"
        int DepartureETA "seconds from 00:00"
        nvarchar DepartureBaggage
        datetime ArrivalDate
        nvarchar ArrivalFligntNo
        int ArrivalETD
        int ArrivalETA
        nvarchar ArrivalBaggage
    }

    UMR_PACKAGE {
        uniqueidentifier Oid PK
        uniqueidentifier GroupOid FK
        nvarchar PackageCode UK "UP-101532"
        int DisplayOrderPackage
        uniqueidentifier MakkahHotelOid FK
        uniqueidentifier MedinahHotelOid FK
        int MakkahNights
        int MedinahNights
        int Nights
        nvarchar CurrencyId "PKR"
        money Sharing
        money QuadRoom
        money TripleRoom
        money DoubleRoom
        money ChildWithoutBed
        money InfantPrice
    }

    HOTEL {
        uniqueidentifier Oid PK
        nvarchar Name
        nvarchar City
        nvarchar Distance
        nvarchar ThumbnailUrl
        decimal Latitude
        decimal Longitude
    }

    HOTEL_PICTURE {
        uniqueidentifier Oid PK
        uniqueidentifier HotelOid FK
        nvarchar Title
        nvarchar PicSmall
        nvarchar PicLarge
    }

    ROOM_TYPE {
        uniqueidentifier Oid PK
        nvarchar ID "1..6"
        nvarchar Title "Sharing..Six Bed"
    }

    UMR_RESERVATION {
        uniqueidentifier Oid PK
        nvarchar ReservationNo UK "UR-100290"
        datetime ReservationDate
        uniqueidentifier GroupOid FK
        uniqueidentifier PackageOid FK
        uniqueidentifier CustomerOid FK
        uniqueidentifier RoomTypeOid FK
        nvarchar FamilyHead
        int PAX
        money TotalAmount
        money Margin
        money PackageDiscount
        nvarchar ServiceProviderReservationNo
        nvarchar Notes
        nvarchar Status "Pending / Approved / Rejected"
    }

    UMR_MUTAMER {
        uniqueidentifier Oid PK
        uniqueidentifier ReservationOid FK
        nvarchar PassportNo
        nvarchar FirstName
        nvarchar FamilyName
        nvarchar Gender
        datetime DOB
        datetime IssueDate
        datetime ExpiryDate
        bit ChildWithoutBed
        bit AdditionalBaggage
        nvarchar PNR
        nvarchar TicketNo
    }

    TIK_GROUP {
        uniqueidentifier Oid PK
        nvarchar GroupNo UK
        nvarchar GroupTitle
        uniqueidentifier AirlineOid FK
        nvarchar SectorRoute
        datetime GroupDepartureDate
        int Days
        money AdultFare
        bit FareOnCall
        nvarchar CurrencyId
        int AvailableSeats
    }

    TIK_GROUP_SEGMENT {
        uniqueidentifier Oid PK
        uniqueidentifier GroupOid FK
        nvarchar FlightNo
        nvarchar SectorTitle
        datetime DepartureDate
        nvarchar DepartureTime
        datetime ArrivalDate
        nvarchar ArrivalTime
        nvarchar Baggage
    }

    TIK_RESERVATION {
        uniqueidentifier Oid PK
        nvarchar ReservationNo UK
        uniqueidentifier GroupOid FK
        uniqueidentifier CustomerOid FK
        nvarchar FamilyHead
        int Adults
        int Childs
        int Infants
        int TotalPAX
        money TotalFare
        nvarchar Status
    }

    TIK_PAX {
        uniqueidentifier Oid PK
        uniqueidentifier ReservationOid FK
        int PAX "1=Adult 2=Child 3=Infant"
        nvarchar SurName
        nvarchar GivenName
        nvarchar PassportNo
        datetime DOB
        datetime ExpiryDate
        money NetFare
        money NetCost
        nvarchar TicketNo
    }

    UMR_API_PARTNER {
        uniqueidentifier Oid PK
        nvarchar EndPoint
        uniqueidentifier CustomerOid
        nvarchar Token
        money Margin
        nvarchar SupplierCode
        uniqueidentifier SupplierOid
    }

    TIK_API_PARTNER {
        uniqueidentifier Oid PK
        nvarchar EndPoint
        nvarchar ServiceProvider
        uniqueidentifier CustomerOid
        nvarchar Token
    }

    BOOKING {
        uniqueidentifier Oid PK
        nvarchar BookingNo
        uniqueidentifier CustomerOid FK
        uniqueidentifier PackageOid FK
        datetime BookingDate
        nvarchar Status "Draft / Final / Void"
    }

    VOUCHER {
        uniqueidentifier Oid PK
        nvarchar VoucherNo
        uniqueidentifier BookingOid FK
        uniqueidentifier CustomerOid FK
        uniqueidentifier IATAOid FK
        nvarchar BRN
        nvarchar Status "Draft / Final / Un-Approved / Approved / Pending / Void"
    }

    IATA_SHIRKA {
        uniqueidentifier Oid PK
        nvarchar Name
        bit IsDefault
    }

    PACKAGE_TIER {
        uniqueidentifier Oid PK
        nvarchar Title "Star / ECONOMY / Standard / GROUP PACKAGE"
    }

    TRANSPORTER {
        uniqueidentifier Oid PK
        nvarchar Name
    }

    AIRLINE {
        uniqueidentifier Oid PK
        nvarchar AirlineID "SV / 9P"
        nvarchar Name
    }

    AIRPORT {
        uniqueidentifier Oid PK
        nvarchar Code "LHE / ISB / KHI / MUX / JED"
    }

    LEDGER_ENTRY {
        uniqueidentifier Oid PK
        nvarchar AccountCode
        nvarchar Currency "SAR / PKR"
        datetime TranDate
        nvarchar TranNo
        money Debit
        money Credit
    }
```

---

## 2. Primary Key & Human-Readable Code Formats

| Entity | Primary Key | Human Code Format | Verified Live Example |
|---|---|---|---|
| **Umrah Group (Flight Batch)** | `GroupOid` (UUID v4) | `UG-######` | `UG-101084` (`89082552-6888-41c8-91c5-026e5d66f5cc`) |
| **Umrah Package (Hotel Tier)** | `Oid` / `PackageOid` (UUID v4) | `UP-######` | `UP-101532` (`fc746d1a-68cd-4c4a-aece-865beaa656f5`) |
| **Umrah Reservation** | `Oid` (UUID v4) | `UR-######` | `UR-100290` (from Register success template) |
| **Ticket Group** | `GroupOid` / `Oid` (UUID v4) | `GroupNo` | `TG-...` / airline batch code |
| **Customer / Agency** | `CustomerOid` (UUID v4) | `####-XXX` + `AccountCode` | `<REDACTED_CUSTOMER_OID>` / `<REDACTED_ACCOUNT_CODE>` |
| **Hotel / Airline / Airport** | `Oid` (UUID v4) | `AirlineID` (`SV`, `9P`), IATA (`LHE`, `JED`) | `SV` (`eec1576d-ec41-47ff-b306-13a30d54f959`) |

---

## 3. Exact Verified Master Lookup GUIDs & Enums

### 3.1 Room Types (`GET /UMR/GetRoomTypes`)
| `ID` | `Title` | `Oid` (GUID) | In `UmrGroupViewDto`? |
|---|---|---|---|
| `1` | `Sharing` | `e2d35e11-2e44-431b-9606-3937e41305b4` | Yes (`Sharing`) |
| `2` | `Double Bed` | `638835bf-c560-4d82-aecb-8fe4d09ce899` | Yes (`DoubleRoom`) |
| `3` | `Triple Bed` | `6c747e58-4ff5-4bc2-8c7a-d21ff4f5a2bd` | Yes (`TripleRoom`) |
| `4` | `Quad Bed` | `bc68f0f6-10b5-4a9d-9e5a-488d36631137` | Yes (`QuadRoom`) |
| `5` | `Quint Bed` | `65912ce2-4c92-4581-b661-7c1f98ab3e1e` | No (Calculator/Voucher only) |
| `6` | `Six Bed` | `cfb23725-96f8-4a8d-aac1-b10262f64cf9` | No (Calculator/Voucher only) |

### 3.2 Package Tiers (`PackageCalculator.aspx` & `AccomodationVoucher.aspx`)
- `Star`: `2d5e2ecd-400e-41f4-899b-1a993efb8a21`
- `ECONOMY`: `5f8dc8b2-7fcd-4887-b8ef-584ccd7a42b5`
- `Standard`: `d551ae02-6078-4b11-a7a4-591e5d732f9b`
- `GROUP PACKAGE`: `52e479db-fc12-477a-ac6e-90bc91dd173e`

### 3.3 Room Views, Meal Plans, Gender & Mahram Lookups (`AccomodationVoucher.aspx` & `NewQuickBooking.aspx`)
- **Room Views (`0..8`)**: `0=No View`, `1=City View`, `2=Haram View`, `3=Kaaba View`, `4=Partial Haram View`, `5=Partial Kaaba View` *(note: omitted in `ddlView3..6`!)*, `6=Classic City View`, `7=Superior City View`, `8=Partial Haram Plaza View`.
- **Meal Plans (`0..5`)**: `0=R/O` (Room Only), `1=B.B` (Bed & Breakfast), `2=H.B` (Half Board), `3=F.B` (Full Board), `4=Sahoor`, `5=Iftar`.
- **Mutamer Gender GUIDs**: `Male = 0FD93307-350A-45A3-8A21-76F5872738CA`, `Female = BDF3AAC9-FFBD-4718-8D6F-B49FBA84073C`.
- **Full Master Reference Tables (100% Verbatim GUID Dumps)**: See **[09-master-reference-catalogs.md](./09-master-reference-catalogs.md)** (all 16 Shirkas, 13 Saudi Visa Companies, 47+14 Transport Routes, 15+1 Vehicle Classes, 6 KSA Fleet Vendors, 95 Makkah + 94 Madinah + 138 KSA Report Hotels, 125 Airlines, 70 Airports, and 17 Mahram Relations) and **[10-umrah-feed-data-dictionary-and-diff.md](./10-umrah-feed-data-dictionary-and-diff.md)** (all 67 `UmrGroupViewDto` columns).

### 3.4 Status Lifecycles
- **CRM Booking Status**: `Draft` -> `Final` -> (`Void`)
- **CRM Voucher Status**: `Draft` -> `Pending` / `Un-Aproved` -> `Approved` -> `Final` -> (`Void`) -> `SendToUO` (MOFA) -> `UpdateBRN`
- **Group Reservation Status**: `Submitted` ("for Head Office review") -> `Confirmed` (unlocks `PrintTicket.aspx` / `PrintInvoice.aspx` / `TikPrint.aspx`) -> `Cancelled` / `Expired`
- **Ticket Passenger Type Enum (`PAX`)**: `1 = Adult`, `2 = Child`, `3 = Infant`
