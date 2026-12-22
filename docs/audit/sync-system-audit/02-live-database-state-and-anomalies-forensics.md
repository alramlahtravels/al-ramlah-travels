# 02 — Live PostgreSQL State & Anomalies Forensic Report

**Auditor**: `audit-db-live` (Database Schema, Domain Model & Live PostgreSQL Forensic Auditor)  
**Capture Timestamp**: `2026-12-21T12:24:31Z` (`today_pkt = 2026-12-21`, `Asia/Karachi`)  
**Engine Verified**: `PostgreSQL 18.7` (managed cloud TLS instance; `SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY` enforced on every connection)  
**Safety & Privacy Certification**: **100% `SELECT`-only** (`0` mutations executed). **Zero PII or secrets** extracted or written (no connection strings, passwords, tokens, customer contact data, passports, CNICs, or PNRs).

---

## 1. Executive Live Database Health Scorecard

The live database contains **`37` tables**, **`43` enums**, **`31` `CHECK` constraints**, **`50` foreign keys**, and **`1` immutability trigger (`trg_audit_logs_immutable`)** — in **100% structural parity** with Drizzle migrations `0000`–`0013`. Total live sync footprint is compact (`~5.7 MB` across all tables; `vendor_sync_items` = `2,592 kB` = `45%` of total storage).

However, live read-only forensics exposed **10 concrete, quantified production data anomalies** currently affecting the storefront, pricing integrity, SEO hotel spokes, and catalog completeness:

| Severity | Finding | Live Quantified Evidence | Storefront / Financial Impact |
| :--- | :--- | :--- | :--- |
| **P0** | **100% of active TFC `ecrm` (= Rahimia resale) packages falsely show `includes_visa = FALSE` & `includes_transport = FALSE`** | **`105 / 105`** active (`132 / 132` total) TFC `ecrm` packages; **`129 / 132` (`97.7%`)** also have `baggage_allowance = NULL` | Every TFC `ecrm` Umrah package on the live storefront falsely claims NO Umrah Visa and NO KSA Transport (`G-02`). |
| **P0** | **90.2% of active UpSky packages falsely show `includes_transport = FALSE`** | **`111 / 123`** active (`150 / 168` total) UpSky packages (`G-03` live proof) | Live storefront hides bundled KSA Shirkah bus transport on 9 out of 10 UpSky packages. |
| **P0** | **`6` active (`17` total) UpSky `non_commission` rows have stale `commissionNormalizedPkr = 22000` + `100%` (`60/60`) carry misleading `portalMeta.commissionAppliedPkr = 22000`** | `upsky:pkg:733, 734, 735, 742, 745, 747` frozen since `2026-12-11`–`15` by delta-hashing; `0` rows currently undercosted ONLY because `0` Studio commission edits have ever run | Editing `commissionDeductionPkr` in Studio today immediately corrupts all `49` active UpSky `non_commission` rows (`DB-01`). |
| **P1** | **`~52%` of Jinnah's live upstream catalog is missing from PostgreSQL** | Live DB has **`98`** active Jinnah flights (`1,723` compact options) vs live FUP/Jinnah's **`205`** active groups (`3,443` packages) | Missing **`107` active groups (`~1,720` packages)** including Jinnah's cheapest `PKR 225,099` options (DB floor is `226,099`). |
| **P1** | **Jinnah packages apply a phantom `+PKR 2,500` infant markup despite `umrah_markup_value = 0`** | **`111 / 111` (`100%`)** Jinnah rows: `sharing` margin = `0`, `CWB` margin = `0`, **infant margin = `+2,500 PKR`** (`75,000 -> 77,500`, `78,000 -> 80,500`) | Unintended retail markup on `public_retail` infant fares caused by `Math.max(2500, ...)` floor even when `markupValue === 0`. |
| **P1** | **`105` TFC `ecrm` (= Rahimia resale) packages live & overlapping `18` flights with UpSky/Jinnah** | `23` cross-vendor duplicate flights (`56` active rows) with spreads up to **`PKR 70,801`**; TFC `upsky` is properly staged (`87` pkgs + `44` tickets), saving avg `+PKR 15.3k–20.3k` | Direct `rahimia_mcp` onboarding + extended `E-111` staging will eliminate TFC `ecrm` resale markup, visa/transport false negatives, and `97.7%` null baggage. |
| **P1** | **`99.0%` of canonical `hotels` (`101 / 102`) have `NULL` GPS coordinates; `76.5%` active lack star ratings; `9` active Madinah hotels have ZERO photos** | Only `1/102` (`The Biltmore Al Madinah`) has `lat/lng`; **`Safeer Sakni 2`** has **0 photos yet backs `58` active packages**; `2` Madinah hotels share the exact same Google Maps CID | Public `/hotels/{makkah,madinah}/[slug]` spokes lack `GeoCoordinates` JSON-LD on `97/98` active hotels; `100%` (`102/102`) are marked `is_verified = true` including `9` photo-less active hotels and `4` inactive rows! |
| **P1** | **`1` expired departure still active (`filling_fast`) + `326 / 326` (`100%`) closed `group_tickets` still have `is_active = TRUE`** | `20-day-umrah-karachi-pa-170-2026-12-20-54deb4` (`ART-UF-54DEB4CE`) expired `2026-12-20`; `326` `vendor_missing` closed tickets (`142` past-date) have `is_active = true` | Stale expired departure remains active in DB (`last_synced_at = 2026-12-15`); closed tickets rely entirely on `status` filtering because `is_active` is never flipped `false`. |
| **P1** | **UpSky `group_tickets` tab-split (`44` `all` + `10` `umrah` = `54` active) + `33` active duplicate ticket groups (`66` rows)** | `30` `tfc(al-haider) + tfc(mct)` overlaps (spread `PKR 1k–7k`), `2` `upsky(all)` overlaps, `1` `tfc(amaar-shoaib) + tfc(mct)` overlap; `100%` (`663/663`) TFC tickets have `child=0`/`infant=0` | `54` active UpSky tickets exceed UpSky's `46` live V1 tickets because `10` rows came from the `umrah` tab (`upstream_source='umrah'`). |
| **P2** | **`vendor_catalog_rates` (`76` rows, `100%` TFC) is 10 days stale (`2026-12-11`), `saer_mcp` has `0` rows despite `is_active = true`, and `applications = 0`** | `0` UpSky/Jinnah/SAER catalog rates; `0` live bookings in `applications` (`agency_settings.iban_verified = false`) | Pre-launch empty booking table provides a **zero-risk window** to ship `0014` schema upgrades before real pilgrim bookings arrive. |

