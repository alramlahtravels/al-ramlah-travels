<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Al Ramlah Travels (`سفريات الرملة`)

## Stack

- **Language / Runtime**: TypeScript 5, Node 22+ LTS
- **Framework**: Next.js 16.4.6+ (App Router, `output: "standalone"`), React 19.2.8 (deployed on Vercel / Docker Standalone)
- **Database & ORM**: PostgreSQL 16 — dual-driver Drizzle ORM (`drizzle-orm`, `drizzle-kit`) over Neon Serverless (`@neondatabase/serverless`) in production and `node-postgres` (`pg.Pool`) for local Docker & CI (exact **`48`** V2 target tables, `61` enums, `61` SQL `CHECK` constraints across `db/schema/`, `22` chained migrations `0000`–`0021`, append-only `audit_logs` immutability trigger)
- **Authentication & Security**: Better Auth (`better-auth`) with disabled public sign-up (`403`), live DB `isActive` session revocation (`super_admin` and `staff` roles), PostgreSQL `rate_limit_buckets`, `v2:` HKDF-AES-256-GCM secret vault (`lib/security/vault.ts`), and PII-redacted structured logger (`lib/logger.ts`)
- **Validation & UI**: Zod (`zod`), Tailwind CSS v4 (locked light Haramain palette in [DESIGN.md](DESIGN.md)), Base UI (`@base-ui/react`), shadcn/ui (`base-nova` preset in `components/ui/`), Lenis (`lenis`), GSAP (`gsap`, `@gsap/react`), Motion (`motion`), `@dnd-kit/*` (Kanban Desk), `cmdk` (`Cmd+K`), Recharts 3.8, Lucide React
- **AI, Email, Media & Durable Jobs**: Vercel AI SDK (`ai`, `@openrouter/ai-sdk-provider` with Zero-Data-Retention `data_collection: "deny"`, `@ai-sdk/google`), Resend (`resend`, `@react-email/components` — `OD-02`), Trigger.dev Cloud v4 (`@trigger.dev/sdk` — `2` PKT maintenance crons on `1` bounded queue), Cloudflare R2 (`@aws-sdk/client-s3` — public asset prefixes vs private signed `/api/media/[...key]` PII prefixes per `OD-06`), and `sharp` (reserved for V2 4K poster rendering)
- **Messaging, Vendor Sync & SEO/GEO Engines**:
  - **Zero-Maintenance `wa.me` Links, Direct Booking Ledger & 12-Vendor Drip Sync (`OD-12`, `OD-13`, `Specs 0032–0087`)**: E.164 `wa.me` links (`lib/phone.ts`), direct financials (`agreedTotalPkr`, `paymentStatus`) + `application_payments`, `group_tickets`, normalized V2 `umrah_flight_groups`/`umrah_package_options` + `D-10` `*_rate_cards`, pure-identity `hotels` (`hotel_aliases`, `mergeHotelsAction`), and single-runner anti-burst Drip Sync (`npm run vendor:sync` → 12 pure-HTTP MCPs → `vendor_sync_items`, paused by default)
  - **In-App Social Scheduler Retired (`D-07`, `Spec 0077`)**: Core 5 Social OAuth & `/admin/campaigns` decommissioned in favor of V2 Native 3-Template 4K Poster/PDF Studio (`D-06`, `/admin/inventory/studio`) and external `content/` Composio workflows
  - **Public Hub-and-Spoke SEO/GEO & Attribution (`Spec 0025`, `Spec 0032`, `Spec 0048`–`0049`)**: `20` indexable public route patterns (`app/(public)/**` incl. `/group-tickets`, verified `/hotels/{makkah,madinah}/[hotelSlug]` spokes with Google Maps + `<HotelGalleryLightbox />`, `await searchParams` gateway/facet boards), RFC 9309 `app/robots.ts` (zero `Host:`), unpaginated `getPublicUmrahMatrixSnapshot()` `app/sitemap.ts` + `revalidateInventorySeoPaths`, `public/llms.txt`, `1200×630` `next/og` cards, penalty-free JSON-LD (`lib/seo/json-ld.ts` w/ `geo`/`hasMap` & matrix range), wholesale-SAR/vendor-net-stripped public DTOs (`lib/seo/public-queries.ts`), `<Suspense>` builder URL prefill, and 7-column first-touch UTM attribution
- **Package manager**: npm

## Build approach

