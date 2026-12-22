# 06 — Live Inventory Catalog Census & Inclusions Matrix

> **Snapshot Timestamp**: `2026-12-21T03:13Z–04:20Z` (Pass-1 + Pass-2 Complete Census) · **Sources**: Complete unpaginated dump of all **`205` active upstream `UG-*` groups (`3,443` `UP-*` packages, `7,631` seats)** on `fullumrahpackage.com` + all `107` `/api/v1/groups` rows (`105` active + `2` sold-out) + both `GET /api/v1/filters` (`3,515`) & `GET /api/v1/filters?soldOut=false` (`3,443`) + `GET /api/v1/hotels` (`19`) + `chunks/9153` local WebP photo manifests (`21` folders) + `sitemap.xml` (`3,463` URLs).

---

## 1. Macro Inventory Census (Visible vs Hidden Groups Reconciled 100%)

| Dimension | `/api/v1/packages` (`soldOut=false`) & FUP `/api/groups` | `/api/v1/filters` (All incl. Sold-Out) | `/api/v1/groups?soldOut=false` (Visible `51.2%`) | Hidden from `/groups` (`PackageTitle` Collisions) |
| :--- | ---: | ---: | ---: | ---: |
| **Total Packages (`UP-*`)** | **3,443** (matches `sitemap.xml` & FUP 1:1) | **3,515** (`+72` sold-out) | **1,798** (`52.22%`; header reports `3,443`) | **1,645** active (`47.78%`) + `36` sold-out |
| **Total Groups (`UG-*`)** | **205** active (`UG-101727`..`UG-101996`) | **209** (`205` active + `4` sold-out) | **105** active (`107` incl. `UG-101770`, `UG-101772`) | **100** active (`48.78%`) + `2` sold-out |
| **Departure Window** | `2026-12-24` → `2027-02-27` (returns through `2027-03-19`) | Same | Same | `2027-01-01` → `2027-02-27` (`83` Jan + `17` Feb) |
| **Price Range (Sharing Adult)** | **PKR 225,099 – 439,899** | **PKR 225,099 – 439,899** | **PKR 226,099 – 319,399** *(starting prices)* | **PKR 225,099 – 312,199** (`55` groups cheaper than visible winner!) |
| **Total Live Airline Seats** | **7,631 seats** (`100.0%`) | **7,631 seats** | **3,254 seats** (`42.64%`; `min: 1`, `max: 51`) | **4,377 seats** (**`57.36%` of all live seats!**) |
| **Active Offers / Featured** | `0` offers / `0` featured | `0` offers / `0` featured | `0` offers / `0` featured | `0` offers / `0` featured |

### Complete Breakdown by Gateway, Airline, Month & Night Split (`205` Active Groups / `3,443` Active Packages)

