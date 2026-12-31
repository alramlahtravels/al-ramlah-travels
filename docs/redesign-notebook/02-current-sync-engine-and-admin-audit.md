# Phase 1.2 — Current Sync Engine, All 8 `C:\dev` MCP Repos & Admin Portal Dissection

**Verified Against Codebase**: `2026-12-29` (100% line-verified against `web/lib/vendor-sync-runner/*`, `web/lib/domain/vendor-registry.ts`, `web/app/api/admin/vendor-sync/*`, `web/app/admin/(dashboard)/**`, `web/components/admin/**`, and all 8 `C:\dev\*-mcp` repos)  
**Interactive Visual Companion**: [`diagrams/02-current-sync-dataflow.html`](diagrams/02-current-sync-dataflow.html)

---

## Part A — End-to-End Current Sync Architecture

Today, Al Ramlah's sync pipeline is **strictly unidirectional push-based**: local/Linux daemon processes scrape or call 8 B2B vendor portals, normalize payloads inside each MCP repo, and push delta chunks over HTTPS to Vercel (`POST /api/admin/vendor-sync`). **Vercel (`web/`) never initiates outbound calls to any MCP.**

```text
[8 Local MCP HTTP Coordinators on 127.0.0.1 :8788–:8795]
   Pure HTTP (6): travelnetwork :8795 · rahimia :8792 · skypass :8794 · kpt :8793 · jinnah :8791 · saer :8789
   Chrome CDP (2): upsky :8788 (:9334) · tfc :8790 (:9336)
        │  (Local HTTP RPC w/ x-<vendor>-token · concurrency = 1)
        ▼
[Single Canonical Runner: web/scripts/vendor-sync.ts → web/lib/vendor-sync-runner/]
   • orchestrator.ts (5,692 lines!) · mcp-transport.ts (1,827 lines) · priority-queue.ts (1,087 lines)
   • Fetches live control plane: GET /api/admin/vendor-sync/config (Bearer VENDOR_SYNC_TOKEN)
   • Enforces 09:00–23:00 PKT window, 3m jitter, 34m soft deadline, sync.lock heartbeat, cooldown.json
   • Computes mode-prefixed SHA-256 hashes (pub:/stg:) in ~/.alramlah-vendor-sync/state.json (+ .bak)
   • Chunks changed rows (<= 20 pkgs / <= 2.0 MB / <= 250 tickets) spaced >= 2.6s apart
        │  (HTTPS POST w/ Bearer VENDOR_SYNC_TOKEN)
        ▼
[Vercel API: web/app/api/admin/vendor-sync/* (5 routes)]
   • /route.ts          — Envelope + per-row Zod quarantine -> ingestVendorSyncPayloadTx()
   • /config/route.ts   — Serves suppliers + vendor_sync_settings + inventory_revision
   • /runs/route.ts     — Writes telemetry to vendor_sync_runs
   • /publish-staged/   — Bulk publishes staged items
   • /revalidate/       — Bumps inventory_revision + triggers ISR revalidation
        │
        ▼
[Ingestion Monolith: web/lib/domain/vendor-sync.ts (335.3 KB!)]
   • Applies per-vendor commission normalization & markup rules
   • Resolves canonical Haramain hotels via 3-tier hotel_aliases matching
   • Writes to: vendor_sync_items (compact JSONB) + group_packages + group_departures + group_tickets + hotels + vendor_catalog_rates
   • Enforces E-111 backup_standby staging for resold feeds (SAER/TFC mirrors of direct vendors)
        │
        ▼
[Read / Storefront Monolith: web/lib/umrah/flight-matrix-engine.ts (304.4 KB!)]
   • Joins group_packages + group_departures + vendor_sync_items + suppliers
   • Unpacks compacted #1..#512 hotel matrix tuples, runs Direct-Beats-Reseller + Lowest-Net dedup
   • Strips wholesale nets & vendor names (ART- masking) for Public Storefront & Staff
```

---