**Tracer Bullet** (vertical slices where each feature is built end to end through PostgreSQL, Drizzle ORM, Server Actions, and UI).
**Workflow tier**: **Alpha** project default (`/architect` → `/develop` → `/check verify` → `/sync`), with core schema, security, vendor sync, social, and SEO slices at **Beta** (`/architect` → `/develop` → `/check verify` → `/test` → `/sync`).

## Context-Driven, Design-Driven & Spec-Driven Orchestration (CDD + SDD)

1. **Orchestrator & Subagents**:
   - The main thread acts strictly as the **Orchestrator** managing [docs/scope/scope.md](docs/scope/scope.md), disjoint `Owned Paths` boundaries, and shared rollup files (`AGENTS.md`, `package.json`, `docs/scope/scope.md`).
   - Delegate deep architecture, vertical feature slices, schema/auth work, and code reviews to `Model: "pro"` subagents; delegate focused scans, token checks, and isolated small tasks to `Model: "flash"` subagents.
2. **Lifecycle & Quality Gates**:
   - Read [docs/CONSTITUTION.md](docs/CONSTITUTION.md) (`CONST-*` invariants), [docs/INDEX.md](docs/INDEX.md) (Capability Atlas), [PRODUCT.md](PRODUCT.md), and [DESIGN.md](DESIGN.md) before designing or coding.
   - `/scope` → [docs/scope/scope.md](docs/scope/scope.md) · `/architect` + `/archify` (`node ../services/archify/archify/bin/archify.mjs`) → [docs/specs/_TEMPLATE.md](docs/specs/_TEMPLATE.md) (`AC-N` EARS + `Owned Paths` + `Value Sourcing`) · `/impeccable shape`, `/hallmark` & `/gemini-frontend-design` → UI planning locked to [DESIGN.md](DESIGN.md) · `/develop` + `/ponytail` → minimal-diff milestone build (`satisfies AC-N`) · `npm run ui:lint` & `/impeccable critique` / `polish` → anti-slop UI sweep · `/check verify` / `review` + `/ponytail-review` + `/archify-pr` → [docs/reviews/](docs/reviews/) · `/test` → [test-preferences.json](test-preferences.json) (`covers: AC-N`) · `/sync` & `npm run cdd:check` → [scripts/verify-cdd.mjs](scripts/verify-cdd.mjs).

## Commands

```bash
npm ci                                                                              # Install dependencies
npm run dev                                                                         # Development server
npm run cdd:check                                                                   # Deterministic 9-gate CDD/SDD, Content OS & Drizzle parity verifier
npm run ui:lint -- app/(public)                                                     # Hallmark static anti-slop UI gate (sloplint.mjs)
npm audit --omit=dev --audit-level=high                                             # Production CVE audit (0 critical/high)
npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json # Strict TS checks
npm run lint && npm run format                                                      # ESLint (0 errors) & Prettier
npm test                                                                            # Hermetic unit, property, SEO & PG suite (.env.audit)
npm run test:e2e                                                                    # Playwright E2E + Axe WCAG 2.2 AA (J1–J26)
npm run build                                                                       # Production standalone build
npm run trigger:dev && npm run trigger:deploy                                       # Trigger.dev v4 worker dev & deploy
npm run vendor:sync -- status                                                       # Canonical multi-vendor drip sync CLI (paused by default; RB-11)
npm run db:generate && npm run db:migrate && npm run db:seed && npm run db:backup   # Drizzle DB lifecycle
```

## Specs, Design & Governance Artifacts

- **Constitution & Invariants (`CONST-*`, `OD-01`–`OD-15`)**: [docs/CONSTITUTION.md](docs/CONSTITUTION.md)
- **Capability-to-Code-to-Test Atlas**: [docs/INDEX.md](docs/INDEX.md)
- **Product & Visual System Truth**: [PRODUCT.md](PRODUCT.md) & [DESIGN.md](DESIGN.md)
- **Living Scope, Spec Template & Test Config**: [docs/scope/scope.md](docs/scope/scope.md), [docs/specs/_TEMPLATE.md](docs/specs/_TEMPLATE.md) (`0001`–`0087` in [docs/specs/](docs/specs/)), [test-preferences.json](test-preferences.json)
- **Certifications & Runbooks (`RB-01`–`RB-13`)**: [docs/audit/PRODUCTION_READINESS.md](docs/audit/PRODUCTION_READINESS.md), [docs/audit/SEO_READINESS.md](docs/audit/SEO_READINESS.md), [docs/audit/FINAL_REPORT.md](docs/audit/FINAL_REPORT.md), [docs/audit/runbooks/](docs/audit/runbooks/)
- **B2B Vendor Intelligence Atlas**: [docs/vendors/INDEX.md](docs/vendors/INDEX.md), [_cross-vendor-comparison.md](docs/vendors/_cross-vendor-comparison.md), [_current-repo-sync-and-cdd-audit.md](docs/vendors/_current-repo-sync-and-cdd-audit.md)

