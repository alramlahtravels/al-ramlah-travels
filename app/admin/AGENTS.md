# Admin Control Plane (`app/admin`)

## Overview

Protected staff and super-admin **5-Workspace V2 Admin OS** (`/admin`, `/admin/desk/*`, `/admin/inventory/*`, `/admin/sync`, `/admin/catalog`, `/admin/settings`), booking dossiers (`/admin/applications/[id]`), and credential sign-in (`(auth)/login`). Follows `Operate` density rules from [DESIGN.md](../../DESIGN.md) with single-theme forced light styling, `OD-12` (`Spec 0032`) direct ledger & vendor sync governance, `D-07` (`Spec 0077`) Social Scheduler decommission, and `Spec 0087` legacy `/admin/studio` → `/admin/inventory` redirects.

## Key files

| File | Owns |
|---|---|
| [layout.tsx](./layout.tsx) | Root admin layout setting `noindex, nofollow, nocache` |
| [dashboard layout](./%28dashboard%29/layout.tsx) | Enforces `requireAdmin()`, `ThemeProvider`, `AdminSlaProvider`, password gate |
| [staff login](./%28auth%29/login/page.tsx) | Staff email/password sign-in (public signup disabled `403`) |
| [overview hub](./%28dashboard%29/page.tsx) | Executive Overview KPIs, PKT time ranges, SLA alerts & V2 Command Radar (`SAER-WIN-01`, `RT-04`, `RT-14`, `RT-15`, `D-09` via [command-radar.ts](../../lib/queries/command-radar.ts)) |
| [studio redirect](./%28dashboard%29/studio/page.tsx) | Retired V1 Studio redirect (`?tab=sync` → `/admin/sync`, default → `/admin/inventory`; legacy `/admin/groups`, `/admin/visa`, `/admin/transport` redirect to `/admin/inventory` / `?tab=rates`) |
| [desk hub](./%28dashboard%29/desk/page.tsx) | Active-first `@dnd-kit` Applications Kanban + consolidated Contact Messages inbox (`?tab=inquiries`) |
| [live gds desk](./%28dashboard%29/desk/live-gds/page.tsx) | Admin-only 4-engine Live GDS/NDC Triad (`D-03`, [live-gds.ts](../actions/live-gds.ts), [components/admin/gds/](../../components/admin/gds/)), 31d calendar, lazy fare rules, `UX-RT-01` Client-Safe Mode, `UX-RT-02` `30m` stale banner & `SAER-WIN-02` live verify modal |
| [v2 desk workspaces](./%28dashboard%29/desk/quotes/page.tsx) | Customers CRM (`/admin/desk/customers`, `RT-09` merge), Multi-Option Quote Builder (`/admin/desk/quotes`, `D-10` resolver, `D-09` discount queue, embedded Live GDS/Verify) & `super_admin` Supplier Payables (`/admin/desk/payables`, `RT-03` lump-sum allocations, `SAER-WIN-07` unique TRN guard) |
| [v2 inventory & studio](./%28dashboard%29/inventory/page.tsx) | Grouped Flight-Group Inventory & `D-10` Rate Cards (`/admin/inventory`, `UX-RT-04`, `SAER-WIN-06`, `RT-18`), Native `sharp`+`qrcode` 3-Template 4K Poster/PDF Studio (`/admin/inventory/studio`, `D-20`, `D-09`) & `super_admin` 12-Daemon Sync Control Plane (`/admin/sync`, `D-17`) |
| [catalog hub](./%28dashboard%29/catalog/page.tsx) | Visa, Flights, Hotels (Unverified/Duplicates filter, [mergeHotelsAction / swapCatalogEntityOrderAction](../actions/catalog.ts)), Vehicles, Ziyarat, Group Tickets, Hajj 2027, CMS tabs |
| [settings hub](./%28dashboard%29/settings/page.tsx) | Agency Parameters (default tab), System Health (`?tab=health`, `9` subsystems incl. `vendor_sync`), Staff RBAC, Audit Logs |
| [application dossier](./%28dashboard%29/applications/%5Bid%5D/page.tsx) | Pilgrim dossier, Direct Financial Ledger (`agreedTotalPkr`, `paymentStatus`, `application_payments`), [Pilgrim Documents Review](../../components/admin/applications/pilgrim-documents-review-panel.tsx) |
| [auth-guard.ts](../../lib/auth-guard.ts) | `requireAdmin()`, `requireSuperAdmin()`, live DB `isActive` revocation |
| [quotes.ts](../actions/quotes.ts) & [command-lookup.ts](../actions/command-lookup.ts) | Booking financial transitions + `Cmd+K` lookup with `staff` wholesale redaction |
| [admin-labels.ts](../../lib/constants/admin-labels.ts) | Test-locked admin labels and `Cmd+K` passenger summary formatter |

## Conventions

