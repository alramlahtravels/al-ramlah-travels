# 08 — Clean-Room Clone Blueprint, Tier-1 Direct Sync Architecture & Integration Gap Audit (`alhaidertravel.pk`)

> **Part A** specifies a clean-room, production-hardened **Next.js 16 + PostgreSQL 16 (Drizzle ORM)** replica of Al-Haider International Travels & Tours' B2B Group Airline Tickets portal (`https://www.alhaidertravel.pk`, Laravel PHP + Vue 2 SPA + Spatie RBAC + Laravel Passport API, built by Upheld Solutions) — remediating every security, BOLA data-leak, cookie, CORS, and domain-schema defect verified during our `2026-12-28` read-only forensic audit (`29` sequential requests, `concurrency = 1`, `minGap = 11.25s`, `medianGap = 15.35s`, `0` `429`/`403`/`5xx`/CF challenges/CAPTCHA/2FA, `0` write mutations; zero PII/PNRs/passwords/cookies/bank numbers retained).
> **Part B** delivers the **Tier-1 Direct Originator Sync Blueprint (`alhaider_mcp` / port `:8796`, Vendor #9)** — detailing a **Dual-Transport Architecture** that **(1)** prefers Al-Haider's clean, PII-free **official `/api/*` REST API** once `users.api_access = true` is enabled on account `#3668` (strictly honoring the **1-year / 10-active-token cap** by minting and persisting a single encrypted Bearer token!), and **(2)** provides an immediately deployable **pure-HTTP Laravel web session fallback** (`1` single GET per 45m tick) with a **mandatory zero-persistence in-memory BOLA `bookings[]` & `pnr` stripper**!
> **Part C** maps `alhaider_mcp` onto Al Ramlah's live 8-vendor `VENDOR_REGISTRY` (`web/lib/domain/vendor-registry.ts`), Drizzle `suppliers` / `vendor_sync_items` / `group_tickets` (`web/db/schema/suppliers.ts` & `packages.ts`), **`E-111` 1:1 deduplication against BOTH TFC's `al-haider` feed (`tfc_mcp`) AND SAER's `portal_6a5f3dd5649a787125d1f92c` (`saer_mcp`)** (contributing `+4.8%` / `33/689` on its own — lifting the 3 registered SAER originators from `76.8%` to `81.6%`, and alongside Al-Saboor's `+44` to the final **`88.0%` [`606/689`] across `5/7` SAER portals**!), and **`12` numbered integration/security caveats (`ALH-GAP-01`–`ALH-GAP-12`)**.

---

## Part A: Clean-Room Clone Blueprint ("How to Build a Hardened Next.js 16 + PostgreSQL 16 Replica")

### 1. Target Unified Architecture (Eliminating BOLA PII Leaks, PNR Exposure & Token-Cap Billing Traps)

Al-Haider's existing Laravel + Vue 2 portal suffers from six structural flaws that a clean-room **Next.js 16 (App Router) + PostgreSQL 16 (Drizzle ORM) + Better Auth + Trigger.dev v4** architecture must eliminate by construction:

1. **CRITICAL OWASP API3:2023 / BOLA Leak (`96.5%` Payload Bloat)**: `GET /admin/booking/groups` eagerly serializes `166` third-party agency bookings (`196` passengers, `176` passport numbers, `171` DOBs) in duplicate (`passengers[]` + `booking_details[]` + circular `booking` backref), bloating a `22.4 KB` catalog to `697.9 KB` (`31.2×`).
2. **Pre-Booking Live Airline PNR Exposure (`22 / 22` Blocks)**: Both the web AJAX endpoint and the official `/api/available/groups` & `/api/group/detail/{id}` endpoints expose live 6-char airline PNRs prior to booking or payment.
3. **Insecure Cookies, Wildcard CORS & Missing Headers**: All 3 Laravel cookies (`al_haider_international_travels_tours_session` `2h`, `XSRF-TOKEN` `2h`, and `remember_web_*` **`5 years`**!) omit the `Secure` attribute; `/api/*` emits `Access-Control-Allow-Origin: *`; responses lack `HSTS`, `CSP`, `Referrer-Policy`, and `Permissions-Policy`.
4. **Punitive API Token Quota Design**: Minting a new token on every `/api/login` with a hard `10`-token cap and a `PKR 20,000` upgrade fee punishes standard stateless clients and encourages long-lived 1-year non-rotating tokens.
5. **Ambiguous Domain Columns**: `group.arv_date` is populated equal to `dept_date` on `12 / 22` **one-way** flights (`XY` + `OV`); `group.dept_time` drifts behind `details[0].dept_time` on airline schedule changes (`group 3826`: `11:45` vs `16:00`); `details[0].seats` (`T`) vs `no_of_pax` vs `available_no_of_pax` confuses API consumers when `available_no_of_pax` is omitted from `/api/available/groups`.
6. **Unverified Query-Param Ledger ID**: `/admin/party/ledger/report?agent_id=3668` takes an explicit user-supplied `agent_id` instead of deriving tenant identity exclusively from the verified server session.