---

## 2. Live Database Inventory Funnel & Full 37-Table Census

```mermaid
flowchart LR
  VSI["vendor_sync_items\n(1,345 total · 2,592 kB)"] --> VSI_PUB["Published: 735\n(326 pkgs · 409 tkts)"]
  VSI --> VSI_STG["Staged E-111: 131\n(87 TFC-UpSky pkgs · 44 tkts)"]
  VSI --> VSI_REM["Removed Upstream: 479\n(126 pkgs · 353 tkts)"]

  VSI_PUB --> GP_ACT["group_packages Active: 326\n(123 UpSky · 105 TFC-ecrm · 98 Jinnah)\n2,328 compact hotel options"]
  VSI_PUB --> GT_ACT["group_tickets Open/Fast: 409\n(355 TFC · 54 UpSky)"]

  VSI_REM --> GP_INACT["group_packages Inactive: 85\n(group_departures closed/vendor_missing)"]
  VSI_REM --> GT_CL["group_tickets Closed: 326\n(BUG: is_active=true on 326/326)"]

  GP_ACT --> ANOM1["Live Inclusion Traps:\n105/105 TFC-ecrm visa=F & transp=F\n111/123 UpSky transp=F"]
  GP_ACT --> ANOM2["Live Overlaps:\n23 cross-vendor dup flights (56 rows)\n1 expired active Jinnah departure"]
```

### 2.1 Complete 37-Table Exact Row Count & Storage Footprint

| Table | Exact Rows | Total Size | Notes |
| :--- | ---: | ---: | :--- |
| `vendor_sync_items` | **1,345** | **2,592 kB** | Largest table (`1,544 kB` heap + `624 kB` TOAST + `392 kB` idx); `0` SAER rows |
| `group_tickets` | **735** | **752 kB** | `409` open/filling_fast + `326` closed (`vendor_missing`, `is_active=true`) |
| `group_packages` | **411** | **592 kB** | `326` active + `85` inactive (`0` curated in Studio, `0` custom markup) |
| `group_departures` | **411** | **336 kB** | `1:1` with `group_packages` (`297` open, `29` filling_fast, `85` closed) |
| `audit_logs` | **223** | **296 kB** | `220` `vendor_sync.api_ingested`, `2` `auth.session_created`, `1` `auth.password_changed` |
| `hotel_aliases` | **159** | **128 kB** | `78` with `supplier_id IS NULL`, `57` TFC, `16` Jinnah, `8` UpSky |
| `transport_rates` | **128** | **96 kB** | Seeded 2D sector × vehicle matrix |
| `hotels` | **102** | **296 kB** | `51` Makkah (`49` active) + `51` Madinah (`49` active); `102/102` `is_verified=true` |
| `vendor_catalog_rates` | **76** | **120 kB** | `100%` `tfc_mcp` (`13` hotel_nightly, `2` umrah_visa, `61` transport_route), synced `2026-12-11` |
| `airlines` | **15** | **80 kB** | Official 15 carriers (`SV`, `PK`, `EK`, `QR`, `PA`, `ER`, `PF`, `9P`, `XY`, `F3`, `FZ`, `G9`, `OV`, `J9`, `RX`) |
| `faqs` | **14** | **64 kB** | Seeded public FAQs |
| `transport_sectors` | **12** | **64 kB** | Seeded KSA transport sectors |
| `ziyarat_places` | **12** | **64 kB** | Seeded Makkah/Madinah Ziyarat sites |
| `vehicles` | **11** | **80 kB** | Seeded fleet |
| `rate_limit` | **9** | **48 kB** | Better Auth rate-limit keys |
| `departure_cities` | **8** | **80 kB** | 8 Pakistani hubs (`ISB`, `LHE`, `KHI`, `PEW`, `MUX`, `SKT`, `LYP`, `UET`) |
| `suppliers` | **4** | **80 kB** | `jinnah`, `saer`, `tfc`, `upsky` (all `is_active = true`) |
| `hajj_packages` | **4** | **64 kB** | Indicative Hajj 2027 packages |
| `hero_slides` | **3** | **64 kB** | Active homepage slides |
| `visa_rates` | **2** | **48 kB** | `short_term` (30d) & `long_term` (90d) |
| `user` / `account` / `session` | **2 / 2 / 1** | **192 kB** | Admin & staff accounts |
| `agency_settings` | **1** | **32 kB** | Singleton `id='default'` (`sar_to_pkr_rate = 75.0000`, `iban_verified = false`) |
| **Empty (`0` rows — 13 tables)** | **0** | **552 kB** | `applications`, `application_payments`, `application_hotel_stays`, `application_transport_segments`, `application_travellers`, `application_documents`, `contact_messages`, `testimonials`, `social_integrations`, `scheduled_posts`, `scheduled_post_targets`, `rate_limit_buckets`, `verification` |

