# Review — Spec 0074 (`Slice 95`: Travel Network Direct MCP `:8795` & 8-Vendor Gross-to-Net Commission Engine Upgrade)

**Date**: 2026-12-24
**Reviewed by**: Independent Senior Verifier & Code Reviewer (`spec74-verifier`, did not author application, MCP, migration, schema, or test code)
**Pass**: Pass 2 (Final — all 8 Pass-1 findings from board `#388` resolved in `#389`, `#390`, and `#391` and independently re-verified)
**Scope**: Cross-repo audit across `c:\dev\al-ramlah-travels\web`, `C:\dev\travelnetwork-mcp` (`b41d3e2`, `a8aedc3`), `C:\dev\saer-mcp`, and all 5 multi-harness MCP config files
**Verdict**: **Approve** (local-only stop gate `Q3` strictly respected — zero prod Neon migration, zero `git push`, zero Vercel deploy, zero extra live requests to `travelnetwork.pk` or `saer.pk`)

---

## Executive Summary

Spec 0074 cleanly delivers the 8th direct vendor integration (**Travel Network & Tours**, `travelnetwork_mcp` on `127.0.0.1:8795`, pure Node 22 HTTP 2-GET architecture, zero 2FA, zero browser/CDP), wires automatic **SAER Portal 1 (`portal_6a64a79de34569f29b78f454 -> "travelnetwork"`) `E-111` group-ticket standby cutover**, and upgrades the shared gross-to-net commission engine across all 8 canonical vendors (`VENDOR_REGISTRY`, Drizzle Migration `0017`, `vendor-sync.ts`, `flight-matrix-engine.ts`, `inquiry-snapshot.ts`, 8-vendor drip sync runner, Admin Studio/Catalog UI, and Linux Sync VM manifests).

During Pass 1, deep code inspection and the full test run identified **8 findings** (6 Must-Fix, 2 Should-Fix) spanning `inquiry-snapshot.ts`, `vendor-sync.ts`, `mcp-transport.ts` / `orchestrator.ts`, `travelnetwork-mcp` `discountCanary`, `app/actions/vendor-sync.ts`, `app/actions/catalog.ts`, `lib/validations/catalog.ts`, and two pre-existing unit tests (`remediation-studio-actions-ui.test.ts`, `phase3-storefront-studio-seo-spec0048.test.ts`). All 8 findings were fixed by the owning engineers (`#389`, `#390`, `#391`) and re-verified green across all 3 repositories.

---

## Deep Audit & Edge-Case Verification (`AC-1`..`AC-14`)

