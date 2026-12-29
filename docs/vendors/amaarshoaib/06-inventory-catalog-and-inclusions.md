# 06 — Live Inventory Catalog & Inclusions Matrix

> **Audit Snapshot Timestamp**: `2026-12-28T09:20Z–09:44Z` (100% offline analysis from the **live read-only forensic capture (2026-12-28 UTC)**).
> **Core Strategic Identity**: Amaar Shoaib Tours is a **three-component inventory source**: (1) **`27` live Saudia (`SV`) Umrah group ticket blocks** (`357/536` seats across `LHE` & `MUX`, `100%` `ALTAQWA TRAVELS` `agentId=53`, **real Child `181k–190k` & fixed Infant `32k` fares**) that supersede **TFC Tours `amaar-shoaib` 1:1** (closing 100% of TFC's external group ticket feeds!); (2) an **enabled Live Sabre GDS + Sabre NDC dynamic flight engine** under `/flights/*` (`50` itins / `114` branded fares / `11` airlines, **zero 2FA** — with clean EDIFACT GDS matching Al-Saboor to the rupee, but a **critical NDC partial-price & Business-in-Economy defect** on `snrd.php`); and (3) a **live `/umrah_calculator.php`** exposing exact Umrah Visa (`SAR 485 buy / 500 sell`) and Sharing Bus (`SAR 65 buy / 85 sell`) tariffs. All other verticals (OW groups, Umrah packages, standalone hotels, standalone visas) hold **`0` live rows**.

---

## 1. Executive Live Inventory Census

| Inventory Vertical | Portal Endpoint(s) | Live Count | Key Scope & Price Band | Sync Strategy |
| :--- | :--- | --: | :--- | :---: |
| **Umrah Group Tickets (RT)** | `/umrah-group-booking.php` *(recommended!)*, `/all-departure-umrah.php`, `/all-groups.php`, `/compact_view.php` *(desktop DOM ONLY!)* | **`27` unique blocks** (`54` desktop+mobile cards) | **`357` avail / `536` total seats**, `100%` Saudia (`SV`), `LHE` (`24`, incl. `3` via `RUH`) & `MUX` (`3`), `12d–28d`, `2026-12-31` → `2027-02-27`, **`PKR 179,500–191,000`** Adult, **`181k–190k`** Child, **`32k`** Infant | **P0 — Cron Drip Sync** *(supersedes TFC `amaar-shoaib` 1:1!)* |
| **Live Dynamic Flights (Sabre EDIFACT GDS + NDC)** | `/flights/` → `loading.php` → `find-flight.php` → `snrd.php?s_id=1` → `booking_detail.php` | **`50` itineraries / `114` branded fares** *(sample `LHE→JED`)* | **`11` airlines** (`24` EDIFACT GDS **`PKR 115,919–241,049`** [median `128,088`; lower cohort `115.9k–164.7k`] + `26` Sabre NDC **`snrd.php` BROKEN!**), `OW/RT/Multi-City`, `Economy/Business/First`, zero 2FA | **P1 — On-Demand EDIFACT-Only Tool** *(NEVER cron-synced; quarantine `snrd.php` NDC!)* |
| **Umrah Calculator (Visa & Sharing Bus)** | `/umrah_calculator.php` + `POST /transport.php` + `POST /trate.php` | **`1` visa + `1` bus route** (`0` hotels) | **Umrah Visa `SAR 485 buy / 500 sell`** (`+15 SAR`) · **Sharing Bus (`jed mak med mak jed`) `SAR 65.00 buy / 85 sell`** (`+20 SAR`) | Reference Rate Snapshot |
| **Featured Airports & Filter Catalogs** | `POST /flights/ajax_airlines.php` (`dd=1`), `/all-departure.php`, `/agent-registration-new.php` | **`8` PK airports · `8` group airlines · `239` country codes** | `dd=0` live airport lookup returned empty `[]` for `JED`/`Jeddah` | Static Reference |
| **One-Way Group Tickets (KSA / UAE / Muscat)** | `/airline-groups.php?type=ksa\|uae\|mus`, `/oneway-*`, `/uaeoneway-*`, `/muscat-*`, `/all-departure.php` | **`0` rows** | All `7` OW group endpoints empty | Skip |
| **Umrah Packages** | `/umrah-packages.php`, `/package2/index.php`, `/package/index.php` | **`0` packages** *(Soft-404)* | `.htaccess` rewrites all `3` paths to `/index.php` (`46,395 B`) | Skip |
| **Makkah & Madinah Hotels (Standalone + Calculator)** | `/makkah-hotels-rates.php`, `/madina-hotels-rates.php`, `POST /ajax_index.php` | **`0` rows** | Makkah dropdown lists `Badar Al Masa` (`600.00`/`200.00`), but POST filter = `0` rows; calculator private & sharing = `0` hotels | Skip |
| **Standalone Visas** | `/all-visas.php` | **`0` rows** | Untouched Agent1 template with `4` active JS redirects to `https://agent1.pk/all-visas.php` | Skip |

---

## 2. 27 Live Saudia Umrah Group Blocks — Sector, Duration, 3-Leg `RUH` & Baggage Dissection

All **`27`** active Umrah group blocks (`IDs 1215` through `1286`, `100%` `SAUDI ARABIAN AIRLINES` / `SV`, `100%` `ALTAQWA TRAVELS` `agentId=53`, `2026-12-31` → `2027-02-27`) hold **`536` allocated seats**, of which **`357` (`66.6%`) remain available** (`179` sold; range `1` to `35` available per block).

### 2.1 Breakdown by Derived Departure Sector

> [!IMPORTANT]
> **PARSER TRAP #2 (`AST-BUG-02`)**: On `/airline-groups.php`, all `3` Multan blocks (`AG-1249`, `AG-1248`, `AG-1217`) emit hardcoded **`data-sector="LHE-JED-LHE"`** even though their leg tables are `SV:801 MUX-JED` / `SV:800 JED-MUX`! The table below uses leg-derived sectors exclusively.

| Derived Sector | Blocks | Share | Avail / Alloc Seats | Date Window (ISO) | Selling Band (PKR) | Durations Offered | Routing Structure |
| :--- | --: | --: | :---: | :---: | :---: | :--- | :--- |
| **`LHE-JED-LHE`** | **`24`** | `88.9%` | **`326` / `496`** | `2026-12-31` → `2027-02-27` | `179,500 – 191,000` | `12d` (`1`), `13d` (`1`), `14d` (`2`), `15d` (`7`), `17d` (`1`), `20d` (`1`), `21d` (`9`), `28d` (`2`) | **`21` Direct 2-leg** + **`3` 3-leg Connecting Returns via `RUH`** (`AG-1284`, `AG-1273`, `AG-1272`) |
| **`MUX-JED-MUX`** | **`3`** | `11.1%` | **`31` / `40`** | `2027-01-13` → `2027-02-26` | `181,000 – 189,000` | `21d` (`1`), `28d` (`2`) | `3` Direct 2-leg (`SV:801 / SV:800`) |
| **TOTAL** | **`27`** | **`100%`** | **`357` / `536`** | **`2026-12-31` → `2027-02-27`** | **`179,500 – 191,000`** | **`12d` – `28d`** | **`24` Direct + `3` 3-Leg via `RUH`** |

### 2.2 Breakdown by Trip Duration (`12d` – `28d`)

| Duration | Blocks | Avail / Alloc Seats | Sector Mix | Selling Price Range (PKR) | Notable Offerings |
| :---: | --: | :---: | :--- | :---: | :--- |
| **`12 Days`** | `1` | `15 / 20` | `LHE-JED-LHE` (`1`) | `190,000` | Short-stay mid-Feb (`AG-1250`, `12 Feb → 23 Feb`) |
| **`13 Days`** | `1` | `8 / 15` | `LHE-JED-LHE` (`1`) | `190,000` | Short-stay mid-Feb (`AG-1224`, `12 Feb → 24 Feb`) |
| **`14 Days`** | `2` | `13 / 30` | `LHE-JED-LHE` (`2`) | `190,000 – 191,000` | Late-Feb 2-week blocks (`AG-1241`, `AG-1242`) |
| **`15 Days`** | **`7`** | `110 / 131` | `LHE-JED-LHE` (`7`) | `187,000 – 190,000` | High-demand 15-day Lahore Saudia blocks (incl. 3-leg `AG-1284`) |
| **`17 Days`** | `1` | `15 / 15` | `LHE-JED-LHE` (`1`) | `185,000` | Late-Jan mid-length (`AG-1282`, `25 Jan → 10 Feb`) |
| **`20 Days`** | `1` | `2 / 11` | `LHE-JED-LHE` (`1`) | **`179,500`** | Distress close-out (`AG-1230`, `31 Dec`, asymmetric `23/46-KG`, Child `183k` > Adult!) |
| **`21 Days`** | **`10`** | `124 / 234` | `LHE` (`9`), `MUX` (`1`) | `183,000 – 191,000` | Core 3-week Umrah backbone across Jan & Feb 2027 |
| **`28 Days`** | `4` | `70 / 80` | `MUX` (`2`), `LHE` (`2`) | `181,000 – 190,000` | Long-stay blocks (`AG-1249` `MUX`, `AG-1217` `MUX`, plus 3-leg `RUH` `AG-1273`/`AG-1272`) |

### 2.3 Three-Leg Connecting Returns via Riyadh (`RUH`) & Baggage Matrix

Unlike standard 2-leg Umrah charters, **`3` February `LHE` blocks (`AG-1284`, `AG-1273`, `AG-1272`, `55/65` seats available, all `PKR 190,000`) return via a domestic Saudi connection through Riyadh (`JED → RUH` on `SV:1022` + `RUH → LHE` on `SV:736`)**:

| Block ID | Dep Date | Duration | Outbound (Leg 1) | Return Leg 2 (`JED→RUH`) | Return Leg 3 (`RUH→LHE`) | Avail / Alloc | Anomaly Observed |
| :---: | :---: | :---: | :--- | :--- | :--- | :---: | :--- |
| **`AG-1284`** | `2027-02-15` | `15d` | `SV:733 LHE-JED 18:25→22:05` | `02MAR SV:1022 08:00→09:40` | `02MAR SV:736 18:55→18:45` | `15 / 15` | **Arrival Time Typo (`AST-BUG-06`)**: `18:55 → 18:45` (arrives 10 min before departure!) |
| **`AG-1273`** | `2027-02-16` | `28d` | `SV:739 LHE-JED 01:35→05:15` | `15MAR SV:1022 08:00→09:40` | `15MAR SV:736 13:20→19:10` | `5 / 15` | Valid 3h40m `RUH` layover (`46-KG` × 3 legs) |
| **`AG-1272`** | `2027-02-19` | `28d` | `SV:733 LHE-JED 18:25→22:05` | `17MAR SV:1022 08:00→09:40` | `17MAR SV:736 13:20→19:10` | `35 / 35` | Valid 3h40m `RUH` layover (`46-KG` × 3 legs) |

- **Baggage Distribution (`27` Blocks)**:
  - **`23 / 27` (`85.2%`)**: Symmetric **`46-KG / 46-KG`** (2-leg direct)
  - **`3 / 27` (`11.1%`)**: Symmetric **`46-KG / 46-KG / 46-KG`** (3-leg `RUH` connecting returns)
  - **`1 / 27` (`3.7%`)**: Asymmetric **`23-KG OB / 46-KG IB`** (`AG-1230` departing `2026-12-31`)

### 2.4 Flight Number Formatting (`15` Distinct Saudia Flight Pairs) & 4 Mandatory Ingestion Guards

Unlike Al-Saboor (`25/43` bare numeric flight numbers), **`27 / 27` (`100%`) of Amaar Shoaib's blocks use consistent colon-delimited `SV:NNN` formatting** (`SV:737 / SV:738` [`3`], `SV:801 / SV:800` [`3`], `SV:737 / SV:734` [`3`], `SV:735 / SV:738` [`2`], `SV:733 / SV:738` [`2`], `SV:733 / SV:732` [`2`], `SV:739 / SV:734` [`2`], `SV:739 / SV:738` [`2`], `SV:733 / SV:1022 / SV:736` [`2`], plus `1` each of `SV:735/732`, `SV:737/732`, `SV:735/734`, `SV:739/1022/736`, `SV:733/734`, and `SV:739/732` — normalize `SV:NNN` → `SVNNN`).

- **Four Mandatory Parser & Ingestion Guards**:
  1. **NEVER Scrape `/airline-groups.php` (`AST-BUG-01`)**: Its `<article data-price>` holds wholesale buying cost while `data-category` (with trailing comma) holds selling price. Scrape **`/umrah-group-booking.php`** (or `/all-departure-umrah.php`) where button `data-price` = selling price and `data-adult_pkr` = wholesale cost.
  2. **ALWAYS Derive Sector from Leg Routes (`AST-BUG-02`)**: Ignore hardcoded `data-sector="LHE-JED-LHE"` on `MUX-JED-MUX` blocks (`AG-1249`, `AG-1248`, `AG-1217`) and parse 3-leg `LHE-JED-RUH-LHE` returns cleanly.
  3. **Desktop DOM ONLY (`AST-BUG-03`)**: `27 / 27` mobile `.one-third` cards truncate minutes to `:00` (`21:15` → `2100`, `00:55` → `0000`, `17:15` → `1700`, `23:55` → `2300`).
  4. **Guard `AG-1230` Child > Adult Inversion & Strip Leaked PNRs (`AST-BUG-04`, `AST-SEC-02`)**: Cap `childPrice <= adultPrice` or flag anomaly when `child > adult` (`AG-1230`: `183,000 > 179,500`), preserve real `32,000 PKR` infant fare, and discard `data-pnr_1` & `data-adult_pkr` in RAM before persistence.

---

## 3. Live Sabre GDS + Sabre NDC Dynamic Flight Inventory (`/flights/`)

Enabled with **zero 2FA/OTP** on our `Al Ramlah Travels` (`1010`) account, `/flights/*` makes Amaar Shoaib Al Ramlah's **5th live GDS/NDC portal** — though **ONLY the 24 Sabre EDIFACT GDS itineraries are reliably priced on `snrd.php`**.

### 3.1 Active vs Disabled Provider Matrix (`snrd.php`)

- **Active (`POST /flights/find-flight.php` → `GET /flights/snrd.php?s_id=1`)**: **Sabre EDIFACT GDS** (`24` itins) + **Sabre NDC** (`26` itins) returned together inside a single `1.22 MB` SSR HTML document.
- **Explicitly Disabled (`3` Adapters — Empty JS Flags)**: `blue_ajax_call = ""` (`/flights/ajax_airBlue.php`), `fly_ajax_call = ""` (`/flights/ajax_fly_find_flight.php`), and `sb_alt_ajax_call = ""` (`/flights/ajax_sabre_alt_date_find_flight.php`). Unlike Al-Saboor, Amaar Shoaib exposes **no 31-day fare calendar**, **no live fare-rules JSON endpoint**, and **no Passport MRZ OCR scanner**.

### 3.2 Sample Live Search Benchmark (`LHE → JED`, `2027-01-20`, 1 ADT Economy, `brand=1`)

- **Total Output**: **`50` itineraries** (`24` Sabre EDIFACT GDS + `26` Sabre NDC) · **`114` branded fare options** · **`11` airlines** · **`3` direct** (`SV:739`, `SV:735`, `SV:737`) / **`42` 1-stop** / **`5` 2-stop**.
- **Clean Sabre EDIFACT GDS Cohort (`24` Itineraries, `PKR 115,919 – 241,049`, Median `128,088`)**:
  - `OV` (`2` itins via `MCT`, `PKR 115,919`, verified exact on `booking_detail.php` & rupee-identical to Al-Saboor!), `PK` (`5` itins: `PK:303/731` `119,153`, `PK:203/SV:589` `126,646`, `PK:203/XY:502` `127,575`, `PK:303/ET:695/402` `164,690`, `PK:305/EK:2107/805` `225,401`), `XY` (`5` itins via `DMM`, `119,272–128,088`), `WY` (`2` itins via `MCT`, `122,733`), `X1` (`2` itins via `MCT`, `123,461`), `GF` (`2` itins via `BAH`, `131,811–181,561`, `10` brands), `RJ` (`3` 2-stop itins via `DOH+AMM`, `200,268–232,588`), and `EY` (`3` itins via `AUH`, `241,049`, `14` brands).
- **BROKEN Sabre NDC Cohort (`26` Itineraries — Partial Tax Display on `snrd.php`!)**:
  - **`3` Direct Saudia (`SV:739` `01:35→05:15`, `SV:735` `11:25→15:05`, `SV:737` `20:35→00:15`)**: `snrd.php` prints **`PKR 45,852`** and `05 H 40 M` (`+2h` timezone bug), whereas `booking_detail.php` (`thankyou_ndc.php`) reveals true fare **`PKR 221,792`**, real duration **`03 H 40 M`**, and cabin **`Business Basic C(I)` (`2 PC`)** despite searching `Economy`!
  - **`10` Emirates (`EK:625` / `EK:623`, `20` brands)**: `snrd.php` prints **`PKR 22,109`** on all `10` cards (partial tax-only fragment!).
  - **`13` Qatar Airways (`QR:629` / `QR:621`, `41` brands)**: `snrd.php` prints **`PKR 43,221 – 79,937`** (partial tax-only fragment!; `idx=49` also emits an `"unknown"` channel badge alongside `"NDC"`).
- **Featured Airport Catalog (`POST /flights/ajax_airlines.php`, `dd=1`)**: Returns `8` Pakistan airports (`KHI`, `LHE`, `ISB`, `LYP`, `UET`, `PEW`, `MUX`, `SKT`); `dd=0` live search queries for `JED` and `Jeddah` both returned empty `{"code":[],"label":[]}`.

---

## 4. Explicit vs Hidden Inclusions Matrix

| Component | Umrah Group Tickets (`/umrah-group-booking.php`) | Live Sabre EDIFACT GDS (`/flights/*`) | Live Sabre NDC (`/flights/*`: `SV`, `EK`, `QR`) | Live Umrah Calculator (`/umrah_calculator.php`) |
| :--- | :---: | :---: | :---: | :---: |
| **Air Ticket Scope** | **RT Saudia (`SV`) Economy ONLY** (`21` direct `LHE`, `3` 3-leg `LHE-JED-RUH-LHE`, `3` direct `MUX`; `12d–28d`) | **OW / RT / Multi-City** (`Economy`, `Business`, `First-Class`, `8` GDS carriers) | **OW / RT / Multi-City** (`SV`, `EK`, `QR` — **WARNING**: Economy search returns **Business Basic `C(I)`** on `SV`!) | Air ticket **excluded** (land/visa calculator only) |
| **Checked Baggage** | `23/27`: Symmetric **`46-KG / 46-KG`**<br>`3/27` (`RUH`): **`46-KG` × 3 legs**<br>`1/27` (`AG-1230`): **Asymmetric `23-KG OB / 46-KG IB`** | Varies by fare basis (`OV:522/285` displays `30 kg` in summary table vs hidden `baggage[]=1 PC`!) | `SV:739` Business Basic `C(I)`: **`2 PC`** (`booking_detail.php`) | N/A |
| **Hand Baggage & Meals** | Standard Saudia Economy (not printed in DOM) | Meal printed (`S / S` on `OV:522/285`) | `meal[]` blank / `N/A` on `SV:739` checkout | N/A |
| **Saudi Umrah Visa** | **No** (Ticket-only block) | **No** | **No** | **YES — Live `SAR 485 buy / SAR 500 sell`** (`+15 SAR`, Adult & Child) |
| **Ground Transport** | **No** | **No** | **No** | **YES — Live Sharing Bus** (`jed mak med mak jed`, `SAR 65 buy / SAR 85 sell`) |
| **Makkah / Madinah Hotels & Ziyarat** | **No** (`0` packages, `0` hotels, `0` ziyarat) | **No** | **No** | **`0` hotels** populated in `ajax_index.php` (private & sharing empty) |
| **Child (`2–12y`) & Infant (`<2y`) Pricing** | **REAL Tariffs!** Child `181k–190k` (watch `AG-1230` Child `183k` > Adult `179.5k`!), Fixed Infant **`PKR 32,000`** *(bug: `make-booking.php` deducts infants from seats!)* | Live Sabre PTC calculation (`adult`/`child`/`infant` params) | Live Sabre NDC PTC (**MUST re-price on `booking_detail.php`**, never trust `snrd.php`!) | Child Visa = Adult Visa (`SAR 485 / 500`) |
| **Online Hold / Booking Action** | Modal (`ajax-book1.php`) or `make-booking.php` *(prints `Thu 01 Jan 1970 05:00` deadline!)* | **`Create Booking`** (`name="create_pnr"` → `POST thankyou.php`, `localStorage.bookingLocks` dup guard) | **`Create Booking`** (`name="create_pnr"` → `POST thankyou_ndc.php`, carries `trxID`/`offers_id`/`offers_item_id`) | `POST confirm-package.php` (never invoked) |
| **Wholesale Spread / Commission** | Leaked `data-adult_pkr`: `22` at `+0`, `2` distress (`-5.5k`/`-2k`), `3` positive (`+1k`/`+8k`); **`0` written commission slabs** | Net Sabre EDIFACT B2B (`0` commission slabs; static `Upto 5% OFF` poster only) | Net Sabre NDC B2B (**`snrd.php` severely broken!**) | Explicit SAR spreads (`+15 SAR` visa, `+20 SAR` bus) |