### 2.2 Live `suppliers` Configuration (Non-PII)

| Slug | Adapter | Prefix | Umrah Markup | Ticket Markup | Commission Deduction | Auto-Update | `is_active` | Live `vsi` Rows |
| :--- | :--- | :--- | :--- | :--- | ---: | :---: | :---: | ---: |
| `upsky` | `upsky_mcp` | `UPK` | `fixed_pkr +20,000` | `fixed_pkr +4,000` | **22,000** | `true` | `true` | 240 |
| `tfc` | `tfc_mcp` | `TFC` | `fixed_pkr +20,000` | `fixed_pkr +4,000` | 0 | `true` | `true` | 994 |
| `jinnah` | `jinnah_mcp` | `JNH` | `fixed_pkr +0` | `fixed_pkr +4,000` | 0 | `true` | `true` | 111 |
| `saer` | `saer_mcp` | `SAR` | `fixed_pkr +20,000` | `fixed_pkr +4,000` | 0 | `true` | **`true` (paused!)** | **0** |

### 2.3 Live `vendor_sync_items` Distribution & Compact-Payload Census

| Vendor | Kind | Status | `upstream_source` | Rows | Compact Options | Max Opts / Flight | Avg Payload Bytes | Newest Sync (UTC) |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| `upsky_mcp` | `umrah_package` | `published` | `commission` | 74 | 159 | 6 | 1,440 | `2026-12-20 11:37` |
| `upsky_mcp` | `umrah_package` | `published` | `non_commission` | 49 | 140 | 6 | 1,504 | `2026-12-20 11:37` |
| `upsky_mcp` | `umrah_package` | `removed_upstream` | `commission` / `non_commission` | 34 / 11 | 119 / 30 | 7 | 1,551 | `2026-12-16 16:48` |
| `upsky_mcp` | `group_ticket` | `published` | `all` / `umrah` | 44 / 10 | — | — | 608 | `2026-12-20 11:37` |
| `upsky_mcp` | `group_ticket` | `removed_upstream` | `all` / `umrah` | 4 / 14 | — | — | 613 | `2026-12-16 14:32` |
| `tfc_mcp` | `umrah_package` | **`staged` (`E-111`)** | `upsky` | **87** | **299** | 6 | 1,494 | `2026-12-20 11:39` |
| `tfc_mcp` | `umrah_package` | **`published`** | **`ecrm`** (Rahimia!) | **105** | **306** | 11 | 1,459 | `2026-12-20 11:39` |
| `tfc_mcp` | `umrah_package` | `removed_upstream` | `ecrm` / `upsky` | 27 / 41 | 74 / 140 | 7 | 1,472 | `2026-12-16 16:48` |
| `tfc_mcp` | `group_ticket` | **`staged` (`E-111`)** | `upsky` | **44** | — | — | 571 | `2026-12-20 11:39` |
| `tfc_mcp` | `group_ticket` | `published` | `mct` / `al-haider` / `amaar-shoaib` | 287 / 40 / 28 | — | — | 552 | `2026-12-20 11:39` |
| `tfc_mcp` | `group_ticket` | `removed_upstream` | `mct` / `al-haider` / `amaar-shoaib` / `upsky` | 225 / 42 / 41 / 27 | — | — | 554 | `2026-12-16 16:48` |
| `jinnah_mcp` | `umrah_package` | `published` | `jinnah-api-v1` | **98** | **1,723** | 19 | 2,418 | `2026-12-20 11:40` |
| `jinnah_mcp` | `umrah_package` | `removed_upstream` | `jinnah-api-v1` | 13 | 232 | 18 | 2,455 | `2026-12-16 06:56` |

