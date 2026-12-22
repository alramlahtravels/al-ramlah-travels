# 09 — Exhaustive Master Reference Catalogs & XPO Lookup GUIDs

> **Extraction Provenance**: Parsed 100% deterministically from the DevExpress `ASPxClientListBox` `itemsInfo` payloads and live JSON endpoints embedded in `AccomodationVoucher.aspx` (`1.34 MB`), `PackageCalculator.aspx` (`568.6 KB`), `Vouchers.aspx` (`267.3 KB`), `KSAReports.aspx` (`194.0 KB`), `MyAccount.aspx` (`127.8 KB`), `TransferMutamer2.aspx` (`112.0 KB`), `NewQuickBookingCB.aspx?QueryType=Relations`, and `/UMR/GetRoomTypes`. Every single record, integer enum, and XPO `Oid` GUID is preserved verbatim below with zero truncation.

---

## 1. Master Catalog Inventory Summary

| # | Reference Table | Source Control / Endpoint | Raw Dropdown Items | Distinct `Oid` / Keys | Notes |
|---:|---|---|---:|---:|---|
| 1 | **Saudi IATA / Shirka Contracts** | `AccomodationVoucher.aspx` -> `ddlIATA` | **16** | **16** | Combines PK IATA operator + Saudi UO Shirka |
| 2 | **Saudi Visa Companies (UOs)** | `Vouchers.aspx` & `KSAReports.aspx` -> `ddlVisaCompany` | **13** | **13** | Pure Saudi Umrah Operator (`UO`) entities |
| 3 | **Package Tiers** | `PackageCalculator.aspx` / `Vouchers.aspx` -> `ddlPackage` | **4** | **4** | `Star`, `ECONOMY`, `Standard`, `GROUP PACKAGE` |
| 4 | **Room Types** | `GET /UMR/GetRoomTypes` & `ddlRoomType` | **6** | **6** | `TransferMutamer2.aspx` exposes 5 (omits `Six Bed`) |
| 5 | **Room Views** | `AccomodationVoucher.aspx` -> `ddlView1..6` | **9** (`1..2`) / **8** (`3..6`) | **9** | Integer enum `0..8` (`ddlView3..6` omit `5=Partial Kaaba View`) |
| 6 | **Meal Plans** | `AccomodationVoucher.aspx` -> `ddlMealPlan1..6` | **6** | **6** | Integer enum `0..5` (`R/O` through `Iftar`) |
| 7 | **Calculator Transport Routes** | `PackageCalculator.aspx` -> `ddlTransportRoute1..4` | **47** | **47** | Full KSA intercity, airport & Ziyarat sector matrix |
| 8 | **Voucher Transport Routes** | `AccomodationVoucher.aspx` -> `ddlTransportRoute1..4` | **14** | **14** | 14/14 GUIDs are an exact subset of the 47 calculator routes |
| 9 | **Transport Vehicle Classes** | `PackageCalculator.aspx` -> `ddlTransportType1..4` | **15** | **15** | `AccomodationVoucher.aspx` exposes 1 (`Economy By Bus`, identical GUID to Calculator `#11`) |
| 10 | **KSA Ground Transporters** | `AccomodationVoucher.aspx` -> `ddlTransporter1..4` | **6** | **6** | Contracted Saudi bus/fleet companies |
| 11 | **Master Makkah Hotels** | `Vouchers.aspx` -> `ddlMakkahHotels` | **95** | **67** | Full CRM Makkah hotel master list |
| 12 | **Master Madinah Hotels** | `Vouchers.aspx` -> `ddlMadinahHotels` | **94** | **66** | Full CRM Madinah hotel master list |
| 13 | **KSA Report Hotels (Combined)** | `KSAReports.aspx` -> `ddlHotel` | **138** | **138** | Active voucher-linked Makkah + Madinah properties |
| 14 | **Master Airlines** | `AccomodationVoucher.aspx` -> `ddlDepPKFlt` / `ddlDepKSAFlt` | **125** | **125** | 125 distinct GUIDs (`44` populated IATA 2-letter codes + `81` rows with blank `""` text) |
| 15 | **Master Airports** | `AccomodationVoucher.aspx` -> `ddlDepPKFrom/To` & `KSAFrom/To` | **70** | **70** | 70 distinct GUIDs across 67 unique codes (`0` blank rows; `1` 2-letter carrier code `FZ` + duplicate `BGW`/`CGK`/`MAD` GUID pairs) |
| 16 | **Mahram / Family Relations** | `GET /CRM/TRV/NewQuickBookingCB.aspx?QueryType=Relations` | **17** | **17** | Includes `Women Group` & `Safe Companion` |
| 17 | **Mutamer Gender Lookup** | `NewQuickBooking.aspx` inline `MutGender` | **2** | **2** | Exact XPO `Gender` GUIDs for `Male` & `Female` |
| 18 | **CRM Branches, Report & Export Enums** | `Vouchers.aspx`, `KSAReports.aspx`, `MyAccount.aspx` | **25** | **25** | Branch (`1`), KSA reports (`6`), Cities (`2`), Transfers (`3`), Statuses (`3`), Export formats (`10`) |

---

## 2. Saudi IATA / Umrah Operator Shirkas (16) & Visa Companies (13)

### 2.1 `ddlIATA` — 16 IATA / Shirka Contracts (`AccomodationVoucher.aspx`)

| # | XPO `Oid` (GUID) | Raw `ddlIATA` Contract Name (50-Char Truncated in XPO Display) |
|---:|---|---|
| 1 | `b579a3b8-a4b0-46df-b3a6-04820b7413d6` | `LABBAIK LABBAIK TRAVEL AND TOURS SHIRKA ALMASAR AL` |
| 2 | `2038894f-9c49-4424-b783-0d78bd395f24` | `RE ENTRY SAFIRAN E ZAM ZAM SHIRKA BASMA EMAAR FOR` |
| 3 | `43889ddb-438b-46c3-985e-1216cd7a4215` | `Not Found IATA` |
| 4 | `f62febd7-7942-417e-833b-1368bfe3b211` | `IATA UMAIR TOURS SHIRKA WADIYAR AL MADINAH FOR UMR` |
| 5 | `9ea2b380-95ce-41ef-9fca-1bbce676bd8d` | `RE ENTRY RAHIMIA INTERNATIONAL TRAVEL TOURS PVT LT` |
| 6 | `38de2ebb-6331-4179-99d5-2d4c94110f5d` | `AL MUHAMMAD DIN TRAVELS SHIRKA WADYAR ALMADINAH CO` |
| 7 | `e1c1a7ac-49a2-4d34-8358-6bfdd565b9ab` | `ABC` |
| 8 | `b97f4d71-67aa-4736-8178-7f5c4ee27876` | `UMER QARTABA TRAVELS TRAVEL SHIRKA WADIYAR AL MADI` |
| 9 | `1f711363-5c7b-428d-a4af-8a19a83539aa` | `SIGNATURE ESCAPES PVT LTD SHIRKA ALMUWAHHIDIN ALDA` |
| 10 | `b502159b-430c-4e28-a49c-a1e4fdd7e5ee` | `ONLY TRANSPORT` |
| 11 | `f6b933b7-3c4a-407e-b708-afd037a52112` | `RAHIMIA INTERNATIONAL TRAVEL TOURS PVT LTD SADEEM` |
| 12 | `40fd8608-25eb-4317-ab6e-c9a0a0ea1a7d` | `IATA SUCHI INT SHIRKA SADEEM FOR UMRAH SERVICES` |
| 13 | `5f3532f2-6de1-48f5-b56c-ce502d647b1a` | `ONLY GROUP TICKET` |
| 14 | `041061ef-8be1-449c-839a-dd972e32d8aa` | `REAL BROTHERS TRAVEL AND TOURS PRIVATE LIMITED SHI` |
| 15 | `39ec8566-68c7-4977-8a2b-e36b37c7e25b` | `RE ENTRY UMER QARTABA TRAVELS TRAVEL SHIRKA WADIYA` |
| 16 | `fca90548-4052-42dc-8ef1-f3554a69eb01` | `SAFIRAN E ZAM ZAM SHIRKA BASMA EMAAR FOR UMRAH SER` |

### 2.2 `ddlVisaCompany` — 13 Saudi Umrah Operator (`UO`) Visa Companies (`Vouchers.aspx` & `KSAReports.aspx`)

| # | XPO `Oid` (GUID) | Saudi Visa Company (`UO`) Name |
|---:|---|---|
| 1 | `6f0df8d0-d3d6-4254-b697-2c9d85986a55` | `ALMASAR ALFONDOQI COMPANY LTD.` |
| 2 | `c8da2dc8-fe06-4794-9594-e0b33444ff43` | `ALMUWAHHIDIN ALDAWLIYAH LILKHADAMAT ALSIYAHIYAH CO` |
| 3 | `93c14194-a83d-4ef2-bf44-9a500960c990` | `BASMA EMAAR FOR UMRAH SERVICES` |
| 4 | `10527b20-4a84-4df2-be12-40faa7345af0` | `GROUP TICKET ONLY` |
| 5 | `aca91e6b-9917-400f-ad22-0761e85beeb9` | `Not Found` |
| 6 | `6fdbae10-7d74-428e-8943-6b0579000a56` | `PACKAGE ONLY` |
| 7 | `aae0b582-2596-4279-a381-dcfe5f97c876` | `RE ENTRY BASMA EMAAR FOR UMRAH SERVICES` |
| 8 | `341981ba-f76c-451e-b13a-11638fcfd1fe` | `RE ENTRY SADEEM COMPANY FOR UMRAH SERVICES` |
| 9 | `886268bd-232a-4204-a524-8ee8f6d816b4` | `RE ENTRY WADYAR ALMADINAH COMPANY FOR UMRAH SERVIC` |
| 10 | `f5d1bf62-54bc-4305-b1b8-41556fbb4571` | `SADEEM COMPANY FOR UMRAH SERVICES` |
| 11 | `ef27b5d2-059f-4356-a6a8-9c3399ca7ec8` | `STAR PACKAGE` |
| 12 | `87a4348a-7f03-4a0d-9bc3-d94643735d2e` | `TRANSPORT ONLY` |
| 13 | `0923e75d-f0dd-41eb-9e91-762ddd2f9cf5` | `WADYAR ALMADINAH COMPANY FOR UMRAH SERVICES` |

---

## 3. Package Tiers (4), Room Types (6), Room Views (9) & Meal Plans (6)

### 3.1 `ddlPackage` — 4 Package Tiers (`PackageCalculator.aspx`, `AccomodationVoucher.aspx`, `Vouchers.aspx`, `NewQuickBooking.aspx`)

| # | XPO `Oid` (GUID) | Tier Title | Default Selected on `PackageCalculator`? |
|---:|---|---|---|
| 1 | `2d5e2ecd-400e-41f4-899b-1a993efb8a21` | `Star` | No |
| 2 | `5f8dc8b2-7fcd-4887-b8ef-584ccd7a42b5` | `ECONOMY` | No |
| 3 | `d551ae02-6078-4b11-a7a4-591e5d732f9b` | `Standard` | **Yes** (`savedSelectedIndex: 2`) |
| 4 | `52e479db-fc12-477a-ac6e-90bc91dd173e` | `GROUP PACKAGE` | No |