| Critical Invariant / Gate | Verdict | Verification Evidence |
| :--- | :--- | :--- |
| **Zero Double-Deduction (`AC-7`, `AC-8`, `AC-9`, `AC-10`)** | **PASS** | Traced end-to-end: `travelnetwork-mcp` emits `pricingModel.{commissionAppliedPkr: 30000, ticketUmrahCommissionAppliedPkr: 3000, ticketOtherCommissionAppliedPkr: 2000}` -> `delta-ingestor.ts` propagates `pricingModel` & `portalMeta` onto every chunk (even when splitting packages/tickets across chunks) -> `ingestVendorSyncPayloadTx()` computes `delta = configured - applied` (`30k - 30k = 0`, `3k - 3k = 0`, `2k - 2k = 0` on initial & repeated syncs) -> `recalculateSupplierInventoryTx()` applies exact `newComm - oldComm` diffs on live `group_packages` (with-flight only), `group_departures.multiHotelOptionsJson`, and `group_tickets` (per category `umrah` vs other) without touching `land_only`, `childWithoutBed`, or `infant`. |
| **UpSky Dual-Mode & 8-Vendor Matrix (`AC-6`, `AC-7`, `AC-9`)** | **PASS** | Verified `VENDOR_REGISTRY` (`8` vendors, uniform `+20,000` Umrah / `+4,000` ticket default markups): UpSky `comtype=0` (`non_commission`) deducts `0` while `comtype=1` (`commission`) deducts `22,000` (`commissionScope: "upsky_commission_tab_only"`); Travel Network (`30k` pkg + `3k` Umrah / `2k` other ticket), Rahimia (`25k`), KPT (`25k`), Jinnah (`20k`, `public_retail`), and TFC (`15k`) deduct on complete `with_flight` packages ONLY (`0` on `land_only`, `childWithoutBed`, `infant`); SAER and SkyPass remain `b2b_net` (`commissionScope: "none"`, `0`). Non-ticket vendors strictly resolve `0` in `resolveTicketCommissionDeductionPkr()`. |
| **Corrupt CWB Anomaly Guard (`Q2`, `AC-2`, `AC-7`)** | **PASS** | Verified in **both** `C:\dev\travelnetwork-mcp` and `web/lib/domain/vendor-sync.ts`: `child_without_bed_rate = 2,050,000` (`> 500,000` or `> sharingGrossPkr`) is coerced to `null` with structured warning while preserving the parent flight group (`groupId 10919`) and adult room tiers intact. |
| **SAER `E-111` Standby Dedup (`AC-4`, `AC-6`, `AC-8`)** | **PASS** | Traced `C:\dev\saer-mcp` (`src/domain/aliases.ts`, `src/site/{packages,tickets}.ts`, `src/formatters/alramlah-studio.ts`) tagging `portal_6a64a79de34569f29b78f454 -> "travelnetwork"` -> `web/lib/domain/vendor-registry.ts` `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP["travelnetwork"] === "travelnetwork_mcp"` -> auto-staging SAER mirrored tickets when `travelnetwork_mcp` (`priorityRank 12` < SAER `35`) is active. |
| **`T-061` Staff Wholesale Redaction (`AC-12`, `AC-13`)** | **PASS** | Verified server-side gating & redaction across `app/admin/(dashboard)/studio/page.tsx`, `app/admin/(dashboard)/catalog/page.tsx`, `app/api/admin/vendor-sync/config/route.ts`, `app/actions/studio-queries.ts`, `lib/domain/inquiry-snapshot.ts` (`sanitizeInquirySnapshotForRole`), and `components/admin/hubs/catalog-hub-client.tsx` / `vendor-sync-inbox-client.tsx`. `staff` sessions never receive `commissionDeductionPkr`, `ticketUmrahCommissionDeductionPkr`, `ticketOtherCommissionDeductionPkr`, `vendor`, `pricingBreakdown`, supplier rows, or wholesale net costs; `TVN-*` batch/ticket codes mask to `ART-*`. |
| **Migration `0017` & Drizzle Snapshot Parity (`AC-5`)** | **PASS** | `web/drizzle/0017_travelnetwork_and_ticket_commissions.sql` adds `'travelnetwork_mcp'` via `ALTER TYPE ... ADD VALUE IF NOT EXISTS`, adds `ticket_umrah_commission_deduction_pkr` & `ticket_other_commission_deduction_pkr` (`integer DEFAULT 0 NOT NULL`), extends `chk_suppliers_markups_non_negative`, and contains **zero `SQLSTATE 55P04` newly-added enum literal DML**. `drizzle/meta/_journal.json` (`idx: 17`) and `0016_snapshot.json -> 0017_snapshot.json` chain cleanly (`cdd:check` Gate 9: `18/18` PASS). |
| **Zero Secret / PNR / `purchase_price` Leak Audit (`AC-1`, `AC-2`, `AC-3`)** | **PASS** | Audited all tracked files and diffs across `C:\dev\travelnetwork-mcp`, `C:\dev\saer-mcp`, and `web/`: **0 leaked passwords, cookies, tokens, real PNRs, or real `purchase_price` values**. `travelnetwork-mcp` strips `pnr` and `purchase_price` at the parser boundary (verified by synthetic `SYNTHPNR01/02/03` & `88881`/`144441` fixture canaries). |
| **Multi-Harness MCP & Linux Sync VM Parity (`AC-11`, `AC-14`)** | **PASS** | `5/5` MCP configs locked with `8/8` vendor parity (`upsky`, `travelnetwork`, `saer`, `tfctours`, `jinnah`, `rahimia`, `skypass`, `kpttravels`) + `4/4` `gsc` parity; `ops/linux-sync-vm/` includes `alramlah-mcp-travelnetwork.service`, `mcp-travelnetwork.env.example`, `alramlah-mcp-coordinators.target`, `vendor-sync.env.example`, `provision-sync-vm.sh`, and `healthcheck-sync-vm.sh`. |

---

## Pass-1 Findings Caught & Resolved in Peer-to-Peer Fix Loop (`#388` -> `#389`, `#390`, `#391`)

