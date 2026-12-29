# 06 — Complete Live Inventory Census & Inclusions Matrix (`alhaidertravel.pk`)

> **Capture Timestamp**: `2026-12-28T07:50Z–07:57Z` UTC (`12:50–12:57` PKT) · **Data Sources**: Sanitized `10-groups-all.json` (`GET /admin/booking/groups?type=0&airline_id=0&dept_date=&sector_name=&sectors=true`), `18-groups-umrah.json`, `19-groups-muscat.json`, `20-booking-create-3840.html`, `28-check-available-seats-3840.json`, `23-public-packages.html`, `26-public-gallery.html`, `summary.json`, and `09-vue-components-source.txt`.
> **Headline Totals**: **Group Airline Tickets (ONLY Active Vertical)** = **`22` active blocks** (**`62` available seats** out of **`139` original block seats**; `77` sold/held = `44.6%` unsold; `442` sum of per-leg `details[].seats` across `30` legs), **`100%` One-Way (`22/22`)**, across **`5` active carriers** (`OV 8`, `PF 7`, `XY 4`, `9P 2`, `F3 1`) and **`9` sectors** (`21` `KSA ONEWAY`, `1` `UAE`, **`0` `UMRAH`**, **`0` `MUSCAT`**). **Umrah Packages = `0`**, **Live GDS / Dynamic Flight Search = `0`**, **Hotels / Visas / Transport / Calculators / Ziarat = `0`**.

---

## 1. Group Airline Tickets Live Inventory Census (`22` Active Blocks)

### 1.1 Category Breakdown (`type=0` vs Dedicated Category Queries)

| Category (`groups.type`) | Verification Query | Live Blocks | Share | Avail / Orig Seats | Price Min–Max (Med) PKR | Trip & Leg Structure |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| **`KSA ONEWAY`** | `?type=0` (`KSA ONEWAY`) | **`21`** | `95.5%` | `59 / 136` | `92,000–112,000` (**`108,000`**) | `13` 1-leg Direct OW + `8` 2-leg 1-stop OW (`OV` via Muscat `MCT`) |
| **`UAE`** | `?type=0` (`UAE`) | **`1`** | `4.5%` | `3 / 3` | `84,000–84,000` (**`84,000`**) | `1` 1-leg Direct OW (`group 3840`, `PF-784` `ISB-DXB` `2027-01-06`) |
| **`UMRAH`** | `?type=UMRAH&...&sectors=true` | **`0`** | `0.0%` | `0 / 0` | — | Separately verified empty (`35 B`: `{"sectors":[],"filteredRecords":[]}`) |
| **`MUSCAT`** | `?type=MUSCAT&...&sectors=true` | **`0`** | `0.0%` | `0 / 0` | — | Separately verified empty (`35 B`: `{"sectors":[],"filteredRecords":[]}`) |
| **Total Active Inventory** | **`?type=0&...&sectors=true`** | **`22`** | **`100.0%`** | **`62 / 139`** | **`84,000–112,000` (`108,000`)** | **`14` 1-leg Direct OW · `8` 2-leg 1-stop OW · `0` Round-Trip** |

- **Departure Horizon**: **`2026-12-30` through `2027-01-23`** (`25`-day near-term KSA/UAE one-way departure window).
- **Block Entry Dates (`entry_date`)**: `2026-09-29` (`OV` `3498`–`3500` early-loaded blocks) through `2026-12-24` (`OV` `3888`–`3890`).
- **Pricing Precision & Flags**: **`22 / 22` (`100%`)** prices are exact **`PKR 1,000` multiples** (`min = 84,000`, `p25 = 98,000`, `median = 108,000`, `mean = 103,591`, `p75 = 110,000`, `max = 112,000`); `price_on_call = 0`, `purchase_price = null`, `cancel_after_hour = 0`, and `status = 1` (Published) across **`22 / 22`** blocks.
- **Seat Accounting Discrepancy (`details[].seats` vs `group.no_of_pax`)**: Individual flight legs (`details[].seats`) still store the original allotment size (`10`, `11`, `15`, or `20` seats per leg, summing to `442` across `30` legs), whereas `group.no_of_pax` (`139` total) is the active publishable block cap and `group.available_no_of_pax` (`62` total; `44.6%` remaining) is the true real-time sellable seat count (confirmed `3 === {"seats":3}` on `POST /check/available_seats` for `group 3840`).