### 3.2 `RoomType` — 6 Master Room Types (`GET /UMR/GetRoomTypes` & CRM Dropdowns)

| `ID` | Title | XPO `Oid` (GUID) | In `UmrGroupViewDto`? | In `TransferMutamer2.aspx`? |
|---:|---|---|---|---|
| `1` | `Sharing` | `e2d35e11-2e44-431b-9606-3937e41305b4` | **Yes** | Yes |
| `2` | `Double Bed` | `638835bf-c560-4d82-aecb-8fe4d09ce899` | **Yes** | Yes |
| `3` | `Triple Bed` | `6c747e58-4ff5-4bc2-8c7a-d21ff4f5a2bd` | **Yes** | Yes |
| `4` | `Quad Bed` | `bc68f0f6-10b5-4a9d-9e5a-488d36631137` | **Yes** | Yes |
| `5` | `Quint Bed` | `65912ce2-4c92-4581-b661-7c1f98ab3e1e` | No (Calculator/Voucher only) | Yes |
| `6` | `Six Bed` | `cfb23725-96f8-4a8d-aac1-b10262f64cf9` | No (Calculator/Voucher only) | **No (Omitted!)** |

### 3.3 `ddlView1..6` — 9 Room Views (`AccomodationVoucher.aspx`)

> **Quirk**: `ddlView1` and `ddlView2` include all **9** enum values (`0..8`), whereas `ddlView3` through `ddlView6` contain only **8** items — omitting `5 = Partial Kaaba View`!

| Enum Value | Room View Title | Present in `ddlView1..2`? | Present in `ddlView3..6`? |
|---:|---|---|---|
| `0` | `No View` | Yes | Yes |
| `1` | `City View` | Yes | Yes |
| `2` | `Haram View` | Yes | Yes |
| `3` | `Kaaba View` | Yes | Yes |
| `4` | `Partial Haram View` | Yes | Yes |
| `5` | `Partial Kaaba View` | Yes | **No** |
| `6` | `Classic City View` | Yes | Yes |
| `7` | `Superior City View` | Yes | Yes |
| `8` | `Partial Haram Plaza View` | Yes | Yes |

### 3.4 `ddlMealPlan1..6` — 6 Meal Plans (`AccomodationVoucher.aspx`)

| Enum Value | Code | Meaning |
|---:|---|---|
| `0` | `R/O` | Room Only (default across Umrah Group stock) |
| `1` | `B.B` | Bed & Breakfast |
| `2` | `H.B` | Half Board (Breakfast + Dinner/Lunch) |
| `3` | `F.B` | Full Board (Breakfast + Lunch + Dinner) |
| `4` | `Sahoor` | Ramadan Suhoor / Sehri |
| `5` | `Iftar` | Ramadan Iftar |

---

## 4. Transport Routes (47 Calculator vs 14 Voucher), Vehicle Classes (15 + 1) & KSA Fleet Vendors (6)

### 4.1 `ddlTransportRoute1..4` — All 47 KSA Transport Routes (`PackageCalculator.aspx` + `AccomodationVoucher.aspx` Overlap)

All **47** routes from `PackageCalculator.aspx` are listed below, with a column marking the **14** routes also enabled on `AccomodationVoucher.aspx` (14/14 share identical GUIDs):

| # | XPO `Oid` (GUID) | Route Title | Also in `AccomodationVoucher` (14)? |
|---:|---|---|---|
| 1 | `7b3f2106-cfbb-42d0-8094-928479db1805` | `ESB` | **Yes** |
| 2 | `c5b40179-3edd-4a55-b088-9f2f24a2363d` | `Jed city - Jed Air Port` | No |
| 3 | `11a34b4b-37d8-42ee-80b3-39668febb0e4` | `Jed Mak` | No |
| 4 | `644400f9-d923-4e5f-a072-5a5c71072ac4` | `Jed-Mak` | **Yes** |
| 5 | `fd13d07d-0184-4fa1-ab69-f791cf0ce7c7` | `Jed-Makkah-Madina-Madina Airport` | No |
| 6 | `e0b04a1f-7760-4337-97bc-fee01df0cf7a` | `Jed-Mak-Med-Jed` | No |
| 7 | `ba3db454-23fb-4487-b5aa-1e1a130268d4` | `JED-MAK-MED-MAK-JED` | No |
| 8 | `c3446c81-6601-46da-83b5-106f13fd56a9` | `Jed-Mak-Med-Mak-Jed` | No |
| 9 | `8b346f91-59a4-4900-a45b-e65d64dc8bce` | `Jed-Mak-Med-Mak-Mad-Mad Air` | No |
| 10 | `f26a6c8c-588f-4577-92b4-d565285762d2` | `JED-MAK-MED-MAK-MED-MAK-JED` | No |
| 11 | `1dc8cdd0-b815-47d9-9be3-8bbbad17d84f` | `JED-MAK-MED-MED(APT)` | **Yes** |
| 12 | `881da6fe-88a5-4825-af99-d8eaa243ade2` | `Jed-Med` | No |
| 13 | `282baf5a-9fbf-4e6a-8460-0bc816e69260` | `J-MK-MA-MK-J` | No |
| 14 | `89673411-468b-4e9a-b77c-621c29f93d35` | `Madina(Air) - Madina Hotel` | No |
| 15 | `d8de88b9-6183-436f-801f-99a8bc0bf837` | `Madina(H) -Madina (AirPort)` | No |
| 16 | `1920b420-f0fd-46ad-aa74-dd42a7db3bff` | `Mak-Jed` | **Yes** |
| 17 | `78420f2d-49ae-4112-8ecd-4f71dc7a3130` | `Makkah - Madina` | No |
| 18 | `efbb53dd-d431-4087-beb2-91e39a038630` | `Makk-Med-Makk-Jed` | No |
| 19 | `c32352fd-13a0-4f16-9a09-3647170484b5` | `Mak-Med` | **Yes** |
| 20 | `388b8ffc-d93e-40f6-9f9a-0a5c1b7becd0` | `Mak-Med-Mak` | No |
| 21 | `f52beb25-d78a-4bf9-90fb-d53b6db00d64` | `Mak-Med-Mak-Jed` | No |
| 22 | `570edb20-a161-4aa9-a82d-c4a3b2e3664a` | `MAK-TIF AIRPORT` | **Yes** |
| 23 | `d6e77600-9739-41cf-a09f-692dddbeb69d` | `MA-MH-MAK-MH-MAK-MH-MA` | No |
| 24 | `800f2921-d46f-4ffa-9717-b041357fdc43` | `MASJID-E-JHRANA` | No |
| 25 | `c083531d-017d-4f8a-beed-e933538511f5` | `MASJID-E-YARANA` | No |
| 26 | `b47a464c-2dfd-4a75-80ea-b0e232c91c46` | `Med (A)-Med(H)-Mak-Med(H)-Med(A)` | No |
| 27 | `a0d5de5c-f664-4151-98ec-227ccc85bf86` | `Med APT-Med Hotel` | No |
| 28 | `264ec086-56c1-4fa9-bc00-dc73040b2ad8` | `Med Hotel- Med APT` | No |
| 29 | `b0f502ec-3314-4fb3-ad29-14b62f4adb22` | `Med(A)-Med(H)-Mak-JED` | No |
| 30 | `faef354b-04be-4967-8720-d3d6cef818bb` | `Med(A)-Med(H)-Mak-Med(H)-Med(A)` | **Yes** |
| 31 | `b98525fd-15ec-4d68-a286-cad7547dccc0` | `MED(APT)-MED-MAK-JED` | **Yes** |
| 32 | `554522af-acda-49b2-b208-2a8cff5a5359` | `MEDA-MEDH-MAK-MED-MAK-JED` | No |
| 33 | `8253d03e-0cc6-458d-99a2-97fb8105cf7c` | `MEDAPT - MAK HTL` | **Yes** |
| 34 | `5393ae8e-ad09-4195-ab72-c6af246c26b7` | `Medina Airport-Medina Hotel` | **Yes** |
| 35 | `be302b09-8644-4fe8-a36a-a40cc8b4a8ea` | `Med-Jed` | No |
| 36 | `43d9c292-585f-450d-ab25-4fb0302dede3` | `Med-Mak` | No |
| 37 | `37d7bdbc-672f-494a-84be-6e70a8351889` | `MED-MAK-JED` | **Yes** |
| 38 | `430e9aa0-8d2e-4c97-86f5-a275929dfb99` | `MED-MAK-MED` | **Yes** |
| 39 | `eea20d2b-77bc-4f53-a5d2-7cb504566c66` | `PRIVATE CAR FOR UMRAH` | No |
| 40 | `1a232e6c-b6ee-4364-83ea-51e939faea6f` | `Round Trip (Jed-Mak-Med-Mak-Jed)` | **Yes** |
| 41 | `b28a2d1b-8670-4214-ba43-76f2e876cb8f` | `Self` | No |
| 42 | `089066a0-3477-4070-a3bb-10d5a5342263` | `SV(MAK-JED)` | No |
| 43 | `db889f02-33f0-49ff-ae6a-f2a43947f6a8` | `SV-Madina Hotel to Madina AirPort` | No |
| 44 | `67690793-0621-4fee-84ea-2b007e86df20` | `SV-Mak-Mad-MA` | No |
| 45 | `f37290fa-f0ba-4a7f-be78-903ec380a8f3` | `SV-Mak-Med-Mak` | **Yes** |
| 46 | `e77e9da3-98ba-4875-8418-f40086887728` | `Ziarat (Madina)` | No |
| 47 | `2d17edb2-a546-400b-a907-b0530de9a227` | `Ziarat (Makkah)` | No |

### 4.2 `ddlTransportType1..4` — All 15 Vehicle Classes (`PackageCalculator.aspx`) + 1 Voucher Default (`AccomodationVoucher.aspx`)

> **Notice Duplicate Label**: `Private Car` appears **twice** in `PackageCalculator.aspx` with **two distinct XPO GUIDs** (`#6` `dd7d4121-...` and `#15` `210c5519-...`), while `AccomodationVoucher.aspx` exposes a 1-item subset (`5c9b1579-2c49-4a8e-a4c6-b8b5d6620323` -> `Economy By Bus`, identical GUID to Calculator `#11`).

