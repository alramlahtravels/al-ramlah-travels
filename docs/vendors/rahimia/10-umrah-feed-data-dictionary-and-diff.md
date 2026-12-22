# 10 — Exhaustive 305-Row Umrah Feed Data Dictionary, Distributions & MVC-vs-WebAPI Diff

> **Datasets Analyzed**:
> - **MVC Authenticated Feed (`GET /UMR/GetUmrGroupViewData`)**: `548,548` bytes · **305 rows** · **61 properties per object** (`System.Web.Script.Serialization.JavaScriptSerializer`)
> - **Web API 2 Feed (`GET /api/UmrGroupView`)**: `586,368` bytes · **305 rows** · **67 properties per object** (`Newtonsoft.Json`)
> - **Point-in-Time Drift Check (Pass 1 vs Pass 2)**: Added rows: **0** · Removed rows: **0** · Modified rows: **1** (UP-101527: ReservedSeats: 4 -> 13; AvailableSeats: 21 -> 12).

---

## 1. Exact Structural & Wire-Format Diff: `/UMR/GetUmrGroupViewData` vs `/api/UmrGroupView`

| Comparison Dimension | `GET /UMR/GetUmrGroupViewData` (MVC 5.3) | `GET /api/UmrGroupView` (Web API 2) | Exact Mathematical Verification |
|---|---|---|---|
| **Authentication Gate** | **Required** (`302` -> `/CRM/Login.aspx` when unauth) | **NONE** (`200 OK` full dump without cookies — `SEC-02`) | Verified live in zero-cookie Chromium context |
| **Payload Size** | `548,548` bytes | `586,368` bytes (`+37,820` bytes) | Extra size comes from 6 extra keys + `.0000` money decimals |
| **Row Count & Ordering** | `305` rows | `305` rows | **`305 / 305`** rows appear in identical index order and identical `Oid` set |
| **Property Count** | **61** properties | **67** properties | `61` shared + `6` Web API-only + `0` MVC-only |
| **Web API-Only Fields (6)** | *(Absent)* | `EndPoint`, `Margin`, `Supplier`, `DomainToken`, `CustomerOid`, `PackageOid` | First 5 are `null` on `305/305` rows; `PackageOid === Oid` on **`305/305`** rows |
| **Date Serialization (5 fields)** | Microsoft AJAX `"/Date(1803495600000)/"` | Local ISO-8601 `"2027-02-25T00:00:00"` | **`1525 / 1525` (100%)** match `new Date(epochMs + 5h).toISOString().slice(0,19)` (proving server clock is **PKT `UTC+5`**!) |
| **Money / Coordinate Tokens** | Integer JSON tokens (`301999`, `0`) | Raw SQL `money`/`decimal` tokens (`301999.0000`, `0.00`) | 4-dec money verified (`true`), 2-dec lat/lng verified (`true`); **`0` numeric/string value mismatches** across all 18605 cells! |

---

## 2. Complete 67-Property Field-by-Field Data Dictionary

Every property across `UmrGroupViewDto` is cataloged below in Web API declaration order:

| # | Property Name | In MVC (61)? | In WebAPI (67)? | JS Type | Inferred SQL / XPO Type | `null` | `""` (Empty) | `0` / `false` | Distinct | Sample / Range / Forensic Notes |
|---:|---|---|---|---|---|---:|---:|---:|---:|---|
| 1 | `Oid` | Yes | Yes | `string` | `uniqueidentifier (PK)` | 0 | 0 | 0 | **305** | e.g. `fc746d1a-68cd-4c4a-aece-865beaa656f5` (+304 more) |
| 2 | `GroupOid` | Yes | Yes | `string` | `uniqueidentifier (FK)` | 0 | 0 | 0 | **108** | e.g. `89082552-6888-41c8-91c5-026e5d66f5cc` (+107 more) |
| 3 | `EndPoint` | **No** | Yes | `null` | `nvarchar` | 305 | 0 | 0 | **1** | Federation metadata (`null` on all 305 local rows) |
| 4 | `Margin` | **No** | Yes | `null` | `money NULL` | 305 | 0 | 0 | **1** | Federation metadata (`null` on all 305 local rows) |
| 5 | `Supplier` | **No** | Yes | `null` | `nvarchar` | 305 | 0 | 0 | **1** | Federation metadata (`null` on all 305 local rows) |
| 6 | `DomainToken` | **No** | Yes | `null` | `nvarchar` | 305 | 0 | 0 | **1** | Federation metadata (`null` on all 305 local rows) |
| 7 | `CustomerOid` | **No** | Yes | `null` | `uniqueidentifier NULL` | 305 | 0 | 0 | **1** | Federation metadata (`null` on all 305 local rows) |
| 8 | `GroupTitle` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **108** | e.g. `PKG#973 25FEB LHE  JED (9P)` (+107 more) |
| 9 | `TermsAndConditions` | Yes | Yes | `string` | `nvarchar` | 0 | 305 | 0 | **1** | Always empty string `""` across all 305 rows |
| 10 | `ShortDescription` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **108** | e.g. `PKG#973 25FEB LHE  JED (9P)` (+107 more) |
| 11 | `DisplayOrderGroup` | Yes | Yes | `number` | `int` | 0 | 0 | 254 | **3** | Range `0..10` |
| 12 | `Active` | Yes | Yes | `boolean` | `bit` | 0 | 0 | 0 | **1** | `true`: 305, `false`: 0 |
| 13 | `MakkahHotel` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **6** | e.g. `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` (+5 more) |
| 14 | `MakkahHotelOid` | Yes | Yes | `string` | `uniqueidentifier (FK)` | 0 | 0 | 0 | **6** | e.g. `ac8c3b8f-b860-4654-b192-feb8078d1860` (+5 more) |
| 15 | `MakkahHotelDistance` | Yes | Yes | `string` | `nvarchar` | 0 | 305 | 0 | **1** | Always empty string `""` across all 305 rows |
| 16 | `MedinahHotel` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **6** | e.g. `MANAZIL AL MARJHAAN AL MADINA (1000 ME` (+5 more) |
| 17 | `MedinahHotelOid` | Yes | Yes | `string` | `uniqueidentifier (FK)` | 0 | 0 | 0 | **6** | e.g. `9e615e4f-b814-4f6b-bcb6-3fdb7382367d` (+5 more) |
| 18 | `MedinahHotelDistance` | Yes | Yes | `string` | `nvarchar` | 0 | 305 | 0 | **1** | Always empty string `""` across all 305 rows |
| 19 | `BookingStartDate` | Yes | Yes | `string` | `datetime (PKT local)` | 0 | 0 | 0 | **13** | `2026-11-14` .. `2026-12-15` |
| 20 | `GroupCode` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **108** | e.g. `UG-101084` (+107 more) |
| 21 | `BookingEndDate` | Yes | Yes | `string` | `datetime (PKT local)` | 0 | 0 | 0 | **51** | `2026-12-24` .. `2027-02-27` |
| 22 | `Airline` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **2** | `9P-FLY-JINNAH`, `SV-Saudi Arabian Airlines` |
| 23 | `MakkahNights` | Yes | Yes | `number` | `int` | 0 | 0 | 0 | **5** | Range `6..13` |
| 24 | `MedinahNights` | Yes | Yes | `number` | `int` | 0 | 0 | 0 | **2** | Range `6..8` |
| 25 | `TravelDate` | Yes | Yes | `string` | `datetime (PKT local)` | 0 | 0 | 0 | **48** | `2026-12-25` .. `2027-02-27` |
| 26 | `TravelDateString` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **48** | e.g. `25 Feb` (+47 more) |
| 27 | `TotalSeats` | Yes | Yes | `number` | `int` | 0 | 0 | 0 | **11** | Range `15..51` |
| 28 | `ReservedSeats` | Yes | Yes | `number` | `int` | 0 | 0 | 128 | **22** | Range `0..27` |
| 29 | `AvailableSeats` | Yes | Yes | `number` | `int` | 0 | 0 | 0 | **34** | Range `1..50` |
| 30 | `DoubleRoom` | Yes | Yes | `number` | `money (4-dec in WebAPI)` | 0 | 0 | 0 | **103** | Pos range `275,999..559,999` PKR |
| 31 | `TripleRoom` | Yes | Yes | `number` | `money (4-dec in WebAPI)` | 0 | 0 | 0 | **102** | Pos range `254,999..462,999` PKR |
| 32 | `QuadRoom` | Yes | Yes | `number` | `money (4-dec in WebAPI)` | 0 | 0 | 0 | **82** | Pos range `244,999..413,999` PKR |
| 33 | `Sharing` | Yes | Yes | `number` | `money (4-dec in WebAPI)` | 0 | 0 | 1 | **77** | Pos range `239,999..384,999` PKR |
| 34 | `SectorFrom` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **4** | `LHE`, `ISB`, `KHI`, `MUX` |
| 35 | `SectorTo` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **1** | `JED` |
| 36 | `AirlineOid` | Yes | Yes | `string` | `uniqueidentifier (FK)` | 0 | 0 | 0 | **2** | `2a715dfb-74f5-4182-8af6-254159deda7e`, `eec1576d-ec41-47ff-b306-13a30d54f959` |
| 37 | `SectorFromOid` | Yes | Yes | `string` | `uniqueidentifier (FK)` | 0 | 0 | 0 | **4** | `2171e2a9-3f33-49c8-a4cb-07e4aa160eed`, `c1f7e1ac-afce-483a-8947-859a9a782c41`, `59bfc750-b3cf-460e-9e86-c9e8bebb7be1`, `2f8afcc8-8628-4461-a947-e39e975e581d` |
| 38 | `SectorToOid` | Yes | Yes | `string` | `uniqueidentifier (FK)` | 0 | 0 | 0 | **1** | `29453879-614f-4ab3-b7f8-620459693220` |
| 39 | `Nights` | Yes | Yes | `number` | `int` | 0 | 0 | 0 | **4** | Range `14..21` |
| 40 | `PackageOid` | **No** | Yes | `string` | `uniqueidentifier (Alias=Oid)` | 0 | 0 | 0 | **305** | Duplicate alias of `Oid` (305/305 identical) |
| 41 | `AirlineID` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **2** | `9P`, `SV` |
| 42 | `CurrencyId` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **1** | `PKR` |
| 43 | `DisplayOrderPackage` | Yes | Yes | `number` | `int` | 0 | 0 | 0 | **1** | Range `1..1` |
| 44 | `PackageCode` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **305** | e.g. `UP-101532` (+304 more) |
| 45 | `DisableForCustomer` | Yes | Yes | `boolean` | `bit` | 0 | 0 | 305 | **1** | `true`: 0, `false`: 305 |
| 46 | `Latitude` | Yes | Yes | `number` | `decimal(9,2)` | 1 | 0 | 304 | **2** | Range `0..0` |
| 47 | `Longitude` | Yes | Yes | `number` | `decimal(9,2)` | 1 | 0 | 304 | **2** | Range `0..0` |
| 48 | `MakkahHotelThumbnail` | Yes | Yes | `string` | `nvarchar` | 0 | 305 | 0 | **1** | Always empty string `""` across all 305 rows |
| 49 | `MedinahHotelThumbnail` | Yes | Yes | `string` | `nvarchar` | 0 | 305 | 0 | **1** | Always empty string `""` across all 305 rows |
| 50 | `DepartureDate` | Yes | Yes | `string` | `datetime (PKT local)` | 0 | 0 | 0 | **48** | `2026-12-25` .. `2027-02-27` |
| 51 | `DepartureDateString` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **48** | e.g. `25 Feb` (+47 more) |
| 52 | `DepartureFligntNo` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **9** | e.g. `586` (+8 more) *(sic: `Flignt` typo)* |
| 53 | `DepartureSectorFrom` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **4** | `LHE`, `ISB`, `KHI`, `MUX` |
| 54 | `DepartureSectorTo` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **1** | `JED` |
| 55 | `DepartureETD` | Yes | Yes | `number` | `int (seconds from 00:00)` | 0 | 0 | 0 | **10** | Range `5700..65400` (`01:35..18:10`) |
| 56 | `DepartureETA` | Yes | Yes | `number` | `int (seconds from 00:00)` | 0 | 0 | 0 | **10** | Range `18900..78600` (`05:15..21:50`) |
| 57 | `ArrivalDate` | Yes | Yes | `string` | `datetime (PKT local)` | 0 | 0 | 0 | **51** | `2027-01-14` .. `2027-03-22` |
| 58 | `ArrivalDateString` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **51** | e.g. `16 Mar` (+50 more) |
| 59 | `ArrivalFligntNo` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **9** | e.g. `587` (+8 more) *(sic: `Flignt` typo)* |
| 60 | `ArrivalSectorFrom` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **1** | `JED` |
| 61 | `ArrivalSectorTo` | Yes | Yes | `string` | `nvarchar` | 0 | 0 | 0 | **4** | `LHE`, `ISB`, `KHI`, `MUX` |
| 62 | `ArrivalETA` | Yes | Yes | `number` | `int (seconds from 00:00)` | 0 | 0 | 0 | **12** | Range `3000..86100` (`00:50..23:55`) |
| 63 | `ArrivalETD` | Yes | Yes | `number` | `int (seconds from 00:00)` | 0 | 0 | 0 | **11** | Range `5700..81900` (`01:35..22:45`) |
| 64 | `InfantPrice` | Yes | Yes | `number` | `money (4-dec in WebAPI)` | 0 | 0 | 305 | **1** | Range `0..0` |
| 65 | `ChildWithoutBed` | Yes | Yes | `number` | `money (4-dec in WebAPI)` | 0 | 0 | 305 | **1** | Range `0..0` |
| 66 | `DepartureBaggage` | Yes | Yes | `string` | `nvarchar` | 0 | 299 | 0 | **3** | `20 KG`, `20KG` |
| 67 | `ArrivalBaggage` | Yes | Yes | `string` | `nvarchar` | 0 | 299 | 0 | **3** | `30 KG`, `30KG` |

