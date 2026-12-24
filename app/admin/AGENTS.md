# Admin Control Plane (`app/admin`)

## Overview

Protected staff and super-admin workspace (`/admin`, `/admin/studio`, `/admin/campaigns`, `/admin/desk`, `/admin/catalog`, `/admin/settings`), booking dossiers (`/admin/applications/[id]`), and credential sign-in (`(auth)/login`). Follows `Operate` density rules from [DESIGN.md](../../DESIGN.md) with single-theme forced light styling and `OD-12` (`Spec 0032`) direct ledger & vendor sync governance.

## Key files

| File | Owns |
|---|---|
| [layout.tsx](./layout.tsx) | Root admin layout setting `noindex, nofollow, nocache` |
| [dashboard layout](./%28dashboard%29/layout.tsx) | Enforces `requireAdmin()`, `ThemeProvider`, `AdminSlaProvider`, password gate |
| [staff login](./%28auth%29/login/page.tsx) | Staff email/password sign-in (public signup disabled `403`) |
| [overview hub](./%28dashboard%29/page.tsx) | Executive Overview KPIs, PKT time ranges, SLA alerts |
| [studio hub](./%28dashboard%29/studio/page.tsx) | Server-paginated Package-First Workbench ([studio-queries.ts](../actions/studio-queries.ts), [package-workbench-client.tsx](../../components/admin/studio/package-workbench-client.tsx), [package-builder-sheet.tsx](../../components/admin/studio/package-builder-sheet.tsx)), 4-Vendor Inbox (`xl:grid-cols-4`) & `Staged Review Queue` |
| [campaigns hub](./%28dashboard%29/campaigns/page.tsx) | Core 5 Social Scheduler & PKT Peak Slot Planner |
| [desk hub](./%28dashboard%29/desk/page.tsx) | Active-first `@dnd-kit` Applications Kanban + consolidated Contact Messages inbox (`?tab=inquiries`) |
| [catalog hub](./%28dashboard%29/catalog/page.tsx) | Visa, Flights, Hotels (Unverified/Duplicates filter, [mergeHotelsAction / swapCatalogEntityOrderAction](../actions/catalog.ts)), Vehicles, Ziyarat, Group Tickets, Hajj 2027, CMS tabs |
| [settings hub](./%28dashboard%29/settings/page.tsx) | Social OAuth, Agency Parameters, Staff RBAC, `?tab=health` (`8` subsystems incl. `vendor_sync`) |
| [application dossier](./%28dashboard%29/applications/%5Bid%5D/page.tsx) | Pilgrim dossier, Direct Financial Ledger (`agreedTotalPkr`, `paymentStatus`, `application_payments`), [Pilgrim Documents Review](../../components/admin/applications/pilgrim-documents-review-panel.tsx) |
| [auth-guard.ts](../../lib/auth-guard.ts) | `requireAdmin()`, `requireSuperAdmin()`, live DB `isActive` revocation |
| [quotes.ts](../actions/quotes.ts) & [command-lookup.ts](../actions/command-lookup.ts) | Booking financial transitions + `Cmd+K` lookup with `staff` wholesale redaction |
| [admin-labels.ts](../../lib/constants/admin-labels.ts) | Test-locked admin labels and `Cmd+K` passenger summary formatter |

## Conventions

- **4-Hub Admin IA (`Spec 0011`, updated by `Spec 0032`)**: Keep active admin workflows under `/admin`, `/admin/studio`, `/admin/campaigns`, `/admin/desk`, `/admin/catalog`, or `/admin/settings` (retired Gotenberg/WhatsApp flyer subroutes `supplier-flyers`, `distribution`, `outreach`, `post-lookup` are removed; remaining legacy catalog subdirs stay redirect stubs).
- **`Operate` Tokens, Hook Purity & Dialog Resets (`Spec 0028`)**: Style admin badges and alerts with semantic `--status-{success,warning,danger,info}{,-bg,-border}` utilities (`app/globals.css`), pass `initialNowMs` from Server Components (`desk`, `campaigns`, `settings`) to seed PKT clocks without hydration drift, reset entity dialogs via keyed inner `*FormBody` children inside unkeyed `<Dialog>` wrappers, and keep `/admin` free of Lenis and `HaramainSectionReveal`.
- **Auth & Validation Everywhere**: Every Server Component page, Server Action (`app/actions/*.ts`), and admin Route Handler must call `requireAdmin()` or `requireSuperAdmin()` (checks session + live PostgreSQL `user.isActive`) and validate payloads with `zod`.
- **Next.js 16 Async Props & Server Pagination (`Spec 0048`)**: Await `params` and `searchParams` as `Promise`s; paginate high-volume tables (`applications`, `campaigns`, `catalog`) plus Studio Packages, Studio Tickets & Staged Review Queue via [studio-queries.ts](../actions/studio-queries.ts) (`50`/page, `slimMultiHotelOptions` stripping bulk uncurated JSONB, `staff` wholesale/supplier/`upstreamSource` redaction & `ART-` batch masking). Use `getAdminFlightOptionsAction` (`includeInactive: true, includeWithoutFutureDepartures: true`) to inspect hidden flights.
- **SEO Cache Revalidation**: Mutating public catalog, package, group ticket, vendor publish, or CMS records in [catalog.ts](../actions/catalog.ts), [cms.ts](../actions/cms.ts), or [groups.ts](../actions/groups.ts) must invoke `revalidatePublicSeoPaths()` or `revalidateInventorySeoPaths()` ([revalidate-public.ts](../../lib/seo/revalidate-public.ts)).

## Gotchas