| # | XPO `Oid` (GUID) | Vehicle Class Title | Source Control |
|---:|---|---|---|
| 1 | `272fcd7f-53ec-48eb-84d5-121616f18e59` | `VIP private Bus` | `PackageCalculator.aspx` |
| 2 | `4325c8e3-43b4-44eb-b12b-2f9f3660e85e` | `Private Inova` | `PackageCalculator.aspx` |
| 3 | `53a7e894-cd28-4a9d-9b6c-32031ae239de` | `STARIA` *(trailing space in DB)* | `PackageCalculator.aspx` |
| 4 | `3c81dfbc-00a7-46da-8465-34787f82c45a` | `Private GMC` | `PackageCalculator.aspx` |
| 5 | `5e047ef1-bcd4-4f6c-83d7-34900097c142` | `AUDI CAR` | `PackageCalculator.aspx` |
| 6 | `dd7d4121-bb59-46e7-b44f-35a9b37b8018` | `Private Car` | `PackageCalculator.aspx` |
| 7 | `5414620c-bf3c-4dd6-af88-3f43f8a0a926` | `Private Coaster` | `PackageCalculator.aspx` |
| 8 | `7e55fd73-fbf3-41bc-b73f-6818b744b9f5` | `H1- Hundai` | `PackageCalculator.aspx` |
| 9 | `ad6c7954-1d7c-4f90-8bf8-7e5eb439a977` | `Private Mini Bus` *(trailing space in DB)* | `PackageCalculator.aspx` |
| 10 | `b3d049ee-0a15-4507-9b26-88c82eae9e25` | `LUXURY TRANSPORT` | `PackageCalculator.aspx` |
| 11 | `5c9b1579-2c49-4a8e-a4c6-b8b5d6620323` | `Economy By Bus` | `PackageCalculator.aspx` |
| 12 | `5470eb77-739e-48ee-9075-bbed1a2d0735` | `Self Transport` | `PackageCalculator.aspx` |
| 13 | `082f0a49-699e-4cd0-aef7-bc7f9bfc2ece` | `Bus 45 Seats Private Bus` | `PackageCalculator.aspx` |
| 14 | `be9f20ec-b2ea-4ca6-8b8b-e71f3854612a` | `Private Hi-Ace` | `PackageCalculator.aspx` |
| 15 | `210c5519-825b-4f77-99ad-f95ea1fe31a1` | `Private Car` | `PackageCalculator.aspx` |
| V-1 | `5c9b1579-2c49-4a8e-a4c6-b8b5d6620323` | `Economy By Bus` | `AccomodationVoucher.aspx` (matches Calculator GUID) |

### 4.3 `ddlTransporter1..4` — All 6 KSA Ground Transport Vendors (`AccomodationVoucher.aspx`)

| # | XPO `Oid` (GUID) | Saudi Transport Company Name |
|---:|---|---|
| 1 | `f32a8e24-dbb5-47e2-bebf-310d5390f94a` | `FLY MODERAN TRANSPORT` |
| 2 | `aad8dbdf-3f29-453c-98a6-52fd1e1397e5` | `SHAHID PRIVATE TRANSPORT` |
| 3 | `defd5f50-add6-4399-a4a4-7b4085c00cf5` | `MAROOF PVT TRANSPORT` |
| 4 | `46992c8c-b9ad-4971-9382-a15262f71bed` | `SADEEM TRANSPORT` |
| 5 | `e47510cb-96a6-4cc9-b68e-bc72c5767c6b` | `BASMA EMAAR TRANSPORT` |
| 6 | `2a69c41e-794a-463b-a5ba-c69dc39e127f` | `Company Transport` |

---

## 5. Master Hotel Catalogs (95 Makkah + 94 Madinah + 138 KSA Report Hotels vs 12 Active Umrah Group Hotels)

### 5.1 Active 12 Umrah Group Feed Hotels Cross-Referenced Against CRM Master Dropdowns

**12 / 12** active Umrah Group hotels appear in the `Vouchers.aspx` / `KSAReports.aspx` master dropdowns by exact `Oid` GUID:

| City | Active Feed `HotelOid` | Active Umrah Feed Name | Pkg Rows | In `Vouchers.aspx` Dropdown? | In `KSAReports.aspx` (`138`)? |
|---|---|---|---:|---|---|
| Makkah | `ac8c3b8f-b860-4654-b192-feb8078d1860` | `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` | 61 | **Yes** | **Yes** |
| Madinah | `9e615e4f-b814-4f6b-bcb6-3fdb7382367d` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` | 120 | **Yes** | **Yes** |
| Makkah | `819d4712-1fb3-4e6e-84ec-a58b2a188bd9` | `EMAAR AL KHAIR GOLDEN HOTEL MAKKAH (800 METER)` | 108 | **Yes** | **Yes** |
| Madinah | `6c3f5f3e-0e45-4ceb-8309-18e8d9ecd05e` | `DIYAR SAFA MADINA (700-750 METER)` | 106 | **Yes** | **Yes** |
| Madinah | `6ab77b72-c85f-4e13-b3d3-ce29237e34de` | `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` | 72 | **Yes** | **Yes** |
| Makkah | `3c5c0bf9-1aea-4eb2-9e94-28efe1be9d6b` | `ANWAR AL RAYAN MAKKAH (1200 METER)` | 104 | **Yes** | **Yes** |
| Makkah | `f636243f-9fea-4213-be56-33aa1672806b` | `MATHAR AL JEWAR MAKKAH (500-550 METER)` | 4 | **Yes** | **Yes** |
| Madinah | `e5c66db1-e42f-42aa-aa3b-a0f08c76a1eb` | `ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)` | 4 | **Yes** | **Yes** |
| Makkah | `f9001585-8d40-476a-a3c6-7fe78c1d1f7d` | `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)` | 27 | **Yes** | **Yes** |
| Madinah | `be851f6d-27c9-4c90-839c-da4361c79d8c` | `ALKERAM ALJADID / ALKIRAM ALFIDI (350-400 METER)` | 2 | **Yes** | **Yes** |
| Makkah | `17d9e365-ee76-4083-83ab-37fe9944eaad` | `VOCO HOTEL` | 1 | **Yes** | **Yes** |
| Madinah | `eadb5dfd-7c61-4e22-835c-fa85cb6cc6fc` | `NUSK AL MADINAH` | 1 | **Yes** | **Yes** |

### 5.2 `ddlMakkahHotels` — All 95 Master Makkah Hotel Entries (`Vouchers.aspx`, 67 Unique GUIDs)

| # | XPO `Oid` (GUID) | Raw Makkah Hotel Name | In `KSAReports` (138)? | Active in 305 Umrah Feed? |
|---:|---|---|---|---|
| 1 | `104026b6-04c7-4f21-9ab8-2e68d5085c0d` | `*Maysan al Maqam*` | Yes | No |
| 2 | `624fa711-bf25-4c7e-90b4-9a300e1d92ab` | `akbar aL hijra` | Yes | No |
| 3 | `f9001585-8d40-476a-a3c6-7fe78c1d1f7d` | `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)` | Yes | **Yes (27 pkgs)** |
| 4 | `f9001585-8d40-476a-a3c6-7fe78c1d1f7d` | `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)` *(duplicate row in dropdown)* | Yes | **Yes (27 pkgs)** |
| 5 | `f9001585-8d40-476a-a3c6-7fe78c1d1f7d` | `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)` *(duplicate row in dropdown)* | Yes | **Yes (27 pkgs)** |
| 6 | `6dabd43e-ee86-492e-8af7-efcc0bb06913` | `AL MASAR AJYAD MAKKAH/SIMILAR (750-800 METER)` | Yes | No |
| 7 | `6dabd43e-ee86-492e-8af7-efcc0bb06913` | `AL MASAR AJYAD MAKKAH/SIMILAR (750-800 METER)` *(duplicate row in dropdown)* | Yes | No |
| 8 | `6dabd43e-ee86-492e-8af7-efcc0bb06913` | `AL MASAR AJYAD MAKKAH/SIMILAR (750-800 METER)` *(duplicate row in dropdown)* | Yes | No |
| 9 | `6dabd43e-ee86-492e-8af7-efcc0bb06913` | `AL MASAR AJYAD MAKKAH/SIMILAR (750-800 METER)` *(duplicate row in dropdown)* | Yes | No |
| 10 | `cbdfdbca-1c37-41f1-af68-c28989594c2a` | `Al massa Grand hotel makkah` | Yes | No |
| 11 | `cbdfdbca-1c37-41f1-af68-c28989594c2a` | `Al massa Grand hotel makkah` *(duplicate row in dropdown)* | Yes | No |
| 12 | `cff1e981-2c73-40ca-95a7-ec066c76fb1d` | `Al Mathaba Makkah` | Yes | No |
| 13 | `a0a1e561-d7c1-42b7-8b7b-a1c4151a5a32` | `Al Safwa Tower 3` | Yes | No |
| 14 | `a0a1e561-d7c1-42b7-8b7b-a1c4151a5a32` | `Al Safwa Tower 3` *(duplicate row in dropdown)* | Yes | No |
| 15 | `a0a1e561-d7c1-42b7-8b7b-a1c4151a5a32` | `Al Safwa Tower 3` *(duplicate row in dropdown)* | Yes | No |
| 16 | `7518360c-8995-4a4d-af29-12f3da267652` | `ALI BRN` | Yes | No |
| 17 | `3c5c0bf9-1aea-4eb2-9e94-28efe1be9d6b` | `ANWAR AL RAYAN MAKKAH (1200 METER)` | Yes | **Yes (104 pkgs)** |
| 18 | `3c5c0bf9-1aea-4eb2-9e94-28efe1be9d6b` | `ANWAR AL RAYAN MAKKAH (1200 METER)` *(duplicate row in dropdown)* | Yes | **Yes (104 pkgs)** |
| 19 | `3c5c0bf9-1aea-4eb2-9e94-28efe1be9d6b` | `ANWAR AL RAYAN MAKKAH (1200 METER)` *(duplicate row in dropdown)* | Yes | **Yes (104 pkgs)** |
| 20 | `b89175d6-ef4d-41ba-b9a2-85b51c57477d` | `BADAR MASSA` | Yes | No |
| 21 | `b89175d6-ef4d-41ba-b9a2-85b51c57477d` | `BADAR MASSA` *(duplicate row in dropdown)* | Yes | No |
| 22 | `28854423-7a12-46e9-b794-578d308724da` | `Conrad Makkah` | Yes | No |
| 23 | `26eb9496-196e-4ac8-96c4-1924c689a989` | `dar ul tauheed inter-continental makkah` | Yes | No |
| 24 | `80850457-4c6f-47b2-b4c3-8f4264844438` | `double tree by hilton makkah` | Yes | No |
| 25 | `80850457-4c6f-47b2-b4c3-8f4264844438` | `double tree by hilton makkah` *(duplicate row in dropdown)* | Yes | No |
| 26 | `be1bc51b-1eb7-4ac8-b4b3-f6d6f8087b3e` | `ELAF KINDA MAKKAH` | Yes | No |
| 27 | `819d4712-1fb3-4e6e-84ec-a58b2a188bd9` | `EMAAR AL KHAIR GOLDEN HOTEL MAKKAH (800 METER)` | Yes | **Yes (108 pkgs)** |
| 28 | `819d4712-1fb3-4e6e-84ec-a58b2a188bd9` | `EMAAR AL KHAIR GOLDEN HOTEL MAKKAH (800 METER)` *(duplicate row in dropdown)* | Yes | **Yes (108 pkgs)** |
| 29 | `819d4712-1fb3-4e6e-84ec-a58b2a188bd9` | `EMAAR AL KHAIR GOLDEN HOTEL MAKKAH (800 METER)` *(duplicate row in dropdown)* | Yes | **Yes (108 pkgs)** |
| 30 | `5528286e-efa9-46a2-ac96-3e2d433f708d` | `EMAAR AL KHALIL` | Yes | No |
| 31 | `15fe4f9a-0e3e-47ac-847a-5273c46ccdee` | `EMAAR ANDALUSIA` | Yes | No |
| 32 | `17894160-e7b2-4b37-9ffd-a6e832a0c84e` | `EMAAR GRAND MAKKAH` | Yes | No |
| 33 | `233180ca-96c4-4acc-a1f0-78ddc0a6a191` | `Emaar manar` | Yes | No |
| 34 | `4ab3f9b9-ae0d-4130-ac21-1a3927ad7366` | `EMAAR SULTAN MAKKAH HOTEL` | Yes | No |
| 35 | `5991774d-c8b9-4118-8869-2dcf7a4c0306` | `EMAR ANDLUSIA` | Yes | No |
| 36 | `58292365-a3e5-48a4-ab63-9161f97d93e6` | `FAJAR AL BADEA 4 Makkah` | Yes | No |
| 37 | `b9d6b1f5-4675-4adf-a6f3-9fbf08114890` | `FOOD BRN` | Yes | No |
| 38 | `b9d6b1f5-4675-4adf-a6f3-9fbf08114890` | `FOOD BRN` *(duplicate row in dropdown)* | Yes | No |
| 39 | `b9d6b1f5-4675-4adf-a6f3-9fbf08114890` | `FOOD BRN` *(duplicate row in dropdown)* | Yes | No |
| 40 | `d6dfbca2-7834-4384-95bb-c47d43cdadd6` | `FOUR POINTS BY SHERATON MAKKAH` | Yes | No |
| 41 | `0dfa2da8-15b8-4a4f-bf10-c58da7d41da9` | `GLOBAL BRN` | Yes | No |
| 42 | `7e76af76-6a05-41ea-98d5-5fb1edde22ef` | `Grand massa` | Yes | No |
| 43 | `6ddf3a4f-fcdb-4d6e-8dd5-4052cb5633c0` | `Hilton Convention Makkah Hotel` | Yes | No |
| 44 | `abfc1e02-595e-4cc8-a012-613856bc134b` | `HOLIDAY INN` | Yes | No |
| 45 | `1b5415e5-810d-496f-8723-4a80c2603fcb` | `INFINITY MAKKAH` | Yes | No |
| 46 | `1b5415e5-810d-496f-8723-4a80c2603fcb` | `INFINITY MAKKAH` *(duplicate row in dropdown)* | Yes | No |
| 47 | `9dc90647-7204-4555-9f6e-b62b75bc335f` | `Kiswa Tower Makkah` | Yes | No |
| 48 | `9dc90647-7204-4555-9f6e-b62b75bc335f` | `Kiswa Tower Makkah` *(duplicate row in dropdown)* | Yes | No |
| 49 | `9beffb12-fd8e-41e8-9f59-391e756c4dd9` | `KOUSAR BRN` | Yes | No |
| 50 | `f4fd7ee8-7dac-4ce2-8f05-08cd8bd36272` | `LE MERIDIEN HOTEL` | Yes | No |
| 51 | `f4fd7ee8-7dac-4ce2-8f05-08cd8bd36272` | `LE MERIDIEN HOTEL` *(duplicate row in dropdown)* | Yes | No |
| 52 | `a3977d9c-0509-4d4d-a0e9-615b6244cef0` | `Le Meridien Towers` | Yes | No |
| 53 | `a3977d9c-0509-4d4d-a0e9-615b6244cef0` | `Le Meridien Towers` *(duplicate row in dropdown)* | Yes | No |
| 54 | `297829b9-02fd-425a-b5d3-42cbefa2f63c` | `LOLO TOHEED  MAKKAH` | Yes | No |
| 55 | `7e200334-f7fa-486c-91b7-f7440aad2858` | `M millimium hotel makkah` | Yes | No |
| 56 | `6541b6df-41e1-4fbf-8eaf-bc73f73507d6` | `majid Mohajreeb` | Yes | No |
| 57 | `8214adff-0c5b-4644-9d03-bae5640a44a9` | `Makkah hotel` | Yes | No |
| 58 | `71d03050-2b6b-4f58-aa21-fe18331cca97` | `MAKKAH TOWER` | Yes | No |
| 59 | `fa6871ab-fe43-4d45-9c9a-6477e7d4efad` | `Marwa rotana makkah` | Yes | No |
| 60 | `f636243f-9fea-4213-be56-33aa1672806b` | `MATHAR AL JEWAR MAKKAH (500-550 METER)` | Yes | **Yes (4 pkgs)** |
| 61 | `f636243f-9fea-4213-be56-33aa1672806b` | `MATHAR AL JEWAR MAKKAH (500-550 METER)` *(duplicate row in dropdown)* | Yes | **Yes (4 pkgs)** |
| 62 | `f636243f-9fea-4213-be56-33aa1672806b` | `MATHAR AL JEWAR MAKKAH (500-550 METER)` *(duplicate row in dropdown)* | Yes | **Yes (4 pkgs)** |
| 63 | `0f76315d-c0fd-4308-b6a5-23276780d844` | `MIDAL AL EZZ AJYAD` | Yes | No |
| 64 | `f877f2ab-76c5-413c-a20c-a03d4594c1e9` | `MILLINIUM HAYE AL NASEEM` | Yes | No |
| 65 | `7292d01c-98fd-4ded-85de-0e4bec24588d` | `Movenpick Hajar Makkah` | Yes | No |
| 66 | `209b7e73-0f94-40c8-868e-b2eafcae706e` | `NAWARAT AL SHAMS 3` | Yes | No |
| 67 | `97ed6eff-8d8d-447e-b6dd-c9b42c418782` | `Olyan Al Haram makkah` | Yes | No |
| 68 | `09749967-d565-46a6-a438-54c02f92e6e3` | `OLYAN GOLDEN` | Yes | No |
| 69 | `a6216ff0-51a5-4eb6-86bb-e62c6185b3de` | `Pullman zam zam makkah` | Yes | No |
| 70 | `c0e77899-282c-4f97-b0e5-8f06f4a4cbf3` | `RAFAWAD BRN` | Yes | No |
| 71 | `e462f89a-96ad-4da1-937e-9a688326a4bd` | `Ramada dar ul fayzeen` | Yes | No |
| 72 | `ac8c3b8f-b860-4654-b192-feb8078d1860` | `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` | Yes | **Yes (61 pkgs)** |
| 73 | `ac8c3b8f-b860-4654-b192-feb8078d1860` | `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` *(duplicate row in dropdown)* | Yes | **Yes (61 pkgs)** |
| 74 | `ac8c3b8f-b860-4654-b192-feb8078d1860` | `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` *(duplicate row in dropdown)* | Yes | **Yes (61 pkgs)** |
| 75 | `02d3814f-477e-4a43-a105-693b94c31cf8` | `Rehab al Taqwa Makkah` | Yes | No |
| 76 | `a1cb6e60-9d72-470c-ab5f-b297e046053e` | `Royal majestic` | Yes | No |
| 77 | `4b57bf30-c753-4c19-9372-4119b2b8477b` | `SAIF AL MAJD HOTEL` | Yes | No |
| 78 | `3f73a977-616b-4931-a70a-6422db1a18ef` | `SAJA MAKKAH` | Yes | No |
| 79 | `b2e62ad7-dd11-4e47-ad0a-7b64be903d65` | `SELF HOTEL MAK` | Yes | No |
| 80 | `b2e62ad7-dd11-4e47-ad0a-7b64be903d65` | `SELF HOTEL MAK` *(duplicate row in dropdown)* | Yes | No |
| 81 | `b2e62ad7-dd11-4e47-ad0a-7b64be903d65` | `SELF HOTEL MAK` *(duplicate row in dropdown)* | Yes | No |
| 82 | `4342a270-c541-48ea-8694-ab6453f5eeec` | `Self Makkah` | Yes | No |
| 83 | `f4ec40a8-d2af-4349-ad8d-9233f870a015` | `SHABAB DLBA 2` | Yes | No |
| 84 | `f4ec40a8-d2af-4349-ad8d-9233f870a015` | `SHABAB DLBA 2` *(duplicate row in dropdown)* | Yes | No |
| 85 | `5ce370a1-ab9c-4150-919b-0f9537391067` | `SHERATON MAKKAH` | Yes | No |
| 86 | `2853aaea-3be9-404a-b07a-7ac4b76a695a` | `SWISS AL MAQAM` | Yes | No |
| 87 | `0659d6a4-5840-4d3e-af93-f05ee8aa1aec` | `SWISSOTEL MAKKAH` | Yes | No |
| 88 | `a5270bc3-df19-45f3-9f9f-aaf4f6f3ddf7` | `Tara Yasmin makkah Hotel` | Yes | No |
| 89 | `3571bc15-cb95-40ec-812d-a1a3d09b9f59` | `TARA ZAHBI` | Yes | No |
| 90 | `d248e527-a2d9-43b5-8976-2d430849423a` | `Tilal hotel Jabal kaba mAkkah` | Yes | No |
| 91 | `608292e5-18ce-4566-8340-95680659bac6` | `Violet Hotel Makkah` | Yes | No |
| 92 | `17d9e365-ee76-4083-83ab-37fe9944eaad` | `VOCO HOTEL` | Yes | **Yes (1 pkgs)** |
| 93 | `17d9e365-ee76-4083-83ab-37fe9944eaad` | `VOCO HOTEL` *(duplicate row in dropdown)* | Yes | **Yes (1 pkgs)** |
| 94 | `13663a6f-89ad-4a5e-8725-7db9b2870dce` | `Worth elite makkah` | Yes | No |
| 95 | `b5011b2c-df40-47b2-b52b-8c11825a889c` | `ZILAL NUZALA` | Yes | No |

### 5.3 `ddlMadinahHotels` — All 94 Master Madinah Hotel Entries (`Vouchers.aspx`, 66 Unique GUIDs)

| # | XPO `Oid` (GUID) | Raw Madinah Hotel Name | In `KSAReports` (138)? | Active in 305 Umrah Feed? |
|---:|---|---|---|---|
| 1 | `52e15b43-85e5-44f2-a944-9977e3ad9822` | `grand zowar medina` | Yes | No |
| 2 | `52e15b43-85e5-44f2-a944-9977e3ad9822` | `grand zowar medina` *(duplicate row in dropdown)* | Yes | No |
| 3 | `881942b6-d633-4659-bab5-8183561aaa7a` | `jayden Medina` | Yes | No |
| 4 | `d8d42fa8-026c-4543-bbf2-0bcd140ceb66` | `Pullman Zamzam Madina` | Yes | No |
| 5 | `34fc3fa0-6414-4be4-bef5-3f672dfbfd88` | `.Hilton Medina` | Yes | No |
| 6 | `7ce85b45-37d2-453c-ba31-05249b6a279e` | `Al Ansar Golden Tulip` | Yes | No |
| 7 | `53d6063a-ee95-423f-8b91-94fa743878e2` | `Al Ansar new palace hotel madinah` | Yes | No |
| 8 | `0067bf5c-b2e0-45ec-a74b-a804d0bfcbf0` | `Al aqeeq medina` | Yes | No |
| 9 | `c430e852-86e7-45fb-a3e5-9d4a980c8f24` | `AL HARAM MADINA` | Yes | No |
| 10 | `be851f6d-27c9-4c90-839c-da4361c79d8c` | `ALKERAM ALJADID / ALKIRAM ALFIDI (350-400 METER)` | Yes | **Yes (2 pkgs)** |
| 11 | `be851f6d-27c9-4c90-839c-da4361c79d8c` | `ALKERAM ALJADID / ALKIRAM ALFIDI (350-400 METER)` *(duplicate row in dropdown)* | Yes | **Yes (2 pkgs)** |
| 12 | `be851f6d-27c9-4c90-839c-da4361c79d8c` | `ALKERAM ALJADID / ALKIRAM ALFIDI (350-400 METER)` *(duplicate row in dropdown)* | Yes | **Yes (2 pkgs)** |
| 13 | `a8008ed0-5473-49a3-af82-0ed0f1a85906` | `Ancyra Hotel Medina` | Yes | No |
| 14 | `d36e49ab-4080-460b-87ab-817b030a509e` | `Andalus golden medina` | Yes | No |
| 15 | `0c39afd7-c25f-436b-a867-89239f1244b4` | `ANWAR AL MADINAH MOVENPICK` | Yes | No |
| 16 | `e5c66db1-e42f-42aa-aa3b-a0f08c76a1eb` | `ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)` | Yes | **Yes (4 pkgs)** |
| 17 | `e5c66db1-e42f-42aa-aa3b-a0f08c76a1eb` | `ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)` *(duplicate row in dropdown)* | Yes | **Yes (4 pkgs)** |
| 18 | `e5c66db1-e42f-42aa-aa3b-a0f08c76a1eb` | `ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)` *(duplicate row in dropdown)* | Yes | **Yes (4 pkgs)** |
| 19 | `ef161b55-9bce-46d5-a1de-98025a69de62` | `ARKAN AL MANAR` | Yes | No |
| 20 | `ef161b55-9bce-46d5-a1de-98025a69de62` | `ARKAN AL MANAR` *(duplicate row in dropdown)* | Yes | No |
| 21 | `150e3c42-d380-4f5d-98c5-6a61529d6948` | `Artal International Hotel Madinah` | Yes | No |
| 22 | `c7b7b264-7830-4f55-adf2-cd9dcc01fb3c` | `Artal Taiba Medina` | Yes | No |
| 23 | `56682f03-30a2-4958-8876-9ac5f4b1a49e` | `Burj Mukhtara Madina` | Yes | No |
| 24 | `31a737ae-0571-4abd-8d5a-400d7d8e7fa6` | `Concord dar ul khair medina` | Yes | No |
| 25 | `f12a1264-49ac-456c-9f0d-49f35225b047` | `Crown Plaza Medina` | Yes | No |
| 26 | `dfafe33e-c733-4877-a3bc-a19b6fd6dad1` | `Dallah taiba medina` | Yes | No |
| 27 | `4750d724-b7fe-4b7b-bc1c-cc7f7e13da5e` | `Dar Ul Naeem Medina` | Yes | No |
| 28 | `6c3f5f3e-0e45-4ceb-8309-18e8d9ecd05e` | `DIYAR SAFA MADINA (700-750 METER)` | Yes | **Yes (106 pkgs)** |
| 29 | `6c3f5f3e-0e45-4ceb-8309-18e8d9ecd05e` | `DIYAR SAFA MADINA (700-750 METER)` *(duplicate row in dropdown)* | Yes | **Yes (106 pkgs)** |
| 30 | `6c3f5f3e-0e45-4ceb-8309-18e8d9ecd05e` | `DIYAR SAFA MADINA (700-750 METER)` *(duplicate row in dropdown)* | Yes | **Yes (106 pkgs)** |
| 31 | `460b1f80-ee6e-4384-9572-b2d27f959e8f` | `EMAAR ROYAL` | Yes | No |
| 32 | `13288ed8-dc53-46ee-947b-0daabfd68190` | `GHALIA APPARTMENT HOTEL` | Yes | No |
| 33 | `49ad6876-1b62-4d02-ae3a-7d7dbf1ecec0` | `GULNAR TAIBA HOTEL Madinah` | Yes | No |
| 34 | `46f49529-8246-4cad-8057-f7e2f27a66ba` | `JAWHARAT AL RASHEED MADINA` | Yes | No |
| 35 | `ddb73949-4727-4a8b-8a12-0a68fd56537f` | `LOLOT AL FALAH` | Yes | No |
| 36 | `8576751d-e819-4362-bb29-322be4a2f768` | `MAIDEN hotel Medina` | Yes | No |
| 37 | `0c4b5ed0-5a6d-4127-9015-c8b27e197ef7` | `MAIDEN TAIBA` | Yes | No |
| 38 | `cfb8b07f-6efb-4042-8c26-15b78648c604` | `Maien taiba medina hotel` | Yes | No |
| 39 | `0646ab6b-a726-48b8-97b5-db2cf80f39c1` | `Makarem Burj Al Madinah` | Yes | No |
| 40 | `9e615e4f-b814-4f6b-bcb6-3fdb7382367d` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` | Yes | **Yes (120 pkgs)** |
| 41 | `9e615e4f-b814-4f6b-bcb6-3fdb7382367d` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` *(duplicate row in dropdown)* | Yes | **Yes (120 pkgs)** |
| 42 | `9e615e4f-b814-4f6b-bcb6-3fdb7382367d` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` *(duplicate row in dropdown)* | Yes | **Yes (120 pkgs)** |
| 43 | `f94a1ecb-54d2-4fc4-bc53-f3feb4c7365c` | `MARAM AL MEDINA` | Yes | No |
| 44 | `c8d22543-a273-4258-b7ec-4003c91bd6f8` | `MATHER ANDALUS MEDINA` | Yes | No |
| 45 | `0b78965b-abb6-473a-a51b-9b13e95dacd5` | `Maysan Al Taqwa` | Yes | No |
| 46 | `7646c54c-9705-42ae-a441-b6fc75f428ee` | `Mukhtara deyafah` | Yes | No |
| 47 | `19a75fc3-ecc4-44c6-b9e9-103044e3203c` | `MUKHTARA DIAMOND` | Yes | No |
| 48 | `a4fd7d1c-b158-4952-8c7f-ffc3e85fe078` | `Mukhtara International` | Yes | No |
| 49 | `a4fd7d1c-b158-4952-8c7f-ffc3e85fe078` | `Mukhtara International` *(duplicate row in dropdown)* | Yes | No |
| 50 | `c1fe3678-c3a8-42ae-a07f-3dc860106467` | `mukhtara plaza medina` | Yes | No |
| 51 | `4440198c-5fa0-46fa-bac4-cce9e7168b9e` | `Novotel medina` | Yes | No |
| 52 | `4440198c-5fa0-46fa-bac4-cce9e7168b9e` | `Novotel medina` *(duplicate row in dropdown)* | Yes | No |
| 53 | `8d56c6a5-24ae-4794-9e86-e28fc9c8bac3` | `NUSK AL EMAN  MADINA` | Yes | No |
| 54 | `eadb5dfd-7c61-4e22-835c-fa85cb6cc6fc` | `NUSK AL MADINAH` | Yes | **Yes (1 pkgs)** |
| 55 | `eadb5dfd-7c61-4e22-835c-fa85cb6cc6fc` | `NUSK AL MADINAH` *(duplicate row in dropdown)* | Yes | **Yes (1 pkgs)** |
| 56 | `f76d68d3-4382-4a48-b529-c8a894e2d4be` | `ODST MADINA` | Yes | No |
| 57 | `f76d68d3-4382-4a48-b529-c8a894e2d4be` | `ODST MADINA` *(duplicate row in dropdown)* | Yes | No |
| 58 | `445bf082-04d1-4d90-901d-da54991ffa2b` | `QASR AL ANSAR GOLDEN TULIp` | Yes | No |
| 59 | `177df264-ad31-44dd-abdb-5f7e9d75cb3c` | `RAHIMIA AL PALACE MADINA  (750 METER)` | Yes | No |
| 60 | `177df264-ad31-44dd-abdb-5f7e9d75cb3c` | `RAHIMIA AL PALACE MADINA  (750 METER)` *(duplicate row in dropdown)* | Yes | No |
| 61 | `177df264-ad31-44dd-abdb-5f7e9d75cb3c` | `RAHIMIA AL PALACE MADINA  (750 METER)` *(duplicate row in dropdown)* | Yes | No |
| 62 | `ee09581e-05fa-469a-aa91-740de685137c` | `RAMA MADINA` | Yes | No |
| 63 | `b3e04a2d-77c1-4eb7-8a66-5dc9f84f21a1` | `Rehab Hormony medina` | Yes | No |
| 64 | `89667859-0ff1-4e06-9ef5-b03d44c4686c` | `RITZ AL MEDINA` | Yes | No |
| 65 | `b69594bc-795a-4c9d-91d3-b4acfd4c924e` | `RUA AL KHAIR` | Yes | No |
| 66 | `b69594bc-795a-4c9d-91d3-b4acfd4c924e` | `RUA AL KHAIR` *(duplicate row in dropdown)* | Yes | No |
| 67 | `b69594bc-795a-4c9d-91d3-b4acfd4c924e` | `RUA AL KHAIR` *(duplicate row in dropdown)* | Yes | No |
| 68 | `b69594bc-795a-4c9d-91d3-b4acfd4c924e` | `RUA AL KHAIR` *(duplicate row in dropdown)* | Yes | No |
| 69 | `d1f8b093-8ca0-49ef-a399-5abe8c4e0779` | `RUA AL MASSI` | Yes | No |
| 70 | `9551d463-f13b-4c9b-a725-58b1b2678e07` | `Rua Taiba Madinah` | Yes | No |
| 71 | `626ed7af-7f3f-4a7a-92ae-30e9326d7531` | `SAJA MADINA` | Yes | No |
| 72 | `50f0b677-874c-4cf1-8a73-61141e745afe` | `SELF HOTEL MED` | Yes | No |
| 73 | `50f0b677-874c-4cf1-8a73-61141e745afe` | `SELF HOTEL MED` *(duplicate row in dropdown)* | Yes | No |
| 74 | `50f0b677-874c-4cf1-8a73-61141e745afe` | `SELF HOTEL MED` *(duplicate row in dropdown)* | Yes | No |
| 75 | `22a04aac-b805-48b8-be67-db79d02b5361` | `Self Medinah` | Yes | No |
| 76 | `9552f5a7-c4f5-4515-aebe-4ce62a0cc933` | `Shaza Regency Plaza MADINAH` | Yes | No |
| 77 | `6ab77b72-c85f-4e13-b3d3-ce29237e34de` | `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` | Yes | **Yes (72 pkgs)** |
| 78 | `6ab77b72-c85f-4e13-b3d3-ce29237e34de` | `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` *(duplicate row in dropdown)* | Yes | **Yes (72 pkgs)** |
| 79 | `6ab77b72-c85f-4e13-b3d3-ce29237e34de` | `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` *(duplicate row in dropdown)* | Yes | **Yes (72 pkgs)** |
| 80 | `e9c63055-51aa-48a2-a36f-52a8cd476959` | `Sky View Hotel` | Yes | No |
| 81 | `89de44c0-c432-40d6-86d8-bdecd3f0b0cc` | `sky view madina` | Yes | No |
| 82 | `89de44c0-c432-40d6-86d8-bdecd3f0b0cc` | `sky view madina` *(duplicate row in dropdown)* | Yes | No |
| 83 | `2415259b-3789-4629-a141-4ad1080f2b28` | `Taiba front medina` | Yes | No |
| 84 | `2415259b-3789-4629-a141-4ad1080f2b28` | `Taiba front medina` *(duplicate row in dropdown)* | Yes | No |
| 85 | `bdb00b7f-85ab-463b-ab5a-62c5c5a99a1f` | `VENUE Al Harithia hotel madinah` | Yes | No |
| 86 | `b09a4bd8-3886-4940-b72c-090748fb6524` | `WADIYAR AL-MADINAH` | Yes | No |
| 87 | `44301229-6855-4e67-9765-7ab7d1215fc1` | `WAQF OTHMAN BIN AFFAN` | Yes | No |
| 88 | `6ba10115-6aad-44ba-abd4-d21832f860fb` | `WINNER INN AL KHAIR` | Yes | No |
| 89 | `6ba10115-6aad-44ba-abd4-d21832f860fb` | `WINNER INN AL KHAIR` *(duplicate row in dropdown)* | Yes | No |
| 90 | `490fe543-8d29-431d-ae88-b46578f45ea1` | `zaha taiba madinah` | Yes | No |
| 91 | `ca109fca-2141-49b5-b607-cf355a53d100` | `ZAHRA TAIBA 6 / AWALI MADINA (500-600 METER)` | Yes | No |
| 92 | `ca109fca-2141-49b5-b607-cf355a53d100` | `ZAHRA TAIBA 6 / AWALI MADINA (500-600 METER)` *(duplicate row in dropdown)* | Yes | No |
| 93 | `ca109fca-2141-49b5-b607-cf355a53d100` | `ZAHRA TAIBA 6 / AWALI MADINA (500-600 METER)` *(duplicate row in dropdown)* | Yes | No |
| 94 | `1f16e9b0-c2b7-4b68-bada-dd4e161b2f89` | `ZOWAR INTERNATIONAL HOTEL MADINAH` | Yes | No |