---

## 3. Complete Distinct Value Distributions

### 3.1 All 12 Active Hotels (Exact `Oid`s, Coordinates, Gallery Probes, Distances, Nights & Price Ranges)

- **Coordinates (`Latitude` / `Longitude`)**: **`0` (`0.00`) on `304 / 305` rows** and **`null` on `1 / 305` row** (`UP-101365` — `VOCO HOTEL` + `NUSK AL MADINAH`). **Zero (`0 / 305`) rows carry real geographic coordinates.**
- **Distances & Thumbnails**: `MakkahHotelDistance = ""`, `MedinahHotelDistance = ""`, `MakkahHotelThumbnail = ""`, `MedinahHotelThumbnail = ""` on **305 / 305 rows (100%)**.
- **Hotel Gallery Endpoint (`GET /UMR/GetHotelPictures?hotelOid={Oid}`)**: Probed live across **all 12 / 12 distinct `HotelOid`s** (`6 Makkah` + `6 Madinah`); **12 / 12 returned `200 OK []` (2 bytes)**.

| City | `HotelOid` (GUID) | Verbatim Hotel String | Pkgs | Flight Groups | Nights Observed | Sharing Min–Max (PKR) | Quad Min–Max (PKR) | Double Min–Max (PKR) |
|---|---|---|---:|---:|---|---|---|---|
| Madinah | `9e615e4f-b814-4f6b-bcb6-3fdb7382367d` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` | **120** | 74 | `6, 8` | 239,999–336,999 | 244,999–353,999 | 275,999–438,999 |
| Madinah | `6c3f5f3e-0e45-4ceb-8309-18e8d9ecd05e` | `DIYAR SAFA MADINA (700-750 METER)` | **106** | 62 | `6, 8` | 288,999–384,999 | 298,999–413,999 | 349,999–559,999 |
| Madinah | `6ab77b72-c85f-4e13-b3d3-ce29237e34de` | `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` | **72** | 63 | `6, 8` | 273,999–360,999 | 283,999–384,999 | 314,999–500,999 |
| Madinah | `e5c66db1-e42f-42aa-aa3b-a0f08c76a1eb` | `ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)` | **4** | 4 | `6, 8` | 303,999–346,999 | 327,999–370,999 | 418,999–487,999 |
| Madinah | `be851f6d-27c9-4c90-839c-da4361c79d8c` | `ALKERAM ALJADID / ALKIRAM ALFIDI (350-400 METER)` | **2** | 2 | `6, 8` | 325,999–337,999 | 343,999–354,999 | 433,999–441,999 |
| Madinah | `eadb5dfd-7c61-4e22-835c-fa85cb6cc6fc` | `NUSK AL MADINAH` | **1** | 1 | `6` | `0` (Disabled) | 349,999–349,999 | 439,999–439,999 |
| Makkah | `819d4712-1fb3-4e6e-84ec-a58b2a188bd9` | `EMAAR AL KHAIR GOLDEN HOTEL MAKKAH (800 METER)` | **108** | 62 | `8, 11, 12` | 273,999–384,999 | 289,999–413,999 | 351,999–559,999 |
| Makkah | `3c5c0bf9-1aea-4eb2-9e94-28efe1be9d6b` | `ANWAR AL RAYAN MAKKAH (1200 METER)` | **104** | 60 | `6, 8, 11, 12` | 280,999–336,999 | 287,999–353,999 | 321,999–438,999 |
| Makkah | `ac8c3b8f-b860-4654-b192-feb8078d1860` | `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` | **61** | 61 | `8, 11, 12, 13` | 239,999–318,999 | 244,999–332,999 | 275,999–410,999 |
| Makkah | `f9001585-8d40-476a-a3c6-7fe78c1d1f7d` | `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)` | **27** | 27 | `8, 11, 12` | 309,999–360,999 | 323,999–384,999 | 393,999–500,999 |
| Makkah | `f636243f-9fea-4213-be56-33aa1672806b` | `MATHAR AL JEWAR MAKKAH (500-550 METER)` | **4** | 4 | `8, 12` | 303,999–346,999 | 327,999–370,999 | 418,999–487,999 |
| Makkah | `17d9e365-ee76-4083-83ab-37fe9944eaad` | `VOCO HOTEL` | **1** | 1 | `8` | `0` (Disabled) | 349,999–349,999 | 439,999–439,999 |

### 3.2 Airlines & Airport / Sector GUIDs in the 305 Feed

| Entity Type | Code | Display Name / Role | XPO `Oid` (GUID) | Package Rows | Flight Groups |
|---|---|---|---|---:|---:|
| **Airline** | `9P` | `9P-FLY-JINNAH` | `2a715dfb-74f5-4182-8af6-254159deda7e` | **81** | **33** |
| **Airline** | `SV` | `SV-Saudi Arabian Airlines` | `eec1576d-ec41-47ff-b306-13a30d54f959` | **224** | **75** |
| **Airport (SectorFrom)** | `LHE` | `LHE` Gateway | `2171e2a9-3f33-49c8-a4cb-07e4aa160eed` | **260** | **98** |
| **Airport (SectorTo)** | `JED` | `JED` Gateway | `29453879-614f-4ab3-b7f8-620459693220` | **305** | **108** |
| **Airport (SectorFrom)** | `ISB` | `ISB` Gateway | `c1f7e1ac-afce-483a-8947-859a9a782c41` | **35** | **7** |
| **Airport (SectorFrom)** | `KHI` | `KHI` Gateway | `59bfc750-b3cf-460e-9e86-c9e8bebb7be1` | **4** | **2** |
| **Airport (SectorFrom)** | `MUX` | `MUX` Gateway | `2f8afcc8-8628-4461-a947-e39e975e581d` | **6** | **1** |

**Exact Outbound/Return Sector Combinations Across All 305 Rows**:
- `LHE->JED | Out:LHE->JED | Ret:JED->LHE`: **260 package rows**
- `ISB->JED | Out:ISB->JED | Ret:JED->ISB`: **35 package rows**
- `KHI->JED | Out:KHI->JED | Ret:JED->KHI`: **4 package rows**
- `MUX->JED | Out:MUX->JED | Ret:JED->MUX`: **6 package rows**

### 3.3 All 23 Distinct Flight Number & ETD/ETA Schedule Patterns

| # | Carrier | Outbound Sector & Flight | Outbound ETD -> ETA (Raw Sec) | Return Sector & Flight | Return ETD -> ETA (Raw Sec) | Next-Day Return Arrival? | Flight Groups | Pkg Rows | Baggage Populated? |
|---:|---|---|---|---|---|---|---:|---:|---|
| 1 | `9P` | `LHE-JED` · `9P-586` | `17:30 -> 21:45` (`63000 -> 78300`) | `JED-LHE` · `9P-587` | `22:45 -> 05:35` (`81900 -> 20100`) | **Yes (+1d)** | **33** | **81** | `Dep:20 KG\|Arr:30 KG; Dep:20KG\|Arr:30KG` |
| 2 | `SV` | `LHE-JED` · `SV-739` | `01:35 -> 05:15` (`5700 -> 18900`) | `JED-LHE` · `SV-734` | `03:05 -> 09:45` (`11100 -> 35100`) | Same day | **17** | **46** | No (`""`) |
| 3 | `SV` | `LHE-JED` · `SV-735` | `11:25 -> 15:05` (`41100 -> 54300`) | `JED-LHE` · `SV-738` | `17:15 -> 23:55` (`62100 -> 86100`) | Same day | **17** | **43** | No (`""`) |
| 4 | `SV` | `LHE-JED` · `SV-739` | `01:35 -> 15:05` (`5700 -> 54300`) | `JED-LHE` · `SV-734` | `03:05 -> 09:45` (`11100 -> 35100`) | Same day | **4** | **18** | No (`""`) |
| 5 | `SV` | `LHE-JED` · `SV-733` | `18:10 -> 21:50` (`65400 -> 78600`) | `JED-LHE` · `SV-732` | `09:50 -> 16:30` (`35400 -> 59400`) | Same day | **9** | **18** | No (`""`) |
| 6 | `SV` | `ISB-JED` · `SV-723` | `10:30 -> 14:20` (`37800 -> 51600`) | `JED-ISB` · `SV-726` | `18:10 -> 00:50` (`65400 -> 3000`) | **Yes (+1d)** | **3** | **15** | No (`""`) |
| 7 | `SV` | `LHE-JED` · `SV-733` | `18:10 -> 21:50` (`65400 -> 78600`) | `JED-LHE` · `SV-738` | `17:15 -> 23:55` (`62100 -> 86100`) | Same day | **2** | **12** | No (`""`) |
| 8 | `SV` | `LHE-JED` · `SV-733` | `18:05 -> 21:45` (`65100 -> 78300`) | `JED-LHE` · `SV-732` | `09:50 -> 16:30` (`35400 -> 59400`) | Same day | **3** | **11** | No (`""`) |
| 9 | `SV` | `ISB-JED` · `SV-727` | `02:35 -> 06:15` (`9300 -> 22500`) | `JED-ISB` · `SV-722` | `01:55 -> 08:45` (`6900 -> 31500`) | Same day | **2** | **10** | No (`""`) |
| 10 | `SV` | `LHE-JED` · `SV-733` | `18:10 -> 21:50` (`65400 -> 78600`) | `JED-LHE` · `SV-734` | `03:05 -> 09:45` (`11100 -> 35100`) | Same day | **4** | **9** | No (`""`) |
| 11 | `SV` | `LHE-JED` · `SV-735` | `11:25 -> 15:05` (`41100 -> 54300`) | `JED-LHE` · `SV-734` | `03:05 -> 09:45` (`11100 -> 35100`) | Same day | **2** | **7** | No (`""`) |
| 12 | `SV` | `MUX-JED` · `SV-801` | `16:35 -> 19:55` (`59700 -> 71700`) | `JED-MUX` · `SV-800` | `08:35 -> 14:55` (`30900 -> 53700`) | Same day | **1** | **6** | No (`""`) |
| 13 | `SV` | `ISB-JED` · `SV-723` | `10:30 -> 14:20` (`37800 -> 51600`) | `JED-ISB` · `SV-728` | `09:25 -> 16:05` (`33900 -> 57900`) | Same day | **1** | **5** | No (`""`) |
| 14 | `SV` | `LHE-JED` · `SV-739` | `01:35 -> 15:05` (`5700 -> 54300`) | `JED-LHE` · `SV-738` | `17:15 -> 23:55` (`62100 -> 86100`) | Same day | **1** | **5** | No (`""`) |
| 15 | `SV` | `LHE-JED` · `SV-733` | `18:10 -> 21:45` (`65400 -> 78300`) | `JED-LHE` · `SV-732` | `09:50 -> 16:30` (`35400 -> 59400`) | Same day | **1** | **5** | No (`""`) |
| 16 | `SV` | `ISB-JED` · `SV-727` | `02:35 -> 06:15` (`9300 -> 22500`) | `JED-ISB` · `SV-722` | `01:35 -> 08:45` (`5700 -> 31500`) | Same day | **1** | **5** | No (`""`) |
| 17 | `SV` | `KHI-JED` · `SV-701` | `10:20 -> 12:45` (`37200 -> 45900`) | `JED-KHI` · `SV-704` | `19:30 -> 01:20` (`70200 -> 4800`) | **Yes (+1d)** | **1** | **2** | No (`""`) |
| 18 | `SV` | `KHI-JED` · `SV-705` | `03:05 -> 05:30` (`11100 -> 19800`) | `JED-KHI` · `SV-704` | `19:30 -> 01:20` (`70200 -> 4800`) | **Yes (+1d)** | **1** | **2** | No (`""`) |
| 19 | `SV` | `LHE-JED` · `SV-735` | `11:25 -> 15:05` (`41100 -> 54300`) | `JED-LHE` · `SV-738` | `17:15 -> 23:45` (`62100 -> 85500`) | Same day | **1** | **1** | No (`""`) |
| 20 | `SV` | `LHE-JED` · `SV-733` | `18:10 -> 21:50` (`65400 -> 78600`) | `JED-LHE` · `SV-734` | `03:05 -> 09:05` (`11100 -> 32700`) | Same day | **1** | **1** | No (`""`) |
| 21 | `SV` | `LHE-JED` · `SV-735` | `11:25 -> 15:05` (`41100 -> 54300`) | `JED-LHE` · `SV-732` | `09:45 -> 16:25` (`35100 -> 59100`) | Same day | **1** | **1** | No (`""`) |
| 22 | `SV` | `LHE-JED` · `SV-739` | `01:35 -> 15:15` (`5700 -> 54900`) | `JED-LHE` · `SV-732` | `09:50 -> 16:30` (`35400 -> 59400`) | Same day | **1** | **1** | No (`""`) |
| 23 | `SV` | `LHE-JED` · `SV-733` | `18:10 -> 21:45` (`65400 -> 78300`) | `JED-LHE` · `SV-734` | `03:05 -> 09:45` (`11100 -> 35100`) | Same day | **1** | **1** | No (`""`) |

### 3.4 All 6 Rows With Non-Empty `DepartureBaggage` / `ArrivalBaggage` (299 / 305 Are `""`)

| `PackageCode` | `GroupCode` | Carrier | `GroupTitle` | `DepartureBaggage` | `ArrivalBaggage` |
|---|---|---|---|---|---|
| `UP-101105` | `UG-100969` | `9P` | `PKG#891 08JAN LHE JED (9P)` | `20 KG` | `30 KG` |
| `UP-101103` | `UG-100969` | `9P` | `PKG#891 08JAN LHE JED (9P)` | `20 KG` | `30 KG` |
| `UP-101104` | `UG-100969` | `9P` | `PKG#891 08JAN LHE JED (9P)` | `20 KG` | `30 KG` |
| `UP-101106` | `UG-100969` | `9P` | `PKG#891 08JAN LHE JED (9P)` | `20 KG` | `30 KG` |
| `UP-101102` | `UG-100969` | `9P` | `PKG#891 08JAN LHE JED (9P)` | `20 KG` | `30 KG` |
| `UP-101551` | `UG-101093` | `9P` | `PKG#983 15JAN LHE JED (9P)` | `20KG` | `30KG` |