### 1.2 Operating Carrier Distribution & Per-Airline Passenger Field Requirements (`5` Active Airlines)

A standout feature of Al-Haider's `airlines` master table (configured via `airlines-create` / `airlines-edit` and consumed by `bookings-create` / `agent-booking-show`) is **per-airline passenger metadata gating** — captured verbatim across all `5` active carriers:

| Carrier (`short_name`, `id`) | Live Blocks | Share | Avail / Orig Seats | Price Min–Max (Med) PKR | Legs | Meal (`Yes`/`No`) | Name Seq | Passport # | **DOI** | **DOE** | **DOB** | Nationality |
| :--- | :---: | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`OV` — SALAM AIR** (`8`) | **`8`** | `36.4%` | `27 / 58` | `92,000–110,000` (`107,000`) | `2` *(via `MCT`)* | `0` / `8` | `given_name` | **Optional (`false`)** | Optional (`false`) | **Optional (`false`)** | **Req (`true`)** | **Req (`true`)** |
| **`PF` — AIR SIAL** (`6`) | **`7`** | `31.8%` | `19 / 39` | `84,000–110,000` (`108,000`) | `1` *(direct)* | `4` / `3` | `given_name` | **Req (`true`)** | Optional (`false`) | **Req (`true`)** | **Req (`true`)** | **Req (`true`)** |
| **`XY` — FLYNAS** (`10`) | **`4`** | `18.2%` | `8 / 19` | `106,000–110,000` (`109,000`) | `1` *(direct)* | `0` / `4` | `given_name` | **Req (`true`)** | **Req (`true`)** | **Req (`true`)** | **Req (`true`)** | **Req (`true`)** |
| **`9P` — FLY JINNAH** (`5`) | **`2`** | `9.1%` | `6 / 6` | `95,000–98,000` (`96,500`) | `1` *(direct)* | `0` / `2` | `given_name` | **Req (`true`)** | Optional (`false`) | **Req (`true`)** | **Req (`true`)** | **Req (`true`)** |
| **`F3` — flyadeal** (`11`) | **`1`** | `4.5%` | `2 / 17` | `112,000–112,000` (`112,000`) | `1` *(direct)* | `0` / `1` | `given_name` | **Req (`true`)** | Optional (`false`) | **Req (`true`)** | **Req (`true`)** | **Req (`true`)** |
| **Total (`5` Carriers)** | **`22`** | **`100%`** | **`62 / 139`** | **`84,000–112,000` (`108,000`)** | `14×1L`, `8×2L` | `4` / `18` | `5/5 given_name` | `4/5` Req | **`1/5` Req (`XY`)** | `4/5` Req | `5/5` Req | `5/5` Req |

> **Operational Takeaway on Carrier Flags**: **Flynas (`XY`)** is the **only carrier requiring Passport Issue Date (`DOI`)**, while **Salam Air (`OV`)** uniquely allows booking **without Passport Number or Passport Expiry Date (`DOE`)** (only `DOB` + `Nationality` required). Notice also all `5` airline rows were updated on `2026-04-20T07:47Z–07:52Z` when Al-Haider rolled out per-airline validation flags.

### 1.3 Complete Sector Census (`9` Sectors Across `3` Pakistani Gateways → `4` Gulf Hubs)