## Core Rules (Summary — Full Registry in `docs/CONSTITUTION.md`)

- **Local-first UI testing & explicit-only deployment**: For UI tweaks and iterative design/layout checks, spin up and verify against the local Next.js app (`npm run dev`) using headless Playwright/browser checks rather than deploying to Vercel for small changes. **Never deploy to Vercel (or `git push` to trigger production deploys) unless the user explicitly instructs you to deploy.**
- **Verify Next.js 16, Drizzle & Better Auth first**: Check `node_modules/next/dist/docs/`, [../services/drizzle-orm/](../services/drizzle-orm/), and [../services/better-auth/](../services/better-auth/) before writing routes, `proxy.ts`, caching, `next/image` (`preload`), async `params`/`searchParams`, ORM queries, or auth code.
- **Hermetic DB safety (`CONST-SEC-08`)**: Never point `npm test`, `npm run test:e2e`, or scripts at live `.env` (`neon.tech`); always target `.env.audit` (`127.0.0.1:54329/alramlah_audit`).
- **Single luxury light theme, Base UI & WCAG 2.2 AA (`CONST-UI-01`..`05`, `OD-15`)**: No dark mode; Royal Midnight Petrol Teal `#0A2433`, Warm Canvas `#FAF9F6`, decorative Champagne Gold `#D4B06A` vs text-safe `--gold-text` `#8A6420` (`>=4.5:1`), `Manrope` headings (`Marcellus` `400` wordmark-only), `tabular-nums`, `<ArabicText lang="ar" dir="rtl">`, and `@base-ui/react` `render` prop (never Radix `asChild`).
- **Strict AuthZ, Zod & Redaction (`CONST-SEC-02`..`04`)**: Validate every Server Action and Route Handler with `zod` and `requireAdmin()` / `requireSuperAdmin()`, redacting wholesale net costs & internal margins for `staff` (`T-061`). Zero `any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable`.
- **Public SEO/GEO & Domain Laws (`CONST-SEO-01`..`06`, `CONST-DOM-01`..`09`)**: Apex `https://alramlahtravels.com`, RFC 9309 `robots.ts` (zero `Host:`), read-only `gsc` MCP (`../services/mcp-gsc` via `uv run`, `~/.config/claude-seo/oauth-client.json`), zero wholesale SAR or vendor net serialization in public RSC/JSON-LD, `<Suspense>` around `<UtmTracker />` & `<PlannerUrlHydrator />`, server-derived visa tiers (`<=30d` vs `31–90d`), `"Live Rate"` vs `Visa Only`/Group fixed PKR, Makkah → `JED` entry lock, `Adults + Children` bed/seat math (`Infants` = `0` beds/`0` seats + `infantPricePkr`), `SELECT ... FOR UPDATE` seat holds on `approved` (`umrah_flight_groups` and `group_tickets`), and `/voucher/[token]` gated on `approved` + verified payment.
- **Anti-Burst Drip Vendor Sync (`CONST-SYNC-01`..`03`, `OD-13`, `Spec 0047`, `0068`–`0074`, `0080`–`0081`)**: `scripts/vendor-sync.ts` (`npm run vendor:sync`, `~/.alramlah-vendor-sync/`, atomic `sync.lock` + `.bak`, `>50%` 2-scan drop-ratio breaker, HTTPS `GET /api/admin/vendor-sync/config`, paused by default) is the **only** permitted vendor sync runner (`verify-cdd.mjs` blocks duplicate sync scripts). All **12** vendor MCPs (`:8788–:8799`: `upsky`, `saer`, `tfctours`, `jinnah`, `rahimia`, `kpttravels`, `skypass`, `travelnetwork`, `alhaider`, `alsaboor`, `mct`, `amaarshoaib`) are **100% Zero-Chrome Pure-HTTP** (`D-12`, optional `VENDOR_PROXY_<SLUG>`, `/health` + `/rpc`, `ops/linux-sync-vm/` `0` CDP) enforcing `concurrency = 1`, `D-17` `8–15s` pacing & rolling hourly caps, `0` retries + `>= 60m` cooldown on `429/403/5xx/CF/409`, `09:00–23:00 PKT` scheduled window, SHA-256 delta pushes, and independent per-vertical reconciliation.
- **On-Demand Admin Live GDS/NDC Triad (`D-03`, `Spec 0082`, NEVER Cron-Synced / NEVER Public)**: Synced group tickets/packages are **100% Economy-only** blocks. For **Business/First Class, same-day, multi-city, or non-group dates**, use the Admin-only Live GDS Desk (`/admin/desk/live-gds`, `lib/gds/`, `app/actions/live-gds.ts`) fanning out in parallel across **TravelsNetwork.pk** (`:8795`, `-3%` SV/PK, `10m` SITO), **Al-Saboor** (`:8797`, Sabre GDS+NDC + lazy `fareRules` & 31d `calendarFares`), **TFC IATI** (`:8790`, skipped on multi-city), and optional `super_admin`-only **KPT** (`:8793`, 24h 2FA) with `90s` LRU caching, `D-17` priority yield locks, `SAER-WIN-02` 1-click live seat/price verify (`lib/v2-engine/live-verify.ts`), `T-061` server-side staff redaction, and `UX-RT-01` Client-Safe Mode; `amaarshoaib_mcp` is strictly excluded from live GDS.

