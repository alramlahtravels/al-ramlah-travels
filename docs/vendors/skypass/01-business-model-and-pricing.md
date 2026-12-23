# 01 — Business Model, Dual-Engine Unit Economics & SAER `portal_6a47f3cfcb7e30814815e0c8` Pricing Proof

> **Primary Evidence**: All counts, unit economics, seat-hold formulas, and cross-vendor markup proofs below are derived 100% offline from `meta/skypass-inventory-parsed.json` (`236` unique Group Tickets + `195 × 15 = 2,925` Umrah Packages API rows), `meta/cross-vendor-proof.json` (7-portal SAER & KPT offline match), all `7` `POST /agents/filter-groups` JSON captures, all `5` Group Ticket booking detail pages (`gt-*.html`), both Umrah API detail pages (`umrah-api-detail-{1,2}.html`), the `dompdf 2.0.3` PDF flyer (`UP-110183-12849992.pdf`), and both bank/ledger pages (`bank_details?type={ticketing,umrah}`, `ledger.html`).

---

## 1. Corporate Entity, Dual-Engine Architecture & Supply-Chain Role

- **Legal & Trade Identity (`skypass.pk`)**: **`SKY PASS TRAVEL AND TOURS PVT LTD`** (trading as **Skypass Travel & Tours**), headquartered at Office No. 3, Mezzanine Floor, Rehman Plaza, 75 East Fazal-e-Haq Road, Block G, G-7/3 Blue Area, Islamabad, Pakistan (`051-8489184`, `info@skypass.pk`, `groups@skypass.pk`).
- **Separate Entity Clarification (`skypassair.com`)**: `https://www.skypassair.com` (*"Skypass Air Travels"*, Shop #: 114, 115 Burj Al Azeem Plaza, Batkhela, KP, Pakistan; `0932-411653`; `bookings@skypassair.com`) is a **completely independent B2B travel agency** built by **Cubix Solution** (`thecubixsolutions.com`) on Hostinger `hcdn` (`PHP/8.3.38`). It shares zero corporate ownership, zero inventory, and zero backend infrastructure with `skypass.pk`.
- **Dual-Engine Wholesale Business Model**: Inside the authenticated portal, `/agent-dashboard` splits `skypass.pk` cleanly into **two architecturally decoupled product engines** with separate sidebars, separate booking tables, separate identifier schemes, and separate bank configurations:
  1. **Engine A — First-Party Group Tickets (`/agents/book-group-tickets`)**: SkyPass's own Laravel/MySQL group-seat allotment engine (`236` unique flights across `10` airlines and `27` sectors: `Umrah`, `KSA-One-Way`, `UAE-One-Way`, `OM-One-Way`, `BAH-One-Way`). Keyed by sequential integer `ticket_id` (`12982`–`14398` in captured samples) + `open_seats_slot` (`30985`–`31762`), obfuscated in list URLs via Laravel `Crypt::encrypt()`. **This is the exact upstream feed scraped by SAER as `portal_6a47f3cfcb7e30814815e0c8` (`sky-*`).**
  2. **Engine B — External Umrah Group Packages API (`/agents/book-umrah-packages-api`)**: A white-label consumption layer over an external UUIDv4-keyed Umrah package consolidator API (`group_oid` + `package_oid` UUIDs, **`UP-110183`** flyer prefix indicative of **Arch Tech / eTravel CRM** `UP-*` lineage) rendering **`195` departure group cards × `15` hotel tiers = `2,925` priced rows** (`6,776` total seats) in one `20.95 MB` SSR response. Mostly disjoint from SkyPass's own Group Tickets (`19 / 191` flight-date overlap).

---

## 2. Engine A — Group Tickets Unit Economics (`236` Unique Flights)

### 2.1 Live Inventory & Category Breakdown (`POST /agents/filter-groups`)

SkyPass exposes `7` top-level filter tabs via `POST /agents/filter-groups` (`top_filters=<category>`), plus the initial `All` load on `GET /agents/book-group-tickets`:

| Filter Category | Raw Category Rows | Unique Flights (`legSig`) | Min PKR | P25 PKR | Median PKR | P75 PKR | Max PKR | Mean PKR |
| :--- | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **`Umrah`** (Round-Trip) | `96` | **`95`** | `172,000` | `178,000` | **`180,000`** | `182,000` | `188,000` | `180,669` |
| **`KSA-One-Way`** | `83` | **`82`** | `62,000` | `92,000` | **`96,000`** | `96,000` | `120,000` | `93,841` |
| **`UAE-One-Way`** | `36` | **`36`** | `44,000` | `58,000` | **`66,000`** | `70,000` | `78,000` | `63,667` |
| **`OM-One-Way`** | `18` | **`18`** | `70,000` | `76,000` | **`76,000`** | `76,000` | `82,000` | `76,556` |
| **`BAH-One-Way`** | `5` | **`5`** | `78,000` | `95,000` | **`95,000`** | `98,000` | `98,000` | `92,800` |
| **`QATAR-One-Way`** | `0` | `0` | — | — | — | — | — | — |
| **`UK-One-Way`** | `0` | `0` | — | — | — | — | — | — |
| **Total / Unified** | **`238`** (`237` on initial `All`) | **`236`** | `44,000` | — | — | — | `188,000` | — |

- **Reconciliation of `238` vs `237` vs `236`**:
  - Initial `GET /agents/book-group-tickets` returns **`237`** rows, while the `7` category `POST /agents/filter-groups` calls sum to **`238`** rows (the `1` extra row added between the initial GET and the Umrah POST is AirSial `PF 718 / PF 719` `ISB-JED-ISB` `2026-12-27` → `2027-01-10` at `PKR 180,000`).
  - Deduplicating by canonical flight-leg signature (`legSig`) yields **`236` unique flights**: `Umrah` (`96` rows → `95` unique) contains **`1` exact duplicate** (`PK 859 / PK 860` `LHE-JED-LHE` `2027-01-11` → `2027-01-26`), and `KSA-One-Way` (`83` rows → `82` unique) contains **`1` duplicate** `legSig` across two allotment blocks.
- **Carrier & Route Footprint**: **`10` airlines** (`air-sial`: `63`, `fly-jinnah`: `43`, `pakistan-international-airlines`: `35`, `saudi-airline`: `29`, `flynas`: `15`, `riyadh-air`: `13`, `salam-air`: `12`, `flyadeal`: `11`, `air-arabia`: `10`, `flydubai`: `5`) across **`27` sectors** (`141` One-Way [`127` non-stop 1-leg + `14` 1-stop 2-leg via `MCT`/`DXB`], `95` Round-Trip Umrah) spanning **`2026-12-24` → `2027-01-31`**. Meals are included on `144 / 236` (`61.0%`) flights (`92` meal=`No`).

### 2.2 Adult-Only Online Pricing, Legacy Commented Child/Infant Rates & Zero Commission

Inspection of all `5` captured Group Ticket booking-detail pages (`captures/details/gt-*.html`) proves how SkyPass prices Group Tickets:

| Passenger Class | Live UI Display (`gt-*.html`) | Online Total Formula | Legacy Commented-Out JS Vars (`createAdultFields()`) |
| :--- | :--- | :--- | :--- |
| **Adult** | **`PKR <adultPriceInput>`** | `numAdults × adultPriceInput` | Active (`44,000` / `78,000` / `86,000` / `180,000` / `182,000`) |
| **Child** | **`N/A`** | **Excluded (`0`)** (`// childPriceInput` commented out!) | Still echoed in HTML comments: `78,000` (`9P`), `84,000` (`OV`), `44,000` (`G9`), `180,000` (`PK`), `184,000` (`SV` — note `+2k` higher than Adult `182k`!) |
| **Infant** | **`Price On Call`** | **Excluded (`0`)** (`// infantsPriceInput` commented out!) | Still echoed in HTML comments: `34,000` (One-Way `9P`/`OV`/`G9`) and `35,000` (Umrah `PK`/`SV`) |

- **Pricing Basis & Commission**: **`priceBasis = "b2b_net"`**, **`commissionDeductionPkr = 0`**. Every displayed PKR fare is the net B2B payable amount billed to the agent's ledger (`/agents/ledger` tracks `Opening Balance`, `Debit`, `Credit`, `Balance`, `Total Spent`, `Current Balance` — all `PKR 0` on the zero-booking test account). Although the ledger's `Booking Details` modal includes a `Discount` column (`SR # | Price | Discount | Title | ...`), no upfront agent commission or percentage rebate is deducted at checkout.
- **Seat Inventory Rules & Policies (from inline JS)**:
  - `var av = Number(N)`: Live remaining seats (`1`, `1`, `5`, `12`, `35` across the `5` sampled detail pages). **Crucially, `av` is NOT shown on the `/agents/book-group-tickets` listing table** — only inside `booking-details/<encryptedId>`.
  - `var seats_policy = Number(0)`, `var agent_overbooking = Number(0)` (when `0`, JS assigns `agent_overbooking = av`), `var max_child = Number(0)`.
  - Capacity check counts **`numAdults + numChildren <= av`** (infants do NOT consume a seat; the legacy `numAdults + numChildren + numInfants > av` check is commented out).

### 2.3 Seat Soft-Hold (`check-seats-available`) & Auto-Release (`release-seats`) Mechanics

When an agent enters a seat count in `#adults` and leaves the input (`blur` event), SkyPass executes a **live server-side seat soft-hold**:

$$\text{timeToRefresh (minutes)} = \begin{cases} 10 & \text{initial default before blur} \\ 2 \times \text{Number}(\#\text{adults}) & \text{on } \#\text{adults blur} \end{cases}$$

1. **Lock Request**: `POST /agents/check-seats-available` with `{ group_id: '<ticket_id>', open_seats_slot: '<slot_id>', quantity: <adults> }` and `X-CSRF-TOKEN`.
2. **Countdown & Auto-Release**: On success (`!response.error`), `setRefreshTimeout()` arms a JavaScript `setTimeout` for `timeToRefresh × 60 × 1000` ms (`2` minutes per seat requested — e.g., `2` seats = `4` min hold, `5` seats = `10` min hold). When the timer expires — OR when the user navigates away (`window.onbeforeunload`) — the page fires `POST /agents/release-seats` with `{ group_id, open_seats_slot }` and reloads the page (`location.reload()`).
3. **Sync Warning**: Any scraper/MCP **MUST NEVER** trigger `blur` or POST to `/agents/check-seats-available`, as doing so locks real wholesale seats for `2 × qty` minutes! Pure `GET /agents/book-tickets/booking-details/<encryptedId>` is 100% read-only and never locks seats.

### 2.4 Payment Terms, Booking States & Corporate Ticketing Banks

- **7-Bucket Booking Financial Lifecycle**: SkyPass segments agent ticket bookings across `7` status routes: `All Pendings` → `On Hold (Partial)` → `On Hold` → `Credit Given` → `Confirmed` → `Cancelled` (plus unified `All Bookings`). Agents settle balances via bank transfer and submit payment proofs through the `Add Payment` modal (`POST /agents/get_agent_payment_form` → `POST /agents/adjust_payment_booking` multipart upload).
- **Ticketing Corporate Banks (`/agents/bank_details?type=ticketing` — `3` Accounts)**:

| # | Bank Name | Account Title | Account / IBAN | Branch Address |
| :-: | :--- | :--- | :---: | :--- |
| **1** | **HBL** | `SKY PASS TRAVEL AND TOURS PVT LTD` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | CDA Civic Centre Main Branch Melody, Islamabad - Pakistan |
| **2** | **Meezan Bank Limited** | `SKY PASS TRAVEL AND TOURS PVT LTD` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | Jinnah Avenue Branch, Islamabad – Pakistan |
| **3** | **United Bank Limited (UBL)** | `SKY PASS TRAVEL AND TOURS PVT LTD` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | UBL D-Chowk Branch, Islamabad - Pakistan |

*(Note: `/agents/bank_details?type=umrah` shows **`0 bank accounts`** — `"No bank details available"`.)*

---

## 3. 100% Confirmed Proof: SAER `portal_6a47f3cfcb7e30814815e0c8 === skypass.pk` & Zero-Markup Pass-Through

Offline cross-matching of SkyPass's `2026-12-22 18:17Z` capture against SAER's `2026-12-22 09:02Z` morning snapshot (`flights-agency.json` across all `7` SAER supplier portals + `flight-board.json`) establishes **beyond mathematical doubt** that **`portal_6a47f3cfcb7e30814815e0c8` (`tour_id = sky-*`) IS `skypass.pk`**:

### 3.1 Five-for-Five Exact Primary Key (`ticket_id === group_id`) & Monotonic Seat-Decay Proof

| Captured Sample File | SkyPass `<input name="ticket_id">` | SAER `group_id` | SAER `tour_id` | Sector & Flight | SAER `09:02Z` Price (PKR) | SkyPass `18:19Z` Price (PKR) | Delta (SAER − Sky) | SAER `09:02Z` Seats | SkyPass `18:19Z` `var av` | 9h Decay |
| :--- | :---: | :---: | :--- | :--- | ---: | ---: | ---: | :---: | :---: | :---: |
| `gt-bah-flyjinnah.html` | **`12982`** | **`12982`** | `sky-4667591bc8ba` | `ISB-BAH` `9P 764` (`24 Dec`) | `82,000` | `78,000` | `+4,000` *(drop)* | `7` | **`5`** | `-2` |
| `gt-ksa-1stop-salamair.html` | **`13496`** | **`13496`** | `sky-7933b24333bf` | `ISB-MCT-RUH` `OV 564` (`25 Dec`) | `86,000` | `86,000` | **`0`** | `3` | **`1`** | `-2` |
| `gt-uae-airarabia.html` | **`14293`** | **`14293`** | `sky-0debaf4f2c41` | `PEW-SHJ` `G9 557` (`24 Dec`) | `44,000` | `44,000` | **`0`** | `1` | **`1`** | `0` |
| `gt-umrah-pia-or-flynas.html` | **`14398`** | **`14398`** | `sky-2ce737b1ebbd` | `LYP-JED-LYP` `PK 763` (`05 Jan`) | `180,000` | `180,000` | **`0`** | `16` | **`12`** | `-4` |
| `gt-umrah-saudia-rt.html` | **`14362`** | **`14362`** | `sky-f75319d7bdfa` | `MUX-JED-MUX` `SV 801` (`04 Jan`) | `182,000` | `182,000` | **`0`** | `35` | **`35`** | `0` |

- **How SAER Scrapes SkyPass**: Because `/agents/book-group-tickets` hides remaining seat counts and encrypts row IDs in `booking-details/<LaravelEncryptedId>`, SAER's crawler authenticates to `skypass.pk`, follows each `booking-details/<encryptedId>` link, extracts `<input type="hidden" name="ticket_id" value="N">` as SAER's `group_id`, and regex-parses inline JS `var av = Number(N)` as `available_seats` / `total_seats`.

### 3.2 Full Inventory Overlap & SAER Markup Distribution (`SAER adult_selling − SkyPass pricePkr`)

- **Coverage Match**:
  - **SAER `flight-board.json` Umrah**: **`84 / 84` (`100.0%`)** exact match.
  - **SAER `flights-agency.json`**: **`198 / 210` (`94.29%`)** matched (`196` exact all-legs + `2` first-leg match; **`196 / 198`** exact baggage string match including SkyPass's signature `"20+07 KG"` formatting; **`198 / 198`** exact meal flag match). The `12` unmatched SAER morning rows all had only `1`–`5` seats at `09:02Z` and sold out during the 9-hour window before our `18:17Z` capture.
  - **Fresh SkyPass-Only Inventory Absent from SAER**: **`40`** live SkyPass Group Ticket flights were **NOT** in SAER's morning snapshot (`26` KSA-One-Way — heavy January `RX 662`/`RX 676` Riyadh Air, `PF 746`, `9P 570`/`780`, `F3 656` additions — plus `12` Umrah and `2` UAE-One-Way).
- **Exact Markup / Pass-Through Verdict**: **SAER applies `0 PKR` median markup on SkyPass (`157 / 198 = 79.3%` exact `0 PKR` delta)**.

| Category | Matched Flights | Exact `0 PKR` | Min Delta | P25 | **Median** | P75 | Max Delta | Mean Delta | Exact Delta Histogram (PKR: count) |
| :--- | :---: | :---: | ---: | ---: | :---: | ---: | ---: | ---: | :--- |
| **`Umrah`** | **`84`** | **`80` (`95.2%`)** | `0` | `0` | **`0`** | `0` | `+2,000` | `+95` | `0`: 80 · `+2,000`: 4 |
| **`KSA-One-Way`** | `57` | `40` (`70.2%`) | `-38,000` | `0` | **`0`** | `0` | `+14,000` | `-105` | `0`: 40 · `+2k`: 2 · `+4k`: 1 · `+6k`: 4 · `+8k`: 1 · `+14k`: 2 · `-2k`: 3 · `-4k`: 1 · `-8k`: 1 · `-18k`: 1 · `-38k`: 1 |
| **`UAE-One-Way`** | `34` | `21` (`61.8%`) | `0` | `0` | **`0`** | `+4,000` | `+14,000` | `+2,176` | `0`: 21 · `+2k`: 1 · `+4k`: 6 · `+6k`: 4 · `+10k`: 1 · `+14k`: 1 |
| **`OM-One-Way`** | `18` | `14` (`77.8%`) | `0` | `0` | **`0`** | `0` | `+4,000` | `+889` | `0`: 14 · `+4k`: 4 |
| **`BAH-One-Way`** | `5` | `2` (`40.0%`) | `-7,000` | `-7,000` | **`0`** | `0` | `+4,000` | `-2,000` | `0`: 2 · `+4k`: 1 · `-7k`: 2 |
| **All Matched (`198`)** | **`198`** | **`157` (`79.3%`)** | **`-38,000`** | **`0`** | **`0`** | **`0`** | **`+14,000`** | **`+414`** | `0`: **157** (`79.3%`) · positive: `32` (`16.2%`) · negative: `9` (`4.5%`) |

> **Economic Interpretation**: Why do One-Way fares show bidirectional deltas from **`-38,000 PKR`** (SkyPass raised fare by `38k` after SAER's morning scrape) to **`+14,000 PKR`** (SkyPass cut close-in departure fares by `4k–14k` to clear seats, e.g., `9P 764` `ISB-BAH` `24 Dec` cut from `82,000` → `78,000`)? Because SAER passes SkyPass prices through at **`0 PKR` markup** (especially visible on Umrah: `80/84 = 95.2%` exact `0 PKR`, `4/84` at `+2,000` intraday drift), while volatile One-Way fares drift intraday between `09:02Z` and `18:17Z`. Direct integration with `skypass.pk` eliminates stale-price risk and captures SkyPass's `40` newly added flights immediately.

### 3.3 Cross-Check Against Other 6 SAER Portals & KPT Travels

| External Supplier Pool | Total Flights / Pkgs | Matched vs SkyPass Group Tickets | Match % | Verdict |
| :--- | :---: | :---: | :---: | :--- |
| **SAER `portal_6a47f3cfcb7e30814815e0c8`** (`sky-*`) | `210` (`84` Umrah) | **`198`** (`84/84` Umrah) | **`94.29%`** | **100% CONFIRMED `skypass.pk`** (`5/5` exact `ticket_id`) |
| SAER `portal_6a5f3dd5649a787125d1f92c` | `33` (`0` Umrah) | `12` (first-leg only) | `36.36%` | Disjoint (`0` exact multi-leg; median delta `+2k`, range `-18k..+6k`) |
| SAER `portal_6a64a79de34569f29b78f454` | `254` (`138` Umrah) | `62` (first-leg only) | `24.41%` | Disjoint (`0` exact multi-leg; shared scheduled Pakistan–KSA flights) |
| SAER `portal_6a5f38a5649a787125d1f929` | `14` (`0` Umrah) | `2` | `14.29%` | Disjoint (`+3k..+6k` delta) |
| SAER `portal_6a47f347cb7e30814815e0c6` | `65` (`65` Umrah) | `9` | `13.85%` | Disjoint (`+1k..+5k` delta) |
| SAER `portal_6a47f417cb7e30814815e0c9` | `69` (`67` Umrah) | `2` | `2.90%` | Disjoint (`-3.5k..-0.5k` delta) |
| SAER `portal_6a47f395cb7e30814815e0c7` | `44` (`44` Umrah) | `0` | `0.00%` | Disjoint |
| **KPT Travels (`b2b-kpttravels.com`)** | `66` Umrah pkgs | **`1`** GT (`SV801` `11 Jan`, `0 PKR` delta at `182k`) / **`5`** Umrah API | `1.52%` | Independent Multan originator (common Saudia `SV801` schedule only) |

---

## 4. Engine B — Umrah Group Packages API Unit Economics (`195 × 15 = 2,925` Rows)

### 4.1 External API Lineage (`UP-*` / Arch Tech eTravel CRM) & Inventory Scale

Unlike Engine A (which uses integer `ticket_id`s), `/agents/book-umrah-packages-api` proxies an **external UUIDv4 Umrah package API** that ships **`195` departure group cards × exactly `15` hotel tiers = `2,925` bookable package rows** inside a single **`20,950,255 B` (`20.95 MB`)** server-rendered HTML document:

- **Identifiers & Lineage**:
  - Each departure card carries a UUIDv4 **`group_oid`** (e.g., `82117f36-424f-404d-9d0d-385ffedb4398`) and each of its `15` hotel rows carries a unique UUIDv4 **`package_oid`** (e.g., `4ca656f9-c2b3-4ff1-924f-337449534fe2`).
  - Booking links follow `/agents/book-umrah-packages-api/booking-details/{sharing|quad|triple|double}/{package_oid}/{group_oid}/{total_seats}`, where the trailing integer is **`total_seats`** (`1`–`51` seats per group; median **`38`**, mean `35`, **`6,776` total seats** across `195` groups).
  - PDF flyers are generated dynamically via **`dompdf 2.0.3 + CPDF`** at `/agents/book-umrah-packages-api/group/{group_oid}-{32hexHash}/pdf` with `Content-Disposition: attachment; filename="UP-110183-12849992.pdf"` and PDF `/Title (UP-110183)` — matching the **`UP-*` package-code lineage of Arch Tech / eTravel CRM** Umrah feeds (`14` distinct 32-hex suffix clusters across the `195` PDF links, led by `11be962ffbc68ce15465bf0fc0ff8239` on `88` cards).
- **Airlines, Sectors, Durations & Date Horizon**:
  - **`6` airlines**: `PK` (Pakistan International), `SV` (Saudi Arabian Airlines), `9P` (Fly Jinnah), `PF` (AirSial), `XY` (Flynas), `FZ` (Flydubai).
  - **`7` sectors**: `LHE-JED-LHE`, `ISB-JED-ISB`, `MUX-JED-MUX`, `LYP-JED-LYP`, `PEW-JED-PEW`, `SKT-JED-SKT`, plus **`LYP-DXB-MED-DXB-LYP`** (connecting Madinah arrival via Dubai on Flydubai!).
  - **Horizon & Durations**: Departures **`2026-12-28` → `2027-02-28`** across **`9` distinct durations (`15`–`29` days / `14`–`28` nights; `21` days on `99 / 195 = 50.8%` of cards)** (note: the `44` unique integer values spanning `1`–`51` in URL trailing segments are `total_seats` per line above, not duration days).
  - **Disjoint Supply Proof**: Only **`19 / 191`** unique `(depDate, flightNo)` departure keys in the Umrah API overlap with SkyPass's own Engine A Group Tickets (and at most `19` overlap with any single SAER portal; `5` with KPT), confirming Engine B is a distinct third-party Umrah package wholesaler feed.

### 4.2 Exact Room-Tier, Child Without Bed & Infant Pricing Distribution (`2,925` Rows)

Every card states **"Per Person Price (Includes Visa, Ticket, Accommodation & Transport)"** and lists `4` adult bed-occupancy tiers plus card-level `Child Without Bed` and `Infant` flat PKR rates:

| Price Tier | Rows Parsed | Non-Zero Rows | Zero (`0`) Rows | Min PKR | P25 PKR | **Median PKR** | P75 PKR | Max PKR | Mean PKR |
| :--- | :---: | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Sharing (5-Bed)** *(non-zero)* | `2,925` | **`2,535`** | **`390`** (`13.33%`)* | `247,000` | `286,500` | **`306,000`** | `331,000` | `473,000` | `311,739` |
| **Quad (4-Bed)** | `2,925` | `2,925` | `0` | `254,000` | `297,000` | **`321,500`** | `359,500` | `585,000` | `333,404` |
| **Triple (3-Bed)** | `2,925` | `2,925` | `0` | `264,000` | `313,000` | **`345,500`** | `394,500` | `692,000` | `360,059` |
| **Double (2-Bed)** | `2,925` | `2,925` | `0` | `284,000` | `343,500` | **`391,000`** | `462,000` | `905,500` | `413,341` |
| **Child Without Bed** *(per card)* | `195` | `195` | `0` | `206,000` | `220,000` | **`220,000`** | `220,000` | `220,000` | `219,497` |
| **Infant (`< 2 yrs`)** *(per card)* | `195` | `195` | `0` | **`75,000`** | **`75,000`** | **`75,000`** | **`75,000`** | **`75,000`** | **`75,000`** |

*\*Critical Pricing Anomaly (`SKY-BUG-02`)*: Exactly **`390` of `2,925` rows (`2` rows per card × `195` cards)** — specifically **Tiers 14 & 15**, which pair Makkah hotels with **`Madinah Markazia / Similar (Markazia)`** — render **`0 Book Now`** as a live clickable Sharing link! Markazia Madinah properties do not offer 5-bed Sharing rooms (Quad/Triple/Double only); sync parsers **MUST** convert `0` to `null` (unavailable) so `PKR 0` never leaks onto public pages.

### 4.3 Representative 15-Tier Hotel Matrix (`21 Days`, `PK 759/760` `LHE-JED-LHE`, `12N` Makkah + `8N` Madinah)

Every departure card uses the same **`15`-tier fixed hotel pairing ladder** across **`5` Makkah hotel groups** and **`4` Madinah hotel groups** (sample Card #1, `group_oid = 82117f36-424f-404d-9d0d-385ffedb4398`, `21` seats, `Child Without Bed: 220,000`, `Infant: 75,000`):

| Tier | Makkah Hotel (`12N`) | Madinah Hotel (`8N`) | Sharing | Quad | Triple | Double |
| :-: | :--- | :--- | ---: | ---: | ---: | ---: |
| **1** | `WEDAM SIX` (Shuttle) | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` (Shuttle) | `268,000` | `273,000` | `283,000` | `303,000` |
| **2** | `WEDAM SIX` (Shuttle) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | `276,500` | `282,000` | `295,000` | `321,000` |
| **3** | `WEDAM SIX` (Shuttle) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | `282,500` | `289,000` | `304,000` | `335,000` |
| **4** | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` (`1200 M`) | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` (Shuttle) | `276,500` | `282,000` | `295,000` | `320,500` |
| **5** | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` (`1200 M`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | `287,000` | `293,000` | `310,000` | `343,500` |
| **6** | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` (`1200 M`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | `294,500` | `301,500` | `321,500` | `360,500` |
| **7** | `LAND PREMIUM / LOLO TOHEED / SIMILAR` (`1100`) | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` (Shuttle) | `281,500` | `291,500` | `307,500` | `339,500` |
| **8** | `LAND PREMIUM / LOLO TOHEED / SIMILAR` (`1100`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | `292,000` | `302,500` | `322,500` | `362,500` |
| **9** | `LAND PREMIUM / LOLO TOHEED / SIMILAR` (`1100`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | `299,500` | `311,000` | `334,000` | `379,500` |
| **10** | `MASARAT KHALIL / NADA HIJRA / SIMILAR` (`750 M`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | `311,000` | `318,000` | `340,500` | `385,000` |
| **11** | `MASARAT GOLDEN / SIMILAR` (`600 M`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | `345,000` | `357,500` | `383,000` | `434,000` |
| **12** | `MASARAT KHALIL / NADA HIJRA / SIMILAR` (`750 M`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | `318,500` | `326,500` | `351,500` | `402,500` |
| **13** | `MASARAT GOLDEN / SIMILAR` (`600 M`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | `352,500` | `366,000` | `394,500` | `451,500` |
| **14** | `MASARAT KHALIL / NADA HIJRA / SIMILAR` (`750 M`) | `Madinah Markazia / Similar` (`Markazia`) | **`0`** *(N/A)* | `398,500` | `448,000` | `546,500` |
| **15** | `MASARAT GOLDEN / SIMILAR` (`600 M`) | `Madinah Markazia / Similar` (`Markazia`) | **`0`** *(N/A)* | `438,000` | `490,500` | `595,500` |

- **Hotel Gallery Discrepancy (`/agents/makkah-hotels` [`6`] & `/agents/madinah-hotels` [`3`])**:
  - `/agents/makkah-hotels` displays `6` cards (`Hamouda al masi`, `MASARAT GOLDEN`, `MASARAT KHALIL / NADA`, `TARA MAJD`, `WEDAM SIX`, `WHITE LION`), all showing `"No image"` placeholders — and **miscategorizes `Hamouda al masi` under Makkah** even though all `195` Umrah API cards place `HAMOUDA AL MASI / SIMILAR 650 M` in **Madinah** (`SKY-BUG-06`).
  - `/agents/madinah-hotels` displays `3` cards (`AFFAQ AL MASI / QADAT`, `HAMOUDA NEBRAS 182` [OCR/typo for `1&2`], `MUKHTARA DIAMOND`), all showing `"No image"`.
- **Cross-Vendor Infant Benchmark**: SkyPass Umrah API's flat **`PKR 75,000`** infant rate matches Jinnah (`PKR 75,000–78,000`), sits slightly above UpSky (`PKR 72,000`) and SAER (`PKR 72,230`), and trails KPT Travels' industry-low `PKR 66,000`.
