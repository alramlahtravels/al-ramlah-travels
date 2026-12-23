# 10 — Exhaustive Catalog Census, SAER 1:1 Proof, 65-Row Pacing Log & Sync Edge Cases (`skypass.pk`)

> **Forensic Scope**: Field-level data dictionaries across Engine A (`Group Tickets` + `booking-details/<encryptedId>`) and Engine B (`Umrah Group Packages API`), fare quartile tables, **100% Confirmed SAER `portal_6a47f3cfcb7e30814815e0c8 === skypass.pk` & 7-Vendor Offline Cross-Match Proof**, verbatim **65-row** `request-log.jsonl` compliance ledger, and **`14` prioritized sync edge cases (`SKY-EC-01`..`SKY-EC-14`)**.

---

## 1. Field-Level Data Dictionaries

### 1.1 Engine A — Group Tickets List Row (`GET /agents/book-group-tickets` & `POST /agents/filter-groups`)

| Field | DOM / JSON Source | Data Type | Nullability & Observed Values |
| :--- | :--- | :--- | :--- |
| `category` | `POST top_filters` | `enum` | `Umrah`, `KSA-One-Way`, `UAE-One-Way`, `OM-One-Way`, `BAH-One-Way`, `QATAR-One-Way`, `UK-One-Way` |
| `airlineSlug` | Row CSS class + `airlines_list[].name` | `string` | `10` active carriers (`air-sial`, `fly-jinnah`, `pakistan-international-airlines`, `saudi-airline`, `flynas`, `riyadh-air`, `salam-air`, `flyadeal`, `air-arabia`, `flydubai`) |
| `airlineId` / `airlineIata` | `airlines_list[].id` / `.order` | `int` / `string` | `1=SV`, `7=G9`, `8=PF`, `10=9P`, `12=FZ`, `22=XY`, `24=PK`, `26=OV`, `27=F3`, `28=RX` |
| `sectorGroup` | Hidden marker `start-<SECTOR>-end` + `airlines_list[].route` | `string` | `27` active sectors (`ISB-JED-ISB`..`SKT-JED-SKT`) |
| `tripType` / `legCount` | Derived from `<br>` legs & origin/dest | `enum` / `int` | `One-way` (`141`: `127` 1-leg + `14` 2-leg 1-stop) or `Round-trip` (`95`: all 2-leg) |
| `legs[].dateIso` | Col 1 (`26 Dec 2026`) | `YYYY-MM-DD` | `2026-12-24`..`2027-01-31` (`0` nulls) |
| `legs[].flightNo` | Col 2 (`G9 865`, `SV 801`) | `string` | Carrier code + space + digits (`0` nulls) |
| `legs[].sector` | Col 3 (`PEW-RKT`, `ISB-MCT`, `MCT-RUH`) | `AAA-BBB` | Per-leg IATA pair (`0` nulls) |
| `legs[].timeRange` | Col 4 (`17:00-19:10`) | `HH:MM-HH:MM` | 24-hour local times (`0` nulls) |
| `legs[].baggage` | Col 5 (`20+07 KG`, `23+23+07 KG`) | `string` | `13` distinct patterns; **`12` rows have double `"kg KG"` bug** |
| `meal` | Col 6 (`Yes` / `No`) | `boolean` | `Yes` (`144`) / `No` (`92`) (`0` nulls) |
| `pricePkr` | Col 7 (`PKR 180,000`) | `int` | `44,000`–`188,000` PKR (`0` nulls, Adult-only) |
| `bookingUrl` | Col 8 `<a href=".../booking-details/<encryptedId>">` | `string` | Laravel `Crypt::encrypt()` Base64 JSON (`{iv, value, mac, tag}`); non-deterministic per render! |

### 1.2 Engine A — Group Ticket Detail Page (`GET /agents/book-tickets/booking-details/<encryptedId>`)