```mermaid
flowchart TD
    UI["Next.js 16 B2B Agent Portal\n(Group Tickets · Bookings · Merged Ledger · Banks)\nGrade-A HSTS/CSP · HttpOnly; Secure; SameSite=Lax"] --> AUTH["Better Auth + RBAC\n(Agent / Ops Staff / SuperAdmin)\nTenant-Derived Session (Zero client agent_id!)"]

    PARTNER["B2B Partner REST API (/api/v1/*)\n(Scoped SHA-256 API Keys · Self-Service Rotation\nExplicit CORS Allowlist · 60 req/min Rate Limit)"] --> AUTH

    AUTH --> DTO["Strict Public/Agent DTO Serializer\n(ZERO bookings[] · ZERO pnr · ZERO purchase_price!\nExplicit tripType enum + canonical legs[])"]

    DTO --> SEARCH["GET /api/b2b/groups & /api/v1/groups\n(Clean ~20 KB payload · live available_seats\n+ airline passenger requirement flags)"]
    DTO --> HOLD["POST /api/b2b/bookings & /api/v1/bookings\n(SELECT ... FOR UPDATE Seat Decrement\nEnforces per-airline DOI/DOE/DOB/Passport/Nat)"]
    DTO --> VOUCHER["GET /api/b2b/bookings/:id/voucher\n(PNR released ONLY when status=confirmed & paid!)"]

    SEARCH & HOLD & VOUCHER --> PG[("PostgreSQL 16 (Drizzle ORM)\nairlines (5 validation flags) · flight_groups\nflight_legs · group_secrets (pnr, purchase_price)\nbookings · booking_passengers · agency_ledgers\nauto_cancel_slabs · api_keys (hashed)")]

    PG -->|"Trigger.dev v4 Sweeper"| EXP["Auto-Cancel Hold Expiry Worker\n(0–48h -> 45m · 49–120h -> 180m · 121+h -> 360m\nAtomically restores available_seats & logs audit)"]
```

### 2. Core Hardening Controls for the Clean-Room Replica
- **Separate `group_allotment_secrets` Table**: Isolate `pnr` and wholesale `purchase_price` into a privileged admin-only table (`super_admin` access only). Release booking PNR solely inside `/voucher` once `status === "confirmed"` and payment is verified (`CONST-DOM-09` parity).
- **Zero Eager-Loaded `bookings[]` on Search**: Search queries strictly select `airlines` + `flight_groups` + `flight_legs`, capped by explicit Zod output schemas so accidental ORM relation serialization can **never** leak third-party PII.
- **Explicit `trip_type` (`one_way | round_trip`) & Canonical Leg Timestamps**: Eliminate the `arv_date` one-way pollution bug and always compute displayed departure/arrival timestamps from `flight_legs[0]` / `flight_legs[last]` while keeping `original_scheduled_dept_time` explicitly labeled for airline delay badges (`Late: 4h 15m`).
- **Self-Service Scoped API Keys**: Issue hashed (`sha256`) rotatable API keys with scopes (`groups:read`, `bookings:create`, `bookings:cancel`, `bookings:confirm`), per-agency revocation UI, and zero artificial 10-token lockout charges.
- **Merged Agency Ledger via Normalized `ledger_accounts` FK**: Replace fragile string-matching on `(account_title, account_number)` (`##-##-###`) with a proper `ledger_accounts` table referenced by `users.ledger_account_id`, always resolved server-side from `session.user.id`.

---

## Part B: Tier-1 Direct Originator Sync Blueprint (`alhaider_mcp` / `:8796`)

### 1. Commercial ROI Verdict: Direct Tier-1 KSA & UAE Consolidator Replacing Both TFC `al-haider` & SAER `portal_6a5f3dd5`

Forensic cross-matching (`cross-vendor-proof.json`) establishes **100% mathematical proof** that `alhaidertravel.pk` is a **Tier-1 Direct Airline Seat Originator** (holding distinct airline PNRs vs MCT on overlapping `PEW-RUH F3-658`) that distributes its live blocks via `/api/available/groups` (`55.4%` of recent bookings arrive via `source: "api"`) to **TFC Tours (`al-haider`)**, **SAER.PK (`portal_6a5f3dd5649a787125d1f92c`)**, and **MCT Travel (`gms_id = 3`)**:

| Strategic ROI Axis | Verified Live Ground Truth (`2026-12-28`) | Direct Impact on Al Ramlah Travels (`web/`) |
| :--- | :--- | :--- |
| **Eliminates TFC & Double-Reseller Markups (`+1,000` to `+2,000 PKR`)** | `4 / 4` surviving Dec 14 TFC `al-haider` blocks (`3498`, `3499`, `3500`, `3826`) match exact integer `id`, flights & dates (`3/4` identical live PNRs); TFC adds **`+1,000 PKR`** B2B margin (`+2,000 PKR` on TFC's double-resold MCT-Al-Haider copies!). | Direct `alhaider_mcp` (`priorityRank: 17`) auto-stages TFC's `al-haider` rows (`priorityRank: 50`) into `backup_standby`, saving `1,000–2,000 PKR/seat` immediately! |
| **Replaces SAER Portal #6 (`portal_6a5f3dd5649a787125d1f92c`: `33` Tickets)** | `7 / 7` surviving Dec 22 SAER `portal_6a5f` rows (`3826`, `3856`, `3857`, `3498`, `3721`, `3499`, `3500`) match exact `id === tour_id`, flights & dates, with **`+0 PKR`** pass-through proven on `6/6` date-matched booking fares (+ `28` exact TFC Dec 14 ↔ SAER Dec 22 ID matches!). | Replaces SAER's prepaid-unheld `portal_6a5f3dd5649a787125d1f92c` (`33` tickets) with direct `held_allotment` (`45m`/`180m`/`360m` holds!), contributing `+4.8%` (`33/689`) and lifting direct-replaceable SAER ticket coverage from `76.8%` (`529/689`) to `81.6%` (`562/689`) on its own — and alongside Al-Saboor (`+44`) to **`88.0%` (`606/689`) across `5/7` SAER portals**! |
| **Unlocks `2,000–2,500 PKR` Direct Partner Discount Potential** | Empirical telemetry across `196` historical passengers proves **`80 / 196` (`40.8%`)** received `2,000 PKR` (`69×`) or `2,500 PKR` (`8×`) partner discounts on **both** `direct` (`38×`) and `api` (`39×`) bookings. | Going direct gives Al Ramlah commercial leverage with Al-Haider Faisalabad desk (`0322 8665452`) to negotiate the `2,000–2,500 PKR/seat` partner discount that TFC/SAER keep! |
| **Minimal 1-GET Footprint + ZERO 2FA** | Zero CAPTCHA, zero 2FA. Entire catalog (`22` blocks, `5` carriers, `9` sectors, `62` live seats) transfers in **1 single HTTP GET** (`~20 KB` via official API or `697.9 KB` via web AJAX -> `22.4 KB` after instant in-memory strip). | Steady-state sync cost is **`~1.33 req/hr`** (`1` GET every `45 min`) — strictly `<= 4 req/min`, zero Cloudflare pressure! |
| **Scope Boundary (Honest Inventory Reality)** | **`21` KSA One-Way + `1` UAE One-Way = `22` total blocks** (`0` live Umrah tickets, `0` Muscat, `0` Umrah packages, `0` GDS/Hotels/Visas). | Valuable direct KSA/UAE one-way supplier (`OV` Salam Air `ISB/LHE-MCT-RUH/JED`, `PF` Air Sial, `XY` Flynas, `9P` Fly Jinnah, `F3` flyadeal) — NOT an Umrah package source today (though `UMRAH` ticket category is natively wired if Al-Haider loads seasonal Umrah seats later). |

---

### 2. Dual-Transport Sync Architecture (`C:\dev\alhaider-mcp` / `:8796`)

#### Track 1 — Primary Transport (PREFERRED Once `users.api_access = true` Is Enabled)
1. **Operator Activation**: Request Al-Haider Faisalabad desk (`0322 8665452` / `0300 7205751`, `groupsalhaider@gmail.com`) to enable **"Group Tickets API Access"** (`users.api_access = true`) on account `#3668` (`Al Ramlah Travels`).
2. **Single-Token Persistence Guard (Respecting the 10-Token Cap & PKR 20,000 Upgrade Fee)**:
   - Call `POST https://alhaidertravel.pk/api/login` **ONCE** during bootstrap.
   - Persist `{ token, expires_at, minted_at }` encrypted with `0600` permissions in `~/.alhaider-mcp/api-token.enc` (backed up to `.bak`).
   - **HARD INVARIANT**: Never call `/api/login` on process restart, health check, or transient `5xx`/timeout! Only re-mint a token if `now >= expires_at - 7d` OR after an explicit `401` verification confirms the stored token was revoked — keeping active token consumption strictly at **`1 / 10`** forever (never triggering reset fees or the `PKR 20,000` 10→50 upgrade).
3. **Clean Poll Loop (`09:00–23:00 PKT`, every `45 min`, `concurrency = 1`, `<= 4 req/min`)**:
   - **Call 1**: `GET https://alhaidertravel.pk/api/available/groups` (`Accept: application/json`, `Authorization: Bearer <token>`). Returns flat `groups[]` (~`20 KB`, **ZERO third-party `bookings[]` PII leak**!).
   - **Live Seat Verification Rule**: Inspect whether live `/api/available/groups` includes `available_no_of_pax`. If present -> **1 GET total per 45m tick**! If omitted (matching the March 2025 Postman sample which only shows `details[].seats` = total block `T`) -> either fetch `GET /api/available/seats/{group_id}` sequentially at `15–18s` intervals (only for delta-changed/low-seat groups to stay `<= 4 req/min`, `0` retries on `429`), OR switch to Track 2 header extraction with mandatory PII strip until Al-Haider exposes `available_no_of_pax` on `/api/available/groups`.
   - **Daily Reference Canary (`24h` TTL)**: `GET /api/available/airlines` (1 GET/day).

#### Track 2 — Immediate Fallback Transport (Day-1 Ready While `api_access: false`)
1. **Auth Bootstrap (`<= 1/day` or on `401`)**: `GET https://www.alhaidertravel.pk/login` (parse `_token` + `XSRF-TOKEN`) → wait `15–20s` → `POST https://www.alhaidertravel.pk/login` (`remember=on`, verify `302 -> /admin`) → pin cookies strictly to `https://www.alhaidertravel.pk` in `0600` local cookie jar (mitigating upstream missing `Secure` flag!).
2. **Single-GET Inventory Poll (`09:00–23:00 PKT`, every `45 min`)**:
   - `GET https://www.alhaidertravel.pk/admin/booking/groups?type=0&airline_id=0&dept_date=&sector_name=&sectors=true` with headers `Accept: application/json`, `X-Requested-With: XMLHttpRequest`, `Accept-Encoding: br, gzip`.
   - Returns **ALL active groups** across all 4 categories (`KSA ONEWAY`, `UAE`, `UMRAH`, `MUSCAT`), all 5 airline passenger flags, AND exact `available_no_of_pax` in **ONE HTTP GET**!
3. **MANDATORY ZERO-PERSISTENCE IN-MEMORY BOLA STRIPPING PROTOCOL (`ALH-GAP-01`)**:
   > **CRITICAL LEGAL & SECURITY INVARIANT (`CONST-SEC-04`)**: Because `GET /admin/booking/groups` leaks `166` third-party agency bookings (`196` passengers / `176` passports = `673.5 KB` / `96.5%` of wire bytes) plus `22/22` live airline PNRs, `alhaider_mcp` MUST enforce a **strict zero-touch sanitization boundary inside RAM**:
   - Parse HTTP response directly from `response.json()` in memory — **NEVER write raw response bodies to disk, temp files, debug dumps, or HTTP proxy logs**!
   - Immediately project each airline and group into a minimal allowlisted struct, **explicitly deleting/dropping `group.bookings`, `group.pnr`, and `group.purchase_price` before any further processing**:
     ```ts
     // Allowlist projection — NEVER retain group.bookings, group.pnr, or group.purchase_price!
     const safeGroup = {
       id: Number(g.id),
       airlineId: Number(airline.id),
       airlineName: String(airline.airline_name),
       airlineIata: String(airline.short_name).trim().toUpperCase(),
       sector: String(g.sector).trim().toUpperCase(),
       type: String(g.type).trim().toUpperCase(),
       deptDate: String(g.dept_date),
       arvDate: g.arv_date ? String(g.arv_date) : null,
       pricePkr: Number(g.price),
       priceOnCall: Boolean(Number(g.price_on_call)),
       noOfPax: Number(g.no_of_pax),
       availableSeats: Number(g.available_no_of_pax),
       meal: String(g.meal ?? "No"),
       entryDate: String(g.entry_date ?? ""),
       cancelAfterHour: Number(g.cancel_after_hour ?? 0),
       details: (g.details ?? []).map((d) => ({
         sr: Number(d.sr),
         flightNo: String(d.flight_no),
         flightDate: String(d.flight_date),
         origin: String(d.origin),
         destination: String(d.destination),
         baggage: d.baggage ? String(d.baggage) : null,
         deptTime: String(d.dept_time),
         arvTime: String(d.arv_time),
       })),
     }
     ```
   - Log only aggregate telemetry (`groupsCount`, `totalAvailableSeats`, `sha256DeltaHash`) — **never** log booking counts, passenger details, or PNRs.
   - Enforce `concurrency = 1`, `15–20s` jitter between any consecutive calls (`<= 4 req/min`), and **`0` retries + 60-minute `cooldown.json`** on any `403`/`429`/`5xx`/Cloudflare challenge (`CONST-SYNC-02`).

---

## Part C: Exact `VENDOR_REGISTRY`, Drizzle Schema, `E-111` Dedup & Quarantine Mapping

### 1. Proposed Vendor #9 `VENDOR_REGISTRY` Entry (`web/lib/domain/vendor-registry.ts`)

Currently `web/lib/domain/vendor-registry.ts` and `web/db/schema/suppliers.ts` (`vendorAdapterEnum`) register `8` sync vendors (`upsky_mcp :8788`, `saer_mcp :8789`, `tfc_mcp :8790`, `jinnah_mcp :8791`, `rahimia_mcp :8792`, `kpt_mcp :8793`, `skypass_mcp :8794`, `travelnetwork_mcp :8795`). Onboarding Al-Haider adds **Vendor #9 (`alhaider_mcp` / `:8796`)** via one clean Drizzle enum migration (`ALTER TYPE vendor_adapter ADD VALUE 'alhaider_mcp'`) and the following canonical registry entry:

```ts
{
  key: "alhaider",
  runnerKey: "alhaider",
  adapter: "alhaider_mcp",                   // Next Drizzle enum value on `vendor_adapter`
  slug: "alhaider",
  name: "Al-Haider International Travels & Tours",
  shortLabel: "Al-Haider MCP",
  codePrefix: "ALH",
  defaultPort: 8796,                         // Next sequential MCP port after Travel Network (:8795)
  mcpDirName: "alhaider-mcp",
  mcpHomeDirName: ".alhaider-mcp",
  tokenHeader: "x-alhaider-token",
  healthName: "alhaider-mcp",
  exportMethod: "exportAlramlah",
  supplierTier: "direct",                    // Tier-1 Direct Originator!
  priorityRank: 17,                          // Direct rank 17 (between SkyPass 16 & KPT 18; distinct from candidates Al-Saboor 22 & MCT 24; beats SAER 35 & TFC 50!)
  defaultPriceBasis: "b2b_net",              // Net portal fare; update to commission_gross ONLY if negotiated partner discount is formalized
  supportsCommissionDeduction: false,
  commissionScope: "none",
  defaultCommissionDeductionPkr: 0,
  defaultTicketUmrahCommissionDeductionPkr: 0,
  defaultTicketOtherCommissionDeductionPkr: 0, // Optional: set to 2_000 ONLY once Al-Haider activates our 2k partner discount!
  seatFulfillmentMode: "held_allotment",
  bankSettlementReady: true,
  holdPolicySummary:
    "Auto-cancel hold SLA: 0–48h -> 45m; 49–120h -> 180m; 121+h -> 360m. IBFT to 7 AL HAIDER accounts (UBL/MZB/HBL/BAFL) or ABL (Tabaruk Manpower); USD FX escalation applies on unpaid holds.",
  requiresPortal2fa: false,
  defaultAutoPublishPackages: false,         // 0 Umrah packages exist on Al-Haider
  defaultAutoPublishTickets: true,           // Active KSA & UAE One-Way Group Tickets (+ future seasonal Umrah tickets)
  defaultSeedIsActive: false,                // Paused by default (`CONST-SYNC-01`) until operator enables
  defaultUmrahMarkupPkr: 20_000,
  defaultTicketMarkupPkr: 4_000,
  resoldStagingScopes: [],
  prefixTokens: ["alh", "alhaider"],
  resoldUpstreamAliases: [
    "alhaider",
    "al-haider",                             // Matches TFC Tours' `upstreamSource: "al-haider"` 1:1!
    "al_haider",
    "portal_6a5f3dd5649a787125d1f92c",       // Matches SAER's proven Al-Haider portal (`33` tickets) 1:1!
  ],
}
```

- **Brand Scrubbing (`VENDOR_SCRUB_PATTERNS` in `vendor-registry.ts`)**: Add `alhaider: ["al[-\\s]*haider(?:\\s+(?:international\\s+)?travels?(?:\\s*(?:&|and)\\s*tours?)?)?", "alhaidertravel(?:\\.pk)?", "tabaruk\\s+manpower"]` + `SQL_PREFIX_CANONICAL_ORDER` tokens `"alh"`, `"alhaider"` so zero Al-Haider brand or `alh-` codes ever leak into public DTOs or `staff` Studio surfaces (`CONST-SEC-03`, `T-061`).

---

### 2. Exact `E-111` Three-Way Deduplication & Direct-Beats-Reseller Resolution

Activating `alhaider_mcp` (`supplierTier: "direct"`, `priorityRank: 17`) triggers **automatic, zero-duplicate resolution** across three overlapping feeds using Al Ramlah's existing `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP` + `buildCanonicalTicketFlightKey()` (`web/lib/umrah/vendor-winner-comparator.ts`):

1. **Against TFC Tours (`tfc_mcp`, `reseller`, `priorityRank: 50`, `resoldStagingScopes: ["umrah_package", "group_ticket"]`)**:
   - TFC emits `upstreamSource: "al-haider"` on its mirrored Al-Haider feed (`58` tickets on Dec 14).
   - Because `"al-haider"` maps via `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP["al-haider"] === "alhaider_mcp"`, `vendor-sync.ts` automatically stages TFC's `"al-haider"` tickets into **`backup_standby`** (`visibilityMode = "backup_standby"`) while direct `alhaider_mcp` publishes as **`live`** (`+0` TFC markup!).
   - If `alhaider_mcp` goes offline or sells out, `filterActiveStandbyMembers()` automatically fails over to TFC's standby row with zero operator intervention.
2. **Against SAER.PK (`saer_mcp`, `consolidator`, `priorityRank: 35`, `resoldStagingScopes: ["group_ticket"]`)**:
   - Update `saer-mcp` to preserve/tag `portal_6a5f3dd5649a787125d1f92c` as `upstreamSource: "al-haider"` (or keep `"portal_6a5f3dd5649a787125d1f92c"` — BOTH are in `alhaider.resoldUpstreamAliases`!).
   - Automatically moves all `33` SAER `portal_6a5f` mirrored tickets into **`backup_standby`**, ensuring direct Al-Haider (`held_allotment`, `priorityRank: 17`) strictly beats SAER (`prepaid_unheld`, `priorityRank: 35`).
3. **Against Canonical 8-Field Ticket Flight Key (`buildCanonicalTicketFlightKey`)**:
   - Even if another vendor (e.g., MCT via TFC `mct` stream or SkyPass/Travel Network on the exact same `F3-658`, `PF-768`, `XY-316`, `XY-318`, or `9P-710` departure!) carries the same physical flight under a different supplier ID, `group_tickets.canonical_ticket_key` clusters them cleanly (`origin:dest:outboundDate:returnDate:airline:normOutbound:normReturn:stopToken`):
     - Direct 1-leg example (`group 3856`, `PF-768` `ISB-RUH` `2026-12-30`): **`ISB:RUH:2026-12-30:OW:PF:PF768:OW:0S`**
     - 1-stop 2-leg connecting example (`group 3498`, `OV-564/OV-205` `ISB-MCT-RUH` `2027-01-01`): **`ISB:RUH:2027-01-01:OW:OV:OV564+OV205:OW:1S-MCT`**
     - Direct `alhaider_mcp` (`supplierTier: "direct"`) compares strictly on lowest `netAdultPkr` against other Tier-1 direct holders (`travelnetwork_mcp`, `skypass_mcp`) and always beats consolidators (`saer_mcp`) and resellers (`tfc_mcp`) via `compareVendorCandidatesForTier()`.

---

### 3. Exact Field-to-`AlRamlahVendorSyncTicketV2` & Drizzle `group_tickets` Mapping

| Al-Haider Source Field | `AlRamlahVendorSyncTicketV2` / Drizzle `group_tickets` | Exact Normalization, Guard & Quarantine Rule |
| :--- | :--- | :--- |
| `group.id` (`3498..3890`) | `vendorExternalRef` (`"alh-tix-{id}"`) + `upstreamRefs.groupId` | Exact integer ID matching TFC `al-haider` & SAER `portal_6a5f3dd5649a787125d1f92c` `tour_id` 1:1. |
| `group.bookings`, `group.pnr`, `group.purchase_price` | **DROPPED IN RAM (NEVER MAPPED)** | Mandatory `CONST-SEC-04` strip at parser boundary — zero bytes ever reach `vendor_sync_items.payloadJson` or logs. |
| `group.type` (`KSA ONEWAY`, `UAE`, `UMRAH`, `MUSCAT`) | `category` (`group_ticket_category`) | `UMRAH -> "umrah"`, `KSA ONEWAY -> "ksa_one_way"`, `UAE -> "uae_one_way"`, `MUSCAT -> "gulf_other"`. |
| `group.details[]` + `group.type` | `isRoundTrip`, `returnDate`, `returnFlightNumber` | **CRITICAL TRAP FIX (`ALH-GAP-04`)**: NEVER use `Boolean(group.arv_date)` (12/22 one-way `XY`/`OV` blocks set `arv_date === dept_date`!). Compute `isRoundTrip = (type === "UMRAH") \|\| (details.length >= 2 && lastDestCode === firstOriginCode)`. For all 22 live blocks: `isRoundTrip = false`, `returnDate = null`, `returnFlightNumber = null`. |
| `group.sector` + `details[0].origin` / `details[last].destination` | `originCode`, `destinationCode`, `sector`, `viaAirportCode`, `isDirect`, `stops` | Parse `sector` IATA tokens (`ISB-MCT-RUH` -> `originCode: "ISB"`, `destinationCode: "RUH"`, `viaAirportCode: "MCT"`, `isDirect: false`, `stops: 1`; `ISB-RUH` -> `isDirect: true`, `stops: 0`, `viaAirportCode: null`). Cross-validate against `details.length`. |
| `details[]` (`flight_no`, `dept_time`, `arv_time`, `flight_date`) | `outboundFlightNumber`, `outboundDate`, `outboundTime`, `outboundSegments[]` | Join multi-leg outbound numbers with `"+"` (`"OV-564+OV-205"` -> normalized `"OV564+OV205"`). **CRITICAL (`ALH-GAP-05`)**: Read `outboundTime` strictly from **`details[0].dept_time`** (`"16:00"` on `3826`), NEVER stale `group.dept_time` (`"11:45"`!). |
| `group.available_no_of_pax` | `seatsAvailable` -> `vendorReportedSeats` / `totalSeats` | **CRITICAL (`ALH-GAP-06`)**: Read strictly from `group.available_no_of_pax` (`1..5`, sum `62`), NEVER `group.no_of_pax` (`139`) and NEVER `details[0].seats` (`292` original PNR block `T`)! |
| `details[0].baggage` + `group.meal` | `baggage`, `outboundBaggageKg`, `mealIncluded` | Header `group.baggage` is always `null`; parse `details[0].baggage` (`"20+7"` -> `20` kg checked; `"25+7"` -> `25` kg; `"20+5"` -> `20` kg; `"20+10"` -> `20` kg). `mealIncluded = String(group.meal).toLowerCase() === "yes"`. |
| `group.price` & `group.price_on_call` | `trueNetPkr: { adult, child, infant }`, `allowsChildren`, `allowsInfants`, `infantPolicy` | **Quarantine if `price_on_call == 1` OR `price <= 0`** (`evaluateTicketQuarantineReason`). Otherwise `adult = Number(group.price)`, `child = adult` (verified 100% adult fare), `infant = null`, `allowsChildren: true`, `allowsInfants: true`, `infantPolicy: "on_call"` (manual back-office discount to ~`18,000 PKR` on `PF`). |
| `airline` (`require_*` 5 flags) | `upstreamRefs` / booking guidance metadata | Store airline passenger requirements (`passport`, `doi`, `doe`, `dob`, `nationality`) in `upstreamRefs` (e.g. `paxReqs: "pp,doi,doe,dob,nat"` for Flynas `XY`, `"dob,nat"` for Salam Air `OV`) so `/admin/desk` agents collect exact fields before holding seats! |

---

### 4. Numbered Integration, Security & Operational Caveats (`ALH-GAP-01`–`ALH-GAP-12`)

| ID | Severity | Domain | Observed Live Ground Truth (`2026-12-28`) | Required Mitigation for `alhaider_mcp` & `web/` |
| :-: | :---: | :--- | :--- | :--- |
| **`ALH-GAP-01`** | **P0** | OWASP API3/BOLA Leak (`96.5%` Payload Bloat) | `GET /admin/booking/groups` returns `697,861 B`, of which `673,487 B` (`96.5%`) is `166` third-party bookings (`196` pax, `176` passports, `171` DOBs). | **MANDATORY**: Request `api_access = true` to use clean `/api/available/groups` (`~20 KB`). On web-session fallback, strip `group.bookings` immediately inside RAM parser — NEVER log, cache, or persist raw HTTP bodies! |
| **`ALH-GAP-02`** | **P0** | Live Airline PNR Exposure (`22 / 22` Blocks) | Both web AJAX and `/api/available/groups` expose live 6-char airline PNRs on 100% of blocks. | Strip `group.pnr` and `group.purchase_price` at parser boundary (`CONST-SEC-04`); never write PNRs into `payloadJson`, `upstreamRefs`, or logs. |
| **`ALH-GAP-03`** | **P0** | `api_access: false` & Hard 10-Token Cap (`PKR 20k` Fee) | Account `#3668` has `api_access: false`; once enabled, every `POST /api/login` consumes 1 of **10 max active tokens** (resets incur fees; 10→50 costs `PKR 20,000`). | Authenticate `/api/login` ONCE, persist 1-yr Bearer token encrypted in `~/.alhaider-mcp/api-token.enc` (`0600`), add hard guard preventing re-login loops (`max 1 login / 24h` without operator override). |
| **`ALH-GAP-04`** | **P0** | `arv_date` Populated on `12 / 22` One-Way Flights | All `4` Flynas (`XY`) + `8` Salam Air (`OV`) `KSA ONEWAY` blocks carry `arv_date === dept_date` (`groups-create` bug). | Compute `isRoundTrip` strictly from `type === "UMRAH"` or return-to-origin leg geometry — NEVER `Boolean(group.arv_date)`. |
| **`ALH-GAP-05`** | **P1** | Stale Header `group.dept_time` vs Actual `details[0].dept_time` | `group 3826` (`F3-658` `PEW-RUH`) has `group.dept_time = "11:45:00"` while `details[0].dept_time = "16:00:00"` (4h 15m airline delay). | Always extract flight departure/arrival times from `details[0].dept_time` & `details[last].arv_time`, ignoring `group.dept_time`. |
| **`ALH-GAP-06`** | **P1** | 3-Counter Seat Confusion & Missing `available_no_of_pax` in API Docs | `details[0].seats` (`292`) = original PNR `T`; `no_of_pax` (`139`) = tranche; `available_no_of_pax` (`62`) = live seats. March 2025 Postman sample omits `available_no_of_pax` on `/api/available/groups`. | Read `available_no_of_pax`; on official API track, verify whether live `/api/available/groups` includes it, otherwise pace `/api/available/seats/{id}` strictly `<= 4 req/min` or fall back to scrubbed web header. |
| **`ALH-GAP-07`** | **P1** | Dual-Ingest Collision with TFC `al-haider` & SAER `portal_6a5f` | Without `E-111` aliases, activating `alhaider_mcp` duplicates TFC's `al-haider` feed (`+1k` higher) and SAER's `portal_6a5f` (`33` tickets, `prepaid_unheld`). | Register `resoldUpstreamAliases: ["alhaider", "al-haider", "al_haider", "portal_6a5f3dd5649a787125d1f92c"]` on `alhaider_mcp` (`priorityRank: 17`) and tag `portal_6a5f` in `saer-mcp`. |
| **`ALH-GAP-08`** | **P1** | Partner Discount Drift (`2,000–2,500 PKR`) & Dynamic Yield Hikes | `80/196` historical pax received `2,000–2,500 PKR` off list fare; fares climb rapidly (`3856`: `98k -> 109k` over 11d). | Default `defaultTicketOtherCommissionDeductionPkr = 0` until Al-Haider confirms Al Ramlah's partner tier in writing; emit `discountCanary` alerts if negotiated discount changes; 45m delta cadence catches rapid yield bumps. |
| **`ALH-GAP-09`** | **P1** | `price_on_call: 1` & Seasonal `UMRAH` / `MUSCAT` Activation | Currently `0/22` have `price_on_call: 1`, `0` `UMRAH`, `0` `MUSCAT`, `0` Umrah packages — but UI supports all 4 categories and `price_on_call`. | Quarantine any future `price_on_call == 1` or `price <= 0` row cleanly; keep `UMRAH` category mapping wired (`category: "umrah"`, `isRoundTrip: true` on 2-way return legs) so future seasonal Umrah seats sync automatically. |
| **`ALH-GAP-10`** | **P1** | Per-Airline Passenger Field Matrix & Hold Edit Lock | Flynas `XY` requires **DOI**; Salam Air `OV` requires **no passport** (DOB+Nat only); agent edits lock permanently once `status === 1` (Confirmed). | Surface airline `paxReqs` in `upstreamRefs` & `/admin/desk`; verify all passenger spelling/DOI/DOE before paying to convert Hold (`0`) → Confirmed (`1`). |
| **`ALH-GAP-11`** | **P2** | Missing `Secure` Cookies, Wildcard CORS `*` & Missing HSTS/CSP | All 3 cookies (`2h` session/XSRF, `5y` remember) omit `Secure`; `/api/*` returns `Access-Control-Allow-Origin: *`. | Pin `alhaider-mcp` cookie jar strictly to `https://www.alhaidertravel.pk` (`0600`), never allow HTTP downgrade, enforce `concurrency = 1` + `15–20s` jitter + `60m` `cooldown.json`. |
| **`ALH-GAP-12`** | **P2** | Hold Auto-Cancel SLA & USD FX Escalation Policy | Default slabs `0–48h -> 45m`, `49–120h -> 180m`, `121+h -> 360m`; modal warns unpaid hold fares increase if USD rises; 8th bank account is sister entity `TABARUK MANPOWER`. | Surface `holdPolicySummary` in `/admin/desk`; pay IBFT strictly to the `7` `AL HAIDER INTERNATIONAL TRAVEL` invoice accounts unless Faisalabad accounts desk confirms `TABARUK MANPOWER`. |