**Compaction Verification**:
- `100%` of `umrah_package` `vendor_sync_items` (`539 / 539` rows) use the compact tuple format (`has_legacy_options = 0`).
- `0` rows hit the 2,000-option truncation ceiling (`truncated_compact_rows = 0`; max options per flight is `19` on Jinnah).
- **`100%` (`539 / 539`)** have `compactHotels` tuple length `= 5`, confirming `orSimilar`, `latitude`, `longitude`, and `googleMapsUrl` are stripped on every stored hotel option (`DB-05`).
- **Jinnah Coverage Gap**: Only `98` active flights (`1,723` options, `2,641` total seats) exist in live PG vs. `205` active upstream FUP/Jinnah groups (`3,443` packages, `7,631` seats) — **`52.2%` of groups and `50.0%` of packages are missing from live PG** due to Jinnah's `/api/v1/groups` `DISTINCT ON (group_title)` bug and incomplete Phase-2 page sweep!

---

## 3. Cross-Vendor Duplicate Flights, Packages & Tickets Forensics

### 3.1 Active Open Umrah Departures Overlap (`departure_date >= 2026-12-21`)
Grouping all `325` active upcoming `open` / `filling_fast` departures by `(airline_iata, norm_outbound_flight, departure_date, return_date, origin_airport)`:
- **Total duplicate flight groups**: **`62` groups (`136` active rows = `41.8%` of all active departures!)**
  - **Cross-vendor duplicate groups**: **`23` groups (`56` active rows)**
  - **Intra-vendor duplicate groups**: **`39` groups (`80` active rows)**

| Vendor Combination | Overlap Flights | Active Rows | Min Spread (PKR) | Avg Spread (PKR) | Max Spread (PKR) | Root Cause |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `upsky_mcp(commission)` (intra) | 22 | 46 | 5,800 | 18,709 | 69,700 | Multiple UpSky `UPV` cards on identical OB+RET flight (e.g., `upsky:pkg:820/796/797/819` on `SV739` `2027-01-02`, differing hotel tiers/return flights) |
| **`jinnah_mcp` + `tfc_mcp(ecrm)`** | **10** | **22** | **14,900** | **33,780** | **64,600** | Genuine cross-wholesaler overlap (FUP vs Rahimia resold via TFC `+20k` markup) |
| `upsky_mcp(non_commission)` (intra) | 8 | 16 | 13,200 | 28,600 | 64,400 | Multiple Air Sial `PF` `UPV` cards on identical flight/dates |
| **`tfc_mcp(ecrm)` + `upsky_mcp(commission)`** | **7** | **16** | **2,999** | **16,243** | **27,100** | Rahimia (via TFC) vs UpSky direct on same Saudia flights |
| `jinnah_mcp` (intra) | 5 | 10 | 0 | 160 | 800 | Same outbound flight (`SV735`/`SV733`), distinct return flights (`SV734` vs `SV738`) |
| **`jinnah_mcp` + `upsky_mcp(commission)`** | **5** | **13** | **701** | **17,121** | **70,801** | FUP vs UpSky direct (e.g., `SV735` `2027-01-06`: Jinnah `283,099` vs UpSky `353,900` = `70,801` spread!) |
| `tfc_mcp(ecrm)` (intra) | 4 | 8 | 0 | 33,500 | 67,000 | Distinct return flights (`SV732` vs `SV734`/`SV738`) |
| **`jinnah_mcp` + `tfc_mcp(ecrm)` + `upsky_mcp(commission)`** | **1** | **5** | **21,199** | **21,199** | **21,199** | 3-way overlap on `LHE SV733` `2027-01-15 → 2027-02-04`: UpSky `276,800` / `284,200`, Jinnah `283,099`, TFC `ecrm` `297,999` (×2) |

### 3.2 TFC Resale Forensics: `upsky` (Blocked by `E-111`) vs. `ecrm` (Live Published!)
- **TFC `upsky` (`E-111` Working)**: **`0`** TFC `upsky` packages and **`0`** TFC `upsky` tickets are published! All `87` active TFC `upsky` packages (`299` options) and `44` active TFC `upsky` tickets are safely held in `vendor_sync_items.status = 'staged'`.
  - Live SQL price diff against UpSky direct (`vendor_sync_items.trueNetPkr.sharing`, matched on `(origin, dep_date, ret_date, norm_ob)`):
    - On `49` `non_commission` pairs: TFC `upsky` net averages **`+PKR 20,331`** higher than UpSky direct (up to **`+PKR 25,000`**!).
    - On `78` `commission` pairs: TFC `upsky` net averages **`+PKR 15,313`** higher than UpSky direct (up to **`+PKR 30,100`**!).