| Field | Exact Extraction Selector / Regex | Data Type | Notes |
| :--- | :--- | :--- | :--- |
| `ticket_id` | `<input name="ticket_id" value="(\d+)">` | `int` | **Canonical MySQL PK (`=== SAER group_id`)**; observed `12982..14398` |
| `available_seats` | Inline JS `var av = Number(\d+);` | `int` | **Only source of live seat count!** Not present on list page |
| `open_seats_slot` | Inline JS `open_seats_slot: '(\d+)'` | `int` | Server-allocated seat-hold slot ID (`30985..31762`) created on GET |
| `adult_price_pkr` | Inline JS `var adultPriceInput = '(\d+)';` | `int` | Exact integer Adult fare matching list table |
| `child_price_hidden` | Commented JS `// var childPriceInput = '(\d+)';` | `int` | Stored DB value (`44,000`–`184,000`); UI renders `Child: N/A` |
| `infant_price_hidden` | Commented JS `// var infantsPriceInput = '(\d+)';` | `int` | Stored DB value (`34,000` OW / `35,000` Umrah RT); UI renders `Price On Call` |
| `seats_policy` / `agent_overbooking` / `max_child` | Inline JS `Number(\d+)` | `int` | Observed `0` / `0` / `0` across all `5/5` samples |
| `timeToRefresh` | Inline JS `timeToRefresh = 10` -> `2 * qty` | `int` (min) | Soft-hold duration passed to `setTimeout` -> `POST /agents/release-seats` |

### 1.3 Engine B — Umrah Group Packages API (`GET /agents/book-umrah-packages-api` — `2,925` Rows)

| Field | DOM Source | Data Type | Observed Range / Cardinality |
| :--- | :--- | :--- | :--- |
| `group_oid_composite` | `section[data-group-oid]` | `<uuidv4>-<md5>` | `195` unique cards (`195` unique UUIDv4s + `14` distinct 32-hex MD5 suffixes) |
| `group_oid_uuid` | Booking-detail URL path segment 3 | `UUIDv4` | Bare 36-char Arch Tech XPO `Group.Oid` |
| `package_oid` | `tr[data-package-oid]` & URL segment 2 | `UUIDv4` | `2,925` unique Arch Tech XPO `Package.Oid`s |
| `package_code` | `dompdf` `/Title` metadata | `UP-\d+` | `UP-110183` on sampled group flyer (absent from listing HTML) |
| `total_seats` | Trailing int of `booking-details/.../<N>` | `int` | `1`–`51` (`median = 38`, `sum = 6,776` across `195` groups) |
| `departure_date` | `section[data-departure-date]` | `YYYY-MM-DD` | `2026-12-28`..`2027-02-28` |
| `sector` / `airline` | `section[data-sector]` / `[data-airline]` | `string` | `7` sectors (`2` via `DXB-MED`!), `6` airlines (`SV`, `9P`, `PK`, `PF`, `XY`, `FZ`) |
| `days` | `.package-nights` | `int` | `15`–`29` days (`9` distinct values; `21` days = `99` cards) |
| `makkah_hotel` / `madinah_hotel` | `tr .hotel-name` & `.summary-muted` | `string` | `5` Makkah + `4` Madinah properties (`15` fixed pairings/card), night split + distance/shuttle |
| `sharing` / `quad` / `triple` / `double` | `td[2..5]` integer text | `int` (PKR) | `100%` multiples of `500 PKR`; **`390` `Sharing = 0` rows** on `Madinah Markazia` tiers |
| `child_without_bed` / `infant` | `.api-package-extra-price__amount` | `int` (PKR) | CWB: `206,000` (`7`) / `220,000` (`188`); Infant: `75,000` (`195/195`) |

---

## 2. Fare Quartile Summary (Both Engines)

| Segment | N | Min PKR | P25 PKR | Median PKR | P75 PKR | Max PKR | Mean PKR |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Group Tickets — All Categories** | 236 | 44,000 | 78,000 | 96,000 | 180,000 | 188,000 | 122,850 |
| Group Tickets — `Umrah` (RT) | 95 | 172,000 | 178,000 | 180,000 | 182,000 | 188,000 | 180,669 |
| Group Tickets — `KSA-One-Way` | 82 | 62,000 | 92,000 | 96,000 | 96,000 | 120,000 | 93,841 |
| Group Tickets — `UAE-One-Way` | 36 | 44,000 | 58,000 | 66,000 | 70,000 | 78,000 | 63,667 |
| Group Tickets — `OM-One-Way` | 18 | 70,000 | 76,000 | 76,000 | 76,000 | 82,000 | 76,556 |
| Group Tickets — `BAH-One-Way` | 5 | 78,000 | 95,000 | 95,000 | 98,000 | 98,000 | 92,800 |
| **Umrah API — Sharing (Non-Zero)** | 2,535 | 247,000 | 286,500 | 306,000 | 331,000 | 473,000 | 311,739 |
| **Umrah API — Quad** | 2,925 | 254,000 | 297,000 | 321,500 | 359,500 | 585,000 | 333,404 |
| **Umrah API — Triple** | 2,925 | 264,000 | 313,000 | 345,500 | 394,500 | 692,000 | 360,059 |
| **Umrah API — Double** | 2,925 | 284,000 | 343,500 | 391,000 | 462,000 | 905,500 | 413,341 |

