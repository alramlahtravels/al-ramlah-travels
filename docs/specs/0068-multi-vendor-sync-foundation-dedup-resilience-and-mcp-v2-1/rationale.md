# 0068 Rationale: Multi Vendor Sync Foundation, Deduplication, Runner Resilience, and MCP v2.1 Contract

Decision record for [index.md](index.md).

## Context

> ⚠️ Premise note: Onboarding three new or rewritten suppliers (SAER v2, SkyPass, and KPT Travels) onto the current sync layer without fixing the shared foundation first would amplify live bugs across 70,000+ package combinations and risk wiping active inventory or tripping vendor bans. Keeping booking, voucher, and storefront UI changes in Slice 90, keeping `web/` backwards compatible with both `v2` and `v2.1` envelopes (strangler rollout), and keeping stateful vendor scraping off rotating serverless workers avoids a big bang rewrite and prevents WAF or IP lockouts.

Two exhaustive audits of `web/` and all five existing `C:\dev\*-mcp` adapters exposed severe structural defects in the shared sync pipeline that already affect production reliability and block safe expansion to seven scheduled vendors (`upsky`, `rahimia`, `skypass`, `kpttravels`, `jinnah`, `saer`, `tfctours`):

1. **Silent dead columns and broken price competition**: Migration `0014` created `canonical_flight_key`, `canonical_ticket_key`, `arrival_airport_code`, flight times, baggage weights, stay legs, and `visibility_mode` (`backup_standby`), yet no ingestion or admin action writes them. In addition, both `compareVendorCandidatesForTier` and `deduplicatePublicGroupTickets` sort by static `priorityRank` before price, so a cheaper direct originator (such as KPT on Multan routes) can never beat an older direct vendor with a lower rank number.
2. **Dangerous resold cutover and mass wipe traps**: Current `E-111` resold staging is hardcoded to `tfc_mcp` and applies uniformly to both packages and tickets. Extending it blindly to `saer_mcp` packages would hide roughly 30,843 unique SAER 40 hotel land combinations that sit on top of UpSky and SkyPass flights. Meanwhile, `summaryScanHealthy` checks whether packages OR tickets returned rows, meaning an empty response on one vertical can wipe 100 percent of live rows on that vertical after two runs (or on run one when state is empty).
3. **Scaling cliffs, stale purges, and schedule overruns**: Every 20 item sync chunk currently reads all `vendor_sync_items.payload_json` rows for that supplier, runs three global unfiltered full table scans, locks every departure for that supplier with `FOR UPDATE`, and bumps `agency_settings.inventory_revision` even when `x-skip-revalidate: 1` is set. On a seven vendor schedule inside the 42 minute Windows task ceiling, startup jitter runs before the 38 minute deadline calculation, `DEFAULT_RPC_TIMEOUT_MS` (300 seconds) falsely trips 60 minute cooldown locks on SAER and SkyPass, `publish-staged` executes in one unbounded 60 second transaction, `studio-queries.ts` evicts alerts past the top 25 runs, and Trigger.dev's 14 day purge deletes active unchanged staged rows while failing to revalidate Next.js caches after nightly expiry.
4. **Hotel identity corruption and adapter schema drift**: `canonicalizeHotelName` strips `tower`, `plaza`, `suites`, and `residence` down to single words (causing false merges like `Al Kiswah Tower` into `Kiswah Plaza` and SAER `MED-0054` into `MED-0050`), rejects iconic 5 star `Makkah Hotel` as a placeholder, fails to decode SkyPass raw `&amp;` entities, never invokes `QA_PLACEHOLDER_HOTEL_REGEX`, and combines a 2 column `vendor_hotel_ref` unique index (omitting `city`) with a global `(city, normalized_alias)` unique constraint that blocks secondary vendors from persisting their own `vendor_hotel_ref` rows. Across sibling MCP servers, four older adapters hardcode a 4 vendor enum, `tfctours-mcp` marks `"Not Included"` meals as `true`, `upsky-mcp` retains a dead Bahrain tab, `jinnah-travels-mcp` drops `/filters`, `?code=`, and `alternatives[]`, and `web/.mcp.json` uses bare `npx` instead of `cmd /c npx`.