- **TFC `ecrm` (= Rahimia Resale — Actively Published Gap)**: **`105` active TFC `ecrm` packages (`306` options)** are currently published (`100` `open`, `5` `filling_fast`, sharing `PKR 259,999–397,999`). Onboarding direct `rahimia_mcp` and extending `E-111` to auto-stage TFC `ecrm` will simultaneously eliminate TFC's server-side markup, fix `105/105` visa/transport false negatives, and fix `129/132` null baggage rows.

### 3.3 Active `group_tickets` Duplicates & UpSky `all`/`umrah` Split
Grouping all `409` active upcoming `open` / `filling_fast` tickets by `(origin, dest, ob_date, ret_date, norm_ob, norm_ret)`:
- **`33` duplicate ticket groups (`66` active rows)**:
  - **`30` groups (`60` rows)**: `tfc_mcp(al-haider) + tfc_mcp(mct)` on identical Gulf one-way flights (`PF768`, `SV737`, `XY318`, `XY884`, `OV522`, `OV598`, `F3658`, `9P710`, `PF746`, `PF784`), price spread **`PKR 1,000 – 7,000`** (avg `PKR 2,400`, with `al-haider` cheaper on ~25/30 pairs!).
  - **`2` groups (`4` rows)**: `upsky_mcp(all)` intra-vendor duplicate flights (e.g., `LHE-JED SV739/SV734` `2026-12-30` at `186,000` vs `189,000`).
  - **`1` group (`2` rows)**: `tfc_mcp(amaar-shoaib) + tfc_mcp(mct)` (`MUX-JED SV801/SV800` `2027-01-13`, `185,000` vs `186,000`).
- **UpSky `all` (`44`) + `umrah` (`10`) = `54` Active Published Tickets**: Live UpSky V1 exposes `46` active tickets, yet live PG holds **`54` active UpSky tickets** (`44` `upstream_source='all'` + `10` `upstream_source='umrah'`, all with `is_active = true`, `status IN ('open', 'filling_fast')`), confirming Phase-2 tab rotation (`umrah` tab) creates distinct `upstream_source` classifications and retains slightly older/extra `fixid` rows until full `all` reconciliation clears them.

---

## 4. Pricing, Commission, Infant, CWB & Inclusion Anomalies (Live Quantification)

### 4.1 Pricing & Inclusion Forensics Matrix (`411` Total / `326` Active `group_packages`)

| Vendor (`upstream_source`) | Total / Active | `infant = 65k` | `infant = 0` | `infant > 0` | `CWB > 0` | Neg / Zero Sharing Margin | `includes_visa = F` | `includes_transport = F` | `includes_ziyarat = F` | `with_gifts` |
| :--- | :---: | ---: | ---: | ---: | ---: | :---: | ---: | ---: | ---: | ---: |
| `upsky_mcp` (`commission`) | `108 / 74` | 0 | **108** | 0 | 0 | `0 / 0` | 0 | **98** (`70` act) | 108 | 0 |
| `upsky_mcp` (`non_commission`) | `60 / 49` | 0 | **60** | 0 | 0 | `0 / 0` | 0 | **52** (`41` act) | 60 | 0 |
| `tfc_mcp` (`ecrm`) | `132 / 105` | 0 | **132** | 0 | 0 | `0 / 0` | **132 (`105` act = 100%)** | **132 (`105` act = 100%)** | 132 | 0 |
| `jinnah_mcp` (`jinnah-api-v1`) | `111 / 98` | 0 | 0 | **111** | **111** | `0 / 111` | 0 | 0 | 0 | **111** |
| **TOTAL** | **`411 / 326`** | **0** | **300 (73%)** | **111 (27%)** | **111 (27%)** | **`0 / 111`** | **132** | **282** | **300** | **111** |

Key live forensic proofs from the table above:
1. **Zero Negative Margins & Zero Monotonicity Inversions**: Across all `411` packages and `735` tickets, `0` rows have `retail < net` and `0` rows have `sharing > quad`, `quad > triple`, or `triple > double`.
2. **UpSky `non_commission` Latent Commission Bomb (`6` Active Stale Rows)**:
   - On `43` active `non_commission` rows synced `2026-12-16`–`20`, `payload_json->>'commissionNormalizedPkr' = "0"`.
   - On **`6` active `non_commission` rows** (`upsky:pkg:733, 734, 735, 742, 745, 747`, last synced `2026-12-11`–`15`) plus `11` `removed_upstream` rows, `payload_json->>'commissionNormalizedPkr' = "22000"`.
   - Furthermore, **`60 / 60` (`100%`)** of `non_commission` rows carry `payload_json->'portalMeta'->>'commissionAppliedPkr' = "22000"`!
   - Why are live `non_commission` nets not yet corrupted (`min = 240,400`, matching live UpSky portal)? Because `audit_logs` confirms **`0` Studio commission edit actions** have ever been run since bootstrap! The first time a `super_admin` edits `commissionDeductionPkr`, `updateSupplierMarkupAndRecalculateAction` will immediately corrupt all `49` active `non_commission` rows (`DB-01`).