### 5.4 `KSAReports.aspx` `ddlHotel` Reconciliation (138 Entries, 138 Unique GUIDs)

- Entries matching `ddlMakkahHotels`: **67**
- Entries matching `ddlMadinahHotels`: **66**
- Additional hotels present **only** in `KSAReports.aspx` (`ddlHotel`) and absent from `Vouchers.aspx`: **5**

| `KSAReports` # | XPO `Oid` (GUID) | Hotel Name | Active in 305 Umrah Feed? |
|---:|---|---|---|
| 36 | `180a9db7-10bf-4048-8ee3-4f5288052aa1` | `ELAF AJIYAD` | No |
| 83 | `084d7db0-7789-4aa4-8376-c63828c11669` | `MUKHTARA PLAZA MEDINA` | No |
| 85 | `40062055-8099-409b-bf9f-eadcb21167f5` | `NADA AJIYAD` | No |
| 120 | `d7ed3547-6229-44a9-8b54-9f1ecbf675e7` | `Snood ajiyad` | No |
| 134 | `a80f4ecb-93fb-440d-b49a-41df48f9793a` | `wow hotel jeddah` | No |

---

## 6. Master Airlines Catalog — All 125 Entries (`AccomodationVoucher.aspx` `ddlDepPKFlt` / `ddlDepKSAFlt`)