## Reference repositories ([../services/](../services/))

- [../services/postiz-app/](../services/postiz-app/), [../services/trigger.dev/](../services/trigger.dev/): Core 5 Social and Trigger.dev v4 SDK references.
- [../services/vercel-ai/](../services/vercel-ai/), [../services/openrouter-ai-sdk-provider/](../services/openrouter-ai-sdk-provider/), [../services/google-js-genai/](../services/google-js-genai/), [../services/react-email/](../services/react-email/), [../services/drizzle-orm/](../services/drizzle-orm/), [../services/better-auth/](../services/better-auth/): Core AI, email, ORM, and auth SDK clones.
- [../services/hallmark/](../services/hallmark/), [../services/impeccable/](../services/impeccable/), [../services/awesome-design-md/](../services/awesome-design-md/): UI anti-slop gates (`sloplint.mjs`), 24-command design system (`PRODUCT.md` + `DESIGN.md`), and Stitch `DESIGN.md` exemplars.
- [../services/jsmastery-skills/](../services/jsmastery-skills/), [../services/awesome-spec-driven-development/](../services/awesome-spec-driven-development/), [../services/archify/](../services/archify/), [../services/ponytail/](../services/ponytail/): Canonical v2.0.0 CDD/SDD lifecycle skills, interactive architecture/ERD/PR diagramming (`../services/archify/archify/bin/archify.mjs`), and minimal-diff/anti-bloat engineering discipline.
- [../services/gsap/](../services/gsap/), [../services/gsap-react/](../services/gsap-react/), [../services/gsap-skills/](../services/gsap-skills/), [../services/motion/](../services/motion/), [../services/motion-ai-kit/](../services/motion-ai-kit/), [../services/lenis/](../services/lenis/): Upstream GSAP, Motion, and Lenis source and skill references.
- [../services/mcp-gsc/](../services/mcp-gsc/) (live `gsc` MCP), [../services/seo/](../services/seo/), [../services/seo-monster/](../services/seo-monster/), [../services/search-console-mcp/](../services/search-console-mcp/): Audited SEO/GSC refs.

## Agent skills (`.agents/skills/`)