- **5-Workspace V2 Admin OS (`Specs 0082–0084`, `0087`)**: Keep active admin workflows under `/admin` (Command Radar), `/admin/desk` (Kanban, Customers CRM, Multi-Option Quote Builder, Live GDS Desk, `super_admin` Supplier Payables), `/admin/inventory` (Grouped Flight-Group Inventory, `D-10` Rate Cards, Native 3-Template Poster/PDF Studio), `/admin/sync` (`super_admin` 12-Daemon Sync Control Plane), `/admin/catalog` (pure-identity reference entities & CMS), and `/admin/settings`. Retired V1 routes (`/admin/studio`, `/admin/groups`, `/admin/visa`, `/admin/transport`) redirect cleanly; Social Scheduler `/admin/campaigns` & `/admin/social` are permanently removed (`D-07`).
- **`Operate` Tokens, Hook Purity & Dialog Resets (`Spec 0028`)**: Style admin badges and alerts with semantic `--status-{success,warning,danger,info}{,-bg,-border}` utilities (`app/globals.css`), pass `initialNowMs` from Server Components (`desk`, `settings`) to seed PKT clocks without hydration drift, reset entity dialogs via keyed inner `*FormBody` children inside unkeyed `<Dialog>` wrappers, and keep `/admin` free of Lenis and `HaramainSectionReveal`.
- **Auth & Validation Everywhere**: Every Server Component page, Server Action (`app/actions/*.ts`), and admin Route Handler must call `requireAdmin()` or `requireSuperAdmin()` (checks session + live PostgreSQL `user.isActive`) and validate payloads with `zod`.
- **Next.js 16 Async Props & Server Pagination (`Spec 0048`)**: Await `params` and `searchParams` as `Promise`s; paginate high-volume tables (`applications`, `catalog`) plus Studio Packages, Studio Tickets & Staged Review Queue via [studio-queries.ts](../actions/studio-queries.ts) (`50`/page, `slimMultiHotelOptions` stripping bulk uncurated JSONB, `staff` wholesale/supplier/`upstreamSource` redaction & `ART-` batch masking). Use `getAdminFlightOptionsAction` (`includeInactive: true, includeWithoutFutureDepartures: true`) to inspect hidden flights.
- **SEO Cache Revalidation**: Mutating public catalog, package, group ticket, vendor publish, or CMS records in [catalog.ts](../actions/catalog.ts), [cms.ts](../actions/cms.ts), or [groups.ts](../actions/groups.ts) must invoke `revalidatePublicSeoPaths()` or `revalidateInventorySeoPaths()` ([revalidate-public.ts](../../lib/seo/revalidate-public.ts)).

## Gotchas

- **`T-061` Staff Wholesale Redaction (`OD-12`)**: For non-`super_admin` (`staff`) sessions, zero out `netSharingPkr`, `netQuintPkr`, `netQuadPkr`, `netTriplePkr`, `netDoublePkr`, `netChildWithoutBedPkr`, `netInfantPkr`, `netAdultPkr`, `netChildPkr`, `commissionPkr`, `supplierNetCostPkr`, `markupValue`, `internalAdminNotes`, and SAR supplier costs across [command-lookup.ts](../actions/command-lookup.ts), application dossiers, and catalog views. Selling below supplier net payable (`allowBelowNetCost`) requires `super_admin`.
- **Safe Client Projections**: Never pass decrypted secrets or internal tokens to Client Components; project safe settings state via [safe-settings-dto.ts](../../components/admin/settings/safe-settings-dto.ts).
- **Super-Admin-Only Boundaries (`Spec 0033`, `Spec 0035`, `Spec 0048`, `Spec 0077`)**: Restrict `/admin/settings`, `/admin/studio` package/batch/ticket mutations (`groups.ts`), `loadStagedVendorSyncItemsPage` / `queryStagedVendorSyncItemsAction` ([studio-queries.ts](../actions/studio-queries.ts)), `/admin/catalog` rates, `mergeHotelsAction`, `swapCatalogEntityOrderAction` & CMS uploads, vendor sync markup/commission rules & publish/sync triggers (`toggleInventoryActiveAction`), Dossier wholesale `rateHints`, payment verification/voids/refunds & paid-booking cancellations (`quotes.ts`), and bulk CSV exports strictly to `super_admin` (`staff` is read-only in Studio & Catalog, and `staff` payment entries start unverified).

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
- [Spec 0082 · V2 Slice 5 — Admin Live GDS/NDC Triad (`D-03`) & 1-Click Live Seat/Price Verify (`SAER-WIN-02`)](../../docs/specs/0082-v2-slice-5-live-gds-triad-and-live-verify.md)
- [Spec 0083 · V2 Slice 6 — 5-Workspace Admin OS Part A (Command Radar, Customers CRM, Multi-Option Quote Builder & Multi-Vendor Fulfillment/Payables)](../../docs/specs/0083-v2-slice-6-admin-os-part-a-crm-quotes-fulfillment.md)
- [Spec 0084 · V2 Slice 7 — 5-Workspace Admin OS Part B (Grouped Inventory, `D-10` Rate Cards, Native 3-Template Branded Poster/PDF Studio & 12-Daemon Sync Control Plane)](../../docs/specs/0084-v2-slice-7-admin-os-part-b-inventory-studio-sync.md)
- [Spec 0087 · V2 Slice 9C — Final V1 → V2 Schema Cutover, Migration `0021` & Exact `48`-Table V2 Target Schema](../../docs/specs/0087-v2-slice-9c-final-v1-cutover-and-48-table-schema.md)
