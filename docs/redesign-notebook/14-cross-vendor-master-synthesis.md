# Phase 2.12 — Cross-Vendor Master Synthesis & Final 13-Portal Roster Matrix

> **Milestone**: **`13 / 13` (`100%`)** B2B vendor ecosystems forensically audited from raw API captures, offline SPA decompilation, and live `C:\dev\*-mcp` source code (`Phases 2.1–2.11`).  
> **Visual Supply-Chain Map**: [`diagrams/03-vendor-supply-chain.html`](diagrams/03-vendor-supply-chain.html) (interactive Archify diagram).  
> **Purpose**: Consolidate every supply-chain proof, lock the **Final V2 Vendor Roster (Keep / Upgrade MCP / Build New Pure-HTTP MCP / Re-Scope / Optional vs Drop)**, lock exact **`D-17` anti-ban hourly request budgets**, finalize **`D-10` (9-Law Unified Multi-Vendor Rate-Card Engine)**, and index all **39 Platform Invariants (`P-01`–`P-39`)** before designing Phase 3 (Clean-Sheet V2 Architecture).

---

## 1. The Big Supply-Chain Revelation (Why V1 Was Bloated & Leaking Margin)

Before this study, Al Ramlah treated 8 portals almost flatly as parallel package/ticket sources while leaving 5 other portals completely unexamined. Forensic primary-key verification across all 13 portals exposed Pakistan's exact wholesale supply graph:

1. **`100%` of TFC Tours' Public Umrah Packages (`604/604`) AND Group Tickets (`404/404`) Are Resold From Our Own Direct Portals**:
   - `305` `ecrm` packages = **Rahimia direct** (TFC pays `-15k` vs Rahimia direct `-25k` = **PKR 10k+/pax loss**, plus TFC strips `visa`, `transports`, `baggage`, and `meals`!).
   - `299` `upsky` packages = **UpSky direct** (TFC pays `-15k` vs UpSky `comtype=1` `-22k` = **PKR 7k+/pax loss**, plus TFC zeroes Infant `72k`!).
   - `404` unified tickets = **MCT (`287`) + UpSky (`47`) + Al-Haider (`40`) + Amaar Shoaib (`30`)** with stacked `PricingRule` + `+1,000 PKR` logged-in markup!
   - **Action**: Turn TFC Package & Ticket scheduled sync **COMPLETELY OFF (`0` calls)**; keep TFC strictly as **Pure-HTTP IATI 8-PCC Live GDS + `3` GETs/day Basma Emaar rates**!
2. **`88.0%` of SAER.PK's Group Tickets (`606/689`) AND `83.4%` of SAER's Umrah Board (`337/404`) Are Resold From `5` Direct Portals We Already Own Accounts On**:
   - `#1` Travel Network (`254` tix / `141` board), `#2` SkyPass (`210` / `84`), `#4` UpSky (`65` / `65`), `#5` Al-Saboor (`44` / `47`), `#6` Al-Haider (`33` / `0`).
   - Only **`2` unsolved portals remain** (`#3` `69` tix / `67` board + `#7` `14` Gulf OW).
   - **Action**: Stop burning SAER's silent `~180–200 req/hr` quota expanding `337` resold flights! Re-scope SAER to **`3–5` calm Pure-HTTP calls/cycle** strictly for its **Crown-Jewel `40` SAR Hotels**, its **Unique `207` Land-Only Umrah Catalog**, its **`83` gap-filler tickets (`#3` & `#7`)**, and `E-111` hot failover!
3. **`90.9%` of MCT's Group Tickets (`200/220`) Are `+1,000 PKR` GMS Resales** of SkyPass (`116`), Travel Network (`74`), and Al-Haider (`10`), while MCT's **`2,625` Umrah Packages are `99.43%` UUIDv4-identical to SkyPass's `20.95 MB` HTML Tenant-C Feed (Travel Store International)** — delivered in **1 clean `4.21 MB` JSON GET** with `ziarat: true`!
   - **Action**: Enforce **Single-Tenant-C Governance (`P-26`)**: NEVER ingest Tenant-C packages from both SkyPass AND MCT simultaneously!