3. **Jinnah Phantom `+PKR 2,500` Infant Markup Bug**:
   - Jinnah's supplier rule is `umrah_markup_value = 0` (`public_retail`). Live SQL verifies `sharing_price_pkr - net_sharing_pkr = 0` and `child_without_bed_price_pkr - net_child_without_bed_pkr = 0` across **`111 / 111` rows**, **YET `infant_price_pkr - net_infant_pkr = +2,500 PKR` on `111 / 111` rows** (`75,000 → 77,500` and `78,000 → 80,500`)!
4. **Infant `65,000` Default Never Fires on Synced Rows — `300/411` (`73%`) Show `0` ("On Request")**:
   - UpSky's real `PKR 72,000` infant net (`37k` visa + `35k` ticket) is completely absent (`net_infant_pkr = NULL`, `infant_price_pkr = 0` on `168/168` rows).
   - In `group_tickets`, **`663 / 663` (`100%`)** of TFC tickets have `child_price_pkr = 0` and `infant_price_pkr = 0`, while **`72 / 72` (`100%`)** of UpSky tickets populate both.
5. **Baggage Null/Fragmentation Audit (`group_departures`)**:
   - `tfc_mcp`: **`129 / 132` (`97.7%`)** have `baggage_allowance = NULL`; `3` Fly Jinnah rows have 3 inconsistent spacing variants (`"Out: 20KG · Ret: 30KG"`, `"Out: 20 KG · Ret: 30KG"`, `"Out: 20 KG · Ret: 30 KG"`).
   - `upsky_mcp`: `73` `"46 KG"`, `51` `"20 KG"`, `35` `"Out: 23 KG · Ret: 46 KG"`, `9` `"Out: 20 KG · Ret: 30 KG"`.
   - `jinnah_mcp`: `72` `"Out: 23 kg · Ret: 2 × 23 kg (46 kg)"`, `23` `"20 kg"`, `11` `"30 kg"`, `5` `"Out: 20 kg · Ret: 30 kg"`.
6. **Zero-Sharing Tier (`VOCO + NUSK` Pattern)**:
   - `1` active TFC `ecrm` `compactOption` (and `2` `removed_upstream` options, incl. closed `15-day-umrah-lahore-sv-735-2026-12-20-be128c`) has `sharing_price_pkr = 0` with `quad = 381,999`, matching Rahimia's `UP-101365` `Sharing: 0` structure.

---

## 5. Canonical Hotels (`102`), Aliases (`159`) & Catalog Rates (`76`) Forensics

### 5.1 Live `hotels` Health Breakdown

| City | Active / Inactive | `is_verified = T` | Empty `imageUrl` | Zero Gallery Photos | Missing GPS (`lat/lng`) | Missing Maps URL | Search-Only Maps URL | `star_rating = NULL` | `distance_meters = NULL` | With SAR Rates | Ref'd by Active Pkgs |
| :--- | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Makkah** | `49 / 2` (`51`) | `51 / 51` | `0` act (`2` inact) | `2` act (`2` inact) | **`49 / 49` act** (`51/51`) | `0` act (`2` inact) | `1` act | **`35 / 49` act** | **`12 / 49` act** | `10` | `13` |
| **Madinah** | `49 / 2` (`51`) | `51 / 51` | **`9` act** (`2` inact) | **`15` act** (`2` inact) | **`48 / 49` act** (`50/51`) | **`4` act** (`2` inact) | `0` | **`40 / 49` act** | **`13 / 49` act** | `8` | `16` |
| **TOTAL** | **`98 / 4` (`102`)** | **`102 / 102` (100%)** | **`9` act (`13` tot)** | **`17` act (`21` tot)** | **`97 / 98` act (`101/102` = 99.0%)** | **`4` act (`8` tot)** | **`1` act** | **`75 / 98` act (76.5%)** | **`25 / 98` act (25.5%)** | **`18`** | **`29`** |

**Critical Live Hotel Findings**:
1. **Universal `is_verified = true` Inflation**: All `102 / 102` rows are marked `is_verified = true` — including **`9` active Madinah hotels with empty `imageUrl = ""`**, **`4` active Madinah hotels with `google_maps_url = NULL`**, and all `4` inactive rows (`Fundaqiba`, `Safeer Sakni 1 x Salam Palace`, `Mather Al Jewar`, `Worth Elite`).
2. **GPS Coordinate Absence (`99.0%`)**: Literally **only `1` hotel out of `102`** (`The Biltmore Al Madinah`, `24.4713351, 39.6132502`) has `latitude` and `longitude`. Although `93/98` active hotels have valid `https://maps.google.com/maps?cid=...` links, missing `lat`/`lng` deprives `97/98` public hotel spokes of `GeoCoordinates` JSON-LD and Haversine distance verification.
3. **High-Impact Photo/Maps Gaps on Active Package Hotels**:
   - **`Safeer Sakni 2`** (`madinah`, `is_active=true`, `is_verified=true`): **`empty_img = true`, `gallery_cnt = 0`**, yet referenced as the Madinah hotel by **`58` active `group_packages`**!
   - **`Al Juhani Ajyad Makkah`** (`makkah`): `gallery_cnt = 0`, `star_rating = NULL`, `distance_meters = NULL`, referenced by **`18` active packages**!
   - **`Shuqaq Falah Awali`** (`madinah`): `google_maps_url = NULL`, `star_rating = NULL`, `distance_meters = NULL`, referenced by **`17` active packages**!
   - **Duplicate Google Maps CID**: Two distinct active Madinah hotels — **`Nuzul Waqar`** and **`Waqar International`** — share the **exact same `google_maps_url` (`https://maps.google.com/maps?cid=210613714906646484`)**!