| # | XPO `Oid` (GUID) | IATA Code (`text`) | Active in 305 Umrah Feed? |
|---:|---|---|---|
| 1 | `b522bdff-12c2-457c-95e5-00d615982347` | *(empty string `""` in DB)* | No |
| 2 | `87658e8a-70ac-4a7c-92d4-c7f61cf436bc` | *(empty string `""` in DB)* | No |
| 3 | `b7f97159-c99b-49cc-8f4d-7aeea8678783` | *(empty string `""` in DB)* | No |
| 4 | `a7230bd6-1a51-49bf-9c0d-79e7c2a3ce6b` | *(empty string `""` in DB)* | No |
| 5 | `4177d7a0-6a0c-41ea-a5f2-77c440a37b76` | *(empty string `""` in DB)* | No |
| 6 | `a454b73d-ca65-4ba0-af98-cccd1e32b9dc` | *(empty string `""` in DB)* | No |
| 7 | `be9afa49-1885-4b64-81b4-d15dfd838ae0` | *(empty string `""` in DB)* | No |
| 8 | `24624f7e-7b7e-4a75-9017-72db8188e719` | *(empty string `""` in DB)* | No |
| 9 | `2a19a070-d68c-452a-96b5-86f918758136` | *(empty string `""` in DB)* | No |
| 10 | `372d0bf0-d551-441b-a8b2-6d88a6ef21dd` | *(empty string `""` in DB)* | No |
| 11 | `93a44792-dd47-4a7b-a9d3-6a1fa6304606` | *(empty string `""` in DB)* | No |
| 12 | `f71b76b0-1ec8-4ca0-a99a-d1a97a2cc0c7` | *(empty string `""` in DB)* | No |
| 13 | `24274087-cc10-4e50-abb5-d3ec3b2d0471` | *(empty string `""` in DB)* | No |
| 14 | `33cfdcb7-9e3c-41e0-909c-61cc84d8d432` | *(empty string `""` in DB)* | No |
| 15 | `26334144-f463-42b8-9444-d4ee594a2b1b` | *(empty string `""` in DB)* | No |
| 16 | `244137a8-fd52-4fa9-b93d-5fe87e3ec709` | *(empty string `""` in DB)* | No |
| 17 | `0e864224-7b13-45d7-81b3-5f0cb6285e72` | *(empty string `""` in DB)* | No |
| 18 | `56fb6975-593a-4940-ba99-6bf0936210fe` | *(empty string `""` in DB)* | No |
| 19 | `3e03e3da-23a0-4ce0-8837-8758838daeeb` | *(empty string `""` in DB)* | No |
| 20 | `6c93a00a-2378-4b98-b402-c728db5484f4` | *(empty string `""` in DB)* | No |
| 21 | `d45034e3-fe9c-495f-831d-8842330f63c5` | *(empty string `""` in DB)* | No |
| 22 | `7a14b775-bc14-49d8-8204-ac6f321afb0b` | *(empty string `""` in DB)* | No |
| 23 | `2cc6760d-f5c1-48cd-b58c-a94d5d591a65` | *(empty string `""` in DB)* | No |
| 24 | `ed309371-d2ba-499e-9f6a-a8db00c84894` | *(empty string `""` in DB)* | No |
| 25 | `c92357b0-e7e1-4044-ae39-a7ca86fb9fa8` | *(empty string `""` in DB)* | No |
| 26 | `4a224e6e-cceb-401e-bec8-a55d8dd6ec5d` | *(empty string `""` in DB)* | No |
| 27 | `a16b81bd-557d-42de-a2f5-b5a38f9e8071` | *(empty string `""` in DB)* | No |
| 28 | `19ce5b4e-c17e-4bc4-ba2c-b9ea59c86298` | *(empty string `""` in DB)* | No |
| 29 | `2938940e-5605-415b-91e8-98611ab823aa` | *(empty string `""` in DB)* | No |
| 30 | `9b6bf724-e122-41ed-a8b4-96b8bd72efb3` | *(empty string `""` in DB)* | No |
| 31 | `394e2214-e8f9-4a9b-b86d-c01ee605f44d` | *(empty string `""` in DB)* | No |
| 32 | `476c884d-b6d9-40f1-aac8-932a7f6d6944` | *(empty string `""` in DB)* | No |
| 33 | `41b74a4a-cb79-442f-82d3-c5da42fcb8f2` | *(empty string `""` in DB)* | No |
| 34 | `3cc5a4d3-bb34-4088-a47b-90b11f4586ac` | *(empty string `""` in DB)* | No |
| 35 | `2f3b005d-334d-45a7-b25d-907f85a0fdad` | *(empty string `""` in DB)* | No |
| 36 | `5388c519-4efc-4381-987b-8be50dfb00e6` | *(empty string `""` in DB)* | No |
| 37 | `37d6dd6c-b17a-4562-b1de-8a2ec8e0c653` | *(empty string `""` in DB)* | No |
| 38 | `0f544253-c919-4a45-907a-fd9d6ff0fd8a` | *(empty string `""` in DB)* | No |
| 39 | `18d9f59e-ae4d-45b1-81b7-5a6ba09945ac` | *(empty string `""` in DB)* | No |
| 40 | `49aadcba-45af-49de-b930-ae3c3f2fdeb5` | *(empty string `""` in DB)* | No |
| 41 | `b69a7a2d-b9ad-4014-aea3-d6f6d118dde9` | *(empty string `""` in DB)* | No |
| 42 | `cc344db0-4f05-4459-b22f-52ce3d5f8976` | *(empty string `""` in DB)* | No |
| 43 | `6fce2735-9d5e-4920-9ef1-1beeb9c88121` | *(empty string `""` in DB)* | No |
| 44 | `63437dfb-f523-42ce-b5df-18fd3497ff17` | *(empty string `""` in DB)* | No |
| 45 | `ea2869d6-795e-45a3-93f0-16bab3b06f58` | *(empty string `""` in DB)* | No |
| 46 | `e5993f44-be92-4668-81a1-f7083442cebd` | *(empty string `""` in DB)* | No |
| 47 | `e61a870d-ef41-4041-97a6-0da6205621a1` | *(empty string `""` in DB)* | No |
| 48 | `a60a4347-354c-4637-95da-0cfa0c0e4baf` | *(empty string `""` in DB)* | No |
| 49 | `1f2478d4-b326-4a3b-a72b-f7a0b1eb1ae9` | *(empty string `""` in DB)* | No |
| 50 | `e1f53909-949e-41a8-86bf-f57f9af96beb` | *(empty string `""` in DB)* | No |
| 51 | `21edbede-c22d-4514-bf46-0bf9befd611e` | *(empty string `""` in DB)* | No |
| 52 | `325ba7f8-17d5-4de5-9749-0af01c4346a2` | *(empty string `""` in DB)* | No |
| 53 | `8ef42259-b7dc-424e-8e79-0a4f107c378f` | *(empty string `""` in DB)* | No |
| 54 | `743dfc52-7b40-4bff-99ac-06fc23d684ee` | *(empty string `""` in DB)* | No |
| 55 | `b2dd1a26-df08-43ec-85ed-060ce56d6fab` | *(empty string `""` in DB)* | No |
| 56 | `ea13bcdc-31ce-4efb-a681-fd0a8fef7062` | *(empty string `""` in DB)* | No |
| 57 | `35ddb8ca-d8df-4527-b3d2-02ecf2999f1b` | *(empty string `""` in DB)* | No |
| 58 | `207d325c-1a30-42dc-a08c-01564a7dc845` | *(empty string `""` in DB)* | No |
| 59 | `cf5b7e13-0142-4712-8ebe-fcaac75ff739` | *(empty string `""` in DB)* | No |
| 60 | `d87c9688-21c7-4c64-a7e0-24bee26a40e7` | *(empty string `""` in DB)* | No |
| 61 | `fd725f88-a8d9-4a8e-99ca-26c3c9bb6124` | *(empty string `""` in DB)* | No |
| 62 | `c8cdd289-4747-4afa-9960-f57478f269f2` | *(empty string `""` in DB)* | No |
| 63 | `d4938cbd-e124-412e-a930-e3dd4f15cf9c` | *(empty string `""` in DB)* | No |
| 64 | `c5a58aab-ea31-4da9-b869-e47977cdafb3` | *(empty string `""` in DB)* | No |
| 65 | `816b82b5-aeb3-4edc-8015-e58c73c16910` | *(empty string `""` in DB)* | No |
| 66 | `6f0724b2-01f0-4bf6-8363-48e2c86babd8` | *(empty string `""` in DB)* | No |
| 67 | `7b9de26b-e6cc-4558-b306-e7e6b9230ea1` | *(empty string `""` in DB)* | No |
| 68 | `7e02e3b9-5a66-4648-9e49-3fa8e88a689e` | *(empty string `""` in DB)* | No |
| 69 | `c13d1f8d-135f-429d-a7ce-e7fd35e51418` | *(empty string `""` in DB)* | No |
| 70 | `f95afbb9-55d3-4eb9-b65f-ec5d68467b96` | *(empty string `""` in DB)* | No |
| 71 | `49bd8b87-71c4-4ad3-b638-f15bd5062c41` | *(empty string `""` in DB)* | No |
| 72 | `b933d54e-b29d-4f8e-9c76-3c22337e6a32` | *(empty string `""` in DB)* | No |
| 73 | `18a8f564-b5de-42b2-aa45-f51ba1000ceb` | *(empty string `""` in DB)* | No |
| 74 | `dbaef0e1-286a-438b-92af-39665cd8ad33` | *(empty string `""` in DB)* | No |
| 75 | `5c7f58eb-9983-4030-a782-37aad4f8ee95` | *(empty string `""` in DB)* | No |
| 76 | `f24b44e9-bee1-4d1f-8633-378cd268640b` | *(empty string `""` in DB)* | No |
| 77 | `cfee618c-e058-4ab6-b1b2-324d04ffc44c` | *(empty string `""` in DB)* | No |
| 78 | `1adca98d-c597-4cf5-9f75-2ee65d89d619` | *(empty string `""` in DB)* | No |
| 79 | `0f712eee-4912-4cd4-b9f1-2e3b4df7bce8` | *(empty string `""` in DB)* | No |
| 80 | `4b5d310f-f74e-4f5b-9381-dff3fe790efd` | *(empty string `""` in DB)* | No |
| 81 | `ee619fce-2b92-4ef0-bf9d-ae50a56e3608` | *(empty string `""` in DB)* | No |
| 82 | `54d3bbac-d6e5-43b3-9d61-8a28c2560056` | `000` | No |
| 83 | `310394ac-4302-4b64-aaf5-0c39bcc93054` | `6S` | No |
| 84 | `963bf612-2306-4103-a448-3a79c897b636` | `6S` | No |
| 85 | `3c7904fd-76ee-42af-aa8f-d328ab431faa` | `9P` | No |
| 86 | `8d3df377-cb67-4890-8988-bca04189f1be` | `A3` | No |
| 87 | `5766aa08-c6ce-42f2-830f-0b39625e17c5` | `ATH` | No |
| 88 | `264bd958-4f14-462b-87c4-059508e0fdfd` | `B8` | No |
| 89 | `0c525023-8ce6-4ea3-ba95-3e80e9f00ce3` | `BA` | No |
| 90 | `6d6e05c6-ed36-49da-ae2d-b43ef105fc14` | `CZ` | No |
| 91 | `202d14d8-6802-4ec0-a0ed-52e460db9446` | `EK` | No |
| 92 | `07782788-8b14-454f-80ba-4f454cada7a4` | `ER` | No |
| 93 | `df13c2b3-a54d-49f4-a6f9-3f2e2046e52f` | `ET` | No |
| 94 | `a9275669-6267-47b4-9a5d-fe9b6121fd4f` | `EY` | No |
| 95 | `89e80cdb-2cfb-4d9d-baff-fb4595026419` | `F3` | No |
| 96 | `530af673-4319-429d-a300-911a261fd5b1` | `FZ` | No |
| 97 | `a9c9889c-fd50-4b2b-bd74-47d80958b724` | `G8` | No |
| 98 | `7e78061e-2f7a-479d-9a0b-e5011f1f1737` | `G9` | No |
| 99 | `fc291ea3-9787-425e-a7fd-67b127dca3e8` | `GA` | No |
| 100 | `4c7ed787-624b-4b25-9985-221275e90ae0` | `GF` | No |
| 101 | `9eae75ed-8608-4aaf-9788-f79f2d7edefd` | `ISB` | No |
| 102 | `d2574195-e5fc-4486-bb0b-bd49788ec059` | `J9` | No |
| 103 | `8f695e6d-b2c3-4f80-9176-3eed13da9bd4` | `KU` | No |
| 104 | `1016f77d-b9f2-46a8-bbb6-654a3aea97a0` | `LH` | No |
| 105 | `4576321a-72d0-4eb3-a23f-d7d2111caad7` | `ME` | No |
| 106 | `d2ed3e35-d3b2-408e-937d-2aca6e3e02c6` | `MS` | No |
| 107 | `fe6be36f-603a-4efa-8505-4e5d6308b44f` | `NL` | No |
| 108 | `41e2efaa-e253-408a-bc57-eed5e506ab16` | `OV` | No |
| 109 | `846de5c1-bb40-4b82-a4c5-515c18986106` | `PA` | No |
| 110 | `c67f03d1-ea47-4f01-a302-e8b4c7d96843` | `PC` | No |
| 111 | `bbfbc14e-4dd5-4dd6-b854-cc04ed5c7abb` | `PF` | No |
| 112 | `84fa871b-5a77-4941-9866-75bcca04473f` | `PK` | No |
| 113 | `6891b933-691c-4d60-bad2-861b43e4d763` | `QR` | No |
| 114 | `5569a643-754f-4dc0-8ce9-e5d7486df2c0` | `QZ` | No |
| 115 | `3bf1947d-300c-4245-b1ae-75fbfb59cf70` | `RJ` | No |
| 116 | `f3d69e7b-389e-40ff-a001-f32135e59a9a` | `RT` | No |
| 117 | `b9de7ca2-8253-4ff3-9c81-95cac72ff9cd` | `RX` | No |
| 118 | `8db36288-673f-4eac-8809-6054b88a1423` | `SM` | No |
| 119 | `21319639-90c5-4667-8970-0f2d62f9421e` | `SV` | No |
| 120 | `f5effc13-b8a7-4c6a-b338-599590e41e97` | `TK` | No |
| 121 | `2e05b9ab-8b12-43f3-8070-9a5cea5db9a3` | `TT` | No |
| 122 | `d6b5a238-96ea-4b59-b783-99b1f6cca4fa` | `UL` | No |
| 123 | `499dc43a-218a-4e3b-a26d-e4f8824519f3` | `VF` | No |
| 124 | `77f77812-4f1f-493e-bdb3-c52bc768ea85` | `WY` | No |
| 125 | `335767f2-de55-4ef2-b521-87abdbd7203c` | `XY` | No |

