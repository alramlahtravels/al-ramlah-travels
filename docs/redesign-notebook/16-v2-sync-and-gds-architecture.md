# Phase 3.2 — Direct-First Sync Engine, Centralized Pricing/Dedup & On-Demand Live GDS/NDC Architecture

> **Status**: `Phase 3.2 — Ready for Review` · **Zero code written yet (`D-01`)**  
> **Interactive Visual Architecture**: [`diagrams/05-v2-sync-and-gds-architecture.html`](diagrams/05-v2-sync-and-gds-architecture.html)  
> **Built Strictly On**: Locked **`D-03`** (Admin-only Live GDS), **`D-10`** (9-Law Rate Engine), **`D-11`** (Thin Pure-HTTP MCPs + Centralized `web/` Business Engine), **`D-12`** (Same-Droplet `127.0.0.1` Zero-Chrome Topology), **`D-14`** (Jinnah Packages Only), **`D-17`** (Ultra-Conservative Anti-Ban Rate Budget), **`D-18`** (MCT Sole Tenant-C + Direct MUX), **`D-19`** (Al-Haider Official API), all **39 Platform Invariants (`P-01`–`P-39`)**, and **`RT-01`–`RT-19`**.

---

## 1. Clean Separation of Concerns (`D-11` + `D-12`)

In V1, 8 MCP repos (`~180` files) each duplicated pricing math, commission deductions, hotel alias dictionaries, WhatsApp quote text, and Studio payload formatters — AND 2 of them (`upsky`, `tfctours`) still launched heavy Chromium browsers via CDP!

V2 replaces that sprawl with a **strict 3-layer Same-Droplet Loopback Architecture (`127.0.0.1`, ZERO Chrome browsers, `~180–280 MB` total daemon RAM)**:

```text
Layer 1 — 12 Thin Pure-HTTP Vendor MCP Daemons (127.0.0.1:8788–:8799, ~20–25 MB RAM each)
   • Owns ONLY: auth/token vault, read-only URL allowlist, RAM-boundary BOLA PII scrubbing (P-24),
     local 0-retry circuit breaker, and clean raw normalized vendor DTOs.
   • ZERO retail markups, ZERO commission math, ZERO hotel DB aliases, ZERO poster/WhatsApp formatting.
   • Shared seamlessly by BOTH Layer 2 (web/ Sync + Live GDS) AND Owner's Local AI Agent (D-11).

Layer 2 — Centralized V2 Business Engine Inside web/lib/v2-engine/ (Single Source of Truth!)
   ├── d17-rate-guard.ts         (PG FOR UPDATE 90s lease, 1x concurrency, 8-15s delay, <=6-25/hr, PKT 09-23)
   ├── normalizer-quarantine.ts  (All 39 P-01..P-39 hygiene & quarantine checks before any DB write)
   ├── pricing-commission.ts     (100% of vendor commission deductions, comtype flags & retail markup tiers)
   ├── dedup-failover.ts         (E-111 v2: Per-vertical Direct > Consolidator > Reseller + Single-Tenant-C)
   ├── delta-ingestor.ts         (SHA-256 delta skip, >50% 2-scan drop breaker, RT-05 seats, soft-archive)
   └── gds-orchestrator.ts       (Admin-only parallel 3-engine GDS fan-out, 18s timeout, 90s cache, T-061 mask)

Layer 3 — Single Canonical Sync Runner + Next.js 16 App + PostgreSQL 16 (Same Droplet)
   • alramlah-web.service              (MemoryMax=1536M · Public Storefront + 5-Hub Admin OS)
   • alramlah-sync-runner.service      (MemoryMax=256M  · Single canonical `npm run vendor:sync`, paused default)
   • alramlah-vendor@<slug>.service    (MemoryMax=96M × 12 systemd template units, loopback 127.0.0.1 only)
```