4. **Canonical Name & Cross-City / Cross-Alias Pollution**:
   - `hotels` still contains **`Rawafed Al Asmiah Shuttle Hotel`** (`makkah`, `is_active=true`, shuttle encoded in name, `stars=null`, `distance=null`) and inactive dual-hotel **`Safeer Sakni 1 x Salam Palace`** (`makkah`, `is_active=false`).
   - **Cross-City Anomaly**: **`Mather Al Jewar`** exists as an inactive **Madinah** hotel (with `3` aliases in `hotel_aliases`) even though **`Mather Al Jiwar`** is a **Makkah** property (with `7` aliases)!
   - **Active Row Shadowed by Alias**: **`Retaj Rawdah`** exists as its own active Madinah `hotels` row (`canonical_key = 'retaj-rawdah'`), **while `"Retaj Rawdah"` is simultaneously registered as an alias pointing to `"Retaj Al Madina"`** in `hotel_aliases`!
   - **No QA Junk in Live `hotels`**: `0` rows match `ABC HOTEL` / `xyz` / `testing`, and `0 / 411` `group_packages` have unmapped `makkah_hotel_id IS NULL` or `madinah_hotel_id IS NULL`.
5. **Severe Raw Name Pollution Inside `vendor_sync_items.payload_json->'compactHotels'`**:
   - `tfc_mcp` (`54` distinct hotel names): **`41` (`75.9%`) contain `"OR SIMILAR"`**, **`17` (`31.5%`) have trailing `" n"`**, **`8` are dual-hotel strings (`x` / `/` / `+`)**, and `1` has `"Shuttle"` in the name.
   - `upsky_mcp` (`24` distinct names): `2` dual-hotel strings (`0` trailing `" n"` because `upsky-mcp` strips it, `0` `"OR SIMILAR"`).
   - `jinnah_mcp` (`16` distinct names): `2` dual-hotel strings (`0` trailing `" n"`, `0` `"OR SIMILAR"`).
6. **`hotel_aliases` (`159` Rows) Coverage Skew**:
   - `<null_supplier>`: `78` aliases (`33` Makkah, `45` Madinah, `0` with `vendor_hotel_ref` — legacy/manual backfills).
   - `tfc_mcp`: `57` aliases (`32` Makkah, `25` Madinah, only `13` with `vendor_hotel_ref`).
   - `jinnah_mcp`: `16` aliases (`8` Makkah, `8` Madinah, `16/16` with `vendor_hotel_ref`).
   - `upsky_mcp`: only **`8`** aliases (`4` Makkah, `4` Madinah, `8/8` with `vendor_hotel_ref`).
   - `hotel_aliases` stores noisy raw variants (`"JADDA AL KHALIL or similar n"`, `"Safeer sakni 2 x Firdous 4 or similar N"`) rather than clean canonical aliases.
7. **`vendor_catalog_rates` (`76` Rows) Staleness & Low-Rate Flag**:
   - **`100%` (`76/76`) belong to `tfc_mcp`** (`13` `hotel_nightly`, `2` `umrah_visa` at `45,000`/`50,000` PKR, `61` `transport_route` at `17,000`–`125,000` PKR). **`0` rows** from UpSky, Jinnah, or SAER.
   - All `76` rows have `last_synced_at = 2026-12-11 08:48 UTC` (**10 days stale** — Phase 2 TFC catalog sync has not refreshed them since Dec 11!).
   - Lowest `hotel_nightly` row is `Hiba Hijrah 6` (`makkah`) with `primary_net_pkr = 1,540` (per-bed sharing nightly = `20 SAR × 77 ROE`) and `secondary_net_pkr = 7,392` (private room = `96 SAR × 77 ROE`), confirming `vendor_catalog_rates` mixes per-bed vs per-room semantics without explicit unit labels (`DB-09`).

---

## 6. Stale / Expired Inventory, Date Bugs & Sync Telemetry Forensics

### 6.1 Expired Active Inventory & Date/Duration Anomalies
1. **Expired Active Departure (`1` row)**:
   - `jinnah_mcp` · `slug = 20-day-umrah-karachi-pa-170-2026-12-20-54deb4` · `batch_code = ART-UF-54DEB4CE` · `departure_date = 2026-12-20` (`< today_pkt 2026-12-21`) · `status = 'filling_fast'` · `is_active = true` · `total_seats = 2` · `last_synced_at = 2026-12-15 16:44 UTC`.
   - Root cause: Jinnah Phase-2 reconciliation did not close it after Dec 15, and no scheduled expiry job flipped `status = 'closed'`, `closed_reason = 'expired'` on Dec 20/21!