---

## 4. Pricing Tier Statistical Distribution & Charm-Ending Anomalies

### 4.1 Quartiles & Active Counts Across All 6 Price Columns (`PKR`)

| Tier Column | `> 0` Rows | `= 0` Rows | Min (`>0`) | P25 | Median (P50) | Mean (`>0`) | P75 | Max | Ends in `*999` | Ends in `*998` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `Sharing` | **304** | 1 | 239,999 | 291,999 | 305,999 | 307,394 | 317,999 | 384,999 | **304** | **0** |
| `QuadRoom` | **305** | 0 | 244,999 | 301,999 | 320,999 | 321,045 | 334,999 | 413,999 | **305** | **0** |
| `TripleRoom` | **305** | 0 | 254,999 | 317,999 | 343,999 | 343,074 | 360,999 | 462,999 | **294** | **11** |
| `DoubleRoom` | **305** | 0 | 275,999 | 350,999 | 390,999 | 388,127 | 413,999 | 559,999 | **305** | **0** |
| `ChildWithoutBed` | 0 | **305** | — | — | — | — | — | — | 0 | 0 |
| `InfantPrice` | 0 | **305** | — | — | — | — | — | — | 0 | 0 |

### 4.2 Complete List of Non-`*999` Price Rows (1 Zero-`Sharing` 5-Star Row + 11 `TripleRoom` `*998` Rows)