| Axis | Full Active Catalog (`205` Groups · `3,443` Pkgs · `7,631` Seats) | Visible in `/groups` (`105` Groups · `1,798` Pkgs · `3,254` Seats) | Hidden from `/groups` (`100` Groups · `1,645` Pkgs · `4,377` Seats) |
| :--- | :--- | :--- | :--- |
| **Lahore (`LHE → JED`)** | **`144` groups** · **`2,419` pkgs** (`+54` sold-out = `2,473`) · **`6,058` seats** | `59` groups · `1,014` pkgs · `2,056` seats | **`85` groups** · **`1,405` pkgs** · **`4,002` seats (`66.1%` hidden!)** |
| **Karachi (`KHI → JED`)** | **`44` groups** · **`737` pkgs** (`+18` sold-out = `755`) · **`1,226` seats** | `37` groups · `625` pkgs · `1,016` seats | **`7` groups** · **`112` pkgs** · **`210` seats** *(incl. all 3 `PKR 225,099` blocks!)* |
| **Multan (`MUX → JED`)** | **`17` groups** · **`287` pkgs** (`0` sold-out) · **`347` seats** | `9` groups · `159` pkgs · `182` seats | **`8` groups** · **`128` pkgs** · **`165` seats** |
| **Saudia (`SV`)** | **`147` groups** · **`2,469` pkgs** (`+18` sold-out = `2,487`) · **`6,124` seats** | `61` groups · `1,048` pkgs · `2,097` seats | **`86` groups** · **`1,421` pkgs** · **`4,027` seats** |
| **PIA (`PK`)** | **`31` groups** · **`516` pkgs** (`0` sold-out) · **`881` seats** | `29` groups · `484` pkgs · `821` seats | **`2` groups** · **`32` pkgs** · **`60` seats** *(27 extra survived via `PK\|` vs `PIA\|`!)* |
| **AirBlue (`PA`)** | **`27` groups** · **`458` pkgs** (`+54` sold-out = `512`) · **`626` seats** | `15` groups · `266` pkgs · `336` seats | **`12` groups** · **`192` pkgs** · **`290` seats** |
| **Months (`Dec` / `Jan` / `Feb`)** | **Dec 26**: `3`g/`55`p/`10`s (`+36` sold-out) \| **Jan 27**: `157`g/`2,628`p/`5,714`s (`+36` sold-out) \| **Feb 27**: `45`g/`760`p/`1,907`s | Dec: `3`g/`55`p/`10`s \| Jan: `74`g/`1,272`p/`2,157`s \| Feb: `28`g/`471`p/`1,087`s | Dec: `0` active \| **Jan**: `83`g/`1,356`p/`3,557`s \| **Feb**: `17`g/`289`p/`820`s |
| **Exact Night Splits (`3,443` pkgs)** | **`20N (12M + 8Md)`**: `2,646` pkgs \| **`14N (7M + 7Md)`**: `253` \| **`20N (10M + 10Md)`**: `208` \| **`19N (11M + 8Md)`**: `152` \| **`21N (12M + 9Md)`**: `68` \| **`28N (17M + 11Md)`**: `68` \| **`18N (10M + 8Md)`**: `48` | — | — |

---

## 2. Airline Baggage Matrix (Verified Across 100% of `3,443` Packages / `205` Active Groups)

| Airline | Outbound Baggage | Return Baggage | Active Groups / Packages | UI Display Note |
| :--- | :--- | :--- | ---: | :--- |
| **Saudi Arabian Airlines (`SV`)** | `23` (23 kg) | **`23+23` (2 × 23 kg = 46 kg!)** | **`147 / 147` groups (`2,469` pkgs — 100%)** | Detail page explicitly renders `Baggage 2 × 23 kg` on return leg; group summary card shows only outbound `23 kg`! |
| **PIA (`PK`)** | `30` (30 kg) | `30` (30 kg) | **`31 / 31` groups (`516` pkgs — 100%)** | Uniform 30 kg both ways |
| **AirBlue (`PA`)** | `20` (20 kg) | `20` (20 kg) | **`26 / 27` groups (`440` pkgs)** | Standard 20 kg both ways |
| **AirBlue (`PA`) exception** | `20` (20 kg) | **`30` (30 kg)** | **`1 / 27` group (`18` pkgs, `LHE`)** | Asymmetric higher return baggage on 1 Lahore AirBlue group |

---

## 3. Complete Hotel Catalog (All 19 API Hotels + 6 Local-Gallery-Only UI Hotels = 25)

