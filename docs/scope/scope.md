# Scope: Al Ramlah Travels

A full stack Hajj and Umrah travel platform for Al Ramlah Travels that lets pilgrims configure custom journeys or book group packages online, and gives agency admins a live quoting CRM, dynamic inventory manager, and analytics portal.

**Build approach:** Tracer Bullet (vertical slices where each feature is built end to end through PostgreSQL, Drizzle ORM, Server Actions, and UI).
**Workflow:** Alpha (after develop, run check verify on the real running app). The project default level of rigor. `/architect` is the recommended first stop for a feature with a real decision, but skippable when you already know the build. Any feature can carry its own tag (e.g. `· Beta`) to do more or less.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

> [!IMPORTANT]
> **Production-Readiness Audit Ground-Truth Notice (Waves 0–2, Nov 2026):** Although Features `1`–`46` (Foundations & Slices `1`–`42`) were marked `done` during rapid vertical prototyping backed by mock-heavy unit tests (`0%` Server Action, API Route, real-migration, or browser E2E execution), an independent 28-report forensic audit (`docs/audit/00-ground-truth.md`, `01-feature-parity.md`, `w0-env-baseline.md`, and `findings/A00.md`–`A26.md`) proved that out of `126` claimed capabilities only `18` were `VERIFIED-WORKING`, while `31` were `IMPLEMENTED-UNVERIFIED`, `45` `PARTIAL`, `2` `STUB/FAKE`, `4` `MISSING`, and `26` `BROKEN` (`383` raw findings: `96 P0`, `179 P1`, `95 P2`, `13 P3` — including Critical `next@16.3.4` RCE CVEs, open public admin sign-up, `lookupApplicationStatus` empty-suffix bypass, unauthenticated `executeScheduledPostNowAction`, `42/43` migration drift, `2× db:seed` visa price corruption, zero `neon-http` transactions & group seat oversells, Gotenberg v8 `/screenshot` `404`s, `42.55 MB` quote HTML payloads, process-local Baileys split-brain, R2 `EROFS` fallbacks & public PII exposure, inverted `"STOP"` opt-outs, fake `"sent"`/`SHA-256` telemetry, and live-Neon-deleting tests). Historical checkmarks on Slices `1`–`42` are preserved as build history, while **Feature 47 (`Slice 43 · Spec 0024`)** tracks full end-to-end remediation to **Gate A (§9.4)**, strictly blocking **Feature 48 (`Slice 44 · Spec 0025 — SEO Readiness`)**.

## At a glance

| #   | Feature                                                                                                                                                                                     | Phase      | Status |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------ |
| 1   | Stack & architecture                                                                                                                                                                        | Foundation | done   |
| 2   | Coding standards & tooling                                                                                                                                                                  | Foundation | done   |
| 3   | Data model                                                                                                                                                                                  | Foundation | done   |
| 4   | Design system & UI foundation                                                                                                                                                               | Foundation | done   |
| 5   | Core quote loop & admin sign in                                                                                                                                                             | Slice 1    | done   |
| 6   | Custom journey builder modules                                                                                                                                                              | Slice 2    | done   |
| 7   | Admin quoting worksheet & status tracker                                                                                                                                                    | Slice 3    | done   |
| 8   | Dynamic inventory & catalog management                                                                                                                                                      | Slice 4    | done   |
| 9   | Pre-built group packages & Hajj inquiries                                                                                                                                                   | Slice 5    | done   |
| 10  | Public marketing sections, CMS & contact inbox                                                                                                                                              | Slice 6    | done   |
| 11  | Executive dashboard & smart insights                                                                                                                                                        | Slice 7    | done   |
| 12  | Dynamic step by step journey wizard                                                                                                                                                         | Slice 8    | done   |
| 13  | Real world rate matrices & dynamic catalog schema                                                                                                                                           | Slice 9    | done   |
| 14  | Dynamic custom journey builder & shadcn calendar segmentation                                                                                                                               | Slice 10   | done   |
| 15  | Admin portal auth, dynamic catalog CRUD & staff management                                                                                                                                  | Slice 11   | done   |
| 16  | Admin quoting worksheet rate hints, seat accounting & voucher engine                                                                                                                        | Slice 12   | done   |
| 17  | Conditional domain rules & cross module builder guards                                                                                                                                      | Slice 13   | done   |
| 18  | Frictionless custom journey builder UX & copy simplification                                                                                                                                | Slice 14   | done   |
| 19  | Flights & Route step layout redesign & interactive cards                                                                                                                                    | Slice 15   | done   |
| 20  | Haramain Hotels step layout redesign & card hierarchy                                                                                                                                       | Slice 16   | done   |
| 21  | Ground Transport step layout redesign, fleet cards & mandatory itinerary legs                                                                                                               | Slice 17   | done   |
| 22  | Sacred Ziyarat step layout redesign, city grouping & scope state sync                                                                                                                       | Slice 18   | done   |
| 23  | Review & Submit step layout redesign, itemized leg verification & formatted dates                                                                                                           | Slice 19   | done   |
| 24  | Deep removal of children count, full width pilgrims bar, bottom travel window & explicit airport route copy                                                                                 | Slice 20   | done   |
| 25  | Makkah to Madinah to Jeddah route sequence                                                                                                                                                  | Slice 21   | done   |
| 26  | Deep removal of dining & meal plans across database, backend, admin & public UI                                                                                                             | Slice 22   | done   |
| 27  | Restore children passenger count across database, domain, admin & public UI                                                                                                                 | Slice 23   | done   |
| 28  | Production deployment readiness, security hardening & full stack bug fixes                                                                                                                  | Slice 24   | done   |
| 29  | Official contact details, demo UI removal, database cleanup & Hajj 2027 package guide                                                                                                       | Slice 25   | done   |
| 30  | B2B supplier wrapping, 4K post studio, multi-channel distribution, 14-day outreach CRM & restored hotel meal plans                                                                          | Slice 26   | done   |
| 31  | Multimodal BYO-poster studio, presigned R2, sharp normalizer & Oracle Gotenberg                                                                                                             | Slice 27   | done   |
| 32  | Native wacrm WhatsApp Cloud API, encryption, HMAC webhooks, inbox & broadcasts                                                                                                              | Slice 28   | done   |
| 33  | Native Postiz Core 5 social providers & Trigger.dev Cloud durable workers                                                                                                                   | Slice 29   | done   |
| 34  | 4-Hub Admin reorganization (/studio, /campaigns, /desk, /catalog) & Kanban desk                                                                                                             | Slice 30   | done   |
| 35  | Trigger.dev v4 hardening, queues, schedules & realtime React hooks                                                                                                                          | Slice 31   | done   |
| 36  | WaCRM Phase 2: inbound media R2 pipeline, instant ART-... auto-responder bot, interactive messages & template sync                                                                          | Slice 32   | done   |
| 37  | Postiz Phase 2: multi-page OAuth selector, proactive token refresh, Reels/Stories upload, first-comment plug & analytics                                                                    | Slice 33   | done   |
| 38  | Durable AI quoting copilot & WhatsApp concierge agent                                                                                                                                       | Slice 34   | done   |
| 39  | Postiz Core 5 interactive platform post previewer & analytics dashboard                                                                                                                     | Slice 35   | done   |
| 40  | WaCRM custom keyword auto-reply rules engine, greeting setup & quick-reply manager                                                                                                          | Slice 36   | done   |
| 41  | Trigger.dev v4 async webhook pipeline, realtime copilot telemetry, global idempotency & bridge cleanup                                                                                      | Slice 37   | done   |
| 42  | WaCRM Phase 3: live realtime inbox, template builder, personalized broadcast wizard & guided intake flow                                                                                    | Slice 38   | done   |
| 43  | Postiz Phase 3: visual calendar & time-slot queue, per-platform AI composer & provider hardening                                                                                            | Slice 39   | done   |
| 44  | Native WhatsApp Linked-Device engine: QR/Pairing Code session, auto-sync real WhatsApp groups & chats, automated paced group/status posting & fake seed purge                               | Slice 40   | done   |
| 45  | Multi-Number WhatsApp System: multi-session Linked Device switcher, per-number group/status & chat attribution, multi-line auto-posting & inbox line filter                                 | Slice 41   | done   |
| 46  | Production-Ready De-Clutter & Dynamic Data Overhaul: purge all demo seeds/presets, 100% dynamic WhatsApp phone linking, simplified Settings/Campaigns/Inbox UI & dynamic public/admin pages | Slice 42   | done   |
| 47  | Spec 0024 — Production Readiness Audit & Hardening                                                                                                                                          | Slice 43   | done   |
| 48  | Spec 0025 — Public Site SEO, GEO & Attribution Readiness                                                                                                                                    | Slice 44   | done   |
| 49  | Unified CDD, Design System (`DESIGN.md` + `PRODUCT.md`) & Spec-Driven Engineering                                                                                                           | Slice 45   | done   |
| 50  | Spec 0026 — Home Page Editorial Redesign & Public Motion Architecture (`Lenis` + `GSAP` + `Motion`)                                                                                         | Slice 46   | done   |
| 51  | Spec 0027 — Secondary public hubs, spokes & shell editorial alignment                                                                                                                       | Slice 47   | done   |
| 52  | Spec 0028 · Admin 4 Hub Operate Surface and Shell Alignment                                                                                                                                 | Slice 48   | done   |
| 53  | Spec 0029 · Pilgrim Document Upload Portal and Staff Verification                                                                                                                           | Slice 49   | done   |
| 54  | Spec 0030 · Hybrid Hero Video and Admin Media Uploader                                                                                                                                      | Slice 50   | done   |
| 55  | Spec 0031 · End-to-End Umrah Package Lifecycle & Storefront Redesign                                                                                                                        | Slice 51   | done   |
| 56  | Spec 0032 · Platform Simplification, Direct Booking Ledger & Multi-Vendor MCP Sync                                                                                                          | Slice 52   | done   |
| 57  | Spec 0033 · Slice A Security, Dual RBAC, R2 Isolation & Guardrails                                                                                                                          | Slice 53   | done   |
| 58  | Spec 0034 · Slice B Public Funnel, Portals, Vouchers & SEO Integrity                                                                                                                        | Slice 54   | done   |
| 59  | Spec 0035 · Slice C Financial Ledger, Schema Sync & Inventory Lifecycle                                                                                                                     | Slice 55   | done   |
| 60  | Spec 0036 · Slice D Studio, Multi-Vendor MCP Sync, Admin Desk & Durable Jobs                                                                                                                | Slice 56   | done   |
| 61  | Spec 0037 · Slice E PII-Safe Production Observability & Funnel Analytics                                                                                                                    | Slice 57   | done        |
| 62  | Spec 0038 · Entity Graph Repair, Search Console / IndexNow Verification & Canonical Package Sitemap Engine                                                                                  | Slice 58   | done   |
| 63  | Spec 0039 · Programmatic Umrah Facet Spokes (City × Duration / Month / Tier) & Individual Haramain Hotel Pages                                                                              | Slice 59   | done   |
| 64  | Spec 0040 · Topical Authority /guides Hub, 15 Seeded Lahore/Pakistan Umrah Guides & Internal Link Mesh                                                                                      | Slice 60   | done   |
| 65  | Spec 0041 · SEO-Driven Social & Google Business Profile Spotlight Generator & Entity Readiness Panel                                                                                        | Slice 61   | done   |
| 66  | Spec 0042 · Post-Trip Google Review Engine, Printable Askari 10 Desk QR & Pakistan NAP Citation Kit                                                                                          | Slice 62   | done   |
| 67  | Spec 0043 · Google Search Console Indexing Hygiene, Crawl-Budget Guard & Expired-Package Redirect Consolidation                                                                              | Slice 63   | done   |
| 68  | Spec 0044 · Centralized Anti-Burst Two-Phase Drip Vendor Sync & MCP Rate-Limit Hardening                                                                                                     | Slice 64   | done   |
| 69  | Spec 0045 · Jinnah Travels Public API MCP (`jinnah-travels-mcp`) & Fourth-Vendor Drip Sync Integration                                                                                       | Slice 65   | done   |
| 70  | Spec 0046 · Platform Core Hardening, Reconciliation, Booking Fidelity & Canonical Hotels                                                                                                    | Slice 66   | done   |
| 71  | Spec 0047 · 4-Vendor MCPs & Centralized Drip Sync Runner Hardening                                                                                                                          | Slice 67   | done   |
| 72  | Spec 0048 · Storefront UX, Hotel Maps & R2 Galleries, Cross-Vendor Dedup, Studio Scale & SEO Hygiene                                                                                        | Slice 68   | done   |
| 73  | Spec 0049 · Live GSC MCP (`mcp-gsc`), Shared Google SEO Auth & `robots.txt` Hygiene                                                                                                         | Slice 69   | done   |
| 74  | Spec 0050 · Ephemeral Flight Canonical Consolidation & Al Ramlah Local Authority Playbook (`RB-13`)                                                                                         | Slice 70   | done        |
| 75  | Spec 0051 · GSC Indexing Recovery, 17-Hotel Canonical Expansion & Sentry/Trigger.dev Repair                                                                                                 | Slice 71   | done        |
| 76  | Spec 0052 · Core Web Vitals (FCP/LCP/INP), Singapore (`sin1`) Co-Location, Edge ISR Restoration & Payload/Rage-Click Optimization                                                          | Slice 72   | done        |
| 77  | Spec 0053 · Brand trust, accurate Haramain photos, calm WhatsApp restraint, and clean analytics                                                                                             | Slice 73   | done        |
| 78  | Spec 0054 · Hotel detail pages, directory rows, and quick room quote drawer                                                                                                                 | Slice 74   | done        |
| 79  | Spec 0055 · Guided progressive custom Umrah builder wizard                                                                                                                                  | Slice 75   | done        |
| 80  | Spec 0056 · Package feeds, home hero, and editorial spoke cleanup                                                                                                                           | Slice 76   | done        |
| 81  | Spec 0057 · Public storefront post critique polish                                                                                                                                          | Slice 77   | done        |
| 82  | Spec 0058 · Repository housekeeping, corridor route guard, and hotel image validation                                                                                                       | Slice 78   | done        |
| 83  | Spec 0059 · Travel grade calendars, date pickers, and consistent date formatting                                                                                                            | Slice 79   | done        |
| 84  | Spec 0060 · Home page visual refinement, transparent scroll header, unified tracker, and SEO copy cleanup                                                                                   | Slice 80   | done    |
| 85  | Spec 0061 · National and city Umrah duration and facet spokes redesign (`/umrah-packages/{7,10,15,21}-days` & `/from-[city]/[facet]`)                                                        | Slice 81   | done    |
| 86  | Admin portal workflow, social media accounts and posts, automatic publishing pipeline, and content calendar setup *(superseded by `D-07` / Spec 0077)*                                       | Slice 82   | dropped |
| 87  | Spec 0062 · Sync data integrity, Drizzle migration `0014`, immutable inquiry snapshots, pricing safety, and `T-061`/`CONST-SEO-03` redaction                                                 | Slice 83   | done |
| 88  | Spec 0063 · Drip sync runner hardening, per-row quarantine, `inventory_revision` cross-lambda cache coherence, sitemap & nightly PKT expiry sweep                                            | Slice 84   | done |
| 89  | Spec 0064 · 4-MCP data-integrity & contract unification (`upsky-mcp`, `tfctours-mcp`, `jinnah-travels-mcp`, `saer-mcp` + `web/` `CompactHotelTuple` v2)                                      | Slice 85   | done |
| 90  | Spec 0065 · 5-vendor architecture (`VENDOR_REGISTRY`), `rahimia-mcp` (`:8792`), migration `0015`, `hotel-canonical.ts` upgrades & `E-111` `ecrm` cutover                                     | Slice 86   | done |
| 91  | Spec 0066 · Policy-compliant direct-beats-reseller per-tier winner engine, option-scoped truthfulness, whole-room multiples, `307` failover & split stays                                    | Slice 87   | done |
| 92  | Spec 0067 · Admin fulfillment workbench, drift approval gate, pre-approval reassign/swap, Studio sync control plane, quarantined/staged inspector & Catalog wholesale benchmarks             | Slice 88   | done |
| 93  | Spec 0068 · Multi vendor sync foundation, schema migration, deduplication, runner resilience, and MCP v2.1 contract                                                                         | Slice 89   | done |
| 94  | Spec 0069 · End to end booking, swap, voucher safety, storefront, and SEO truthfulness across all vendors                                                                                   | Slice 90   | done |
| 95  | Spec 0070 · SAER.PK v2 quota safe direct HTTP sync rewrite, portal provenance, Land Only packages, Hotel Stays SAR tariffs, and discount canary                                             | Slice 91   | done |
| 96  | Spec 0071 · SkyPass Travel & Tours dual engine onboarding (direct Group Tickets cutover and grouped staged Umrah packages feed)                                                             | Slice 92   | done |
| 97  | Spec 0072 · KPT Travels Multan direct originator onboarding, dual TOTP authentication, Ticket Only and Umrah packages, and live SAR hotel and transport rates                               | Slice 93   | done |
| 98  | Spec 0073 · Linux Cloud Sync VM deployment for automated 24/7 static IP multi vendor syncing                                                                                                | Slice 94   | done    |
| 99  | Spec 0074 · Travel Network direct MCP (`:8795`) and 8 vendor gross to net commission engine upgrade                                                                                         | Slice 95   | done        |
| 100 | Spec 0075 · Public `mcp-use` v2 MCP Apps server (`mcp.alramlahtravels.com`) and open agent discovery surface (`ai-catalog.json`, `ard.json`, `agent-card.json`, OpenAPI 3.1, Skill)         | Slice 96   | in-progress |
| 101 | Spec 0076 · Group Tickets search and results redesign (`/group-tickets` and `/group-tickets/[route]`)                                                                                         | Slice 97   | in-progress |
| 102 | Spec 0077 · V2 Slice 0 — Social Scheduler Decommission & Governance Ratification (`D-07`)                                                                                                    | Slice 98   | done        |
| 103 | Spec 0078 · V2 Slice 1 — Additive Drizzle Schema Foundation, Migration `0019` & Zero-Data-Loss Backfill                                                                                     | Slice 99   | done        |
| 104 | Spec 0079 · V2 Slice 2 — Centralized `web/lib/v2-engine/` Core & 2-Stage `D-10` Multi-Vendor Rate Resolver                                                                                  | Slice 100  | done        |
| 105 | Spec 0080 · V2 Slice 3 — Upgrade Existing `8` Vendor MCP Daemons (`:8788–:8795`) to Thin Zero-Chrome Pure-HTTP                                                                              | Slice 101  | done        |
| 106 | Spec 0081 · V2 Slice 4 — Build `4` New Thin Pure-HTTP MCP Daemons (`:8796–:8799`), Zero-Chrome Droplet `systemd` & `12/12` `.mcp.json` Parity                                               | Slice 102  | done        |
| 107 | Spec 0082 · V2 Slice 5 — Admin Live GDS/NDC Triad (`D-03`) & 1-Click Live Seat/Price Verify (`SAER-WIN-02`)                                                                                  | Slice 103  | done        |
| 108 | Spec 0083 · V2 Slice 6 — 5-Workspace Admin OS Part A (Command Radar, Customers CRM, Multi-Option Quote Builder & Multi-Vendor Fulfillment/Payables)                                          | Slice 104  | done        |
| 109 | Spec 0084 · V2 Slice 7 — 5-Workspace Admin OS Part B (Grouped Inventory, `D-10` Rate Cards, Native 3-Template Poster/PDF Studio & 12-Daemon Sync Control Plane)                              | Slice 105  | done        |
| 110 | Spec 0085 · V2 Slice 8 — Public Storefront Alignment (Land-Only Hub, Umrah-Native Family Compare, `/quote/[token]` Portal & `RT-08` Expired Recovery)                                        | Slice 106  | done        |
| 111 | Spec 0086 · V2 Slice 9A — Live V2 Dual-Write Sync Bridge, 12-Vendor Drip Runner, V2 Booking FKs (Migration `0020`) & Full V2 Seed                                                            | Slice 107  | done        |
| 112 | Spec 0087 · V2 Slice 9C — Final V1 → V2 Schema Cutover, Migration `0021` & Exact `48`-Table V2 Target Schema                                                                                 | Slice 108  | done        |

## Foundations

### 1. Stack & architecture · done · Beta

Lock in the Next.js 16, Neon PostgreSQL, Drizzle ORM, Better Auth, Zod, and shadcn stack and verify the project boots and connects cleanly.
**Done when:** the stack decision is recorded in a spec, Drizzle and Better Auth are wired to Neon PostgreSQL, and the app builds cleanly.
spec [0001](docs/specs/0001-stack-and-architecture.md) · code in `lib/`, `db/`, `proxy.ts`

- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Build it: `/develop stack & architecture`
  - [x] Milestone 1: Dependencies and validated environment configuration (`package.json`, `lib/env.ts`)
  - [x] Milestone 2: Neon PostgreSQL connection and Drizzle ORM client wiring (`db/index.ts`, `drizzle.config.ts`, `db/schema/`)
  - [x] Milestone 3: Better Auth integration, route handlers, and proxy guard (`lib/auth.ts`, `lib/auth-client.ts`, `app/api/auth/[...all]/route.ts`, `proxy.ts`)
  - [x] Milestone 4: Route scaffolding, smoke verification, and production build check
- [x] Verify it: `/check verify stack & architecture` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))
- [x] Test it: `/test stack & architecture` ([domain-and-validation.test.ts](tests/domain-and-validation.test.ts))

### 2. Coding standards & tooling · done

Capture project conventions, reference repositories in `services/`, and installed agent skills into root `AGENTS.md` and `CLAUDE.md`.
**Done when:** root `AGENTS.md` reflects the real stack, commands, and skills, and typecheck and lint run clean.
code in `AGENTS.md`, `CLAUDE.md`, `eslint.config.mjs`

- [x] Capture conventions + tooling choices: `/audit`
- [x] Install the tooling: `/develop tooling`
- [x] Check it runs clean: `/check verify tooling` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))

### 3. Data model · done · Beta

Define the complete Drizzle PostgreSQL schema, relations, Zod schemas, and seed data for auth, settings, visas, hotels, vehicles, sectors, ziyarat places, airlines, departure cities, group packages, applications, quotes, CMS content, and messages.
**Done when:** all Drizzle tables and relations are pushed to Neon PostgreSQL and seeded with realistic Al Ramlah Travels data.
spec [0002](docs/specs/0002-data-model.md) · code in `db/schema/`, `db/seed.ts`, `lib/domain/`, `lib/validations/`

- [x] Design it (spec): `/architect data model`
- [x] Build it: `/develop data model`
  - [x] Core auth, settings, and reference catalog tables (visas, airlines, departure cities, hotels, vehicles, sectors, ziyarat)
  - [x] Commercial package, application lead, stay, segment, and quote worksheet tables
  - [x] CMS content and contact inbox tables with full Drizzle relations
  - [x] Pure domain calculation helpers for visas, room splits, date chaining, and vehicle capacity
  - [x] Comprehensive Zod validation schemas for public submissions and admin workflows
  - [x] Realistic Al Ramlah Travels seed script for all catalog, inventory, and CMS tables
- [x] Verify it: `/check verify data model` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))
- [x] Test it: `/test data model` ([domain-and-validation.test.ts](tests/domain-and-validation.test.ts))

### 4. Design system & UI foundation · done

Define the single luxury Haramain Emerald, Warm Ivory, and Metallic Gold theme matched to `public/logo.jpg` in `design.md` and `app/globals.css`, plus shared public and admin shell layouts.
**Done when:** `design.md` and `app/globals.css` define all brand tokens with accessible contrast, dark mode switching is removed, and the public header/footer and admin sidebar shells render cleanly.
spec [0003](docs/specs/0003-design-system-and-ui-foundation.md) · code in `app/globals.css`, `app/layout.tsx`, `components/layout/`

- [x] Design it (spec): `/architect design system & UI foundation`
- [x] Build it: `/develop design system & UI foundation`
  - [x] Tokens & single luxury theme in globals.css (no dark mode)
  - [x] Google Fonts typography hierarchy (Sans, Display, Mono, Arabic)
  - [x] Public shell layout (Utility strip, sticky header, footer, WhatsApp FAB)
  - [x] Admin portal shell layout (Deep emerald collapsible sidebar, topbar, status pills)
  - [x] Base UI render-prop primitives audit and foundational components
- [x] Verify it: `/check verify design system & UI foundation` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))

## Slice 1: Core quote loop & admin sign in

### 5. Core quote loop & admin sign in · done

Stand up the end to end walking skeleton: a pilgrim submits a journey request on the home page, it persists in Neon PostgreSQL with a generated reference code, and an admin signs in via Better Auth at `/admin/login` to view the request in `/admin/applications`.
**Done when:** a visitor can submit a real request and get a reference number, and an authenticated admin (`super_admin` or `staff`) can sign in and see that request in the admin list.
spec [0004](docs/specs/0004-core-quote-loop-and-admin-sign-in.md) · code in `app/admin/(auth)/login/`, `app/actions/applications.ts`, `app/admin/(dashboard)/applications/`

- [x] Design it (spec): `/architect core quote loop & admin sign in`
- [x] Build it: `/develop core quote loop & admin sign in`
  - [x] Milestone 1: Better Auth Admin Sign-In page, session handling, and demo credential helper (`app/admin/(auth)/login/page.tsx`, `lib/auth-client.ts`, `proxy.ts`)
  - [x] Milestone 2: Core public application submission Server Action, reference code generator, and transaction persistence (`app/actions/applications.ts`, `lib/validations/application.ts`, `lib/domain/visa-calc.ts`)
  - [x] Milestone 3: Admin applications list view with search, status filters, source filters, and 24h SLA overdue badge (`app/admin/(dashboard)/applications/page.tsx`)
  - [x] Milestone 4: End-to-end walking skeleton integration and smoke verification
- [x] Verify it: `/check verify core quote loop & admin sign in` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))

## Slice 2: Custom journey builder modules

### 6. Custom journey builder modules · done

Thicken the public Custom Journey Builder with all 5 toggleable service pillars (Visa, Flights, Hotels, Transport, Ziyarat), mode presets, arrival/departure date calculation for short and long term visas, city sequences with Jeddah/Madinah airport rules, shared vs private hotel room auto allocation with per hotel meal plans, segment by segment vehicle and pickup time selection, and Ziyarat vehicle inheritance.
**Done when:** a pilgrim can configure any combination of services (Complete Journey, Visa Only, Hotels Only, Transport Only, or Custom Mix), see exact Visa pricing in Visa Only mode or a live rate summary card when volatile services are included, and submit or send to WhatsApp.
spec [0005](docs/specs/0005-custom-journey-builder-modules.md) · code in `components/planner/`

- [x] Design it (spec): `/architect custom journey builder modules`
- [x] Build it: `/develop custom journey builder modules`
  - [x] Milestone 1: Planner state store, mode preset pills, 5 toggleable service pillars, always-on travel dates, and traveller counter with bed/seat vs passport badge
  - [x] Milestone 2: City sequence selector, Jeddah/Madinah airport enforcement, and automatic stay date-chaining engine
  - [x] Milestone 3: Flight route preferences module and Named Hotels catalog with star filters, private room auto-split allocator, and conditional per-hotel dining selectors
  - [x] Milestone 4: Segment-by-segment transport configuration, vehicle fleet capacity sizing, pickup time control, and Ziyarat site cards with vehicle inheritance
  - [x] Milestone 5: Sticky Live Itinerary Summary Card with dynamic live rate vs fixed visa price mode, lead capture modal, WhatsApp dispatch, and confirmation screen
- [x] Verify it: `/check verify custom journey builder modules` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))

## Slice 3: Admin quoting worksheet & status tracker

### 7. Admin quoting worksheet & status tracker · done

Build the single application detail and live quoting worksheet in `/admin/applications/[id]` where admins enter live flight, hotel, transport, and ziyarat rates alongside the pre filled visa cost, dispatch quotes via WhatsApp, email, or print voucher, update the 5 stage status (`Pending Quote`, `Quoted`, `Approved`, `Rejected`, `Cancelled`), and let pilgrims view their live status and itemized quote on the public Request Tracker.
**Done when:** an admin can price a pending request, mark it `Quoted` or `Approved` with payment status and internal notes, and the pilgrim can look up their reference number and phone on the home page to see their live status and itemized quote.
spec [0006](docs/specs/0006-admin-quoting-worksheet-and-status-tracker.md) · code in `app/admin/(dashboard)/applications/[id]/`, `app/actions/quotes.ts`, `components/public/status-tracker.tsx`

- [x] Design it (spec): `/architect admin quoting worksheet & status tracker`
- [x] Build it: `/develop admin quoting worksheet & status tracker`
  - [x] Milestone 1: Admin application detail view and Next.js 16 async params resolution (`app/admin/(dashboard)/applications/[id]/page.tsx`, `components/admin/applications/`)
  - [x] Milestone 2: Interactive Live Quoting Worksheet form and real-time grand total arithmetic (`components/admin/applications/quote-worksheet-form.tsx`, `lib/validations/quote.ts`, `app/actions/quotes.ts`)
  - [x] Milestone 3: 5-stage status pipeline controller, transition guards, and group departure seat sync (`app/actions/quotes.ts`)
  - [x] Milestone 4: Multi-channel quote dispatch (WhatsApp, Email, Printable Voucher) and Public Status Tracker (`components/admin/applications/quote-dispatch-bar.tsx`, `app/admin/(dashboard)/applications/[id]/voucher/page.tsx`, `components/public/status-tracker.tsx`)
- [x] Verify it: `/check verify admin quoting worksheet & status tracker` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))

## Slice 4: Dynamic inventory & catalog management

### 8. Dynamic inventory & catalog management · done

Build the Admin Portal CRUD modules for managing Named Hotels (Makkah and Madinah, stars, distance, room types, meal plans), Vehicles & Transport Sectors (private vs shared, passenger capacities), Ziyarat Places (Makkah and Madinah sites), Airlines & Departure Cities, Visa Pricing (short term and long term rates), Agency Settings, and Admin Users.
**Done when:** admins can create, edit, toggle visibility, and delete hotels, vehicles, sectors, ziyarat sites, airlines, departure cities, visa rates, settings, and admin staff accounts, and changes immediately reflect in the public Custom Journey Builder.
code in `app/admin/(dashboard)/hotels/`, `transport/`, `ziyarat/`, `flights/`, `visa/`, `users/`, `settings/`, `app/actions/catalog.ts`

- [x] Build it: `/develop dynamic inventory & catalog management`
- [x] Verify it: `/check verify dynamic inventory & catalog management` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))

## Slice 5: Pre-built group packages & Hajj inquiries

### 9. Pre-built group packages & Hajj inquiries · done

Build the Admin CRUD for Pre-Built Group Packages and Departure Batches (fixed dates, seat capacity, Quad/Triple/Double prices) and wire the public Pre-Built Group Packages showcase, Group Booking modal (auto incrementing seats on approval), and the dedicated Hajj Consultation Inquiry form.
**Done when:** admins can manage group packages and departure batches, and pilgrims can book seats in a pre-built group package or submit a Hajj consultation callback request.
spec [0007](docs/specs/0007-group-packages-and-hajj-inquiries.md) · code in `app/admin/(dashboard)/groups/`, `components/public/group-packages-section.tsx`, `components/public/hajj-inquiry-section.tsx`, `app/actions/groups.ts`

- [x] Design it (spec): `/architect pre-built group packages & Hajj inquiries`
- [x] Build it: `/develop pre-built group packages & Hajj inquiries`
  - [x] Milestone 1: Admin Pre-Built Group Packages CRUD and inventory management (`app/admin/(dashboard)/groups/page.tsx`, `components/admin/catalog/groups-client.tsx`, `app/actions/groups.ts`)
  - [x] Milestone 2: Admin Departure Batches scheduler and real-time occupancy monitor (`components/admin/catalog/departure-batch-dialog.tsx`)
  - [x] Milestone 3: Public Pre-Built Group Packages showcase, batch filters, and seat-validated booking modal (`components/public/group-packages-section.tsx`, `components/public/group-booking-modal.tsx`, `app/actions/groups.ts`)
  - [x] Milestone 4: Public VIP Hajj Consultation inquiry section and multi-channel intake integration (`components/public/hajj-inquiry-section.tsx`)
- [x] Verify it: `/check verify pre-built group packages & Hajj inquiries` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))

## Slice 6: Public marketing sections, CMS & contact inbox

### 10. Public marketing sections, CMS & contact inbox · done

Complete the public landing page sections (Hero Slider, Why Pilgrims Choose Us bento grid, How It Works timeline, Trust Stats, Testimonials carousel, FAQ accordion, Consultant Contact Form) backed by the Admin Website Content CMS (`/admin/content`) and Contact Messages Inbox (`/admin/messages`).
**Done when:** hero slides, testimonials, and FAQs on the public site are driven by `/admin/content`, and contact form submissions appear in `/admin/messages`.
code in `app/admin/(dashboard)/content/`, `app/admin/(dashboard)/messages/`, `components/public/`, `app/actions/cms.ts`

- [x] Build it: `/develop public marketing sections, CMS & contact inbox`
- [x] Verify it: `/check verify public marketing sections, CMS & contact inbox` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))

## Slice 7: Executive dashboard & smart insights

### 11. Executive dashboard & smart insights · done

Build the `/admin` Executive Dashboard with time range filtering (`Last 7 days`, `Last 30 days`, `Last 90 days`, `Last 12 months`, `All time`), KPI cards (Approved Revenue, Quoted Pipeline, Applications, Awaiting Action with 24h SLA overdue warning, Approval Rate, Pilgrims Approved), live Smart Insights, Recharts visualizations, Recent Applications, Upcoming Groups occupancy, and CSV export.
**Done when:** `/admin` renders live database metrics, charts, smart insights, and CSV export filtered by the selected time window.
code in `app/admin/(dashboard)/page.tsx`, `components/admin/dashboard/`

- [x] Build it: `/develop executive dashboard & smart insights`
- [x] Verify it: `/check verify executive dashboard & smart insights` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))

## Slice 8: Dynamic step by step journey wizard

### 12. Dynamic step by step journey wizard · done

Restructure the Custom Journey Builder into an in-place dynamic step by step wizard alongside the sticky Live Itinerary Summary Card so only one active step renders at a time, dynamically adapting steps to the active preset mode and toggled service pillars while preserving all rich hotel, transport, and ziyarat cards untouched.
**Done when:** the left column of the Custom Journey Builder renders a clickable dynamic stepper bar, displays only the current active step (ranging from 2 steps in Visa Only mode to 6 steps in Complete Umrah mode), supports Previous and Next step navigation with smooth scroll to top, and integrates seamlessly with the sticky Live Itinerary Summary Card and final quote submission step.
spec [0005](docs/specs/0005-custom-journey-builder-modules.md) · code in `components/planner/`

- [x] Build it: `/develop dynamic step by step journey wizard`
  - [x] Milestone 1: Wizard step state, dynamic step array derivation by active pillars/mode, and clickable top stepper progress bar (`components/planner/planner-context.tsx`, `components/planner/wizard-stepper.tsx`)
  - [x] Milestone 2: Step-isolated rendering in `CustomJourneyBuilder` (keeping Hotel, Transport, and Ziyarat cards untouched), Final Review & Lead Capture step view, and Previous/Next navigation footer (`components/planner/custom-journey-builder.tsx`, `components/planner/review-and-submit-step.tsx`, `components/planner/live-summary-card.tsx`)
  - [x] Milestone 3: Two-way chained Makkah & Madinah Check-In / Check-Out actual date pickers + nights counters in Step 1 (`CitySequenceModule`) and Hotels Step (`HotelSelectionModule`) synced with KSA Arrival & Departure dates (`components/planner/planner-context.tsx`, `components/planner/city-sequence-module.tsx`, `components/planner/hotel-selection-module.tsx`)
- [x] Verify it: `/check verify dynamic step by step journey wizard` ([verify-full-platform.md](docs/reviews/verify-full-platform.md))

## Slice 9: Real world rate matrices & dynamic catalog schema

### 13. Real world rate matrices & dynamic catalog schema · done · Beta

Expand the PostgreSQL schema, domain calculation engine, Zod validators, and seed data for transport route by vehicle rate matrices, 3 sector shared bus pricing, missing sectors (`MED_JED`, Badr, Taif, Haramain station transfers), accurate vehicle capacities, hotel sharing and room rates with seasonal validity dates and location notes, visa rates with and without Masar duration brackets plus SAR to PKR exchange rate conversion, and 4 column group packages (`Sharing`, `Quad`, `Triple`, `Double`) with airline flight seat block details, multi hotel tier options, gifted inclusions, and infant pricing.
**Done when:** all new rate tables and columns are pushed to Neon PostgreSQL, seeded from the real rate sheets, validated by 2 to 3 character IATA rules, and covered by unit tests.
code in `db/schema/`, `db/seed.ts`, `lib/domain/quote-hints.ts`, `lib/validations/catalog.ts`

- [x] Build it: `/develop real world rate matrices & dynamic catalog schema`
- [x] Verify it: `/check verify real world rate matrices & dynamic catalog schema`
- [x] Test it: `/test real world rate matrices & dynamic catalog schema` ([domain-and-validation.test.ts](tests/domain-and-validation.test.ts))

## Slice 10: Dynamic custom journey builder & shadcn calendar segmentation

### 14. Dynamic custom journey builder & shadcn calendar segmentation · done

Overhaul the Custom Journey Builder and Public Status Tracker so every value is 100% database driven with zero hardcoded fallbacks, KSA arrival and departure dates are derived automatically from the Makkah and Madinah leg dates selected with the shadcn Calendar popover component, Sacred City Sequence and entry or exit airport messages adapt accurately to active pillars and both `JED` and `MED` inbound and outbound options, transport segments generate and toggle cleanly per leg with scheduled dates, and all builder and status tracker bugs are resolved.
**Done when:** pilgrims pick their stay dates with the shadcn Calendar component without redundant KSA arrival or departure inputs, all sequence messages and airport options (`JED` and `MED` on both entry and exit) are accurate across every preset mode, transport segments can be toggled individually with valid sector codes, and group bookings and 5 stage statuses render completely in the Status Tracker.
code in `components/planner/`, `components/public/`, `app/actions/applications.ts`

- [x] Build it: `/develop dynamic custom journey builder & shadcn calendar segmentation`
- [x] Verify it: `/check verify dynamic custom journey builder & shadcn calendar segmentation`

## Slice 11: Admin portal auth, dynamic catalog CRUD & staff management

### 15. Admin portal auth, dynamic catalog CRUD & staff management · done

Fix admin authentication and role guards (`signOut`, `requireAdmin`, `requireSuperAdmin`), wire `AdminTopbar` to live session identity and live SLA overdue counts with zero static text, create staff accounts with Better Auth password credentials, add foreign key delete protection, and expose full Admin CRUD for hotel rates, transport route matrices, visa Masar brackets, and 4 column group packages.
**Done when:** admins can sign out cleanly, staff accounts created in `/admin/users` can sign in with their password, every admin route enforces server side role guards, `AdminTopbar` displays real user and SLA data, deleting referenced catalog items never crashes, and all new rate fields are editable in the Admin Portal.
code in `components/layout/`, `components/admin/catalog/`, `app/admin/(dashboard)/`, `app/actions/catalog.ts`, `app/actions/groups.ts`

- [x] Build it: `/develop admin portal auth, dynamic catalog CRUD & staff management`
- [x] Verify it: `/check verify admin portal auth, dynamic catalog CRUD & staff management`

## Slice 12: Admin quoting worksheet rate hints, seat accounting & voucher engine

### 16. Admin quoting worksheet rate hints, seat accounting & voucher engine · done

Upgrade the Admin Quoting Worksheet to calculate and display live reference rate hints from the hotel, transport, and visa rate tables, fix group departure seat double counting and release seats on cancellation or rejection, sync WhatsApp and email quote dispatch with live worksheet inputs, fix the overdue filter tab deadlock, and render complete printable vouchers for both custom journeys and group bookings.
**Done when:** the quoting worksheet shows auto calculated catalog rate hints per service pillar, group seats increment once and release on cancellation, quote dispatch uses live values, and `/admin/applications/[id]/voucher` renders cleanly with no client directive errors.
code in `app/admin/(dashboard)/applications/`, `components/admin/applications/`, `app/actions/quotes.ts`

- [x] Build it: `/develop admin quoting worksheet rate hints, seat accounting & voucher engine`
- [x] Verify it: `/check verify admin quoting worksheet rate hints, seat accounting & voucher engine`

## Slice 13: Conditional domain rules & cross module builder guards

### 17. Conditional domain rules & cross module builder guards · done

Enforce all 13 conditional domain rules across the Custom Journey Builder: show single city sequences (`Makkah Only`, `Madinah Only`) only when Visa is off (`Hotels Only` mode), make hotel `Shared Bed Category` a single per bed sharing selection while keeping `Double`, `Triple`, and `Quad` strictly for Private Rooms filtered by hotel availability, filter airlines by direct or connecting route support, restrict `Shared Transport` to eligible airport and intercity sectors with immediate vehicle state synchronization, exclude Haramain Train from the global road vehicle selector while offering a one click `Hotel <-> Train Station` transfer toggle on rail segments, group `Transport Only` sectors with minimum leg and Ziyarat site guards, and make all top bar badges and airport labels adapt to active service pillars.
**Done when:** every option, badge, vehicle, airline, room category, and sequence in the Custom Journey Builder adapts strictly to the user's active pillars and previous selections with zero invalid combinations possible.
code in `components/planner/`, `lib/domain/room-splitter.ts`, `tests/domain-and-validation.test.ts`

- [x] Build it: `/develop conditional domain rules & cross module builder guards`
- [x] Verify it: `/check verify conditional domain rules & cross module builder guards`

## Slice 14: Frictionless custom journey builder UX & copy simplification

### 18. Frictionless custom journey builder UX & copy simplification · done

Redesign the Custom Journey Builder layout and copy so any pilgrim understands the interface in a single glance: add a `Flights Only` preset, fix truncated text in `Active Service Pillars` using a spacious vertical card layout, split `Travel Window` and `Pilgrims & Room Capacity` into separate cards while removing the Masar SAR badge and `Domain Rule` footnote, update the three route descriptions (`Land in Jeddah, Umrah in Makkah, then travel to Madinah`, etc.), place a read only `Entry Airport` and `Exit Airport` summary bar above `City Stay Dates & Duration Schedule` (derived automatically from the selected route), remove repetitive `KSA Arrival`, `Chained`, and `KSA Departure` badges, and eliminate parenthetical `word (word)` labels and developer jargon across all steps.
**Done when:** `Flights Only` is available in `Journey Mode Presets`, zero text is truncated in `Active Service Pillars`, `Travel Window` and `Pilgrims & Room Capacity` render as clean separate cards without developer footnotes or Masar SAR badges, `Entry Airport` and `Exit Airport` are read only and positioned above `City Stay Dates & Duration Schedule`, and all parenthetical labels and repetitive chaining badges are removed.
code in `components/planner/`, `db/schema/applications.ts`, `lib/validations/application.ts`, `tests/domain-and-validation.test.ts`

- [x] Build it: `/develop frictionless custom journey builder UX & copy simplification`
- [x] Verify it: `/check verify frictionless custom journey builder UX & copy simplification`

## Slice 15: Flights & Route step layout redesign & interactive cards

### 19. Flights & Route step layout redesign & interactive cards · done

Restructure the `Flights & Route` step (`components/planner/flight-preferences-module.tsx`) and top stepper pills (`components/planner/wizard-stepper.tsx`) to eliminate the cramped 4 column row where dropdowns truncate (`Islamabad / Raw`, `Any Airline / Bes`) and toggle buttons overflow (`1-Stop Connecti`): add a live Outbound and Return Flight route summary bar at the top, replace cramped dropdowns and buttons with a clean 2 column layout for `Flight Type` (`Direct Flight` vs `1-Stop Flight`) and `Cabin Class` (`Economy` vs `Business`) with uniform single line button heights, provide spacious interactive `Departure City` and `Preferred Airline` selection cards so zero text is ever cut off, and make top stepper pills wrap cleanly without clipping `5 Ziyarat` or `6 Review`.
**Done when:** the `Flights & Route` step displays a live Outbound and Return flight summary bar, `Flight Type` and `Cabin Class` render in a spacious 2 column grid with single line buttons of equal height, `Departure City` and `Preferred Airline` are selectable via clean cards or full width controls with zero text truncation, and all 6 wizard step pills are visible without horizontal clipping.
code in `components/planner/flight-preferences-module.tsx`, `components/planner/wizard-stepper.tsx`, `components/planner/planner-context.tsx`

- [x] Build it: `/develop flights & route step layout redesign & interactive cards`
- [x] Verify it: `/check verify flights & route step layout redesign & interactive cards`

## Slice 16: Haramain Hotels step layout redesign & card hierarchy

### 20. Haramain Hotels step layout redesign & card hierarchy · done

Restructure the `Haramain Hotels` step (`components/planner/hotel-selection-module.tsx`, `components/planner/hotel-card.tsx`, `components/planner/room-allocator.tsx`, `components/planner/meal-plan-selector.tsx`) into a clean stacked card hierarchy: remove the redundant `Configuring Stay X: Check-In Date / Check-Out Date / Nights` date picker bar (since stay dates and nights are already configured in Step 1), promote `Room Type` and `Dining & Meal Plan` from the bottom of the page into a prominent configuration card right below the Stay Selector tabs (with zero truncated descriptions), and redesign `HotelCard` from a cramped horizontal layout into a spacious vertical card so badges, star ratings, distances, and selection buttons never overlap or clip.
**Done when:** the redundant date and nights bar is removed from the Hotels step, `Room Type` and `Dining & Meal Plan` appear near the top right below the Stay Selector tabs with full non-truncated descriptions, and `HotelCard` renders in a clean vertical layout with zero overlapping badges or clipped text.
code in `components/planner/hotel-selection-module.tsx`, `components/planner/hotel-card.tsx`, `components/planner/room-allocator.tsx`, `components/planner/meal-plan-selector.tsx`

- [x] Build it: `/develop haramain hotels step layout redesign & card hierarchy`
- [x] Verify it: `/check verify haramain hotels step layout redesign & card hierarchy`

## Slice 17: Ground Transport step layout redesign, fleet cards & mandatory itinerary legs

### 21. Ground Transport step layout redesign, fleet cards & mandatory itinerary legs · done

Restructure the `Ground Transport` step (`components/planner/transport-selection-module.tsx`, `components/planner/segment-card.tsx`, `components/planner/vehicle-capacity-pill.tsx`, `components/planner/planner-context.tsx`, `components/planner/wizard-stepper.tsx`) into a clean multi card hierarchy: remove the ability to uncheck or exclude individual route legs in itinerary mode so all required journey transfers stay active, replace the truncated vehicle dropdown with interactive Vehicle Fleet Cards showing seats, luggage capacity, and group fit at a glance, replace redundant per leg date pickers in itinerary mode with read only scheduled date badges derived from Step 1, and organize each transfer leg card into a spacious layout with zero text truncation or squished columns.
**Done when:** transfer legs cannot be unchecked or excluded in itinerary mode, pilgrims can pick their vehicle from interactive fleet cards without truncated dropdown text, redundant per leg date pickers are replaced by read only scheduled dates in itinerary mode, and all transfer leg controls and stepper labels render without clipping.
code in `components/planner/transport-selection-module.tsx`, `components/planner/segment-card.tsx`, `components/planner/vehicle-capacity-pill.tsx`, `components/planner/planner-context.tsx`, `components/planner/wizard-stepper.tsx`

- [x] Build it: `/develop ground transport step layout redesign, fleet cards & mandatory itinerary legs`
- [x] Verify it: `/check verify ground transport step layout redesign, fleet cards & mandatory itinerary legs`

## Slice 18: Sacred Ziyarat step layout redesign, city grouping & scope state sync

### 22. Sacred Ziyarat step layout redesign, city grouping & scope state sync · done

Restructure the `Sacred Ziyarat` step (`components/planner/ziyarat-selection-module.tsx`, `components/planner/planner-context.tsx`, `components/planner/live-summary-card.tsx`) into a clean multi card hierarchy: synchronize `selectedPlaceIds` whenever `ziyaratScope` changes so switching to `Makkah Only` or `Madinah Only` never leaves hidden out of scope sites counted in the summary card, replace tiny scope pills with 3 clear interactive scope selection cards (`Makkah & Madinah`, `Makkah Only`, `Madinah Only`), separate Makkah and Madinah sacred sites into dedicated city cards with per city `Select All` actions, and switch from a cramped 3 column grid with truncated descriptions to a spacious 2 column grid with full historical descriptions.
**Done when:** switching `ziyaratScope` automatically synchronizes `selectedPlaceIds` to match the active cities, Makkah and Madinah sacred sites render in separate grouped city cards with a spacious 2 column layout and zero truncated descriptions, and the Live Summary Card reflects the exact active site count.
code in `components/planner/ziyarat-selection-module.tsx`, `components/planner/planner-context.tsx`, `components/planner/live-summary-card.tsx`

- [x] Build it: `/develop sacred ziyarat step layout redesign, city grouping & scope state sync`
- [x] Verify it: `/check verify sacred ziyarat step layout redesign, city grouping & scope state sync`

## Slice 19: Review & Submit step layout redesign, itemized leg verification & formatted dates

### 23. Review & Submit step layout redesign, itemized leg verification & formatted dates · done

Restructure the `Review & Submit` step (`components/planner/review-and-submit-step.tsx`, `components/planner/live-summary-card.tsx`, `components/planner/lead-capture-dialog.tsx`) into a clean multi card hierarchy: replace raw ISO date strings (`2026-10-19`) and raw enum codes (`BOTH`, `MAKKAH_ONLY`, `private • room_only`) with human readable formatted dates (`19 Oct 2026`), room allocation labels, and meal plan titles, display the actual enabled Ground Transport legs (with vehicle, service mode, and pickup time) and selected Ziyarat landmarks per city, include `citySequence`, `entryAirport`, and `exitAirport` in the submission payload whenever `hasCityLegs` is true, and align the Lead Pilgrim Contact Form with the selected departure city.
**Done when:** all dates, room splits, meal plans, transport legs, and ziyarat scopes on the Review & Submit step render in clean human readable format with zero raw ISO dates or enum strings, enabled transport legs and ziyarat counts match the active configuration, and the submission payload includes all active route fields.
code in `components/planner/review-and-submit-step.tsx`, `components/planner/live-summary-card.tsx`, `components/planner/lead-capture-dialog.tsx`

- [x] Build it: `/develop review & submit step layout redesign, itemized leg verification & formatted dates`
- [x] Verify it: `/check verify review & submit step layout redesign, itemized leg verification & formatted dates`

## Slice 20: Deep removal of children count, full width pilgrims bar, bottom travel window & explicit airport route copy

### 24. Deep removal of children count, full width pilgrims bar, bottom travel window & explicit airport route copy · done

Rename `Custom Mix` to `Custom Package` in `Journey Mode Presets` and `Return Flights` to `Flights` in `Active Service Pillars`, remove `Children` (`childrenCount`) deeply from the PostgreSQL schema, domain models, Zod validators, Server Actions, seed script, admin portal, and public UI so only `Adults` and `Infants` exist, make `Pilgrims & Room Capacity` a full width 2 column card (`Adults` and `Infants`), move the derived `Travel Window` summary bar beneath `City Stay Dates & Duration Schedule` inside `Sacred City Sequence & Stay Schedule`, and update the route descriptions to explicitly state both the arrival airport and return flight airport to Pakistan.
**Done when:** `childrenCount` is removed from the database schema, Neon database, validators, actions, and all UI components, `Custom Package` and `Flights` labels are updated, `Pilgrims & Room Capacity` renders full width with `Adults` and `Infants`, `Travel Window` renders beneath `City Stay Dates & Duration Schedule` when city stays are active, and all route descriptions explicitly state the entry airport and return airport to Pakistan.
code in `db/schema/applications.ts`, `db/seed.ts`, `lib/validations/application.ts`, `app/actions/`, `components/planner/`, `components/public/`, `app/admin/`

- [x] Build it: `/develop deep removal of children count, full width pilgrims bar, bottom travel window & explicit airport route copy`
- [x] Verify it: `/check verify deep removal of children count, full width pilgrims bar, bottom travel window & explicit airport route copy`

## Slice 21: Makkah to Madinah to Jeddah route sequence

### 25. Makkah to Madinah to Jeddah route sequence · done

Add the `makkah_madinah_jeddah` (`Makkah → Madinah → Jeddah`) route sequence end to end across the PostgreSQL `city_sequence` enum, `chainItineraryDates` domain helper, Zod validators, Server Actions, Planner Context, public builder (`lg:grid-cols-3` so the 4th route wraps onto the second row), Status Tracker, and Admin Dossier: pilgrims land at Jeddah Airport, stay in Makkah Hotel (Stay 1), travel to Madinah Hotel (Stay 2), and go directly from Madinah Hotel to Jeddah Airport (`MED_JED`) for their return flight to Pakistan without a second Makkah hotel stay.
**Done when:** `makkah_madinah_jeddah` is added to the PostgreSQL enum and pushed to Neon, `CitySequenceModule` renders all 4 Umrah routes in the 3 column grid (`lg:grid-cols-3`), selecting `Makkah → Madinah → Jeddah` sets Entry Airport to `Jeddah Airport`, Exit Airport to `Jeddah Airport`, creates 2 hotel stays (`Makkah` and `Madinah`), and generates the 3 transport legs (`JED_MAK`, `MAK_MED`, `MED_JED`).
code in `db/schema/`, `lib/domain/date-chaining.ts`, `lib/validations/application.ts`, `components/planner/`, `components/public/`, `components/admin/`

- [x] Build it: `/develop makkah to madinah to jeddah route sequence`
- [x] Verify it: `/check verify makkah to madinah to jeddah route sequence`

## Slice 22: Deep removal of dining & meal plans across database, backend, admin & public UI

### 26. Deep removal of dining & meal plans across database, backend, admin & public UI · done

Completely remove all hotel dining and meal plan features across the PostgreSQL database (`offersDining`, `availableMealPlans`, `mealPlanPriceSar` on `hotels`; `mealPlan` on `application_hotel_stays`; `mealPlanEnum`), seed script, domain rate hint calculator, Zod validators, Server Actions, Public Custom Journey Builder (removing `meal-plan-selector.tsx` and updating `hotel-selection-module.tsx`, `hotel-card.tsx`, `planner-context.tsx`, `live-summary-card.tsx`, `review-and-submit-step.tsx`), Public Status Tracker, and Admin Portal (`hotels-client.tsx`, `application-dossier.tsx`, `voucher/page.tsx`).
**Done when:** all dining and meal plan columns and enums are dropped from Neon PostgreSQL and removed from Drizzle schema, seed data, validators, rate hints, server actions, public components, admin portal, and tests, with zero references remaining.
code in `db/schema/`, `db/seed.ts`, `lib/domain/quote-hints.ts`, `lib/validations/`, `app/actions/`, `components/planner/`, `components/public/`, `components/admin/`, `app/admin/`

- [x] Build it: `/develop deep removal of dining & meal plans across database, backend, admin & public UI`
- [x] Verify it: `/check verify deep removal of dining & meal plans across database, backend, admin & public UI`

## Slice 23: Restore children passenger count across database, domain, admin & public UI

### 27. Restore children passenger count across database, domain, admin & public UI · done

Restore the `Children` (`children` / `childrenCount`, ages 2 to 11 years) passenger counter across the Neon PostgreSQL `applications` schema, seed data, domain helpers, Zod validation contracts, Server Actions, Public Custom Journey Builder (`Pilgrims & Room Capacity` 3 column grid with `Adults`, `Children`, and `Infants`), Group Booking modal, Hajj Inquiry form, Status Tracker, Admin Applications Dossier, and Printable Voucher, where `bedAndSeatCount = adults + children` and `totalPassportCount = adults + children + infants`.
**Done when:** `children` is restored in the Neon PostgreSQL `applications` table, Drizzle schema, seed data, validators, server actions, and all public and admin components, with `Adults + Children` counting toward hotel beds and vehicle seats and `Adults + Children + Infants` counting toward total passports.
code in `db/schema/applications.ts`, `db/seed.ts`, `lib/validations/application.ts`, `app/actions/`, `components/planner/`, `components/public/`, `components/admin/`, `app/admin/`

- [x] Build it: `/develop restore children passenger count across database, domain, admin & public UI`
- [x] Verify it: `/check verify restore children passenger count across database, domain, admin & public UI`

## Slice 24: Production deployment readiness, security hardening & full stack bug fixes

### 28. Production deployment readiness, security hardening & full stack bug fixes · done · Beta

Resolve all 31 issues identified in the independent deployment readiness code review (`docs/reviews/review-deployment-readiness.md`) across infrastructure, Next.js 16 configuration, authentication, Neon PostgreSQL schema constraints, domain calculators, Public Custom Journey Builder, and Admin Portal CRUD & Quoting CRM.
**Done when:** all 31 issues in `docs/reviews/review-deployment-readiness.md` are fixed, `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` pass with zero errors, and Docker / Nginx production artifacts (`Dockerfile`, `.dockerignore`, `.env.example`, `drizzle/` SQL migrations) are in place.
code in `tsconfig.json`, `next.config.ts`, `lib/`, `db/`, `app/`, `components/`, `nginx/`

- [x] Build it: `/develop production deployment readiness, security hardening & full stack bug fixes`
- [x] Verify it: `/check verify production deployment readiness, security hardening & full stack bug fixes`
- [x] Test it: `/test production deployment readiness, security hardening & full stack bug fixes`

## Slice 25: Official contact details, demo UI removal, database cleanup & Hajj 2027 package guide

### 29. Official contact details, demo UI removal, database cleanup & Hajj 2027 package guide · done

Remove all demo and test UI (`One-Click Demo Access` on `/admin/login` and `Quick Test Samples` on the Status Tracker), purge seeded sample applications (`ART-2026-8812`, `ART-2026-4521`, `ART-2026-1930`) and sample contact messages from Neon PostgreSQL and `db/seed.ts`, remove fake registration numbers (`#4082`, `IATA # 27-2-1234-5`, `NTN: 7824192-3`) in favor of official branding (`Hajj • Umrah • Flights • Hotels • Tours` and `Where Purpose Meets Excellence`), update all agency contact details (`03274029701`, `03190462638`, `alramlahtravels@gmail.com`, `House no 38, Street 1, Sector C, Askari 10, Airport Road, Lahore Cantt`) across the database, vouchers, and UI, and upgrade `#hajj-inquiry` with the complete Hajj 2027 Package Guide (Maktab A, B, C tabs, all 10 packages with Quad/Triple/Double PKR rates, Qurbani & Train additional charges, 6 required documents, and 3 step booking roadmap).
**Done when:** zero demo buttons, sample test pills, fake license numbers, or old phone/address strings remain in the database or codebase, the Admin CRM is clean of sample applications, and the Hajj 2027 Package Guide displays all 10 packages, requirements, and contact numbers from the official brochure.
code in `db/`, `lib/validations/catalog.ts`, `app/`, `components/`

- [x] Build it: `/develop official contact details, demo UI removal, database cleanup & Hajj 2027 package guide`
- [x] Verify it: `/check verify official contact details, demo UI removal, database cleanup & Hajj 2027 package guide`

## Slice 26: B2B supplier wrapping, 4K post studio, multi-channel distribution, 14-day outreach CRM & restored hotel meal plans

### 30. B2B supplier wrapping, 4K post studio, multi-channel distribution, 14-day outreach CRM & restored hotel meal plans · done · Beta

Build the unified B2B Supplier Package Wrapping, 4K Post Studio, Multi-Channel Distribution Matrix, and 14-Day Cooldown Personal Outreach CRM directly inside the Next.js 16 + Drizzle ORM Command Center (`/admin/supplier-flyers`, `/admin/post-lookup`, `/admin/distribution`, `/admin/outreach`), unpack and expand the 3 Agent Skills (`umrah-quotation-pdf`, `umrah-package-posters`, and new `umrah-single-package-poster`), integrate Cloudflare R2 object storage with local disk fallback (`lib/storage/r2.ts`) and Headless Chromium DevTools Protocol 4K rendering (`lib/posters/`), clone open-source marketing reference repositories (`services/postiz-app`, `services/wacrm`, `services/posthive`) with TypeScript service bridges, restore configurable Hotel Meal Plans (`Room Only`, `Breakfast`, `Half Board`, `Full Board`) across the database, Custom Journey Builder, and Admin Quote Worksheet, and add Zahoor Travels custom quotation attribution with 1-click 3-Page Luxury Quotation PDF generation.
**Done when:** all 3 skills are unpacked and documented, all new Drizzle tables (`suppliers`, `supplier_flyers`, `supplier_flyer_packages`, `post_assets`, `marketing_channels`, `daily_post_distributions`, `outreach_contacts`, `outreach_logs`) and restored hotel meal plan columns are pushed to Neon PostgreSQL and seeded with Ammaar, Upsky Travels, Zahoor Travels, 36 marketing channels, and 14-day outreach contacts, 4K Single-Package Spotlight Posters (`3240x4560`) and Multi-Package Sheets render via Headless Chromium, and `typecheck`, `lint`, `test`, and `build` pass with zero errors.
code in `db/schema/suppliers-and-marketing.ts`, `lib/storage/r2.ts`, `lib/domain/marketing-ops.ts`, `lib/posters/`, `lib/bridges/`, `app/actions/marketing-ops.ts`, `app/admin/(dashboard)/supplier-flyers/`, `post-lookup/`, `distribution/`, `outreach/`

- [x] Build it: `/develop B2B supplier wrapping, 4K post studio, multi-channel distribution, 14-day outreach CRM & restored hotel meal plans`
- [x] Verify it: `/check verify B2B supplier wrapping, 4K post studio, multi-channel distribution, 14-day outreach CRM & restored hotel meal plans`
- [x] Test it: `/test B2B supplier wrapping, 4K post studio, multi-channel distribution, 14-day outreach CRM & restored hotel meal plans` ([marketing-and-suppliers.test.ts](tests/marketing-and-suppliers.test.ts))

## Slice 27: Multimodal BYO-poster studio, presigned R2, sharp normalizer & Oracle Gotenberg

### 31. Multimodal BYO-poster studio, presigned R2, sharp normalizer & Oracle Gotenberg · done · Beta

Enable direct browser-to-Cloudflare R2 presigned uploads, `sharp` 1080x1520 JPEG social normalization for TikTok/Instagram compliance, Oracle Cloud Always Free Gotenberg rendering (`scripts/oracle-gotenberg/` + `lib/posters/gotenberg.ts`), and Vercel AI SDK multimodal package extraction (`OpenRouter` + `Gemini` + Zod `Output.object()`) supporting both finished 4K Gemini Ultra posters and raw supplier flyers/PDFs/text, plus accurate ISO batch date parsing on website publish.
**Done when:** spec `0008` is captured, presigned uploads + `sharp` normalizer + Gotenberg client + multimodal Zod extractor are built, and unit tests pass.
spec [0008](docs/specs/0008-multimodal-studio-r2-and-gotenberg.md) · code in `lib/storage/r2.ts`, `lib/posters/`, `lib/ai/extract-packages.ts`, `app/api/uploads/presign/route.ts`, `scripts/oracle-gotenberg/`

- [x] Design it (spec): `/architect multimodal BYO-poster studio, presigned R2, sharp normalizer & Oracle Gotenberg`
- [x] Build it: `/develop multimodal BYO-poster studio, presigned R2, sharp normalizer & Oracle Gotenberg`
- [x] Verify it: `/check verify multimodal BYO-poster studio, presigned R2, sharp normalizer & Oracle Gotenberg` ([verify-enterprise-multimodal-wacrm-postiz.md](docs/reviews/verify-enterprise-multimodal-wacrm-postiz.md))
- [x] Test it: `/test multimodal BYO-poster studio, presigned R2, sharp normalizer & Oracle Gotenberg` ([multimodal-and-gotenberg.test.ts](tests/multimodal-and-gotenberg.test.ts))

## Slice 28: Native wacrm WhatsApp Cloud API, encryption, HMAC webhooks, inbox & broadcasts

### 32. Native wacrm WhatsApp Cloud API, encryption, HMAC webhooks, inbox & broadcasts · done · Beta

Port `ArnasDon/wacrm` Official Meta WhatsApp Cloud API v21.0 engine natively into `web/` on Drizzle ORM + Neon PostgreSQL: AES-256-GCM token encryption, constant-time `x-hub-signature-256` HMAC webhook verification, inbound message & receipt ingestion, automatic 14-day outreach cooldown unlock on reply, `ART-...` Post Ref auto-detection, quick replies, 3-page PDF sending, and Meta template broadcasts.
**Done when:** spec `0009` is captured, `db/schema/whatsapp-crm.ts`, `lib/whatsapp/*`, `/api/webhooks/whatsapp`, and `app/actions/whatsapp-crm.ts` compile and pass security & detector tests.
spec [0009](docs/specs/0009-native-wacrm-whatsapp-cloud-crm.md) · code in `db/schema/whatsapp-crm.ts`, `lib/whatsapp/`, `app/api/webhooks/whatsapp/`, `app/actions/whatsapp-crm.ts`

- [x] Design it (spec): `/architect native wacrm WhatsApp Cloud API, encryption, HMAC webhooks, inbox & broadcasts`
- [x] Build it: `/develop native wacrm WhatsApp Cloud API, encryption, HMAC webhooks, inbox & broadcasts`
- [x] Verify it: `/check verify native wacrm WhatsApp Cloud API, encryption, HMAC webhooks, inbox & broadcasts` ([verify-enterprise-multimodal-wacrm-postiz.md](docs/reviews/verify-enterprise-multimodal-wacrm-postiz.md))
- [x] Test it: `/test native wacrm WhatsApp Cloud API, encryption, HMAC webhooks, inbox & broadcasts` ([whatsapp-security-and-detector.test.ts](tests/whatsapp-security-and-detector.test.ts))

## Slice 29: Native Postiz Core 5 social providers & Trigger.dev Cloud durable workers

### 33. Native Postiz Core 5 social providers & Trigger.dev Cloud durable workers · done · Beta

Port `postiz-app` Core 5 OAuth + publishing specifications (`instagram`, `facebook`, `tiktok`, `youtube`, `gmb` Google Business Profile) natively into `web/lib/social/` + Drizzle ORM, and wire `Trigger.dev Cloud` (`trigger.config.ts` & `trigger/*`) for background multimodal extraction, scheduled multi-channel publishing (with 2-step Spotlight -> Sheet delays), paced WhatsApp broadcasts, and Gotenberg PDF rendering.
**Done when:** spec `0010` is captured, `db/schema/social-scheduler.ts`, `lib/social/*`, OAuth routes, Server Actions, and Trigger.dev tasks compile cleanly and pass validation tests.
spec [0010](docs/specs/0010-native-postiz-social-and-trigger-cloud.md) · code in `db/schema/social-scheduler.ts`, `lib/social/`, `app/api/oauth/social/`, `app/actions/social-scheduler.ts`, `trigger.config.ts`, `trigger/`

- [x] Design it (spec): `/architect native Postiz Core 5 social providers & Trigger.dev Cloud durable workers`
- [x] Build it: `/develop native Postiz Core 5 social providers & Trigger.dev Cloud durable workers`
- [x] Verify it: `/check verify native Postiz Core 5 social providers & Trigger.dev Cloud durable workers` ([verify-enterprise-multimodal-wacrm-postiz.md](docs/reviews/verify-enterprise-multimodal-wacrm-postiz.md))
- [x] Test it: `/test native Postiz Core 5 social providers & Trigger.dev Cloud durable workers` ([social-providers-validation.test.ts](tests/social-providers-validation.test.ts))

## Slice 30: 4-Hub Admin reorganization (/studio, /campaigns, /desk, /catalog) & Kanban desk

### 34. 4-Hub Admin reorganization (/studio, /campaigns, /desk, /catalog) & Kanban desk · done · Beta

Consolidate the 15 scattered `/admin` pages into 4 unified daily hubs (`/admin/studio`, `/admin/campaigns`, `/admin/desk`, `/admin/catalog` + enhanced `/admin/settings` OAuth & WABA connections), add `@dnd-kit` Kanban pipeline for Applications, add a global `Cmd+K` Post Reverse-Lookup command palette in the Admin Topbar, and preserve clean redirects on legacy `/admin/*` URLs.
**Done when:** spec `0011` is captured, all 4 hubs, `Cmd+K` lookup, Kanban board, and redirects render cleanly in the single Haramain Emerald/Ivory/Gold luxury theme, and `typecheck`, `lint`, `test`, and `build` pass with zero errors.
spec [0011](docs/specs/0011-four-hub-admin-ia-and-kanban-desk.md) · code in `app/admin/(dashboard)/studio/`, `campaigns/`, `desk/`, `catalog/`, `settings/`, `components/admin/`, `components/layout/`

- [x] Design it (spec): `/architect 4-Hub Admin reorganization (/studio, /campaigns, /desk, /catalog) & Kanban desk`
- [x] Build it: `/develop 4-Hub Admin reorganization (/studio, /campaigns, /desk, /catalog) & Kanban desk`
- [x] Verify it: `/check verify 4-Hub Admin reorganization (/studio, /campaigns, /desk, /catalog) & Kanban desk` ([verify-enterprise-multimodal-wacrm-postiz.md](docs/reviews/verify-enterprise-multimodal-wacrm-postiz.md))
- [x] Test it: `/test 4-Hub Admin reorganization (/studio, /campaigns, /desk, /catalog) & Kanban desk` ([verify-enterprise-multimodal-wacrm-postiz.md](docs/reviews/verify-enterprise-multimodal-wacrm-postiz.md))

## Slice 31: Trigger.dev v4 hardening, queues, schedules & realtime React hooks

### 35. Trigger.dev v4 hardening, queues, schedules & realtime React hooks · done · Beta

Upgrade all durable workers in `trigger/*.task.ts` from raw `task()` to `schemaTask()` with Zod validation and `AbortTaskRunError` non-retryable error discrimination, introduce dedicated concurrency queues (`gotenbergQueue`, `whatsappBroadcastQueue`, `socialPublishQueue`), replace sequential `for...of` trigger loops with `batchTrigger` / `batchTriggerAndWait`, instrument runs with `metadata.set()` + `@trigger.dev/react-hooks` (`useRealtimeRun`) for live progress bars in `/admin/studio` and `/admin/campaigns` via scoped public tokens, and add declarative `schedules.task()` crons for proactive social token refresh and 24-hour SLA quote monitoring.
**Done when:** spec `0012` is captured, `trigger/queues.ts`, `trigger/schedules.task.ts`, `trigger/*.task.ts`, `app/actions/trigger-realtime.ts`, and realtime Studio/Campaign UI hooks compile cleanly and pass unit tests.
spec [0012](docs/specs/0012-trigger-v4-hardening-queues-and-realtime-hooks.md) · code in `trigger/`, `app/actions/trigger-realtime.ts`, `components/admin/studio/`, `components/admin/campaigns/`

- [x] Design it (spec): `/architect Trigger.dev v4 hardening, queues, schedules & realtime React hooks`
- [x] Build it: `/develop Trigger.dev v4 hardening, queues, schedules & realtime React hooks`
  - [x] Milestone 1: Shared concurrency queues, `AbortTaskRunError` discrimination, `metadata.set()` helpers & `schemaTask` hardening (`trigger/queues.ts`, `trigger/errors.ts`, `trigger/metadata.ts`, `trigger/*.task.ts`)
  - [x] Milestone 2: Declarative cron schedules (`proactive-social-token-refresh` & `sla-overdue-quote-monitor` in `trigger/schedules.task.ts`)
  - [x] Milestone 3: Scoped public token Server Actions & `batchTrigger` fan-out (`app/actions/trigger-realtime.ts`, `app/actions/social-scheduler.ts`)
  - [x] Milestone 4: Realtime React hooks (`useRealtimeRun`) in `/admin/studio` and `/admin/campaigns` (`components/admin/studio/*`, `components/admin/campaigns/*`)
- [x] Verify it: `/check verify Trigger.dev v4 hardening, queues, schedules & realtime React hooks` ([verify-phase2-trigger-wacrm-postiz-copilot.md](docs/reviews/verify-phase2-trigger-wacrm-postiz-copilot.md))
- [x] Test it: `/test Trigger.dev v4 hardening, queues, schedules & realtime React hooks` ([trigger-v4-and-schedules.test.ts](tests/trigger-v4-and-schedules.test.ts))

## Slice 32: WaCRM Phase 2: inbound media R2 pipeline, instant ART-... auto-responder bot, interactive messages & template sync

### 36. WaCRM Phase 2: inbound media R2 pipeline, instant ART-... auto-responder bot, interactive messages & template sync · done · Beta

Complete the `ArnasDon/wacrm` Phase 2 feature set in `lib/whatsapp/*` and `/api/webhooks/whatsapp`: automatically download inbound pilgrim media (`image`, `document`, `audio`, `video` via `GET /{media-id}`) into Cloudflare R2 for permanent viewing in `/admin/desk?tab=inbox`, add a 3-second `ART-...` auto-responder bot that replies with the matching package's hotel/rate breakdown + 3-page PDF + interactive quick-reply buttons, implement `markMessageAsRead` blue-tick receipts and emoji reactions, add interactive reply buttons (`<=3`) and list menus (`<=10`), and support Meta template creation/deletion plus `message_template_status_update` webhook sync.
**Done when:** spec `0013` is captured, inbound media mirrors to R2, `ART-...` auto-replies and interactive messages work end to end, and security/bot tests pass.
spec [0013](docs/specs/0013-wacrm-phase2-media-bot-interactive-and-templates.md) · code in `db/schema/whatsapp-crm.ts`, `lib/whatsapp/`, `trigger/mirror-whatsapp-media.task.ts`, `app/api/webhooks/whatsapp/`, `app/actions/whatsapp-crm.ts`, `components/admin/hubs/desk-hub-client.tsx`

- [x] Design it (spec): `/architect WaCRM Phase 2: inbound media R2 pipeline, instant ART-... auto-responder bot, interactive messages & template sync`
- [x] Build it: `/develop WaCRM Phase 2: inbound media R2 pipeline, instant ART-... auto-responder bot, interactive messages & template sync`
  - [x] Milestone 1: Schema extensions, validation contracts & Meta Graph API v21.0 Phase 2 client (`db/schema/whatsapp-crm.ts`, `lib/validations/whatsapp-crm.ts`, `lib/whatsapp/meta-api.ts`)
  - [x] Milestone 2: Inbound media R2 mirror pipeline & instant 3-second `ART-...` auto-responder bot (`lib/whatsapp/media-mirror.ts`, `trigger/mirror-whatsapp-media.task.ts`, `lib/whatsapp/auto-responder.ts`)
  - [x] Milestone 3: Webhook route upgrade & WhatsApp CRM Server Actions (`app/api/webhooks/whatsapp/route.ts`, `app/actions/whatsapp-crm.ts`)
  - [x] Milestone 4: `/admin/desk?tab=inbox` UI integration for media preview, interactive composer, blue ticks & bot toggle (`components/admin/hubs/desk-hub-client.tsx`)
- [x] Verify it: `/check verify WaCRM Phase 2: inbound media R2 pipeline, instant ART-... auto-responder bot, interactive messages & template sync` ([verify-phase2-trigger-wacrm-postiz-copilot.md](docs/reviews/verify-phase2-trigger-wacrm-postiz-copilot.md))
- [x] Test it: `/test WaCRM Phase 2: inbound media R2 pipeline, instant ART-... auto-responder bot, interactive messages & template sync` ([whatsapp-phase2-bot-and-media.test.ts](tests/whatsapp-phase2-bot-and-media.test.ts))

## Slice 33: Postiz Phase 2: multi-page OAuth selector, proactive token refresh, Reels/Stories upload, first-comment plug & analytics

### 37. Postiz Phase 2: multi-page OAuth selector, proactive token refresh, Reels/Stories upload, first-comment plug & analytics · done · Beta

Complete the `postiz-app` Phase 2 social publishing engine in `lib/social/*` and `/api/oauth/social/*`: replace hardcoded `pages[0]` / `locations[0]` selection with a Multi-Account/Page/Location Picker modal in `/admin/settings`, add proactive token refresh (`lib/social/token-refresh.ts`) before OAuth expiry, implement Facebook Reels/Stories 3-phase chunked upload and Instagram `resolveReleaseId` timeout recovery, add automatic First-Comment `ART-...` WhatsApp CTA plugs on Instagram/Facebook/YouTube, and add Core 5 post analytics sync (`lib/social/analytics.ts`) in `/admin/campaigns`.
**Done when:** spec `0014` is captured, multi-page OAuth selection, proactive refresh, Reels/Stories upload, First-Comment auto-plug, and analytics sync compile and pass unit tests.
spec [0014](docs/specs/0014-postiz-phase2-oauth-selector-reels-comments-analytics.md) · code in `db/schema/social-scheduler.ts`, `lib/social/`, `app/api/oauth/social/`, `app/actions/social-scheduler.ts`, `components/admin/hubs/campaigns-hub-client.tsx`, `components/admin/hubs/connections-settings-client.tsx`

- [x] Design it (spec): `/architect Postiz Phase 2: multi-page OAuth selector, proactive token refresh, Reels/Stories upload, first-comment plug & analytics`
- [x] Build it: `/develop Postiz Phase 2: multi-page OAuth selector, proactive token refresh, Reels/Stories upload, first-comment plug & analytics`
  - [x] Milestone 1: Drizzle schema extensions, validation schemas & core types (`db/schema/social-scheduler.ts`, `lib/social/types.ts`, `lib/validations/social-scheduler.ts`)
  - [x] Milestone 2: Multi-account OAuth discovery, Facebook 3-phase Reels/Stories, IG `resolveReleaseId` & First-Comment adapters (`lib/social/providers/*.ts`, `lib/social/first-comment.ts`)
  - [x] Milestone 3: Proactive token refresh engine, Core 5 analytics sync & OAuth/Scheduler Server Actions (`lib/social/token-refresh.ts`, `lib/social/analytics.ts`, `app/api/oauth/social/[provider]/callback/route.ts`, `app/actions/social-scheduler.ts`)
  - [x] Milestone 4: Admin Campaigns & Settings UI upgrades (`components/admin/hubs/connections-settings-client.tsx`, `components/admin/hubs/campaigns-hub-client.tsx`)
- [x] Verify it: `/check verify Postiz Phase 2: multi-page OAuth selector, proactive token refresh, Reels/Stories upload, first-comment plug & analytics` ([verify-phase2-trigger-wacrm-postiz-copilot.md](docs/reviews/verify-phase2-trigger-wacrm-postiz-copilot.md))
- [x] Test it: `/test Postiz Phase 2: multi-page OAuth selector, proactive token refresh, Reels/Stories upload, first-comment plug & analytics` ([social-phase2-reels-and-comments.test.ts](tests/social-phase2-reels-and-comments.test.ts))

## Slice 34: Durable AI quoting copilot & WhatsApp concierge agent

### 38. Durable AI quoting copilot & WhatsApp concierge agent · done · Beta

Build a durable AI Quoting Copilot & Concierge (`lib/ai/quoting-copilot.ts` + `trigger/quoting-copilot.task.ts`) powered by Vercel AI SDK (`OpenRouter` / `Gemini` + Zod `Output.object()`) and Drizzle ORM read-only tools (`lookupPostCodeTool`, `calculateCustomQuoteHintsTool`, `checkBatchAvailabilityTool`), providing one-click AI draft replies and itemized SAR/PKR quote worksheet pre-fill in `/admin/desk` and `/admin/applications/[id]` with strict human-in-the-loop staff approval.
**Done when:** spec `0015` is captured, `lib/ai/quoting-copilot.ts`, `trigger/quoting-copilot.task.ts`, Server Actions, and `/admin/desk` AI Copilot UI compile cleanly and pass unit tests.
spec [0015](docs/specs/0015-durable-ai-quoting-copilot-and-whatsapp-concierge.md) · code in `lib/ai/quoting-copilot.ts`, `trigger/quoting-copilot.task.ts`, `app/actions/quoting-copilot.ts`, `components/admin/hubs/desk-hub-client.tsx`, `components/admin/applications/quote-worksheet-form.tsx`

- [x] Design it (spec): `/architect Durable AI quoting copilot & WhatsApp concierge agent`
- [x] Build it: `/develop Durable AI quoting copilot & WhatsApp concierge agent`
  - [x] Milestone 1: Read-only Drizzle domain tools & structured AI Quoting Copilot engine (`lib/ai/quoting-copilot.ts`)
  - [x] Milestone 2: Durable Trigger.dev v4 task & authenticated Server Actions (`trigger/quoting-copilot.task.ts`, `app/actions/quoting-copilot.ts`)
  - [x] Milestone 3: Desk Inbox Concierge UI & Quote Worksheet pre-fill integration (`components/admin/hubs/desk-hub-client.tsx`, `components/admin/applications/quote-worksheet-form.tsx`)
  - [x] Milestone 4: Verification & unit test suite (`tests/ai-quoting-copilot.test.ts`)
- [x] Verify it: `/check verify Durable AI quoting copilot & WhatsApp concierge agent` ([verify-phase2-trigger-wacrm-postiz-copilot.md](docs/reviews/verify-phase2-trigger-wacrm-postiz-copilot.md))
- [x] Test it: `/test Durable AI quoting copilot & WhatsApp concierge agent` ([ai-quoting-copilot.test.ts](tests/ai-quoting-copilot.test.ts))

## Slice 35: Postiz Core 5 interactive platform post previewer & analytics dashboard

### 39. Postiz Core 5 interactive platform post previewer & analytics dashboard · done · Beta

Build the interactive Core 5 Platform Device Post Previewer (`components/admin/campaigns/social-platform-preview.tsx`) and Cross-Channel Analytics Dashboard in `/admin/campaigns?tab=social`, rendering realistic switchable device mockups for **Instagram** (`FEED` 4:5 carousel/card, `REEL` 9:16 vertical overlay, `STORY` 9:16 frame, plus pinned First-Comment `ART-...` preview), **Facebook Page** (`FEED`, `REEL`, `STORY` + First Comment), **TikTok** (9:16 mobile overlay with right-side engagement rail & scrolling caption), **YouTube Shorts** (9:16 Shorts player with Subscribe CTA & pinned comment), and **Google Business Profile** (Google Search local update card with `Book` / `Learn More` WhatsApp CTA button), plus a top-level Core 5 Analytics KPI summary & per-platform breakdown drawer.
**Done when:** spec `0016` is captured, the 5-platform interactive device previewer and analytics breakdown drawer are wired into `/admin/campaigns?tab=social`, and unit tests pass.
spec [0016](docs/specs/0016-postiz-core5-interactive-previewer-and-analytics-dashboard.md) · code in `lib/social/preview-formatter.ts`, `lib/social/analytics.ts`, `app/actions/social-scheduler.ts`, `components/admin/campaigns/social-platform-preview.tsx`, `components/admin/hubs/campaigns-hub-client.tsx`

- [x] Design it (spec): `/architect Postiz Core 5 interactive platform post previewer & analytics dashboard`
- [x] Build it: `/develop Postiz Core 5 interactive platform post previewer & analytics dashboard`
  - [x] Milestone 1: Pure Core 5 preview formatter & analytics rollup helpers (`lib/social/preview-formatter.ts`, `lib/social/analytics.ts`, `app/actions/social-scheduler.ts`)
  - [x] Milestone 2: Interactive Core 5 device post previewer & Campaign Hub analytics dashboard (`components/admin/campaigns/social-platform-preview.tsx`, `components/admin/hubs/campaigns-hub-client.tsx`)
  - [x] Milestone 3: Unit test suite & verification (`tests/social-preview-and-analytics.test.ts`)
- [x] Verify it: `/check verify Postiz Core 5 interactive platform post previewer & analytics dashboard` ([verify-phase2-trigger-wacrm-postiz-copilot.md](docs/reviews/verify-phase2-trigger-wacrm-postiz-copilot.md))
- [x] Test it: `/test Postiz Core 5 interactive platform post previewer & analytics dashboard` ([social-preview-and-analytics.test.ts](tests/social-preview-and-analytics.test.ts))

## Slice 36: WaCRM custom keyword auto-reply rules engine, greeting setup & quick-reply manager

### 40. WaCRM custom keyword auto-reply rules engine, greeting setup & quick-reply manager · done · Beta

Port the complete `ArnasDon/wacrm` Auto-Replies & Quick-Reply Management studio into `db/schema/whatsapp-crm.ts`, `lib/whatsapp/auto-responder.ts`, `app/actions/whatsapp-crm.ts`, and `/admin/desk?tab=inbox`: add custom keyword/intent auto-reply rules (`EXACT`, `CONTAINS`, `STARTS_WITH`, `REGEX` matching on keywords like `location`, `address`, `hajj`, `documents`, `bank` with text, document/image media, or interactive button responses and per-rule cooldowns), configurable Welcome / Out-of-Office Greeting messages, configurable `ART-...` bot cooldown minutes, and a full CRUD manager modal in `/admin/desk?tab=inbox` for both Auto-Reply Rules and `/shortcut` Quick Replies.
**Done when:** spec `0017` is captured, `whatsappAutoReplyRules` schema + keyword matcher + CRUD Server Actions + Auto-Replies Setup Studio UI in `/admin/desk?tab=inbox` compile cleanly and pass unit tests.
spec [0017](docs/specs/0017-wacrm-auto-reply-rules-greeting-and-quick-reply-manager.md) · code in `db/schema/whatsapp-crm.ts`, `lib/validations/whatsapp-crm.ts`, `lib/whatsapp/auto-responder.ts`, `app/api/webhooks/whatsapp/route.ts`, `app/actions/whatsapp-crm.ts`, `components/admin/desk/whatsapp-auto-reply-studio.tsx`, `components/admin/hubs/desk-hub-client.tsx`

- [x] Design it (spec): `/architect WaCRM custom keyword auto-reply rules engine, greeting setup & quick-reply manager`
- [x] Build it: `/develop WaCRM custom keyword auto-reply rules engine, greeting setup & quick-reply manager`
  - [x] Milestone 1: Drizzle schema extensions, validation contracts & unified 3-priority auto-responder engine (`db/schema/whatsapp-crm.ts`, `lib/validations/whatsapp-crm.ts`, `lib/whatsapp/auto-responder.ts`)
  - [x] Milestone 2: WhatsApp CRM Server Actions & default agency preset seeder (`app/actions/whatsapp-crm.ts`)
  - [x] Milestone 3: Auto-Replies & Quick-Replies Setup Studio UI & verification suite (`components/admin/desk/whatsapp-auto-reply-studio.tsx`, `components/admin/hubs/desk-hub-client.tsx`, `app/admin/(dashboard)/desk/page.tsx`, `tests/whatsapp-auto-reply-rules.test.ts`)
- [x] Verify it: `/check verify WaCRM custom keyword auto-reply rules engine, greeting setup & quick-reply manager` ([verify-phase2-trigger-wacrm-postiz-copilot.md](docs/reviews/verify-phase2-trigger-wacrm-postiz-copilot.md))
- [x] Test it: `/test WaCRM custom keyword auto-reply rules engine, greeting setup & quick-reply manager` ([whatsapp-auto-reply-rules.test.ts](tests/whatsapp-auto-reply-rules.test.ts))

## Slice 37: Trigger.dev v4 async webhook pipeline, realtime copilot telemetry, global idempotency & bridge cleanup

### 41. Trigger.dev v4 async webhook pipeline, realtime copilot telemetry, global idempotency & bridge cleanup · done · Beta

Offload inbound WhatsApp AI intent classification and 3-priority auto-responder execution from `/api/webhooks/whatsapp` into a durable `process-inbound-whatsapp` Trigger.dev v4 task (`<150ms` webhook acknowledgment), upgrade AI Quoting Copilot and Luxury PDF rendering from synchronous `runs.poll` blocking to non-blocking `{ runId, publicAccessToken }` + live `useRealtimeRun` stage progress bars in `/admin/desk` and `/admin/applications/[id]`, enforce `scope: "global"` idempotency keys on WhatsApp broadcasts, add tag-based active run rehydration on page reload, and replace legacy `marketing-bridges.ts` stubs in `marketing-ops.ts` with native scheduler/CRM dispatch.
**Done when:** spec `0018` is captured, `trigger/process-inbound-whatsapp.task.ts`, non-blocking realtime Copilot/PDF hooks, global broadcast idempotency, tag-based run rehydration, and native bridge routing compile cleanly and pass unit tests.
spec [0018](docs/specs/0018-trigger-v4-async-webhook-and-realtime-copilot.md) · code in `trigger/process-inbound-whatsapp.task.ts`, `trigger/dispatch.ts`, `app/api/webhooks/whatsapp/route.ts`, `app/actions/trigger-realtime.ts`, `app/actions/quoting-copilot.ts`, `components/admin/desk/copilot-realtime-run-banner.tsx`, `lib/bridges/marketing-bridges.ts`

- [x] Design it (spec): `/architect Trigger.dev v4 async webhook pipeline, realtime copilot telemetry, global idempotency & bridge cleanup`
- [x] Build it: `/develop Trigger.dev v4 async webhook pipeline, realtime copilot telemetry, global idempotency & bridge cleanup`
  - [x] Milestone 1: Durable `process-inbound-whatsapp` Trigger.dev v4 task & zero-timeout webhook decoupling (`trigger/process-inbound-whatsapp.task.ts`, `trigger/dispatch.ts`, `app/api/webhooks/whatsapp/route.ts`)
  - [x] Milestone 2: Global broadcast idempotency keys & tag-based active run rehydration (`app/actions/whatsapp-crm.ts`, `app/actions/trigger-realtime.ts`)
  - [x] Milestone 3: Non-blocking realtime Quoting Copilot & Luxury PDF telemetry (`app/actions/quoting-copilot.ts`, `app/actions/quotes.ts`, `components/admin/desk/copilot-realtime-run-banner.tsx`)
  - [x] Milestone 4: Native bridge routing cleanup & unit test suite (`lib/bridges/marketing-bridges.ts`, `app/actions/marketing-ops.ts`, `tests/trigger-v4-webhook-and-realtime-copilot.test.ts`)
- [x] Verify it: `/check verify Trigger.dev v4 async webhook pipeline, realtime copilot telemetry, global idempotency & bridge cleanup` ([verify-phase3-trigger-wacrm-postiz.md](docs/reviews/verify-phase3-trigger-wacrm-postiz.md))
- [x] Test it: `/test Trigger.dev v4 async webhook pipeline, realtime copilot telemetry, global idempotency & bridge cleanup` ([trigger-v4-webhook-and-realtime-copilot.test.ts](tests/trigger-v4-webhook-and-realtime-copilot.test.ts))

## Slice 38: WaCRM Phase 3: live realtime inbox, template builder, personalized broadcast wizard & guided intake flow

### 42. WaCRM Phase 3: live realtime inbox, template builder, personalized broadcast wizard & guided intake flow · done · Beta

Upgrade the native WaCRM implementation in `lib/whatsapp/*`, `db/schema/whatsapp-crm.ts`, `/admin/desk`, `/admin/campaigns`, and `/admin/settings`: add live auto-refresh / SSE inbox streaming so new inbound messages and blue-tick receipts appear without page reload, wire `isPinned`, `isArchived`, `assignedUserId` (agent assignment), and internal team notes in Desk Hub, wire `createWhatsAppTemplateAction` & `deleteWhatsAppTemplateAction` into a full Meta Template Builder modal in `/admin/settings`, upgrade Broadcast creation with `{{1}}` variable mapping, header media URL, CSV contact import, and a Broadcast Recipient Drilldown + 1-click "Retry Failed Recipients", and add a multi-step Guided Umrah Intake Flow state machine that auto-creates leads in the Applications Kanban Desk.
**Done when:** spec `0019` is captured, live inbox sync, pin/archive/assignment/notes, template builder modal, personalized broadcast variable mapping + retry drawer, and guided intake flow compile cleanly and pass unit tests.
spec [0019](docs/specs/0019-wacrm-phase3-realtime-inbox-templates-broadcasts-and-flows.md) · code in `db/schema/whatsapp-crm.ts`, `lib/whatsapp/intake-flow.ts`, `lib/whatsapp/template-variables.ts`, `app/actions/whatsapp-crm.ts`, `components/admin/campaigns/whatsapp-broadcast-drawer.tsx`, `components/admin/hubs/desk-hub-client.tsx`, `components/admin/hubs/connections-settings-client.tsx`, `components/admin/hubs/campaigns-hub-client.tsx`

- [x] Design it (spec): `/architect WaCRM Phase 3: live realtime inbox, template builder, personalized broadcast wizard & guided intake flow`
- [x] Build it: `/develop WaCRM Phase 3: live realtime inbox, template builder, personalized broadcast wizard & guided intake flow`
  - [x] Milestone 1: Schema extensions, conversation management & guided Umrah intake flow engine (`db/schema/whatsapp-crm.ts`, `lib/validations/whatsapp-crm.ts`, `lib/whatsapp/intake-flow.ts`, `lib/whatsapp/template-variables.ts`)
  - [x] Milestone 2: Server Actions for conversation management, template variables, CSV broadcasts & failed recipient retry (`app/actions/whatsapp-crm.ts`, `trigger/send-whatsapp-broadcast.task.ts`)
  - [x] Milestone 3: Live auto-refreshing Desk Inbox UI, pin/archive/assign/notes controls & Meta Template Builder modal (`components/admin/hubs/desk-hub-client.tsx`, `components/admin/hubs/connections-settings-client.tsx`)
  - [x] Milestone 4: Personalized Broadcast Wizard, Recipient Drilldown & Retry UI + unit tests (`components/admin/hubs/campaigns-hub-client.tsx`, `tests/whatsapp-phase3-flows-and-broadcasts.test.ts`)
- [x] Verify it: `/check verify WaCRM Phase 3: live realtime inbox, template builder, personalized broadcast wizard & guided intake flow` ([verify-phase3-trigger-wacrm-postiz.md](docs/reviews/verify-phase3-trigger-wacrm-postiz.md))
- [x] Test it: `/test WaCRM Phase 3: live realtime inbox, template builder, personalized broadcast wizard & guided intake flow` ([whatsapp-phase3-flows-and-broadcasts.test.ts](tests/whatsapp-phase3-flows-and-broadcasts.test.ts))

## Slice 39: Postiz Phase 3: visual calendar & time-slot queue, per-platform AI composer & provider hardening

### 43. Postiz Phase 3: visual calendar & time-slot queue, per-platform AI composer & provider hardening · done · Beta

Upgrade the native Postiz social scheduler in `lib/social/*`, `db/schema/social-scheduler.ts`, and `/admin/campaigns?tab=social`: fix Instagram video carousel child container readiness polling and TikTok real `publicaly_available_post_id` URL resolution, add direct R2 drag-and-drop file upload and an R2 Studio Media Library picker directly inside the Social Composer, add per-platform caption override tabs (`Instagram`, `Facebook`, `TikTok`, `YouTube`, `GMB`) plus a 1-click AI Caption & Hashtag Copilot powered by Vercel AI SDK, and build a Visual Week/Month Calendar & Configurable PKT Time-Slot Queue (`Add to Next Free Slot`) plus Reactive Engagement Auto-Plugs.
**Done when:** spec `0020` is captured, IG/TikTok provider fixes, R2 composer dropzone + media picker, per-platform caption overrides + AI Copilot, visual calendar + time-slot queue, and engagement auto-plugs compile cleanly and pass unit tests.
spec [0020](docs/specs/0020-postiz-phase3-calendar-slots-ai-composer-and-providers.md) · code in `db/schema/social-scheduler.ts`, `lib/social/`, `app/actions/social-scheduler.ts`, `components/admin/campaigns/`, `components/admin/hubs/campaigns-hub-client.tsx`

- [x] Design it (spec): `/architect Postiz Phase 3: visual calendar & time-slot queue, per-platform AI composer & provider hardening`
- [x] Build it: `/develop Postiz Phase 3: visual calendar & time-slot queue, per-platform AI composer & provider hardening`
  - [x] Milestone 1: Schema extensions, provider hardening (IG video carousel polling & TikTok publish status) & time-slot queue calculator (`db/schema/social-scheduler.ts`, `lib/validations/social-scheduler.ts`, `lib/social/providers/instagram.ts`, `lib/social/providers/tiktok.ts`, `lib/social/time-slots.ts`)
  - [x] Milestone 2: AI Social Caption & Hashtag Copilot, reactive engagement auto-plug & R2 Media Library Server Actions (`lib/social/caption-copilot.ts`, `lib/social/analytics.ts`, `trigger/publish-social-post.task.ts`, `app/actions/social-scheduler.ts`)
  - [x] Milestone 3: Upgraded Multi-Platform Composer (R2 dropzone, Studio Media Picker, per-platform caption tabs & AI Copilot) (`components/admin/hubs/campaigns-hub-client.tsx`)
  - [x] Milestone 4: Visual Week/Month Social Calendar View & unit test suite (`components/admin/campaigns/social-calendar-view.tsx`, `tests/social-phase3-calendar-copilot-and-providers.test.ts`)
- [x] Verify it: `/check verify Postiz Phase 3: visual calendar & time-slot queue, per-platform AI composer & provider hardening` ([verify-phase3-trigger-wacrm-postiz.md](docs/reviews/verify-phase3-trigger-wacrm-postiz.md))
- [x] Test it: `/test Postiz Phase 3: visual calendar & time-slot queue, per-platform AI composer & provider hardening` ([social-phase3-calendar-copilot-and-providers.test.ts](tests/social-phase3-calendar-copilot-and-providers.test.ts))

## Slice 40: Native WhatsApp Linked-Device engine: QR/Pairing Code session, auto-sync real WhatsApp groups & chats, automated paced group/status posting & fake seed purge

### 44. Native WhatsApp Linked-Device engine: QR/Pairing Code session, auto-sync real WhatsApp groups & chats, automated paced group/status posting & fake seed purge · done · Beta

Build a native WhatsApp Web Multi-Device Linked-Device engine (`lib/whatsapp/linked-device.ts` powered by `@whiskeysockets/baileys` + PostgreSQL-backed encrypted auth state in `db/schema/whatsapp-crm.ts`) alongside the Official Meta Cloud API: purge all 36 fake seeded `marketing_channels` rows from Neon PostgreSQL and `db/seed.ts`, allow admins to link their actual WhatsApp phone number via live **QR Code** or **8-Digit Phone Pairing Code** in `/admin/settings?tab=whatsapp` and `/admin/campaigns?tab=whatsapp`, automatically fetch and sync all real WhatsApp Groups (`@g.us`, group subject, participant count, admin status) and WhatsApp Status (`status@broadcast`) into `marketing_channels`, sync real 1-on-1 and group chats into `/admin/desk?tab=inbox` (with direct reply support outside 24h without requiring Meta templates when linked), and add a durable Trigger.dev task (`trigger/send-whatsapp-group-campaign.task.ts`) with human-like randomized pacing (`45s–90s` jitter + `"composing"` typing presence) to auto-post flyers and captions to selected WhatsApp Groups and Status completely hands-free.
**Done when:** spec `0021` is captured, the 36 fake seeded channels are purged from Neon and `db/seed.ts`, QR/Pairing Code linking + real group auto-discovery + automated paced group/status dispatch + live chat sync compile cleanly and pass unit tests.
spec [0021](docs/specs/0021-native-whatsapp-linked-device-groups-status-and-chat-sync.md) · code in `lib/whatsapp/linked-device.ts`, `lib/whatsapp/linked-device-auth-postgres.ts`, `trigger/send-whatsapp-group-campaign.task.ts`, `app/actions/whatsapp-linked-device.ts`, `components/admin/whatsapp/whatsapp-linked-device-card.tsx`, `components/admin/hubs/campaigns-hub-client.tsx`

- [x] Design it (spec): `/architect Native WhatsApp Linked-Device engine: QR/Pairing Code session, auto-sync real WhatsApp groups & chats, automated paced group/status posting & fake seed purge`
- [x] Build it: `/develop Native WhatsApp Linked-Device engine: QR/Pairing Code session, auto-sync real WhatsApp groups & chats, automated paced group/status posting & fake seed purge`
  - [x] Milestone 1: Fake seed purge (`marketing_channels` in Neon + `db/seed.ts`), dependencies (`@whiskeysockets/baileys`, `qrcode`) & PostgreSQL-backed linked-device auth schema (`db/schema/whatsapp-crm.ts`, `next.config.ts`)
  - [x] Milestone 2: Native Baileys Linked-Device engine (`lib/whatsapp/linked-device.ts`) & auto-discovery of real WhatsApp groups & chats
  - [x] Milestone 3: Durable Trigger.dev paced group & status campaign task & Server Actions (`trigger/send-whatsapp-group-campaign.task.ts`, `app/actions/whatsapp-linked-device.ts`, `app/actions/whatsapp-crm.ts`)
  - [x] Milestone 4: Live QR / Pairing Code UI in `/admin/settings` & `/admin/campaigns?tab=whatsapp` + automated 1-click group auto-poster & unit tests (`components/admin/whatsapp/whatsapp-linked-device-card.tsx`, `components/admin/hubs/campaigns-hub-client.tsx`, `components/admin/hubs/desk-hub-client.tsx`, `tests/whatsapp-linked-device-and-groups.test.ts`)
- [x] Verify it: `/check verify Native WhatsApp Linked-Device engine: QR/Pairing Code session, auto-sync real WhatsApp groups & chats, automated paced group/status posting & fake seed purge` ([whatsapp-linked-device-and-groups.test.ts](tests/whatsapp-linked-device-and-groups.test.ts))
- [x] Test it: `/test Native WhatsApp Linked-Device engine: QR/Pairing Code session, auto-sync real WhatsApp groups & chats, automated paced group/status posting & fake seed purge` ([whatsapp-linked-device-and-groups.test.ts](tests/whatsapp-linked-device-and-groups.test.ts))

## Slice 41: Multi-Number WhatsApp System: multi-session Linked Device switcher, per-number group/status & chat attribution, multi-line auto-posting & inbox line filter

### 45. Multi-Number WhatsApp System: multi-session Linked Device switcher, per-number group/status & chat attribution, multi-line auto-posting & inbox line filter · done · Beta

Upgrade the hybrid WhatsApp architecture across `/admin/campaigns`, `/admin/desk`, and `/admin/settings` to support connecting and operating multiple WhatsApp phone numbers simultaneously across both the **Linked-Device Engine (`@whiskeysockets/baileys`)** and **Official Meta Cloud API (`whatsapp_accounts`)**:

1. **Multi-Session Linked-Device Manager UI (`WhatsappLinkedDeviceCard`)**: Add a multi-line tab bar / slot switcher supporting pre-configured Primary (`default`, e.g. `0321-4629700`) and Secondary (`secondary`, e.g. `0319-8463538`) lines plus a **`+ Add WhatsApp Number`** modal to create custom labeled slots (`sessionKey` + `label`), rename/delete slots, link each phone independently via QR Code or 8-Digit Pairing Code, and run **"Sync All Connected Lines"** in 1 click.
2. **Per-Number Group, Status & Chat Attribution (`lib/whatsapp/linked-device.ts`)**: Give each linked device its own distinct WhatsApp Status row (`status@broadcast:<sessionKey>`) in `marketing_channels`, attribute synced `@g.us` groups to their linked phone (`senderWhatsappNumber`), create/link a distinct `whatsappAccounts` row per Linked-Device phone (`phoneNumberId = "linked-" + sessionKey`) so 1-on-1 chats in `/admin/desk?tab=inbox` never collide across numbers, and automatically route outbound replies and group/status posts through the exact `sessionKey` socket that owns that chat or group.
3. **Multi-Number Campaigns & Broadcast Controls (`/admin/campaigns`)**: Add a **Phone Line Filter** bar (`All Connected Lines`, `Line 1: 0321...`, `Line 2: 0319...`) and per-card sender number badge in Tab 2 (WhatsApp Groups & Status Queue), add a **Sender Line Routing Selector** (`Auto-Route via Group's Synced Line` or force a specific connected line) in the Auto-Post Execution Bar, and add a **Sender WABA Phone Number Selector** in the Tab 3 Official Meta Broadcast Drawer (`whatsapp-broadcast-drawer.tsx`).
4. **Multi-Number Shared Team Inbox Filter & Line Badges (`/admin/desk?tab=inbox`)**: Add a **Phone Line Switcher** (`All Numbers`, plus each active Meta Cloud API and Linked-Device phone line) in the Pilgrim Conversations sidebar, display a clear **Phone Line Badge** (`📱 0321-4629700 Linked` vs `☁️ +92 319 0462638 Meta API`) on every conversation card and chat header, and route replies through that conversation's specific phone number.
   **Done when:** spec `0022` is captured, multi-number Linked-Device switcher + per-line group/status/chat attribution + Campaigns line filter/routing + Desk Inbox line filter/badges compile cleanly and pass automated tests.
   spec [0022](docs/specs/0022-multi-number-whatsapp-system-ui-and-routing.md) · code in `lib/whatsapp/linked-device.ts`, `lib/validations/whatsapp-linked-device.ts`, `app/actions/whatsapp-linked-device.ts`, `components/admin/whatsapp/whatsapp-linked-device-card.tsx`, `components/admin/hubs/campaigns-hub-client.tsx`, `components/admin/hubs/desk-hub-client.tsx`

- [x] Design it (spec): `/architect Multi-Number WhatsApp System: multi-session Linked Device switcher, per-number group/status & chat attribution, multi-line auto-posting & inbox line filter`
- [x] Build it: `/develop Multi-Number WhatsApp System: multi-session Linked Device switcher, per-number group/status & chat attribution, multi-line auto-posting & inbox line filter`
  - [x] Milestone 1: Multi-Session Linked-Device engine, per-line Status/Group attribution, per-line `whatsappAccounts` mapping & Server Actions (`lib/whatsapp/linked-device.ts`, `lib/validations/whatsapp-linked-device.ts`, `app/actions/whatsapp-linked-device.ts`, `trigger/send-whatsapp-group-campaign.task.ts`)
  - [x] Milestone 2: Multi-Number Linked-Device Switcher UI (`components/admin/whatsapp/whatsapp-linked-device-card.tsx`) with `+ Add WhatsApp Number`, per-slot QR/Pairing Code, slot deletion & `Sync All Connected Lines`
  - [x] Milestone 3: Multi-Number Campaigns Hub (Tab 2 Phone Line Filter, per-card phone badge, Sender Line Routing selector & Tab 3 Broadcast WABA Number selector) (`components/admin/hubs/campaigns-hub-client.tsx`, `components/admin/campaigns/whatsapp-broadcast-drawer.tsx`)
  - [x] Milestone 4: Multi-Number Desk Shared Inbox (Phone Line Filter pills, conversation card & header line badges, per-line outbound reply routing) & automated test suite (`components/admin/hubs/desk-hub-client.tsx`, `app/admin/(dashboard)/desk/page.tsx`, `app/actions/whatsapp-crm.ts`, `tests/whatsapp-multi-number-system.test.ts`)
- [x] Verify it: `/check verify Multi-Number WhatsApp System: multi-session Linked Device switcher, per-number group/status & chat attribution, multi-line auto-posting & inbox line filter` ([whatsapp-multi-number-system.test.ts](tests/whatsapp-multi-number-system.test.ts))
- [x] Test it: `/test Multi-Number WhatsApp System: multi-session Linked Device switcher, per-number group/status & chat attribution, multi-line auto-posting & inbox line filter` ([whatsapp-multi-number-system.test.ts](tests/whatsapp-multi-number-system.test.ts))

## Slice 42: Production-Ready De-Clutter & Dynamic Data Overhaul: purge all demo seeds/presets, 100% dynamic WhatsApp phone linking, simplified Settings/Campaigns/Inbox UI & dynamic public/admin pages

### 46. Production-Ready De-Clutter & Dynamic Data Overhaul: purge all demo seeds/presets, 100% dynamic WhatsApp phone linking, simplified Settings/Campaigns/Inbox UI & dynamic public/admin pages · done · Beta

Eliminate all demo/mock database rows, hardcoded phone numbers, preset loaders, developer jargon banners, and UI filter clutter across `web/app/admin/(dashboard)/*` and `web/app/*`:

1. **Live Database & `db/seed.ts` Demo Purge**: Purge all fake seeded applications (`Barrister Adil...`), fake outreach contacts (`Brig. Tariq...`), fake suppliers (`Ammaar`, `Upsky`, `Zahoor`), fake flyers/post assets, fake `whatsapp_accounts` (`linked-default`, `linked-secondary`, demo `Al Ramlah Primary`), unlinked `whatsapp_linked_device_sessions`, and fake `whatsapp_auto_reply_rules` / `whatsapp_quick_replies` from Neon PostgreSQL and `db/seed.ts`.
2. **100% Dynamic WhatsApp Phone Linking & De-Cluttered Settings/Campaigns/Inbox**:
   - Remove `DEFAULT_LINKED_DEVICE_SLOTS` and hardcoded phone numbers (`0321-4629700`, `0319-8463538`) from `lib/whatsapp/linked-device.ts` and UI components; start with 0 phones when unlinked and dynamically read phone numbers & names from WhatsApp upon QR/Pairing Code connection.
   - Filter `platformType === "LINKED_DEVICE"` out of Meta Cloud API WABA Settings in `/admin/settings?tab=whatsapp`, remove the `"Purge 36 Mock Channels"` button and `"Meta Error #1690130"` wall-of-text card, and streamline Settings into two clean sections (Connected WhatsApp Phones vs. Official Meta Cloud API).
   - Remove the duplicated giant `<WhatsappLinkedDeviceCard />` and `"36 placeholder groups purged"` banner from `/admin/campaigns?tab=whatsapp`, replacing it with a compact dynamic **Connected Phone Status Bar** (`Connect in Settings` / `Sync Groups`) and 100% dynamic Sender Line options.
   - Simplify `/admin/desk?tab=inbox` from 5 stacked filter rows (18 buttons) to **1 search bar + 1 clean status row** (`All`, `Unread`, `Pinned`, `Archived`) + a dynamic **Phone Line dropdown** when connected.
   - Make `triggerQuotingCopilotAction` execute `runQuotingCopilot` directly inline so **AI Quoting Copilot** returns estimates immediately instead of hanging at `25%`, remove hardcoded preset loaders & simulator clutter from `whatsapp-auto-reply-studio.tsx`, remove `Test Sample Sheet/Single` demo buttons from `studio-hub-client.tsx`, and strip internal tool jargon (`WaCRM`, `Postiz`, `Gotenberg`, `Trigger.dev v4 Realtime`, `HUB 1–4`) from all Admin screens.
3. **Dynamic Public Pages & Centralized `lib/company-info.ts`**: Create `lib/company-info.ts` (`getCompanyInfo(settings)`), make `/privacy` and `/terms` query `agency_settings` dynamically, fix the `planner-context.tsx` visa rate fallback (`68000`), and wire dynamic agency contact props across all public components.
   **Done when:** spec `0023` is captured, all demo DB rows are purged, Admin and Public pages are 100% dynamic and decluttered, and `npm run typecheck` + tests pass.
   spec [0023](docs/specs/0023-production-declutter-and-dynamic-overhaul.md) · code in `lib/whatsapp/linked-device.ts`, `lib/company-info.ts`, `components/admin/whatsapp/whatsapp-linked-device-card.tsx`, `components/admin/hubs/connections-settings-client.tsx`, `components/admin/hubs/campaigns-hub-client.tsx`, `components/admin/hubs/desk-hub-client.tsx`

- [x] Design it (spec): `/architect Production-Ready De-Clutter & Dynamic Data Overhaul: purge all demo seeds/presets, 100% dynamic WhatsApp phone linking, simplified Settings/Campaigns/Inbox UI & dynamic public/admin pages`
- [x] Build it: `/develop Production-Ready De-Clutter & Dynamic Data Overhaul: purge all demo seeds/presets, 100% dynamic WhatsApp phone linking, simplified Settings/Campaigns/Inbox UI & dynamic public/admin pages`
  - [x] Milestone 1: Live Neon DB & `db/seed.ts` demo purge + 100% dynamic `lib/whatsapp/linked-device.ts` & inline `app/actions/quoting-copilot.ts`
  - [x] Milestone 2: De-cluttered Admin Portal (`/admin/settings`, `/admin/campaigns`, `/admin/desk`, `/admin/studio`, `/admin`) & updated unit tests
  - [x] Milestone 3: Centralized `lib/company-info.ts` & 100% dynamic Public Pages (`/`, `/privacy`, `/terms`, `hajj-inquiry-section.tsx`, `contact-section.tsx`, `public-header.tsx`, `public-footer.tsx`, `planner-context.tsx`)
- [x] Verify it: `/check verify Production-Ready De-Clutter & Dynamic Data Overhaul: purge all demo seeds/presets, 100% dynamic WhatsApp phone linking, simplified Settings/Campaigns/Inbox UI & dynamic public/admin pages` ([whatsapp-multi-number-system.test.ts](tests/whatsapp-multi-number-system.test.ts))
- [x] Test it: `/test Production-Ready De-Clutter & Dynamic Data Overhaul: purge all demo seeds/presets, 100% dynamic WhatsApp phone linking, simplified Settings/Campaigns/Inbox UI & dynamic public/admin pages` ([whatsapp-multi-number-system.test.ts](tests/whatsapp-multi-number-system.test.ts))

## Slice 43: Spec 0024 — Production Readiness Audit & Hardening

### 47. Slice 43 · Spec 0024 — Production Readiness Audit & Hardening · Beta · done

Remediate all `P0` (`96`) and `P1` (`179`) production-readiness gaps uncovered across the 28-report Wave 0–1 forensic audit (`docs/audit/00-ground-truth.md`, `01-feature-parity.md`, `02-triage.md`, `OWNER_DECISIONS.md`) through the conflict-free 12-Fixer Wave 3 build plan (`docs/audit/02-ownership.md`: `W3A → W3B → W3C`) and certify 100% of Gate A (§9.4) criteria across real disposable PostgreSQL 16, local HTTP contract fakes, and Playwright `J1`–`J22` browser journeys.
**Done when:** `100%` of `P0`/`P1` findings in `docs/audit/02-triage.md` are resolved with red→green tests logged in `docs/audit/03-fix-log.md`, `npm audit --omit=dev` has `0` Critical/High CVEs, fresh `db:migrate` + `2× db:seed` pass with zero schema drift, the 158-action AuthZ auto-runner and all 22 Playwright E2E journeys (`J1`–`J22`) pass on Desktop & Mobile, `.github/workflows/ci.yml` and `docs/audit/runbooks/RB-01..10.md` are in place, and Wave 4 (`V01`–`V06`) signs off `docs/audit/PRODUCTION_READINESS.md` (Gate A).
spec [0024](docs/specs/0024-production-readiness-audit-and-hardening.md) · audit & ownership in `docs/audit/`

- [x] Design it (spec): `/architect Production Readiness Audit & Hardening`
- [x] Build it: `/develop Production Readiness Audit & Hardening`
  - [x] Milestone 1 (`W3A` — `F-PLAT`): Serialized platform foundation — `next@16.4.6+` CVE upgrade, `Dockerfile` `node:22-alpine` + `HEALTHCHECK`, fail-closed `lib/env.ts`, CSP/security headers, dual HTTP + transactional `Pool` `db/index.ts`, reconciled `drizzle/` migrations + `2×` idempotent `db/seed.ts`, `disableSignUp` + live `isActive` RBAC revocation, DB `rate_limit_buckets`, immutable `audit_logs`, zero-PII `lib/logger.ts`, `/api/health`, and locked light-mode WCAG tokens
  - [x] Milestone 2 (`W3B` Core — `F-DOM`, `F-INFRA`, `F-PUB`, `F-DESK`): 9 business invariants, unified E.164/JID phone SSoT, committed client PDF purge & `logo-icon.png` compression, public/private R2 split + `/api/media/*` proxy, Gotenberg v8 `/screenshot/html` fix & CDP prod block, Journey Builder/Group seat race/Hajj/Status Tracker hardening, SQL Dashboard KPIs, Quote state machine, escaped `<1 MB` Quotation PDF, gated Voucher & `Cmd+K` fixes
  - [x] Milestone 3 (`W3B` Omnichannel & Admin — `F-STUDIO`, `F-WA`, `F-SOCIAL`, `F-JOBS`, `F-ADMIN`, `F-UX`): Escaped 4K poster HTML & Mode A/B margin integrity, deterministic AI Copilot math + ZDR, retry-safe WA webhook + global `"STOP"`/`do_not_contact` + 24h window + `OD-01` Baileys topology, Core 5 OAuth/Page-token refresh/IG container poll/GBP v1 + zero fake analytics, Trigger v4 prod guard + `rethrowAsTaskError` + SLA cron fix, FK-safe Catalog/CMS `revalidatePath` + `/admin/settings?tab=health` + fixed legacy redirects, and WCAG 2.2 AA Admin Shell
  - [x] Milestone 4 (`W3C` — `F-QA`): `vitest.config.ts` (`assertAuditSafeEnvironment` + `disableNetConnect`), 5 strict contract fakes (`tests/fakes/*`), real-PG `tests/integration/*` (158-action AuthZ auto-runner + concurrency + migrations), Playwright `tests/e2e/j01..j22.spec.ts`, `.github/workflows/ci.yml`, and 10 ops runbooks (`docs/audit/runbooks/RB-01..10.md`)
- [x] Verify it: `/check verify Production Readiness Audit & Hardening` (`docs/audit/04-verification.md` & `docs/audit/PRODUCTION_READINESS.md`)
- [x] Test it: `/test Production Readiness Audit & Hardening` (`tests/unit/`, `tests/integration/`, `tests/e2e/`)

## Slice 44: Spec 0025 — Public Site SEO, GEO & Attribution Readiness

### 48. Slice 44 · Spec 0025 — Public Site SEO Readiness · Beta · done

Execute Phase B (`SWARM_PROMPT.md` §10: Auditors `S01`–`S16` → Fixers `F-SEO-*` → Gate B) **strictly after Slice 43 (`Spec 0024`) passes Gate A**: remediate all `31` canonical items (`SEO-001`–`SEO-031`, consolidated from `88` raw findings across `S01.md`–`S16.md`, baseline score `54.5/100` Grade `D`) to achieve `>= 90/100` (Grade `A`) and `100%` Gate B (`GB-01`–`GB-08`) certification across `app/robots.ts`, `app/sitemap.ts`, `public/llms.txt`, `app/opengraph-image.tsx`, 19 indexable public route patterns (`/`, `/umrah-packages`, `/umrah-packages/[slug]`, `/umrah-packages/from-{lahore,karachi,islamabad}`, `/hajj-2027`, `/umrah-visa`, `/hotels/{makkah,madinah}`, `/ziyarat`, `/ziyarat/{makkah,madinah}`, `/about`, `/contact`, `/faq`, `/privacy`, `/terms`, `/refund-policy`), penalty-free JSON-LD (`TravelAgency`, `WebSite`, `TouristTrip`/`Offer`, `FAQPage`, `BreadcrumbList`), wholesale-SAR-confidential DTOs, `<Suspense>` URL prefill, and 7-column first-touch UTM attribution.
**Done when:** `100%` of `SEO-001`–`SEO-031` items in `docs/audit/seo/02-seo-triage.md` are resolved and logged in `docs/audit/seo/03-seo-fix-log.md`, `nextjs_seo_geo_cli.py score-report` reaches `>= 90.0 / 100`, all Phase B routes/metadata/schemas/attribution ship with zero Gate A regressions (`J1`–`J23` green), and Wave 7 signs off Gate B (`GB-01`–`GB-08`).
spec [0025](docs/specs/0025-public-site-seo-readiness.md) · code in `lib/seo/`, `app/(public)/`, `components/seo/` · audit & verification in `docs/audit/seo/` & `docs/audit/SEO_READINESS.md`

- [x] Design it (spec): `/architect Public Site SEO Readiness` (`docs/audit/seo/baseline/*`, `S01`–`S16`, `02-seo-triage.md`, `02-seo-ownership.md`, `docs/specs/0025-public-site-seo-readiness.md`)
- [x] Build it: `/develop Public Site SEO Readiness`
  - [x] Milestone 1 (`Wave 6A` — `F-SEO-PLAT` serialized foundation): `drizzle/0003_seo_lead_attribution.sql` (7 attribution columns on `applications` & `contact_messages`), rolling PKT `db/seed.ts` refresh, `lib/seo/{metadata,json-ld,og-card,utm,slugs,public-queries,revalidate-public}.ts` (wholesale SAR stripped DTOs), `components/layout/breadcrumbs.tsx`, canonical apex `https://alramlahtravels.com` + E.164 NAP/`formatPkr` sync, `app/robots.ts`, `app/sitemap.ts`, `public/llms.txt`, `app/opengraph-image.tsx`, `app/admin/layout.tsx`, `/voucher/[token]` `forbidden()` `403`, and `proxy.ts` `X-Robots-Tag` (`SEO-001`–`003`, `007`–`014`, `027`)
  - [x] Milestone 2 (`Wave 6B` — `4` parallel disjoint `workspace: "share"` fixers): `F-SEO-UMRAH` (`/umrah-packages`, `[slug]` + OG card, `from-{lahore,karachi,islamabad}` `>=50%` gateways), `F-SEO-GUIDES` (`/hajj-2027` `OD-09e`, `/umrah-visa`, `/hotels/{makkah,madinah}`, `/ziyarat/**`), `F-SEO-TRUST` (`/` metadata/LCP/RSC, `/about`, `/contact`, `/faq` AI fan-out, `/privacy` §3 + legal upgrades), and `F-SEO-SHELL` (`<UtmTracker />`, crawlable `PublicHeader`/`PublicFooter`, `<Suspense>` `PlannerProvider` URL prefill, 4 lead Server Actions + `cms.ts` delegation, Admin Dossier/Messages/CSV attribution badges) (`SEO-004`–`006`, `015`–`025`, `028`–`031`)
  - [x] Milestone 3 (`Wave 6C` — `F-SEO-QA` serialized harness): Unified `tests/seo/**` CTR/canonical/JSON-LD/Jaccard differentiation suite, real-PG `tests/integration/seo-utm-attribution.integration.test.ts`, Playwright `tests/e2e/j23-seo-crawl-and-attribution.spec.ts`, post-fix `>= 90/100` CLI score report (`90.2/100` Grade `A`), and `docs/audit/seo/03-seo-fix-log.md` (`SEO-026`)
- [x] Verify it: `/check verify Public Site SEO Readiness` (`Wave 7` Gate B `GB-01`–`GB-08` sign-off in `docs/audit/seo/04-seo-verification.md` & `docs/audit/SEO_READINESS.md`)
- [x] Test it: `/test Public Site SEO Readiness` (`tests/seo/`, `tests/integration/seo-utm-attribution.integration.test.ts`, `tests/e2e/j23-seo-crawl-and-attribution.spec.ts`)

## Slice 45: Unified CDD, Design System & Spec-Driven Engineering

### 49. Slice 45 · Unified CDD, Design System (`DESIGN.md` + `PRODUCT.md`) & Spec-Driven Engineering · done

Establish the full multi-harness Context-Driven Development (CDD), Design-Driven Development (`hallmark` + `impeccable` + `awesome-design-md`), and Spec-Driven Development (`jsmastery-skills` + `awesome-spec-driven-development`) foundation across the workspace and `web/`.
**Done when:** all 5 reference repos are cloned into `services/`, all 28 skills are canonically installed in `web/.agents/skills/` and mounted via `.agents/skills.json`, multi-harness MCP configs resolve cleanly, `DESIGN.md` (Stitch YAML + 8 sections) & `PRODUCT.md` are synced to `app/globals.css`, 7 nested `<area>/AGENTS.md` files are live, and `npm run cdd:check` (`scripts/verify-cdd.mjs`) exits `0` across all 7 governance gates.
code in `AGENTS.md`, `DESIGN.md`, `PRODUCT.md`, `.agents/skills/`, `docs/CONSTITUTION.md`, `docs/INDEX.md`, `scripts/verify-cdd.mjs`

- [x] Capture conventions + tooling choices: `/audit`
- [x] Build it: `/develop Unified CDD & SDD System`
  - [x] Milestone 1: Clone `hallmark`, `impeccable`, `awesome-design-md`, `jsmastery-skills`, and `awesome-spec-driven-development` into `services/`; install all 28 canonical skills in `web/.agents/skills/` mounted via `.agents/skills.json`; fix multi-harness `trigger` MCP config (`.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, `.agents/plugins/al-ramlah-workspace/`)
  - [x] Milestone 2: Upgrade `web/DESIGN.md` (Stitch YAML frontmatter + 8 canonical sections synced to `app/globals.css` & 4-Hub Admin IA) and author `web/PRODUCT.md` (`impeccable:product-schema 1`) + workspace-root mirrors
  - [x] Milestone 3: Author 7 progressive nested `<area>/AGENTS.md` (+ `CLAUDE.md`) files (`app/(public)`, `app/admin`, `components`, `db`, `lib/whatsapp`, `lib/social`, `trigger`) and reconcile root + `web/AGENTS.md`
  - [x] Milestone 4: Author `docs/CONSTITUTION.md`, `docs/INDEX.md`, `docs/specs/_TEMPLATE.md`, `test-preferences.json`, and deterministic governance verifier `scripts/verify-cdd.mjs` (`npm run cdd:check`)
- [x] Check it runs clean: `/check verify Unified CDD & SDD System` (`npm run cdd:check`)

## Slice 46: Spec 0026 — Home Page Editorial Redesign & Public Motion Architecture

### 50. Slice 46 · Spec 0026 — Home Page Editorial Redesign & Public Motion Architecture · Beta · done

Integrate `lenis` (`lenis/react`), `gsap` + `@gsap/react` (`ScrollTrigger`, `useGSAP`, `gsap.matchMedia`), and `motion` + `framer-motion` under a single-RAF public storefront provider (`app/(public)/layout.tsx`), mount official Motion/GSAP/Lenis agent skills + `https://mcp.motion.dev`, and right-size all Home Page (`/`) sections around the strictly untouched `Design Your Custom Umrah Pilgrimage` (`#journey-builder` / `components/planner/**`) centerpiece (`~25,930 px` → `~12,000 px`).
**Done when:** `components/planner/**` has `0` modified lines, `Lenis` + `GSAP` + `Motion` run smoothly at 60fps with Base UI portal scroll isolation and `prefers-reduced-motion: reduce` + SSR visibility safety (`sloplint` Gate `62`), Group Umrah uses an equal-height horizontal carousel free of flyer text collisions, Hajj 2027 uses a 4-column Maktab row + 2-column tabbed readiness/form split, duplicate Section `6B` rules table is consolidated without losing `GB-06` SEO link parity, and `npm run ui:lint`, `npm test` (`.env.audit`), Playwright `J1`–`J5` & `J23`, and `npm run cdd:check` all pass.
spec [0026](docs/specs/0026-home-page-redesign-and-motion-architecture/index.md) · code in `components/motion/`, `app/(public)/`, `components/public/`, `components/seo/`

- [x] Design it (spec): `/architect Home Page Editorial Redesign & Public Motion Architecture` ([0026](docs/specs/0026-home-page-redesign-and-motion-architecture/index.md))
- [x] Build it: `/develop Home Page Editorial Redesign & Public Motion Architecture`
  - [x] Milestone 1 (`M1` Runtime & Shell): Install `lenis`, `gsap`, `@gsap/react`, `motion`, `framer-motion`; build `components/motion/*` (`gsap-registry.ts`, `public-motion-provider.tsx` with `gsap.ticker` single-RAF + Base UI `prevent` guard, `haramain-reveal.tsx`) and wire `app/(public)/layout.tsx` + `app/globals.css`
  - [x] Milestone 2 (`M2` Hero & Group Packages): Luminous single-eyebrow `HeroSlider` (`useGSAP` entrance + interactive slide tabs) and equal-height horizontal Embla `GroupPackagesSection` (`Motion` `layoutId` pills, flyer-safe banners, compact hotel-tier badge, intact modal booking)
  - [x] Milestone 3 (`M3` Hajj 2027 & Status Tracker): 4-column `HajjInquirySection` Maktab row + 2-column `Motion`-tabbed Readiness & `#hajj-reservation-card` split (`OD-09e`), plus inline horizontal `StatusTracker` bar with `AnimatePresence` dossier reveal
  - [x] Milestone 4 (`M4` Lower Storefront & Page Composition): Remove duplicate Section `6B` rules table in `app/(public)/page.tsx` (keeping `#journey-builder` untouched), merge spoke links into `TrustHomeOverview`, and upgrade `MarketingSections` (GSAP 4-Step Timeline, Makkah/Madinah tabbed Ziyarat 6-card showcase, 2-col `keepMounted` FAQ) + `ContactSection`
- [x] Verify it: `/check verify Home Page Editorial Redesign & Public Motion Architecture` ([verify.md](docs/specs/0026-home-page-redesign-and-motion-architecture/verify.md))
- [x] Test it: `/test Home Page Editorial Redesign & Public Motion Architecture` (`tests/unit/home-motion-and-proportion.test.ts`, `tests/unit/home-public-sections.test.ts`, `tests/seo/gate-b-seo-invariants.test.ts`, `tests/e2e/j01-j05-public-pilgrim.spec.ts`, `tests/e2e/j23-seo-crawl-and-attribution.spec.ts`)

## Slice 47: Secondary Public Hubs, Spokes & Shell Editorial Alignment

### 51. Slice 47 · Secondary Public Hubs, Spokes & Shell Editorial Alignment · Beta · done

Bring all 14 remaining public hub, guide, trust, and policy pages (`/umrah-packages`, `/umrah-packages/from-[city]`, `/umrah-packages/[slug]`, `/umrah-visa`, `/hajj-2027`, `/hotels/[city]`, `/ziyarat`, `/ziyarat/[city]`, `/about`, `/faq`, `/contact`, `/terms`, `/privacy`, `/refund-policy`) plus shared public header, footer, and SEO comparison blocks up to the Home Page editorial layout, semantic token, focus ring, and reduced motion bar while keeping `components/planner/**` and `/voucher/[token]` untouched.
**Done when:** every non voucher public page and shared shell or SEO block uses semantic Haramain design tokens with zero `ui:lint` failures across `app/(public)` (excluding `/voucher`), `components/public`, and `components/seo`, preserves `100%` of public SEO metadata, structured data, wholesale SAR redaction, and inbound link invariants, keeps `components/planner/**` and `/voucher/[token]` untouched, and passes accessibility and automated checks.
spec [0027](docs/specs/0027-public-storefront-editorial-alignment/index.md) · code in `lib/constants/brand.ts`, `components/public/`, `components/layout/`, `components/seo/`, `app/(public)/`

- [x] Design it (spec): `/architect Secondary Public Hubs, Spokes & Shell Editorial Alignment` ([0027](docs/specs/0027-public-storefront-editorial-alignment/index.md))
- [x] Build it: `/develop Secondary Public Hubs, Spokes & Shell Editorial Alignment`
  - [x] Milestone 1 (`M1` Shared Hero, Shell & Modal): Land `LIVE_RATE_CONFIRMATION_LABEL` in `lib/constants/brand.ts` and `PublicPageHero` in `components/public/public-page-hero.tsx`, then align `public-header.tsx`, `public-footer.tsx`, `breadcrumbs.tsx`, `whatsapp-fab.tsx`, and `group-booking-modal.tsx` (`AC-1`..`AC-3`, `AC-7`, `AC-8`)
  - [x] Milestone 2 (`M2` Umrah Hubs, City Gateways & Package Detail): Align `/umrah-packages`, `/umrah-packages/from-[city]`, `/umrah-packages/[slug]`, and `components/seo/umrah-*` (`AC-1`, `AC-2`, `AC-4`, `AC-7`..`AC-9`)
  - [x] Milestone 3 (`M3` Sacred Guides & Destination Spokes): Align `/umrah-visa`, `/hajj-2027`, `/hotels/[city]`, `/ziyarat`, `/ziyarat/[city]`, and `components/seo/guides-*` (`AC-1`, `AC-2`, `AC-5`, `AC-7`..`AC-9`)
  - [x] Milestone 4 (`M4` Trust, Support & Policy Spokes): Align `/about`, `/faq`, `/contact`, `/terms`, `/privacy`, `/refund-policy`, `trust-eeat-credentials.tsx`, and `trust-legal-crosslinks.tsx` (`AC-1`, `AC-2`, `AC-6`..`AC-9`)
- [x] Verify it: `/check verify Secondary Public Hubs, Spokes & Shell Editorial Alignment` ([verify.md](docs/specs/0027-public-storefront-editorial-alignment/verify.md) · [2026-11-21-main.md](docs/reviews/2026-11-21-main.md))
- [x] Test it: `/test Secondary Public Hubs, Spokes & Shell Editorial Alignment` ([public-storefront-alignment.test.ts](tests/unit/public-storefront-alignment.test.ts))

## Slice 48: Admin 4 Hub Operate Surface and Shell Alignment

### 52. Slice 48 · Admin 4 Hub Operate Surface and Shell Alignment · Beta · done

Bring the Admin `Operate` surface (`/admin`, `/admin/studio`, `/admin/campaigns`, `/admin/desk`, `/admin/catalog`, `/admin/settings`, `/admin/login`), shared admin shell (`admin-sidebar.tsx`, `admin-topbar.tsx`, `command-palette.tsx`), and admin feature views up to the semantic Haramain design system, keyboard focus floor, and clean React hook rules.
**Done when:** every admin route, shell component, and admin hub view uses semantic Haramain light tokens with zero `ui:lint` failures across `app/admin` and `components/admin` plus `components/layout/{admin-sidebar,admin-topbar,command-palette}.tsx`, clears React hook `setState` effect warnings on touched admin components, preserves all role guards, wholesale cost redaction for staff, Kanban drag interactions, and existing admin test contracts, and passes accessibility and automated checks.
spec [0028](docs/specs/0028-admin-operate-surface-alignment/index.md) · code in `app/globals.css`, `lib/constants/admin-labels.ts`, `app/admin/`, `components/admin/`, `components/layout/`

- [x] Design it (spec): `/architect Admin 4 Hub Operate Surface and Shell Alignment` ([0028](docs/specs/0028-admin-operate-surface-alignment/index.md))
- [x] Build it: `/develop Admin 4 Hub Operate Surface and Shell Alignment`
  - [x] Milestone 1 (`M1` Status Tokens, Labels, Shell, Overview & Dossiers): Land `--status-*` / `--color-status-*` tokens in `app/globals.css` and `lib/constants/admin-labels.ts`, then align `admin-sidebar.tsx`, `admin-topbar.tsx`, `command-palette.tsx`, `status-badge.tsx`, `/admin/login`, `/admin`, and non voucher `applications/*` (`AC-1`..`AC-4`, `AC-8`..`AC-10`)
  - [x] Milestone 2 (`M2` Desk Hub, Kanban Board & WhatsApp Modals): Align `/admin/desk`, `desk-hub-client.tsx`, `applications-kanban-board.tsx`, `copilot-realtime-run-banner.tsx`, `meta-template-builder-modal.tsx`, `whatsapp-auto-reply-studio.tsx`, and `whatsapp-linked-device-card.tsx` (`AC-1`, `AC-5`, `AC-8`..`AC-10`)
  - [x] Milestone 3 (`M3` Campaigns Hub, Social Calendar, Previewer & Broadcasts): Align `/admin/campaigns`, `campaigns-hub-client.tsx`, and `components/admin/campaigns/*` (`AC-1`, `AC-6`, `AC-8`..`AC-10`)
  - [x] Milestone 4 (`M4` Studio, Marketing Ops, Catalog & Settings Hubs): Align `/admin/studio`, `/admin/catalog`, `/admin/settings`, `studio-hub-client.tsx`, `catalog-hub-client.tsx`, `connections-settings-client.tsx`, `studio-realtime-run-banner.tsx`, `components/admin/marketing/*`, `components/admin/catalog/*`, and `components/admin/settings/*` (`AC-1`, `AC-2`, `AC-7`..`AC-10`)
- [x] Verify it: `/check verify Admin 4 Hub Operate Surface and Shell Alignment` ([verify.md](docs/specs/0028-admin-operate-surface-alignment/verify.md) · [2026-11-22-main.md](docs/reviews/2026-11-22-main.md))
- [x] Test it: `/test Admin 4 Hub Operate Surface and Shell Alignment` ([admin-operate-alignment.test.ts](tests/unit/admin-operate-alignment.test.ts) · [j06-j12-admin-desk-quote-studio.spec.ts](tests/e2e/j06-j12-admin-desk-quote-studio.spec.ts))

## Slice 49: Pilgrim Document Upload Portal and Staff Verification

### 53. Slice 49 · Pilgrim Document Upload Portal and Staff Verification · GA · done

Give pilgrims with an approved and deposit verified booking a self service checklist to upload passport bio pages, national ID scans, and visa photos for every adult, child, and infant on the journey, and let staff approve or request a clearer reupload inside the application dossier.
**Done when:** the portal unlocks only when a booking is approved with verified deposit or full payment, pilgrims can open it from a dedicated capability link or from `/#track-status` without creating an account password, every traveller passport slot enforces private storage with short lived signed previews, `noindex` headers, and 60 day post return retention, and consultants can approve or request reuploads per document in `/admin/applications/[id]` with accessible mobile and desktop states.
spec [0029](docs/specs/0029-pilgrim-document-upload-portal/index.md) · code in `db/schema/applications.ts`, `drizzle/0004_pilgrim_document_portal.sql`, `lib/domain/pilgrim-documents.ts`, `lib/validations/pilgrim-documents.ts`, `app/actions/pilgrim-documents.ts`, `app/api/documents/[token]/`, `app/(public)/documents/[token]/`, `components/public/pilgrim-document-portal.tsx`, `components/admin/applications/pilgrim-documents-review-panel.tsx`

- [x] Design it (spec): `/architect Pilgrim Document Upload Portal and Staff Verification` ([0029](docs/specs/0029-pilgrim-document-upload-portal/index.md))
- [x] Build it: `/develop Pilgrim Document Upload Portal and Staff Verification`
  - [x] Milestone 1 (`M1` Schema, Migration `0004`, Domain Rules & Storage Verifier): Add `application_travellers`, `application_documents`, and `documentPortalToken*` columns, domain/Zod helpers, and `512` byte R2 header verifier (`AC-1`..`AC-6`, `AC-9`)
  - [x] Milestone 2 (`M2` Actions, Mailer, Presign & Local Upload Routes, Crawl & Retention): Build `pilgrim-documents.ts` actions, `presign` + `local-upload` routes, `robots.ts` / `proxy.ts` `noindex` guards, 4 way token minting, and `60` day post return purge (`AC-1`..`AC-9`)
  - [x] Milestone 3 (`M3` Public `/documents/[token]` Portal & Status Tracker CTA): Build `/documents/[token]` (`page.tsx`, `forbidden.tsx`, phone session gate, traveller checklist) and `/#track-status` launch button (`AC-1`..`AC-6`, `AC-8`, `AC-10`)
  - [x] Milestone 4 (`M4` Admin Dossier Verification Panel & Dispatch Controls): Build `pilgrim-documents-review-panel.tsx` and wire dossier review, nudges, passenger count edits, and `super_admin` override/rotation controls (`AC-3`, `AC-4`, `AC-6`..`AC-8`, `AC-10`)
- [x] Verify it: `/check verify Pilgrim Document Upload Portal and Staff Verification` ([verify.md](docs/specs/0029-pilgrim-document-upload-portal/verify.md))
- [x] Test it: `/test Pilgrim Document Upload Portal and Staff Verification` ([pilgrim-documents-domain.test.ts](tests/unit/pilgrim-documents-domain.test.ts) · [pilgrim-documents-portal.integration.test.ts](tests/integration/pilgrim-documents-portal.integration.test.ts) · [j24-pilgrim-document-portal.spec.ts](tests/e2e/j24-pilgrim-document-portal.spec.ts))
- [x] Review it (fresh model): `/check review Pilgrim Document Upload Portal and Staff Verification` ([2026-11-22-slice-49.md](docs/reviews/2026-11-22-slice-49.md))
- [x] Document it: `/document Pilgrim Document Upload Portal and Staff Verification` (PR `feat/slices-45-49-ui-and-document-portal`)

## Slice 50: Hybrid Hero Video and Admin Media Uploader

### 54. Slice 50 · Hybrid Hero Video and Admin Media Uploader · Beta · done

Let agency admins upload a mandatory poster image and an optional silent background video directly on each homepage hero slide inside the content catalog, and blend video slides seamlessly with photo slides on the storefront hero without slowing down first frame paint on mobile networks.
**Done when:** admins can upload, preview, reorder, or clear slide images and background videos directly from the content catalog, video slides paint their poster image immediately before crossfading into silent playback, the slider advances cleanly across mixed video and photo slides while pausing off screen clips, reduced motion and data saver modes stay on the poster image, and an accessible pause toggle is available.
spec [0030](docs/specs/0030-hybrid-hero-video-and-uploader/index.md) · code in `db/schema/cms.ts`, `drizzle/0005_hero_slides_video_url.sql`, `lib/storage/`, `app/api/uploads/`, `app/uploads/r2-local/`, `app/actions/cms.ts`, `components/admin/catalog/`, `components/public/hero-slider.tsx`

- [x] Design it (spec): `/architect Hybrid Hero Video and Admin Media Uploader` ([0030](docs/specs/0030-hybrid-hero-video-and-uploader/index.md))
- [x] Build it: `/develop Hybrid Hero Video and Admin Media Uploader`
  - [x] Milestone 1 (`M1` Schema, Migration `0005`, R2 Local Root, Upload RBAC & Commit Cleanup): Add nullable `hero_slides.video_url` + `CHECK` constraint, route local fallback to `os.tmpdir()`, enforce `super_admin` `25 MB` folder guards + streamed `/uploads/r2-local/[...key]`, and add `512` byte magic byte verification + unreferenced R2 cleanup (`AC-1`..`AC-4`)
  - [x] Milestone 2 (`M2` Admin Catalog `HeroSlideDialog` Uploader & Role Aware CMS): Gate all `4` `ContentClient` sub tabs with `canManageCms`, add `Video + Poster` / `Photo Slide` badges, and upgrade `HeroSlideDialog` with drag and drop poster + `MP4` uploaders, live progress, inline preview, `Remove Video`, and uncommitted draft cleanup (`AC-4`, `AC-5`, `AC-9`)
  - [x] Milestone 3 (`M3` Public Hybrid `HeroSlider` Video + Poster Engine): Wire `videoUrl` into `/` (keeping `#journey-builder` untouched) and add post hydration muted `<video>` crossfade, `onEnded` / `20s` cap / `7.5s` stall timing, `useSyncExternalStore` reduced motion & `saveData` fallback, off screen `.pause()`, and `44x44px` `Pause` / `Play` toggle (`AC-6`..`AC-9`)
  - [x] Milestone 4 (`M4` Unit, Hermetic Integration & Playwright `J25` Suite): Lock SSR, timing, `AbortError` vs `onError`, RBAC `403`, `512` byte polyglot `422`, `0` ref R2 delete guards, and `J25` upload to playback + Axe WCAG 2.2 AA (`AC-1`..`AC-9`)
- [x] Verify it: skipped local Docker DB steps per owner direction; static, unit, and live storefront probes passed ([verify.md](docs/specs/0030-hybrid-hero-video-and-uploader/verify.md))
- [x] Test it: `/test Hybrid Hero Video and Admin Media Uploader` ([hero-slider-hybrid-video.test.tsx](tests/unit/hero-slider-hybrid-video.test.tsx) · [hero-slides-media-upload.integration.test.ts](tests/integration/hero-slides-media-upload.integration.test.ts) · [j25-hybrid-hero-video.spec.ts](tests/e2e/j25-hybrid-hero-video.spec.ts))

## Slice 51: End-to-End Umrah Package Lifecycle & Storefront Redesign

### 55. Slice 51 · End-to-End Umrah Package Lifecycle & Storefront Redesign · Beta · done

Separate public website package cover photography from internal 4K marketing posters, turn `/admin/studio` into a Package-First `Operate` workbench with a 3-step Slide-Over Package + Multi-City Batch Builder, and redesign `/umrah-packages`, `/umrah-packages/from-[city]`, `/umrah-packages/[slug]`, and Homepage `#packages` with an interactive Visual Explorer and a Live Sticky Family Calculator.
**Done when:** `group_packages` isolates `cover_image_url` from `internal_poster_url` (`0%` poster serialization on public pages), `/admin/studio` defaults to a scannable package/batch workbench with 1-click batch cloning and atomic multi-batch creation, `/umrah-packages` and `/from-[city]` render interactive visual cards with live occupancy price switching and matrix toggle, `/umrah-packages/[slug]` provides inline family reservation without double-modal friction, and all `ui:lint`, SEO, hermetic unit/integration, Playwright E2E (`J26`), and `cdd:check` gates pass.
spec [0031](docs/specs/0031-umrah-package-lifecycle-and-storefront-redesign/index.md) · code in `db/schema/packages.ts`, `drizzle/0006_group_package_media_split.sql`, `app/actions/groups.ts`, `app/actions/marketing-ops.ts`, `lib/seo/public-queries.ts`, `app/admin/(dashboard)/studio/`, `components/admin/studio/`, `app/(public)/umrah-packages/`, `components/public/`, `components/seo/`

- [x] Design it (spec): `/architect End-to-End Umrah Package Lifecycle & Storefront Redesign` ([0031](docs/specs/0031-umrah-package-lifecycle-and-storefront-redesign/index.md))
- [x] Build it: `/develop End-to-End Umrah Package Lifecycle & Storefront Redesign`
  - [x] Milestone 1 (`M1` Schema `0006`, Media Split & Atomic Group Actions): Add `cover_image_url` + `internal_poster_url`, migration `0006`, `upsertGroupPackageWithBatches`, `cloneGroupDepartureBatch`, Studio poster isolation, and `resolvePublicPackageVisuals()` (`AC-1`, `AC-2`, `AC-9`)
  - [x] Milestone 2 (`M2` Admin `/admin/studio` Package-First Workbench & 3-Step Slide-Over): Build `package-workbench-client.tsx` and `package-builder-sheet.tsx` and align `studio/page.tsx` + `studio-hub-client.tsx` (`AC-3`, `AC-4`, `AC-10`)
  - [x] Milestone 3 (`M3` Shared `UmrahPackageCard`, `UmrahPackagesExplorer`, Hub, City Spokes & Home Sync): Build `umrah-package-card.tsx` and `umrah-packages-explorer.tsx` and wire `/umrah-packages`, `/from-[city]`, and `/` `GroupPackagesSection` (`AC-5`, `AC-6`, `AC-9`, `AC-10`)
  - [x] Milestone 4 (`M4` `/umrah-packages/[slug]` Sanctuary Showcase, Timeline & Live Sticky Family Calculator): Upgrade `[slug]/page.tsx`, `umrah-departures-schedule.tsx`, and `umrah-package-booking-cta.tsx` (`AC-7`, `AC-8`, `AC-9`, `AC-10`)
- [x] Verify it: `/check verify End-to-End Umrah Package Lifecycle & Storefront Redesign` ([verify.md](docs/specs/0031-umrah-package-lifecycle-and-storefront-redesign/verify.md) · [2026-11-27-slice-51.md](docs/reviews/2026-11-27-slice-51.md))
- [x] Test it: `/test End-to-End Umrah Package Lifecycle & Storefront Redesign` ([umrah-lifecycle-and-explorer.test.tsx](tests/unit/umrah-lifecycle-and-explorer.test.tsx) · [group-package-lifecycle.integration.test.ts](tests/integration/group-package-lifecycle.integration.test.ts) · [j26-umrah-lifecycle-and-storefront.spec.ts](tests/e2e/j26-umrah-lifecycle-and-storefront.spec.ts))

## Slice 52: Platform Simplification, Direct Booking Ledger & Multi-Vendor MCP Sync

### 56. Slice 52 · Spec 0032 · Platform Simplification, Direct Booking Ledger & Multi-Vendor MCP Sync · done · Beta

Purge Gotenberg, poster studio, in-app WhatsApp CRM/Outreach, and `application_quotes`; move pricing and payment tracking directly onto `applications`; add standalone `group_tickets` (`/group-tickets`), image-free `quint`/`child_without_bed`/`land_only` Umrah packages, and unified `al-ramlah-vendor-sync/v2` multi-vendor MCP sync (`upsky`, `saer`, `tfctours`).
**Done when:** migration `0007`, simplified Drizzle schema, direct ledger actions, vendor sync API/UI, standalone Group Tickets storefront/admin flows, 3x upgraded MCP repositories, and reconciled `.env.audit` tests + `next build` pass cleanly (`OD-12`).
spec [0032](docs/specs/0032-platform-simplification-and-vendor-mcp-sync/index.md) · code in `db/schema/`, `drizzle/0007_platform_simplification_and_vendor_sync.sql`, `lib/domain/vendor-sync.ts`, `app/actions/vendor-sync.ts`, `app/api/admin/vendor-sync/`, `scripts/sync-vendors.ts`, `app/(public)/group-tickets/`, `components/admin/studio/`

- [x] Design it (spec): `/architect Platform Simplification, Direct Booking Ledger & Multi-Vendor MCP Sync` ([0032](docs/specs/0032-platform-simplification-and-vendor-mcp-sync/index.md))
- [x] Build it: `/develop Platform Simplification, Direct Booking Ledger & Multi-Vendor MCP Sync`
  - [x] Milestone 1 (`W1` + `W2` — Governance `OD-12`, 3x MCP `al-ramlah-vendor-sync/v2` Upgrades, Drizzle Schema & `0007` Migration, Full Bloat Deletion)
  - [x] Milestone 2 (`W3` — Vendor Sync Engine, `/api/admin/vendor-sync`, `scripts/sync-vendors.ts`, 3-Tab Studio Workbench & B2B Suppliers)
  - [x] Milestone 3 (`W4` + `W5` — Image-Free 5-Tier Umrah Storefront, `/group-tickets` Hub, Direct Booking Financial Ledger & Pure Core 5 Social Hub)
  - [x] Milestone 4 (`W6` — Hermetic Unit/Contract/SEO Test Suites, E2E Typecheck, `ui:lint` & Standalone Production Build)
- [x] Verify it: `/check verify Platform Simplification, Direct Booking Ledger & Multi-Vendor MCP Sync` ([verify.md](docs/specs/0032-platform-simplification-and-vendor-mcp-sync/verify.md))
- [x] Test it: `/test Platform Simplification, Direct Booking Ledger & Multi-Vendor MCP Sync` ([vendor-sync-engine.test.ts](tests/unit/vendor-sync-engine.test.ts) · [image-free-packages-and-tickets.test.tsx](tests/unit/image-free-packages-and-tickets.test.tsx) · [dead-code-and-bloat-purge.test.ts](tests/unit/dead-code-and-bloat-purge.test.ts))

## Slice 53: Slice A Security, Dual RBAC, R2 Isolation & Guardrails

### 57. Slice 53 · Spec 0033 · Slice A Security, Dual RBAC, R2 Isolation & Guardrails · done · Beta

Harden production origins, Vercel proxy IP extraction, server-enforced mandatory password rotation, `super_admin` Studio/Settings gates, deep `staff` wholesale/IBAN redaction, `R2_PRIVATE_BUCKET_NAME` PII isolation + magic-byte upload verification, and hermetic CLI/seed/Drizzle target guards.
**Done when:** all 12 Slice A audit findings (`AUD-10`, `AUD-11`, `AUD-17`, `AUD-20`, `AUD-21`, `AUD-22`, `AUD-27`, `AUD-30d`, `AUD-38d`, `AUD-40a/b`, `AUD-44`) are closed and verified by `slice-a-security-hardening.test.ts`, `cdd:check`, `typecheck`, `lint`, `test`, and `next build`.
spec [0033](docs/specs/0033-slice-a-security-rbac-and-guardrails.md) · code in `lib/`, `proxy.ts`, `next.config.ts`, `app/admin/`, `components/admin/`, `app/actions/`, `app/api/`, `scripts/`

- [x] Design it (spec): `/architect Slice A Security, Dual RBAC, R2 Isolation & Guardrails` ([0033](docs/specs/0033-slice-a-security-rbac-and-guardrails.md))
- [x] Build it: `/develop Slice A Security, Dual RBAC, R2 Isolation & Guardrails`
  - [x] Milestone 1 (`M1` Secrets, Trusted Proxy IP, Production Origins & Hermetic Script Guards)
  - [x] Milestone 2 (`M2` Server-Enforced Mandatory Password Rotation & Proxy Redirect Fix)
  - [x] Milestone 3 (`M3` Dual RBAC on Settings/Studio & Deep Wholesale/IBAN Redaction)
  - [x] Milestone 4 (`M4` R2 Private Bucket Split, Private Media Headers & Upload Magic-Byte Sniffing)
- [x] Verify it: `/check verify Slice A Security, Dual RBAC, R2 Isolation & Guardrails`
- [x] Test it: `/test Slice A Security, Dual RBAC, R2 Isolation & Guardrails` ([slice-a-security-hardening.test.ts](tests/unit/slice-a-security-hardening.test.ts))

## Slice 54: Slice B Public Funnel, Portals, Vouchers & SEO Integrity

### 58. Slice 54 · Spec 0034 · Slice B Public Funnel, Portals, Vouchers & SEO Integrity · done · Beta

Close unpaid `/track` seat-locking self-approval, stop pre-minting `/documents/[token]` on unpaid quotes, fix `/status` & `#track-status` links, enforce private-room minimum occupancy, add `childrenWithoutBed` & infant retail markup, wire multi-batch matrix selection & ISR `[slug]`, hydrate Group Package hotels/flights onto vouchers, and harden Custom Builder, URL prefills, `wa.me` UTMs, Hajj closed-season pause, and Gate B SEO parity.
**Done when:** all 16 Slice B audit & SEO items are closed and verified by `slice-b-public-funnel-and-vouchers.test.tsx`, `gate-b-seo-invariants.test.ts`, `cdd:check`, `typecheck`, `lint`, and `next build`.
spec [0034](docs/specs/0034-slice-b-public-funnel-portals-and-vouchers.md) · code in `app/(public)/`, `app/actions/`, `components/public/`, `components/planner/`, `components/seo/`, `lib/umrah/`, `lib/domain/`

- [x] Design it (spec): `/architect Slice B Public Funnel, Portals, Vouchers & SEO Integrity` ([0034](docs/specs/0034-slice-b-public-funnel-portals-and-vouchers.md))
- [x] Build it: `/develop Slice B Public Funnel, Portals, Vouchers & SEO Integrity`
  - [x] Milestone 1 (`M1` Checkout State, `/track` Confirmation, Document Token Lifecycle & Track/Email Links)
  - [x] Milestone 2 (`M2` Multi-Batch Matrix Sync, ISR `[slug]`, Room Occupancy, Infant Markup & `childrenWithoutBed`)
  - [x] Milestone 3 (`M3` Public & Admin Group Vouchers, Ledger Paid Gate & `/track` Breakdown)
  - [x] Milestone 4 (`M4` Custom Builder Guards, Spoke URL Prefills, `wa.me` UTMs, Hajj Pause & Gate B SEO)
- [x] Verify it: `/check verify Slice B Public Funnel, Portals, Vouchers & SEO Integrity`
- [x] Test it: `/test Slice B Public Funnel, Portals, Vouchers & SEO Integrity` ([slice-b-public-funnel-and-vouchers.test.tsx](tests/unit/slice-b-public-funnel-and-vouchers.test.tsx))

## Slice 55: Slice C Financial Ledger, Schema Sync & Inventory Lifecycle

### 59. Slice 55 · Spec 0035 · Slice C Financial Ledger, Schema Sync & Inventory Lifecycle · done · Beta

Add Migration `0009` (`refund_pending`/`refunded` enums, `application_payments` void/refund columns, `hajj_package_id` FK, `ON DELETE RESTRICT` on `supplier_id`, SQL `CHECK`s & unique passport index), enforce 25% default deposits & strict zero-deposit `paid_in_full` gate, implement dual-role payment verification + voids/refunds + signed receipt links, auto-reprice passenger amendments, add atomic approved batch swaps, unify `filling_fast` math, and align `quote-hints.ts`, `visa-calc.ts`, and `company-info.ts` phone SSOT.
**Done when:** all 12 Slice C audit items are closed and verified by `slice-c-ledger-schema-and-inventory.test.tsx`, `cdd:check`, `typecheck`, `lint`, and `next build`.
spec [0035](docs/specs/0035-slice-c-financial-ledger-schema-and-inventory.md) · code in `db/schema/`, `drizzle/0009_financial_ledger_and_schema_hardening.sql`, `lib/domain/`, `app/actions/`, `components/admin/applications/`

- [x] Design it (spec): `/architect Slice C Financial Ledger, Schema Sync & Inventory Lifecycle` ([0035](docs/specs/0035-slice-c-financial-ledger-schema-and-inventory.md))
- [x] Build it: `/develop Slice C Financial Ledger, Schema Sync & Inventory Lifecycle`
  - [x] Milestone 1 (`M1` Migration `0009`, Drizzle Enum/Snapshot Sync & Supplier `RESTRICT` Guards)
  - [x] Milestone 2 (`M2` 25% Default Deposit, Dual-Role Verification, Voids/Refunds & Receipt Links)
  - [x] Milestone 3 (`M3` Traveller-Count Repricing, Approved Batch Swap & Unified `filling_fast`)
  - [x] Milestone 4 (`M4` Rate-Hint Room/Visa Math, CSV Strict Total, Non-KSA Dates & Phone SSOT)
- [x] Verify it: `/check verify Slice C Financial Ledger, Schema Sync & Inventory Lifecycle`
- [x] Test it: `/test Slice C Financial Ledger, Schema Sync & Inventory Lifecycle` ([slice-c-ledger-schema-and-inventory.test.tsx](tests/unit/slice-c-ledger-schema-and-inventory.test.tsx))

## Slice 56: Slice D Studio, Multi-Vendor MCP Sync, Admin Desk & Durable Jobs

### 60. Slice 56 · Spec 0036 · Slice D Studio, Multi-Vendor MCP Sync, Admin Desk & Durable Jobs · done · Beta

Add Migration `0010` (`is_curated_in_studio`, `has_custom_markup`, `vendor_reported_seats`, `scheduled_posts.claimed_at`/`retry_count`), preserve `multiHotelOptions` & curated packages across Studio and MCP sync, apply upstream delta seat math, eliminate Desk `LIMIT 200` active truncation & consolidate Contact Messages into `/admin/desk?tab=inquiries` with 1-click lead conversion, unify `publish-scheduled-post.ts` with `publish-executor.ts` + sweeper finality, and harden nightly PII retention, SLA monitoring, and automated Resend lifecycle emails.
**Done when:** all 16 Slice D audit items (`44/44` total audit findings across Slices A–D) are closed and verified by `slice-d-studio-vendor-desk-and-jobs.test.tsx`, `cdd:check`, `typecheck`, `lint`, and `next build`.
spec [0036](docs/specs/0036-slice-d-studio-vendor-sync-desk-and-jobs.md) · code in `db/schema/`, `drizzle/0010_studio_curation_vendor_seats_and_social_locks.sql`, `lib/domain/vendor-sync.ts`, `app/admin/`, `components/admin/`, `app/actions/`, `lib/social/`, `trigger/`

- [x] Design it (spec): `/architect Slice D Studio, Multi-Vendor MCP Sync, Admin Desk & Durable Jobs` ([0036](docs/specs/0036-slice-d-studio-vendor-sync-desk-and-jobs.md))
- [x] Build it: `/develop Slice D Studio, Multi-Vendor MCP Sync, Admin Desk & Durable Jobs`
  - [x] Milestone 1 (`M1` Migration `0010`, Studio `multiHotelOptions` Lazy-Load & Vendor Sync Delta Seats/Markups)
  - [x] Milestone 2 (`M2` Desk Active Queries, Contact Messages Consolidation, `Cmd+K` & Dashboard Cohort KPIs)
  - [x] Milestone 3 (`M3` Unified `publish-executor.ts` Worker, Sweeper Finality, Filtered Analytics & Sharp Normalizer)
  - [x] Milestone 4 (`M4` Nightly PII Delete-Before-Scrub, `150d` Null-Return Guard, SLA Monitor & Lifecycle Emails)
- [x] Verify it: `/check verify Slice D Studio, Multi-Vendor MCP Sync, Admin Desk & Durable Jobs`
- [x] Test it: `/test Slice D Studio, Multi-Vendor MCP Sync, Admin Desk & Durable Jobs` ([slice-d-studio-vendor-desk-and-jobs.test.tsx](tests/unit/slice-d-studio-vendor-desk-and-jobs.test.tsx))

## Slice 57: Slice E PII-Safe Production Observability & Funnel Analytics

### 61. Slice 57 · Spec 0037 · Slice E PII-Safe Production Observability & Funnel Analytics · done · Beta

Integrate Vercel Analytics, Vercel Speed Insights, PostHog Cloud (`/ingest` proxy, masked public session replay, and 5 non-PII pilgrimage funnels), and Full-Stack Sentry (`/api/monitoring` DSN-verified tunnel, Next.js `onRequestError` / error boundaries, and Trigger.dev `onFailure`) behind a shared capability-token & PII redaction boundary (`lib/observability/privacy.ts`) with `/admin/settings?tab=health` visibility.
**Done when:** Vercel telemetry drops `/admin/*`, `/documents/*`, and `/voucher/*` beacons, PostHog proxies via `/ingest` without breaking SSG/ISR, Sentry tunnels via `/api/monitoring` with full PII scrubbing across Next.js & Trigger.dev, and all `slice-e-observability-and-privacy.test.tsx`, `cdd:check`, `typecheck`, `lint`, and `next build` gates pass.
spec [0037](docs/specs/0037-pii-safe-observability-and-funnel-analytics.md) · code in `lib/observability/`, `components/providers/`, `app/api/monitoring/`, `next.config.ts`, `proxy.ts`, `instrumentation.ts`, `trigger.config.ts`

- [x] Design it (spec): `/architect Slice E PII-Safe Production Observability & Funnel Analytics` ([0037](docs/specs/0037-pii-safe-observability-and-funnel-analytics.md))
- [x] Build it: `/develop Slice E PII-Safe Production Observability & Funnel Analytics`
  - [x] Milestone 1 (`M1` Shared URL/PII Scrubber `privacy.ts`, Env Validation & Settings Health Card)
  - [x] Milestone 2 (`M2` First-Party `/ingest` Rewrites, CSP `worker-src` & DSN-Locked `POST /api/monitoring`)
  - [x] Milestone 3 (`M3` `VercelTelemetry`, Full-Stack Sentry Configs & Trigger.dev Worker `onFailure`)
  - [x] Milestone 4 (`M4` `<Suspense>` `PostHogPublicProvider` & 5 Non-PII Conversion Funnels)
- [x] Verify it: `/check verify Slice E PII-Safe Production Observability & Funnel Analytics`
- [x] Test it: `/test Slice E PII-Safe Production Observability & Funnel Analytics` ([slice-e-observability-and-privacy.test.tsx](tests/unit/slice-e-observability-and-privacy.test.tsx))

## Slice 58: Entity Graph Repair, Search Console / IndexNow Verification & Canonical Package Sitemap Engine

### 62. Slice 58 · Spec 0038 · Entity Graph Repair, Search Console / IndexNow Verification & Canonical Package Sitemap Engine · done · Beta

Repair live `agency_settings` social and Google Business Profile CID URLs plus Askari 10 `GeoCoordinates` in `TravelAgency` JSON-LD `sameAs`, deduplicate `/group-tickets` corridor slugs in `sitemap.xml`, promote canonical-deduplicated vendor-synced Umrah package combinations into `sitemap.xml` with sibling date-clone canonicalization, and wire Google Search Console / Bing verification meta tags plus dynamic `/:key.txt` IndexNow verification and automated IndexNow pings on publish and sync.
**Done when:** `TravelAgency` JSON-LD includes verified `sameAs` + GBP CID + 5-decimal `GeoCoordinates`, Migration `0011` heals stale social/maps rows, `sitemap.xml` has zero duplicate URLs and exposes canonical-deduplicated active packages, `/api/indexnow-key` serves `/:key.txt`, and `slices-58-61-seo-serp-and-social.test.tsx` passes.
spec [0038](docs/specs/0038-entity-graph-search-console-and-canonical-sitemap.md) · code in `drizzle/0011_repair_agency_social_and_gbp_urls.sql`, `lib/constants/brand.ts`, `lib/seo/`, `app/sitemap.ts`, `app/api/indexnow-key/`, `next.config.ts`

- [x] Design it (spec): `/architect Entity Graph Repair, Search Console / IndexNow Verification & Canonical Package Sitemap Engine` ([0038](docs/specs/0038-entity-graph-search-console-and-canonical-sitemap.md))
- [x] Build it: `/develop Entity Graph Repair, Search Console / IndexNow Verification & Canonical Package Sitemap Engine`
  - [x] Milestone 1 (`M1` Migration `0011`, Canonical `sameAs` Auto-Heal, GBP CID & Askari 10 `GeoCoordinates`)
  - [x] Milestone 2 (`M2` GSC/Bing Verification Meta, `/:key.txt` IndexNow Route & Sync/Studio Auto-Pings)
  - [x] Milestone 3 (`M3` Corridor Slug Dedup & Canonical-Deduplicated Synced Package Sitemap Promotion)
- [x] Verify it: `/check verify Entity Graph Repair, Search Console / IndexNow Verification & Canonical Package Sitemap Engine`
- [x] Test it: `/test Entity Graph Repair, Search Console / IndexNow Verification & Canonical Package Sitemap Engine` ([slices-58-61-seo-serp-and-social.test.tsx](tests/unit/slices-58-61-seo-serp-and-social.test.tsx))

## Slice 59: Programmatic Umrah Facet Spokes & Individual Haramain Hotel Pages

### 63. Slice 59 · Spec 0039 · Programmatic Umrah Facet Spokes (City × Duration / Month / Tier) & Individual Haramain Hotel Pages · done · Beta

Launch whitelisted programmatic Umrah facet spokes (`/umrah-packages/from-[city]/[facet]` across Durations `7-days`, `10-days`, `15-days` [13–16d smart match], `21-days`, `28-days`, rolling active PKT Months, and Tiers `economy`, `3-star`, `4-star`, `5-star`) plus individual Haramain hotel spokes (`/hotels/[city]/[hotelSlug]`) with live DB PKR price floors, flight matrices, `>= 50%` 4-gram Jaccard content uniqueness, crawlable `<Link>` facet pill bars, and zero empty doorway indexing.
**Done when:** `/umrah-packages/from-lahore/15-days` and all active `City × Facet` and `/hotels/[city]/[hotelSlug]` spokes render static/ISR (`revalidate = 3600`) with penalty-free JSON-LD, pass `GB-01`..`GB-06` and Hallmark `sloplint`, and `noIndex` empty facets cleanly.
spec [0039](docs/specs/0039-programmatic-umrah-facets-and-hotel-spokes.md) · code in `lib/seo/umrah-facets.ts`, `lib/seo/hotel-spokes.ts`, `app/(public)/umrah-packages/from-[city]/[facet]/`, `app/(public)/hotels/[city]/[hotelSlug]/`, `components/seo/`

- [x] Design it (spec): `/architect Programmatic Umrah Facet Spokes & Individual Haramain Hotel Pages` ([0039](docs/specs/0039-programmatic-umrah-facets-and-hotel-spokes.md))
- [x] Build it: `/develop Programmatic Umrah Facet Spokes & Individual Haramain Hotel Pages`
  - [x] Milestone 1 (`M1` Whitelisted `umrah-facets.ts` Taxonomy, `15-days` [13–16d] Smart Matcher & Anti-Doorway Guard)
  - [x] Milestone 2 (`M2` `/umrah-packages/from-[city]/[facet]` Route, Upgraded Gateway CTR Titles & Facet `<Link>` Bars)
  - [x] Milestone 3 (`M3` Individual `/hotels/[city]/[hotelSlug]` Pages with Live Package Cross-Links & `Hotel` JSON-LD)
- [x] Verify it: `/check verify Programmatic Umrah Facet Spokes & Individual Haramain Hotel Pages`
- [x] Test it: `/test Programmatic Umrah Facet Spokes & Individual Haramain Hotel Pages` ([slices-58-61-seo-serp-and-social.test.tsx](tests/unit/slices-58-61-seo-serp-and-social.test.tsx))

## Slice 60: Topical Authority `/guides` Hub, 15 Seeded Lahore/Pakistan Umrah Guides & Internal Link Mesh

### 64. Slice 60 · Spec 0040 · Topical Authority /guides Hub, 15 Seeded Lahore/Pakistan Umrah Guides & Internal Link Mesh · done · Beta

Build the Haramain `Read`-mode `/guides` hub and `/guides/[slug]` editorial authority cluster seeded with 15 non-cannibalizing Lahore, Pakistan, and Diaspora Umrah guides (`Article` + `FAQPage` + `BreadcrumbList` JSON-LD, `<ArabicText>`, live DB PKR rate snapshot sidebar, `1200×630` article OG cards, `llms.txt` citation index, and bidirectional spoke ↔ guide contextual links).
**Done when:** `/guides` and all 15 `/guides/[slug]` routes prerender statically (`revalidate = 3600`), pass `GB-01`..`GB-06` and Hallmark `sloplint`, expose `llms.txt` entries, and push contextual `<Link>` anchors into `/umrah-packages/from-lahore/15-days`, `/umrah-packages/from-[city]`, and `/custom-umrah`.
spec [0040](docs/specs/0040-topical-authority-guides-and-link-mesh.md) · code in `lib/seo/guides-catalog.ts`, `app/(public)/guides/`, `components/seo/`, `components/layout/`, `public/llms.txt`

- [x] Design it (spec): `/architect Topical Authority /guides Hub, 15 Seeded Lahore/Pakistan Umrah Guides & Internal Link Mesh` ([0040](docs/specs/0040-topical-authority-guides-and-link-mesh.md))
- [x] Build it: `/develop Topical Authority /guides Hub, 15 Seeded Lahore/Pakistan Umrah Guides & Internal Link Mesh`
  - [x] Milestone 1 (`M1` 15-Guide Structured Catalog `guides-catalog.ts` & `Article` JSON-LD Builder)
  - [x] Milestone 2 (`M2` `Read`-Mode `/guides` Hub, `/guides/[slug]` Article View, Live PKR Sidebar & `1200×630` OG Cards)
  - [x] Milestone 3 (`M3` Header/Footer/`llms.txt`/Sitemap Integration & `<RelatedGuidesStrip />` Internal Link Mesh)
- [x] Verify it: `/check verify Topical Authority /guides Hub, 15 Seeded Lahore/Pakistan Umrah Guides & Internal Link Mesh`
- [x] Test it: `/test Topical Authority /guides Hub, 15 Seeded Lahore/Pakistan Umrah Guides & Internal Link Mesh` ([slices-58-61-seo-serp-and-social.test.tsx](tests/unit/slices-58-61-seo-serp-and-social.test.tsx))

## Slice 61: SEO-Driven Social & Google Business Profile Spotlight Generator & Entity Readiness Panel

### 65. Slice 61 · Spec 0041 · SEO-Driven Social & Google Business Profile Spotlight Generator & Entity Readiness Panel · done · Beta

Add a 1-click *"SEO Package Spotlight"* generator in `/admin/campaigns?tab=social` turning live PostgreSQL Umrah facets (`15 Days from Lahore`, `21 Days Economy`, monthly departures) into Google-SERP-optimized Google Business Profile (`gmb`) Offer/Update posts and Instagram/Facebook/YouTube/TikTok captions with UTM-tagged canonical spoke URLs and Askari 10 NAP blocks, plus an `"seo_entity_graph"` readiness card on `/admin/settings?tab=health`.
**Done when:** staff can generate wholesale-redacted Core 5 + GBP SEO spotlight drafts from live package inventory in `/admin/campaigns?tab=social`, `/admin/settings?tab=health` reports GSC/IndexNow/sameAs/OAuth readiness, and unit + `sloplint` checks pass.
spec [0041](docs/specs/0041-seo-social-gbp-spotlight-and-readiness.md) · code in `lib/social/seo-social-spotlight.ts`, `app/actions/seo-social-spotlight.ts`, `components/admin/campaigns/`, `components/admin/hubs/campaigns-hub-client.tsx`, `components/admin/settings/`

- [x] Design it (spec): `/architect SEO-Driven Social & Google Business Profile Spotlight Generator & Entity Readiness Panel` ([0041](docs/specs/0041-seo-social-gbp-spotlight-and-readiness.md))
- [x] Build it: `/develop SEO-Driven Social & Google Business Profile Spotlight Generator & Entity Readiness Panel`
  - [x] Milestone 1 (`M1` Wholesale-Safe `seo-social-spotlight.ts` Generator & Server Action)
  - [x] Milestone 2 (`M2` 1-Click `"SEO Package Spotlight"` Dialog in `/admin/campaigns?tab=social`)
  - [x] Milestone 3 (`M3` `"seo_entity_graph"` Readiness Audit Card in `/admin/settings?tab=health`)
- [x] Verify it: `/check verify SEO-Driven Social & Google Business Profile Spotlight Generator & Entity Readiness Panel`
- [x] Test it: `/test SEO-Driven Social & Google Business Profile Spotlight Generator & Entity Readiness Panel` ([slices-58-61-seo-serp-and-social.test.tsx](tests/unit/slices-58-61-seo-serp-and-social.test.tsx))

## Slice 62: Post-Trip Google Review Engine, Printable Askari 10 Desk QR & Pakistan NAP Citation Kit

### 66. Slice 62 · Spec 0042 · Post-Trip Google Review Engine, Printable Askari 10 Desk QR & Pakistan NAP Citation Kit · done · Beta

Wire `BRAND_GOOGLE_REVIEW_URL` (`placeid=ChIJMSIefoEPGTkRVNq64NmWRjE`) end to end across Admin Dossier 1-click post-trip WhatsApp & Email review invitations, automated 48h post-return Trigger.dev review outreach (idempotent via `audit_logs`), scannable SVG QR review cards on `/contact` and `/voucher/[token]`, and a self-serve Official Credentials (`NTN`/`DTS`) + Printable Askari 10 Desk QR Placard + 12-Directory Pakistan NAP Citation Kit in `/admin/settings`.
**Done when:** staff can trigger neutral Google review invitations via WhatsApp or Email on approved dossiers, the daily Trigger.dev schedule dispatches at-most-once post-return review emails 48h–14d after `returnDate`, `/contact` and `/voucher/[token]` render scannable Haramain SVG QR cards without fake stars, `/admin/settings` exposes the printable desk QR & 12-directory NAP citation kit, and unit + `sloplint` checks pass.
spec [0042](docs/specs/0042-post-trip-google-reviews-and-local-authority-kit.md) · code in `lib/seo/google-review-qr.ts`, `lib/security/mailer.ts`, `app/actions/google-review-outreach.ts`, `components/admin/applications/post-trip-review-card.tsx`, `components/public/google-review-qr-card.tsx`, `components/admin/settings/local-authority-kit-card.tsx`, `trigger/schedules.task.ts`

- [x] Design it (spec): `/architect Post-Trip Google Review Engine, Printable Askari 10 Desk QR & Pakistan NAP Citation Kit` ([0042](docs/specs/0042-post-trip-google-reviews-and-local-authority-kit.md))
- [x] Build it: `/develop Post-Trip Google Review Engine, Printable Askari 10 Desk QR & Pakistan NAP Citation Kit`
  - [x] Milestone 1 (`M1` Pure SVG Google Review QR Helper, Neutral Outreach Templates & 12-Directory NAP Citation Registry)
  - [x] Milestone 2 (`M2` Admin Dossier 1-Click WhatsApp/Email Review Outreach & Automated 48h Post-Return Trigger.dev Step)
  - [x] Milestone 3 (`M3` Public `/contact` & `/voucher/[token]` Review QR Cards + `/admin/settings` Printable Desk Placard & NAP Kit)
- [x] Verify it: `/check verify Post-Trip Google Review Engine, Printable Askari 10 Desk QR & Pakistan NAP Citation Kit`
- [x] Test it: `/test Post-Trip Google Review Engine, Printable Askari 10 Desk QR & Pakistan NAP Citation Kit` ([slice-62-google-reviews-and-local-authority.test.tsx](tests/unit/slice-62-google-reviews-and-local-authority.test.tsx))

## Slice 63: Google Search Console Indexing Hygiene, Crawl-Budget Guard & Expired-Package Redirect Consolidation

### 67. Slice 63 · Spec 0043 · Google Search Console Indexing Hygiene, Crawl-Budget Guard & Expired-Package Redirect Consolidation · done · Beta

Eliminate Google Search Console crawl-budget leaks, canonical overrides, and directive conflicts: emit `X-Robots-Tag: noindex, nofollow` on parameterized builder/filter query URLs (while keeping clean paths and `?utm_*` campaign links indexable) + `rel="nofollow"` on `/custom-umrah?...` and `/track` internal `<Link>` elements, permanently `308`-redirect expired ephemeral date-hash packages to their evergreen `/umrah-packages/from-[city]/[duration]` spoke (eliminating `noindex` + cross-page canonical conflicts), and add descriptive top-level `name` properties on `BreadcrumbList` JSON-LD.
**Done when:** parameterized `/custom-umrah?...` and `/track` requests emit `X-Robots-Tag: noindex` and carry `rel="nofollow"` on internal anchors, expired vendor date-hash packages `308`-redirect to their matching evergreen spoke while unpriced `noindex` drafts self-canonicalize, `BreadcrumbList` JSON-LD includes a descriptive `name`, and all SEO, `sloplint`, CDD, and build gates pass.
spec [0043](docs/specs/0043-gsc-indexing-hygiene-and-canonical-consolidation.md) · code in `proxy.ts`, `lib/seo/json-ld.ts`, `lib/seo/public-queries.ts`, `app/(public)/umrah-packages/[slug]/page.tsx`, `components/layout/`, `components/public/`, `components/seo/`

- [x] Design it (spec): `/architect Google Search Console Indexing Hygiene, Crawl-Budget Guard & Expired-Package Redirect Consolidation` ([0043](docs/specs/0043-gsc-indexing-hygiene-and-canonical-consolidation.md))
- [x] Build it: `/develop Google Search Console Indexing Hygiene, Crawl-Budget Guard & Expired-Package Redirect Consolidation`
  - [x] Milestone 1 (`M1` Edge `X-Robots-Tag` Parameterized Query & `/track` Guard in `proxy.ts` + Named `BreadcrumbList` JSON-LD)
  - [x] Milestone 2 (`M2` Expired Ephemeral Date-Hash `308` Evergreen Spoke Redirect & Non-Conflicting Self-Canonical `noindex`)
  - [x] Milestone 3 (`M3` `rel="nofollow"` Audit on Internal `/custom-umrah?...` Prefill & `/track` Utility Links)
- [x] Verify it: `/check verify Google Search Console Indexing Hygiene, Crawl-Budget Guard & Expired-Package Redirect Consolidation`
- [x] Test it: `/test Google Search Console Indexing Hygiene, Crawl-Budget Guard & Expired-Package Redirect Consolidation` ([slice-63-gsc-indexing-hygiene.test.tsx](tests/unit/slice-63-gsc-indexing-hygiene.test.tsx))

### 68. Slice 64 · Spec 0044 · Centralized Anti-Burst Two-Phase Drip Vendor Sync & MCP Rate-Limit Hardening · done · Beta

Consolidate four scattered vendor sync scripts into a single canonical, paused-by-default CLI (`npm run vendor:sync` inside `web/` backed by `~/.alramlah-vendor-sync/`) and harden all three B2B vendor MCPs (`upsky-mcp`, `saer-mcp`, `tfctours-mcp`) with `concurrency = 1` human jitter, `maxFlightsToExpand <= 15`, zero `429/5xx` retry storms, and persistent 60-minute circuit breakers across a Two-Phase Snapshot + Priority Drip Queue (`09:00–23:00 PKT`, SHA-256 delta pushes, `autoPublish: true`, and healthy-scan reconciliation).
**Done when:** the 4 redundant sync scripts are retired and blocked by `verify-cdd.mjs`, all 3 sibling MCPs enforce `concurrency = 1` jittered pacing and 60-minute cooldowns (`npm test` & `npm run build` green), `npm run vendor:sync` defaults to `enabled: false` (paused) and passes all priority-queue, seat-patch, delta-pacing, and reconciliation unit tests, and `npm run cdd:check`, `typecheck`, `lint`, and `npm test` pass.
spec [0044](docs/specs/0044-centralized-drip-vendor-sync.md) · code in `scripts/vendor-sync.ts`, `lib/vendor-sync-runner/`, `scripts/verify-cdd.mjs`

- [x] Design it (spec): `/architect Centralized Anti-Burst Two-Phase Drip Vendor Sync & MCP Rate-Limit Hardening` ([0044](docs/specs/0044-centralized-drip-vendor-sync.md))
- [x] Build it: `/develop Centralized Anti-Burst Two-Phase Drip Vendor Sync & MCP Rate-Limit Hardening`
  - [x] Milestone 1 (`M1` Governance Lock-In: `OD-13`, `CONST-SYNC-01`..`03`, `Spec 0044`, and Runbook `RB-11`)
  - [x] Milestone 2 (`M2` Hardened `concurrency = 1` Human Jitter & 60-Minute Circuit Breakers in `saer-mcp`, `upsky-mcp` & `tfctours-mcp`)
  - [x] Milestone 3 (`M3` Unified `web/scripts/vendor-sync.ts` Two-Phase Drip Engine, `~/.alramlah-vendor-sync/` Store & 4-Script Retirement)
  - [x] Milestone 4 (`M4` `verify-cdd.mjs` Script-Sprawl Gate & `AGENTS.md` / `INDEX.md` / `scope.md` Rollup)
- [x] Verify it: `/check verify Centralized Anti-Burst Two-Phase Drip Vendor Sync & MCP Rate-Limit Hardening`
- [x] Test it: `/test Centralized Anti-Burst Two-Phase Drip Vendor Sync & MCP Rate-Limit Hardening` ([vendor-drip-sync-runner.test.ts](tests/unit/vendor-drip-sync-runner.test.ts))

### 69. Slice 65 · Spec 0045 · Jinnah Travels Public API MCP (`jinnah-travels-mcp`) & Fourth-Vendor Drip Sync Integration · done · Beta

Build `C:\dev\jinnah-travels-mcp` as a pure Node 22 `fetch()` MCP server, CLI, and localhost coordinator (`127.0.0.1:8791`) over Jinnah International Travel & Tours' public `GET`-only API v1 (`https://api.jinnahtravel.com/api/v1`) with `4–8s` human jitter, `ratelimit-remaining` guard, and 60-minute circuit breaker, and wire `jinnah` (`jinnah_mcp`, `JNH`, `+PKR 10,000` default Umrah markup) into Drizzle (`0012` migration), `/admin/studio`, all 6 workspace MCP configs, and `npm run vendor:sync` (Phase 1 `/groups` + `/hotels` snapshot + Phase 2 `5`-page `/packages` drip cursor with full-sweep reconciliation, paused by default).
**Done when:** `C:\dev\jinnah-travels-mcp` passes `8/8` CDD gates, `typecheck`, `lint`, hermetic Vitest tests, and `npm run build` (`dist/`), `jinnah_mcp` is registered across Drizzle, seed, Studio, `.mcp.json` configs, and `vendor-sync-runner`, and all `web/` CDD, TypeScript, ESLint, and Vitest gates pass.
spec [0045](docs/specs/0045-jinnah-travels-mcp-and-fourth-vendor-drip-sync.md) · code in `db/schema/suppliers.ts`, `drizzle/0012_add_jinnah_vendor_adapter.sql`, `lib/domain/vendor-sync.ts`, `lib/vendor-sync-runner/`

- [x] Design it (spec): `/architect Jinnah Travels Public API MCP & Fourth-Vendor Drip Sync Integration` ([0045](docs/specs/0045-jinnah-travels-mcp-and-fourth-vendor-drip-sync.md))
- [x] Build it: `/develop Jinnah Travels Public API MCP & Fourth-Vendor Drip Sync Integration`
  - [x] Milestone 1 (`M1` Standalone `C:\dev\jinnah-travels-mcp` Pure Node 22 `GET`-Only MCP, `:8791` Coordinator, Pacer & 8-Gate CDD Repo)
  - [x] Milestone 2 (`M2` Drizzle `jinnah_mcp` Enum + Migration `0012`, `seed.ts` `+PKR 10k` Markup, Studio Badge & 6-Config MCP Mounts)
  - [x] Milestone 3 (`M3` Two-Phase `/groups` Snapshot + Paginated `/packages` Drip Cursor & Full-Sweep Reconciliation in `vendor-sync-runner`)
- [x] Verify it: `/check verify Jinnah Travels Public API MCP & Fourth-Vendor Drip Sync Integration`
- [x] Test it: `/test Jinnah Travels Public API MCP & Fourth-Vendor Drip Sync Integration` ([vendor-drip-sync-runner.test.ts](tests/unit/vendor-drip-sync-runner.test.ts))

## Slice 66: Platform Core Hardening, Reconciliation, Booking Fidelity & Canonical Hotels

### 70. Slice 66 · Spec 0046 · Platform Core Hardening, Reconciliation, Booking Fidelity & Canonical Hotels · done · Beta

Close all 34 Phase 1 audit findings (`E-001`–`E-029`, `E-045`, `E-047`, `E-048`, `E-052`, `E-059`) via Drizzle migration `0013` (`hotel_aliases`, `vendor_catalog_rates`, `commission_deduction_pkr`, `inventory_closed_reason`, nullable hotel stars/distance, `removed_upstream`, widened `selected_hotel_option_code`, `ON DELETE RESTRICT` FKs), `verify-cdd.mjs` Check 9 Drizzle parity gate, canonical Haramain hotel normalization & `mergeHotelsAction`, advisory/row-locked reconciliation with scope flags & zero-double-subtraction seat math, refund/void-netted voucher ledger lookups, `super_admin` toggle & `upstreamSource` redaction guards, `?autoPublish=false`/`3.5 MB`/`GET /config` sync endpoints, booking cache bypass & `0`-infant `pending_quote` safety, and `308` permanent redirects for deactivated vendor packages.
**Done when:** migration `0013` & Check 9 parity gate pass cleanly, canonical hotels & catalog rates link without polluting public sitemaps with unverified entries, all hardened reconciliation/booking/ledger invariants hold under adversarial tests, and CDD, lint, and Vitest suites pass.
spec [0046](docs/specs/0046-platform-core-reconciliation-booking-and-canonical-hotels.md) · code in `db/schema/`, `drizzle/0013_platform_hardening_canonical_hotels_and_vendor_rates.sql`, `lib/domain/{hotel-canonical,vendor-sync,vendor-sync-compact,payment-ledger}.ts`, `lib/seo/package-redirects.ts`, `app/api/admin/vendor-sync/`, `app/actions/`, `scripts/verify-cdd.mjs`

- [x] Design it (spec): `/architect Platform Core Hardening, Reconciliation, Booking Fidelity & Canonical Hotels` ([0046](docs/specs/0046-platform-core-reconciliation-booking-and-canonical-hotels.md))
- [x] Build it: `/develop Platform Core Hardening, Reconciliation, Booking Fidelity & Canonical Hotels`
  - [x] Milestone 1 (`M1` Migration `0013` & `verify-cdd.mjs` Check 9 Drizzle Journal↔Snapshot Parity Gate)
  - [x] Milestone 2 (`M2` Canonical Hotel Normalizer, `hotel_aliases`, `vendor_catalog_rates`, Non-Destructive Seed & `mergeHotelsAction`)
  - [x] Milestone 3 (`M3` Advisory/Row-Locked Reconciliation, Seat/Commission Normalization, Curated Option Pruning & Keyset Backfill)
  - [x] Milestone 4 (`M4` Ledger Refund/Void Lock, RBAC/`upstreamSource` Redaction, `/api/admin/vendor-sync` Stage/`413`/`/config`, Booking & `308` Redirect Fidelity)
- [x] Verify it: `/check verify Platform Core Hardening, Reconciliation, Booking Fidelity & Canonical Hotels`
- [x] Test it: `/test Platform Core Hardening, Reconciliation, Booking Fidelity & Canonical Hotels` ([platform-hardening-spec0046.test.ts](tests/unit/platform-hardening-spec0046.test.ts))

## Slice 67: 4-Vendor MCPs & Centralized Drip Sync Runner Hardening

### 71. Slice 67 · Spec 0047 · 4-Vendor MCPs & Centralized Drip Sync Runner Hardening · done · Beta

Remediate all 87 verified Phase 2 audit findings (`E-030`–`E-043`, `E-066`–`E-138`) across the centralized drip sync runner (`web/lib/vendor-sync-runner/**`, `scripts/vendor-sync.ts`), platform supplier defaults (`web/lib/domain/vendor-sync.ts`, `db/seed.ts`), and all four standalone B2B vendor MCP repositories (`C:\dev\saer-mcp`, `C:\dev\upsky-mcp`, `C:\dev\tfctours-mcp`, `C:\dev\jinnah-travels-mcp`): atomic `linkSync` locking & `state.json.bak` recovery, `>50%` 2-scan drop-ratio breaker + `--force-reconcile`, HTTPS `GET /api/admin/vendor-sync/config`, hidden `PT42M` Win32 Task Scheduler (`38m` soft budget), shared `:8788–:8791` coordinator allowlists & `COOLDOWN_ACTIVE` HTTP `429` symmetry, SAER content-hashed `optionRef` / `SAER_RAW_ALREADY_NET` / complete ticket pagination, UpSky `minSeats: 0` / AJAX settle / `includeCallNow: false` / `includeIncompleteStays: false`, TFC live `selectedGroupTicketId` seat join / `+1,000` `/api/sector/getMargin` / `upsky` Studio staging (`E-111`), and Jinnah `"Fly Jinnah"` redaction preservation / `0` default Umrah markup (`+2,500` infant floor, `E-125`) / `paginationReliable` sweeps.
**Done when:** all 4 MCP repositories pass offline Vitest suites (`184/184` total) + `32/32` CDD gates and `dist/` builds, `web/` runner/engine tests (`vendor-sync-engine.test.ts`, `vendor-drip-sync-runner.test.ts`, `phase2-runner-hardening.test.ts`), `eslint`, `cdd:check` (`9/9`), and `npm run vendor:sync -- status` (`paused`) pass with `0` live vendor requests.
spec [0047](docs/specs/0047-vendor-mcps-and-drip-sync-runner-hardening.md) · code in `lib/vendor-sync-runner/`, `scripts/vendor-sync.ts`, `lib/domain/vendor-sync.ts`, `lib/validations/vendor-sync.ts`, `db/seed.ts`, `C:/dev/{saer,upsky,tfctours,jinnah-travels}-mcp/src/`

- [x] Design it (spec): `/architect 4-Vendor MCPs & Centralized Drip Sync Runner Hardening` ([0047](docs/specs/0047-vendor-mcps-and-drip-sync-runner-hardening.md))
- [x] Build it: `/develop 4-Vendor MCPs & Centralized Drip Sync Runner Hardening`
  - [x] Milestone 1 (`P2-W1` Drip Runner & Platform Seams: `sync.lock`, `state.json.bak`, `>50%` Breaker, HTTPS `/config`, Hidden `PT42M` Scheduler, Jinnah `0` Markup & TFC-UpSky Staging)
  - [x] Milestone 2 (`P2-W2` SAER MCP Hardening: SHA-256 `optionRef`, `failedFlightIds`, Complete Ticket Pagination, `SAER_RAW_ALREADY_NET`, `quint`, WhatsApp Infant Retail & `:8789` Daemon)
  - [x] Milestone 3 (`P2-W3` UpSky MCP Hardening: `minSeats: 0`, AJAX Settle, Row Isolation, Dual-Haram Leads, `compact_view.php` Fare/Sector, Hotel Cleaning & `:8788` Daemon)
  - [x] Milestone 4 (`P2-W4` TFC MCP Hardening: Live Ticket Seat Join, `/api/sector/getMargin`, `"Public"` Filter, `flightGroupKey`, `rateSlabs`, `al-haider` Baggage, Whole-Room Units & `:8790` Daemon)
  - [x] Milestone 5 (`P2-W5` Jinnah MCP Hardening: `"Fly Jinnah"` & Multi-Option Redaction, `public_retail` `portalMeta`, `?group=UG-*` & Pagination, Upstream Alias Normalization, `sold_out`, `orSimilar` & `:8791` Daemon)
  - [x] Milestone 6 (`P2-W6` Governance, Runbook `RB-11`, `scope.md`, `INDEX.md`, `AGENTS.md` & `vendor-sync-engine.test.ts` Alignment)
- [x] Verify it: `/check verify 4-Vendor MCPs & Centralized Drip Sync Runner Hardening`
- [x] Test it: `/test 4-Vendor MCPs & Centralized Drip Sync Runner Hardening` ([phase2-runner-hardening.test.ts](tests/unit/phase2-runner-hardening.test.ts))

## Slice 68: Storefront UX, Hotel Maps & R2 Galleries, Cross-Vendor Dedup, Studio Scale & SEO Hygiene

### 72. Slice 68 · Spec 0048 · Storefront UX, Hotel Maps & R2 Galleries, Cross-Vendor Dedup, Studio Scale & SEO Hygiene · done · Beta

Remediate all **18 remaining Phase 3 audit findings** (`E-016`, `E-044`, `E-046`, `E-048` UI, `E-049`–`E-051`, `E-053`, `E-055`–`E-058`, `E-060`–`E-065`) — completing **138/138 (100%)** closure across Specs `0046`–`0048` — and ship all 3 confirmed UX/product upgrades: dynamic cross-vendor canonical flight & group-ticket deduplication (`lib/umrah/flight-matrix-engine.ts`, `lib/seo/public-queries.ts`) with cheapest active supplier failover and `Math.max` non-summed seats (`E-016`), full Haramain Google Maps links (`googleMapsUrl`, `latitude`/`longitude`, `geo`/`hasMap` JSON-LD) and client `<HotelGalleryLightbox />` R2 photo galleries (`components/public/hotel-gallery-lightbox.tsx`, `E-048` UI, `E-051`, `E-057`), gateway/facet `searchParams` wiring (`E-044`), unified `ART-` vendor code masking (`E-046`), `"unknown"` distance band + `maxPricePkr` + `30s` slim fallback cache (`E-049`, `E-050`), SEO sitemap/`revalidateInventorySeoPaths`/`getPublicUmrahMatrixSnapshot()` hygiene (`E-053`, `E-055`, `E-056`, `E-063`), and server-paginated Admin Studio + Staged Review Queue (`app/actions/studio-queries.ts`), Catalog Unverified/Merge/Swap (`swapCatalogEntityOrderAction`), `UET` corridor badge, CWB stepper, and 4-vendor Inbox parity (`E-058`, `E-060`, `E-061`, `E-064`, `E-065`).
**Done when:** all 3 confirmed UX/product features and 18 Phase 3 findings pass end-to-end verification, `server-actions-authz.test.ts` registers `studio-queries.ts`, and `verify-cdd.mjs` (`9/9`), `eslint` (`0` errors), and Vitest (`phase3-storefront-studio-seo-spec0048.test.ts`, `flight-matrix-and-corridors.test.ts`, `umrah-flight-matrix-resilience.test.ts`) pass cleanly.
spec [0048](docs/specs/0048-storefront-ux-hotel-maps-dedup-studio-scale-and-seo.md) · code in `lib/umrah/{flight-matrix-engine,display-formatters,hotel-availability}.ts`, `lib/domain/hotel-canonical.ts`, `lib/seo/{json-ld,public-queries,package-redirects,revalidate-public,hotel-spokes,umrah-facets}.ts`, `app/(public)/`, `components/public/`, `app/actions/{studio-queries,catalog,vendor-sync}.ts`, `components/admin/{studio,catalog}/`, `app/api/admin/vendor-sync/route.ts`

- [x] Design it (spec): `/architect Storefront UX, Hotel Maps & R2 Galleries, Cross-Vendor Dedup, Studio Scale & SEO Hygiene` ([0048](docs/specs/0048-storefront-ux-hotel-maps-dedup-studio-scale-and-seo.md))
- [x] Build it: `/develop Storefront UX, Hotel Maps & R2 Galleries, Cross-Vendor Dedup, Studio Scale & SEO Hygiene`
  - [x] Milestone 1 (`P3-W1` Cross-Vendor Flight & Ticket Dedup, Distance/Budget Filter, Photo Hydration & Cache Hardening: `E-016`, `E-046`, `E-049`, `E-050`, `E-051`)
  - [x] Milestone 2 (`P3-W2` Storefront UX, Hotel Maps & R2 Lightbox Gallery, Gateway `searchParams`, SEO & JSON-LD Hygiene: `E-044`, `E-048` UI, `E-053`, `E-055`–`E-057`, `E-063`)
  - [x] Milestone 3 (`P3-W3` Admin Studio Scale & Server Pagination, Staged Review Queue, CWB Stepper & 4-Vendor Inbox Parity: `E-058`, `E-060`, `E-064`, `E-065`)
  - [x] Milestone 4 (`P3-W4` Admin Catalog Unverified/Merge/Swap Order & Admin Hidden Flight Option Parity: `E-061`, `E-062`)
  - [x] Milestone 5 (`P3-W5` Spec `0048` Governance, AuthZ Registry & Regression Test Suite: `server-actions-authz.test.ts`, `phase3-storefront-studio-seo-spec0048.test.ts`)
- [x] Verify it: `/check verify Storefront UX, Hotel Maps & R2 Galleries, Cross-Vendor Dedup, Studio Scale & SEO Hygiene`
- [x] Test it: `/test Storefront UX, Hotel Maps & R2 Galleries, Cross-Vendor Dedup, Studio Scale & SEO Hygiene` ([phase3-storefront-studio-seo-spec0048.test.ts](tests/unit/phase3-storefront-studio-seo-spec0048.test.ts))

## Slice 69: Live GSC MCP (`mcp-gsc`), Shared Google SEO Auth & `robots.txt` Hygiene

### 73. Slice 69 · Spec 0049 · Live GSC MCP (`mcp-gsc`), Shared Google SEO Auth & `robots.txt` Hygiene · done · Beta

Integrate one strictly read-only-by-default live Google Search Console MCP (`AminForou/mcp-gsc` `v0.6.0` via audited local clone `services/mcp-gsc` and `uv run`) across all 4 live workspace MCP configs and 2 example templates alongside the 19 existing `seo*` skills (`claude-seo` v2.7.1) without skill collisions or tool bloat; unify both `mcp-gsc` and `seo-google` under a single `~`-expanded external Google Service Account path (`~/.config/claude-seo/alramlah-gsc-sa.json` + `google-api.json`, `GSC_CONFIG_DIR` unset); enforce `gsc` canonical target parity and `GSC_ALLOW_WRITE="false"` / `GSC_ALLOW_DESTRUCTIVE="false"` in `verify-cdd.mjs` Gate 3; codify 4 harvested `$0` operational playbooks (`likely-not-human` bot-spike filter, Difference-in-Differences `56d/7d/28d` release attribution, cache-busted RFC 9309 `robots.txt` edge check, and `seo_lint` AI-trope review lenses + `high-ctr` exemplars) into `RB-12` while deleting rejected `services/Suganthans-GSC-MCP`; remove the non-standard Yandex-only `Host:` directive from `web/app/robots.ts:55` with unit/E2E regression guards; and synchronize `OD-14`, `CONST-SEO-06`, `INDEX.md`, and budget-safe `AGENTS.md` files.
**Done when:** `web/app/robots.ts` omits `host` with passing `GB-03` unit & `J23a` E2E regression guards, all 4 live MCP configs + 2 templates expose read-only `gsc` verified by `verify-cdd.mjs` Gate 3, `uv run --directory services/mcp-gsc --with pytest pytest` passes all `123` collected offline tests (`119` passed, `4` POSIX skips on Windows), `services/Suganthans-GSC-MCP` is deleted, and `npm run cdd:check` (`9/9`), `typecheck`, `eslint`, and Vitest SEO suites pass cleanly.
spec [0049](docs/specs/0049-gsc-mcp-integration-and-robots-hygiene.md) · code in `app/robots.ts`, `tests/seo/gate-b-seo-invariants.test.ts`, `tests/e2e/j23-seo-crawl-and-attribution.spec.ts`, `scripts/verify-cdd.mjs`, `.mcp.json`, `../.mcp.json`, `../.gemini/settings.json`, `../.agents/plugins/al-ramlah-workspace/mcp_config.json`

- [x] Design it (spec): `/architect Live GSC MCP (mcp-gsc), Shared Google SEO Auth & robots.txt Hygiene` ([0049](docs/specs/0049-gsc-mcp-integration-and-robots-hygiene.md))
- [x] Build it: `/develop Live GSC MCP (mcp-gsc), Shared Google SEO Auth & robots.txt Hygiene`
  - [x] Milestone 1 (`Component 1`: RFC 9309 `web/app/robots.ts` `Host:` Removal & Unit/E2E Regression Guards)
  - [x] Milestone 2 (`Component 2`: Multi-Harness `gsc` MCP Registration, `verify-cdd.mjs` Gate 3 Read-Only Parity, `uv sync` Warmup & Rejected Clone Removal)
  - [x] Milestone 3 (`Component 3A`: `Spec 0049`, Runbook `RB-12`, `OD-14`, `CONST-SEO-06`, `scope.md` `#73` & `INDEX.md` Governance)
  - [x] Milestone 4 (`Component 3B`: Budget-Safe `AGENTS.md` Rollup & Drift Reconciliation)
- [x] Verify it: `/check verify Live GSC MCP (mcp-gsc), Shared Google SEO Auth & robots.txt Hygiene`
- [x] Test it: `/test Live GSC MCP (mcp-gsc), Shared Google SEO Auth & robots.txt Hygiene` ([gate-b-seo-invariants.test.ts](tests/seo/gate-b-seo-invariants.test.ts))

## Slice 70: Ephemeral Flight Canonical Consolidation & Al Ramlah Local Authority Playbook

### 74. Slice 70 · Spec 0050 · Ephemeral Flight Canonical Consolidation & Al Ramlah Local Authority Playbook (`RB-13`) · done · Beta

Eliminate commercial Umrah keyword cannibalization between expiring vendor date-hash flight URLs and permanent city/duration spokes (`/umrah-packages/from-<city>/<duration>`): export zero-DB `isEphemeralDateHashPackageSlug` from `lib/seo/slugs.ts`; resolve active upcoming priced ephemeral flights to `noIndex: true`, `followLinks: true`, self-canonical `canonicalPath`, and `evergreenHubPath` while keeping manual/curated packages indexed in `sitemap.xml` and expired flights on clean `308` permanent redirects with zero `noindex` header; exclude ephemeral slugs from `generateStaticParams()`; emit `noindex, follow` in `app/(public)/umrah-packages/[slug]/page.tsx` `generateMetadata()` and render 5-level followed breadcrumbs (`Home -> Umrah Packages -> From <City> -> <Duration> Packages -> <Flight Title>`) plus an evergreen hub CTA; attach `rel="nofollow"` on ephemeral flight links across public board/card components; author permanent Askari 10 Lahore GBP, `0 -> 50` Google reviews, 20-directory NAP, and white-hat backlinks runbook `RB-13`; and expand `PAKISTAN_NAP_CITATION_DIRECTORIES` (`12 -> 20`) plus `AL_RAMLAH_LOCAL_SEO_GROWTH_CHECKLIST` with 1-click UTM copy chips in `/admin/settings`.
**Done when:** active priced ephemeral flights serve `200 OK` with `noindex, follow`, self-canonical, and 5-level evergreen breadcrumbs; expired flights stay `308` with zero `noindex` header; public cards emit `rel="nofollow"` on ephemeral slugs only; `RB-13` and `/admin/settings` expose the 20-directory NAP kit and 4-phase UTM growth checklist with zero `OD-10` violations; and `cdd:check` (`9/9`), `ui:lint`, `eslint`, `typecheck`, and Vitest pass cleanly.
spec [0050](docs/specs/0050-ephemeral-flight-canonical-consolidation-and-local-authority-playbook.md) · code in `lib/seo/{slugs,package-redirects,public-queries,google-review-qr}.ts`, `app/(public)/umrah-packages/[slug]/page.tsx`, `components/public/umrah/umrah-flight-board.tsx`, `components/seo/{hotel-detail-spoke-view,ramadan-2027-view,umrah-package-comparison-table}.tsx`, `components/admin/settings/local-authority-kit-card.tsx`, `docs/audit/runbooks/RB-13-gbp-citations-and-backlinks-playbook.md`

- [x] Design it (spec): `/architect Ephemeral Flight Canonical Consolidation & Al Ramlah Local Authority Playbook` ([0050](docs/specs/0050-ephemeral-flight-canonical-consolidation-and-local-authority-playbook.md))
- [x] Build it: `/develop Ephemeral Flight Canonical Consolidation & Al Ramlah Local Authority Playbook`
  - [x] Milestone 1 (`RB-13`: Permanent Askari 10 GBP, `0 -> 50` Reviews, 20-Directory Citations & White-Hat Backlinks Playbook)
  - [x] Milestone 2 (`Part A`: Ephemeral Flight Self-Canonical `noindex, follow`, `generateStaticParams` Exclusion, 5-Level Evergreen Breadcrumbs & `rel="nofollow"` Board Links)
  - [x] Milestone 3 (`Part B`: 20-Directory Pakistan NAP Expansion & 4-Phase UTM Growth Checklist in `/admin/settings`)
  - [x] Milestone 4 (`QA & Governance`: Spec `0050` Regression Tests, `scope.md` `#74`, `INDEX.md`, `AGENTS.md` & Live Verification)
- [x] Verify it: `/check verify Ephemeral Flight Canonical Consolidation & Al Ramlah Local Authority Playbook`
- [x] Test it: `/test Ephemeral Flight Canonical Consolidation & Al Ramlah Local Authority Playbook` ([slice-70-ephemeral-flight-consolidation-and-local-playbook.test.tsx](tests/unit/slice-70-ephemeral-flight-consolidation-and-local-playbook.test.tsx))

## Slice 71: GSC Indexing Recovery, 17-Hotel Canonical Expansion & Sentry/Trigger.dev Repair

### 75. Slice 71 · Spec 0051 · GSC Indexing Recovery, 17-Hotel Canonical Expansion & Sentry/Trigger.dev Repair · done · Beta

Recover all 63 real live `404`s across Google Search Console indexed pages (`44` purged ephemeral flights + `2` retired legacy packages via slug-parsed `308` fallback, and `17` real ranking Makkah/Madinah hotels via `hotel_aliases` & verified canonical hotel records while keeping junk placeholders `404`), fix the GSC `Product snippets: FAIL` Rich Results error on empty city/duration facets by emitting `@type: "Service"` when no active priced offer exists, align query-param `X-Robots-Tag` to `noindex, follow`, guard GSAP `fromTo()` calls on `/` against `JAVASCRIPT-NEXTJS-7` null `.replace()` crashes, and cut Trigger.dev Cloud Production crons over from the quota-exhausted Neon DB to live Aiven PostgreSQL (`JAVASCRIPT-NEXTJS-2`–`6`).
**Done when:** all `46` missing package URLs `308` cleanly without `noindex` headers, all `17` real hotel URLs serve `200 OK` or `308 → 200 OK`, empty facets pass Rich Results validation (`@type: "Service"`), GSAP guards pass regression tests, Trigger.dev prod crons run `COMPLETED` on Aiven, and `cdd:check`, `ui:lint`, `eslint`, `typecheck`, and Vitest pass cleanly.
spec [0051](docs/specs/0051-gsc-indexing-recovery-hotel-aliases-and-sentry-trigger-repair.md) · code in `lib/seo/{package-redirects,hotel-spokes}.ts`, `lib/domain/hotel-canonical.ts`, `components/seo/umrah-facet-spoke-view.tsx`, `proxy.ts`, `components/public/{hero-slider,marketing-client-islands}.tsx`, `components/motion/haramain-reveal.tsx`

- [x] Design it (spec): `/architect GSC Indexing Recovery, 17-Hotel Canonical Expansion & Sentry/Trigger.dev Repair` ([0051](docs/specs/0051-gsc-indexing-recovery-hotel-aliases-and-sentry-trigger-repair.md))
- [x] Build it: `/develop GSC Indexing Recovery, 17-Hotel Canonical Expansion & Sentry/Trigger.dev Repair`
  - [x] Milestone 1 (`1A`: Slug-Parsed `308` Fallback for Purged Ephemeral Flights & Retired Legacy Packages)
  - [x] Milestone 2 (`1B`: `17` Real Hotel `404` Recovery — Canonical Rules + Transactional DB Aliases & Verified Rows)
  - [x] Milestone 3 (`1C`: Empty Facet `Service`/`Product` JSON-LD Fix & `proxy.ts` Query-Param `noindex, follow`)
  - [x] Milestone 4 (`1D`: Sentry `JAVASCRIPT-NEXTJS-7` GSAP Null Guards, Trigger.dev Production `DATABASE_URL` / `DATABASE_URL_POOLED` Aiven Cutover & Deploy `v20261215.1`, and Sentry `JAVASCRIPT-NEXTJS-2`–`7` Resolved)
- [x] Verify it: `/check verify GSC Indexing Recovery, 17-Hotel Canonical Expansion & Sentry/Trigger.dev Repair`
- [x] Test it: `/test GSC Indexing Recovery, 17-Hotel Canonical Expansion & Sentry/Trigger.dev Repair` ([slice-71-gsc-404-recovery-and-sentry-guard.test.tsx](tests/unit/slice-71-gsc-404-recovery-and-sentry-guard.test.tsx))

## Slice 72: Core Web Vitals (`FCP/LCP/INP`), Singapore (`sin1`) Co-Location, Edge ISR Restoration & Payload/Rage-Click Optimization

### 76. Slice 72 · Spec 0052 · Core Web Vitals (`FCP/LCP/INP`), Singapore (`sin1`) Co-Location, Edge ISR Restoration & Payload/Rage-Click Optimization · done · Beta

Co-locate Vercel serverless functions in Singapore (`sin1`) alongside Aiven PostgreSQL via `vercel.json`, cap Aiven Vercel pools to `max: 1` / `idleTimeoutMillis: 2_000`, restore full Vercel Edge ISR (`x-vercel-cache: HIT`) on `/umrah-packages`, `/umrah-packages/from-[city]`, and `/umrah-packages/[slug]/[facet]` by moving interactive URL filter hydration into a `<Suspense>` client hydrator, add a fail-safe `isDegradedFallback` guard so concurrent crawls never flip valid facets to `noindex`, slash `/group-tickets` and `/` HTML/RSC payloads (capping `CollectionPage` JSON-LD at 40 items + paginating initial SSR cards), fix Mobile/Desktop INP spikes and the `"Earliest Departure"` rage click with `startTransition` and clear active feedback, and reserve explicit mobile hero dimensions to cut `/` CLS.
**Done when:** Vercel routes through `sin1`, `/umrah-packages` & facet spokes serve `x-vercel-cache: HIT` with zero transient `noindex` under 10-request bursts, `/group-tickets` HTML is `< 400 KB`, interactive sort/filter controls use `startTransition` with zero dead-feeling rage-click states, and all local/live gates pass cleanly.
spec [0052](docs/specs/0052-core-web-vitals-sin1-colocation-edge-isr-and-inp-hardening.md) · code in `vercel.json`, `db/index.ts`, `lib/seo/{json-ld,umrah-facets}.ts`, `lib/umrah/flight-matrix-engine.ts`, `app/(public)/{page,group-tickets/page,umrah-packages/page,umrah-packages/from-[city]/page,umrah-packages/[slug]/[facet]/page}.tsx`, `components/public/{group-tickets-explorer,umrah/umrah-flight-board,home/home-search-hero}.tsx`

- [x] Design it (spec): `/architect Core Web Vitals (FCP/LCP/INP), Singapore (sin1) Co-Location, Edge ISR Restoration & Payload/Rage-Click Optimization` ([0052](docs/specs/0052-core-web-vitals-sin1-colocation-edge-isr-and-inp-hardening.md))
- [x] Build it: `/develop Core Web Vitals (FCP/LCP/INP), Singapore (sin1) Co-Location, Edge ISR Restoration & Payload/Rage-Click Optimization`
  - [x] Milestone 1 (`2A`: Singapore `sin1` Vercel Region Pin & Aiven `max: 1` Pool Cap)
  - [x] Milestone 2 (`2B`: Edge ISR Restoration via Client `<Suspense>` Hydrator & `isDegradedFallback` `noindex` Guard)
  - [x] Milestone 3 (`2C`: `40`-Item Ticket JSON-LD Cap, Paginated DOM, `startTransition` INP & `"Earliest Departure"` Active Feedback)
  - [x] Milestone 4 (`2D`: Mobile `/` Hero CLS Height Reservations & RSC Payload Trim)
- [x] Verify it: `/check verify Core Web Vitals (FCP/LCP/INP), Singapore (sin1) Co-Location, Edge ISR Restoration & Payload/Rage-Click Optimization`
- [x] Test it: `/test Core Web Vitals (FCP/LCP/INP), Singapore (sin1) Co-Location, Edge ISR Restoration & Payload/Rage-Click Optimization` ([slice-72-cwv-isr-payload-and-inp-hardening.test.tsx](tests/unit/slice-72-cwv-isr-payload-and-inp-hardening.test.tsx))

## Slice 73: Brand trust, accurate Haramain photos, calm WhatsApp restraint, and clean analytics

### 77. Slice 73 · Spec 0053 · Brand trust, accurate Haramain photos, calm WhatsApp restraint, and clean analytics · done · Beta

Replace mismatched Makkah and Madinah photos with verified locally hosted WebP imagery, unify public headings on `Manrope` while keeping `Marcellus` at normal weight strictly on the `AL RAMLAH` wordmark, update every remaining off site template and design document from emerald to petrol teal, quiet WhatsApp buttons, track every WhatsApp click and missing page cleanly, exclude preview hosts from analytics, and raise the error tunnel size limit to 1 MB.
**Done when:** Makkah and Madinah visuals show verified city accurate photos stored under `public/brand/`, zero legacy emerald values remain in active templates or brand docs, every public WhatsApp click and missing page logs once without preview host noise, the error tunnel accepts envelopes up to 1 MB, and automated and live checks pass.
spec [0053](docs/specs/0053-brand-trust-haramain-photos-cta-restraint-and-telemetry.md) · code in `public/brand/`, `app/`, `components/`, `lib/`

- [x] Design it (spec): `/architect brand trust and clean analytics` ([0053](docs/specs/0053-brand-trust-haramain-photos-cta-restraint-and-telemetry.md))
- [x] Build it: `/develop brand trust and clean analytics`
  - [x] Milestone 1 (`73A`: Verified Makkah, Madinah, and flights WebP assets plus hero slide and fallback cleanup)
  - [x] Milestone 2 (`73B`: `Manrope` heading unification, wordmark lock, token drift fixes, and petrol teal off site and governance sync)
  - [x] Milestone 3 (`73C`: Calm WhatsApp and CTA restraint, delegated click tracking, missing page event, host guard, and Sentry 1 MB tunnel)
- [x] Verify it: `/check verify brand trust and clean analytics`
- [x] Test it: `/test brand trust and clean analytics` ([slice-73-brand-trust-and-telemetry.test.tsx](tests/unit/slice-73-brand-trust-and-telemetry.test.tsx))

## Slice 74: Hotel detail pages, directory rows, and quick room quote drawer

### 78. Slice 74 · Spec 0054 · Hotel detail pages, directory rows, and quick room quote drawer · done · Beta

Turn sparse hotel pages and directory listings into fast, honest decision screens with real PKR packages first, nearby priced alternatives when none match, direct hotel links from the home page and directory, tight rows when photos are missing, and a single step room rate drawer wired to the existing admin inquiries inbox.
**Done when:** non property banners never appear as hotel photos, distance text never repeats the mosque name, each hotel page shows one flat header band with one Google Maps link and packages or nearby priced alternatives right below, the quick drawer saves leads into `/admin/desk?tab=inquiries` with zero database migrations, and mobile detector warnings drop to zero.
spec [0054](docs/specs/0054-hotel-detail-pages-directory-and-quick-room-quote-drawer.md) · code in `lib/domain/hotel-canonical.ts`, `lib/seo/hotel-spokes.ts`, `components/public/`, `components/seo/`, `app/(public)/page.tsx`

- [x] Design it (spec): `/architect hotel pages and quick room quote drawer` ([0054](docs/specs/0054-hotel-detail-pages-directory-and-quick-room-quote-drawer.md))
- [x] Build it: `/develop hotel pages and quick room quote drawer`
  - [x] Milestone 1 (`74A`: Photo sanitizer brand filter, distance phrase helper, nearby priced alternatives query, and quick room quote drawer)
  - [x] Milestone 2 (`74B`: Flat hotel detail header, active packages first, tight directory rows, and direct home hotel links)
  - [x] Milestone 3 (`74C`: Operational cleanup of stale hotel image URLs in PostgreSQL)
- [x] Verify it: `/check verify hotel pages and quick room quote drawer`
- [x] Test it: `/test hotel pages and quick room quote drawer` ([slice-74-hotels-and-quick-quote-drawer.test.tsx](tests/unit/slice-74-hotels-and-quick-quote-drawer.test.tsx))

## Slice 75: Guided progressive custom Umrah builder wizard

### 79. Slice 75 · Spec 0055 · Guided progressive custom Umrah builder wizard · done · Beta

Simplify `/custom-umrah` so families can pick one of four clear modes with optional services tucked behind one disclosure, see a flat scannable layout with no duplicate forward button or unchosen hotel and vehicle defaults, track direct submissions reliably, and keep a pinned compact summary bar on mobile while preserving every Haramain booking rule.
**Done when:** step one fits comfortably without nested card stacks or skipped heading levels, internal wholesale wording and fake hotel fallback images are gone, unchosen hotels and vehicles stay empty until picked with clear review links, direct submissions emit analytics, and all booking rules and tests pass.
spec [0055](docs/specs/0055-guided-progressive-custom-umrah-builder-wizard.md) · code in `components/planner/`, `tests/e2e/j01-j05-public-pilgrim.spec.ts`

- [x] Design it (spec): `/architect guided custom umrah builder wizard` ([0055](docs/specs/0055-guided-progressive-custom-umrah-builder-wizard.md))
- [x] Build it: `/develop guided custom umrah builder wizard`
  - [x] Milestone 1 (`75A`: Opt in planner state defaults, summary card restraint, review jump guards, analytics tracking, and journey two update)
  - [x] Milestone 2 (`75B`: Four primary modes, collapsed service disclosure, flat step one hierarchy, and pinned mobile summary sheet)
  - [x] Milestone 3 (`75C`: Photo safe hotel cards without unverified economy labels and honest unselected picker states)
- [x] Verify it: `/check verify guided custom umrah builder wizard`
- [x] Test it: `/test guided custom umrah builder wizard` ([slice-75-custom-umrah-wizard.test.tsx](tests/unit/slice-75-custom-umrah-wizard.test.tsx))

## Slice 76: Package feeds, home hero, and editorial spoke cleanup

### 80. Slice 76 · Spec 0056 · Package feeds, home hero, and editorial spoke cleanup · done

Trim leftover friction across `/group-tickets`, `/umrah-packages`, `/`, and editorial guide and contact pages by tightening flight corridors, fixing seat wording, collapsing secondary sidebar filters, lifting tiny public text to at least 12px, fixing mobile home tabs, clarifying facet snapshots, and removing duplicated guide and policy sections.
**Done when:** `/group-tickets` shows one corridor row, a visible main heading, and correct singular seat wording, `/umrah-packages` keeps core filters visible with cleaner cards and readable labels, home tabs fit on narrow phones, duplicated guide and Visa Bio blocks are removed, and the contact form includes a WhatsApp same as phone toggle.
spec [0056](docs/specs/0056-package-feeds-home-hero-and-editorial-cleanup.md) · code in `lib/umrah/display-formatters.ts`, `app/(public)/`, `components/public/`, `components/seo/`

- [x] Design it (spec): `/architect package feeds and editorial cleanup` ([0056](docs/specs/0056-package-feeds-home-hero-and-editorial-cleanup.md))
- [x] Build it: `/develop package feeds and editorial cleanup`
  - [x] Milestone 1 (`76A`: Display helpers, group tickets header and corridor strip, Umrah board disclosures, and twelve pixel floor)
  - [x] Milestone 2 (`76B`: Home hero mobile tabs, upcoming departures cards, and deduplicated guides, visa, and contact pages)
  - [x] Milestone 3 (`76C`: Unit tests, responsive table warning fix, and regression verification)
- [x] Verify it: `/check verify package feeds and editorial cleanup`

## Slice 77: Public storefront post critique polish

### 81. Slice 77 · Spec 0057 · Public storefront post critique polish · done

Resolve the highest impact findings from the post overhaul dual agent critique across the public storefront: switch the home page header to the same solid sticky bar used on sub pages, move popular flight corridors below the live group tickets list while fixing mobile date strip clipping, restore primary button contrast and walking distance cues on Umrah package cards, tighten hotel directory pills, fix the custom builder progress bar scrollbar glyph and mobile sticky bar, replace technical wording and remaining pluralization glitches, and remove nested main landmarks.
**Done when:** the home header never flashes transparent over scrolled cards, group tickets show live departures near the top with readable baggage and times, the remaining seven seat counts handle singular grammar, the custom builder progress bar has no scrollbar arrow and offers a mobile continue button, all fourteen child pages avoid nested main landmarks, and all checks pass.
spec [0057](docs/specs/0057-public-storefront-post-critique-polish.md) · code in `components/layout/public-header.tsx`, `components/ui/progress.tsx`, `components/planner/`, `components/public/`, `components/seo/`, `app/(public)/`

- [x] Design it (spec): `/architect public storefront post critique polish` ([0057](docs/specs/0057-public-storefront-post-critique-polish.md))
- [x] Build it: `/develop public storefront post critique polish`
  - [x] Milestone 1 (`77A`: Solid sticky home header, builder progress and mobile bar polish, plain English copy, and tighter hotel rows)
  - [x] Milestone 2 (`77B`: Group tickets above the fold layout, Umrah CTA contrast and distance cues, seven seat plurals, and fourteen nested main fixes)
  - [x] Milestone 3 (`77C`: Unit regression suite, build verification, and live smoke check)
- [x] Verify it: `/check verify public storefront post critique polish`

## Slice 78: Repository housekeeping, corridor route guard, and hotel image validation

### 82. Slice 78 · Spec 0058 · Repository housekeeping, corridor route guard, and hotel image validation · done

Land the seven pending vendor sync hardening files in their own verified commit without altering local sync settings, add the seven missing regional Gulf airport codes including Ras Al Khaimah, guard corridor queries and ticket cards so unmapped airport pairs never emit broken links, align admin hotel image URL checks with public storefront display rules, and reconcile three stale automated tests with a new regression suite.
**Done when:** the seven vendor sync files live in their own verified commit, all seven regional Gulf airport codes resolve cleanly, unmapped airport pairs are omitted from sitemaps and rendered as plain text on ticket cards, admin hotel image saves reject insecure or placeholder links, and all checks pass.
spec [0058](docs/specs/0058-repo-housekeeping-corridor-guard-and-hotel-media-validation.md) · code in `lib/seo/`, `components/public/group-tickets-explorer.tsx`, `app/actions/catalog.ts`, `components/admin/catalog/hotel-dialog.tsx`

- [x] Design it (spec): `/architect repository housekeeping and corridor guard` ([0058](docs/specs/0058-repo-housekeeping-corridor-guard-and-hotel-media-validation.md))
- [x] Build it: `/develop repository housekeeping and corridor guard`
  - [x] Milestone 1 (Dedicated commit `bd55fd5` for seven verified vendor sync files, local sync config left untouched)
  - [x] Milestone 2 (Seven missing Gulf airport codes, validated corridor slug helper, sitemap and card missing page guards)
  - [x] Milestone 3 (Admin hotel photo URL alignment, three stale unit test updates, and regression suite)
- [x] Verify it: `/check verify repository housekeeping and corridor guard`

## Slice 79: Travel grade calendars, date pickers, and consistent date formatting

### 83. Slice 79 · Spec 0059 · Travel grade calendars, date pickers, and consistent date formatting · done · Beta

Upgrade every public calendar, date picker, and date fare ribbon across the storefront with shared Pakistan timezone date helpers, viewport safe popovers, tactile desktop two month and mobile one month calendars with compact lowest PKR fare hints, a jump to next available control, a departure month and date picker on the home Umrah search tab backed by a cached public flight departures endpoint, filter aware search ribbons, linked arrival to departure stay window highlighting with the ninety inclusive day visa cap, compound themed pickers replacing both native browser date inputs, and consistent day month year formatting across every card, drawer, tracker, portal, and voucher.
**Done when:** every calendar cell meets comfortable touch targets with at least twelve pixel fare text, zero popovers clip on mobile or desktop viewports, empty and past dates are disabled consistently, the home Umrah departure picker filters full paginated inventory without adding query parameters to static pages, stay window ranges and the ninety inclusive day visa ceiling render clearly, zero native browser date inputs remain on public forms while keeping existing passport verification tests compatible, and all automated and live checks pass.
spec [0059](docs/specs/0059-travel-grade-calendars-and-date-pickers.md) · code in `lib/domain/date-formatters.ts`, `app/api/public/umrah-flights/route.ts`, `components/ui/`, `components/public/`, `components/planner/`, `components/seo/`, `app/(public)/`

- [x] Design it (spec): `/architect travel grade calendars and date pickers` ([0059](docs/specs/0059-travel-grade-calendars-and-date-pickers.md))
- [x] Build it: `/develop travel grade calendars and date pickers`
  - [x] Milestone 1 (`79A`: Shared Pakistan timezone date helpers, viewport safe popover, tactile calendar with fare hints, and reusable themed picker)
  - [x] Milestone 2 (`79B`: Home hero departure and range pickers, cached flight departures endpoint, synchronized Umrah board, and filter aware group tickets ribbon)
  - [x] Milestone 3 (`79C`: Linked planner and visa stay window ranges, ninety inclusive day visa cap, native date input replacements, and public date formatting sweep)
- [x] Verify it: `/check verify travel grade calendars and date pickers`
- [x] Test it: `/test travel grade calendars and date pickers` ([slice-79-calendars-and-date-pickers.test.tsx](tests/unit/slice-79-calendars-and-date-pickers.test.tsx))

## Slice 80: Home page visual refinement, transparent scroll header, unified tracker, and SEO copy cleanup

### 84. Slice 80 · Spec 0060 · Home page visual refinement, transparent scroll header, unified tracker, and SEO copy cleanup · done

Restore the transparent-to-frosted-solid fixed header on the home page only (with strengthened hero scrim and top clearance, superseding Spec 0057 AC-1), collapse the eight alternating white and grey home bands onto one calm warm canvas, narrow the featured hotels header to two non-wrapping hotel links with Ziyarat links tucked cleanly below the grid, replace the boxed multi-color booking tracker with a two-tone petrol and white anchor above a unified neutral hairline-divided loaded dossier, and rewrite home, tracker, seed, and live CMS hero slide copy to plain-English SEO-first phrasing.
**Done when:** the home header floats transparently at scroll top and transitions smoothly to frosted petrol teal on scroll while inner pages remain solid sticky, all home content sections sit on Warm Canvas with crisp white cards, featured hotels never wraps its header buttons, the tracker anchor and loaded dossier pass all existing E2E and WCAG checks, live hero slides and copy are updated, and CI passes 10/10.
spec [0060](docs/specs/0060-home-header-hotels-tracker-and-copy-refinement.md) · code in `components/layout/public-header.tsx`, `components/public/home/home-search-hero.tsx`, `app/(public)/page.tsx`, `app/(public)/track/page.tsx`, `components/public/status-tracker.tsx`, `db/seed.ts`

- [x] Design it (spec): `/architect home page visual refinement and copy cleanup` ([0060](docs/specs/0060-home-header-hotels-tracker-and-copy-refinement.md))
- [x] Build it: `/develop home page visual refinement and copy cleanup`
  - [x] Milestone 1 (`80A`: Transparent-to-frosted header on `/`, hero scrim/clearance, and updated hero slide copy in fallbacks & `db/seed.ts`)
  - [x] Milestone 2 (`80B`: Single Warm Canvas home rhythm, Featured Hotels 2-link header + bottom Ziyarat strip, and plain-English SEO copy)
  - [x] Milestone 3 (`80C`: `StatusTracker` two-tone anchor and unified neutral hairline-divided loaded dossier)
- [x] Verify it: `/check verify home page visual refinement and copy cleanup` ([slice-80-home-refinement-and-tracker.test.tsx](tests/unit/slice-80-home-refinement-and-tracker.test.tsx))

## Slice 81: National and city Umrah duration and facet spokes redesign

### 85. Slice 81 · Spec 0061 · National and city Umrah duration and facet spokes redesign · done

Unify all four national duration pages (`/umrah-packages/7-days`, `/10-days`, `/15-days`, `/21-days`) and all city facet pages (`/umrah-packages/from-[city]/[facet]`) onto the single row `PublicPageHeader` and inline pill switcher, add `lockedDurations` support to `UmrahFlightBoard` to eliminate pre selected duration chip and sidebar clutter, replace the empty `0 Active` fallback with a catalog backed `FlexibleDurationShowcase` (daily departure configurator plus real photo verified Makkah and Madinah hotels), move smart non dead end city cards below the fold, and rewrite all duration and facet copy into plain English.
**Done when:** all national duration and city facet spokes render the unified results first shell on mobile, tablet, and desktop, `0` flight spokes render `FlexibleDurationShowcase` with real catalog hotel photos and prefilled `/custom-umrah` deep links, `15-days` and `21-days` hide locked duration chip clutter, all `sloplint`, typecheck, lint, unit, and `cdd:check` gates pass, and visual screenshots are verified locally.
spec [0061](docs/specs/0061-umrah-duration-and-facet-spokes-redesign.md) · code in `components/seo/umrah-national-duration-spoke-view.tsx`, `components/seo/umrah-facet-spoke-view.tsx`, `components/public/umrah/flexible-duration-showcase.tsx`, `components/public/umrah/umrah-flight-board.tsx`, `lib/seo/umrah-facets.ts`, `app/(public)/umrah-packages/[slug]/page.tsx`, `app/(public)/umrah-packages/[slug]/[facet]/page.tsx`

- [x] Design it (spec): `/architect national Umrah duration pages redesign` ([0061](docs/specs/0061-umrah-duration-and-facet-spokes-redesign.md))
- [x] Build it: `/develop national and city Umrah duration spokes redesign`
  - [x] Milestone 1 (`81A`: `lockedDurations` in `UmrahFlightBoard` + plain English duration and facet copy in `lib/seo/umrah-facets.ts`)
  - [x] Milestone 2 (`81B`: `FlexibleDurationShowcase` daily departure configurator, visual night split strip, and verified Haramain hotel cards)
  - [x] Milestone 3 (`81C`: Redesigned `UmrahNationalDurationSpokeView` and `UmrahFacetSpokeView`, smart below the fold city cards, and 2 column trip/airline summary + FAQs)
- [x] Verify it: `/check verify national and city Umrah duration spokes redesign` ([slice-81-umrah-duration-and-facet-redesign.test.tsx](tests/unit/slice-81-umrah-duration-and-facet-redesign.test.tsx))

## Slice 82: Admin portal workflow, social media accounts and posts, automatic publishing pipeline, and content calendar setup

### 86. Slice 82 · Admin portal workflow, social media accounts and posts, automatic publishing pipeline, and content calendar setup · dropped · Beta

De-scoped per locked Owner Decision `D-07` (`web/docs/redesign-notebook/00-DECISIONS-AND-OPEN-QUESTIONS.md`) and Spec `0077` (in-app Social Scheduler decommissioned in favor of native 3-Template 4K Poster/PDF Studio `D-06` and external `content/` Composio workflows).

- [ ] Design it (spec): `/architect admin social auto publish and calendar setup` *(dropped — superseded by Spec 0077)*

## Slice 83: Sync data integrity, immutable inquiry snapshots & pricing safety

### 87. Slice 83 · Spec 0062 · Sync data integrity, immutable inquiry snapshots & pricing safety · done · Beta

Land additive Drizzle migration `0014` (`upstream_source`, `price_basis`, `lock_retail_prices`, `lock_curated_hotels`, `inquiry_snapshot_json`, `children_without_bed`, `vendor_sync_runs`, `vendor_sync_settings`, `inventory_revision`), unify supplier markup/commission recalculation strictly gating `commissionDeductionPkr` to `upstream_source === "commission"`, lock manual Studio retail prices and curated hotels against sync overwrites, fix the `E-111` published-ticket re-stage loop, enforce write-once `Tier 0` inquiry snapshots across vouchers and trackers (hard-deleting `Tier 4` lead master hotel substitution), strip all 6 wholesale visa `*Sar` columns from public RSC payloads, remove the unauthenticated `inspectPgErrorCodeForDiagnostics` Server Action export, and harden `T-061` staff vendor masking.
**Done when:** migration `0014` applies cleanly to `.env.audit` with `15/15` Drizzle parity, all P0 pricing/lock/`E-111`/snapshot/voucher/redaction criteria pass unit and integration tests, and `next typegen`, `typecheck`, `lint`, `npm test`, `npm run build`, and `npm run cdd:check` (`9/9`) all pass.
spec [0062](docs/specs/0062-sync-data-integrity-immutable-snapshots-and-pricing-safety.md) · code in `db/schema/`, `drizzle/0014_*`, `lib/domain/`, `app/actions/`, `app/admin/`, `components/seo/`

- [x] Design it (spec): `/architect sync data integrity immutable snapshots and pricing safety` ([0062](docs/specs/0062-sync-data-integrity-immutable-snapshots-and-pricing-safety.md))
- [x] Build it: `/develop sync data integrity immutable snapshots and pricing safety`
  - [x] Milestone 1 (`62A`: Drizzle schema extensions, JSONB parsers, and migration `0014` generated with `15/15` snapshot parity)
  - [x] Milestone 2 (`62B`: Unified commission-safe recalculator, manual price/hotel locks, `E-111` published ticket fix, and `inventory_revision` bumps)
  - [x] Milestone 3 (`62C`: Write-once `inquiry_snapshot_json`, `children_without_bed`, and `Tier 0` authoritative voucher/tracker resolution)
  - [x] Milestone 4 (`62D`: Public visa `*Sar` redaction, removal of unauthenticated `inspectPgErrorCodeForDiagnostics`, and `T-061` staff vendor masking)
- [x] Verify it: `/check verify sync data integrity immutable snapshots and pricing safety` (`typecheck`, `lint`, `build`, `cdd:check` 9/9)
- [x] Test it: `/test sync data integrity immutable snapshots and pricing safety` (`95/95` unit tests across `spec-0062-*.test.ts` + regression suites; `.env.audit` live PG apply pending Docker start)
- [x] Review it: `/check review sync data integrity immutable snapshots and pricing safety` ([2026-12-21-spec-0062.md](docs/reviews/2026-12-21-spec-0062.md) — Approve with nits, `0` Blockers / `0` Majors)

## Slice 84: Drip sync runner hardening, per-row quarantine, cache coherence & expiry sweep

### 88. Slice 84 · Spec 0063 · Drip sync runner hardening, per-row quarantine, cache coherence & expiry sweep · done · Beta

Harden `npm run vendor:sync` against stale-lock TOCTOU races, infinite UpSky hotel-rate polling, exact-string drop-ratio breaker deadlocks, `--stage-only` hash poisoning, fail-open `/config` fetches, untimeouted `LocalCore` calls, over-broad cooldown regexes, and `3.5MB` chunk overruns; add `maxDuration = 60`, per-row Zod/domain quarantine, `publish-staged` advisory locks, `vendor_sync_runs` logging, and `group_tickets.is_active = false` closure parity; eliminate `75`-minute multi-lambda `globalThis` staleness via `agency_settings.inventory_revision`; add national duration spokes to revalidation and fix `sitemap.ts` `umrahUpdatedAt`; and ship a Trigger.dev nightly PKT expiry sweep while preserving `dismissed` sync items.
**Done when:** all `AC-1`–`AC-5` tests pass, `next typegen`, `typecheck`, `lint`, Vitest, `npm run build`, `npm run cdd:check` (`9/9`), and independent `/check review` pass with zero blockers or majors.
spec [0063](docs/specs/0063-runner-hardening-per-row-quarantine-cache-and-expiry.md) · code in `lib/vendor-sync-runner/`, `scripts/vendor-sync.ts`, `app/api/admin/vendor-sync/`, `lib/validations/vendor-sync.ts`, `lib/domain/vendor-sync.ts`, `lib/umrah/flight-matrix-engine.ts`, `lib/seo/revalidate-public.ts`, `app/api/public/umrah-flights/route.ts`, `app/sitemap.ts`, `trigger/schedules.task.ts`

- [x] Design it (spec): `/architect runner hardening per row quarantine cache and expiry` ([0063](docs/specs/0063-runner-hardening-per-row-quarantine-cache-and-expiry.md))
- [x] Build it: `/develop runner hardening per row quarantine cache and expiry`
  - [x] Milestone 1 (`63A`: Runner lock TOCTOU + `.reclaim` guard, SIGINT/SIGTERM, UpSky hotel polling, fail-closed `/config`, `LocalCore` single-deadline timeout, tightened cooldown regex, band drop-breaker, post-fit hashing, `--stage-only` isolation, `3.5MB` chunk budget, `/runs` telemetry)
  - [x] Milestone 2 (`63B`: API `maxDuration=60`, per-row Zod/domain quarantine, `publish-staged` sorted advisory locks, `vendor_sync_runs` endpoint, `/config` PKT clock + settings, `group_tickets.is_active=false` closure parity)
  - [x] Milestone 3 (`63C`: Cross-lambda `inventory_revision` cache key, `/api/public/umrah-flights` `s-maxage=30`, national duration hub revalidation, `sitemap.ts` `umrahUpdatedAt`, Trigger.dev `dismissed` preservation & nightly PKT expiry sweep)
- [x] Verify it: `/check verify runner hardening per row quarantine cache and expiry` (`typecheck`, `lint`, `build`, `cdd:check` 9/9)
- [x] Test it: `/test runner hardening per row quarantine cache and expiry` (`spec-0063-*.test.ts` + full unit suites passing)
- [x] Review it: `/check review runner hardening per row quarantine cache and expiry` ([2026-12-21-spec-0063.md](docs/reviews/2026-12-21-spec-0063.md) — Pass 2 Approve with nits, `0` Blockers / `0` Majors)

## Slice 85: 4-MCP data-integrity & contract unification (`upsky`, `tfctours`, `jinnah`, `saer`)

### 89. Slice 85 · Spec 0064 · 4-MCP data-integrity & contract unification · done · Beta

Eliminate all 15 forensic MCP parsing, completeness, and schema-drift defects (`MCP-01`–`MCP-15`) across `upsky-mcp`, `tfctours-mcp`, `jinnah-travels-mcp`, `saer-mcp`, and `web/`: extend `CompactHotelTuple` v2 (`orSimilar`, `googleMapsUrl`, `latitude`, `longitude`, `vendorHotelRef`, 3-leg `stays[]`) and `alRamlahVendorSyncPayloadV2Schema`, filter expired/inverted tickets and drop dead `bahrain_one_way` in the runner, restore `90.2%` UpSky transport + `PKR 72,000` infant base net + 3-leg stays, restore TFC `ecrm`/`upsky` visa/transport + `"Meal Included"` + `ecrm` hotel distances + safe calculator parsing, restore `57.36%` hidden Jinnah seats + clamped-page detection + coordinator lock enforcement, and fix SAER `max(160)` truncation + CWB/infant pricing.
**Done when:** all 4 MCP repos build and pass typecheck/lint/tests, `web/` `spec-0064-mcp-contract-unification.test.ts` + full release gates (`typecheck`, `lint`, Vitest, `build`, `cdd:check` `9/9`) pass, and independent `/check review` approves with zero blockers or majors.
spec [0064](docs/specs/0064-four-mcp-data-integrity-and-contract-unification.md) · code in `lib/validations/vendor-sync.ts`, `lib/domain/vendor-sync-compact.ts`, `lib/vendor-sync-runner/`, `C:\dev\upsky-mcp`, `C:\dev\tfctours-mcp`, `C:\dev\jinnah-travels-mcp`, `C:\dev\saer-mcp`

- [x] Design it (spec): `/architect four mcp data integrity and contract unification` ([0064](docs/specs/0064-four-mcp-data-integrity-and-contract-unification.md))
- [x] Build it: `/develop four mcp data integrity and contract unification`
  - [x] Milestone 1 (`64A`: `web/` v2 Zod schema, lossless `CompactHotelTuple` v2, runner ticket filter, `bahrain_one_way` removal & `exportAlramlah` unification)
  - [x] Milestone 2 (`64B`: `C:\dev\upsky-mcp` `MCP-01`/`02`/`04`/`10` fixes, `UPV813` fallback, QA filter, token cleanup & v2 schema parity — `60/60` tests)
  - [x] Milestone 3 (`64C`: `C:\dev\tfctours-mcp` `MCP-05`/`06`/`07`/`11`/`12` fixes, `exportAlramlah` alias, `session.ts` pacing & v2 schema parity — `54/54` tests)
  - [x] Milestone 4 (`64D`: `C:\dev\jinnah-travels-mcp` `MCP-08`/`09`/`13` fixes, `"850 MERTER"`, `mealIncluded: null`, geo/images & `airlineIataCode.max(3)` — `45/45` tests)
  - [x] Milestone 5 (`64E`: `C:\dev\saer-mcp` `MCP-14`/`15` fixes, `max(160)` truncation, date/CWB/infant fixes & v2 schema parity — `60/60` tests)
- [x] Verify it: `/check verify four mcp data integrity and contract unification` (`typecheck`, `lint`, `build`, `cdd:check` `9/9` + all 4 MCP builds)
- [x] Test it: `/test four mcp data integrity and contract unification` (`439/439` `web/` unit tests + `219/219` MCP tests passing)
- [x] Review it: `/check review four mcp data integrity and contract unification` ([2026-12-21-spec-0064.md](docs/reviews/2026-12-21-spec-0064.md) — Approve with nits, `0` Blockers / `0` Majors)

## Slice 86: 5-vendor architecture (`VENDOR_REGISTRY`), `rahimia-mcp` (`:8792`), migration `0015` & `E-111` cutover

### 90. Slice 86 · Spec 0065 · 5-vendor architecture, `rahimia-mcp` (`:8792`), migration `0015` & `E-111` cutover · done · Beta

Introduce canonical `web/lib/domain/vendor-registry.ts` (de-hardcoding 29 files and eliminating the `orchestrator.ts` `tfc` fallthrough), land Drizzle Migration `0015` (`uq_hotel_aliases_supplier_vendor_ref`, `hotels.is_verified DEFAULT false`, `vendor_sync_runs` index, `drop_breaker_ratio` `CHECK`, `vendor_sync_items` indexes), seed Rahimia Group (`isActive: false`) + `12/12` `HotelOid` aliases, harden `hotel-canonical.ts` (`H-02`–`H-07`), generalize `E-111` (`ecrm` -> `rahimia_mcp`) with zero-downtime cutover/failover, extend `verify-cdd.mjs` Gate 3 for 5-MCP parity, and build `C:\dev\rahimia-mcp` (`:8792`, `R-01`–`R-10`).
**Done when:** `C:\dev\rahimia-mcp` builds and passes offline `R-01`–`R-10` tests, Migration `0015` chains `16/16`, `web/` `spec-0065-*` + full release gates (`typecheck`, `lint`, Vitest, `build`, `cdd:check` `9/9`) pass, and independent `/check review` approves with zero blockers or majors.
spec [0065](docs/specs/0065-five-vendor-registry-rahimia-mcp-and-cutover.md) · code in `lib/domain/vendor-registry.ts`, `db/schema/`, `drizzle/0015_*`, `db/seed.ts`, `lib/domain/`, `lib/vendor-sync-runner/`, `app/actions/`, `components/admin/`, `scripts/verify-cdd.mjs`, `C:\dev\rahimia-mcp`

- [x] Design it (spec): `/architect five vendor registry rahimia mcp and cutover` ([0065](docs/specs/0065-five-vendor-registry-rahimia-mcp-and-cutover.md))
- [x] Build it: `/develop five vendor registry rahimia mcp and cutover`
  - [x] Milestone 1 (`65A`: Migration `0015` `16/16` parity, Rahimia supplier + `12/12` `HotelOid` alias seed, 5-MCP workspace configs & `verify-cdd.mjs` Gate 3 parity)
  - [x] Milestone 2 (`65B`: Single-source `VENDOR_REGISTRY`, 5-vendor validations/masking/SQL `REGEXP_REPLACE`, `E-111` `ecrm` cutover/failover & `hotel-canonical.ts` hardening)
  - [x] Milestone 3 (`65C`: 5-vendor drip runner wiring + exhaustive `never` check + Admin UI/Actions de-hardcoding)
  - [x] Milestone 4 (`65D`: Brand-new `C:\dev\rahimia-mcp` pure HTTP MCP server `:8792` implementing `R-01`–`R-10` — `37/37` offline tests & `dist/index.js`)
- [x] Verify it: `/check verify five vendor registry rahimia mcp and cutover` (`typecheck`, `lint`, `build`, `cdd:check` `9/9` + `rahimia-mcp` build)
- [x] Test it: `/test five vendor registry rahimia mcp and cutover` (`spec-0065` `17/17`, `web/` full unit suites + `37/37` `rahimia-mcp` tests passing; `.env.audit` live PG apply pending Docker start)
- [x] Review it: `/check review five vendor registry rahimia mcp and cutover` ([2026-12-21-spec-0065.md](docs/reviews/2026-12-21-spec-0065.md) — Pass 2 Approve with nits, `0` Blockers / `0` Majors / `0` Minors)

## Slice 87: Policy-compliant multi-vendor dedup, per-tier winner engine & public truthfulness

### 91. Slice 87 · Spec 0066 · Policy-compliant dedup, per-tier winner engine & public truthfulness · done · Beta

Implement deterministic Direct-Beats-Reseller + lowest-net per-tier winner selection (`vendor-winner-comparator.ts`) with public-safe `tierWinners` attribution (zero net/vendor serialization), eliminate `Math.max(seats)` phantom seats and `flatMap`/`some` inclusion bleed on Umrah flights and Group Tickets, add `307` sibling failover and curated-deactivation redirects (`package-redirects.ts`), enforce whole-room multiple rules (`2x`/`3x`/`4x`/`5x`) across UI and Server Actions, render Madinah `"or similar"` badges and 3-leg `MAK->MAD->MAK` split stays in UI and JSON-LD, and embed compact masked `ART-` references in direct `wa.me` CTAs and `QuickHotelQuoteDrawer`.
**Done when:** all `AC-1`–`AC-3` tests pass, `npm run ui:lint`, `next typegen`, `typecheck`, `lint`, full Vitest unit suite, `npm run build`, `npm run cdd:check` (`9/9`), and independent `/check review` pass with zero blockers or majors.
spec [0066](docs/specs/0066-policy-compliant-dedup-and-public-truthfulness.md) · code in `lib/umrah/`, `lib/seo/`, `app/actions/`, `app/(public)/umrah-packages/[slug]/`, `components/public/`

- [x] Design it (spec): `/architect policy compliant dedup and public truthfulness` ([0066](docs/specs/0066-policy-compliant-dedup-and-public-truthfulness.md))
- [x] Build it: `/develop policy compliant dedup and public truthfulness`
  - [x] Milestone 1 (`66A`: Pure `vendor-winner-comparator.ts`, normalized `canonical_flight_key`, option-scoped `PublicFlightHotelOptionDto`, `tierWinners` & `backup_standby` failover in `flight-matrix-engine.ts`)
  - [x] Milestone 2 (`66B`: Group ticket dedup without `Math.max` + `backupOffers`, whole-room multiple Server Action guards, cross-vendor booking routing, `307` sibling failover redirects & N-leg split-stay JSON-LD)
  - [x] Milestone 3 (`66C`: Public storefront UI truthfulness — Madinah `orSimilar`, 3-leg split stays, option-scoped seats/inclusions, `tierWinners` room switching, ticket backup selection & compact `wa.me` CTAs)
- [x] Verify it: `/check verify policy compliant dedup and public truthfulness` (`ui:lint` `0` FAIL, `typecheck`, `lint`, `build`, `cdd:check` `9/9`)
- [x] Test it: `/test policy compliant dedup and public truthfulness` (`spec-0066` `18/18` executable tests + full `59`-file unit suite passing)
- [x] Review it: `/check review policy compliant dedup and public truthfulness` ([2026-12-21-spec-0066.md](docs/reviews/2026-12-21-spec-0066.md) — Pass 2 Approve with nits, `0` Blockers / `0` Majors / `0` Minors)

## Slice 88: Admin fulfillment workbench, drift gate, reassign/swap, studio sync control plane & catalog wholesale benchmarks

### 92. Slice 88 · Spec 0067 · Admin fulfillment workbench, drift gate & sync control plane · done · Beta

Close all remaining operational admin defects (`ADM-04`, `ADM-05`, `ADM-06`, `ADM-08`, `ADM-09`, `ADM-11`, `ADM-12`) across Desk, Studio, Catalog, and Settings: render authoritative Tier-0 `inquiry_snapshot_json` hotels/stays/pricing in `ApplicationDossier` and `ApplicationQuickDrawer`, surface `super_admin`-only upstream vendor metadata, live drift alerts, and Backup Vendors Drawer (with strict `T-061` staff redaction), enforce `confirmVendorDrift` approval gating, add `reassignUnapprovedApplicationInventoryAction` and complete `swapApprovedApplicationInventoryAction` (updating supplier/net/refs/dates + `swapHistory[]`), expose the Studio `vendor_sync_settings` control plane, `vendor_sync_runs` history, paused suppliers + toggles, Staged Options Inspector Drawer, and Quarantined Items tab, fix `/api/admin/vendor-sync` health reporting, add `super_admin`-only `vendor_catalog_rates` Wholesale Benchmarks in Catalog & quote hints, and harden hotel rename alias preservation and merge snapshot refresh.
**Done when:** all `AC-1`–`AC-4` tests pass, `npm run ui:lint`, `next typegen`, `typecheck`, `lint`, full Vitest unit suite, `npm run build`, `npm run cdd:check` (`9/9`), and independent `/check review` pass with zero blockers or majors.
spec [0067](docs/specs/0067-admin-fulfillment-workbench-drift-gate-and-sync-control-plane.md) · code in `lib/domain/application-drift.ts`, `app/actions/`, `app/admin/(dashboard)/`, `components/admin/`

- [x] Design it (spec): `/architect admin fulfillment workbench drift gate and sync control plane` ([0067](docs/specs/0067-admin-fulfillment-workbench-drift-gate-and-sync-control-plane.md))
- [x] Build it: `/develop admin fulfillment workbench drift gate and sync control plane`
  - [x] Milestone 1 (`67A`: `application-drift.ts`, `confirmVendorDrift` approval gate, `reassignUnapprovedApplicationInventoryAction`, complete `swapApprovedApplicationInventoryAction`, Studio control plane/quarantine queries & actions, hotel rename/merge fixes & `vendor_catalog_rates` quote hints)
  - [x] Milestone 2 (`67B`: Admin Desk Dossier & Quick Drawer Tier-0 fulfillment workbench, `super_admin` upstream vendor IDs/Drift Banner/Backup Vendors Drawer/Reassign & Swap Dialog & `T-061` redaction)
  - [x] Milestone 3 (`67C`: Admin Studio Sync Control Plane, `vendor_sync_runs` history, paused suppliers/toggles, Staged Options Inspector, Quarantined tab, Catalog Wholesale Benchmarks tab & `config-health.ts` fix)
- [x] Verify it: `/check verify admin fulfillment workbench drift gate and sync control plane` (`ui:lint` `0` FAIL, `typecheck`, `lint`, `cdd:check` `9/9`)
- [x] Test it: `/test admin fulfillment workbench drift gate and sync control plane` (`spec-0067` `22/22` executable tests + full `60`-file unit suite passing)
- [x] Review it: `/check review admin fulfillment workbench drift gate and sync control plane` ([2026-12-21-spec-0067.md](docs/reviews/2026-12-21-spec-0067.md) — Pass 2 Approve with nits, `0` Blockers / `0` Majors / `0` Minors)

## Slice 89: Multi vendor sync foundation, schema migration, deduplication, runner resilience, and MCP v2.1 contract

### 93. Slice 89 · Spec 0068 · Multi vendor sync foundation, schema migration, deduplication, runner resilience, and MCP v2.1 contract · done · Beta

Harden the shared multi vendor sync engine and data layer before onboarding remaining vendors: land one additive schema migration adding new vendor adapter enums, supplier fulfillment mode and bank readiness flags, per kind auto publish toggles, Adult only and connecting segment flight fields, nullable ticket meal status, Madinah first 3 leg city sequence, native SAR catalog rate columns, and run warnings storage; persist canonical flight keys, canonical ticket keys, and backup standby visibility across all sync and manual paths; fix lowest net direct vendor selection so priority rank acts only as a tie breaker, fix bare numeric and multi leg flight keys, scope resold standby deduplication per product kind so SAER 40 hotel packages stay live while resold group tickets cut over and fail over automatically, and fix hotel false merges, iconic Makkah Hotel rejection, HTML entities, and placeholder leaks; eliminate cross vertical zero item mass wipes, 14 day active staged deletion, chunk memory amplification, cache revision thrash, 300 second RPC timeout lockouts, 7 vendor schedule overruns, Studio top 25 alert eviction, and config health blind spots; and standardize the MCP v2.1 contract with residual fixes across existing vendor adapters and CDD gates.
**Done when:** the additive migration applies cleanly with full Drizzle snapshot parity, canonical keys and lowest net direct selection and scoped standby failover pass automated tests, hotel entity resolution stops false merges and junk spokes, runner resilience and reconciliation and nightly expiry prevent mass wipes and alert eviction, existing MCP residuals and CDD gates are green, and typecheck, lint, unit tests, and build all pass.
spec [0068](docs/specs/0068-multi-vendor-sync-foundation-dedup-resilience-and-mcp-v2-1/index.md) · code in `db/schema/`, `drizzle/0016_*`, `db/seed.ts`, `lib/domain/`, `lib/umrah/`, `lib/seo/public-queries.ts`, `lib/validations/`, `lib/vendor-sync-runner/`, `app/api/admin/vendor-sync/`, `app/actions/`, `components/admin/`, `trigger/schedules.task.ts`, `scripts/verify-cdd.mjs`, `C:\dev\{upsky,tfctours,jinnah-travels,rahimia}-mcp`

- [x] Design it (spec): `/architect multi vendor sync foundation dedup resilience and mcp v2 1` ([0068](docs/specs/0068-multi-vendor-sync-foundation-dedup-resilience-and-mcp-v2-1/index.md))
- [x] Build it: `/develop multi vendor sync foundation dedup resilience and mcp v2 1`
  - [x] Milestone 1 (`68A`): Drizzle Migration `0016` (`17/17` parity), 7 vendor `VENDOR_REGISTRY`, idempotent supplier seeding, and dual `v2`/`v2.1` Zod contracts (`AC-1`, `AC-2`, `AC-6`; verified live against `.env.audit` PostgreSQL 16 with `17/17` `db:migrate` + `2x db:seed` exact table parity)
  - [x] Milestone 2 (`68B`): Core sync bug fixes (`BUG-1` to `BUG-13`), canonical keys, lowest net direct comparator, scoped `E-111` `backup_standby` failover, hotel canonical hardening, per chunk scaling, keyset `publish-staged`, `/revalidate`, and nightly expiry fixes (`AC-2`, `AC-3`, `AC-4`)
  - [x] Milestone 3 (`68C`): OS agnostic cloud ready runner, heartbeat lock, structured failure taxonomy, CDP `LocalCore` block, `DISTINCT ON` Studio alerts, per kind auto publish UI, and Config Health staleness parity (`AC-4`, `AC-5`)
  - [x] Milestone 4 (`68D`): Four sibling MCP `v2.1` upgrades and residual fixes (`upsky`, `tfctours`, `jinnah`, `rahimia`), `web/.mcp.json` `cmd /c npx` parity, nested runner `AGENTS.md`/`CLAUDE.md`, `verify-cdd.mjs` Gate 3 and Gate 7 hardening, and full unit and `.env.audit` integration test suite (`AC-1` to `AC-6`; `530/530` web unit tests + `5/5` `.env.audit` PG integration tests + `207/207` MCP tests passing)
- [x] Verify it: `/check verify multi vendor sync foundation dedup resilience and mcp v2 1` (`.env.audit` `17/17` `db:migrate` + `2x db:seed`, `typecheck`, `lint`, `build`, `cdd:check` `9/9`)
- [x] Test it: `/test multi vendor sync foundation dedup resilience and mcp v2 1` (`spec-0068` `29/29` unit + `5/5` `.env.audit` PG integration tests + `207/207` sibling MCP tests passing)

## Slice 90: End to end booking, swap, voucher safety, storefront, and SEO truthfulness across all vendors

### 94. Slice 90 · Spec 0069 · End to end booking, swap, voucher safety, storefront, and SEO truthfulness across all vendors · done · Beta

Standardize pilgrim booking, fulfillment, voucher, storefront, and SEO behavior across all vendor models while preserving the agency WhatsApp first workflow: enforce Adult only ticket rules and passenger aware backup offer failover across UI and Server Actions; unify all four Umrah booking interfaces for zero sharing defaults, whole room multiples, Child Without Bed steppers, and Land Only arrival and own flight collection; preserve exact super admin copyable portal booking IDs, fulfillment policy cues, and UpSky gross payable versus commission credit math in Admin Dossier while always masking vendor codes on printable vouchers; refresh immutable snapshots, clear old supplier PNRs, and enforce target compatibility and Land Only support on admin Reassign and Swap; add the prepaid unheld QR voucher safety gate requiring a supplier PNR (with a super admin early unlock override) plus departure expiry checks on pilgrim quote acceptance and active PNR warnings on cancellation; surface accurate 1 Stop flight segments and Madinah first arrival order across boards, modals, Custom Builder, tracker, Dossier, and vouchers; and fix JSON LD time formatting, the 28 days national route, duration facet gaps, missing Saudi and Gulf airports and carriers, and regional city IndexNow coverage.
**Done when:** Adult only tickets, zero sharing packages, whole room multiples, CWB, Land Only, 1 Stop, and Madinah first itineraries quote, book, swap, track, and render accurately end to end, prepaid unheld bookings hold the confirmed QR voucher until supplier PNR or super admin override, super admin Dossier exposes copyable portal booking references with zero staff or public leakage, all SEO routes and JSON LD pass validation, and typecheck, lint, ui lint, unit tests, build, and `cdd:check` all pass.
spec [0069](docs/specs/0069-booking-swap-voucher-storefront-and-seo-truthfulness.md) · code in `db/schema/jsonb-parsers.ts`, `lib/domain/`, `lib/umrah/`, `lib/seo/`, `lib/validations/`, `app/actions/`, `app/(public)/`, `app/admin/(dashboard)/applications/[id]/`, `components/public/`, `components/seo/`, `components/planner/`, `components/admin/`

- [x] Design it (spec): `/architect end to end booking swap voucher storefront and seo truthfulness` ([0069](docs/specs/0069-booking-swap-voucher-storefront-and-seo-truthfulness.md))
- [x] Build it: `/develop end to end booking swap voucher storefront and seo truthfulness`
  - [x] Milestone 1 (`69A` Backend Core): Additive JSONB parsers, Adult-Only ticket policy & family backup failover, Group Ticket child fare snapshots, Land-Only arrival/own-flight persistence, hardened Reassign/Swap (`with_flight <-> land_only`, synced Flight-Matrix options, full snapshot refresh, stale PNR clear), 3 drift blind-spot fixes, active-only `vendor_sync_items` snapshot lookup, `upstreamRefs`/`fulfillmentPolicy`/UpSky `comtype=1` breakdown with `T-061` redaction, prepaid QR voucher safety gate + audited `super_admin` early-unlock override, active-PNR cancel guard, quote-accept expiry guard, 1-Stop segments, Madinah-first 3-leg chaining & tri-state meals (`AC-1`–`AC-6`)
  - [x] Milestone 2 (`69B` SEO & Public Storefront UI): `DEDUP-15` ISO-8601 JSON-LD normalization, `DEDUP-16` airport/carrier/corridor/`28-days`/facet/IndexNow coverage, Custom Builder `madinah_makkah_madinah`, unified 4 Umrah booking UIs (zero-sharing defaults, whole-room multiples, CWB, Land-Only, `tierWinners` refresh), Adult-Only/1-Stop/tri-state meal Ticket Explorer & Modal, Flight Board/Card, Status Tracker & Public Voucher `awaiting_supplier_issuance` hold UI (`AC-1`, `AC-2`, `AC-5`, `AC-6`, `AC-7`)
  - [x] Milestone 3 (`69C` Admin Desk, Dossier, Kanban & Printable Voucher UI): Copyable `super_admin` Portal Booking Reference Checklist, UpSky gross/commission breakdown, `T-061` staff redaction, always-masked `ART-...` printable vouchers, explicit CWB & Hotel Beds vs Flight/Coach Seats manifest, prepaid voucher hold + early-unlock override controls, active-PNR cancel guard, upgraded Reassign/Swap workbench (`land_only_package` + Flight-Matrix options), Kanban drift deep-link & Studio per-option curation preservation (`AC-3`–`AC-6`)
- [x] Verify it: `/check verify end to end booking swap voucher storefront and seo truthfulness` (`ui:lint` `0` FAIL across `192` files, `next typegen` + `typecheck` + `tests/e2e` `tsc` `0`, `npm run lint` `0` errors, `npm run build` `0` across `207` static/SSG pages, `cdd:check` `9/9`)
- [x] Test it: `/test end to end booking swap voucher storefront and seo truthfulness` (`spec-0069` `35/35` unit tests across `spec-0069-booking-swap-and-voucher`, `spec-0069-storefront-and-seo`, `spec-0069-admin-desk-and-redaction` + full `68`-file / `565`-test `tests/unit` & `tests/seo` suite passing)

## Slice 91: SAER.PK v2 quota safe direct HTTP sync rewrite, Land Only packages, and Hotel Stays SAR tariffs

### 95. Slice 91 · Spec 0070 · SAER.PK v2 quota safe direct HTTP sync rewrite, Land Only packages, and Hotel Stays SAR tariffs · done · Beta

Rebuild the SAER.PK integration around direct HTTP with proper Bearer token rotation, split bounded RPCs well below the 300 second ceiling, and strict rolling hourly request limits well below the live portal quota, eliminating browser background tab stalls, duplicate flight expansions, single flight 404 reconciliation blocks, and ignored offset pagination; add portal level provenance tagging for resold UpSky and SkyPass ticket cutover without touching SAER 40 hotel Umrah packages, grouped Land Only package syncing, 12 hour contracted Hotel Stays SAR benchmark syncing, CWB and Infant pricing with quote and 16,000 PKR discount drift canaries, and clean hotel and baggage normalization.
**Done when:** the rewritten SAER integration runs end to end through the runner and ingestion pipeline within strict hourly request limits with zero bursts or retry loops, syncs With Flight Umrah, Group Tickets, grouped Land Only packages, and 40 contracted SAR hotel tariffs cleanly, tags upstream portals accurately for ticket standby failover, and passes full unit, integration, and `cdd:check` gates.
spec [0070](docs/specs/0070-saer-v2-quota-safe-direct-sync-rewrite.md) · code in `C:\dev\saer-mcp`, `lib/vendor-sync-runner/`, `tests/unit/`

- [x] Design it (spec): `/architect saer v2 quota safe direct sync rewrite` ([0070](docs/specs/0070-saer-v2-quota-safe-direct-sync-rewrite.md))
- [x] Build it: `/develop saer v2 quota safe direct sync rewrite`
  - [x] Milestone 1 (`Wave 1` — `C:\dev\saer-mcp` `:8789`): Pure Node 22 direct HTTP client, Bearer-to-Bearer JWT rotation, rolling hourly quota ledger, `:59..:03` `502` `transient_reload`, split bounded RPCs (`summary`, `deep_flights <= 10`, single-call `tickets`, grouped `land_only`, 12h `hotel_stays` SAR), `portal_<24hex>` provenance, CWB/Infant & `16,000 PKR` discount canary (`al-ramlah-vendor-sync/v2.1`)
  - [x] Milestone 2 (`Wave 2` — `web/` Cutover): Remove `"saer"` from `CDP_BACKED_RUNNER_VENDORS`, wire split bounded SAER scopes in `lib/vendor-sync-runner/`, and reconcile multi-harness MCP configs, `AGENTS.md`, and `scope.md`
- [x] Verify it: `/check verify saer v2 quota safe direct sync rewrite` (`saer-mcp` build/typecheck/lint/tests + `web/` release gates & `cdd:check` `9/9`)
- [x] Test it: `/test saer v2 quota safe direct sync rewrite` (`saer-mcp` offline Vitest suites + `web/` Wave 2 contract & runner suites)

## Slice 92: SkyPass Travel & Tours dual engine onboarding and SAER Portal 2 cutover

### 96. Slice 92 · Spec 0071 · SkyPass Travel & Tours dual engine onboarding and SAER Portal 2 cutover · done · Beta

Build and onboard a dedicated pure HTTP integration for SkyPass Travel & Tours using split bounded RPCs covering both live Group Tickets (published directly to supersede SAER Portal 2 resold copies plus newly surfaced corridors and 1 Stop routes) and the independent Umrah Packages feed (exported grouped per flight card and ingested staged with delta hashing for Studio review until settlement bank details are confirmed), enforcing a strict read only route allowlist that blocks mutating seat soft holds and cross agency PNR pages, Sucuri pacing and HTML challenge detection, cookie domain pinning, HTML entity decoding, zero sharing coercion to On Request, Adult only ticket tagging, and stable flight keys.
**Done when:** the new SkyPass integration syncs all live Group Tickets and grouped Umrah Packages end to end with zero mutating seat hold calls and zero cross agency PNR exposure, Group Tickets publish live and supersede SAER Portal 2 copies cleanly, Umrah Packages stay staged with delta hash skipping, and all adapter, ingestion, UI, and `cdd:check` gates pass.
spec [0071](docs/specs/0071-skypass-dual-engine-onboarding-and-cutover.md) · code in `C:\dev\skypass-mcp`, `lib/vendor-sync-runner/`, `scripts/verify-cdd.mjs`, `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, `.agents/plugins/al-ramlah-workspace/mcp_config.json`, `tests/unit/`

- [x] Design it (spec): `/architect skypass dual engine onboarding and cutover` ([0071](docs/specs/0071-skypass-dual-engine-onboarding-and-cutover.md))
- [x] Build it: `/develop skypass dual engine onboarding and cutover`
  - [x] Milestone 1 (`Wave 1` — `C:\dev\skypass-mcp` `:8794`): Pure Node 22 HTTP MCP `v2.1` server & coordinator (`x-skypass-token`), mechanical read-only URL/method allowlist blocking seat soft-holds & cross-agency PNR leaks, Sucuri pacing/challenge breaker, Engine A Group Tickets (`1-Stop`, Adult-only, bounded `probeBookingDetails`), Engine B grouped Umrah packages (HTML decode, zero-sharing `null`, `bankSettlementReady: false`)
  - [x] Milestone 2 (`Wave 2` — `web/` Cutover & 7/7 MCP Parity): Wire split SkyPass RPCs in `lib/vendor-sync-runner/`, register `skypass` across all workspace MCP configs, upgrade `verify-cdd.mjs` Gate 3 to `7/7`, and verify SAER Portal #2 `backup_standby` cutover + staged Umrah ingestion
- [x] Verify it: `/check verify skypass dual engine onboarding and cutover` (`skypass-mcp` build/typecheck/lint/tests + `web/` release gates & `cdd:check` `9/9`)
- [x] Test it: `/test skypass dual engine onboarding and cutover` (`skypass-mcp` offline Vitest suites + `web/` Wave 2 cutover & contract suites)

## Slice 93: KPT Travels Multan direct originator onboarding and live SAR benchmarks

### 97. Slice 93 · Spec 0072 · KPT Travels Multan direct originator onboarding and live SAR benchmarks · done · Beta

Build and onboard a dedicated pure HTTP integration for KPT Travels (Kahror Pacca Travels) with dual TOTP authentication (unattended local TOTP seed mode with clock skew checks and clean fallback to 24 hour morning operator login with zero retry cooldown and Studio TOTP alerts on expiry), bypassing the portal home page crash to ingest Multan Umrah packages (including direct Multan to Madinah flights with Madinah Makkah Madinah 3 leg stays and the lowest Infant fare), separate Ticket Only fares with child and infant pricing, and live contracted SAR hotel and transport rates (merging split hotel rows and tracking exchange rate canaries) while stripping hidden wholesale inputs and quarantining known upstream data corruption.
**Done when:** the new KPT Travels integration authenticates safely under both TOTP modes, syncs Multan Umrah packages, Ticket Only fares, and live SAR hotel and transport benchmarks from minimal single pass fetches without leaking hidden inputs or ingesting quarantined junk rows, and passes all adapter, ingestion, UI, and `cdd:check` gates.
spec [0072](docs/specs/0072-kpt-travels-multan-direct-originator-onboarding.md) · code in `C:\dev\kpttravels-mcp`, `lib/vendor-sync-runner/`, `scripts/verify-cdd.mjs`, `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, `.agents/plugins/al-ramlah-workspace/mcp_config.json`, `tests/unit/`

- [x] Design it (spec): `/architect kpt travels multan direct originator onboarding` ([0072](docs/specs/0072-kpt-travels-multan-direct-originator-onboarding.md))
- [x] Build it: `/develop kpt travels multan direct originator onboarding`
  - [x] Milestone 1 (`Wave 1` — `C:\dev\kpttravels-mcp` `:8793`): Pure Node 22 HTTP MCP `v2.1` server & coordinator (`x-kpt-token`), dual-mode RFC 6238 TOTP auth (`totp_seed` clock-skew guard + `totp_manual_24h` `totp_required` cooldown), `/index.php` crash bypass, Multan `MUX-MED-MUX` 3-leg Umrah & Ticket-Only parsers, SAR hotel/transport benchmarks (`df_roe = 75`), hidden-input stripping & corruption quarantine
  - [x] Milestone 2 (`Wave 2` — `web/` Cutover & 7/7 MCP Parity): Wire split KPT RPCs in `lib/vendor-sync-runner/`, register `kpttravels` across all workspace MCP configs, upgrade `verify-cdd.mjs` Gate 3 to `7/7`, and verify `madinah_makkah_madinah` + SAR `vendor_catalog_rates` offline contract tests
- [x] Verify it: `/check verify kpt travels multan direct originator onboarding` (`kpttravels-mcp` build/typecheck/lint/tests + `web/` release gates & `cdd:check` `9/9`)
- [x] Test it: `/test kpt travels multan direct originator onboarding` (`kpttravels-mcp` offline Vitest suites + `web/` Wave 2 KPT contract & runner suites)

## Slice 94: Linux Cloud Sync VM deployment for automated 24/7 static IP multi vendor syncing

### 98. Slice 94 · Spec 0073 · Linux Cloud Sync VM deployment for automated 24/7 static IP multi vendor syncing · done · Beta

Deploy the OS agnostic canonical vendor sync runner and all seven scheduled MCP coordinators onto a dedicated small Linux cloud VM (`2 vCPU / 4 GB RAM`, Ubuntu 24.04 LTS) with a static IPv4, persistent attached disk (`/var/lib/alramlah`) for session cookies, state, and Chromium profiles (strictly isolated to `upsky` `:9334` and `tfctours` `:9336`), and automated lingering `systemd --user` scheduling (`alramlah-vendor-sync.timer`, `45min` active timer with `09:00` to `23:00` PKT enforced inside canonical `npm run vendor:sync`), controlled remotely through Admin Studio pause, resume, cadence, and alert monitoring so syncing runs continuously without relying on a local Windows laptop.
**Done when:** the cloud VM deployment manifests (`web/ops/linux-sync-vm/`), lingering `systemd` user unit definitions, zero-secret `.env.example` templates, provisioning/healthcheck/backup scripts, `RB-14` operations and laptop-decommission runbook, and automated unit + `cdd:check` verification pass with zero duplicate sync scripts and full constitutional compliance.
spec [0073](docs/specs/0073-linux-cloud-sync-vm-deployment.md) · code in `ops/linux-sync-vm/`, `docs/audit/runbooks/RB-14-linux-cloud-sync-vm-ops.md`, `tests/unit/spec-0073-linux-sync-vm.test.ts`

- [x] Design it (spec): `/architect linux cloud sync vm deployment` ([0073](docs/specs/0073-linux-cloud-sync-vm-deployment.md))
- [x] Build it: `/develop linux cloud sync vm deployment`
  - [x] Milestone 1 (`73A` — Systemd Units & Zero-Secret Env Pack): 14 lingering `systemd --user` units (`alramlah-vendor-sync.{service,timer}`, `alramlah-mcp-coordinators.target`, 7× loopback `127.0.0.1` `alramlah-mcp-*.service` `:8788`–`:8794`, 2× CDP-only `alramlah-cdp-{upsky,tfctours}.service` `:9334`/`:9336`, `alramlah-sync-backup.{service,timer}` `22:15 UTC` / `03:15 PKT`) + 8 secret-free `.env.example` templates under `web/ops/linux-sync-vm/`
  - [x] Milestone 2 (`73B` — Idempotent Linux Ops Scripts): LF-clean `set -euo pipefail` `provision-sync-vm.sh` (paused-by-default `config.json`, `chrony`, UFW SSH-only, `fail2ban`, Node 22, non-Snap Google Chrome + `xvfb`/`x11vnc`), strictly read-only `healthcheck-sync-vm.sh`, and `umask 077` `backup-sync-state.sh` (`age`/`gpg` optional encryption, `*sync.lock*`/`mcp/*/token` exclusion, 14-day retention)
  - [x] Milestone 3 (`73C` — Operations Runbook & Governance): `RB-14-linux-cloud-sync-vm-ops.md` (provisioning, mandatory Windows laptop `schedule:uninstall` cutover, SSH-tunneled UpSky/TFC CDP/VNC & KPT Mode A/B TOTP refresh, `/admin/studio` remote ops, DR) + `INDEX.md` & `scope.md` sync
- [x] Verify it: `/check verify linux cloud sync vm deployment` (`cdd:check` `9/9`, `typecheck`, `lint`, `bash -n`, link & secret audits)
- [x] Test it: `/test linux cloud sync vm deployment` ([spec-0073-linux-sync-vm.test.ts](tests/unit/spec-0073-linux-sync-vm.test.ts) — `7/7` manifest, port, loopback, 2-vendor CDP, zero-secret & hygiene assertions passing)

## Slice 95: Travel Network direct MCP (`:8795`) and 8 vendor gross to net commission engine upgrade

### 99. Slice 95 · Spec 0074 · Travel Network direct MCP (`:8795`) and 8 vendor gross to net commission engine upgrade · done · Beta

Build and onboard a dedicated pure Node 22 HTTP integration for Travel Network and Tours (`travelnetwork_mcp` on `127.0.0.1:8795`, zero 2FA, strictly 2 JSON GET requests per cycle, stripping `pnr` and `purchase_price` at the parser boundary, preserving all 17 package exclusive groups, normalizing `OR SIMILER` hotels and sector typos, enforcing the corrupt CWB anomaly guard, and monitoring `discountCanary` `30,000 PKR` and `76` ROE), map SAER Portal 1 (`portal_6a64a79de34569f29b78f454`) to `travelnetwork` for automatic `E-111` group ticket standby cutover, and upgrade the shared `web/` commission engine via Drizzle Migration `0017`, 8 vendor `VENDOR_REGISTRY` (`commissionScope` plus uniform `+20,000` Umrah and `+4,000` ticket default markups), idempotent package and per category ticket commission math across `vendor-sync.ts`, `flight-matrix-engine.ts`, and `inquiry-snapshot.ts`, 8 vendor runner wiring, Admin Studio and Catalog commission controls with strict `T-061` staff redaction, and `8/8` multi harness MCP and Linux VM manifest parity.
**Done when:** `C:\dev\travelnetwork-mcp` and `C:\dev\saer-mcp` build and pass offline tests, Migration `0017` and `2x db:seed` succeed against `.env.audit`, the 2 GET live dry run on `travelnetwork-mcp` verifies zero `pnr`/`purchase_price` leaks and `groupId 10919` CWB coercion, and all local `web/` `typecheck`, `lint`, `ui:lint`, Vitest, `build`, and `cdd:check` (`9/9`, `8/8` vendor MCP parity) gates pass cleanly while stopping strictly before production DB migration or Vercel deployment.
spec [0074](docs/specs/0074-travelnetwork-direct-mcp-and-multi-vendor-commission-upgrade.md) · code in `C:\dev\travelnetwork-mcp`, `C:\dev\saer-mcp`, `db/schema/suppliers.ts`, `drizzle/0017_*`, `db/seed.ts`, `lib/domain/`, `lib/umrah/`, `lib/validations/`, `lib/vendor-sync-runner/`, `app/api/admin/vendor-sync/`, `app/actions/`, `app/admin/(dashboard)/`, `components/admin/`, `ops/linux-sync-vm/`, `scripts/verify-cdd.mjs`, `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, `.agents/plugins/al-ramlah-workspace/mcp_config*.json`, `tests/`

- [x] Design it (spec): `/architect travelnetwork direct mcp and multi vendor commission upgrade` ([0074](docs/specs/0074-travelnetwork-direct-mcp-and-multi-vendor-commission-upgrade.md))
- [x] Build it: `/develop travelnetwork direct mcp and multi vendor commission upgrade`
  - [x] Milestone 1 (`Wave 1` — `C:\dev\travelnetwork-mcp` `:8795` & `C:\dev\saer-mcp`): Pure Node 22 2-GET HTTP MCP `v2.1` server & coordinator (`x-travelnetwork-token`, zero 2FA, cookie pinning, Cloudflare `0`-retry cooldown, `pnr`/`purchase_price` strip, `17` exclusive groups, `OR SIMILER` & sector normalization, CWB anomaly guard, `discountCanary`) + `saer-mcp` `portal_6a64a79de34569f29b78f454 -> "travelnetwork"` provenance mapping
  - [x] Milestone 2 (`Wave 2` — Migration `0017` & 8-Vendor Commission Engine): `suppliers` enum + `ticket_umrah_commission_deduction_pkr` & `ticket_other_commission_deduction_pkr`, 8-vendor `VENDOR_REGISTRY` (`commissionScope`, uniform `+20k/+4k` markups, locked Q1 commission matrix), idempotent zero-double-deduction math in `vendor-sync.ts`, `flight-matrix-engine.ts`, and `inquiry-snapshot.ts`, plus CWB/Infant `0`-commission & corrupt CWB coercion guard
  - [x] Milestone 3 (`Wave 3` — Runner Wiring, Admin UI & `8/8` Parity): `/api/admin/vendor-sync/config` & 8-vendor runner wiring, `super_admin` Studio/Catalog commission controls + Dossier gross-vs-commission breakdown with `T-061` staff redaction, `8/8` multi-harness MCP configs, `verify-cdd.mjs` Gate 3, and Linux VM manifest parity
  - [x] Milestone 4 (`Wave 4` — Local-Only Verification): `.env.audit` Migration `0017` + `2x db:seed`, read-only 2-GET live dry-run on `travelnetwork-mcp`, `spec-0074-*` + updated parity Vitest suites, and full local CI/CDD/UI/build gates (stop before prod DB or Vercel deploy)
- [x] Verify it: `/check verify travelnetwork direct mcp and multi vendor commission upgrade`
- [x] Test it: `/test travelnetwork direct mcp and multi vendor commission upgrade`

## Slice 96: Public MCP Apps server and open agent discovery surface

### 100. Slice 96 · Spec 0075 · Public `mcp-use` v2 MCP Apps server (`mcp.alramlahtravels.com`) and open agent discovery surface · in-progress · Beta

Build an isolated, strictly read only `mcp-use@2.14.0` MCP Apps server in sibling repository `mcp/` (deployed on Vercel `sin1` at `https://mcp.alramlahtravels.com/mcp`) exposing 6 read only tools and 3 `--inline` SEP-1865 ChatGPT and Claude Views styled in the light Haramain palette, backed by 5 CDN cached wholesale stripped public JSON endpoints and a complete zero vaporware open agent discovery bundle (`/.well-known/ai-catalog.json`, `/.well-known/ard.json`, `/.well-known/agent-card.json`, `/mcp/server-card`, `/openapi.json`, `/skills/umrah-planning/SKILL.md`, cleaned `/llms.txt`, `/llms-full.txt`, and homepage RFC 8288 `Link` headers) on `alramlahtravels.com` while keeping `web/app/robots.ts` untouched.
**Done when:** all 3 new public JSON endpoints and the complete open agent discovery bundle pass `web/` typecheck, ESLint, Vitest (`spec-0075-*` and `gate-b-seo-invariants`), and `cdd:check` with zero wholesale SAR leakage; sibling repo `mcp/` passes `npm run typecheck`, `mcp-use build --inline`, and Vitest tool, View, rate limit, timeout fallback, and telemetry opt out tests locally without deploying to production.
spec [0075](docs/specs/0075-public-mcp-apps-and-open-agent-discovery.md) · code in `app/api/public/`, `app/.well-known/`, `app/mcp/`, `app/openapi.json/`, `app/skills/`, `app/llms-full.txt/`, `lib/seo/`, `next.config.ts`, `public/llms.txt`, `tests/unit/spec-0075-*.test.ts`, `../mcp/`

- [x] Design it (spec): `/architect public mcp apps server and open agent discovery surface` ([0075](docs/specs/0075-public-mcp-apps-and-open-agent-discovery.md))
- [x] Build it: `/develop public mcp apps server and open agent discovery surface`
  - [x] Milestone 1 (`web/` Cached Public JSON Contracts): `lib/seo/public-api-schemas.ts` + `/api/public/group-tickets`, `/api/public/hotels`, and `/api/public/visa-and-hajj` (`AC-1`)
  - [x] Milestone 2 (`web/` Open Agent Discovery Bundle): `lib/seo/ai-catalog.ts`, `/.well-known/{ai-catalog.json,ard.json,agent-card.json}`, `/mcp/server-card`, `/openapi.json`, `/skills/umrah-planning/SKILL.md`, `/llms-full.txt`, cleaned `public/llms.txt`, and homepage `Link` headers with `robots.ts` untouched (`AC-5`, `AC-6`)
  - [x] Milestone 3 (`mcp/` Standalone `mcp-use` v2 Server & 6 Read Only Tools): Sibling repo `c:\dev\al-ramlah-travels\mcp\`, Windows safe `run-cli.mjs`, EU telemetry opt out, US PostHog observer, Hono IP rate guard, 8s timeout client, and all 6 tools (`AC-2`, `AC-4`, `AC-7`, `AC-8`)
  - [x] Milestone 4 (`mcp/` 3 Inline SEP-1865 Views & Vercel Wiring): Light Haramain `umrah-packages`, `group-tickets`, and `haramain-hotels` Views (`--inline`, `view.csp.resourceDomains`), singleton `api/mcp.ts`, `vercel.json`, and `server.json` (`AC-2`, `AC-3`, `AC-4`)
- [ ] Verify it: `/check verify public mcp apps server and open agent discovery surface`
- [ ] Test it: `/test public mcp apps server and open agent discovery surface`

## Slice 97: Group Tickets search and results redesign

### 101. Slice 97 · Spec 0076 · Group Tickets search and results redesign · in-progress · Beta

Redesign the public `/group-tickets` hub and `/group-tickets/[route]` corridor pages around an Emirates style guided flight search bar (`One-way | Return | Multi-city`, automatic `From -> To -> Departure -> Return -> Passengers & Cabin` step progression, and `Economy | Premium Economy | Business | First` cabin selection), remove stacked above the fold widget boxes (`Sector` pills, `Popular routes`, `Airlines on this search`, keyword box, and outer `Weekly Fares` card) so Flight Card #1 renders immediately above the fold with a slim borderless date strip and pared down 4 filter rail, keep stacked two row flight cards with inline 3 tab details and Schedule Table toggle, and route `Multi-city`, premium cabin, or non group date searches into an inline 1 step Live GDS Flight Quote card (`createInstantCatalogBookingAction` `kind: "custom_flight_quote"`) with zero database migrations.
**Done when:** `/group-tickets` and `/group-tickets/[route]` render the Emirates style guided hybrid explorer locked to `DESIGN.md` with Flight Card #1 visible above the fold on desktop, zero wholesale cost leakage, `revalidate = 1800` ISR preserved, `loading.tsx` synced, unit suites and `j27-group-tickets-explorer.spec.ts` (desktop and mobile Axe WCAG 2.2 AA) passing on `.env.audit`, and all local `typecheck`, `lint`, `ui:lint`, `build`, and `cdd:check` gates green.
spec [0076](docs/specs/0076-group-tickets-search-and-results-redesign/index.md) · code in `lib/seo/public-queries.ts`, `lib/domain/group-ticket-display.ts`, `app/actions/public-booking.ts`, `components/public/group-tickets-explorer.tsx`, `components/public/group-tickets/`, `app/(public)/group-tickets/`, `tests/`

- [x] Design it (spec): `/architect group tickets search and results redesign` ([0076](docs/specs/0076-group-tickets-search-and-results-redesign/index.md))
- [x] Build it: `/develop group tickets search and results redesign`
  - [x] Milestone 1 (`Slice 1` DTO, Display Engine & Hybrid Quote Action): Project arrival and baggage columns onto `PublicGroupTicketDto` (`public-group-tickets-v4`), add `lib/domain/group-ticket-display.ts` helpers, and add `kind: "custom_flight_quote"` (`One-way`, `Return`, `Multi-city`, cabin classes) to `createInstantCatalogBookingAction` (`AC-4`, `AC-7`, `AC-8`, `AC-10`)
  - [x] Milestone 2 (`Slice 2` Emirates Guided Search Bar & Slim Date Strip): Build `components/public/group-tickets/search-bar.tsx` with `One-way | Return | Multi-city`, `From -> To -> Departure -> Return -> Passengers & Cabin` auto advance, delete `popular-corridors-bar.tsx` and `airline-insights-strip.tsx`, and slim `weekly-fare-strip.tsx` into a borderless single row strip (`AC-1`, `AC-2`, `AC-3`, `AC-9`)
  - [x] Milestone 3 (`Slice 3` Pared Down Filters, Hybrid GDS Quote Card & Two Row Cards): Pare down `filter-rail.tsx` to 4 clean flight filters, build `custom-flight-quote-card.tsx`, and wire inline corridor route links on `flight-card.tsx` alongside `flight-detail-tabs.tsx` and `schedule-table.tsx` (`AC-3`, `AC-5`, `AC-6`, `AC-7`, `AC-8`, `AC-9`)
  - [x] Milestone 4 (`Slice 4` Orchestrator Wiring & Verification): Wire hybrid search and decluttered layout in `group-tickets-explorer.tsx` and `loading.tsx`, update unit and Playwright Axe E2E tests (`j27-group-tickets-explorer.spec.ts`), and pass all local gates (`AC-1` through `AC-10`)
- [ ] Verify it: `/check verify group tickets search and results redesign`
- [ ] Test it: `/test group tickets search and results redesign`

## Slice 98: V2 Slice 0 — Social Scheduler Decommission (`D-07`)

### 102. Slice 98 · Spec 0077 · V2 Slice 0 — Social Scheduler Decommission & Governance Ratification (`D-07`) · done · Beta

Remove the in-app Core 5 Social Scheduler subsystem (`social_integrations`, `scheduled_posts`, `scheduled_post_targets`, 7 enums via Drizzle migration `0018`, `lib/social/*`, `/api/oauth/social/*`, `/admin/campaigns`, `trigger/publish-social-post.task.ts`, and Settings Social OAuth tab) while preserving public SEO social links (`BRAND_SOCIAL_URLS`, JSON-LD `sameAs`), UTM attribution, Trigger.dev maintenance schedules, `sharp`, and external `content/` Composio MCP parity.
**Done when:** all dead social scheduler files, tables, enums, routes, and workers are removed, migration `0018` chains cleanly on `.env.audit`, dead-code regression tests pass, and `typecheck`, `lint`, `npm test`, `npm run build`, and `npm run cdd:check` are green.
spec [0077](docs/specs/0077-v2-slice-0-social-scheduler-decommission.md) · code in `db/schema/`, `drizzle/0018_*`, `app/`, `components/`, `lib/`, `trigger/`, `tests/`

- [x] Design it (spec): `/architect v2 slice 0 social scheduler decommission` ([0077](docs/specs/0077-v2-slice-0-social-scheduler-decommission.md))
- [x] Build it: `/develop v2 slice 0 social scheduler decommission`
  - [x] Milestone 1: Drop social Drizzle schema + generate chained migration `0018` (`AC-1`)
  - [x] Milestone 2: Delete `lib/social`, OAuth routes, social actions & `publish-social-post` worker + clean backend/Trigger refs (`AC-3`)
  - [x] Milestone 3: Delete `/admin/campaigns` & `/admin/social` UI + clean Admin navigation, Settings, Config Health & `/privacy` (`AC-2`)
  - [x] Milestone 4: Clean & extend test suites + verify `typecheck`, `lint`, `npm test`, `build`, `cdd:check` (`AC-4`)
- [x] Verify it: `/check verify v2 slice 0 social scheduler decommission` (`0018` applied live on `.env.audit` in-place & fresh `0000`–`0020`, standalone `next build` & `cdd:check` `9/9`)
- [x] Test it: `/test v2 slice 0 social scheduler decommission` (`db-migrations-and-seed` `3/3`, `dead-code-and-bloat-purge` `2/2`, `server-actions-authz` `4/4`)

## Slice 99: V2 Slice 1 — Additive Drizzle Schema Foundation & Backfill

### 103. Slice 99 · Spec 0078 · V2 Slice 1 — Additive Drizzle Schema Foundation, Migration `0019` & Zero-Data-Loss Backfill · done · Beta

Create all 17 additive normalized V2 PostgreSQL 16 / Drizzle tables (`vendor_rate_limit_state`, `hotel_rate_cards`, `visa_rate_cards`, `transport_rate_cards`, `vehicle_aliases`, `umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `customers`, `customer_quotes`, `customer_quote_options`, `live_gds_quotes`, `generated_documents`, `booking_fulfillment_lines`, `supplier_payments`, `supplier_payment_allocations`, `flight_schedule_alerts`), expand `vendor_adapter` (14 values), `cabin_class` (4 values), and `inventory_closed_reason`, add all `RT-01`–`RT-19` and `SAER-WIN-01`–`07` columns, SQL `CHECK` constraints, and partial B-tree indexes via chained Drizzle migration `0019`, and build the idempotent `.env.audit`-guarded zero-data-loss backfill script (`db/backfill-v2.ts`) while keeping legacy V1 tables intact until Slice 9 cutover.
**Done when:** all 17 V2 tables and additive columns compile cleanly with zero circular imports or `any`, migration `0019` chains cleanly from `0018` (`cdd:check` `9/9`), `db/backfill-v2.ts` and `tests/unit/v2-schema-and-backfill.test.ts` pass, and `typecheck`, `lint`, and unit tests are green.
spec [0078](docs/specs/0078-v2-slice-1-additive-schema-and-backfill.md) · code in `db/schema/`, `db/backfill-v2.ts`, `drizzle/0019_*`, `tests/`

- [x] Design it (spec): `/architect v2 slice 1 additive drizzle schema and backfill` ([0078](docs/specs/0078-v2-slice-1-additive-schema-and-backfill.md))
- [x] Build it: `/develop v2 slice 1 additive drizzle schema and backfill`
  - [x] Milestone 1: Shared/expanded V2 enums & JSONB Zod parsers (`shared-enums.ts`, `jsonb-parsers.ts`) (`AC-1`)
  - [x] Milestone 2: 17 additive V2 tables, relations, SQL `CHECK`s & partial indexes across `rates.ts`, `packages-v2.ts`, `crm-quotes.ts`, `fulfillment.ts`, `suppliers.ts`, `packages.ts`, `applications.ts`, `cms.ts` (`AC-1`, `AC-2`)
  - [x] Milestone 3: Chained Drizzle migration `0019` (`sql` + `meta/0019_snapshot.json` + `_journal.json`) (`AC-1`, `AC-2`, `AC-4`)
  - [x] Milestone 4: Idempotent guarded `db/backfill-v2.ts`, `v2-schema-and-backfill.test.ts`, and static/CDD verification (`AC-2`, `AC-3`, `AC-4`)
- [x] Verify it: `/check verify v2 slice 1 additive drizzle schema and backfill` (`0019` + `0020` applied live on `.env.audit` `53` tables / `21` migrations, `2× db:seed` & `2× db/backfill-v2.ts` zero-diff idempotent)
- [x] Test it: `/test v2 slice 1 additive drizzle schema and backfill` (`db-migrations-and-seed` `3/3`, `v2-schema-and-backfill` `6/6`, `j28-v2-platform-visual-and-a11y` `3/3`)

## Slice 100: V2 Slice 2 — Centralized V2 Business Engine & `D-10` Rate Resolver

### 104. Slice 100 · Spec 0079 · V2 Slice 2 — Centralized `web/lib/v2-engine/` Core & 2-Stage `D-10` Multi-Vendor Rate Resolver · done · Beta

Build the centralized V2 domain engine (`web/lib/v2-engine/{types,vendor-policy,d17-rate-guard,normalizer-quarantine,pricing-commission,dedup-failover,delta-ingestor,index}.ts`) and the 9-Law Two-Stage multi-vendor rate resolver (`web/lib/rates/{resolver,index}.ts`) enforcing `D-10`, `D-14`, `D-16`–`D-20`, `P-01`–`P-39`, `RT-01`–`RT-18`, `SAER-WIN-01`–`06`, and `SG-V2-01`–`06` with exhaustive Vitest coverage under `web/tests/unit/v2-engine/`.
**Done when:** all V2 engine modules and the `D-10` multi-room peak-aware rate resolver compile cleanly with zero `any`, every vendor/red-team/SAER invariant passes Vitest, and `typecheck`, `lint`, and `cdd:check` exit `0`.
spec [0079](docs/specs/0079-v2-slice-2-centralized-engine-and-rate-resolver.md) · code in `lib/v2-engine/`, `lib/rates/`, `tests/unit/v2-engine/`

- [x] Design it (spec): `/architect v2 slice 2 centralized engine and rate resolver` ([0079](docs/specs/0079-v2-slice-2-centralized-engine-and-rate-resolver.md))
- [x] Build it: `/develop v2 slice 2 centralized engine and rate resolver`
  - [x] Milestone 1: V2 DTO contracts, 13-portal policy map & `D-17` anti-ban transactional rate guard (`types.ts`, `vendor-policy.ts`, `d17-rate-guard.ts`) (`AC-1`)
  - [x] Milestone 2: `P-01`–`P-39` normalizer & quarantine engine with `D-20` zero-assumption per-package inclusions (`normalizer-quarantine.ts`) (`AC-2`)
  - [x] Milestone 3: Single-source commission/retail pricing, `E-111` v2 dedup/failover & `RT-05`/`SAER-WIN-01` delta ingestor (`pricing-commission.ts`, `dedup-failover.ts`, `delta-ingestor.ts`) (`AC-3`, `AC-4`)
  - [x] Milestone 4: 2-stage multi-room `D-10` rate resolver, smart auto-room-splitter & exhaustive Vitest suite (`lib/rates/resolver.ts`, `tests/unit/v2-engine/**`) (`AC-5`, `AC-6`)
- [x] Verify it: `/check verify v2 slice 2 centralized engine and rate resolver`
- [x] Test it: `/test v2 slice 2 centralized engine and rate resolver` (`tests/unit/v2-engine/` — `5` files, `53` tests)

## Slice 101: V2 Slice 3 — Upgrade Existing 8 Vendor MCP Daemons to Zero-Chrome Pure-HTTP

### 105. Slice 101 · Spec 0080 · V2 Slice 3 — Upgrade Existing `8` Vendor MCP Daemons (`:8788–:8795`) to Thin Zero-Chrome Pure-HTTP · done · Beta

Convert `upsky-mcp` (`:8788`) and `tfctours-mcp` (`:8790`) off Chrome CDP to 100% Pure-HTTP, strip legacy Playwright/Chrome from `saer-mcp` (`:8789`) & map all `5/7` solved portal hashes, disable SkyPass HTML Tenant-C default (`D-18`), fix Jinnah `/groups` 100-group omission (`P-21`) while locking packages-only (`D-14`), enrich `travelnetwork-mcp`'s `travelsnetwork.pk` Live GDS adapter, and standardize `D-17` hourly caps, `8–15s` pacing, optional `VENDOR_PROXY_<SLUG>` egress support, and `/health` + `/rpc` parity across all `8` repos while preserving every local AI agent MCP tool.
**Done when:** zero `playwright-core` dependencies or Chrome launchers remain across all `8` repos, every daemon passes `typecheck`, `lint`, `vitest run`, and `npm run build` (`dist/index.js`), and `web/` `npm run cdd:check` passes `9 / 9`.
spec [0080](docs/specs/0080-v2-slice-3-upgrade-existing-8-mcps-pure-http.md) · code in `C:\dev\{upsky,tfctours,saer,kpttravels,skypass,jinnah-travels,rahimia,travelnetwork}-mcp`

- [x] Design it (spec): `/architect v2 slice 3 upgrade existing 8 mcps pure http` ([0080](docs/specs/0080-v2-slice-3-upgrade-existing-8-mcps-pure-http.md))
- [x] Build it: `/develop v2 slice 3 upgrade existing 8 mcps pure http`
  - [x] Milestone 1: Convert `upsky-mcp` (`:8788`) & `tfctours-mcp` (`:8790`) off Playwright/CDP to 100% Pure-HTTP (`AC-1`, `AC-2`, `AC-3`)
  - [x] Milestone 2: Strip Chrome & map `5/7` hashes in `saer-mcp` (`:8789`) + `D-17`/proxy polish in `kpttravels-mcp` (`:8793`) (`AC-1`, `AC-2`, `AC-3`)
  - [x] Milestone 3: Scope-lock & harden `skypass-mcp` (`:8794`), `jinnah-travels-mcp` (`:8791`), `rahimia-mcp` (`:8792`) & `travelnetwork-mcp` (`:8795` + Live GDS) (`AC-2`, `AC-3`)
  - [x] Milestone 4: Verify `build`, `typecheck`, `lint`, `vitest` across all `8` repos + `web/` `cdd:check` (`AC-4`)
- [x] Verify it: `/check verify v2 slice 3 upgrade existing 8 mcps pure http`
- [x] Test it: `/test v2 slice 3 upgrade existing 8 mcps pure http` (`8` repos · `80` files · `379` tests passing)

## Slice 102: V2 Slice 4 — 4 New Thin Pure-HTTP MCP Daemons (`:8796–:8799`) & Droplet `systemd` Parity

### 106. Slice 102 · Spec 0081 · V2 Slice 4 — Build `4` New Thin Pure-HTTP MCP Daemons (`:8796–:8799`), Zero-Chrome Droplet `systemd` & `12/12` `.mcp.json` Parity · done · Beta

Build `alhaider-mcp` (`:8796`, Official API w/ AES-256-GCM 1-yr token persistence `P-29` + RAM BOLA strip `P-24` + `P-31` airline rules), `alsaboor-mcp` (`:8797`, Dual-PHP `43` SV blocks + Primary #2 Sabre GDS/NDC + 31d calendar + Live Fare Rules), `mct-mcp` (`:8798`, Sole Tenant-C `4.21 MB` JSON Umrah w/ `D-20` `ziarat === true` + Direct `MUX` `gms_id === null` `P-25`), and `amaarshoaib-mcp` (`:8799`, `27` SV blocks w/ Child/`32k` Infant + `500 SAR` Visa / `85 SAR` Bus, banning `/airline-groups.php` & broken `/flights/*` NDC), retire Chrome CDP units in `web/ops/linux-sync-vm/`, and lock `12/12` vendor MCP parity across all 4 multi-harness configs and `verify-cdd.mjs`.
**Done when:** all 4 new MCP repos compile (`dist/index.js`), pass `typecheck`, `lint`, and offline `vitest run`, `web/ops/linux-sync-vm/` has zero CDP units & all 12 Pure-HTTP services passing `spec-0073-linux-sync-vm.test.ts`, and `web/` `npm run cdd:check` passes `9 / 9` with `12/12` vendor MCP parity.
spec [0081](docs/specs/0081-v2-slice-4-build-4-new-pure-http-mcps-and-systemd.md) · code in `C:\dev\{alhaider,alsaboor,mct,amaarshoaib}-mcp`, `web/ops/linux-sync-vm/`, `.mcp.json`

- [x] Design it (spec): `/architect v2 slice 4 build 4 new pure http mcps and systemd` ([0081](docs/specs/0081-v2-slice-4-build-4-new-pure-http-mcps-and-systemd.md))
- [x] Build it: `/develop v2 slice 4 build 4 new pure http mcps and systemd`
  - [x] Milestone 1: Build `C:\dev\alhaider-mcp` (`:8796`) & `C:\dev\mct-mcp` (`:8798`) Pure-HTTP Upheld Laravel daemons (`AC-1`, `AC-3`)
  - [x] Milestone 2: Build `C:\dev\alsaboor-mcp` (`:8797`, Sabre GDS+NDC) & `C:\dev\amaarshoaib-mcp` (`:8799`) Pure-HTTP Journey Online daemons (`AC-2`, `AC-4`)
  - [x] Milestone 3: Update `web/ops/linux-sync-vm/` (0 CDP, 12 Pure-HTTP `systemd` services + `.env.example` + tests) (`AC-5`)
  - [x] Milestone 4: Lock `12/12` multi-harness `.mcp.json` & `verify-cdd.mjs` Gate 3 parity + verify all builds/tests (`AC-5`)
- [x] Verify it: `/check verify v2 slice 4 build 4 new pure http mcps and systemd`
- [x] Test it: `/test v2 slice 4 build 4 new pure http mcps and systemd` (`4` new repos · `67` tests + `spec-0073` `7/7` + `cdd:check` `9/9`)

## Slice 103: V2 Slice 5 — Admin Live GDS/NDC Triad (`D-03`) & 1-Click Live Verify (`SAER-WIN-02`)

### 107. Slice 103 · Spec 0082 · V2 Slice 5 — Admin Live GDS/NDC Triad (`D-03`) & 1-Click Live Seat/Price Verify (`SAER-WIN-02`) · done · Beta

Build the Admin-only Live GDS/NDC Triad orchestrator (`web/lib/gds/*`) fanning out in parallel across `TravelsNetwork.pk` (`:8795`), `Al-Saboor` (`:8797`, plus lazy live `fareRules` & 31-day `calendarFares`), `TFC IATI` (`:8790`), and optional opt-in `KPT` (`:8793`) with a `90s` bounded LRU cache, `18s` per-engine timeout, `D-17` priority yield locks, `-3%` SV/PK commission math, cross-engine itinerary dedup/savings, 1-click `SAER-WIN-02` single-supplier live seat/price drift verification (`web/lib/v2-engine/live-verify.ts`), strict server-side `T-061` staff redaction, `live_gds_quotes` persistence (`web/app/actions/live-gds.ts`), and the reusable `Operate`-mode `/admin/desk/live-gds` workbench with `UX-RT-01` Client-Safe Mode and `UX-RT-02` `30m` stale-quote badges.
**Done when:** all `web/lib/gds/*`, `live-verify.ts`, Server Actions, and `Operate`-mode UI compile cleanly with zero `any`, offline Vitest suites prove caching, partial-failure resilience, `D-17` priority locks, drift detection, and `T-061` zero-leak redaction, and `next typegen`, `typecheck`, `lint`, `ui:lint`, and `cdd:check` pass.
spec [0082](docs/specs/0082-v2-slice-5-live-gds-triad-and-live-verify.md) · code in `lib/gds/`, `lib/v2-engine/live-verify.ts`, `lib/validations/live-gds.ts`, `app/actions/live-gds.ts`, `components/admin/gds/`, `app/admin/(dashboard)/desk/live-gds/`

- [x] Design it (spec): `/architect v2 slice 5 live gds triad and live verify` ([0082](docs/specs/0082-v2-slice-5-live-gds-triad-and-live-verify.md))
- [x] Build it: `/develop v2 slice 5 live gds triad and live verify`
  - [x] Milestone 1: Loopback MCP client, `90s` LRU cache, `D-17` priority orchestrator, 4-engine translation & cross-engine dedup (`lib/gds/*`) (`AC-1`, `AC-2`, `AC-3`)
  - [x] Milestone 2: Single-supplier `SAER-WIN-02` 1-click live seat/price drift verification (`lib/v2-engine/live-verify.ts`) (`AC-3`, `AC-4`)
  - [x] Milestone 3: Zod validations, `requireAdmin()` Server Actions, `live_gds_quotes` + `audit_logs` persistence & `T-061` staff redaction (`lib/validations/live-gds.ts`, `app/actions/live-gds.ts`) (`AC-4`)
  - [x] Milestone 4: Reusable `Operate`-mode `/admin/desk/live-gds` UI, Live Fare Rules drawer, Live Verify drift modal, sidebar link & full Vitest + static verification (`AC-5`)
- [x] Verify it: `/check verify v2 slice 5 live gds triad and live verify`
- [x] Test it: `/test v2 slice 5 live gds triad and live verify` (`tests/unit/gds/` — `3` files, `24` tests + `ui:lint` `0 FAIL/0 REFLEX`)

## Slice 104: V2 Slice 6 — 5-Workspace Admin OS Part A (Command Radar, Customers CRM, Multi-Option Quotes & Multi-Vendor Fulfillment/Payables)

### 108. Slice 104 · Spec 0083 · V2 Slice 6 — 5-Workspace Admin OS Part A (Command Radar, Customers CRM, Multi-Option Quote Builder & Multi-Vendor Fulfillment/Payables) · done · Beta

Build Part A of the V2 5-Workspace Admin OS: live Command Radar on `/admin` (`SAER-WIN-01` schedule alerts with `wa.me` notify, `RT-04` expiring holds, `RT-14`/`RT-15` overdue balances & `180d` passport flags, `D-09` discount queue), unified Customers CRM (`/admin/desk/customers`) with atomic multi-SIM `mergeCustomersAction` (`RT-09`), Multi-Option Family Quote Builder (`/admin/desk/quotes`) with `D-10` Hotels-Only/Custom resolver, `room_mix_json` auto-splitter (`SAER-WIN-03`), `RT-16` early-arrival check, embedded Slice 5 `LiveGdsDesk` & `LiveVerifyDriftModal`, and `D-09` margin approval gate, plus Multi-Vendor Booking Fulfillment, per-traveller e-Visa/e-Ticket & `180d` passport tracking on `/admin/applications/[id]`, `super_admin` Lump-Sum Supplier Payables (`/admin/desk/payables`, `RT-03`, `SAER-WIN-07` unique TRN guard), and global `UX-RT-01` Client-Safe Mode.
**Done when:** all V2 domain helpers, Zod schemas, Server Actions, Command Radar query, `Operate`-mode pages/components, and offline Vitest suites compile cleanly with zero `any`, enforce server-side `T-061` staff redaction, and pass `next typegen`, `typecheck`, `eslint`, `ui:lint`, `admin-operate-alignment.test.ts`, and `cdd:check`.
spec [0083](docs/specs/0083-v2-slice-6-admin-os-part-a-crm-quotes-fulfillment.md) · code in `lib/domain/v2-admin-ops.ts`, `lib/validations/v2-admin-ops.ts`, `lib/queries/command-radar.ts`, `app/actions/{customers,customer-quotes,fulfillment-payables}.ts`, `components/admin/{shell,dashboard,desk,applications}/`, `app/admin/(dashboard)/`

- [x] Design it (spec): `/architect v2 slice 6 admin os part a crm quotes fulfillment` ([0083](docs/specs/0083-v2-slice-6-admin-os-part-a-crm-quotes-fulfillment.md))
- [x] Build it: `/develop v2 slice 6 admin os part a crm quotes fulfillment`
  - [x] Milestone 1: Pure V2 admin ops domain helpers, Zod validations & Command Radar query (`AC-1`–`AC-4`)
  - [x] Milestone 2: Customers CRM, Multi-Option Quote Builder & Multi-Vendor Fulfillment/Payables Server Actions + offline Vitest suites (`AC-1`–`AC-4`)
  - [x] Milestone 3: Global Client-Safe Mode (`UX-RT-01`), Command Radar, Customers CRM, Quote Builder, Payables & Application Fulfillment/Travellers `Operate`-mode UI (`AC-5`)
  - [x] Milestone 4: Full `typegen`, `typecheck`, `eslint`, `ui:lint`, Vitest & `cdd:check` verification (`AC-1`–`AC-5`)
- [x] Verify it: `/check verify v2 slice 6 admin os part a crm quotes fulfillment`
- [x] Test it: `/test v2 slice 6 admin os part a crm quotes fulfillment` (`tests/unit/v2-admin-ops/` — `2` files, `21` tests + `admin-operate-alignment` `10/10`)

## Slice 105: V2 Slice 7 — 5-Workspace Admin OS Part B (Grouped Inventory, `D-10` Rate Cards, 3-Template Poster/PDF Studio & 12-Daemon Sync Control Plane)

### 109. Slice 105 · Spec 0084 · V2 Slice 7 — 5-Workspace Admin OS Part B (Grouped Inventory, `D-10` Rate Cards, Native 3-Template Poster/PDF Studio & 12-Daemon Sync Control Plane) · done · Beta

Build Part B of the V2 5-Workspace Admin OS: Flight-Group grouped Umrah Inventory (`/admin/inventory`, `UX-RT-04` lazy expand, `SAER-WIN-06` Flash Deal toggle, batch selection -> Poster Studio) + unified `D-10` Rate Cards (Hotels/Visas/Transport w/ `RT-01`, `RT-18` VAT/Muni, peak overrides & quarantine inspector), zero-Chrome Native 3-Template Branded Poster & Quotation PDF Studio (`/admin/inventory/studio` powered by `sharp` + `qrcode` adapting `umrah-single-package-poster`, `umrah-package-posters`, and `umrah-quotation-pdf` w/ KPT room columns, `D-20` inclusion fidelity, `POST REF` QR, 1-click Copy PNG, `D-09` floor block & `generated_documents` tracking), and the `super_admin`-only 12-Daemon Pure-HTTP Sync Control Plane (`/admin/sync`, `D-17` rolling hour meters, leases, cooldowns, drop ratios, wallet credits, quarantine review & global pause/resume).
**Done when:** all Studio renderers/routes, Inventory & `D-10` Rate Card queries/actions, 12-Daemon Sync control actions, `Operate`-mode UI pages, and offline Vitest suites pass `next typegen`, `typecheck`, `eslint`, `ui:lint`, `admin-operate-alignment.test.ts`, and `cdd:check`.
spec [0084](docs/specs/0084-v2-slice-7-admin-os-part-b-inventory-studio-sync.md) · code in `lib/studio/`, `lib/queries/v2-inventory-sync.ts`, `app/actions/{studio-documents,v2-inventory,v2-sync-control}.ts`, `app/api/admin/studio/render/`, `components/admin/{inventory,studio,sync}/`, `app/admin/(dashboard)/{inventory,sync}/`

- [x] Design it (spec): `/architect v2 slice 7 admin os part b inventory studio sync` ([0084](docs/specs/0084-v2-slice-7-admin-os-part-b-inventory-studio-sync.md))
- [x] Build it: `/develop v2 slice 7 admin os part b inventory studio sync`
  - [x] Milestone 1: Zero-Chrome `sharp` + `qrcode` 3-Template Branded Poster/PDF engine, Server Actions, `/api/admin/studio/render` & Vitest suite (`AC-1`, `AC-2`)
  - [x] Milestone 2: Grouped Inventory, `D-10` Rate Cards & 12-Daemon Sync Control Plane queries, validations, actions & Vitest suite (`AC-3`, `AC-4`)
  - [x] Milestone 3: `Operate`-mode UI for `/admin/inventory`, `/admin/inventory/studio`, `/admin/sync`, sidebar/topbar & Quote Builder deep link (`AC-5`)
  - [x] Milestone 4: Full `typegen`, `typecheck`, `eslint`, `ui:lint`, Vitest & `cdd:check` verification (`AC-1`–`AC-5`)
- [x] Verify it: `/check verify v2 slice 7 admin os part b inventory studio sync`
- [x] Test it: `/test v2 slice 7 admin os part b inventory studio sync` (`tests/unit/v2-studio/` `8/8` + `tests/unit/v2-inventory-sync/` `12/12` + `admin-operate-alignment` `10/10`)

## Slice 106: V2 Slice 8 — Public Storefront Alignment (Land-Only Hub, Family Compare, `/quote/[token]` & `RT-08`)

### 110. Slice 106 · Spec 0085 · V2 Slice 8 — Public Storefront Alignment (Land-Only Hub, Umrah-Native Family Compare, `/quote/[token]` Portal & `RT-08` Expired Recovery) · done · Beta

Build the V2 public storefront upgrades (`D-08`, `D-16`, `D-20`, `RT-08`, `RT-13`, `RT-17`, `SAER-WIN-03`): evergreen indexable `/umrah-packages/land-only` hub (plus `sitemap.ts` + JSON-LD), Umrah-native 2–3 finalist Family Compare tray & `/compare` workbench (`buildSmartFamilyRoomMix`, exact total family PKR + `+PKR` delta, `D-20` Ziyarat diff, 1-tap Family & Agency WhatsApp share), token-gated `/quote/[token]` multi-option family quote portal with `RT-17` `validUntil` expiry blocking and rate-limited selection/revision actions, and `RT-08` expired V2 departure recovery (`noindex, follow` + live replacements instead of `404`), with zero wholesale SAR/net serialization (`CONST-SEO-03`).
**Done when:** all `lib/public/*`, `public-quote-portal.ts`, public pages/components, and offline Vitest suites compile cleanly with zero `any` or wholesale leakage and pass `next typegen`, `typecheck`, `eslint`, `ui:lint`, `public-storefront-alignment.test.ts`, and `cdd:check`.
spec [0085](docs/specs/0085-v2-slice-8-public-storefront-compare-land-only-quote-portal.md) · code in `lib/public/`, `app/actions/public-quote-portal.ts`, `components/public/{compare,quote,umrah}/`, `app/(public)/{umrah-packages/land-only,compare,quote/[token]}/`

- [x] Design it (spec): `/architect v2 slice 8 public storefront compare land only quote portal` ([0085](docs/specs/0085-v2-slice-8-public-storefront-compare-land-only-quote-portal.md))
- [x] Build it: `/develop v2 slice 8 public storefront compare land only quote portal`
  - [x] Milestone 1: Pure Family Compare engine (`lib/public/family-compare.ts`), wholesale-free public queries (`lib/public/v2-storefront-queries.ts`), quote portal actions & Vitest suite (`AC-1`–`AC-4`)
  - [x] Milestone 2: Sticky Family Compare tray, `/compare` workbench & `UmrahPackageCard` compare toggle (`AC-1`, `AC-5`)
  - [x] Milestone 3: Evergreen `/umrah-packages/land-only` hub + `sitemap.ts`, `/quote/[token]` portal & `RT-08` expired departure recovery (`AC-2`–`AC-5`)
  - [x] Milestone 4: Full `typegen`, `typecheck`, `eslint`, `ui:lint`, Vitest & `cdd:check` verification (`AC-1`–`AC-5`)
- [x] Verify it: `/check verify v2 slice 8 public storefront compare land only quote portal`
- [x] Test it: `/test v2 slice 8 public storefront compare land only quote portal` (`tests/unit/v2-public/` `30/30` + `public-storefront-alignment` `11/11` + `sloplint` `0/0/0`)

## Slice 107: V2 Slice 9A — Live V2 Sync Bridge, 12-Vendor Runner, Migration `0020` & Full V2 Seed

### 111. Slice 107 · Spec 0086 · V2 Slice 9A — Live V2 Dual-Write Sync Bridge, 12-Vendor Drip Runner, V2 Booking FKs (Migration `0020`) & Full V2 Seed · done · Beta

Provision additive V2 inventory FKs (`applications.{flight_group_id,package_option_id}`, `vendor_sync_items.{published_flight_group_id,published_option_id}`) via chained Drizzle Migration `0020`, expand `VENDOR_REGISTRY` and `web/lib/vendor-sync-runner/` from 8 to all 12 Zero-Chrome Pure-HTTP MCPs (`:8788–:8799`), wire a transactional V2 dual-write sync bridge (`mirrorVendorSyncPayloadToV2Tx`) into `POST /api/admin/vendor-sync` populating `umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `hotel/visa/transport_rate_cards`, and `flight_schedule_alerts` (`SAER-WIN-01`), and add idempotent `2×`-safe `web/db/seed-v2.ts` seeding all 12 suppliers and every V2 Admin/Storefront workspace.
**Done when:** Migration `0020` chains cleanly (`cdd:check` `21/21`), all 12 MCPs are wired in `vendor-registry` & `vendor-sync-runner`, `mirrorVendorSyncPayloadToV2Tx` & `seed-v2.ts` pass offline Vitest suites, and `typecheck`, `eslint`, and `cdd:check` pass.
spec [0086](docs/specs/0086-v2-slice-9a-live-sync-bridge-12-vendor-runner-and-v2-seed.md) · code in `db/schema/`, `drizzle/0020_*`, `db/seed-v2.ts`, `lib/domain/vendor-registry.ts`, `lib/vendor-sync-runner/`, `lib/v2-engine/v2-sync-bridge.ts`, `app/api/admin/vendor-sync/route.ts`

- [x] Design it (spec): `/architect v2 slice 9a live sync bridge 12 vendor runner and v2 seed` ([0086](docs/specs/0086-v2-slice-9a-live-sync-bridge-12-vendor-runner-and-v2-seed.md))
- [x] Build it: `/develop v2 slice 9a live sync bridge 12 vendor runner and v2 seed`
  - [x] Milestone 1: Additive V2 FKs (`applications` + `vendor_sync_items`), chained Migration `0020`, and idempotent `db/seed-v2.ts` (`AC-1`, `AC-4`)
  - [x] Milestone 2: Expand `VENDOR_REGISTRY` & `vendor-sync-runner` to all 12 Pure-HTTP MCPs (`:8788–:8799`) (`AC-2`)
  - [x] Milestone 3: Transactional V2 dual-write sync bridge (`v2-sync-bridge.ts`) wired into `POST /api/admin/vendor-sync` (`AC-3`)
  - [x] Milestone 4: Offline Vitest suites, `typecheck`, `eslint`, and `cdd:check` verification (`AC-5`)
- [x] Verify it: `/check verify v2 slice 9a live sync bridge 12 vendor runner and v2 seed`
- [x] Test it: `/test v2 slice 9a live sync bridge 12 vendor runner and v2 seed` (`v2-sync-bridge` `8/8`, `v2-schema-and-backfill` `6/6`, `vendor-drip-sync-runner` `8/8`, `spec-0073` `7/7`, `cdd:check` `9/9`)

## Slice 108: V2 Slice 9C — Final V1 → V2 Schema Cutover & Exact `48`-Table V2 Target Schema

### 112. Slice 108 · Spec 0087 · V2 Slice 9C — Final V1 → V2 Schema Cutover, Migration `0021` & Exact `48`-Table V2 Target Schema · done · Beta

Migrate every remaining runtime reader, writer, booking transaction, SEO matrix/sitemap query, Admin Dashboard widget, vendor sync ingestor, Trigger.dev expiry cron, and CI SQL check off the 5 legacy V1 tables (`group_packages`, `group_departures`, `vendor_catalog_rates`, `visa_rates`, `transport_rates`), 4 legacy V1 FKs, and 11 flat legacy `hotels` tariff columns onto the normalized V2 tables (`umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `hotel/visa/transport_rate_cards`), then generate chained Drizzle Migration `0021` dropping the legacy V1 schema to land cleanly on the exact `48`-table V2 target schema.
**Done when:** zero runtime files reference dropped V1 tables/columns, fresh (`0000`–`0021`) and in-place (`0020`→`0021`) migrations yield exact `48` tables / `22` migrations on `.env.audit`, `2× db:seed` + `2× db/backfill-v2.ts` pass idempotently, and `typecheck`, `eslint`, full `npm test`, standalone `next build`, Playwright + Axe QA, and `cdd:check` (`9/9`) all pass.
spec [0087](docs/specs/0087-v2-slice-9c-final-v1-cutover-and-48-table-schema.md) · code in `db/schema/`, `drizzle/0021_*`, `db/{seed,seed-v2,backfill-v2}.ts`, `lib/`, `app/`, `components/`, `trigger/`, `tests/`

- [x] Design it (spec): `/architect v2 slice 9c final v1 cutover and 48 table schema` ([0087](docs/specs/0087-v2-slice-9c-final-v1-cutover-and-48-table-schema.md))
- [x] Build it: `/develop v2 slice 9c final v1 cutover and 48 table schema`
  - [x] Milestone 1: Wave 1 — `D-10` Rate Card Cutover (`visa_rates`, `transport_rates`, `vendor_catalog_rates` & 11 flat `hotels` tariffs → `*_rate_cards`) (`AC-1`)
  - [x] Milestone 2: Wave 2 — V2 Umrah Matrix, Storefront, Bookings, Vendor Sync, Cron & Retired Studio Redirects (`AC-2`, `AC-3`)
  - [x] Milestone 3: Wave 3 — Drop 5 legacy V1 tables, 2 enums, 4 FKs & 11 `hotels` cols + chained Migration `0021` (`48` tables) + `seed.ts` / `backfill-v2.ts` (`AC-4`)
  - [x] Milestone 4: Test suite alignment & live `.env.audit` PG, `next build`, Playwright + Axe & `cdd:check` verification (`AC-4`, `AC-5`)
- [x] Verify it: `/check verify v2 slice 9c final v1 cutover and 48 table schema` (in-place + fresh PG 16 exact `48` tables / `22` migrations, `2× db:seed`, `2× db/backfill-v2.ts`, standalone `next build` `157/157` pages, `j28` Playwright + Axe `3/3` PASS)
- [x] Test it: `/test v2 slice 9c final v1 cutover and 48 table schema` (Node/W3 `224/224`, W6 `32/32`, Integration `11/11`, Gate B `5/5`, Unit suites, `j28` E2E `3/3`, `tsc` `0`, `eslint` `0`, `cdd:check` `9/9`)

## Deferred

Out of scope for the current build pass, kept so the plan stays honest.

- **Single leg group ticket arrival time backfill across 8 vendor MCPs**: audit single leg ticket parsers across all 8 vendor MCP adapters so every single leg ticket populates `segmentsJson[].arrivalTime` for 100% arrival and duration display on `/group-tickets` (from spec 0076) · needs a decision · Alpha

- **Online card payment gateway**: collect online credit card or bank checkout payments directly on the website · needs a decision · GA
- **Passport MRZ text pre fill**: optional OCR pre fill of passport numbers and expiry dates on the pilgrim document checklist (from spec 0029) · needs a decision
- **TravelsNetwork on demand live GDS and NDC flight search (`travelsnetwork.pk`)**: build a zero cron on demand live GDS and NDC search adapter (strictly isolated from scheduled Group Tickets sync) for Custom Umrah non group dates, Business Class, and carrier NDC quotes once the 8 scheduled inventory vendors are live · needs a decision · Beta
- **Upstream FullUmrahPackage standalone tickets and hotel photo enrichment**: extend the Jinnah integration with optional upstream standalone Umrah tickets and curated R2 hotel photo imports once standalone ticket fulfillment and retail vs net pricing basis are confirmed with Jinnah Travels · needs a decision · Beta

## Legend

**The decision box.** Every feature carries exactly one, the sub-task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack & architecture), so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

**Feature lifecycle**: the scope updates as a feature moves; each row is what it shows and who sets it:

| State                        | Set by                                                                                 | The feature shows                                                                                                                                                                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `planned` · needs a decision | `/scope`                                                                               | one box: `Design it (spec): /architect <feature>`                                                                                                                                                                                            |
| `in-progress` (designed)     | **`/architect` at spec capture**                                                       | `Design it` ticked; spec linked; `Build it: /develop <feature>` + **2 to 5 milestones**; the tier's closing boxes (`Verify it` Alpha+, `Test it` Beta+, `Review it` + `Document it` GA); any surfaced follow-up enrolled                     |
| `in-progress` (building)     | `/develop`                                                                             | milestone sub-boxes tick one by one; code pointer filled                                                                                                                                                                                     |
| `in-progress` (verified)     | `/check verify`                                                                        | `Build it` + milestones ticked; `Verify it` ticked                                                                                                                                                                                           |
| `done`                       | **you, when you decide it is** (any skill sets it when you say so); `/sync` reconciles | boxes you ran ticked, skipped ones marked skipped; the tier's last stage (`Prototype` → after `/develop`; `Alpha` → after `/check verify`; `Beta`/`GA` → after `/test`) is the suggested point to call it done; `/sync` captures conventions |

- **Next step** = the first unticked box (always a command or a tracked milestone).
- **needs a decision** = run `/architect` first; otherwise straight to `/develop` (or `/audit` for standards & tooling). The tag drops once the spec is captured.
- **Atomic build tasks live in the spec's `## Build plan`, not here**: the scope carries only the milestone rollup.
- **Status** `planned` → `in-progress` → `done`, plus `existing` (pre-workflow) and `dropped` (de-scoped, kept for history).
- **Approach tag** beside a heading (e.g. `· Facade`) overrides the project default for that feature; no tag = inherits it.
- **Workflow tier tag** beside a heading (e.g. `· GA`, `· Prototype`) sets that one feature's rigor above or below the project default; no tag inherits the default. It decides the feature's check boxes and each skill's next suggestion.
- **Workflow** (header line) is the project default, what runs after `/develop`: **Prototype** = nothing (trust develop's own build time self check); **Alpha** = `/check verify`; **Beta** = `/check verify` then `/test`; **GA** = adds a fresh model `/check review` then `/document`. A feature built on an unratified decision (an `Assumed` spec) stays flagged, but that never blocks `done`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