---

## 7. Master Airports Catalog — All 70 Entries (`AccomodationVoucher.aspx` `ddlDepPKFrom/To` & `ddlDepKSAFrom/To`)

| # | XPO `Oid` (GUID) | Airport Code (`text`) | Active in 305 Umrah Feed? |
|---:|---|---|---|
| 1 | `bf99cd62-c4f2-4815-98a0-8eed20a432ef` | `ADD` | No |
| 2 | `2131aad9-ef89-4957-a761-4f51aa10531a` | `AHB` | No |
| 3 | `cc1ed8ff-8fc2-48ba-9780-af9232f9b3aa` | `AJF` | No |
| 4 | `116c001c-cf8a-4b36-bd11-979e434bb195` | `AMM` | No |
| 5 | `5597c3f7-a866-42ce-aaf7-4b8487a15d56` | `ASM` | No |
| 6 | `10d2ca4d-3758-4655-a659-fff360c6d172` | `ATH` | No |
| 7 | `6adcc324-d96f-48ea-b2fa-8e093a3df409` | `AUH` | No |
| 8 | `314bbd9c-4470-4e46-9b54-ad4f19d532e1` | `BAH` | No |
| 9 | `b0e70aa2-d5c5-4f99-bccf-e04999b94c9a` | `BCN` | No |
| 10 | `84f1fe0e-8549-4177-a8ca-3c8d32dee926` | `BEY` | No |
| 11 | `8f869872-fca1-4362-8f14-e3717d6b0f6d` | `BGW` | No |
| 12 | `f4269588-9d19-48f0-ad98-64d2e0da5dfc` | `BGW` | No |
| 13 | `bfff0227-988f-43d7-8b1c-777691f6aff6` | `CAI` | No |
| 14 | `d0a3d688-eaa7-44ab-bc6b-64218c75cc29` | `CAN` | No |
| 15 | `c6a0c649-9d8d-4ebe-9f69-4ed85dd9a255` | `CDG` | No |
| 16 | `3b299050-0616-43b6-9922-118796150cdd` | `CGK` | No |
| 17 | `7d39f139-6cc6-4602-9960-25b200ce9137` | `CGK` | No |
| 18 | `bc39f65d-4cb2-480c-95ec-9e0d0e64a730` | `CMB` | No |
| 19 | `9b4ce50d-4cdc-4a78-ae5e-b4422463ad43` | `CMM` | No |
| 20 | `9472ff68-7786-4633-ae36-95209ca30b4f` | `CPH` | No |
| 21 | `6d6f4dd7-9fae-4463-918a-a9fb007a57db` | `DMM` | No |
| 22 | `50dee832-28ad-4f2d-b9fc-4162e77fc5cb` | `DOH` | No |
| 23 | `5f5c7382-6073-4798-821d-6275d5058bda` | `DWC` | No |
| 24 | `6bd02e62-122d-49c4-a01d-719f2b2969b2` | `DXB` | No |
| 25 | `b90298d2-d13f-4254-bd4a-85f1e7449342` | `ELQ` | No |
| 26 | `9bbe89e5-a6a6-4906-9def-b70de5e5b37d` | `ESB` | No |
| 27 | `4dfb2c7b-338e-40ce-ac0c-f3c47f625fad` | `FCO` | No |
| 28 | `35bc7865-a9be-43ee-810a-b0e5b9cc63a4` | `FRA` | No |
| 29 | `029a9757-6931-47e1-a0bc-da1c2a6121d5` | `FSD` | No |
| 30 | `fbf118cc-52ba-4630-9152-a0e9aaf3df77` | `FZ` | No |
| 31 | `1c947a0d-0605-41fd-9f5c-bd54fa0afb83` | `GIZ` | No |
| 32 | `b89ad3ff-2d9d-4cf4-ad23-8f0f4ac87bda` | `GVA` | No |
| 33 | `d3715865-7ee5-4c8e-936b-65a630d603c1` | `GYD` | No |
| 34 | `d6f56682-a571-4e2d-922f-02318b002036` | `IAD` | No |
| 35 | `c1f7e1ac-afce-483a-8947-859a9a782c41` | `ISB` | **Yes — `ISB` (SectorFrom, 35 pkgs)** |
| 36 | `f087aaa6-689d-4ed3-9773-54c6a97944a2` | `IST` | No |
| 37 | `29453879-614f-4ab3-b7f8-620459693220` | `JED` | **Yes — `JED` (SectorTo, 305 pkgs)** |
| 38 | `b135cdfe-720c-4bd4-b3cb-f15a5c949b5d` | `JFK` | No |
| 39 | `f8f5af69-9a8d-4e0c-91c8-d038465cf3ea` | `JNB` | No |
| 40 | `59bfc750-b3cf-460e-9e86-c9e8bebb7be1` | `KHI` | **Yes — `KHI` (SectorFrom, 4 pkgs)** |
| 41 | `804298f9-5b1d-4630-a4c5-041eb8a75a30` | `KUL` | No |
| 42 | `e4dec0fa-3056-42d0-8ade-a0ec2f5d80cc` | `KWI` | No |
| 43 | `2171e2a9-3f33-49c8-a4cb-07e4aa160eed` | `LHE` | **Yes — `LHE` (SectorFrom, 260 pkgs)** |
| 44 | `195d61ab-4feb-4ec4-b0b8-6ed14259a2c9` | `LHR` | No |
| 45 | `a816acc0-941b-4c03-b634-d6c27361eb07` | `LYP` | No |
| 46 | `4fe02024-fa69-4ea6-bb23-58b39b56e08d` | `MAD` | No |
| 47 | `a7f6fd26-fb00-4e95-b13c-4ce6c968da42` | `MAD` | No |
| 48 | `7f39e15c-b714-43b7-aeea-5211b6449763` | `MAN` | No |
| 49 | `664cd134-b555-4de8-ba3b-c714a4587c5b` | `MCT` | No |
| 50 | `06fc9dba-bcc8-42ea-996f-611e22aba259` | `MED` | No |
| 51 | `499eeecf-0bc5-4196-aa71-192528c1455a` | `MRU` | No |
| 52 | `32bb2cc5-f63a-447f-9471-3462878d2a27` | `MUC` | No |
| 53 | `2f8afcc8-8628-4461-a947-e39e975e581d` | `MUX` | **Yes — `MUX` (SectorFrom, 6 pkgs)** |
| 54 | `3cfe14d5-fa21-43c8-9092-0da25e3133a0` | `MXP` | No |
| 55 | `fe0643f3-3a49-4623-bb63-11446b9a6c12` | `NBO` | No |
| 56 | `35a2e276-cd58-498e-bdd5-a6f592031afb` | `PAR` | No |
| 57 | `ceaaf85f-9739-4097-94c1-28a7c27f2272` | `PEW` | No |
| 58 | `c9da9641-9425-407b-b3a5-71114b7f7c7d` | `RKT` | No |
| 59 | `0e00b2b4-b47c-4efc-a074-1f8ab28e84c4` | `RUH` | No |
| 60 | `bce2200c-217d-4cc2-99f9-7ba547fbd119` | `SAW` | No |
| 61 | `07719e0c-6192-404b-9d0d-90ed96658f29` | `SHJ` | No |
| 62 | `30c9fff2-de90-4e5f-8e5e-175db929eb65` | `SHR` | No |
| 63 | `136524ae-ebc7-4a6d-9e8f-a20c2a77e902` | `SKT` | No |
| 64 | `434a1a4f-f6e2-451d-a684-592d2d77b954` | `SLL` | No |
| 65 | `c2f166f9-a34c-4dc6-a6c1-4b786f433286` | `SSH` | No |
| 66 | `8c9c8a92-ad81-4b8f-b36c-dd0473a4d87b` | `TIF` | No |
| 67 | `716ced8c-14e5-4831-9b78-ab5c4f9336ea` | `TUU` | No |
| 68 | `f11f3ef4-4963-494b-a68d-a2993aa2bf1e` | `UET` | No |
| 69 | `2cf4d4e4-03f5-4f0b-9125-c9d8bced1a5b` | `YNB` | No |
| 70 | `6fc073e2-b92e-4721-bf84-023255f1481c` | `YYZ` | No |

