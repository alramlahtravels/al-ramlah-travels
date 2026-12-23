# 01 — Business Model, 6-Provider GDS/NDC Economics, Hold Mechanics & SAER Comparison

## 1. Corporate Identity & Dual-Domain Operating Model

**Travel Network & Tours** (Head Office: *Office No. 1, Regency Road, Behind State Bank, Faisalabad, Punjab, Pakistan*; `travelsnetwork.pk` 24/7 desk `0412627103,4`, WhatsApp `03116667424`, `booking@travelsnetwork.pk`; `travelnetwork.pk` desk `041-262710/2/3`, `+92 300 7945433`) operates a **split dual-domain B2B/B2C web ecosystem** built on two completely separate Laravel codebases, hosting stacks, and authentication databases:

| Domain / Surface | Portal Name & Infrastructure | Business Function | Auth DB & Inventory Status (Verified `2026-12-22 UTC`) |
| :--- | :--- | :--- | :--- |
| **`https://travelsnetwork.pk`** | **"Travel-Network-Live"** — Hostinger hPanel / LiteSpeed / PHP `8.3.38` / Laravel (`b2_session`), developed by **TheCubixSolution** (`thecubixsolutions.com`) | **B2B Live Multi-Provider GDS/NDC Flight Search & Ticketing Portal** | Active agency account (`Balance: 0 PKR`). Strictly live airline API aggregation across **6 flight providers** (`Travelport GDS+NDC`, `AirBlue`, `PIA`, `AirSial`, `OneAPI`, `FlyDubai`). **ZERO Group Tickets, Hotel, Visa, or Umrah Package catalog.** |
| **`https://travelnetwork.pk`** | **"Travel Network & Tours"** — Legacy Laravel (`travel_network_tours_session`) behind **Cloudflare** (Bootstrap 3.3.7 / jQuery 1.12.0) | Legacy corporate brochure site, static `/packages` showcase & separate agent login portal | **Separate authentication database**: single approved login attempt with `travelsnetwork.pk` credentials was rejected (`"These credentials do not match our records."`). Public `/packages` lists only `4` stale static cards (`UMRAH PACKAGE 1`, `UMRAH 2022`, `Turkey`, `Austria`). |
| **`https://travel-network.docs.buildwithfern.com`** | Defunct Fern API Documentation host (linked from `travelnetwork.pk` footer as `API Docs`) | Intended external B2B API docs | **Unpublished / Unclaimed (`HTTP 404`)**: all `4` probes (`/`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`) return `2,028 B` *"This domain can be yours — No Fern docs site is connected here yet."* |

### 1.1 Major Supply-Chain Finding — Why `travelsnetwork.pk` Is NOT a Group-Block Wholesaler

Unlike Pakistan's fixed-departure Umrah/KSA/UAE Group Ticket wholesalers (`upsky.pk`, `jinnah`, `rahimia`, `tfctours`, and SAER's aggregated `portal_*` feeds), **`travelsnetwork.pk` holds zero pre-purchased airline seat blocks on its portal**:

- **Live Real-Time Carrier/GDS Queries Only**: Every search submits `POST /loading` to mint an ephemeral `32`-char hex session token (valid `10` minutes), then queries `6` upstream airline/GDS feeds in real time (`GET /travelPortSearch`, `/airBlueSearch`, `/piaSearch`, `/airSialSearch`, `/oneapiSearch`, `/flyDubaiSearch`).
- **No Fixed-Departure Group Seat Counts**: Zero captured responses expose `total_seats` or `available_seats` group allotment fields (`tnLiveSeatCountFieldPresent: false` in `saer-crossmatch-proof.json`). Availability is strictly live airline RBD / branded fare combinability (`combinabilityCode`, `fareBasisCode`, `brandCode`).
- **Non-Flight Verticals Are Unbuilt Placeholders**:
  - Public `/groups`, `/flights`, `/hotels`, `/visa`, and `/ourTeam` are identical **`22 KB` static Lorem Ipsum boilerplate pages** (*"Sed ac sollicitudin ipsum... Cookie... Hyperlinking to our Content"*).
  - Hidden sidebar route `/Agent/Hotels/getHotelBookings` (`class="slide d-none"`) returns **`1 byte`** (empty body).
  - Hidden sidebar route `/Agent/UmrahPackages/Bookings` (`class="slide d-none"`) renders an empty `MOFA Bookings List` table (`0 records`, priced in **`Price (SAR)`**, with `MOFA/Umrah` vs `Regular` filter) — a scaffolded admin/MOFA table from TheCubixSolution's base Laravel kit with zero live Umrah packages or booking flow.

---

## 2. Six-Provider Live GDS/NDC Aggregation Engine

Every flight search on `/flight_listing` executes **`Promise.all`** across **6 provider endpoints** simultaneously (`120s` AJAX timeout per provider, `X-Search-Token` header). Two live one-way searches were captured (`LHE -> JED` on `2026-12-25` and `ISB -> DXB` on `2026-12-27`), yielding **`74` total itineraries** (`157` fare options):

| # | Provider Endpoint | Channel Type (`channelOf()`) | `LHE -> JED` (`2026-12-25`) Captured | `ISB -> DXB` (`2026-12-27`) Captured | Fare Schema & Live Pricing Range (PKR) |
| :-: | :--- | :---: | :--- | :--- | :--- |
| **1** | `GET /travelPortSearch` | **GDS + NDC** (`ContentSource` per itinerary) | **`36` itins** (`18` GDS + `18` NDC; `66` fares; carriers `SV`, `XY`, `WY`, `PK`, `GF`, `QR`, `EK`, `EY`) | **`33` itins** (`18` GDS + `15` NDC; `74` fares; `26` direct `ISB-DXB` + `7` alternate UAE arrivals; carriers `PK`, `EY`, `QR`, `WY`, `KU`, `EK`) | `it.fares[]` with `legFares[].legPrice.{base,taxes,fees,total}`; `LHE-JED`: **`98,414.9–1,704,372`**; `ISB-DXB`: **`71,967–314,068`** |
| **2** | `GET /airBlueSearch` | **GDS** *(direct carrier API mapped as `GDS` in JS)* | `0` itins (`"No AirBlue flights for these dates"`) | **`2` itins** (`6` fares; carrier `PA`: Economy Value / Flex / Extra) | `it.matchedFares[]` (`ab_combo_ab_1_*`) with `legPrice.{base,taxes,fees,total}`; `ISB-DXB`: **`74,550–78,350`** (`it_1`) |
| **3** | `GET /piaSearch` | **Direct IATA NDC XML** (`ns8:OfferID` / `ns8:TotalPrice`, mapped as `GDS` in JS) | `0` itins (`"No PIA flights for these dates"`) | **`1` itin** (`3` fares; carrier `PK 233`: `ECO LIGHT`, `SMART`, `FREEDOM`) | `it.fares[]` (`pia_*`) embedding raw `ns8:*` NDC XML + `legPrice`; `ISB-DXB`: **`70,844.7–74,656.8`** |
| **4** | `GET /airSialSearch` | **Direct Carrier API** (`ContentSource: "GDS"`) | **`1` itin** (`4` fares; carrier `PF`: `NIL BAGGAGE`, `STANDARD`, `VALUE`, `PLUS`) | **`1` itin** (`4` fares; carrier `PF 784`: `NIL BAGGAGE`, `STANDARD`, `VALUE`, `PLUS`) | `it.matchedFares[]` (`as_combo_as_0..3`) with `base`, `taxes`, `fees`, `total`; `LHE-JED`: **`198,990–206,490`**; `ISB-DXB`: **`70,885–77,485`** |
| **5** | `GET /oneapiSearch` + `/oneapiExpandFares/{id}` | **NDC** *(lazy two-step fare expansion)* | `0` itins (`"Empty ONEAPI response"`) | `0` itins (`"Empty ONEAPI response"`) | Two-phase NDC aggregator (`isOneapiNotExpanded()` triggers on-demand `/oneapiExpandFares/__ITID__` on card open) |
| **6** | `GET /flyDubaiSearch` | **Direct Carrier API** | `0` itins (`"No FlyDubai flights for these dates"`) | `0` itins (`"No FlyDubai flights for these dates"`) | Returned empty on both test dates (`"No FlyDubai flights for these dates"`) |

Additionally, **`GET /calendarFares`** returns a rolling ~34–41-day lowest-fare calendar strip used by the `/Agent` and `/flight_listing` date pickers:
- `LHE -> JED` (`2026-12-22` to `2027-01-31`, `41` dates): min **`PKR 101,359.6`** — max **`PKR 591,740`** (contains fractional `.6`/`.2` values consistent with `-3%` Saudia base fares).
- `ISB -> DXB` (`2026-12-22` to `2027-01-31`, `34` dates): min **`PKR 71,967`** — max **`PKR 398,452`** (matches Travelport GDS `PK 233` `71,967 PKR` to the exact rupee!).

---

## 3. Exact Fare Mechanics: Base + Tax + Fee + `-3.00%` Commission + Markup Proof

### 3.1 Additive Fare Equation & Zero Client-Side Markup

Across every captured provider JSON (`travelPortSearch`, `airBlueSearch`, `airSialSearch`, `piaSearch`), `/flight_listing`'s `priceBreakdownHTML()`, and the server-rendered `/traveller-details` checkout cards, the exact pricing identity is:

```text
Grand Total (PKR) = Base Fare (Net) + Taxes + Carrier Fees + Service Fee
```

- **Zero Service Fee Observed**: Both full Travelport `/traveller-details` captures render **`Service Fee: 0 RS`**:
  - **Travelport GDS (`ISB-DXB`, `PK 233`, `it_1`, `fareIdx=0`)**: `Base Fare 37,410 RS` + `Taxes & Surcharges 34,557 RS` + `Service Fee 0 RS` = **`Grand Total 71,967 RS`**.
  - **Travelport NDC (`ISB-DXB`, `QR 615 / QR 1014`, `it_19`, `fareIdx=0`)**: `Base Fare 88,870 RS` + `Taxes & Surcharges 43,021 RS` + `Service Fee 0 RS` = **`Grand Total 131,891 RS`**.
- **Taxes vs Carrier Fees Merging on Display**: Direct carrier APIs (`AirBlue`, `AirSial`, `PIA`) separate government `taxes` from carrier `fees` (YQ/YR surcharges), whereas Travelport collapses both into `taxes` with `fees: 0`. On `/flight_listing`, `priceBreakdownHTML()` explicitly sums them as `(+lp.taxes || 0) + (+lp.fees || 0)` under `"Taxes & fees"`. Proof on `PK 233`: PIA Direct `taxes (17,683) + fees (16,874) = 34,557 PKR` — **identical to the rupee** to Travelport GDS `taxes = 34,557 PKR` (`fees = 0`)!
- **Zero Client-Side Commission / Markup JSON Keys**: Forensic inspection of all `6` live API JSON files confirms **`commission` = absent, `markup` = absent, `service_fee` = absent**. Unlike SAER (`GET /api/agencies/me/markup` + `/api/discounts/:id`), TravelsNetwork applies **all agency commissions/markups server-side** before emitting `legPrice.base` and `total`.

### 3.2 Definitive Mathematical Proof of Server-Side `-3.00%` Base-Fare Commission

Cross-checking raw IATA NDC XML embedded inside `ISB-DXB-piaSearch.json` (`raw["ns8:OfferItem"]`) against `legPrice.base`, and testing fractional base fares across all `36` `LHE-JED` Travelport itineraries, uncovers TravelsNetwork's **exact server-side `-3.00%` base-fare commission rule (`NetBase = PublishedBase × 0.97`)**:

| Channel & Carrier | Sample Flight / Brand | Published Base (`100%`) | Returned `legPrice.base` | Ratio (`Net ÷ Published`) | Taxes + Fees | Final Total (PKR) | Forensic Proof |
| :--- | :--- | ---: | ---: | :---: | ---: | ---: | :--- |
| **PIA Direct NDC (`piaSearch`)** | `PK 233` `ECO LIGHT` | `37,410.00` *(USD 133)* | **`36,287.70`** | **`0.9700`** (`-3.00%`) | `34,557` (`17,683 + 16,874`) | **`70,844.70`** | Raw XML `ns8:EquivAmount = 37,410.00` embedded in the **same JSON object**! `37,410 × 0.97 = 36,287.70` (`-1,122.30 PKR`, `0.00 PKR` error). |
| **PIA Direct NDC (`piaSearch`)** | `PK 233` `SMART` | `39,380.00` *(USD 140)* | **`38,198.60`** | **`0.9700`** (`-3.00%`) | `34,557` | **`72,755.60`** | Raw XML `ns8:EquivAmount = 39,380.00` × `0.97` = `38,198.60` (`-1,181.40 PKR`, `0.00 PKR` error). |
| **PIA Direct NDC (`piaSearch`)** | `PK 233` `FREEDOM` | `41,340.00` *(USD 147)* | **`40,099.80`** | **`0.9700`** (`-3.00%`) | `34,557` | **`74,656.80`** | `41,340.00 × 0.97 = 40,099.80` (`-1,240.20 PKR`, `0.00 PKR` error). |
| **Travelport GDS (`travelPortSearch`)** | `PK 233` `Lite` (`j1`) | `37,410.00` | **`37,410.00`** | **`1.0000`** (`0.00%`) | `34,557` (`34,557 + 0`) | **`71,967.00`** | Identical `PK 233` flight via Travelport GDS carries **0% commission deduction** (`+1,122.30 PKR` more expensive than PIA Direct NDC!). |
| **Travelport NDC (`travelPortSearch`)** | `SV 737` `ECO Basic` (`it_19`) | `73,970.00` | **`71,750.90`** | **`0.9700`** (`-3.00%`) | `26,664` | **`98,414.90`** | **`10/10` (`100%`) of Saudia (`SV`) fares across BOTH Travelport GDS & NDC** divide by `0.97` to an exact `10 PKR` integer! |
| **Travelport GDS (`travelPortSearch`)** | `SV 737` (`it_1`) | `85,220.00` | **`82,663.40`** | **`0.9700`** (`-3.00%`) | `26,264` | **`108,927.40`** | `85,220 × 0.97 = 82,663.40` (`-2,556.60 PKR`). Notice GDS taxes (`26,264`) are `400 PKR` lower than NDC (`26,664`), while NDC base is `11,250 PKR` cheaper. |
| **AirBlue Direct (`airBlueSearch`)** | `PA` `Economy Flex` (`ab_1_0`) | `28,880.00` | **`28,880.00`** | Integer PKR | `47,190` (`17,930 + 29,260`) | **`76,070.00`** | `Economy Value` (`74,550`), `Flex` (`76,070`), `Extra` (`78,350`). Fixed `taxes + fees = 47,190 PKR` across all 3 tiers. |
| **AirSial Direct (`airSialSearch`)** | `PF 784` `NIL BAGGAGE` (`as_0`) | `29,750.00` | **`29,750.00`** | Integer PKR | `41,135` (`17,300 + 23,835`) | **`70,885.00`** | Four branded tiers (`NIL BAGGAGE` `70,885`, `STANDARD` `+2,000`, `VALUE` `+4,300`, `PLUS` `+6,600`). Fixed `taxes + fees = 41,135` (`ISB-DXB`) / `43,140` (`LHE-JED`). |

> [!IMPORTANT]
> **Commercial Takeaway**: TravelsNetwork's returned `total` is **final B2B net payable** (with `-3.00%` carrier base-fare commission already passed through server-side on `SV` [GDS+NDC] and `PK` [PIA Direct NDC], and `0 RS` service fee). Booking `PK 233` via PIA Direct NDC saves **`PKR 1,122.30`** (`3.00%` of base) over booking the exact same seat via Travelport GDS on the very same portal!

### 3.3 Silent `0 RS` Rendering Anomaly on Non-Travelport `/traveller-details` Probes

During read-only `/traveller-details/{itr}/{itId}/{src}/{fareIndex}?token=` sampling, `fareCardHTML()` revealed asymmetric `fareIndex` parameter routing:
- **Travelport & PIA** pass numeric array indices (`0`, `1`, `2`), while **AirBlue, AirSial, FlyDubai, and OneAPI** pass `fare.raw.combinabilityCode` (`ab_combo_ab_1_0`, `as_combo_as_0`).
- When a mismatched fare key was supplied (`0` for AirBlue, `pia_62f5e47a` for PIA, `as_0` for AirSial), Laravel returned **`HTTP 200 OK` with empty flight legs and `Total Price: 0 RS / Base Fare: 0 RS / Grand Total: 0 RS`** rather than an HTTP `404`/`422` error — while passing non-numeric keys (`j1`, `SV__CC01`) to Travelport crashed with **`HTTP 500` Ignition debug dump**.

---

## 4. Exact Live GDS/NDC vs SAER `portal_6a64a79de34569f29b78f454` Cross-Match & Price Comparison

Offline cross-matching (`meta/saer-crossmatch-proof.json`, zero live SAER requests) compared all **`74`** captured `travelsnetwork.pk` itineraries against SAER's **`254`** `portal_6a64a79de34569f29b78f454` tickets (and all **`689`** tickets across SAER's `7` portals):

### 4.1 Definitive Negative Identity Proof (`0/254` Matches)

| Proof Dimension | `travelsnetwork.pk` (Live Capture) | SAER `portal_6a64a79de34569f29b78f454` (Offline Snapshot) | Verdict |
| :--- | :--- | :--- | :--- |
| **Exact `tour_id` / `group_price_detail_id` Overlap** | `0` numeric `tour_id`s (`it_1`, `as_it_1`, `ab_it_1`, `pia_it_1_*`) | `254` tickets (`tour_id` `10954`–`12872`, `group_price_detail_id` `22314`–`28067`; `141` on Umrah flight-board) | **`0/254` (`0.0%`)** (and `0/689` across all 7 SAER portals) |
| **Pricing Fingerprint (Round `1,000` PKR vs Dynamic)** | **`0/74`** round `1,000` PKR; **`6`** fractional-rupee totals (`.9`, `.7`, `.6`, `.4`) | **`254/254` (`100.0%`)** exact `PKR 1,000` multiples (`UMRAH` `n=138` med `184k`, `KSA` `n=78` med `94k`, `UAE` `n=37` med `75k`, `ksa` `n=1` at `96k`) | Structurally incompatible pricing models (live GDS/NDC vs fixed group blocks) |
| **Group Seat Inventory Counters** | Absent (`0` seat-block fields) | **`5,149`** total seats / **`3,198`** available across `254` tickets | `travelsnetwork.pk` has no group seat pool |
| **Typo Fingerprint Audit** | **`0`** occurrences | **`6`** `"PESHAWAR-DUBAI."` trailing-period sectors (`tour_id` `12485`–`12490`) + **`1`** lowercase `"ksa"` (`tour_id 12133`, `PESHAWAR-RIYADH`, `96,000 PKR`) | Exclusive to SAER's upstream `portal_6a64a79de34569f29b78f454` feed |

### 4.2 Exact Flight-Signature Head-to-Head Price Comparison

Even where the exact same aircraft, departure date, and sector appear in both systems, SAER's pre-purchased group blocks significantly undercut live GDS/NDC fares:

| Match Type | Flight Signature | `travelsnetwork.pk` Provider & Live Fare (PKR) | SAER Group Block & Price (PKR) | Delta (`SAER - TN`) |
| :--- | :--- | :--- | :--- | ---: |
| **Exact Sector + Flight (Target Portal)** | **`PK 233 \| 2026-12-27 \| ISB-DXB`** | **PIA Direct NDC** (`pia_it_1_26ef8`, `-3%` base): **`70,844.7`** | `portal_6a64a79de34569f29b78f454_12386` (`UAE`, One-Way, `5/10` seats): **`68,000`** | **`-2,844.7 PKR`** (`-4.0%`) |
| **Exact Sector + Flight (Target Portal)** | **`PK 233 \| 2026-12-27 \| ISB-DXB`** | **Travelport GDS** (`it_1`, gross base): **`71,967.0`** | `portal_6a64a79de34569f29b78f454_12386` (`UAE`, One-Way, `5/10` seats): **`68,000`** | **`-3,967.0 PKR`** (`-5.5%`) |
| **Exact Sector + Flight (Other SAER Portal)** | **`PF 784 \| 2026-12-27 \| ISB-DXB`** | **AirSial Direct** (`as_it_1`, `NIL BAGGAGE`): **`70,885.0`** | `portal_6a47f3cfcb7e30814815e0c8_sky-599d9a7d6c64` (`GROUP`, One-Way): **`66,000`** | **`-4,885.0 PKR`** (`-6.9%`) |
| **First-Segment Match (Target Portal)** | `SV 737 \| 2026-12-25 \| LHE-JED` vs `LHE-DMM` | Travelport NDC (`it_19`): **`98,414.9`** · GDS (`it_1`): **`108,927.4`** · NDC (`it_20`/`21`): **`122,965.6`** · GDS (`it_5`): **`137,018.6`** | `portal_6a64a79de34569f29b78f454_12053` (`KSA`, `LHE-DMM`): **`80,000`** | **`-18,414.9` to `-57,018.6 PKR`** |
| **First-Segment Match (Target Portal)** | `XY 884 \| 2026-12-25 \| LHE-JED` vs `LHE-DMM` | Travelport GDS (`it_2`): **`118,565.0`** | `portal_6a64a79de34569f29b78f454_12024` (`KSA`, `LHE-DMM`): **`75,000`** | **`-43,565.0 PKR`** |

---

## 5. Booking Hold Lifecycle, `SITO` Ticketing & Prepaid Ledger / 1Link PSID Settlement

### 5.1 `SITO` Ticketing & 10-Minute Session Hold Flow

Verified from `captures/details/isb-dxb-travelport-{gds,ndc}.html` and `captures/portal/agent-flights-allFlight.html`:
- **Booking Form Action**: `POST /booking-confirmation-success/{itr}/{itId}/{src}/{fareIndex}?token=<32hex>` *(never called during audit)*.
- **Mandatory Hidden Ticketing Parameters**:
  - `ticketType = "SITO"` (**Sold Inside, Ticketed Outside** — standard IATA BSP ticketing designation for multi-GDS/consolidator issuance).
  - `action_type = "continue_hold"` (button label: **"Continue & Hold"** — creates a held PNR without immediate ticket issuance).
- **10-Minute Quote/Session Countdown**: Server injects `window.TOKEN_EXPIRES_AT` (observed `+10:00` from page render, e.g., `2026-12-22T20:47:55+05:00`, PKT `+05:00`) handled by `/public/newfront/booking-timer.js`, plus `window.PASSPORT_EXPIRY_MIN` (`today + 6 months`, e.g. `2027-06-22`).
- **Automated PNR Hold-Expiry Tracking**: Opening `/Agent/Flights/allFlight` automatically calls `GET /getExpireTime` on load (`runBulkExpire(true)`) to refresh airline hold-expiry deadlines on `Booked/Hold (PNR)` bookings across `6` tracked lifecycle states (`Hold`, `Ticketed`, `Cancelled`, `Refunded`, `Voided`, `Manual Cancel`).

### 5.2 Prepaid Balance, 5 Faisalabad Corporate Banks & 1Link PSID Top-Up Flow

The portal operates on a **100% prepaid agency ledger** (header displays live `Balance: 0`; `/Agent/Accounts/ledger` tracks double-entry `Voucher #`, `Date`, `Description`, `Debit (PKR)`, `Credit (PKR)`, `Balance (PKR)`). Agents fund their balance via `/Agent/Banks/addPayment` across **3 tabs**:

1. **IBFT / Bank Transfer (`POST /Agent/Banks/createPayment`, `multipart/form-data`)**: Deposit slip upload (`Deposit Type: Topup`) against **5 Faisalabad corporate accounts** (verified verbatim on `/Agent/Banks/allBanks`, all titled **`TRAVEL NETWORK & TOURS`**, branch city **`FAISALABAD`**):

| Bank | Account Title | Account Number | IBAN | City |
| :--- | :--- | :--- | :--- | :--- |
| **Habib Bank Limited (HBL)** | `TRAVEL NETWORK & TOURS` | `0611-7900406403` | `PK05HABB0006117900406403` | FAISALABAD |
| **Bank Al-Falah Limited (BAFL)** | `TRAVEL NETWORK & TOURS` | `0107-1003080776` | `PK55ALFH0107001003080776` | FAISALABAD |
| **Meezan Bank Limited (MZB)** | `TRAVEL NETWORK & TOURS` | `0401-0108013434` | `PK17MEZN0004010108013434` | FAISALABAD |
| **Faysal Bank Limited (FBL)** | `TRAVEL NETWORK & TOURS` | `3709-301000004867` | `PK50FAYS3709301000004867` | FAISALABAD |
| **United Bank Limited (UBL)** | `TRAVEL NETWORK & TOURS` | `1940-337541852` | `PK12UNIL0109000337541852` | FAISALABAD |

2. **One Link (1Link PSID Generator)**: Submits `POST /Agent/Banks/generatePSID` (`Customer Name*`, `Amount* PKR`, `Mobile Number`, `CNIC Number`) to mint a one-time **PSID** (*Payer Service Identification Device*) voucher with both **`Amount (WID)`** (Within Due Date) and **`Amount (AD)`** (After Due Date), tracked via `GET /Agent/Banks/getAgentPSIDs` (returned `{"success":true,"psids":[]}` live) with status badges `Paid`, `Unpaid`, and `Expired`.
3. **Credit Card**: Renders a static **`"Coming Soon"`** placeholder (no payment gateway wired).

> [!NOTE]
> **Historical Account Activity Check**: Live authenticated inspection on `2026-12-22` confirmed **`0`** flight bookings, **`0`** Umrah/MOFA bookings, **`0`** generated PSIDs, **`0`** uploaded bank slips, **`0`** ledger entries, and **`Balance: 0 PKR`**.