## Part B — Complete Inventory of All 8 MCP Repos in `C:\dev`

| Port | Repo (`C:\dev\...`) | `VENDOR_REGISTRY` Rank / Tier | Transport | Src Files | Commission Scope (`Spec 0074`) | Hidden Live GDS Code Already Inside Repo? |
| :-: | :--- | :--- | :---: | --: | :--- | :--- |
| **`:8788`** | `upsky-mcp` | Rank `10` · `direct` | **Chrome CDP** (`:9334`) | `27` | `22,000` (Commission tab only) / `0` (Non-Comm & Tickets) | No (has `site/poster.ts`, `site/hotels.ts`) |
| **`:8795`** | `travelnetwork-mcp` | Rank `12` · `direct` | **Pure HTTP** | `20` | `30,000` (Pkgs) / `3,000` (Umrah Tix) / `2,000` (KSA/UAE Tix) | **YES!** `src/site/travelsnetwork-flights.ts` (unwired to Admin!) |
| **`:8792`** | `rahimia-mcp` | Rank `15` · `direct` | **Pure HTTP** | `16` | `25,000` (Complete Pkgs) / `0` (Tickets) | No |
| **`:8794`** | `skypass-mcp` | Rank `16` · `direct` | **Pure HTTP** | `21` | `0` (B2B Net; `autoPublishPackages: false`) | No |
| **`:8793`** | `kpttravels-mcp` | Rank `18` · `direct` | **Pure HTTP** *(TOTP 2FA)* | `20` | `25,000` (Complete Pkgs) / `0` (Tickets) | **YES!** `src/site/flights.ts` (Travelport — unwired to Admin!) |
| **`:8791`** | `jinnah-travels-mcp` | Rank `20` · `direct` | **Pure HTTP** *(Public GET)* | `21` | `20,000` (Complete Pkgs) / `0` (Tickets) | No |
| **`:8789`** | `saer-mcp` (`v2.1.0`) | Rank `35` · `consolidator` | **Pure HTTP** *(JWT)* | `28` | `0` (`16k` pre-subtracted; `prepaid_unheld`) | No (GDS disabled on SAER account) |
| **`:8790`** | `tfctours-mcp` | Rank `50` · `reseller` | **Chrome CDP** (`:9336`) | `27` | `15,000` (Complete Pkgs) / `0` (Tickets; `E-111` backup) | **YES!** `src/site/flights.ts` (IATI 8 PCCs — unwired to Admin!) |

*(Plus `4` newly audited docs-only candidate ecosystems in `web/docs/vendors/` with NO code built yet: `alhaider` `:8796`, `alsaboor` `:8797` [clean zero-2FA Sabre GDS+NDC!], `mct` `:8798`, `amaarshoaib` `:8799`.)*

---

## Part C — What Is Already Excellent vs. What Is Painful in the Sync Engine

### Keep These Hard-Won Protections in V2
1. **Anti-Ban Discipline**: `concurrency = 1`, human jitter, `0`-retry circuit breakers, persistent `cooldown.json`, structured failure taxonomy (`auth_expired`, `totp_required`, `waf_cooldown`, `transient_reload`, `rpc_timeout`, `discount_canary`), PKT active window (`09:00–23:00`), heartbeat-renewed `sync.lock`.
2. **Single-Source Registry (`vendor-registry.ts`)**: All 8 vendors, priority ranks, commission scopes, masking tokens, and `E-111` resale aliases live in one leaf file.
3. **Per-Row Quarantine + Delta Hashing + Drop-Ratio Breaker**: One corrupted vendor row never aborts an entire batch; unchanged rows send `0` POSTs; `>50%` drop-ratio confirmation prevents accidental inventory wipeouts.
4. **Linux Sync VM Packaging (`web/ops/linux-sync-vm/`)**: OS-pluggable Win32 + Linux `systemd --user` scheduler.