| # | Sector (`group.sector`) | Category | Carriers | Legs | Live Blocks | Avail / Orig Seats | Price Min–Max (Med) PKR | Flight Numbers Observed |
| :-: | :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- |
| **1** | **`ISB-RUH`** | `KSA ONEWAY` | `PF`, `XY` | `1` | **`6`** | `12 / 34` | `106,000–110,000` (`108,500`) | `PF-768` (`4`), `XY-316` (`2`) |
| **2** | **`ISB-MCT-RUH`** | `KSA ONEWAY` | `OV` | `2` | **`3`** | `8 / 21` | `92,000–98,000` (`94,000`) | `OV-564` / `OV-205` (`3`) |
| **3** | **`ISB-MCT-JED`** | `KSA ONEWAY` | `OV` | `2` | **`3`** | `12 / 22` | `106,000–110,000` (`110,000`) | `OV-564` / `OV-283` (`3`) |
| **4** | **`LHE-DMM`** | `KSA ONEWAY` | `PF` | `1` | **`2`** | `8 / 10` | `95,000–98,000` (`96,500`) | `PF-742` (`2`) |
| **5** | **`ISB-DMM`** | `KSA ONEWAY` | `9P` | `1` | **`2`** | `6 / 6` | `95,000–98,000` (`96,500`) | `9P-710` (`2`) |
| **6** | **`LHE-RUH`** | `KSA ONEWAY` | `XY` | `1` | **`2`** | `4 / 11` | `110,000–110,000` (`110,000`) | `XY-318` (`2`) |
| **7** | **`LHE-MCT-JED`** | `KSA ONEWAY` | `OV` | `2` | **`2`** | `7 / 15` | `108,000–108,000` (`108,000`) | `OV-522` / `OV-287` (`2`) |
| **8** | **`ISB-DXB`** | `UAE` | `PF` | `1` | **`1`** | `3 / 3` | `84,000–84,000` (`84,000`) | `PF-784` (`1`) |
| **9** | **`PEW-RUH`** | `KSA ONEWAY` | `F3` | `1` | **`1`** | `2 / 17` | `112,000–112,000` (`112,000`) | `F3-658` (`1`) *(schedule desync: parent `11:45` vs leg `16:00`!)* |
| — | **All `9` Sectors (`ISB: 15`, `LHE: 6`, `PEW: 1`)** | `21 KSA` + `1 UAE` | `5` carriers | `14×1L`, `8×2L` | **`22`** | **`62 / 139`** | **`84,000–112,000` (`108,000`)** | **`30` total flight legs** |

- **Gateway Concentration**: **`15 / 22` (`68.2%`)** depart **Islamabad (`ISB`)**, **`6 / 22` (`27.3%`)** depart **Lahore (`LHE`)**, and **`1 / 22` (`4.5%`)** departs **Peshawar (`PEW`)** — **`0` Multan (`MUX`), `0` Faisalabad (`LYP`), `0` Karachi (`KHI`), `0` Sialkot (`SKT`)** currently active despite Al-Haider's Faisalabad HQ.
- **Destination Mix**: **Riyadh (`RUH`) = `12` (`54.5%`)**, **Jeddah (`JED`) = `5` (`22.7%`, all 1-stop `OV` via `MCT`)**, **Dammam (`DMM`) = `4` (`18.2%`)**, **Dubai (`DXB`) = `1` (`4.5%`)**.

### 1.4 Baggage Allowance, Meals & Schedule-Data Forensics

- **Baggage Allowance Patterns** (`group.baggage` is ALWAYS `null` across `22/22`; baggage is strictly stored per leg in `details[].baggage`):
  - **`20+7` KG** (20 kg checked + 7 kg hand carry): **`11` blocks** (`11` legs — all `7` Air Sial `PF` + all `4` Flynas `XY`).
  - **`20+5 / 20+5` KG** (20 kg checked + 5 kg cabin on both legs): **`8` blocks** (`16` legs — all `8` Salam Air `OV` 1-stop blocks via `MCT`).
  - **`20+10` KG** (20 kg checked + 10 kg cabin): **`2` blocks** (`2` legs — both Fly Jinnah `9P-710` `ISB-DMM` blocks).
  - **`25+7` KG** (25 kg checked + 7 kg cabin): **`1` block** (`1` leg — flyadeal `F3-658` `PEW-RUH`).
- **In-Flight Meals (`group.meal`)**: **`Yes` = `4` (`18.2%`)** (exclusively Air Sial `PF` KSA blocks: `3856`, `3857`, `3862`, `3870`) · **`No` = `18` (`81.8%`)** (all `OV`, `XY`, `9P`, `F3`, and `PF` `3840`/`3860`/`3861`).
- **Schedule-Change Desync Anomaly (`group 3826`, `F3-658` `PEW-RUH` `2026-12-30`)**: Parent `group.dept_time` holds stale `"11:45:00"` while child leg `details[0].dept_time` holds updated `"16:00:00"` (`arv_time: "19:00:00"`). Any downstream sync MUST read flight times from `details[].dept_time` / `details[].arv_time`, never `group.dept_time`.
- **Inconsistent `arv_date` Population**: `12 / 22` blocks (all `4` `XY` + all `8` `OV`) populate `group.arv_date` equal to `dept_date` (even on single-leg `XY`!), while `10 / 22` blocks (all `7` `PF` + `2` `9P` + `1` `F3`) leave `group.arv_date: null`.