## Options considered

### Option 1: Strangler Foundation Hardening with Dual `v2`/`v2.1` Support and OS Agnostic Runner
Land one clean additive Migration `0016`, fix all shared ingestion, deduplication, hotel, scaling, alert, and runner resilience bugs in place while keeping `web/` backwards compatible with both `v2` and `v2.1`, upgrade the four stable sibling MCPs (`upsky`, `tfctours`, `jinnah`, `rahimia`) to `v2.1` now while leaving `saer-mcp` on `v2` until its full rewrite in Slice 91, and decouple the runner from Win32 so the exact same code can deploy to a dedicated Linux cloud VM in a follow up slice.

**Pros**:
- Zero downtime strangler transition across live vendors, with no big bang breakage while SAER v2, SkyPass, and KPT are built across Slices 91 to 93.
- Fixes every P0 production defect (`priorityRank` override, dead canonical keys, cross vertical mass wipes, Day 14 staged deletion, `LIMIT 25` alert eviction, hotel false merges) once in the shared layer instead of patching each vendor adapter separately.
- Preserves a single canonical sync runner (`CONST-SYNC-01`) across both local Windows and future static IP Linux cloud hosting.

**Cons**:
- Temporarily maintains dual `v2` and `v2.1` validation branches in `web/` until Slice 91 finishes replacing `saer-mcp`.
- Requires careful coordination across `web/` and four sibling MCP repositories in one Beta release.

### Option 2: Strict `v2.1` Big Bang Cutover with Immediate Serverless Cloud Sync in Trigger.dev
Require `v2.1` strictly on Day 1 across `web/` and all five MCPs (forcing a throwaway patch on old CDP `saer-mcp`), and rewrite pure HTTP vendor scrapers directly inside Trigger.dev Cloud v4 tasks now.

**Pros**:
- Removes temporary `v2` backwards compatibility immediately.
- Moves pure HTTP vendors off the local Windows laptop earlier.

**Cons**:
- Rotating serverless egress IPs in Trigger.dev trigger Sucuri WAF blocks on SkyPass, break IP bound 24 hour trusted devices on KPT, risk SAER hourly IP quota collisions, and bill compute minutes during 14 to 19 second human jitter waits.
- Duplicates vendor sync cores outside the `C:\dev\*-mcp` repos and still leaves Chrome CDP vendors (`upsky`, `tfctours`) stranded on another host.
- Throws away `v2.1` adapter work on legacy CDP `saer-mcp` right before replacing it in Slice 91.

### Option 3: Minimal Patch Now and Per Vendor Fixes During Slices 91 to 93
Apply only `BUG-1` and `vendor_adapter` enum additions now, postponing comparator fixes, scaling refactors, hotel disambiguation, and runner scheduling until each vendor slice hits them.

**Pros**:
- Smallest immediate diff for Slice 89.

**Cons**:
- Guarantees repeat schema migrations, repeated refactors of `vendor-sync.ts`, and high risk of live data corruption (SAER 30,843 package wipe, SkyPass 147 chunk timeouts, KPT Multan comparator loss, and Day 14 staged deletion) as soon as new vendors sync.

## Rationale

Every force in Context points directly to Option 1. First, the seven scheduled vendors share one Neon PostgreSQL database, one `vendor-sync.ts` ingestion transaction, one `flight-matrix-engine.ts` comparator, and one `hotel-canonical.ts` entity graph; fixing `priorityRank`, canonical keys, `E-111` `resoldStagingScopes`, cross vertical reconciliation, and hotel disambiguation in one cohesive foundation guarantees every downstream vendor inherits exact correctness from day one. Second, dual accepting `v2` and `v2.1` lets us upgrade the four stable MCP repos immediately without wasting engineering effort on legacy CDP `saer-mcp` days before Slice 91 replaces it. Third, making the existing canonical runner OS agnostic sets up a dedicated static IP Linux VM for cloud sync (which Sucuri WAF, SAER IP quotas, KPT 24 hour device trust, and Chrome CDP profiles actually require) rather than fighting rotating serverless IPs and idle compute billing in Trigger.dev.