---

## 2. Final 13-Portal Master Decision Matrix & `D-17` Rate Budgets

All kept & newly built daemons run **100% Pure-HTTP (Zero Chrome/Playwright, `~25 MB` RAM each)** on our droplet over `127.0.0.1` loopback (`D-12`), enforce **`D-17`** (`concurrency = 1`, `8–15s` randomized delay, `09:00–23:00 PKT`, `0` retries + `60m+` cooldown, shared sync/GDS/MCP rate-limit ledger), and push raw DTOs into `web/`'s centralized business engine (`D-11`).

| # | Portal & MCP Port | Tier / Verdict | MCP Build / Upgrade Action | Exact Synced Verticals (V2) | On-Demand Live GDS (`D-03`) | Commission / Net Basis | `D-17` Budget (`Calls/Cycle` & `Max/Hr`) |
| :-: | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **1** | **Travel Network** (`travelnetwork.pk` · `:8795`) | **TIER-1 MUST KEEP** | Thin out `travelnetwork-mcp` (already Pure-HTTP) | **`443` Umrah Pkgs** (`17` exclusive) + **`233` Group Tix** (replaces SAER `#1`!) | *(Sister portal #2)* | **`-30k` Pkgs · `-3k` Umrah Tix · `-2k` KSA/UAE** | **`2–4` / cycle** (`<= 12/hr`) |
| **2** | **TravelsNetwork.pk** (`travelsnetwork.pk` · `:8795`) | **TIER-1 MUST KEEP (GDS ONLY)** | Keep Pure-HTTP adapter inside `:8795` | **NONE (`0` scheduled sync!)** | **PRIMARY #1** (6-Provider Travelport+NDC, **`-3%` SV/PK**, 10m SITO hold, zero 2FA) | `-3.00%` base on `SV`/`PK` pre-netted | **On-Demand Only** (`<= 15/hr` cap) |
| **3** | **Jinnah Travels** (`jinnahtravel.com` · `:8791`) | **TIER-1 MUST KEEP** | Thin out `jinnah-travels-mcp` (already Pure-HTTP); packages ONLY (`D-14`) | **`3,443` Complete Umrah Pkgs** (`#1 KHI`, **4 Free Ziyarats**; NO FUP tickets) | None | **`-20,000 PKR` offline** on Pkgs | **`5–15` / cycle** delta (`<= 25/hr`) |
| **4** | **KPT Travels** (`b2b-kpttravels.com` · `:8793`) | **TIER-1 MUST KEEP** | Upgrade `kpttravels-mcp` (Pure-HTTP + official TOTP secret when Owner provides) | **`594` `MUX` Umrah Combos** (`18` Direct `MED`, **`66k` Infant**!) + **`37` SAR Hotels (`75` ROE)** + `6` Trans + `3` Visas into **`D-10`** | **BACKUP #4** (Travelport GDS, TOTP) | **`-25,000 PKR` offline** on Pkgs; `0` fixed Tix | **`4–8` / cycle** (`<= 15/hr`) |
| **5** | **UpSky Group** (`upsky.pk` · `:8788`) | **TIER-1 MUST KEEP** | **Convert CDP → Pure-HTTP** (delete Chrome/Playwright; fix `comtype=1` vs `0` bug!) | **`299` Umrah Combos** (`LHE/ISB/MUX`, `72k` Inf) + **`46–47` Umrah Tix** (replaces SAER `#4` & TFC `upsky`!) | None | **`-22k` on `comtype=1` / `0` on `comtype=0`!** | **`3–6` / cycle** (`<= 15/hr`) |
| **6** | **Rahimia Group** (`rahimiagroup.pk` · `:8792`) | **TIER-1 MUST KEEP** | Thin out `rahimia-mcp` (already Pure-HTTP, 1-GET JSON!) | **`305` Direct Umrah Pkgs** (`SV` + `9P`, replaces `100%` of TFC `ecrm` + saves `10k/pax`!) | None | **`-25,000 PKR` offline** on Pkgs | **`1` GET / cycle** (`<= 6/hr`) |
| **7** | **SkyPass** (`skypass.pk` · `:8794`) | **TIER-1 MUST KEEP** | Thin out `skypass-mcp` (already Pure-HTTP; disable `20.95 MB` HTML Tenant-C if MCT kept!) | **`236` Direct Group Tix** (`10` airlines, `27` sectors, replaces SAER `#2`!) *(+ Tenant-C ONLY if MCT skipped)* | None | `0` (`b2b_net`) | **`2–3` / cycle** (`<= 10/hr`) |
| **8** | **SAER.PK** (`agent.saer.pk` · `:8789`) | **TIER-1 KEEP (RE-SCOPED)** | Map all `5` portal hashes in `aliases.ts`; **delete Chrome `export.ts`** (100% Pure-HTTP!) | **`40` SAR Hotels (`75.5` ROE) → `D-10`** + **`207` UNIQUE Land-Only Umrah** + **`83` Gap Tix (`#3` & `#7`)** + `E-111` failover *(STOP expanding `337` resold flights!)* | Disabled (`0` perms) | `0` (`-16k` ALREADY pre-deducted!) | **`3–5` / cycle** (`<= 12/hr` — `<7%` of `180/hr` cliff!) |
| **9** | **TFC Tours** (`groups.tfctours.com` · `:8790`) | **TIER-1 KEEP (RE-SCOPED)** | **Convert CDP → Pure-HTTP** (7d Bearer JWT, zero Chrome!); **TURN PKG & TIX SYNC OFF!** | **`62` KSA Transport & Paid Ziyarat** + **`24` Haramain Hotels** + **`2` Umrah Visas** → **`D-10`** *(ZERO pkgs/tix synced!)* | **PRIMARY #3** (IATI **8 PCCs**: Galileo, EK NDC, PIA, AirBlue, zero 2FA!) | `selling*` = net payable (`0` pkg sync) | **`3` GETs / DAY** + On-Demand GDS (`<= 15/hr`) |
| **10** | **Al-Saboor** (`alsaboorportal.com` · `:8797`) | **TIER-1 BUILD NEW MCP** | **Build New Thin Pure-HTTP MCP (`:8797`)** (zero 2FA!) | **`43` Direct `SV` Umrah Blocks** (`LHE/MUX/ISB`, replaces SAER `#5` + asymmetric `23/46 KG`!) | **PRIMARY #2** (**ONLY clean zero-2FA Sabre GDS+NDC** + 31d cal + Live Fare Rules!) | `0` (`b2b_net`) | **`1–3` / cycle** (`<= 10/hr`) + On-Demand GDS |
| **11** | **Amaar Shoaib** (`amaarshoaibtoursportal.com` · `:8799`) | **TIER-2 KEEP LIGHTWEIGHT (BUILD NEW)** | **Build Lightweight Pure-HTTP MCP (`:8799`)** (skip broken `/flights/` NDC!) | **`27` Direct `SV` Umrah Blocks** (real Child `181k–190k` & **Infant `32k`**, closes `4/4` TFC!) + **`500 SAR` Visa / `85 SAR` Bus** → `D-10` | **SKIP** (broken NDC partial-tax bug!) | `0` (`b2b_net`) | **`2–3` / cycle** (`<= 10/hr`) |
| **12** | **MCT Travels** (`mcttravels.com` · `:8798`) | **CONDITIONAL (OWNER CALL `Q2.1a`)** | **IF KEPT**: Build Pure-HTTP MCP (`:8798`) w/ **strict `gms_id === null`** + RAM BOLA PII strip (`P-24`) | **`2,625` Tenant-C JSON Umrah Pkgs** (`ISB/SKT/PEW/LYP/MED`, `ziarat: true` — replaces SkyPass `20.95 MB` HTML!) + **`20` Direct `MUX` distress blocks** | None | `0` (`b2b_net`) | **`2` GETs / cycle** (`<= 8/hr`) |
| **13** | **Al-Haider** (`alhaidertravel.pk` · `:8796`) | **CONDITIONAL (OWNER CALL `Q2.1b`)** | **IF KEPT**: Build Pure-HTTP MCP (`:8796`) using Official 12-ep REST API (persist 1-yr token for 10-token cap!) | **`22` Direct One-Way KSA/UAE Blocks** (replaces SAER `#6` + TFC `al-haider` + MCT `gms_id=3`, `2k–2.5k` partner discount leverage) | None | `0` (negotiable `2k–2.5k` partner discount) | **`2` GETs / cycle** (`<= 8/hr`) |

> **Total System-Wide Load Under `D-17`**: Even if **all 13 portals** are active simultaneously, total scheduled background calls across **every single vendor combined** average only **`~28–45` HTTP requests per hour across 12 separate servers** (`2–4` requests/hour per server — literally quieter than a single human booking clerk refreshing a browser tab!), while using **`~150–300 MB` total RAM** with **zero Chrome browsers running**!

---

## 3. Four-Vertical Product Coverage Summary (`D-08` Alignment)

| V2 Product Vertical | Supplying Portals (Direct-First Priority Order) | Unique Coverage Unlocked |
| :--- | :--- | :--- |
| **1. Umrah Packages — With-Flight** | **Jinnah (`3,443`)** · **MCT or SkyPass Tenant-C (`2,625`)** · **KPT (`594` `MUX`)** · **Travel Network (`443`)** · **Rahimia (`305`)** · **UpSky (`299`)** | Covers **every major Pakistan gateway (`LHE`, `ISB`, `KHI`, `MUX`, `PEW`, `SKT`, `LYP`)**, both `JED` and **Direct `MED` arrivals** (`KPT` `18` `PK` + `Tenant-C` `2` `FZ`), `14d–28d`, **4 Free Ziyarats** (Jinnah) + `ziarat: true` (MCT), **`66k`–`72k` Infant**, and **max commissions (`-20k` to `-30k`)**! |
| **2. Umrah Packages — Land-Only** | **SAER.PK (`207` structured packages)** | **100% unique vertical across all 13 portals** — instant Visa + Makkah/Madinah Hotel + Shared Bus pricing (`69,025` Adult/CWB + Hotel SAR, `42,230` Infant) for overseas Pakistanis & ticket-holders! |
| **3. Group Flight Tickets (Umrah & Gulf OW)** | **Travel Network (`233`)** · **SkyPass (`236`)** · **UpSky (`46`)** · **Al-Saboor (`43` `SV`)** · **Amaar Shoaib (`27` `SV`)** · *(opt. **Al-Haider `22` OW** + **MCT `20` `MUX`**)* · **SAER Gaps (`83`: `#3` & `#7`)** | `100%` of TFC's feeds & `88%` of SAER's feeds pulled direct (`+83` remaining via SAER) — saves `PKR 1k–5k/ticket`, keeps instant seat holds, and recovers Child/Infant fares! |
| **4. Admin On-Demand Live GDS/NDC (`D-03`)** | **TravelsNetwork.pk** (6-Provider `-3%` SV/PK + 10m SITO hold) + **Al-Saboor** (Sabre GDS+NDC + 31d cal + Fare Rules) + **TFC Tours** (IATI 8 PCCs: Galileo, EK NDC, PIA, AirBlue) + **KPT** (Travelport TOTP backup) | **Zero-2FA 3-Engine Live GDS Triad** covering Economy, Premium Economy, **Business, and First Class** across `17+` carriers — strictly Admin Desk on-demand! |
| **5. `D-10` Unified KSA Rate Cards (Custom Quotes & Benchmarking)** | **Hotels**: **SAER (`40` SAR)** + **KPT (`37` SAR)** + **TFC (`24` Haramain)** = **`101` supplier hotel rate cards**!<br>**Transport & Paid Ziyarat**: **TFC (`62` Basma Emaar)** + **KPT (`6`)** + **Amaar Shoaib (`85 SAR` bus)**!<br>**Umrah Visas**: **KPT (`3` tiers)** + **TFC (`2` tiers)** + **Amaar Shoaib (`500 SAR`)** + **SAER (`69,025` land base)**! | Gives Admin Quote Builder & Custom Umrah Desk **instant multi-vendor best-price comparison** across Hotels, Directed Transport/Ziyarat, and Visas — PLUS a **`"Direct / Ad-Hoc Rate"`** escape hatch for manual hotel/supplier quotes! |

---

## 4. Finalized `D-10` Multi-Vendor Rate-Card Architecture (Stress-Tested Against ALL 13 Portals!)

Across all 13 vendor audits, **not a single new breaker defeated our 9 hardened laws in [`00-DECISIONS-AND-OPEN-QUESTIONS.md`](00-DECISIONS-AND-OPEN-QUESTIONS.md)** — in fact, SAER (`40` SAR hotels, `10/40` `or_similar_pool`, `3` zero-sharing hotels, `distance=0`), Amaar Shoaib (`500 SAR` visa / `85 SAR` bus), and TFC (`62` paid Ziyarat routes, `rateSlabs: []`, `450k` 10× typo, leaked `buying*`) **100% validated every single one of the 9 laws**:
1. **Tier-Granular Rows** (never wide 5-column overwrites — KPT `NAJMA KHALEEJ`).
2. **Explicit `room_kind` (`sharing_bed | private_room`) + `min/max_occupancy` + `pricing_basis`** (handles KPT Hexa, TFC `capacity: 4`, SAER 3 zero-sharing hotels).
3. **Explicit `property_guarantee` (`exact | or_similar_pool`)** (`or_similar_pool` never auto-beats an `exact` hotel — SAER `10/40`).
4. **Strict `vendor_payable_amount` + Hygiene Quarantine Gate** (always `selling* - verified_comm`; NEVER leaked TFC/KPT `buying*`; catches TFC `450k` typo, UpSky unflagged SAR/PKR mix, KPT synthetic names, SAER `distance=0`).
5. **Explicit `date_scope` (`dated_slab | unbounded_base`) + 100% Night-Coverage Rule** (TFC `20/30` `rateSlabs: []`, KPT mid-stay expiry).
6. **Two-Stage Resolution** (Stage 1 intra-supplier: peak/narrowest slab wins — NEVER `MIN` in Ramadan! Stage 2 cross-supplier: `MIN(effective_net_pkr)` tie-broken by `priority_rank`).
7. **Multi-Dimensional `visa_rate_cards`** (`visa_bundle_type` × `duration_band` × `adult/child/infant`).
8. **Directed `transport_rate_cards` + `service_kind` (`point_to_point | roundtrip_circuit | ziyarat_tour | via_detour`) + `vehicle_aliases`** (KPT 2.42× `JED→MAK` vs `MAK→JED` asymmetry + TFC `62` Paid Ziyarat routes).
9. **Immutable Quote Snapshots + Pre-Booking Live Drift Check** (protects against ROE/hotel tariff shifts after quoting).

---

## 5. Master Platform Invariant Index (`P-01` – `P-39`) — Ready for Phase 3 Blueprint

Every single edge case discovered across all 13 portals is now locked into **39 concrete engineering laws** that Phase 3's V2 Schema, Sync Engine, and Admin OS will satisfy by construction:

| Domain | Invariant IDs | Core Engineering Protections Enforced in V2 |
| :--- | :--- | :--- |
| **Pricing, Commission & Margin Safety** | `P-01`, `P-04`, `P-05`, `P-07`, `P-10`, `P-13`, `P-14`, `P-16`, `P-37` | Per-package `upstream_source` & UpSky `comtype=1` vs `0` commission eligibility; NEVER double-subtract SAER `-16k`; clamp `child > adult` distress inversions (`Amaar AG-1230`); quarantine `1 PKR` sentinels; ban silent price swaps (`Al-Saboor`); strict `selling*`-only `vendor_payable_amount` ingestion; TFC `public/groups` ban. |
| **Supply-Chain, Dedup & Privacy** | `P-24`, `P-25`, `P-26`, `P-33`, `P-35` | Per-vertical `supplyRole` (`direct` vs `consolidator` vs `reseller`, `P-35`); **Single-Tenant-C Governance** (`P-26`); **strict `gms_id === null`** MCT whitelist (`P-25`); **RAM-boundary BOLA PII scrubbing** before logs/DB (`P-24`, stripping third-party passports on Al-Haider & MCT); explicit Admin Desk `"Unheld — Confirm on WhatsApp"` badge for SAER (`P-33`). |
| **Flight, Sector, Baggage & Date Integrity** | `P-02`, `P-03`, `P-06`, `P-08`, `P-09`, `P-12`, `P-15`, `P-18`, `P-22`, `P-27`, `P-29`, `P-30`, `P-34`, `P-38` | Leg-derived sectors, `isRoundTrip`, times & stops (fixes Amaar hardcoded `LHE-JED-LHE` on `MUX`, 3-leg `RUH` returns, SAER false `"1-Stop"` & `return_trip: null`, Al-Haider `is_round_trip` bug); asymmetric OB/IB baggage (`23/46 KG`, `"IKG"` → `"KG"`); PKT `/Date(ms)/` parsing (`Rahimia`); future-departure & inverted-date quarantine (`SAER 3797`, `UpSky 3769`); `distance_meters <= 0` → `null`; hotel-name shuttle regex (`Kiswah 1000m`); `MED` 2-leg stay order preservation; zero-sharing 5-star hotel guard (`null` never `0`). |
| **Auth, Quotas, Anti-Ban & Portal Safety** | `P-11`, `P-17`, `P-19`, `P-20`, `P-21`, `P-23`, `P-28`, `P-31`, `P-32`, `P-36`, `P-39` | **`D-17` global rate budget (`1x`, `8–15s`, `<=15–25/hr`, PKT `09–23`, `0` retries + `60m+` cooldown)**; SAER `:59–:03` reload guard & `offset=` single-call; TFC `/^[0-9a-f]{24}$/i` `ObjectId` guard (zero `500 CastError` in `/api/activity-logs`); Al-Haider 10-token cap persistence (`P-29`); **zero automated seat-hold clicks** (`P-21`); ban rotating encrypted URLs as DB PKs (`P-23`); desktop-only DOM UA (`P-11`); soft-404 & Bluehost `409` circuit breakers (`P-17`); per-airline 5-flag passenger booking validation (`P-31`). |

---

## 6. Three Final Owner Sign-Offs Before Phase 3 (Clean-Sheet V2 Architecture!)

Before we design the clean-sheet V2 Database Schema, Sync/GDS Engine, and 5-Workspace Admin OS in Phase 3, please confirm these **3 quick calls**:

1. **`Q2.1a` — MCT Travels (`mcttravels.com`, `:8798`)**: Do you want to **BUILD** a lightweight 2-GET Pure-HTTP MCP for MCT (replaces SkyPass's `20.95 MB` HTML Tenant-C scraper with 1 clean `4.21 MB` JSON GET + `ziarat: true`, PLUS captures `20` direct `MUX` distress blocks with strict `gms_id === null`), OR **SKIP MCT** and keep SkyPass handling Tenant-C? *(My honest recommendation: **BUILD MCT** — `2` clean JSON GETs vs a `21 MB` HTML parser is dramatically cleaner and safer!)*
2. **`Q2.1b` — Al-Haider International (`alhaidertravel.pk`, `:8796`)**: Do you want to **BUILD** a lightweight 2-GET Official-API Pure-HTTP MCP for Al-Haider (`22` direct One-Way KSA/UAE worker tickets + `2k–2.5k` partner discount leverage), OR **SKIP Al-Haider** (since SAER `#6` already shows them if you rarely sell OW worker tickets)? *(My honest recommendation: **BUILD Al-Haider** ONLY if you actively sell KSA/UAE one-way tickets; if Umrah round-trips are 95% of your volume, you can safely **DEFER/SKIP** it for Phase 4+!)*
3. **`Q2.2` — Lock `D-10` (9-Law Multi-Vendor Rate-Card Architecture)** as finalized above and proceed to **Phase 3.1 — Clean-Sheet V2 Target Database Schema & Rate Engine Blueprint** (+ interactive Archify ERD `diagrams/04-v2-target-erd.html`)?
