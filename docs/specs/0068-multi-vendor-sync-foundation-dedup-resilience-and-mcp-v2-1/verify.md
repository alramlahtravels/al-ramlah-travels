# Verify: Multi vendor sync foundation, deduplication, runner resilience, and MCP v2.1 contract · spec 0068 · updated 2026-12-23

_Steps derived from spec 0068 acceptance criteria and every row of its Value Sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [ ] Open `/admin/studio` as `super_admin` -> toggle `autoPublishPackages` off while leaving `autoPublishTickets` on for a supplier -> expect DB flags to persist with `autoPublishNewItems` mirrored (`false`), normal sync pushes to omit `x-auto-publish*` headers, packages to hash as `stg:` and tickets as `pub:` -> AC-4, AC-5
- [ ] On `/admin/studio`, click **Publish All Staged** on a supplier with staged items -> expect UUID keyset batching (`cursor` / `hasMore` / `nextCursor`) to promote items cleanly without hitting a 60 second timeout -> AC-4
- [ ] On `/admin/studio`, confirm all 9 structured alert badges (`cooldown`, `drop_breaker`, `failed`, `auth_expired`, `totp_required`, `waf_cooldown`, `discount_canary`, `partial_chunk_failure`, `runner_stale`) render with semantic `--status-*` tokens and `discount_canary` coexists alongside `succeeded` / `partial_chunk_failure` -> AC-5
- [ ] Open `/admin/settings?tab=health` as `super_admin` and click **Refresh** -> expect `vendor_sync` `ConfigHealthSnapshot` to keep live `vendorSyncGlobalEnabled`, `vendorSyncAlertCount`, `vendorSyncLatestRunAt`, and active window staleness (`09:01 PKT` does not false alarm; `> 2 * cadenceMinutes` into active window warns) -> AC-5
- [ ] Toggle a supplier `isActive` off in `/admin/catalog` (`upsertSupplier` / `softDeactivateSupplier`) or `/admin/studio` (`toggleSupplierSyncFlagsAction`) -> expect `agency_settings.inventory_revision` to increment, deactivated supplier rows to disappear from public package/ticket loaders and Admin Desk drift backup offers, and open `backup_standby` sibling offers to surface automatically -> AC-2
- [ ] Send unauthenticated and `staff` requests to `POST /api/admin/vendor-sync/revalidate`, `POST /api/admin/vendor-sync/publish-staged`, and `getSystemConfigHealthAction` -> expect `401` / `403` rejection -> AC-4, AC-5

## Commands

- [ ] Start Docker Desktop (`127.0.0.1:54329` `.env.audit`), then run `npm run db:migrate && npm run db:seed && npm run db:seed` against `.env.audit` -> expect `17/17` migrations apply with zero `SQLSTATE 55P04` errors, Fairmont Makkah preserved at `0m`, `saer_mcp` set to `consolidator` / `prepaid_unheld`, paused `skypass_mcp` and `kpt_mcp` seeded idempotently, and SQL backfilled 9 field `canonical_flight_key` and 8 field `canonical_ticket_key` matching TypeScript helpers byte for byte -> AC-1
- [ ] Run `npx vitest run tests/integration/spec-0068-migration-and-seed.integration.test.ts tests/integration/spec-0068-scaling-reconciliation-and-expiry.integration.test.ts` (against `.env.audit`) -> expect live PostgreSQL schema introspection, `land_only` preservation during nightly `with_flight` childless deactivation, 14 day active staged/standby retention, 30 day `removed_upstream` `payload_json = NULL`, `vendor_catalog_rates` soft expiry (`is_active = false`), per supplier `hotel_aliases` Tier 0 persistence without starvation, UUID keyset `publish-staged`, and `DISTINCT ON` alert preservation across 30+ runs -> AC-1, AC-4
- [ ] Run `npx vitest run tests/unit/spec-0068-dedup-e111-and-canonical-keys.test.ts tests/unit/spec-0068-hotel-canonical-hardening.test.ts tests/unit/spec-0068-runner-resilience-and-alerts.test.ts tests/unit/spec-0068-v2-1-contract-and-cdd.test.ts` -> expect 100% pass across lowest net direct winner (`KPT 225k` beating `UpSky 250k`), private WeakMap `netAdultPkr` zero DTO leak, colon free `0S`/`1S-DXB` stop tokens, bare numeric & multi leg flight keys, scoped `E-111` (SAER `group_ticket` standby vs `umrah_package` live), `sold_out` `seatsRemaining = 0`, SAR to `primary_net_pkr` conversion, commission parity (`=== "commission"`), infant/CWB markups (`0 -> 0`), hotel disambiguators (`Al Kiswah Tower` vs `Kiswah Plaza`, `Makkah Hotel`, `&amp;`, `<50m -> null`), independent per vertical scan health, `transient_reload` logging `partial`, CDP `LocalCore` scheduled block (`ECONNREFUSED`), `sync.lock` heartbeat renewal, `scrubRunnerSecrets`, and dual `v2`/`v2.1` Zod validation -> AC-2, AC-3, AC-4, AC-5, AC-6
- [ ] Run `npx vitest run tests/unit tests/seo` -> expect `65/65` files, `530/530` tests passing with 0 failures -> AC-1, AC-2, AC-3, AC-4, AC-5, AC-6
- [ ] Run `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json && npm run lint && npm run ui:lint -- components/admin/studio components/admin/hubs/studio-hub-client.tsx components/admin/settings && npm run build && npm run cdd:check` -> expect 0 errors, `0 FAIL`, standalone Next.js build passing, and `9/9` CDD gates (`10 AGENTS.md`, `5/5 MCP configs`, `17/17 migrations`) -> AC-1, AC-5, AC-6
- [ ] Run `npm test && npm run build` inside `C:\dev\upsky-mcp`, `C:\dev\tfctours-mcp`, `C:\dev\jinnah-travels-mcp`, and `C:\dev\rahimia-mcp` -> expect `207/207` tests passing and `4/4` builds green emitting `al-ramlah-vendor-sync/v2.1` -> AC-6

## Acceptance-criteria coverage

- AC-1 covered by Migration `0016` `.env.audit` apply + `2x` seed + `spec-0068-migration-and-seed.integration.test.ts` + `cdd:check` Gate 9
- AC-2 covered by supplier active toggle failover check + `spec-0068-dedup-e111-and-canonical-keys.test.ts`
- AC-3 covered by `spec-0068-hotel-canonical-hardening.test.ts` + supplier scoped `hotel_aliases` integration check
- AC-4 covered by Studio per kind toggle + keyset **Publish All Staged** + AuthZ check + `spec-0068-scaling-reconciliation-and-expiry.integration.test.ts`
- AC-5 covered by Studio 9 alert badges + Settings Config Health refresh + AuthZ check + `spec-0068-runner-resilience-and-alerts.test.ts`
- AC-6 covered by `spec-0068-v2-1-contract-and-cdd.test.ts` + `cdd:check` Gates 1, 3, 7 + all 4 sibling MCP `npm test && npm run build` runs
