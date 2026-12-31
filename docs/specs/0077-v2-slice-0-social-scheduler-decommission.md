# 0077. V2 Slice 0 — Social Scheduler Decommission & Governance Ratification (`D-07`)

**Date**: 2026-12-30
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #102
**Constitutional Invariants**: `CONST-SEC-01`, `CONST-SEC-02`, `CONST-SEC-04`, `CONST-SEC-08`, `CONST-OMNI-03` *(ratified superseded by Owner Decision `D-07`)*
**Owned Paths (Touch Boundary)**:
- `web/db/schema/social-scheduler.ts` *(delete)* · `web/db/schema/index.ts` · `web/drizzle/0018_*`
- `web/lib/social/**` *(delete)* · `web/lib/validations/social-scheduler.ts` *(delete)* · `web/lib/trigger/**` · `web/lib/storage/**` · `web/lib/env.ts` · `web/lib/constants/admin-shortcuts.ts`
- `web/app/actions/social-scheduler.ts` *(delete)* · `web/app/actions/seo-social-spotlight.ts` *(delete)* · `web/app/actions/catalog.ts` · `web/app/actions/trigger-realtime.ts`
- `web/app/api/oauth/social/**` *(delete)* · `web/app/admin/(dashboard)/campaigns/**` *(delete)* · `web/app/admin/(dashboard)/social/**` *(delete)* · `web/app/admin/(dashboard)/settings/page.tsx` · `web/app/admin/(dashboard)/page.tsx` · `web/app/(public)/privacy/page.tsx`
- `web/components/admin/campaigns/**` *(delete)* · `web/components/admin/hubs/campaigns-hub-client.tsx` *(delete)* · `web/components/admin/hubs/connections-settings-client.tsx` · `web/components/admin/settings/**` · `web/components/admin/dashboard/**` · `web/components/layout/**`
- `web/trigger/**` · `web/next.config.ts` · `web/.env.example`
- `web/tests/**`
**UI Surface Mode**: Operate

---

## Summary

This slice permanently removes the unused Core 5 Social Scheduler subsystem from `web/` per approved Owner Decision `D-07` in the V2 Redesign Blueprint. It drops the three social database tables and seven enums via Drizzle migration `0018`, deletes all social OAuth routes, publishing workers, and `/admin/campaigns` UI, and cleans Admin navigation and Settings without touching public SEO social profile links or UTM attribution. Done means zero dead social scheduler code remains, all existing non-social features keep working, and typecheck, lint, tests, production build, and all 9 CDD checks pass.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Super Admin, I want the fragile Core 5 Social Scheduler and OAuth connections completely removed so the admin workspace is clean and ready for the V2 5-Workspace Admin OS and native 3-Template Poster/PDF Studio (`D-06`, `D-07`, `D-13`).
- As a Developer, I want Drizzle migration `0018` and all governance docs synchronized cleanly so `npm test`, `npm run build`, and `npm run cdd:check` remain 100% green.

**Acceptance criteria**:
- **AC-1**: When Drizzle migrations run from `0000` through `0018` on `.env.audit`, PostgreSQL shall cleanly drop tables `scheduled_post_targets`, `scheduled_posts`, and `social_integrations` along with all 7 `social_*` / `scheduled_post_*` enums while leaving all other 36 tables, triggers, and data intact.
- **AC-2**: While browsing Admin navigation, Settings, Command Palette, or Dashboard Overview, no `/admin/campaigns`, `/admin/social`, `"Social Scheduler"`, or `"Social Channels"` tab/link/OAuth dialog shall render, and `/admin/settings` shall default cleanly to the `"agency"` tab.
- **AC-3**: When checking runtime code, API routes, Trigger.dev tasks, and environment schema, zero files under `web/lib/social/`, `web/app/api/oauth/social/`, `web/app/admin/(dashboard)/campaigns/`, `web/components/admin/campaigns/`, or `web/trigger/publish-social-post.task.ts` shall exist, while Trigger.dev maintenance crons (`sla-overdue-quote-monitor`, `pii-and-media-retention-purge`), public SEO social profile URLs (`BRAND_SOCIAL_URLS`, `agency_settings.*Url`, JSON-LD `sameAs`), and UTM attribution (`utmCampaign`) remain 100% intact.
- **AC-4**: When running `npx next typegen`, `npm run typecheck`, `npx tsc --noEmit -p tests/e2e/tsconfig.json`, `npm run lint`, `npm test` (`.env.audit`), `npm run build`, and `npm run cdd:check`, all gates shall exit `0` with zero broken links across `AGENTS.md`, `web/docs/INDEX.md`, `content/docs/*`, and `DESIGN.md` / `web/DESIGN.md` SHA-256 parity preserved.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Complete Clean-Room Decommission of In-App Social Scheduler (`D-07`)