| # | Owner | Severity | Root Cause & Verified Resolution |
| :--- | :--- | :--- | :--- |
| 1 | `dev-74a` | Must-Fix | `buildSnapshotPricingBreakdown()` (`web/lib/domain/inquiry-snapshot.ts`) returned `0` on legacy UpSky `priceBasis: "commission_gross"` (`upstreamSource: "upsky_b2b"`), regressing `spec-0069-booking-swap-and-voucher.test.ts:492`. **Resolved (`#391`)**: Honors explicit `commission_gross` when `supportsCommissionDeduction !== false`, `normalizedSource !== "non_commission"`, `packageMode !== "land_only"`, and `commissionScope !== "none"`, while keeping `non_commission`, `land_only`, and `none` scopes strictly `0`. |
| 2 | `dev-74a` | Must-Fix | `resolveTicketCommissionDeductionPkr()` (`web/lib/domain/vendor-sync.ts`) did not guard on `supportsSupplierTicketCommission()`, risking silent ticket commission deductions if a non-ticket vendor carried stale non-zero DB column values. **Resolved (`#391`)**: Added `supportsSupplierTicketCommission(adapterOrVendor)` gate + regression assertions across all 7 non-ticket adapters. |
| 3 | `dev-74a` | Must-Fix | `tests/unit/remediation-studio-actions-ui.test.ts:1468` asserted the legacy 7-vendor SQL prefix regex missing `|tvn|travelnetwork|tn`. **Resolved (`#391`)**: Switched to `getVendorSqlPrefixPattern()` and asserted `|tvn|travelnetwork|tn` (`15/15` PASS). |
| 4 | `dev-74a` | Should-Fix | `fetchTravelNetworkSummary()` (`mcp-transport.ts`) and `orchestrator.ts` parsed live Travel Network DB commissions from `/api/admin/vendor-sync/config` without forwarding them or `includeCalculatorCatalog: true` to `travelnetwork-mcp` (`AC-11`). **Resolved (`#391`)**: Added `TravelNetworkSummaryCallOptions` and wired `liveVendorConfigs.travelnetwork` forwarding end-to-end with unit test coverage. |
| 5 | `dev-74b` | Should-Fix | `travelnetwork-mcp` `discountCanary` compared upstream `30,000 PKR` discount against the dynamic Studio `packageCommOverride`, causing false canary drift whenever Studio changed commission from `30k`. **Resolved (`#389`, commit `a8aedc3`)**: Anchored `canaryExpectedPkgDiscount = DEFAULT_PACKAGE_COMMISSION_PKR` (`30,000`) while applying `appliedPkgComm` to computed nets and `pricingModel.commissionAppliedPkr`. |
| 6 | `dev-74c` | Must-Fix | `updateSupplierMarkupAndRecalculateAction` (`app/actions/vendor-sync.ts`) persisted raw ticket/package commission inputs to `suppliers` and `audit_logs` even when unsupported by the vendor adapter. **Resolved (`#390`)**: Gated persistence and audit logging strictly on `supportsCommissionDeduction` / `supportsTicketCommissionDeduction`. |
| 7 | `dev-74c` | Must-Fix | `supplierSchema` (`lib/validations/catalog.ts`) defaulted omitted ticket commission fields to `0` (wiping Travel Network `3k/2k` on partial updates), and `upsertSupplier` INSERT (`app/actions/catalog.ts`) omitted registry capability hydration. **Resolved (`#390`)**: Made schema fields optional (`undefined` preserves existing DB values on update) and hydrated registry defaults on INSERT. |
| 8 | `dev-74c` | Must-Fix | `tests/unit/phase3-storefront-studio-seo-spec0048.test.ts:2523-2524` asserted outdated commission label & Jinnah exclusion. **Resolved (`#390`)**: Updated assertions to Spec 0074 Q1 copy & Jinnah commission support. |

---

## Non-Blocking Minor Observation (Follow-Up Nit)

- **Staged-to-manual-publish dynamic commission delta**: `autoPublishStagedSyncItemsTx` and `publishStagedGroupTicketsAction` read `trueNetPkr` directly from staged `vendor_sync_items.payloadJson` without recomputing a dynamic delta if a `super_admin` modifies a supplier's commission setting *after* staging and *before* clicking manual Publish (whereas `curateAndPublishStagedFlightGroupAction` and `flight-matrix-engine.ts` do recompute dynamic deltas). Because Travel Network defaults `autoPublishPackages = true` and `autoPublishTickets = true`, live inventory recalculates immediately via `recalculateSupplierInventoryTx` on any Studio edit; staged manual-publish parity can be harmonized in a future cleanup slice.