### Fix These 5 Structural Sync Flaws in V2
1. **Massive Unmaintainable Monoliths**: `orchestrator.ts` (`5,692` lines), `vendor-sync.ts` (`335.3 KB`), `flight-matrix-engine.ts` (`304.4 KB`). Every tweak risks regressions because 8 vendor workflows, 3-table matrix packing, and pricing math sit jammed in giant single files.
2. **Duplicated Business Logic Across 8 Separate MCP Repos (`180` src files!)**: Every MCP repo copies `server.ts`, `remote.ts`, `logger.ts`, `domain/pricing.ts`, `domain/hotels.ts`, `formatters/alramlah-studio.ts`, and `formatters/whatsapp-quote.ts`. Business rules (markup, infant math, hotel normalization, quote formatting) should live in **ONE place inside `web/`**, while vendor adapters stay ultra-thin raw data fetchers!
3. **Lingering Chrome CDP Dependency on `upsky` & `tfc`**: Both portals are provably pure-HTTP under the hood (UpSky PHP `PHPSESSID`, TFC Express Bearer JWT). Eliminating CDP removes Chromium entirely from the Linux Sync VM (`8/8` pure HTTP!).
4. **Push-Only Topology Cannot Power Admin Live GDS/NDC Search (`D-03`)**: Because Vercel never calls the MCPs, the live flight modules ALREADY written in `travelnetwork-mcp`, `kpttravels-mcp`, and `tfctours-mcp` (plus future `alsaboor` Sabre GDS+NDC!) cannot be queried interactively from `/admin`. V2 needs a **secure authenticated On-Demand Live Flight Bridge** (e.g., Vercel Admin Server Action → authenticated HTTPS gateway on the Linux VM / private tunnel → on-demand GDS adapter, `concurrency = 1`, zero cron!).
5. **Component Rates (`hotel_rate_cards`, `visa_rate_cards`, `transport_rate_cards`) Not First-Class**: Synced tariffs currently land in passive `vendor_catalog_rates` ("Wholesale Benchmarks" read-only tab) instead of feeding the `D-10` Best-Price Resolver & Quote Calculator, and SAER's `207` Land-Only packages + `40` SAR hotels remain mostly untapped.

---

## Part D — Complete Current Admin Portal Anatomy (Why It Feels Clunky Today)

Code inspection of `web/app/admin/(dashboard)/` and `web/components/admin/` reveals **5 active hubs** (plus **1 hub to delete** `/admin/campaigns` and **10 zombie redirect stub folders**):