---

## 2. Verification of Absent / Inactive Verticals (`0` Umrah, `0` GDS, `0` Land Services)

| Vertical / Product Line | Live Status (`2026-12-28`) | Forensic Proof |
| :--- | :---: | :--- |
| **Umrah Group Tickets (`?type=UMRAH`)** | **`0` active** | `18-groups-umrah.json` (`35 B`): `{"sectors":[],"filteredRecords":[]}`. *(Category exists in schema/UI, so Umrah RT flights could appear seasonally, but `0` exist today.)* |
| **Complete Umrah Packages (Hotels + Visa + Transport)** | **`0` — Not Supported** | No hotel, visa, ROE, room-tier, or package-pricing schema exists anywhere in `09-app.js` or API routes. Public `/packages` (`23-public-packages.html`) renders an empty `.row` backed only by a generic B2C brochure card CRUD (`packages-create`: `package_name`, `duration`, `travel_date`, `price`, `details`, `image`). |
| **Live GDS / NDC Dynamic Flight Search** | **`0` — Not Supported** | Zero GDS/NDC/Travelport/Sabre/Amadeus/IATI/LCC search endpoints, zero flight-search UI, and zero sister domain (verified across all HTML captures, `09-app.js`, and Postman API docs). |
| **Hotels / Visas / Ground Transport / Calculators / Ziarat** | **`0` — Not Supported** | Zero hotel, visa, transport, Ziarat, or SAR/PKR currency calculator endpoints exist anywhere on the platform. |

---

## 3. Explicit vs Hidden / Unverified Inclusions Matrix

| Component | Group Airline Tickets (`type=0` — ONLY Active Product) |
| :--- | :--- |
| **Exact Flight Legs, Flight Numbers & Times** | **Explicitly Included** (`details[]`: `14` direct 1-leg OW + `8` 1-stop 2-leg OW via Muscat; **use `details[].dept_time`** due to `group 3826` parent `dept_time` desync). |
| **Checked & Cabin Baggage Allowance** | **Explicitly Included Per Leg** (`details[].baggage`: `20+7`, `20+5`, `20+10`, `25+7`; parent `group.baggage` is always `null`). |
| **In-Flight Meal** | **Explicitly Flagged** (`group.meal`: `Yes` on `4` Air Sial KSA blocks; `No` on `18` blocks). |
| **Live Available Seat Capacity** | **Explicitly Exposed** (`group.available_no_of_pax` on list; verified live via `POST /check/available_seats` or `GET /api/available/seats/{id}`). |
| **Per-Airline Passport & Passenger Field Rules** | **Explicitly Exposed** (`airlines.require_passport_number`, `require_passport_issue_date`, `require_passport_expiry_date`, `require_birth_date`, `require_nationality`, `passenger_name_sequence`). |
| **Child & Infant Pricing** | **Hidden in Catalog JSON / Empirically Verified in Booking Ledger** — Catalog emits only integer adult `group.price`. Empirical bookings prove **Child = `100%` adult fare (`1` seat)** and **Infant = `0` seats, booked at adult fare then manually discounted to `PKR 18,000`** (`102k − 84k` on Air Sial). |
| **Preferred B2B Partner Discount** | **Hidden in Catalog JSON / Empirically Verified** — `0` auto-commission in UI, yet **`78 / 196`** non-infant historical passengers received manual admin discounts of **`PKR 2,000`** (`69`), **`PKR 2,500`** (`8`), or **`PKR 1,500`** (`1`) across both `direct` and `api` channels. |
| **Hold Auto-Cancel Expiry Window** | **Hidden on Search List / Exposed Post-Booking & in `09-app.js`** — Vue default slabs `45m / 180m / 360m`; live production holds empirically run **`120m` (`84.6%`)**, **`60m` (`4.5%`)**, or **`10–14h` overnight (`10.9%`)**. |
| **USD FX Fare Protection** | **Explicitly EXCLUDED While Unpaid** — Dashboard Trade Partners modal warns: *"Make the payment on time if the USD Increase The fare will be Increase."* |
| **Umrah Visa / Hotels / Ground Transport / Ziarat / Zamzam** | **NOT Included** (100% one-way Economy seat-only blocks; `0` Umrah round-trips or land services). |