- **SDD, CDD, Diagrams & Minimal-Diff Discipline**: [scope](.agents/skills/scope/), [architect](.agents/skills/architect/), [audit](.agents/skills/audit/), [develop](.agents/skills/develop/), [check](.agents/skills/check/), [test](.agents/skills/test/), [debug](.agents/skills/debug/), [document](.agents/skills/document/), [sync](.agents/skills/sync/), [archify](.agents/skills/archify/), [archify-pr](.agents/skills/archify-pr/), [ponytail](.agents/skills/ponytail/) (`ponytail-{audit,debt,gain,help,review,task-to-pr}`)
- **UI, Design Craft & Primitives**: [gemini-frontend-design](.agents/skills/gemini-frontend-design/), [impeccable](.agents/skills/impeccable/), [hallmark](.agents/skills/hallmark/), [shadcn](.agents/skills/shadcn/), [migrate-radix-to-base](.agents/skills/migrate-radix-to-base/)
- **Motion, GSAP & Smooth Scroll**: [motion](.agents/skills/motion/), [gsap-core](.agents/skills/gsap-core/), [gsap-react](.agents/skills/gsap-react/), [gsap-scrolltrigger](.agents/skills/gsap-scrolltrigger/), [gsap-timeline](.agents/skills/gsap-timeline/), [gsap-performance](.agents/skills/gsap-performance/), [lenis-smooth-scroll](.agents/skills/lenis-smooth-scroll/) · MCP servers: `motion`, `trigger`, `upsky`, `travelnetwork`, `saer`, `tfctours`, `jinnah`, `rahimia`, `skypass`, `kpttravels`, `gsc`
- **Authentication (`better-auth`)**: [better-auth-best-practices](.agents/skills/better-auth-best-practices/), [better-auth-security-best-practices](.agents/skills/better-auth-security-best-practices/), [create-auth](.agents/skills/create-auth/), [email-and-password-best-practices](.agents/skills/email-and-password-best-practices/), [organization-best-practices](.agents/skills/organization-best-practices/), [two-factor-authentication-best-practices](.agents/skills/two-factor-authentication-best-practices/)
- **Durable Jobs (`trigger.dev`)**: [trigger-getting-started](.agents/skills/trigger-getting-started/), [trigger-authoring-tasks](.agents/skills/trigger-authoring-tasks/), [trigger-realtime-and-frontend](.agents/skills/trigger-realtime-and-frontend/), [trigger-cost-savings](.agents/skills/trigger-cost-savings/), [trigger-authoring-chat-agent](.agents/skills/trigger-authoring-chat-agent/), [trigger-chat-agent-advanced](.agents/skills/trigger-chat-agent-advanced/)
- **SEO/GEO & Live GSC (`CONST-SEO-06`, `OD-14`, [Spec 0049](docs/specs/0049-gsc-mcp-integration-and-robots-hygiene.md), [RB-12](docs/audit/runbooks/RB-12-gsc-mcp-and-seo-ops.md))**: 19 `seo*` skills ([seo](.agents/skills/seo/), [seo-google](.agents/skills/seo-google/): PSI/CrUX/GA4/reports) + read-only `gsc` MCP (`../services/mcp-gsc`: GSC, `generativeAi`, 10-URL inspect).

## Context files

- [app/(public)/AGENTS.md](<app/(public)/AGENTS.md>): Public 20-route Hub-and-Spoke storefront, `Spec 0025` SEO/GEO, JSON-LD & UTM attribution
- [app/admin/AGENTS.md](app/admin/AGENTS.md): 5-Workspace V2 Admin OS (`/admin`, `/desk/*`, `/inventory/*`, `/sync`, `/catalog`, `/settings`), RBAC & wholesale redaction
- [components/AGENTS.md](components/AGENTS.md): `@base-ui/react` (`base-nova`), Haramain light tokens, `<ArabicText>` & Custom Journey Builder UI guards
- [db/AGENTS.md](db/AGENTS.md): Dual-driver PostgreSQL 16 + Drizzle schema (`48` tables, `61` enums, `61` checks, `22` migrations), `FOR UPDATE` locks, `2×` seed, V2 backfill & `.env.audit` safety
- [lib/vendor-sync-runner/AGENTS.md](lib/vendor-sync-runner/AGENTS.md): 12-vendor OS-agnostic drip sync runner, split RPCs & failure taxonomy
- [trigger/AGENTS.md](trigger/AGENTS.md): Trigger.dev Cloud v4 (`1` bounded queue, `2` PKT maintenance crons & realtime hooks)

_Synchronized with Specs 0038–0087 (V2 Slices 0–9C Complete: Social Decommission `0018`, V2 17-Table Additive Schema `0019`, Additive V2 FKs `0020`, Final Legacy V1 Drop `0021` landing on exact `48`-table V2 schema, Idempotent `db/seed.ts` + `db/seed-v2.ts`, Centralized `lib/v2-engine/` + `v2-sync-bridge` + `D-10` Rate Resolver, All `12` Zero-Chrome Pure-HTTP MCPs `:8788–:8799` + 12-Vendor Drip Runner + Zero-Chrome Droplet `systemd`, Admin Live GDS Triad `D-03` + `SAER-WIN-02` Live Verify, Complete 5-Workspace V2 Admin OS + Native `sharp`+`qrcode` 3-Template 4K Poster/PDF Studio & 12-Daemon Sync Control Plane, Public Land-Only Hub, Family Compare `D-16`, `/quote/[token]` & `RT-08` Recovery, Entity Graph, Hotel Spokes & GSC Hygiene)._