- **`T-061` Staff Wholesale Redaction (`OD-12`)**: For non-`super_admin` (`staff`) sessions, zero out `netSharingPkr`, `netQuintPkr`, `netQuadPkr`, `netTriplePkr`, `netDoublePkr`, `netChildWithoutBedPkr`, `netInfantPkr`, `netAdultPkr`, `netChildPkr`, `commissionPkr`, `supplierNetCostPkr`, `markupValue`, `internalAdminNotes`, and SAR supplier costs across [command-lookup.ts](../actions/command-lookup.ts), application dossiers, and catalog views. Selling below supplier net payable (`allowBelowNetCost`) requires `super_admin`.
- **Safe Client Projections**: Never pass decrypted tokens, encrypted Page tokens, or `pendingCandidates` JSONB blobs to Client Components; project via safe settings DTOs (`projectSafeSocialIntegrationDto` in [safe-settings-dto.ts](../../components/admin/settings/safe-settings-dto.ts)).
- **Super-Admin-Only Boundaries (`Spec 0033`, `Spec 0035`, `Spec 0048`)**: Restrict `/admin/settings`, `/admin/studio` package/batch/ticket mutations (`groups.ts`), `loadStagedVendorSyncItemsPage` / `queryStagedVendorSyncItemsAction` ([studio-queries.ts](../actions/studio-queries.ts)), `/admin/catalog` rates, `mergeHotelsAction`, `swapCatalogEntityOrderAction` & CMS uploads, vendor sync markup/commission rules & publish/sync triggers (`toggleInventoryActiveAction`), Dossier wholesale `rateHints`, payment verification/voids/refunds & paid-booking cancellations (`quotes.ts`), bulk CSV exports, and Social OAuth credential edits strictly to `super_admin` (`staff` is read-only in Studio & Catalog, and `staff` payment entries start unverified).

## Agent skills

- [gemini-frontend-design](../../.agents/skills/gemini-frontend-design/): Visual craft, proportion, typography, and layout review for admin hub redesigns
- [impeccable](../../.agents/skills/impeccable/): `Operate` mode density, status tables, and tabular numeric discipline
- [hallmark](../../.agents/skills/hallmark/): Static anti-slop UI floor gate (`sloplint.mjs`) for `Operate` surfaces
- [archify](../../.agents/skills/archify/): Interactive architecture/ERD/workflow diagrams for schema & hub redesigns
- [ponytail](../../.agents/skills/ponytail/): Minimal-diff, anti-bloat engineering discipline
- [better-auth-best-practices](../../.agents/skills/better-auth-best-practices/): Active-user session checks & RBAC ([services/better-auth](../../../services/better-auth/))
- [shadcn](../../.agents/skills/shadcn/): Base UI `base-nova` patterns for admin panels

## Related specs

- [Spec 0011 — Four-Hub Admin IA & Kanban Desk](../../docs/specs/0011-four-hub-admin-ia-and-kanban-desk.md)
- [Spec 0006 — Admin Quoting Worksheet & Status Tracker](../../docs/specs/0006-admin-quoting-worksheet-and-status-tracker.md)
- [Spec 0024 — Production Readiness Audit & Hardening](../../docs/specs/0024-production-readiness-audit-and-hardening.md)
- [Spec 0028 — Admin 4 Hub Operate Surface and Shell Alignment](../../docs/specs/0028-admin-operate-surface-alignment/index.md)
- [Spec 0029 — Pilgrim Document Upload Portal and Staff Verification](../../docs/specs/0029-pilgrim-document-upload-portal/index.md)
- [Spec 0030 · Hybrid Hero Video and Admin Media Uploader](../../docs/specs/0030-hybrid-hero-video-and-uploader/index.md)
- [Spec 0031 · End-to-End Umrah Package Lifecycle & Storefront Redesign](../../docs/specs/0031-umrah-package-lifecycle-and-storefront-redesign/index.md)
- [Spec 0032 · Platform Simplification, Direct Booking Ledger & Multi-Vendor MCP Sync](../../docs/specs/0032-platform-simplification-and-vendor-mcp-sync/index.md)
- [Spec 0033 · Slice A Security, Dual RBAC, R2 Isolation & Guardrails](../../docs/specs/0033-slice-a-security-rbac-and-guardrails.md)
- [Spec 0035 · Slice C Financial Ledger, Schema Sync & Inventory Lifecycle](../../docs/specs/0035-slice-c-financial-ledger-schema-and-inventory.md)
- [Spec 0036 · Slice D Studio, Multi-Vendor MCP Sync, Admin Desk & Durable Jobs](../../docs/specs/0036-slice-d-studio-vendor-sync-desk-and-jobs.md)
- [Spec 0044 · Centralized Anti-Burst Two-Phase Drip Vendor Sync & MCP Rate-Limit Hardening](../../docs/specs/0044-centralized-drip-vendor-sync.md)
- [Spec 0045 · Jinnah Travels Public API MCP & Fourth-Vendor Drip Sync Integration](../../docs/specs/0045-jinnah-travels-mcp-and-fourth-vendor-drip-sync.md)
- [Spec 0046 · Platform Core Hardening, Reconciliation, Booking Fidelity & Canonical Hotels](../../docs/specs/0046-platform-core-reconciliation-booking-and-canonical-hotels.md)
- [Spec 0047 · 4-Vendor MCPs & Centralized Drip Sync Runner Hardening](../../docs/specs/0047-vendor-mcps-and-drip-sync-runner-hardening.md)
- [Spec 0048 · Storefront UX, Hotel Maps & R2 Galleries, Cross-Vendor Dedup, Studio Scale & SEO Hygiene](../../docs/specs/0048-storefront-ux-hotel-maps-dedup-studio-scale-and-seo.md)