- **Feed-to-Master Parity Check**: Missing active feed airlines from 125-airline list: **2** (`9P`=`2a715dfb-74f5-4182-8af6-254159deda7e`, `SV`=`eec1576d-ec41-47ff-b306-13a30d54f959`); missing active feed airports from 70-airport list: **0** (100% matched!).

---

## 8. Mahram / Family Relations (17), Gender GUIDs (2) & Operational Filter Enums

### 8.1 `Relations` — All 17 Mahram / Family Relation Records (`GET /CRM/TRV/NewQuickBookingCB.aspx?QueryType=Relations`)

| # | XPO `Oid` (GUID) | Relation Title (Verbatim, Incl. Spelling Typos) |
|---:|---|---|
| 1 | `3a7c7d94-50d5-4707-b918-70b18068d353` | ` ---` |
| 2 | `cef23dd7-7f61-4803-b737-f2c024811863` | `Brother` |
| 3 | `3c732787-2fa1-45c7-b260-dc46ef31db21` | `Father` |
| 4 | `201a6244-2ab9-4b39-8257-073472d5ea6f` | `Father In Law` |
| 5 | `bad0ffc9-3641-4223-a38b-4e0e30897fe3` | `Grand Father` |
| 6 | `d924800c-71a0-429d-beee-4a45e0135d1e` | `Grand Son` |
| 7 | `f1233581-3b18-4334-a0b1-b20e5d1f2146` | `Husband` |
| 8 | `eb5edab4-d5eb-4a77-a727-5866daa81871` | `Mother`s brother` |
| 9 | `680dd372-bc59-4dbc-b8b1-c71d0e88481e` | `Newphew` |
| 10 | `c7801775-afea-45a4-a65f-cb5985113831` | `Niece` |
| 11 | `47802fcd-07fc-465e-8096-03f2288845df` | `Safe Companion` |
| 12 | `9ccc4f46-f97b-4218-87ba-abdcff3a91f5` | `Self` |
| 13 | `cc3c0cca-40cc-4d7b-a2d0-549e025777f8` | `Son` |
| 14 | `611c8bda-078e-4e03-be56-79e1edea54fa` | `Son InLaw` |
| 15 | `bb132b7a-22ac-4eb3-9dc5-056b575d6a73` | `Step Father` |
| 16 | `8fcfe1b1-d0b1-43e7-bbdf-bc27da59fcfe` | `Uncle` |
| 17 | `63c51e6e-f8b2-4c67-90a9-3f32659d9721` | `Women Group` |

### 8.2 `MutGender` — XPO Gender Lookup GUIDs (`NewQuickBooking.aspx`)

| Gender | XPO `Oid` (GUID) | Notes |
|---|---|---|
| `Male` | `0FD93307-350A-45A3-8A21-76F5872738CA` |Note: `onInitNewRow` bugs out by setting `rowInfo.data.Gender = 1` instead of this GUID! |
| `Female` | `BDF3AAC9-FFBD-4718-8D6F-B49FBA84073C` | Standard XPO `Gender` lookup row |

### 8.3 CRM Branch, KSA Operational Report & XtraReports Export Enums

| Domain / Control | Key / Value | Display Label |
|---|---|---|
| **CRM Branch** (`ddlBranch`) | `34895620-4e39-4d64-addd-8620b55b1f87` | `Islamabad` *(plus Sahiwal HQ & Lahore Johar Town branch on ledger header)* |
| **KSA Report Type** (`ddlReportType`) | `ArrivalIntimation` | `Arrival Intimation` |
| **KSA Report Type** (`ddlReportType`) | `CheckinMakkah` | `Makkah Checkin` |
| **KSA Report Type** (`ddlReportType`) | `CheckoutMakkah` | `Makkah Checkout` |
| **KSA Report Type** (`ddlReportType`) | `CheckinMedinah` | `Madinah Checkin` |
| **KSA Report Type** (`ddlReportType`) | `CheckoutMedinah` | `Madinah Checkout` |
| **KSA Report Type** (`ddlReportType`) | `DepartureIntimation` | `Departure Intimation` |
| **KSA Report City** (`ddlCity`) | `0` | `Makkah` |
| **KSA Report City** (`ddlCity`) | `1` | `Madinah` |
| **KSA Transfer Filter** (`ddlTransfer`) | `0` | `Both` |
| **KSA Transfer Filter** (`ddlTransfer`) | `1` | `City` |
| **KSA Transfer Filter** (`ddlTransfer`) | `2` | `Airport` |
| **KSA Voucher Status** (`ddlStatus`) | `Both` | `Both` |
| **KSA Voucher Status** (`ddlStatus`) | `Final` | `Final` |
| **KSA Voucher Status** (`ddlStatus`) | `Draft` | `Draft` |
| **XtraReports Export** (`SaveFormat`) | `pdf` | `PDF` |
| **XtraReports Export** (`SaveFormat`) | `xls` | `XLS` |
| **XtraReports Export** (`SaveFormat`) | `xlsx` | `XLSX` |
| **XtraReports Export** (`SaveFormat`) | `rtf` | `RTF` |
| **XtraReports Export** (`SaveFormat`) | `docx` | `DOCX` |
| **XtraReports Export** (`SaveFormat`) | `mht` | `MHT` |
| **XtraReports Export** (`SaveFormat`) | `html` | `HTML` |
| **XtraReports Export** (`SaveFormat`) | `txt` | `Text` |
| **XtraReports Export** (`SaveFormat`) | `csv` | `CSV` |
| **XtraReports Export** (`SaveFormat`) | `png` | `Image` |
| **Bookings / Vouchers `<select id="ddlStatus">`** | `""`, `"0"`, `"1"`, `"2"` | `All`, `Draft`, `Final`, `Void` |
| **Bookings / Vouchers `<select id="ddlRecords">`** | `TOP 50`, `TOP 100`, `TOP 250`, `TOP 500`, `ALL` | `50`, `100`, `250`, `500`, `All` |