2. **Closed `group_tickets` Left `is_active = true` (`326 / 326` = `100%`)**:
   - Every single closed ticket (`308` TFC + `18` UpSky, all `closed_reason = 'vendor_missing'`, including **`142` past-date tickets**) still has `is_active = true`! Any query filtering only `WHERE is_active = true` (without `AND status IN ('open', 'filling_fast')`) will leak all `326` closed tickets!
3. **Duration & Split-Stay Nights Anomalies**:
   - `0` rows have `return_date < departure_date` (enforced by SQL `CHECK`) and `0` rows currently have `ABS((return_date - departure_date) - duration_days) > 2` (Rahimia's `UP-101570` 48-day typo was NOT yet in TFC's `2026-12-20` snapshot, though it exists live on `rahimiagroup.pk`!).
   - **`1` closed UpSky package** (`21-day-umrah-lahore-sv-739-2026-12-29-8408bd`) has `duration_days = 21` with `makkah_nights (14) + madinah_nights (8) = 22 > 21`!
   - **`13` active UpSky `21d` packages** have `makkah_nights (13) + madinah_nights (8) = 21` nights on a `20`-night date span (`return_date - departure_date = 20`), reflecting unnormalized 3-leg `MAK -> MAD -> MAK` night summation.
4. **`vendor_sync_items` Referential Consistency**:
   - **PASS (`0` anomalies)**: `0` `published` sync items with `NULL` FK, `0` `published` sync items pointing to inactive/closed packages or tickets, and `0` `removed_upstream` sync items pointing to active packages or open departures/tickets.

### 6.2 Sync Run History & Freshness (`audit_logs`, `220` Chunks)
Because PostgreSQL has no `vendor_sync_runs` table (`DB-03`), `audit_logs` (`action = 'vendor_sync.api_ingested'`) is the sole server-side sync ledger:

| Vendor | Chunks Ingested | First Sync (UTC) | Last Sync (UTC) | Published Pkgs (Cum.) | Updated Pkgs (Cum.) | Staged Pkgs (Cum.) | Published Tkts (Cum.) | Staged Tkts (Cum.) | Closed Pkgs / Tkts | Synced Hotels / Rates |
| :--- | ---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :---: | :---: |
| `upsky` | 80 | `2026-12-11 09:14` | `2026-12-20 11:37` | 168 | 259 | 0 | 72 | 0 | `62 / 30` | `6 / 0` |
| `tfctours` | 88 | `2026-12-11 08:48` | `2026-12-20 11:39` | 132 | 107 | 370 | 663 | 281 | `30 / 514` | `49 / 83` |
| `jinnah` | 52 | `2026-12-11 08:35` | `2026-12-20 11:40` | 111 | 214 | 0 | 0 | 0 | `16 / 0` | `15 / 0` |
| `saer` | **0** | — | — | 0 | 0 | 0 | 0 | 0 | `0 / 0` | `0 / 0` |

- **Recency Gap**: Last sync across all 3 active vendors ran `2026-12-20 11:37–11:40 UTC` (~24.7 hours stale at capture time; drip sync is currently paused per default policy).
- **Observability Blind Spot**: `0` failure, `429`/cooldown, or drop-ratio breaker events appear anywhere in PostgreSQL because `POST /api/admin/vendor-sync` logs only successful chunk ingestions.

---

## 7. Live Inquiry / Application Traceability Audit (PII-Redacted)

| Table / Invariant | Live Count | Status |
| :--- | ---: | :--- |
| `applications` (`custom_builder`, `group_booking`, `group_ticket`, `hajj_inquiry`) | **0** | Clean pre-launch state (`0` PII rows in production DB) |
| `application_payments` / `application_travellers` / `application_documents` / `application_hotel_stays` / `application_transport_segments` | **0** | Clean pre-launch state |
| `applications` referencing closed/inactive packages, departures, or tickets | **0** | N/A (`0` live bookings) |
| `applications` payment-rollup or commission-math mismatches | **0** | N/A (`0` live bookings) |
| `agency_settings` readiness (`iban_verified`, `dts_license`, `mora_license`, `iata_code`) | `false` / `null` / `null` / `null` | Pre-launch placeholders — must be configured before accepting verified payments (`OD-10`) |

**Strategic Pre-Launch Takeaway**: Because `applications` currently contains **`0` live pilgrim bookings**, Al Ramlah Travels has a clean, zero-backfill opportunity to ship **Migration `0014`** (`applications.booking_snapshot_json`, `applications.children_without_bed`, `group_packages.upstream_source`, `vendor_sync_runs`, `vendor_adapter += 'rahimia_mcp'`) **before** real bookings land and expose customers to the voucher/hotel-option mutation and vendor-ref loss bugs proven in Report 01 (`DB-01`–`DB-03`).