Removes all 3 social DB tables, 7 enums, 5 OAuth/provider integrations, `/admin/campaigns`, and `publish-social-post` Trigger worker in one atomic migration (`0018`) and code slice while preserving `sharp` in `package.json` for upcoming Slice 7 4K Poster rendering, preserving `composio` in `.mcp.json` for external `content/` Content OS Bridge A, and preserving all public SEO `sameAs` social URLs and UTM attribution.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `ponytail` (`web/.agents/skills/ponytail/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `sync` (`web/.agents/skills/sync/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
- Delete `web/db/schema/social-scheduler.ts` and remove its barrel export from `web/db/schema/index.ts`.
- Generate paired Drizzle migration `web/drizzle/0018_drop_social_scheduler.sql` + `web/drizzle/meta/0018_snapshot.json` + `_journal.json` entry (`idx: 18`, `prevId` chained from `0017_snapshot.json`) dropping:
  - Tables (child → parent): `scheduled_post_targets`, `scheduled_posts`, `social_integrations` (`IF EXISTS`).
  - Enums (7): `social_provider`, `social_integration_status`, `social_post_format`, `scheduled_post_type`, `scheduled_post_campaign_stage`, `scheduled_post_status`, `scheduled_post_target_status` (`IF EXISTS`).
- Zero external tables reference these 3 tables; post-migration schema totals: `36` tables, `40` enums, `44` SQL `CHECK` constraints.

### State Transitions
- N/A (removal of social publishing state machine; existing application, voucher, payment, and vendor-sync state machines remain unchanged).

### API Surface (Server Actions & Route Handlers)
| Endpoint / Action | Method | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/api/oauth/social/[provider]/*` | `GET` (Removed) | N/A | N/A | Removed (`404`) | N/A | `404` |
| `app/actions/social-scheduler.ts` & `seo-social-spotlight.ts` | Server Actions (Removed) | N/A | N/A | Removed | N/A | N/A |
| `getSystemConfigHealthAction` (`app/actions/catalog.ts`) | Server Action | `requireSuperAdmin()` | N/A | None | `9` subsystem health checks (no `social_oauth`) | `401`, `403` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `/admin/settings` default tab | `"agency"` tab selected when no `?tab=` param is passed | `components/admin/settings/safe-settings-dto.ts` `resolveSettingsTab()` |
| `/admin/settings?tab=health` | `9` operational subsystem health rows (`social_oauth` removed) | `components/admin/settings/config-health.ts` `evaluateSystemConfigHealth()` |
| Public footer / JSON-LD `sameAs` | Official Al Ramlah social profile URLs (unchanged) | `lib/constants/brand.ts` & `agency_settings` DB table |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: Removes 3 OAuth callback routes, manual token storage, and social token-refresh crons, shrinking attack surface; `requireAdmin()` / `requireSuperAdmin()` remain enforced across all remaining Admin actions.
- **Input & XSS/SSRF Hygiene**: Removes unused `social_oauth_state_*` cookie handling and `social-media` upload root folder.
- **Wholesale Cost & PII Redaction**: Zero impact on `T-061` staff redaction or `CONST-SEO-03`; preserves `pii-and-media-retention-purge` Trigger.dev schedule.

### UI & Design Direction
- **Surface Mode**: `Operate` (`../../DESIGN.md`, `../../PRODUCT.md`)
- **Theme & Token Discipline**: Preserves locked light Haramain palette (`#0A2433` / `#FAF9F6` / `--gold-text`), `@base-ui/react`, and clean 3-Hub interim navigation (`/admin/studio`, `/admin/desk`, `/admin/catalog`, `/admin/settings`) ahead of Slice 6–7's 5-Workspace Admin OS.
- **Responsive & Slop Gates**: Clean removal of dead sidebar/palette/settings tab items with zero broken links or layout regressions.

### Configuration Required
- Remove deprecated Social OAuth env vars (`FACEBOOK_CLIENT_*`, `TIKTOK_*`, `GOOGLE_OAUTH_*`, `GBP_API_APPROVED`, `COMPOSIO_API_KEY`, `POSTIZ_*`) from `web/lib/env.ts` and `web/.env.example`.

---

## Build Plan

- [x] **Task 1**: Delete `web/db/schema/social-scheduler.ts`, remove export in `web/db/schema/index.ts`, and generate chained Drizzle migration `0018` (`sql` + `meta/0018_snapshot.json` + `_journal.json`) — satisfies **AC-1**
- [x] **Task 2**: Delete `web/lib/social/**`, `web/lib/validations/social-scheduler.ts`, `web/app/actions/social-scheduler.ts`, `web/app/actions/seo-social-spotlight.ts`, `web/app/api/oauth/social/**`, `web/lib/trigger/publish-scheduled-post.ts`, `web/trigger/publish-social-post.task.ts`, and clean all backend references (`catalog.ts`, `trigger/*`, `r2.ts`, `upload-security.ts`, `env.ts`, `next.config.ts`, `.env.example`) — satisfies **AC-3**
- [x] **Task 3**: Delete `/admin/(dashboard)/campaigns/**`, `/admin/(dashboard)/social/**`, `components/admin/campaigns/**`, `components/admin/hubs/campaigns-hub-client.tsx`, and clean Admin navigation, Settings, Config Health, Overview, and `/privacy` — satisfies **AC-2**
- [x] **Task 4**: Delete 15 social-only tests/fakes, update multi-purpose tests to remove social assertions, and add regression guards in `tests/unit/dead-code-and-bloat-purge.test.ts` — satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**
- [x] **Task 5**: Reconcile `CONSTITUTION.md`, `INDEX.md`, `scope.md`, `DESIGN.md` / `web/DESIGN.md` (byte-for-byte identical), `PRODUCT.md` / `web/PRODUCT.md`, root/`web/`/`content/` `AGENTS.md`, and run all release gates — satisfies **AC-4**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SEC-08` | `web/tests/integration/db-migrations-and-seed.test.ts` | `npm test` (`.env.audit`) |
| **AC-2** | `CONST-UI-01` | `web/tests/unit/admin-operate-alignment.test.ts` & `web/tests/w3/f-admin/catalog-validation-and-tabs.test.ts` | `npm test` |
| **AC-3** | `CONST-OMNI-03` (`D-07`) | `web/tests/unit/dead-code-and-bloat-purge.test.ts` & `web/tests/trigger-v4-and-schedules.test.ts` | `npm test` |
| **AC-4** | All `CONST-*` | `web/scripts/verify-cdd.mjs` + full typecheck/lint/build | `npm run cdd:check` + `npm run build` |

**Release Gates Required**:
- `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- `npm test` (hermetic `.env.audit` on `127.0.0.1:54329`)
- `npm run build`
- `npm run cdd:check` (`9 / 9` PASS)

---

## Context, Options Considered & Consequences

### Context
During the V2 platform redesign study (`web/docs/redesign-notebook/01`–`18`), Owner Decision `D-07` concluded that the in-app Core 5 Social Scheduler added 3 database tables, 7 enums, 5 brittle OAuth/API-approval integrations (Meta/TikTok/GBP/YouTube), and heavy admin clutter without delivering value compared to Al Ramlah's upcoming native 3-Template 4K Poster & Quotation PDF Studio (`D-06`) and external Content OS (`content/`).

### Options Considered
1. **Option 1 — Full Decommission in Slice 0 (Chosen)**: Remove all Social Scheduler schema, OAuth, Trigger worker, and Admin UI cleanly before adding V2 Slice 1 schema tables.
   - *Pros*: Keeps V2 migrations and Admin OS clean from day one; shrinks OAuth/token attack surface.
   - *Cons*: Removes in-app scheduled publishing permanently (external `content/` Composio MCP bridge remains intact).
2. **Option 2 — Feature-Flag Hide Only**: Leave dead tables, OAuth routes, and workers dormant in the codebase.
   - *Pros*: Slightly smaller initial diff.
   - *Cons*: Perpetuates schema bloat, dead OAuth attack surface, and ongoing maintenance drag across all V2 slices.

### Rationale
Clean removal first (`Slice 0`) guarantees that every subsequent V2 slice (`Slice 1`–`Slice 9`) builds on a lean, zero-dead-code foundation aligned with `ponytail` discipline and `D-07`.

### Consequences
- **Positive**: Removes `~40+` dead files, 3 DB tables, 7 enums, 3 OAuth routes, 3 Trigger schedules, and 1 dead admin hub; simplifies `/admin/settings` and system health monitoring.
- **Negative / Tradeoffs**: In-app social scheduling is gone; social posting uses manual 4K posters (`D-06`) or external `content/` Composio MCP.
- **Neutral**: Existing public SEO social links (`BRAND_SOCIAL_URLS`, JSON-LD `sameAs`), UTM attribution (`utmCampaign`), and `sharp` dependency stay cleanly intact.

### References & Follow-Up
- [`18-v2-edge-cases-and-migration-plan.md`](../redesign-notebook/18-v2-edge-cases-and-migration-plan.md) · [`00-DECISIONS-AND-OPEN-QUESTIONS.md`](../redesign-notebook/00-DECISIONS-AND-OPEN-QUESTIONS.md) · [`CONSTITUTION.md`](../CONSTITUTION.md) · [`INDEX.md`](../INDEX.md)