> **Datacenter IP Safety Valve (`D-12` Guardrail #3)**: Every Pure-HTTP daemon supports an optional per-vendor env **`VENDOR_PROXY_<SLUG>`** (e.g., Pakistani residential/ISP proxy). If Cloudflare (`travelnetwork`, `alhaider`, `mct`), Sucuri (`skypass`), or Bluehost (`amaarshoaib`) ever challenges the DigitalOcean IP, flipping one env variable routes only that vendor through a clean residential egress with zero code changes!

---

## 2. Exact Roster of All `12` Pure-HTTP Vendor Daemons (`13` Audited Portals — 100% Zero-Chrome!)

| Port | Daemon Repo (`C:\dev\*-mcp`) | V2 Action | Auth & Token Strategy | Scheduled Sync Verticals (V2) | On-Demand Live GDS | `D-17` Hard Budget (`Calls/Cycle` · `Cap/Hr`) |
| :-: | :--- | :--- | :--- | :--- | :---: | :--- |
| **`:8788`** | `upsky-mcp` | **Convert CDP → Pure-HTTP** (delete Chrome/Playwright) | PHP `PHPSESSID` cookiejar + desktop UA (`P-11`), single-flight re-login | `299` Umrah Combos (`comtype=1` vs `0`!) + `46` Umrah Tix | No | `3–6` / 45m · **`<= 15/hr`** |
| **`:8789`** | `saer-mcp` | **Trim & Re-Scope** (delete Chrome `export.ts`; map all `5` portal hashes in `aliases.ts`) | Stateless HS256 Bearer JWT (`8h` TTL, proactive refresh at `6h`, skip `:59–:03` `P-32`) | **`40` SAR Hotels** (`D-10`) + **`207` UNIQUE Land-Only** + **`83` Gap Tix (`#3` & `#7`)** + `E-111` Failover *(NO bulk `?flight=` expansion!)* | Disabled | `3–5` / 45m · **`<= 12/hr`** *(`<7%` of `180/hr` cliff!)* |
| **`:8790`** | `tfctours-mcp` | **Convert CDP → Pure-HTTP** (delete Chrome; **Package/Ticket Sync OFF!**) | Stateless `7-day` HS256 Bearer JWT (`POST /api/auth/login`, proactive refresh at `5d`, ObjectId guard `P-36`) | **`62` Transport/Ziyarat** + **`24` Haramain Hotels** + **`2` Umrah Visas** (`D-10` — **ZERO pkgs/tix synced!**) | **PRIMARY #3** (IATI 8 PCCs: Galileo, EK NDC, PIA, AirBlue) | **`3` GETs / DAY** + On-Demand GDS (**`<= 15/hr`**) |
| **`:8791`** | `jinnah-travels-mcp` | **Thin Out** (already Pure-HTTP; **Packages ONLY `D-14`**) | Stateless Bearer JWT / session | `3,443` Complete Umrah Pkgs (`4` Free Ziyarats, `#1 KHI`; NO FUP tickets!) | No | `5–15` / 45m delta · **`<= 25/hr`** |
| **`:8792`** | `rahimia-mcp` | **Thin Out** (already Pure-HTTP) | Clean 1-GET JSON session | `305` Direct Umrah Pkgs (`SV` + `9P`, replaces `100%` of TFC `ecrm`!) | No | **`1` GET / 45m** · **`<= 6/hr`** |
| **`:8793`** | `kpttravels-mcp` | **Upgrade Pure-HTTP + TOTP Vault** (once Owner provides official KPT secret) | PHP `PHPSESSID` + RFC 6238 TOTP generator from encrypted `v2:` vault | `594` `MUX` Combos (`18` Direct `MED`, `66k` Inf) + **`37` SAR Hotels** + `6` Trans + `3` Visas (`D-10`) | **BACKUP #4** (Travelport GDS) | `4–8` / 45m · **`<= 15/hr`** |
| **`:8794`** | `skypass-mcp` | **Thin Out** (already Pure-HTTP; **HTML Tenant-C OFF per `D-18`**) | Laravel session (zero 2FA, Sucuri-safe pacing) | `236` Direct Group Tix (`10` airlines, `27` sectors, replaces SAER `#2`!) | No | `2–3` / 45m · **`<= 10/hr`** |
| **`:8795`** | `travelnetwork-mcp` | **Thin Out** (already Pure-HTTP; dual portal adapter) | `travelnetwork.pk` Sanctum/Laravel + `travelsnetwork.pk` Laravel `b2_session` (both zero 2FA) | `travelnetwork.pk`: `443` Umrah Pkgs + `233` Group Tix (`travelsnetwork.pk`: **0 sync!**) | **PRIMARY #1** (`travelsnetwork.pk`: 6-Provider `-3%` SV/PK + `10m` SITO hold) | Sync `2–4` / 45m (**`<= 12/hr`**) · GDS **`<= 15/hr`** |
| **`:8796`** | `alhaider-mcp` (**NEW `D-19`**) | **Build Thin Pure-HTTP MCP** | **Official 12-ep REST API**: persist 1-yr Bearer token in encrypted vault (`P-29` 10-token cap!), **RAM BOLA PII strip (`P-24`)** | `22` Direct One-Way KSA/UAE Blocks + `P-31` 5-flag per-airline validation rules | No | `2` GETs / 45m · **`<= 8/hr`** |
| **`:8797`** | `alsaboor-mcp` (**NEW**) | **Build Thin Pure-HTTP MCP** | Dual-PHP zero-2FA session (`PHP 5.6` blocks + `PHP 8.5` Gondal Viaggi Sabre GDS+NDC) | `43` Direct `SV` Umrah Blocks (`IDARA` + `ROD`, replaces SAER `#5`, `23/46 KG`!) | **PRIMARY #2** (**ONLY zero-2FA Sabre GDS+NDC** + 31d cal + Live Fare Rules!) | Sync `1–3` / 45m (**`<= 10/hr`**) · GDS **`<= 15/hr`** |
| **`:8798`** | `mct-mcp` (**NEW `D-18`**) | **Build Thin Pure-HTTP MCP** | Upheld Laravel + Vue 2 zero-2FA session, **strict `gms_id === null`**, **RAM BOLA PII strip (`P-24`)** | **`2,625` Sole Tenant-C JSON Umrah Pkgs** (`ziarat: true`, replaces SkyPass `20.95 MB` HTML!) + **`20` Direct `MUX` Blocks** | No | **`2` GETs / 45m** · **`<= 8/hr`** |
| **`:8799`** | `amaarshoaib-mcp` (**NEW**) | **Build Lightweight Pure-HTTP MCP** | Journey Online Bluehost session (zero 2FA, soft-404 & `409` circuit breaker `P-17`, **SKIP broken `/flights/` NDC!**) | `27` Direct `SV` Umrah Blocks (real Child `181k–190k` & **Infant `32k`**, 3-leg `RUH` returns) + **`500 SAR` Visa / `85 SAR` Bus** (`D-10`) | **SKIP** (broken NDC partial-tax bug!) | `2–3` / 45m · **`<= 10/hr`** |

---

## 3. Exact `D-17` Anti-Ban State Machine & Transactional Quota Guard (`web/lib/v2-engine/d17-rate-guard.ts`)

Every single outbound HTTP request — whether triggered by **Background Drip Sync**, **Admin Live GDS Search**, or the **Owner's Local AI Agent** — MUST pass through **one shared transactional gate** backed by PostgreSQL `vendor_rate_limit_state` (`RT-10`):

```text
acquireVendorSlot(supplierId, callerKind: 'sync' | 'admin_gds' | 'local_mcp'):
  1. BEGIN TRANSACTION;
     SELECT * FROM vendor_rate_limit_state WHERE supplier_id = $1 FOR UPDATE;
  2. Check Cooldown:
     if cooldown_until > now() -> ROLLBACK & return { allowed: false, reason: 'cooldown', until: cooldown_until }
  3. Check Priority Yield (Sync NEVER blocks interactive Admin GDS or Local Agent!):
     if callerKind === 'sync':
       if !isInPktBusinessWindow(09:00..23:00) -> ROLLBACK & skip
       if supplier.skipMinutesOfHour.includes(currentMinute) -> ROLLBACK & defer (SAER :59-:03 P-32!)
       if active_gds_lock_until > now() -> ROLLBACK & yield immediately!
  4. Check Active In-Flight Lease (Strict concurrency = 1!):
     if in_flight_lease_until > now() -> ROLLBACK & wait/defer (never fire parallel calls!)
  5. Check Rolling 60-Min Cap + Daily Cap:
     prune rolling_hour_timestamps_json older than 60m
     if timestamps.length >= supplier.d17.maxCallsPerHour -> ROLLBACK & defer!
  6. Compute Randomized Human Pacing Delay:
     waitMs = max(0, (last_call_at + randomInt(8000, 15000)) - now())
  7. Acquire Crash-Safe 90s Lease:
     UPDATE vendor_rate_limit_state
       SET in_flight_owner = callerKind,
           in_flight_lease_until = now() + interval '90 seconds',
           active_gds_lock_until = CASE WHEN callerKind != 'sync' THEN now() + interval '30 seconds' ELSE active_gds_lock_until END
       WHERE supplier_id = $1;
     COMMIT;
  8. Sleep(waitMs) -> Execute SINGLE HTTP call (0 retries!) -> releaseVendorSlot(status, retryAfterHeader)
     • On 200 OK: append now() to rolling_hour_timestamps_json, clear in_flight_lease_until, update last_call_at.
     • On 403 / 429 / 5xx / Cloudflare / Bluehost 409 / Soft-404:
       TRIP CIRCUIT BREAKER IMMEDIATELY (0 retries!):
       cooldownUntil = max(now + 60 min, now + RetryAfter + 120s) [SAER 502 top-of-hour -> 10 min defer]
```

> **Why Zero Bans Is Guaranteed**: Even if a daemon process crashes mid-request (`SIGKILL`), the `90s` lease auto-expires cleanly with zero manual lock-file cleanup; Admin Live GDS gets instant sub-second priority over background sync; and **no vendor server EVER sees `> 1` concurrent request or `> 6–25` calls/hour**!

---

## 4. Centralized `web/` Ingestion Pipeline (Normalization → Pricing → `E-111` Dedup → Delta Upsert)

Every vendor payload flows through **4 deterministic pure-TypeScript stages inside `web/lib/v2-engine/`**:

### Stage A — Deterministic Normalization & Quarantine (`normalizer-quarantine.ts`)
Applies **all `39` Platform Invariants (`P-01`–`P-39`)** BEFORE touching pricing or DB:
- **RAM Hygiene Verification**: Double-checks zero leaked `buying*`, third-party `bookings[]` PII (`P-24`), or `youtube.com/results?`/`v=YOUR_LINK` URLs survived.
- **Leg-Derived Flight Truth**: Derives `origin_code`, `destination_code`, `arrival_airport_code` (`JED`/`MED`), `is_round_trip`, `stops_count`, `via_airport_code`, and `return_date` strictly from `legs[]` (fixes Amaar hardcoded `LHE-JED-LHE` on `MUX`, 3-leg `RUH` returns, SAER false `"1-Stop"` & `return_trip: null`, Al-Haider `is_round_trip` bug, and `"SAUDI ARABIAN AIRLINES"` → `"SV"`!).
- **Hard Quarantine Rejections** (logged to `vendor_sync_items` with `status = 'quarantined'` + explicit `quarantine_reason`, never published!):
  - `departure_date < todayPKT + 2 days` (for Umrah packages) or `< todayPKT` (for group tickets) — catches UpSky `3769` & SAER `<2d` cutoff!
  - `return_date <= departure_date` on round-trips — catches SAER `-11d` `3797` & UpSky inverted dates!
  - Any adult price `> 0` and `< 5,000 PKR` — catches `1 PKR` sentinel (`P-10`)!
  - Any KSA visa payable `> 200,000 PKR` or `> 2,500 SAR` — catches TFC `450,000` 10× child visa typo (`P-38`)!
  - MCT rows where `gms_id !== null` — hard-rejected (`P-25`)!
  - Synthetic hotel names (`KPT SPECIAL`, `CASH HOTEL OUT SOURCE`, TFC `"Any Hotel"` non-Haramain)!
- **Data Coercions**: `distance_meters <= 0` → `null`; `child_price > adult_price` → clamp to `adult_price` + warning (`P-16`); `"IKG"` → `"KG"`; `Math.round()` on fractional SAER triples; preserve `null` on missing `sharing` (never `0` or `quad`!); detect shuttle via hotel-name regex (`Kiswah Tower` at `1000m`, NOT `Anwar Al Rayan` at `1200m`); map hotels via `hotel_aliases` & vehicles via `vehicle_aliases`!

### Stage B — Single Source of Truth Commission & Retail Pricing (`pricing-commission.ts`)
- Computes **`trueNetPkr`** identically across every vendor:
  - `Travel Network`: Umrah `raw - 30,000` (CWB = `0` comm unless confirmed) · Umrah Ticket `raw - 3,000` · KSA/UAE Ticket `raw - 2,000`
  - `KPT Travels` & `Rahimia`: Umrah `raw - 25,000` · Tickets `raw - 0`
  - `UpSky`: Umrah **`raw - 22,000` ONLY when `comTypeFlag === 1`** (`raw - 0` when `comTypeFlag === 0` — fixes V1 real-money bug `P-07`!)
  - `Jinnah`: Umrah `raw - 20,000`
  - `SAER.PK`: `raw - 0` (`-16,000` ALREADY pre-deducted server-side `P-34`!)
  - `SkyPass`, `Al-Saboor`, `Amaar Shoaib`, `MCT`, `Al-Haider`, `TFC Rates`: `raw - 0` (`b2b_net` / `selling*` payable!)
- Applies Al Ramlah's configured retail markup (`fixed_pkr` or `percent`, respecting `lock_retail_prices` & `custom_markup_mode` overrides!) strictly to `> 0` tiers — preserving `NULL` (`Not Offered`) and `0` (`On Request`) cleanly!

### Stage C — Per-Vertical `E-111` v2 Deduplication & Automatic Hot Failover (`dedup-failover.ts`)
- **Per-Vertical Supply Role Precedence (`P-35`)**:
  - Within each `canonical_flight_key` (or `canonical_ticket_key`):
    1. `supplyRole[vertical] === 'direct'` ALWAYS beats `'consolidator'` (SAER flight/ticket) which ALWAYS beats `'reseller'`.
    2. Among multiple `'direct'` suppliers offering the exact same physical flight/ticket, lowest `trueNetPkr` wins (`supplier.priority_rank` tie-breaker).
  - **Single-Tenant-C Governance (`P-26` + `D-18`)**: `mct` is sole active publisher for Tenant-C (`2,625` packages); `skypass` Umrah stays disabled.
  - **Automatic Hot Failover**: Losing copies are NOT deleted — they remain stored with `visibility_mode = 'backup_standby'` and `dedup_winner_group_id` pointing to the winner. If the direct winner goes `sold_out`, `closed`, or enters `cooldown > 4h`, the cheapest healthy `backup_standby` (e.g., SAER!) automatically promotes to `visibility_mode = 'live'` until the direct winner recovers!

### Stage D — Safe Delta Upsert, Non-Double-Counting Seats & Drop-Ratio Breaker (`delta-ingestor.ts`)
- **SHA-256 Delta Skip**: Compares canonical payload hash against `vendor_sync_items.content_hash` — unchanged records perform **`0` DB writes**!
- **2-Scan `> 50%` Drop-Ratio Breaker (`CONST-SYNC-02`)**: If a full sync returns `< 50%` of the previous active item count, **DO NOT close missing items!** Record `drop_ratio_curr` and wait for `2` consecutive full clean scans before soft-closing (`status = 'closed'`, `closed_reason = 'vendor_missing'`, `archived_at = now()` — NEVER hard-delete per `RT-07`!).
- **Safe External Seat Update (`RT-05`)**: Updates `vendor_available_seats` directly from the feed while leaving `local_unconfirmed_holds` untouched (`effective_sellable_seats = GREATEST(0, vendor_available_seats - local_unconfirmed_holds)`), eliminating seat double-counting & `CHECK` crashes forever!
- **Automatic Airline Schedule-Change Detector (`SAER-WIN-01`)**: Before updating an existing `umrah_flight_groups` or `group_tickets` row, compares `(outbound_flight_no, departure_date, outbound_dep_time, return_flight_no, return_date, return_dep_time)`. If ANY field shifted on a flight with `>= 1` active `approved` bookings, inserts a **`flight_schedule_alerts`** row so Command Hub alerts Lahore staff immediately with pre-filled WhatsApp notifications for every affected family!
- **1-Click Live Seat & Price Recheck (`SAER-WIN-02`)**: Exposes `verifyLiveInventoryOffer(supplierId, vendorExternalRef)` inside `web/lib/v2-engine/` using the same `admin_gds` priority lock on `D-17` so consultants can confirm live seats & live price against the 1 winning supplier right before locking a customer deposit (triggering a `"Was vs Now"` drift modal on `>= PKR 1` change)!
- **Targeted Revalidation**: Only when actual published prices/availability changed, increments `agency_settings.inventory_revision` and triggers Next.js `revalidateTag('inventory')` locally over `127.0.0.1`!

---

## 5. On-Demand Admin Live GDS/NDC Architecture (`D-03` — `web/lib/gds/orchestrator.ts`)

1. **Strict Access Boundary**: Exposed **ONLY** via authenticated Admin Server Actions (`requireAdmin()`) inside `/admin/quotes` → **Live GDS Flight Desk**. Zero public API routes, zero background cron polling!
2. **Parallel Multi-Engine Fan-Out (`127.0.0.1` Loopback, `< 6s` Typical Response)**:
   - Checks **`90-second` in-memory search cache** `(origin, dest, depDate, retDate, adults, children, infants, cabin)` so accidental double-clicks make **`0` upstream calls**.
   - Acquires `D-17` `admin_gds` leases (setting `active_gds_lock_until = now() + 30s` so background sync yields!) and fans out in parallel across **3 independent Zero-2FA GDS Engines** (plus optional KPT toggle), each guarded by a hard **`18-second` `AbortSignal.timeout`**:
     - **Engine #1 — TravelsNetwork.pk (`:8795`)**: 6-Provider Travelport+NDC, pre-netted **`-3.00%` SV/PK**, `10m` `SITO` hold indicator.
     - **Engine #2 — Al-Saboor (`:8797`)**: **Sabre GDS + Sabre NDC**, **31-day Low-Fare Calendar**, on-demand **Live Fare Rules / Refund Penalties**.
     - **Engine #3 — TFC Tours (`:8790`)**: **IATI 8 PCCs** (`Galileo`, `TFC NDC EK` Emirates NDC, `PIA`, `AirBlue`, `AirSial`), Economy / `ECOHIGH` / Business / Promo.
     - **Engine #4 (Optional Backup) — KPT (`:8793`)**: Travelport GDS when TOTP is active.
     - **Explicitly Excluded**: Amaar Shoaib `/flights/` (`P-13` broken `snrd.php` NDC partial-tax & Business-in-Economy corruption!).
   - **Partial Resilience**: If 1 engine times out or is in cooldown, the remaining engines return cleanly alongside a non-blocking status pill (e.g., `"TFC IATI: Cooldown until 15:40 PKT"`).
3. **Cross-GDS Normalization, `T-061` Staff Redaction & Quote Handoff**:
   - Collapses identical flight itineraries across engines, surfacing cheapest net first.
   - **`super_admin` View**: Full supplier name (`TravelsNetwork` vs `Al-Saboor Sabre NDC` vs `TFC IATI`), `base + tax + service_fee - commission`, `"Net View"` toggle (inspired by TFC's `"Remove Agency Commission"`!), and cheapest-engine savings badge.
   - **`staff` View (`T-061`)**: Sees airline, route, flight numbers, stops, cabin, baggage, refundability, hold capability, and **retail fare only** (zero supplier names, zero commissions, zero net costs!).
   - **1-Click Actions**: (a) **"Inspect Live Fare Rules"** (lazy on-demand Al-Saboor call), (b) **"Attach to Customer Quote Option"** (saves `live_gds_quotes` row → attaches directly into `customer_quote_options` alongside `D-10` hotels/visas/transport!).
   - **Strictly Read-Only Ticketing Boundary (`CONST-SEC-01`)**: V2 NEVER executes automated GDS booking/ticketing APIs — consultant places the final PNR hold/ticket on the winning portal after customer deposit, then logs PNR + `hold_expires_at` on `booking_fulfillment_lines`!

---

## 6. Red-Team Self-Check on Phase 3.2 (`SG-V2-01` – `SG-V2-06`)

| ID | Sync / GDS Failure Scenario | Built-In V2 Safeguard |
| :-: | :--- | :--- |
| **`SG-V2-01`** | **Token Expiry Storm (`Al-Haider` 10-token cap `P-29`!)** | Every daemon wraps login/refresh in an **in-process single-flight mutex** + refreshes proactively at `75%` TTL; Al-Haider persists its 1-year token encrypted on disk and ONLY re-logins on verified `401` (never per-request!). |
| **`SG-V2-02`** | **Droplet Reboot / Daemon Crash Mid-Request** | `vendor_rate_limit_state` uses a `90s` auto-expiring lease (`RT-10`); systemd restarts individual vendor daemons (`MemoryMax=96M`) cleanly without ever touching `alramlah-web.service`. |
| **`SG-V2-03`** | **Vendor WAF Challenges DigitalOcean Datacenter IP** | Zero-code per-vendor `VENDOR_PROXY_<SLUG>` env var routes any single affected portal through a clean PK residential/ISP egress (`D-12`). |
| **`SG-V2-04`** | **Mid-Sync Partial Failure Triggers Mass Closure** | `delta-ingestor.ts` NEVER runs reconciliation/closure on `partial`, `cooldown`, or `failed` runs AND requires `2` consecutive full clean scans if drop ratio `> 50%`. |
| **`SG-V2-05`** | **SAER `:00` Top-of-Hour `502` Restart & Silent `180/hr` Quota** | `d17-rate-guard.ts` skips minutes `59, 0, 1, 2, 3` on SAER (`P-32`), caps SAER strictly at `<= 12 req/hr` (`< 7%` of cliff!), and treats `:00` `502` as a brief `10m` defer rather than corrupting state. |
| **`SG-V2-06`** | **Live GDS Double-Click Quota Burn or Slow Portal Hang** | `90s` in-memory deduplicated search cache + `18s` per-engine `AbortSignal.timeout` + partial-success streaming + zero automated GDS ticketing mutations. |

---

## 7. Ready for Owner Review Before Phase 3.3 (5-Hub Admin OS & Storefront Blueprint)

Please review this Phase 3.2 Sync & Live GDS Blueprint + [`diagrams/05-v2-sync-and-gds-architecture.html`](diagrams/05-v2-sync-and-gds-architecture.html). Let me know if you want to stress-test anything here, or if we should move straight to **Phase 3.3 — 5-Workspace V2 Admin OS, 3-Template Poster/PDF Studio & Storefront Blueprint** (+ `diagrams/06-v2-admin-workflows.html`)!