1. **Zero-`Sharing` 5-Star Row**: `UP-101365` (`UG-101035`, `VOCO HOTEL` + `NUSK AL MADINAH`, 14N `8M+6Md`) -> `Sharing = 0`, `QuadRoom = 349,999`, `TripleRoom = 379,999`, `DoubleRoom = 439,999`.
2. **All 11 Positive Non-`*999` Price Cells**:

| `PackageCode` | `GroupCode` | Tier | Exact Price (PKR) | Makkah Hotel | Madinah Hotel |
|---|---|---|---:|---|---|
| `UP-101583` | `UG-101119` | `TripleRoom` | **363,998** | `MATHAR AL JEWAR MAKKAH (500-550 METER)` | `ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)` |
| `UP-101586` | `UG-101122` | `TripleRoom` | **328,998** | `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` |
| `UP-101587` | `UG-101123` | `TripleRoom` | **396,998** | `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)` | `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` |
| `UP-101585` | `UG-101121` | `TripleRoom` | **358,998** | `ANWAR AL RAYAN MAKKAH (1200 METER)` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` |
| `UP-101584` | `UG-101120` | `TripleRoom` | **401,998** | `EMAAR AL KHAIR GOLDEN HOTEL MAKKAH (800 METER)` | `DIYAR SAFA MADINA (700-750 METER)` |
| `UP-101588` | `UG-101124` | `TripleRoom` | **358,998** | `ANWAR AL RAYAN MAKKAH (1200 METER)` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` |
| `UP-101591` | `UG-101127` | `TripleRoom` | **408,998** | `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)` | `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` |
| `UP-101576` | `UG-101112` | `TripleRoom` | **367,998** | `ANWAR AL RAYAN MAKKAH (1200 METER)` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` |
| `UP-101590` | `UG-101126` | `TripleRoom` | **422,998** | `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)` | `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` |
| `UP-101589` | `UG-101125` | `TripleRoom` | **338,998** | `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` |
| `UP-101582` | `UG-101118` | `TripleRoom` | **293,998** | `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` | `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` |

---

## 5. Titles, Descriptions, Seat Pools & Date-Integrity Anomalies

### 5.1 `GroupTitle` vs `ShortDescription` & `TermsAndConditions`
- `TermsAndConditions`: **Empty string `""` on 305 / 305 rows (100%)**.
- Time-Limit `(T.L)` Tagged Flight Groups (**12 groups**): `UG-101110 (PKG#994 26FEB LHE JED (T.L))`, `UG-101096 (PKG#986 01FEB LHE JED (T.L))`, `UG-100983 (PKG#897 15JAN LHE JED (T.L))`, `UG-101097 (PKG#987 03FEB LHE JED (T.L))`, `UG-101098 (PKG#988 05FEB LHE JED (T.L))`, `UG-100998 (PKG#931 19JAN LHE JED (T.L))`, `UG-101101 (PKG#991 12FEB LHE JED (T.L))`, `UG-101111 (PKG#995 27FEB LHE JED (T.L))`, `UG-101100 (PKG#990 10FEB LHE JED (T.L))`, `UG-101102 (PKG#992 15FEB LHE JED (T.L))`, `UG-101108 (PKG#993 18FEB LHE JED (T.L))`, `UG-101099 (PKG#989 08FEB LHE JED (T.L))`.
- `GroupTitle === ShortDescription` on **298 / 305 rows (97.7%)**. The **exact 7 rows** where `GroupTitle !== ShortDescription` are:

| `PackageCode` | `GroupCode` | `GroupTitle` | `ShortDescription` |
|---|---|---|---|
| `UP-101273` | `UG-101019` | `PKG#937 02JAN ISB JED (SV)` | `PKG#937 02JAN ISB JED` |
| `UP-101271` | `UG-101019` | `PKG#937 02JAN ISB JED (SV)` | `PKG#937 02JAN ISB JED` |
| `UP-101261` | `UG-101019` | `PKG#937 02JAN ISB JED (SV)` | `PKG#937 02JAN ISB JED` |
| `UP-101262` | `UG-101019` | `PKG#937 02JAN ISB JED (SV)` | `PKG#937 02JAN ISB JED` |
| `UP-101272` | `UG-101019` | `PKG#937 02JAN ISB JED (SV)` | `PKG#937 02JAN ISB JED` |
| `UP-101523` | `UG-101078` | `PKG#978 17JAN LHE JED (SV)` | `PKG#978 17JAN LHE JED (SV) ` |
| `UP-101563` | `UG-101099` | `PKG#989 08FEB LHE JED (T.L)` | `KG#989 08FEB LHE JED (T.L)` |

### 5.2 `Nights` vs `(ArrivalDate - DepartureDate)` Integrity Audit (Critical 48-Day Data Bug Discovered!)

Across all 305 rows:
- `TravelDate === DepartureDate`: **305 / 305 (100%)**
- `MakkahNights + MedinahNights === Nights`: **305 / 305 (100%)**
- `BookingEndDate === TravelDate`: **44 / 305** (remaining 261 rows close booking 1–15 days prior to `TravelDate`)
- `ArrivalDate - DepartureDate` span distribution:
  - `Nights=19 vs (ArrivalDate-DepartureDate)=19d`: **3 rows**
  - `Nights=20 vs (ArrivalDate-DepartureDate)=20d`: **248 rows**
  - `Nights=20 vs (ArrivalDate-DepartureDate)=19d`: **30 rows**
  - `Nights=14 vs (ArrivalDate-DepartureDate)=14d`: **16 rows**
  - `Nights=20 vs (ArrivalDate-DepartureDate)=48d`: **1 rows**
  - `Nights=19 vs (ArrivalDate-DepartureDate)=18d`: **6 rows**
  - `Nights=21 vs (ArrivalDate-DepartureDate)=21d`: **1 rows**

> [!WARNING]
> **Vendor Data-Entry Bug Detected in Live Feed (1 row(s))**: The following live row(s) have a return `ArrivalDate` inconsistent with `Nights` (e.g. wrong month entered on return flight leg!). Al Ramlah's sync adapter MUST cross-check `Math.abs((retDate - depDate) - Nights) <= 2` and flag/quarantine anomalous return dates for Staged Review!

| `PackageCode` | `GroupCode` | `GroupTitle` | `Nights` (`M+Md`) | `DepartureDate` | `ArrivalDate` | Calendar Span |
|---|---|---|---|---|---|---:|
| `UP-101570` | `UG-101106` | `PKG#998 02FEB LHE JED (SV)` | `20N` (`12+8`) | `2027-02-02` | `2027-03-22` | **48 days** |

### 5.3 Seat Capacity & Live Reservation Velocity (Across 108 Unique Flight Groups)

- **Aggregate Across 108 Unique `GroupOid`s**: `TotalSeats = 3,577` · `ReservedSeats = 440` · `AvailableSeats = 3137` (`TotalSeats - ReservedSeats === AvailableSeats` holds on **108 / 108** groups!).
- **Groups With Active Booked/Reserved Seats (`ReservedSeats > 0`: 51 / 108 groups)**:

| `GroupCode` | `GroupTitle` | Carrier | Departure Date | `TotalSeats` | `ReservedSeats` | `AvailableSeats` |
|---|---|---|---|---:|---:|---:|
| `UG-100985` | `PKG#905 02JAN LHE JED (SB)` | `SV` | `2027-01-02` | 50 | **27** | 23 |
| `UG-100963` | `PKG#885 05JAN LHE  JED (9P)` | `9P` | `2027-01-05` | 30 | **26** | 4 |
| `UG-101023` | `PKG#941 11JAN ISB JED` | `SV` | `2027-01-11` | 25 | **24** | 1 |
| `UG-101082` | `PKG#981 29JAN LHE JED (SV)` | `SV` | `2027-01-29` | 25 | **23** | 2 |
| `UG-101048` | `PKG#929 29JAN LHE  JED (9P)` | `9P` | `2027-01-29` | 30 | **20** | 10 |
| `UG-101096` | `PKG#986 01FEB LHE JED (T.L)` | `SV` | `2027-02-01` | 50 | **17** | 33 |
| `UG-100977` | `PKG#899 02JAN LHE JED (SV)` | `SV` | `2027-01-02` | 51 | **17** | 34 |
| `UG-101049` | `PKG#930 30JAN LHE  JED (9P)` | `9P` | `2027-01-30` | 20 | **17** | 3 |
| `UG-100987` | `PKG#907 06JAN LHE JED (SB)` | `SV` | `2027-01-06` | 21 | **16** | 5 |
| `UG-101077` | `PKG#976 04JAN LHE JED (SV)` | `SV` | `2027-01-04` | 20 | **16** | 4 |
| `UG-101079` | `PKG#977 13JAN LHE JED (SV)` | `SV` | `2027-01-13` | 25 | **15** | 10 |
| `UG-100971` | `PKG#893 11JAN LHE JED (9P)` | `9P` | `2027-01-11` | 25 | **13** | 12 |
| `UG-101081` | `PKG#980 25JAN LHE JED (SV)` | `SV` | `2027-01-25` | 25 | **13** | 12 |
| `UG-100989` | `PKG#909 08JAN LHE JED (SB)` | `SV` | `2027-01-08` | 50 | **12** | 38 |
| `UG-100974` | `PKG#890 16JAN LHE JED (SV)` | `SV` | `2027-01-16` | 30 | **11** | 19 |
| `UG-101021` | `PKG#939 05JAN ISB JED` | `SV` | `2027-01-05` | 30 | **10** | 20 |
| `UG-100908` | `PKG#832 25DEC KHI  JED (SV)` | `SV` | `2026-12-25` | 20 | **10** | 10 |
| `UG-100967` | `PKG#889 15JAN LHE JED (SV)` | `SV` | `2027-01-15` | 25 | **10** | 15 |
| `UG-101123` | `PKG#1013 05FEB LHE JED (SB)` | `SV` | `2027-02-05` | 40 | **9** | 31 |
| `UG-100978` | `PKG#900 04JAN LHE JED (SV)` | `SV` | `2027-01-04` | 50 | **9** | 41 |
| `UG-100980` | `PKG#902 09JAN LHE JED (SV)` | `SV` | `2027-01-09` | 30 | **8** | 22 |
| `UG-100910` | `PKG#833 31DEC KHI  JED (SV)` | `SV` | `2026-12-31` | 20 | **7** | 13 |
| `UG-100998` | `PKG#931 19JAN LHE JED (T.L)` | `SV` | `2027-01-19` | 50 | **7** | 43 |
| `UG-100986` | `PKG#906 04JAN LHE JED (SB)` | `SV` | `2027-01-04` | 50 | **7** | 43 |
| `UG-101035` | `PKG#932 21JAN LHE JED (SV)` | `SV` | `2027-01-21` | 50 | **7** | 43 |
| `UG-101075` | `PKG#968 18FEB LHE  JED (9P)` | `9P` | `2027-02-18` | 40 | **7** | 33 |
| `UG-100966` | `PKG#888 11JAN LHE JED (SV)` | `SV` | `2027-01-11` | 20 | **7** | 13 |
| `UG-101109` | `PKG#999 02FEB LHE JED (SV)` | `SV` | `2027-02-02` | 20 | **6** | 14 |
| `UG-100979` | `PKG#901 06JAN LHE JED (SV)` | `SV` | `2027-01-06` | 20 | **6** | 14 |
| `UG-101119` | `PKG#1009 19JAN LHE JED (SB)` | `SV` | `2027-01-19` | 21 | **6** | 15 |
| `UG-101074` | `PKG#967 16FEB LHE  JED (9P)` | `9P` | `2027-02-16` | 40 | **6** | 34 |
| `UG-101019` | `PKG#937 02JAN ISB JED (SV)` | `SV` | `2027-01-02` | 30 | **5** | 25 |
| `UG-101115` | `PKG#1002 14FEB LHE JED (SV)` | `SV` | `2027-02-14` | 25 | **5** | 20 |
| `UG-101053` | `PKG#947 25JAN ISB JED (SV)` | `SV` | `2027-01-25` | 25 | **4** | 21 |
| `UG-101073` | `PKG#966 15FEB LHE  JED (9P)` | `9P` | `2027-02-15` | 40 | **4** | 36 |
| `UG-100969` | `PKG#891 08JAN LHE JED (9P)` | `9P` | `2027-01-08` | 25 | **4** | 21 |
| `UG-101100` | `PKG#990 10FEB LHE JED (T.L)` | `SV` | `2027-02-10` | 50 | **4** | 46 |
| `UG-101112` | `PKG#1006 24FEB LHE JED (SV)` | `SV` | `2027-02-24` | 25 | **4** | 21 |
| `UG-100988` | `PKG#908 07JAN LHE JED (SB)` | `SV` | `2027-01-07` | 21 | **3** | 18 |
| `UG-101067` | `PKG#961 26FEB LHE JED (SV)` | `SV` | `2027-02-26` | 25 | **2** | 23 |
| `UG-101000` | `PKG#911 22JAN LHE JED (SB)` | `SV` | `2027-01-22` | 30 | **2** | 28 |
| `UG-101045` | `PKG#926 25JAN LHE  JED (9P)` | `9P` | `2027-01-25` | 25 | **2** | 23 |
| `UG-101101` | `PKG#991 12FEB LHE JED (T.L)` | `SV` | `2027-02-12` | 50 | **2** | 48 |
| `UG-100975` | `PKG#895 16JAN LHE JED (SV)` | `SV` | `2027-01-16` | 51 | **2** | 49 |
| `UG-100982` | `PKG#896 13JAN LHE JED (SV)` | `SV` | `2027-01-13` | 20 | **2** | 18 |
| `UG-101098` | `PKG#988 05FEB LHE JED (T.L)` | `SV` | `2027-02-05` | 50 | **1** | 49 |
| `UG-101042` | `PKG#923 21JAN LHE  JED (9P)` | `9P` | `2027-01-21` | 30 | **1** | 29 |
| `UG-101065` | `PKG#959 08FEB LHE JED (SV)` | `SV` | `2027-02-08` | 20 | **1** | 19 |
| `UG-101028` | `PKG#915 21JAN LHE JED (SV)` | `SV` | `2027-01-21` | 25 | **1** | 24 |
| `UG-101125` | `PKG#1015 10FEB LHE JED (SB)` | `SV` | `2027-02-10` | 50 | **1** | 49 |
| `UG-101095` | `PKG#960 13FEB LHE JED (SV)` | `SV` | `2027-02-13` | 25 | **1** | 24 |

### 5.4 `DisplayOrderGroup` & `DisplayOrderPackage` Distributions
- `DisplayOrderGroup`: Distinct values: `0` (254 rows), `1` (43 rows), `10` (8 rows).
- `DisplayOrderPackage`: Distinct values: `1` (305 rows).