| Current Route | Key Component Footprint | What Lives Inside Today | Concrete Operator Pain Points |
| :--- | :--- | :--- | :--- |
| **`/admin`** | `4 KB` page + `dashboard/` (`9` files) | Executive KPIs, SLA overdue list, quick links | Passive dashboard; doesn't show today's sync health, expiring PNR holds, or pending quotes cleanly. |
| **`/admin/desk`** & **`/admin/applications/[id]`** | `24 KB` hub + `41 KB` Kanban + **`178.4 KB` Dossier** + **`108.1 KB` Pricing/Payment Card** + `66.8 KB` Docs Panel | `Pipeline` (Kanban/Table of raw `applications`) + `Inquiries` (`contact_messages`) | **No Customer Profile CRM** · **178 KB monolithic dossier** · **No Live Quote Calculator** · **No Multi-Option Quotes** · **No Branded Poster/PDF export** · **No Live GDS Flight Search** · **Single-supplier only** (cannot split custom booking fulfillment or track vendor payables). |
| **`/admin/studio`** | `18 KB` hub + `120.1 KB` Pkg Workbench + `128.5 KB` Builder Sheet + `80.9 KB` Ticket Workbench + **`162.1 KB` Sync Inbox** | 3 tabs: `Umrah Flights & Packages` · `Group Air Tickets` · `Supplier Markup & Sync` | **510 KB overloaded hub**! Ironically named "Studio" even though it has **zero Poster or PDF creation**; mixes *browsing sellable inventory* with *sync infrastructure & quarantine*, while Supplier profiles live elsewhere in `/admin/catalog`! |
| **`/admin/catalog`** | **`89.8 KB` (`2,444` lines!)** + `20` sub-components (`~530 KB`) | **9 tabs crammed into one bar**: `Hotels` · `Visa` · `Transport` · `Ziyarat` · `Flights` · `Hajj` · `Suppliers` · `Benchmarks` · `CMS` | **Kitchen-sink nightmare!** Stuffs Website CMS (`Hero/FAQs/Testimonials`) next to manual flat rate editors (which we're removing per `D-10`), duplicate `Suppliers` settings, and a dead read-only `Benchmarks` tab! |
| **`/admin/campaigns`** | **`160.3 KB`** + `4` files | Core 5 Social Scheduler | **100% DELETED in V2 (`D-07`)!** |
| **`/admin/settings`** | `69.7 KB` + `5` files | Agency NAP/IBAN/ROE, Staff RBAC, Social OAuth *(delete)*, Health Diagnostics | Good foundation once Social OAuth is stripped; should host ROE, global markup defaults, and Sync Gateway config cleanly. |
| **10 Zombie Redirect Stubs** | `~330 B` each | `content/`, `flights/`, `groups/`, `hotels/`, `messages/`, `social/`, `transport/`, `users/`, `visa/`, `ziyarat/` | Legacy route sprawl left over from pre-4-Hub migrations (+ 4 dead 0-byte files in `web/lib/domain/`). |

---

## Part E — First Sneak Peek at the Clean V2 Admin Mental Model (To Refine After Phase 2)

Notice how cleanly EVERYTHING snaps into **5 razor-sharp, operator-first Admin workspaces** once Social Scheduler (`D-07`) and duplicate manual pricing (`D-10`) are removed:

1. **Command & Alerts (`/admin`)**: Today's pending quotes, expiring supplier PNR holds, payment verification queue, sync health badges (8+ vendors at a glance).
2. **Customers & Quotes Desk (`/admin/customers` & `/admin/quotes`)**:
   - **Customer Profiles** (1 profile per family/client → full history of inquiries, multi-option quotes, bookings, documents, payments).
   - **Interactive Quote Builder** (pulling live `D-10` Best-Price Hotel/Visa/Transport rates + fixed Umrah packages + Group Tickets + **Admin Live GDS/NDC Flight Search** → generate **Option A / B / C** → 1-click **Luxury Quotation PDF**).
   - **Bookings, Fulfillment & Ledgers** (Customer Payments Receivable + Multi-Vendor Component Fulfillment & Supplier Payables + Pilgrim Document Verification + Signed QR Voucher).
3. **Live Inventory & Poster Studio (`/admin/inventory`)**:
   - Clean tabs: **Umrah Packages** (`With-Flight` + `Land-Only`) · **Group Tickets** · **Live GDS Flight Search (`Admin-Only`)** · **Component Rates (`Hotels / Visas / Transport` — `D-10` Best-Price matrix)** · **Hajj 2027**.
   - **Built-in Branded Poster Studio** (Jinnah/UpSky-style checkbox selection of any packages/tickets → live preview → 1-click 4K PNG / Vector PDF using your `umrah-single-package-poster` & `umrah-package-posters` templates!).
4. **Suppliers & Sync Command (`/admin/sync`)** *(`super_admin` only)*:
   - Unified **Suppliers Registry** (credentials/2FA status, priority rank, commission & markup rules, fulfillment policy), **Sync Control Plane** (pause/resume, PKT window, live runs, cooldowns, quarantine review), and **Canonical Hotels & Aliases Hygiene** (verify/merge hotels, map vehicle aliases).
5. **Website & Settings (`/admin/settings`)** *(`super_admin` only)*:
   - Agency NAP/IBAN/ROE, Staff RBAC, Public Website CMS (`Hero`, `FAQs`, `Testimonials`, `Contact Messages`), Reference Entities (`Airlines`, `Airports`, `Ziyarat`), and System Health.