---

## 3. 100% Confirmed SAER `portal_6a47f3cfcb7e30814815e0c8` & 7-Vendor Offline Cross-Match Proof

### 3.1 Definitive Primary-Key & Seat-Decay Proof (`5 / 5` Exact Matches)

SAER's morning snapshot (`2026-12-22T09:02Z`) was cross-joined offline against SkyPass's evening capture (`2026-12-22T18:18Z`, `~9.25h` later) in `meta/cross-vendor-proof.json`:

| Sample Capture | SkyPass `ticket_id` | SAER `group_id` | Exact PK Match | SAER `tour_id` | Sector & Flight | SAER Seats (`09:02Z`) | SkyPass `var av` (`18:18Z`) | 9h Monotonic Decay |
| :--- | :---: | :---: | :---: | :--- | :--- | :---: | :---: | :---: |
| `gt-bah-flyjinnah.html` | `12982` | `12982` | **YES** | `sky-4667591bc8ba` | `ISB-BAH` (`9P 764`) | `7` | `5` | `-2` seats |
| `gt-ksa-1stop-salamair.html` | `13496` | `13496` | **YES** | `sky-7933b24333bf` | `ISB-MCT-RUH` (`OV 564`) | `3` | `1` | `-2` seats |
| `gt-uae-airarabia.html` | `14293` | `14293` | **YES** | `sky-0debaf4f2c41` | `PEW-SHJ` (`G9 557`) | `1` | `1` | `0` seats |
| `gt-umrah-pia-or-flynas.html` | `14398` | `14398` | **YES** | `sky-2ce737b1ebbd` | `LYP-JED-LYP` (`PK 763`) | `16` | `12` | `-4` seats |
| `gt-umrah-saudia-rt.html` | `14362` | `14362` | **YES** | `sky-f75319d7bdfa` | `MUX-JED-MUX` (`SV 801`) | `35` | `35` | `0` seats |

- **Proof of Scraping Mechanism**: Because SkyPass's list table hides seat counts, SAER authenticates to `skypass.pk`, crawls `/agents/book-group-tickets`, and fetches `/agents/book-tickets/booking-details/<encryptedId>` to harvest `<input name="ticket_id">` as `group_id` and inline JS `var av = Number(N)` as `available_seats` / `total_seats` (assigning `tour_id: "sky-<12-hex>"`).

### 3.2 Full-Catalog Match, Unmatched `12` Rows, `40` SkyPass-Only Flights & `0 PKR` Markup Histogram