| City | Hotel Name | API Slug | Distance | Shuttle | `orSimilar` | Active Pkgs | From PKR | Local WebP Photos |
| :--- | :--- | :--- | :---: | :---: | :---: | ---: | ---: | ---: |
| **Makkah** | Mira Shaeb | `makkah-mira-shaeb` | `450 m` | No | Yes | 820 | 251,999 | 13 |
| **Makkah** | Mather Al Jiwar | `makkah-mather-al-jiwar` | `550 m` | No | Yes | 411 | 278,099 | 14 |
| **Makkah** | Mukaram Hijra | `makkah-mukaram-hijra` | `650 m` | No | Yes | 615 | 265,899 | 5 |
| **Makkah** | Fundaq Haris Mohad Ba Haris | `makkah-fundaq-haris-mohad-ba-haris` | `850 m` | No | Yes | 1,025 | 247,999 | 28 |
| **Makkah** | Land Premium / Lolo Tauheed | `makkah-land-premium-lolo-tauheed` | `1,100 m` *(Hijra Rd)* | **Yes** | Yes | 56 | 246,299 | 5 (`/hotel-photos-own/*`!) |
| **Makkah** | Maysan Fiddi | `makkah-maysan-fiddi` | `null` *(Ibrahim Khalil Rd)* | **Yes** | Yes | 410 | 225,099 | 1 *(API `makkah.png` only)* |
| **Makkah** | Zad Al Bait | `makkah-zad-al-bait` | `null` *(FUP `"850 MERTER"` typo!)* | No | Yes | 66 | 250,799 | 13 |
| **Makkah** | Hadaya Kubra | `makkah-hadaya-kubra` | `null` *(FUP `""`)* | No | Yes | 40 | 247,799 | 1 *(API `makkah.png` only)* |
| **Makkah** | Hotel Number One 3 | `makkah-hotel-number-one-3` | `null` | **Yes** | No | 0 | `null` | 15 |
| **Makkah** | Hotel Number One 3 / Maysan Fiddi | `makkah-hotel-number-one-3-maysan-fiddi` | `null` | **Yes** | No | 0 | `null` | 0 *(API-only, `images: []`)* |
| **Makkah** | Maysan Fiddi / Hotel Number One 3 | `makkah-maysan-fiddi-hotel-number-one-3` | `null` | **Yes** | No | 0 | `null` | 1 *(API `makkah.png` only)* |
| **Makkah** | Mather Al Jiwar 41 *(UI gallery only)* | *(not in API)* | — | — | — | — | — | 14 |
| **Makkah** | Nazeel Al Mashaer - Land Premium *(UI only)* | *(not in API)* | — | — | — | — | — | 9 |
| **Madinah** | Abraj Tabah Silver | `madinah-abraj-tabah-silver` | `200 m` | No | Yes | 410 | 296,999 | 13 |
| **Madinah** | Shaza Zafrani | `madinah-shaza-zafrani` | `400 m` | No | Yes | 820 | 262,199 | 33 |
| **Madinah** | Diyar Al Aws | `madinah-diyar-al-aws` | `450 m` | No | Yes | 614 | 256,799 | 6 |
| **Madinah** | Mahad Al Madina 2 | `madinah-mahad-al-madina-2` | `500 m` | No | Yes | 466 | 253,799 | 9 |
| **Madinah** | Shaza Aman | `madinah-shaza-aman` | `750 m` | No | Yes | 210 | 247,999 | 13 |
| **Madinah** | Shaza Munawra | `madinah-shaza-munawra` | `800 m` | No | Yes | 412 | 251,999 | 18 |
| **Madinah** | Shaza Hijra | `madinah-shaza-hijra` | `850 m` | No | Yes | 266 | 226,899 | 18 |
| **Madinah** | Retaj Al Madina | `madinah-retaj-al-madina` | `1,200 m` | **Yes** | Yes | 245 | 225,099 | 58 |
| **Madinah** | Arjawan Madina *(UI gallery only)* | *(not in API)* | — | — | — | — | — | 7 |
| **Madinah** | Shaza Aman Shaza Barka *(UI gallery only)* | *(not in API)* | — | — | — | — | — | 19 |
| **Other (`null`)** | Hiba Hijra 6 *(UI gallery only)* | *(not in API)* | — | — | — | — | — | 8 |
| **Other (`null`)** | Hiba Hijra 6 Bhright Hotel *(UI only)* | *(not in API)* | — | — | — | — | — | 8 |

---

## 4. Exhaustive Explicit, Implicit & Absent Inclusions Audit

One of the highest-value findings for sales & competitive positioning is distinguishing what Jinnah **explicitly structures in its API & package cards** vs what it **claims only in site-wide marketing copy** vs what is **completely absent**:

| Inclusion Item | Status | Exact Where / Field Observed |
| :--- | :--- | :--- |
| **Direct Return Flights (`KHI`/`LHE`/`MUX` ↔ `JED`)** | **Explicit (API + UI)** | `outbound` & `return` leg objects on every package/group; listed under *"What's included"* (`Return flights SV-739 / SV-734`) |
| **Makkah & Madinah Hotel Accommodation (`or similar`)** | **Explicit (API + UI)** | `makkahHotel`, `madinahHotel`, `makkahNights`, `madinahNights`; note **`orSimilar: true` on 16/16 active hotels!** |
| **Airline Checked Baggage** | **Explicit (API + UI)** | `outbound.baggage` & `return.baggage` (`20`, `23`, `23+23`, `30` kg) |
| **Taif Ziyarat** | **Explicit Complimentary Gift (100% of packages!)** | `services[]`: `{ slug: "taif-ziyarat", name: "Taif Ziyarat", kind: "COMPLIMENTARY", icon: "mountain" }` · Shown as *"4 complimentary gifts"* badge on hero, group cards, detail *"What's included"*, and `/compare` |
| **Umrah from Taif** | **Explicit Complimentary Gift (100% of packages!)** | `services[]`: `{ slug: "umrah-from-taif", name: "Umrah from Taif", kind: "COMPLIMENTARY", icon: "landmark" }` |
| **Makkah Ziyarat** | **Explicit Complimentary Gift (100% of packages!)** | `services[]`: `{ slug: "makkah-ziyarat", name: "Makkah Ziyarat", kind: "COMPLIMENTARY", icon: "map-pin" }` |
| **Madina Ziyarat** | **Explicit Complimentary Gift (100% of packages!)** | `services[]`: `{ slug: "madina-ziyarat", name: "Madina Ziyarat", kind: "COMPLIMENTARY", icon: "map-pin" }` |
| **Hotel-to-Haram Shuttle** | **Explicit per-hotel boolean** | `makkahHotel.hasShuttle` / `madinahHotel.hasShuttle` (`true` on `Maysan Fiddi`, `Land Premium / Lolo Tauheed`, `Retaj Al Madina`, `Hotel Number One 3`) |
| **Umrah Visa Processing** | **Site-wide Marketing Only (NO API field)** | Claimed in Homepage *"All-Inclusive Services"* (*"Visa Assistance"*), FAQ #3, and Detail *"Documents checklist"* (*"Completed visa application form (we help you fill it)"*) — **NOT** present in API JSON or per-package *"What's included"* list! |
| **Ground Transport (`JED`–Makkah–Madinah)** | **Site-wide Marketing Only (NO API field)** | Claimed in Homepage *"All-Inclusive Services"* (*"Airport transfers and travel between Jeddah, Makkah and Madinah"*) & FAQ #3 — **NOT** present in API JSON or per-package *"What's included"*! |
| **Travel & Health Insurance** | **Site-wide Marketing Only (NO API field)** | Claimed in Homepage *"All-Inclusive Services"* (*"Travel Insurance: Travel and health cover"*) — **NOT** in API JSON or package detail *"What's included"*! |
| **24/7 Support** | **Site-wide Marketing Only** | Claimed in Homepage services & FAQ #6 |
| **Hotel Meals (Breakfast / Half-Board / Full-Board / Buffet)** | **ABSENT (Not Included / Not Mentioned)** | Zero occurrences across API JSON, package detail pages, and i18n dictionary (all packages are **Room Only**). |
| **In-Flight Meals** | **ABSENT (No API field)** | Zero `mealIncluded` field in `outbound` or `return` leg objects! |
| **Zamzam Water (5L)** | **ABSENT** | Zero mention anywhere in API, DOM, or JS bundles. |
| **Physical Gifts (Ihram, Ahram Belt, Shoulder Bag, Prayer Mat, Guidebook)** | **ABSENT** | *"4 complimentary gifts"* refers exclusively to the **4 Ziyarat tours** (`Taif Ziyarat`, `Umrah from Taif`, `Makkah Ziyarat`, `Madina Ziyarat`) — zero physical kit gifts promised. |
| **Airport Meet & Greet** | **ABSENT** | Zero mention anywhere in API, DOM, or JS bundles. |
