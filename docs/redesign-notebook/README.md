# Al Ramlah Travels — V2 Platform & Multi-Vendor Redesign Living Design Notebook

**Status**: `Phase 4 — Slices 0–9A Built & Verified (Specs 0077–0086 · All 12 Zero-Chrome Pure-HTTP MCPs + 12-Vendor Runner + Live V2 Dual-Write Sync Bridge + Migration 0020 + Full V2 Seed + Complete 5-Workspace V2 Admin OS + Public Land-Only/Compare/Quote Portal) · Ready for Stage 9B (.env.audit Live PG Verification & Local Visual QA once Docker Desktop is running) -> Stage 9C (Final Migration C Drop of 5 Legacy V1 Tables)`  
**Started**: `2026-12-29`  
**Owner**: Al Ramlah Travels (`https://alramlahtravels.com`, Lahore Cantt HQ)  
**Rule of Engagement**: **Zero code changes until every phase is deeply understood, critiqued, and signed off.** Every insight, vendor discovery, architectural flaw, and Owner decision is recorded permanently here so any new session or model can resume with zero context loss.

---

## Resumption Protocol (For Any Future Session / Model)

If a new conversation resumes this project:
1. Read this file (`README.md`) to see the exact **Current Phase & Step**.
2. Read [`00-DECISIONS-AND-OPEN-QUESTIONS.md`](00-DECISIONS-AND-OPEN-QUESTIONS.md) to load all **Locked Owner Decisions (`D-*`)** and unresolved questions.
3. Read the most recent completed chapter(s) below — never re-audit already completed layers from scratch unless the user requests a revision.
4. Never start coding until **Phase 3 (Clean-Sheet V2 Architecture & Admin Blueprint)** is marked `Approved`.

---

## Master Progress Tracker

### Phase 1 — Own Platform Anatomy (`web/` & `C:\dev`)
| Step | Document | Visual Diagram | Status |
| :--- | :--- | :--- | :--- |
| **1.1** | [`01-business-and-database-model.md`](01-business-and-database-model.md) — Business Services, Booking Lifecycle, Complete 39-Table DB Encyclopedia & 7 Structural Cracks | [`diagrams/01-current-database-erd.html`](diagrams/01-current-database-erd.html) | **Done (`D-01..D-10`)** |
| **1.2** | [`02-current-sync-engine-and-admin-audit.md`](02-current-sync-engine-and-admin-audit.md) — End-to-End Sync Pipeline (`C:\dev\*-mcp` → `vendor-sync-runner` → DB → Storefront) & Current Admin UI Dissection | [`diagrams/02-current-sync-dataflow.html`](diagrams/02-current-sync-dataflow.html) | **Done (`D-11..D-13`)** |

### Phase 2 — Vendor-by-Vendor Forensic Study (`13` Ecosystems in `web/docs/vendors/`)
*Each vendor chapter applies the same 10-Point Forensic Scorecard (Role & Supply-Chain Position · Data Verticals · Pricing & Commission Math · Auth/API/Anti-Ban Profile · Unique Features to Adopt · Data Traps & Edge Cases · Sync vs On-Demand vs Ignore Verdict).*