---

## Verification Matrix Across All 3 Repositories

### 1. `C:\dev\travelnetwork-mcp` (`a8aedc3`)
- `npm run typecheck`: **PASS** (`0` errors)
- `npm run lint`: **PASS** (`0` errors)
- `npm test`: **PASS** (**4/4 files, 14/14 tests**)
- `npm run build`: **PASS** (exit `0`)

### 2. `C:\dev\saer-mcp`
- `npm run typecheck`: **PASS** (`0` errors)
- `npm run lint`: **PASS** (`0` errors)
- `npm test`: **PASS** (**18/18 files, 75/75 tests**)
- `npm run build`: **PASS** (exit `0`)

### 3. `c:\dev\al-ramlah-travels\web`
- `npm run cdd:check`: **PASS (`9/9` gates)** — `10 AGENTS.md (103569B), 537 links`, `65 skills`, `5/5 configs valid (4/4 gsc + 8/8 vendor MCP parity locked)`, `4/4 design docs`, `4/4 SDD artifacts, 403 INDEX links, 1 sync CLI`, `99 table rows vs 99 headings`, `75 specs (50 0026+)`, `10/10 Content OS docs, 5 posts, 70 links`, `18/18 migrations & snapshots chained`.
- `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`: **PASS (`0` errors across all 3)**
- `npm run lint`: **PASS (`0` errors)** — `4` pre-existing warnings in untouched files (`components/ui/carousel.tsx`, `hooks/use-mobile.ts`, `tests/social-phase3-calendar-copilot-and-providers.test.ts`); **0 errors / 0 warnings** across all Spec 0074 files.
- `npm run ui:lint -- app/admin components/admin`: **PASS (`0 FAIL, 0 WARN`)** across 80 files (`17` pre-existing `REFLEX` notices in untouched files; **0 FAIL, 0 REFLEX, 0 WARN** in all Spec 0074 files).
- Unit Vitest Suite (`npx vitest run tests/unit`): **PASS (`74/74` files, `610/610` tests, `0` failures, `0` skipped)** — includes `spec-0074-travelnetwork-and-commission-engine.test.ts`, `spec-0074-ui-actions-and-config.test.ts`, `spec-0069-booking-swap-and-voucher.test.ts` (`20/20`), `remediation-studio-actions-ui.test.ts` (`15/15`), and `phase3-storefront-studio-seo-spec0048.test.ts`.
- SEO Gate B Suite (`npx vitest run tests/seo`): **PASS (`1/1` file, `5/5` tests)**.
- DB-Dependent Integration / Legacy Suites (`tests/integration/*`, `tests/w3/*`, `tests/w6/*`, `tests/*.test.ts`): **Offline (`127.0.0.1:54329` Docker PG not running — `TcpTestSucceeded=False`)**. Strictly honored `CONST-SEC-08` by refusing to point any test or build command at live `web/.env` (`neon.tech`). Schema, Migration `0017`, `2x` seed compatibility, and snapshot parity were verified statically and via unit tests; run `npm run db:migrate && npm run db:seed && npm run test:integration` once local Docker PG `54329` is started.
- Production Build (`npm run build` with hermetic `DATABASE_URL` & `DATABASE_URL_POOLED` pinned to `127.0.0.1:54329/alramlah_audit` + `ALRAMLAH_AUDIT_ENV=1`): **PASS (`BUILD_EXIT=0`)** — compiled in `62s`, TypeScript clean, `242/242` static pages generated with zero live Neon connections.

---

## Final Verdict

**APPROVE** — Spec 0074 (`Slice 95`) is verified green across `C:\dev\travelnetwork-mcp`, `C:\dev\saer-mcp`, and `c:\dev\al-ramlah-travels\web`, with zero secret/PNR/`purchase_price` leaks, zero double-deduction regressions, strict `T-061` staff redaction, and full `9/9` CDD/SDD + `8/8` multi-harness MCP parity. Ready for `/sync` and user-approved local Docker PG `54329` integration confirmation (holding strictly before production Neon migration, `git push`, or Vercel deployment per `Q3`).