- **Umrah Flight Board (`flight-board.json`)**: **`84 / 84` (`100.00%`)** exact match!
- **Full Agency Flights (`flights-agency.json`)**: **`198 / 210` (`94.29%`)** matched (`196` exact multi-leg + `2` first-leg matches; `196 / 198` exact baggage string incl. verbatim `"20+07 kg KG"`, `198 / 198` exact meal).
- **All `12` Unmatched SAER Rows**: Every single one (`12/12`) was a low-seat (`1`–`5` seats) One-Way flight (`3` departing next day `2026-12-23` + `9` with `1`–`3` seats left at `09:02Z`) that sold out or expired during the 9.25-hour gap.
- **`40` SkyPass-Only Live Flights (Absent from SAER's Morning Snapshot)**: `26` `KSA-One-Way` (including January `RX 662`/`RX 676` Riyadh Air, `PF 746`, `F3 656`, `9P 570`, `FZ 338/871`), `12` `Umrah`, and `2` `UAE-One-Way` (`G9 557` `PEW-SHJ`, `PF 784` `ISB-DXB`).
- **SAER Markup Distribution (`SAER adult_selling - SkyPass pricePkr` across `198` Matched Flights)**:
  - **Overall**: `min = -38,000`, `p25 = 0`, **`median = 0 PKR`**, `p75 = 0`, `max = +14,000`, `mean = +414.14 PKR`. **`157 / 198` (`79.3%`) = EXACT `0 PKR`**.
  - **Umrah (`84` flights)**: **`80 / 84` (`95.2%`) = EXACT `0 PKR`**, remaining `4 / 84` (`4.8%`) = `+2,000 PKR` (`mean = +95.24 PKR`).
  - **One-Way (`114` flights)**: **`77 / 114` (`67.5%`) = EXACT `0 PKR`**; bidirectional intraday fare drift across `-38,000` (`1`), `-18,000` (`1`), `-8,000` (`1`), `-7,000` (`2`), `-4,000` (`1`), `-2,000` (`3`), `+2,000` (`3`), `+4,000` (`12`), `+6,000` (`8`), `+8,000` (`1`), `+10,000` (`1`), `+14,000` (`3`) — proving **0 PKR pass-through pricing** with intraday price updates between morning and evening!

### 3.3 Cross-Check Against All 7 SAER Portals & KPT Travels (`66` Packages)

| Portal / Vendor Compared | Total Flights | Matched vs SkyPass GT | Match % | Median Delta (PKR) | Matched vs SkyPass Umrah API | Verdict |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| **SAER `portal_6a47f3cfcb7e30814815e0c8`** | **210** (`84` Umrah) | **198** (`84/84` Umrah) | **94.29%** | **0** | 19 | **100% CONFIRMED `=== skypass.pk`** |
| SAER `portal_6a64a79de34569f29b78f454` | 254 (`138` Umrah) | 62 (`0` exact all-legs) | 24.41% | 0 | 19 | Independent portal (incidental shared carrier flights) |
| SAER `portal_6a5f3dd5649a787125d1f92c` | 33 (`0` Umrah) | 12 (`0` exact all-legs) | 36.36% | +2,000 | 0 | Independent OW portal |
| SAER `portal_6a5f38a5649a787125d1f929` | 14 (`0` Umrah) | 2 | 14.29% | +6,000 | 0 | Independent OW portal |
| SAER `portal_6a47f347cb7e30814815e0c6` | 65 (`65` Umrah) | 9 | 13.85% | +3,000 | 8 | Independent Umrah portal |
| SAER `portal_6a47f417cb7e30814815e0c9` | 69 (`67` Umrah) | 2 | 2.90% | -500 | 12 | Independent Umrah portal |
| SAER `portal_6a47f395cb7e30814815e0c7` | 44 (`44` Umrah) | 0 | 0.00% | — | 0 | Zero overlap |
| KPT Travels (`b2b-kpttravels.com`) | 66 Umrah pkgs | 1 (`SV801` `2027-01-11`, `0` delta) | 1.52% | 0 | 5 (`SV801`) | Independent MUX consolidator |

---

## 4. Verbatim 65-Row Live Request & Pacing Audit Ledger (`request-log.jsonl`)

All **65** live HTTP requests executed sequentially (`concurrency = 1`, `0` forbidden hosts, `0` HTTP `429/403/5xx/CF` blocks): `skypass.pk` = `60` reqs over `1,346.98s` (`22.4m`, `minGap = 16.07s`, `median = 18.68s`, `avg = 2.67 req/min`, peak `4 req/60s`, `29,949,256 B`); `www.skypassair.com` = `5` `GET`s over `34.89s` (`minGap = 7.59s`, `median = 9.22s`, `102,787 B`).

| # | Timestamp (UTC) | Host | Method | Path (Long Tokens Abbreviated) | Status | Latency (ms) | Gap (s) | Bytes |
| :-: | :--- | :--- | :---: | :--- | :---: | ---: | ---: | ---: |
| 1 | `2026-12-22T18:04:30.019Z` | `skypass.pk` | `GET` | `/login` | `200` | 920 | — | 21,928 |
| 2 | `2026-12-22T18:04:49.482Z` | `skypass.pk` | `GET` | `/` | `200` | 610 | 19.46 | 56,303 |
| 3 | `2026-12-22T18:05:05.886Z` | `skypass.pk` | `GET` | `/robots.txt` | `404` | 617 | 16.40 | 6,603 |
| 4 | `2026-12-22T18:05:25.278Z` | `skypass.pk` | `GET` | `/sitemap.xml` | `404` | 564 | 19.39 | 6,603 |
| 5 | `2026-12-22T18:06:08.369Z` | `skypass.pk` | `POST` | `/login` | `302` | 1,004 | 43.09 | 382 |
| 6 | `2026-12-22T18:06:29.532Z` | `skypass.pk` | `GET` | `/agent-dashboard` | `200` | 685 | 21.16 | 30,536 |
| 7 | `2026-12-22T18:07:15.644Z` | `skypass.pk` | `GET` | `/agents/book-group-tickets` | `200` | 2,494 | 46.11 | 900,738 |
| 8 | `2026-12-22T18:07:36.838Z` | `skypass.pk` | `GET` | `/agents/book-umrah-packages-api` | `200` | 1,277 | 21.19 | 20,950,395 |
| 9 | `2026-12-22T18:09:16.425Z` | `skypass.pk` | `POST` | `/agents/filter-groups` (`UAE-One-Way`) | `200` | 1,584 | 99.59 | 135,181 |
| 10 | `2026-12-22T18:09:32.491Z` | `skypass.pk` | `POST` | `/agents/filter-groups` (`KSA-One-Way`) | `200` | 1,889 | 16.07 | 319,294 |
| 11 | `2026-12-22T18:09:49.659Z` | `skypass.pk` | `POST` | `/agents/filter-groups` (`OM-One-Way`) | `200` | 1,417 | 17.17 | 68,627 |
| 12 | `2026-12-22T18:10:06.424Z` | `skypass.pk` | `POST` | `/agents/filter-groups` (`BAH-One-Way`) | `200` | 1,667 | 16.77 | 19,755 |
| 13 | `2026-12-22T18:10:26.613Z` | `skypass.pk` | `POST` | `/agents/filter-groups` (`Umrah`) | `200` | 1,797 | 20.19 | 383,899 |
| 14 | `2026-12-22T18:10:42.993Z` | `skypass.pk` | `POST` | `/agents/filter-groups` (`QATAR-One-Way`) | `200` | 1,405 | 16.38 | 1,109 |
| 15 | `2026-12-22T18:10:59.934Z` | `skypass.pk` | `POST` | `/agents/filter-groups` (`UK-One-Way`) | `200` | 1,332 | 16.94 | 1,106 |
| 16 | `2026-12-22T18:11:40.404Z` | `skypass.pk` | `GET` | `/agents/agent-all-pending` | `200` | 1,043 | 40.47 | 571,179 |
| 17 | `2026-12-22T18:11:59.576Z` | `skypass.pk` | `GET` | `/agents/agent-on-hold-partial` | `200` | 737 | 19.17 | 571,183 |
| 18 | `2026-12-22T18:12:18.760Z` | `skypass.pk` | `GET` | `/agents/agent-all-on-hold` | `200` | 969 | 19.18 | 571,179 |
| 19 | `2026-12-22T18:12:39.305Z` | `skypass.pk` | `GET` | `/agents/agent-credit-given` | `200` | 799 | 20.55 | 571,180 |
| 20 | `2026-12-22T18:12:59.636Z` | `skypass.pk` | `GET` | `/agents/agent-all-on-confirm` | `200` | 818 | 20.33 | 571,182 |
| 21 | `2026-12-22T18:13:20.234Z` | `skypass.pk` | `GET` | `/agents/agent-all-on-cancelled` | `200` | 776 | 20.60 | 571,184 |
| 22 | `2026-12-22T18:13:38.492Z` | `skypass.pk` | `GET` | `/agents/all-on-hold-bookings` | `200` | 796 | 18.26 | 571,178 |
| 23 | `2026-12-22T18:13:55.832Z` | `skypass.pk` | `GET` | `/agents/ledger` | `200` | 1,115 | 17.34 | 33,925 |
| 24 | `2026-12-22T18:14:13.111Z` | `skypass.pk` | `GET` | `/notification_agent` | `200` | 624 | 17.28 | 25,047 |
| 25 | `2026-12-22T18:14:29.945Z` | `skypass.pk` | `GET` | `/agents/bank_details?type=ticketing` | `200` | 691 | 16.83 | 38,050 |
| 26 | `2026-12-22T18:14:46.314Z` | `skypass.pk` | `GET` | `/agents/count-notification` | `200` | 765 | 16.37 | 11 |
| 27 | `2026-12-22T18:15:04.651Z` | `skypass.pk` | `GET` | `/agents/get-notification` | `200` | 879 | 18.34 | 34 |
| 28 | `2026-12-22T18:15:22.195Z` | `skypass.pk` | `GET` | `/about` | `200` | 716 | 17.54 | 47,013 |
| 29 | `2026-12-22T18:15:40.863Z` | `skypass.pk` | `GET` | `/packages` | `200` | 730 | 18.67 | 31,669 |
| 30 | `2026-12-22T18:15:59.541Z` | `skypass.pk` | `GET` | `/contact` | `200` | 739 | 18.68 | 30,090 |
| 31 | `2026-12-22T18:16:15.939Z` | `skypass.pk` | `GET` | `/register` (authenticated -> `/dashboard`) | `302` | 705 | 16.40 | 358 |
| 32 | `2026-12-22T18:16:33.271Z` | `skypass.pk` | `GET` | `/forgot-password` (authenticated -> `/dashboard`) | `302` | 688 | 17.33 | 358 |
| 33 | `2026-12-22T18:17:44.373Z` | `skypass.pk` | `GET` | `/agents/book-tickets/booking-details/<enc:14293>` | `200` | 771 | 71.10 | 84,679 |
| 34 | `2026-12-22T18:18:02.296Z` | `skypass.pk` | `GET` | `/agents/book-tickets/booking-details/<enc:13496>` | `200` | 760 | 17.92 | 85,687 |
| 35 | `2026-12-22T18:18:20.654Z` | `skypass.pk` | `GET` | `/agents/book-tickets/booking-details/<enc:14362>` | `200` | 701 | 18.36 | 85,699 |
| 36 | `2026-12-22T18:18:38.943Z` | `skypass.pk` | `GET` | `/agents/book-tickets/booking-details/<enc:14398>` | `200` | 613 | 18.29 | 85,696 |
| 37 | `2026-12-22T18:18:55.288Z` | `skypass.pk` | `GET` | `/agents/book-tickets/booking-details/<enc:12982>` | `200` | 669 | 16.34 | 84,679 |
| 38 | `2026-12-22T18:19:15.140Z` | `skypass.pk` | `GET` | `/agents/book-umrah-packages-api/booking-details/sharing/4ca656f9.../82117f36.../21` | `200` | 2,802 | 19.85 | 39,802 |
| 39 | `2026-12-22T18:19:33.036Z` | `skypass.pk` | `GET` | `/agents/book-umrah-packages-api/booking-details/quad/d620ef64.../cc641700.../9` | `200` | 2,846 | 17.90 | 39,795 |
| 40 | `2026-12-22T18:19:54.357Z` | `skypass.pk` | `GET` | `/agents/book-umrah-packages-api/group/82117f36...-11be962f.../pdf` | `200` | 1,165 | 21.32 | 909,552 |
| 41 | `2026-12-22T18:20:15.660Z` | `skypass.pk` | `GET` | `/agents/bank_details?type=umrah` | `200` | 679 | 21.30 | 30,512 |
| 42 | `2026-12-22T18:20:34.110Z` | `skypass.pk` | `GET` | `/register` (unauthenticated form check) | `200` | 682 | 18.45 | 61,498 |
| 43 | `2026-12-22T18:21:33.198Z` | `skypass.pk` | `GET` | `/agents/book-umrah-packages-api-bookings` | `200` | 879 | 59.09 | 32,080 |
| 44 | `2026-12-22T18:21:53.104Z` | `skypass.pk` | `GET` | `/agents/makkah-hotels` | `200` | 570 | 19.91 | 31,134 |
| 45 | `2026-12-22T18:22:09.175Z` | `skypass.pk` | `GET` | `/agents/madinah-hotels` | `200` | 696 | 16.07 | 29,276 |
| 46 | `2026-12-22T18:22:27.969Z` | `skypass.pk` | `GET` | `/admin-assets/css/main.css` | `200` | 554 | 18.79 | 254,199 |
| 47 | `2026-12-22T18:22:44.341Z` | `skypass.pk` | `GET` | `/admin-assets/css/style.css` | `200` | 441 | 16.37 | 111,852 |
| 48 | `2026-12-22T18:23:02.394Z` | `skypass.pk` | `GET` | `/admin-assets/css/vendors.css` | `200` | 440 | 18.05 | 96,966 |
| 49 | `2026-12-22T18:23:18.738Z` | `skypass.pk` | `GET` | `/admin-assets/js/chart.min.js` | `200` | 588 | 16.34 | 195,090 |
| 50 | `2026-12-22T18:23:40.041Z` | `skypass.pk` | `GET` | `/admin-assets/js/main.js` | `200` | 462 | 21.30 | 51,813 |
| 51 | `2026-12-22T18:24:01.005Z` | `skypass.pk` | `GET` | `/admin-assets/js/timer.js` | `200` | 433 | 20.96 | 14,799 |
| 52 | `2026-12-22T18:24:19.590Z` | `skypass.pk` | `GET` | `/admin-assets/js/vendors.js` | `200` | 592 | 18.59 | 318,840 |
| 53 | `2026-12-22T18:24:39.646Z` | `skypass.pk` | `GET` | `/assets/css/navber.css` | `200` | 440 | 20.06 | 37,730 |
| 54 | `2026-12-22T18:24:58.179Z` | `skypass.pk` | `GET` | `/assets/css/responsive.css` | `200` | 423 | 18.53 | 11,932 |
| 55 | `2026-12-22T18:25:19.355Z` | `skypass.pk` | `GET` | `/assets/css/style.css` | `200` | 572 | 21.18 | 122,958 |
| 56 | `2026-12-22T18:25:39.066Z` | `skypass.pk` | `GET` | `/assets/js/add-form.js` | `200` | 529 | 19.71 | 10,587 |
| 57 | `2026-12-22T18:26:00.328Z` | `skypass.pk` | `GET` | `/assets/js/custom.js` | `200` | 420 | 21.26 | 10,137 |
| 58 | `2026-12-22T18:26:17.775Z` | `skypass.pk` | `GET` | `/assets/js/form-dropdown.js` | `200` | 430 | 17.45 | 2,182 |
| 59 | `2026-12-22T18:26:36.765Z` | `skypass.pk` | `GET` | `/toast/css/sh_toaster.css` | `200` | 424 | 18.99 | 841 |
| 60 | `2026-12-22T18:26:57.001Z` | `skypass.pk` | `GET` | `/toast/js/sh_toaster.js` | `200` | 527 | 20.24 | 1,962 |
| 61 | `2026-12-22T18:26:57.675Z` | `www.skypassair.com` | `GET` | `/` | `200` | 1,103 | — | 55,019 |
| 62 | `2026-12-22T18:27:06.291Z` | `www.skypassair.com` | `GET` | `/robots.txt` | `404` | 650 | 8.62 | 2,844 |
| 63 | `2026-12-22T18:27:13.886Z` | `www.skypassair.com` | `GET` | `/sitemap.xml` | `404` | 613 | 7.59 | 2,844 |
| 64 | `2026-12-22T18:27:23.341Z` | `www.skypassair.com` | `GET` | `/aboutUs` | `200` | 616 | 9.46 | 23,966 |
| 65 | `2026-12-22T18:27:32.563Z` | `www.skypassair.com` | `GET` | `/contactUs` | `200` | 711 | 9.22 | 18,114 |

---

## 5. Prioritized Sync & Integration Edge Cases (`SKY-EC-01`..`SKY-EC-14`)

| ID | Priority | Engine | Edge Case & Exact Forensic Impact | Required Sync / Dedup Mitigation |
| :--- | :---: | :---: | :--- | :--- |
| **SKY-EC-01** | **P0** | Engine A | **SAER `portal_6a47f3cfcb7e30814815e0c8` Exact Duplicate Supply**: Because SAER already ingests `skypass.pk` at `0 PKR` median pass-through (`84/84` Umrah, `198/210` tickets), ingesting both SAER `portal_6a47...` and direct `skypass.pk` without cross-vendor dedup creates 100% duplicate inventory. | Match canonical flight signature + `ticket_id === group_id` (`SKY` direct wins over `SAER` proxy for fresher `40` SkyPass-only flights & zero 9h lag). |
| **SKY-EC-02** | **P0** | Engine A | **Seat Counts Omitted from List Table + `open_seats_slot` Side-Effect**: `/agents/book-group-tickets` hides remaining seats; opening `booking-details/<encryptedId>` reveals `var av` AND allocates an integer `open_seats_slot`. | Never trigger `check-seats-available` during read-only sync; respect `maxFlightsToExpand <= 15` per drip cycle (`CONST-SYNC-02`) and cache `ticket_id` + `var av` with TTL. |
| **SKY-EC-03** | **P0** | Engine B | **`390` Umrah Package Rows with `Sharing = 0` Clickable Links**: All `195` groups × `2` `Madinah Markazia / Similar` tiers render `"0 Book Now"` at `0 PKR`. | Coerce `sharingPkr === 0` to `null` (`roomType unavailable`); never publish `0 PKR` starting fares! |
| **SKY-EC-04** | **P0** | Engine B | **`20.95 MB` Single-GET SSR Payload (`/agents/book-umrah-packages-api`)**: Unpaginated DOM dump (`2,925` rows) can OOM naive DOM parsers or trigger Sucuri rate alerts if polled aggressively. | Stream/regex-parse with `Accept-Encoding: br, gzip`, enforce `concurrency = 1` with `>=16s` human jitter, and SHA-256 hash-diff before pushing deltas. |
| **SKY-EC-05** | **P1** | Engine B | **Makkah Entry Rule Violation on `2` FlyDubai Groups (`LYP-DXB-MED-DXB-LYP`)**: `2` of `195` Umrah API cards (`30` rows) land at **Madinah (`MED`)** instead of Jeddah (`JED`), conflicting with Al Ramlah's Makkah-first `JED` entry invariant (`CONST-DOM-05`). | Explicitly inspect `outboundArrivalAirport`; quarantine or tag `entryCity: "MED"` so Makkah-first `JED` package routes never mis-display Madinah arrivals. |
| **SKY-EC-06** | **P1** | Engine A | **Non-Deterministic Encrypted URLs (`booking-details/<encryptedId>`)**: Laravel `Crypt::encrypt()` uses a fresh random IV on every render, so URLs cannot be used as stable primary keys. | Key Group Tickets on canonical `(depDate, flightNoNorm, sector)` until detail expansion reveals stable integer `ticket_id`. |
| **SKY-EC-07** | **P1** | Engine A | **`14` 1-Stop Connecting One-Way KSA Flights Have `legCount = 2`**: `ISB-MCT-JED` (`4`), `PEW-MCT-JED` (`4`), `SKT-DXB-ELQ` (`4`), `ISB-MCT-RUH` (`1`), `SKT-DXB-DMM` (`1`) share `legCount = 2` with Round-trip Umrah flights! | Never infer `Round-trip` from `legCount === 2`; check `lastLeg.to === firstLeg.from` (or `category === 'Umrah'`). |
| **SKY-EC-08** | **P1** | Engine A | **Within-Category Duplicate Blocks (`238 -> 236`)**: Identical flight schedules (`9P 710` `30 Dec 2026` `ISB-DMM` and `PK 859/860` `11 Jan 2027` `LHE-JED-LHE`) appear twice as separate PNR blocks. | Deduplicate by `(legSig, pricePkr)` or keep lowest-price / highest-seat `ticket_id` when merging blocks. |
| **SKY-EC-09** | **P1** | Engine B | **Misfiled Madinah Hotel (`Hamouda al masi`) & Orphaned Gallery Entries**: `/agents/makkah-hotels` misclassifies Madinah hotel `Hamouda al masi` under Makkah; `2` live properties (`LAND PREMIUM / LOLO TOHEED`, `Madinah Markazia`) are absent from gallery pages; `8/9` cards have no images. | Treat `/agents/book-umrah-packages-api` `tr` columns (`td[0]` Makkah, `td[1]` Madinah) as canonical city truth; map hotels into Al Ramlah's canonical `hotels` / `hotel_aliases` graph rather than scraping SkyPass's broken galleries. |
| **SKY-EC-10** | **P1** | Engine A | **Adult-Only Online Pricing (`Child: N/A`, `Infant: Price On Call`)**: Group Tickets expose only Adult PKR online (`childPriceInput`/`infantsPriceInput` commented out in Blade JS). | Emit `childPricePkr: null`, `infantPricePkr: null` (never fabricate from commented JS lines!) and label Group Ticket quotes as Adult base fare + infant on-request. |
| **SKY-EC-11** | **P2** | Engine A | **Double-Unit Baggage String Bug (`"20+07 kg KG"`, `"20+10 kg KG"`)**: `12 / 236` flights render duplicated `kg KG` units. | Normalize with regex `/\s*kg\s+kg$/i -> ' KG'` before persisting `baggageText`. |
| **SKY-EC-12** | **P2** | Engine B | **Composite `group_oid` Suffix vs Bare UUIDv4**: Cards and PDF endpoints require `<uuidv4>-<32-hex-md5>`, while `booking-details` requires the bare 36-char `<uuidv4>`. | Store both `upstreamGroupOid` (bare UUIDv4) and `compositeGroupOid` (`<uuid>-<md5>`) separately when constructing detail vs PDF URLs. |
| **SKY-EC-13** | **P2** | Platform | **Booking Pages `524 KB` PNR Leak Bloat (`SEC-01`)**: Fetching any of the `7` booking status pages downloads `11,574` unrelated PNRs (`571 KB`). | Sync workers must **never** crawl `/agents/agent-all-*` booking queues; read inventory exclusively from `/agents/book-group-tickets`, `/agents/filter-groups`, and `/agents/book-umrah-packages-api`. |
| **SKY-EC-14** | **P2** | Platform | **Entity Confusion Risk (`skypass.pk` vs `www.skypassair.com`)**: Similar brand name belongs to an unrelated Batkhela KP agency (`Skypass Air Travels`, Cubix Solution). | Hard-lock host allowlist strictly to `https://skypass.pk`; explicitly block `skypassair.com` from SkyPass MCP config. |