| Step | Group / Vendor | MCP Repo / Port | Status |
| :--- | :--- | :--- | :--- |
| **2.1** | [`03-vendor-group-a-travelnetwork-dual.md`](03-vendor-group-a-travelnetwork-dual.md) — **Group A: TravelNetwork Dual Dashboards** (`travelnetwork.pk` + `travelsnetwork.pk`) | `C:\dev\travelnetwork-mcp` (`:8795`) + Non-Sync Live GDS | **Done** |
| **2.2** | [`04-vendor-group-b1-kpt-travels.md`](04-vendor-group-b1-kpt-travels.md) — **Group B1: KPT Travels** (`b2b-kpttravels.com` + `kpttravels.com`) | `C:\dev\kpttravels-mcp` (`:8793`) | **Done** |
| **2.3** | [`05-vendor-group-b2-upsky.md`](05-vendor-group-b2-upsky.md) — **Group B2: UpSky Group** (`upsky.pk`) | `C:\dev\upsky-mcp` (`:8788`) | **Done** |
| **2.4** | [`06-vendor-group-b3-alsaboor.md`](06-vendor-group-b3-alsaboor.md) — **Group B3: Al-Saboor Portal** (`alsaboorportal.com`: Sabre GDS+NDC + 43 SV blocks) | Candidate (`:8797`, unbuilt) | **Done** |
| **2.5** | [`07-vendor-group-b4-amaarshoaib.md`](07-vendor-group-b4-amaarshoaib.md) — **Group B4: Amaar Shoaib Tours** (`amaarshoaibtoursportal.com`: 27 SV + Calc + Sabre) | Candidate (`:8799`, unbuilt) | **Done** |
| **2.6** | [`08-vendor-group-c1-rahimia.md`](08-vendor-group-c1-rahimia.md) — **Group C1: Rahimia Group** (`rahimiagroup.pk` + `rahimiagroup.com` + 18 Master Tables) | `C:\dev\rahimia-mcp` (`:8792`) | **Done** |
| **2.7** | [`09-vendor-group-c2-jinnah-fup.md`](09-vendor-group-c2-jinnah-fup.md) — **Group C2: Jinnah Travels + FUP** (`jinnahtravel.com` + `fullumrahpackage.com`) | `C:\dev\jinnah-travels-mcp` (`:8791`) | **Done** |
| **2.8** | [`10-vendor-group-c3-skypass-and-mct.md`](10-vendor-group-c3-skypass-and-mct.md) — **Group C3: SkyPass + MCT (Tenant C Pair)** (`skypass.pk` + `mcttravels.com`) | `C:\dev\skypass-mcp` (`:8794`) + Candidate (`:8798`, unbuilt) | **Done** |
| **2.9** | [`11-vendor-group-d1-alhaider.md`](11-vendor-group-d1-alhaider.md) — **Group D1: Al-Haider International** (`alhaidertravel.pk`: Official 12-ep REST API) | Candidate (`:8796`, unbuilt) | **Done** |
| **2.10** | [`12-vendor-group-d2-saer.md`](12-vendor-group-d2-saer.md) — **Group D2: SAER.PK** (`agent.saer.pk` / `api.saer.pk`: 40-Hotel SAR + 207 Land-Only + 5/7 Solved) | `C:\dev\saer-mcp` (`:8789`) | **Done** |
| **2.11** | [`13-vendor-group-d3-tfctours.md`](13-vendor-group-d3-tfctours.md) — **Group D3: TFC Tours (5-Portal Ecosystem)** (`groups.tfctours.com` + IATI 8-PCC GDS + Basma Emaar Calculators) | `C:\dev\tfctours-mcp` (`:8790`) | **Done** |
| **2.12** | [`14-cross-vendor-master-synthesis.md`](14-cross-vendor-master-synthesis.md) — **Cross-Vendor Master Synthesis**: Final 13-Vendor Supply Chain, Build-vs-Skip Verdict & `D-17` Budget Matrix | [`diagrams/03-vendor-supply-chain.html`](diagrams/03-vendor-supply-chain.html) | **Done (`D-10`, `D-17..D-19`)** |

### Phase 3 — Clean-Sheet V2 Architecture & Redesign Blueprint
| Step | Document | Visual Diagram | Status |
| :--- | :--- | :--- | :--- |
| **3.1** | [`15-v2-target-database-and-rate-engine.md`](15-v2-target-database-and-rate-engine.md) — Unified Target DB Schema (`48` tables, double red-teamed `RT-01..RT-19` + SAER benchmark `SAER-WIN-01..07`) | [`diagrams/04-v2-target-erd.html`](diagrams/04-v2-target-erd.html) | **Done (SAER-Benchmarked)** |
| **3.2** | [`16-v2-sync-and-gds-architecture.md`](16-v2-sync-and-gds-architecture.md) — Direct-First Sync Engine (`12` Zero-Chrome Pure-HTTP Daemons), `D-17` Shared Lease Guard, Schedule Alerts, Live Verify & Admin GDS Triad | [`diagrams/05-v2-sync-and-gds-architecture.html`](diagrams/05-v2-sync-and-gds-architecture.html) | **Done (SAER-Benchmarked)** |
| **3.3** | [`17-v2-admin-os-and-storefront-blueprint.md`](17-v2-admin-os-and-storefront-blueprint.md) — 5-Workspace V2 Admin OS, 3-Template Branded Poster/PDF Studio, Storefront Alignment & `UX-RT-01..05` | [`diagrams/06-v2-admin-workflows.html`](diagrams/06-v2-admin-workflows.html) | **Done** |
| **3.4** | [`18-v2-edge-cases-and-migration-plan.md`](18-v2-edge-cases-and-migration-plan.md) — `D-20` Per-Package Inclusions/Ziyarat Truth Table, `76`-Safeguard Traceability Matrix & Ordered 10-Slice SDD Roadmap | — | **Done (Phase 3 APPROVED)** |

### Phase 4 — Spec & Build (Only After Phase 3 Approval)
- Convert approved Phase 3 blueprints into canonical `web/docs/specs/NNNN-*.md` specs and execute cleanly via `/architect` → `/develop` → `/check` → `/test` → `/sync`.
