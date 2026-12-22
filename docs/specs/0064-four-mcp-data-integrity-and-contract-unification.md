# 0064. 4-MCP Data-Integrity & Contract Unification (`upsky`, `tfctours`, `jinnah`, `saer`)

**Date**: 2026-12-21
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #89
**Constitutional Invariants**: `CONST-DOM-01`, `CONST-DOM-03`, `CONST-SEC-02`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `web/lib/validations/vendor-sync.ts`
- `web/lib/domain/vendor-sync-compact.ts`
- `web/lib/vendor-sync-runner/types.ts`
- `web/lib/vendor-sync-runner/mcp-transport.ts`
- `web/tests/unit/spec-0064-mcp-contract-unification.test.ts`
- `C:\dev\upsky-mcp\**`
- `C:\dev\tfctours-mcp\**`
- `C:\dev\jinnah-travels-mcp\**`
- `C:\dev\saer-mcp\**`
**UI Surface Mode**: None

---

## Summary

This slice eliminates all 15 forensic MCP parsing, completeness, and cross-repo schema drift defects (`MCP-01`–`MCP-15`) across `upsky-mcp`, `tfctours-mcp`, `jinnah-travels-mcp`, `saer-mcp`, and Al Ramlah's shared v2 ingestion/compaction contract. It upgrades `web/`'s `CompactHotelTuple` v2 and Zod schemas to preserve `orSimilar`, `googleMapsUrl`, `latitude`, `longitude`, `vendorHotelRef`, `stays[]` (3-leg `MAK->MAD->MAK` split stays), and hotel `images[]` losslessly; aligns `mcp-transport.ts` to filter expired/inverted tickets, drop the dead `bahrain_one_way` rotation category, and use the unified `exportAlramlah` RPC method; and fixes every vendor-specific P0/P1 parsing, pricing, pagination, and coordinator-lock bug across all 4 MCP servers while verifying all 4 MCP builds and test suites alongside `web/` release gates.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As an Operations Lead, I want UpSky, TFC Tours, Jinnah Travels, and SAER MCP servers to report accurate visa/transport/meal inclusions, Makkah/Madinah hotel distances, Google Maps coordinates, infant/CWB fares, 3-leg split stays, and complete Jinnah inventory (`+57.36%` hidden seats) so storefront quotes and Studio sync items match real vendor pricing.
- As a Platform Engineer, I want all 4 MCP servers and `web/` to share a single strict v2 contract (`hotel.name.max(160)`, `airlineIataCode.max(3)`, `exportAlramlah` RPC, lossless `CompactHotelTuple` v2, strict coordinator lock enforcement, `SIGINT`/`SIGTERM` token cleanup, and unified infant markup math) so zero corrupt rows, silent infinite pagination loops, or schema drift errors occur during automated drip sync.

**Acceptance criteria**:
- **AC-1 (`web/` Contract v2, Lossless `CompactHotelTuple` v2 & Runner Alignment)**:
  - `web/lib/validations/vendor-sync.ts` shall support optional `stays[]` (`leg`, `city`, `hotelName`, `stars`, `distanceMeters`, `isShuttle`, `orSimilar`, `nights`) on packages and hotel options, optional `vendorHotelRef` on `alRamlahVendorSyncHotelV2Schema`, and optional `images[]` on `calculatorCatalog.hotels[]`.
  - `web/lib/domain/vendor-sync-compact.ts` shall extend `CompactHotelTuple` backwards-compatibly to preserve `orSimilar`, `googleMapsUrl`, `latitude`, `longitude`, and `vendorHotelRef` (while remaining 100% readable for legacy 5-element tuples) and preserve `stays[]` on `CompactHotelOptionTuple` round-trips.
  - `web/lib/vendor-sync-runner/types.ts` shall remove dead `"bahrain_one_way"` from `UPSKY_TICKET_ROTATION_CATEGORIES`; `web/lib/vendor-sync-runner/mcp-transport.ts` shall switch TFC `exportMethod` to `"exportAlramlah"` and update `filterPayloadDepartureDates()` to filter expired (`outboundDate < todayPKT`) and inverted (`returnDate < outboundDate`) tickets in addition to packages.
- **AC-2 (`upsky-mcp` P0/P1 Fixes — `MCP-01`, `MCP-02`, `MCP-04`, `MCP-10`, `MCP-15`)**:
  - `package2` `with_flight` cards shall default `includesTransport: true` unless `data-transport` explicitly matches a negation (`/^(no|none|n\/a|nil|without\s*transport|not\s*included)$/i`).
  - `with_flight` Umrah packages shall expose verified UpSky infant base net (`PKR 72,000` default/probe-overridable via `infantBaseNetPkr`) instead of hardcoding `infant: null`, and unify infant markup math (`0` when zero markup requested; `Math.max(2500, ...)` floor when positive markup applied).
  - V2 ticket parsing shall filter `outboundDate < todayPKT` (blocking expired `fixid=3769`).
  - `parseHotelCell()` shall capture multi-segment split stays (`MAK->MAD->MAK`) into `stays[]` with accurate total city nights, `cleanCatalogHotelName()` shall strip mid-string `"A n + B n"` / `" x "` patterns, `packages.ts` shall infer airline from `outboundLeg.flightNumber` when `data-airline=""` (`UPV813`), `hotels.ts` shall filter QA placeholder names (`/^(?:abc|xyz)\b|\btesting\b/i`), `core.ts` shall remove `bahrain_one_way` from active rotation, `pricing.ts` shall guard whole-room multiples (`double=2x`, `triple=3x`, `quad=4x`), `index.ts` shall clean up `~/.upsky-mcp/token` on `SIGINT`/`SIGTERM`, and local v2 schema shall include `portalMeta.priceBasis`, `reconciliation`, `stays`, `orSimilar`, `googleMapsUrl`, `latitude`, `longitude`, `arrivesNextDay`, and `giftedInclusions`.
- **AC-3 (`tfctours-mcp` P0/P1 Fixes — `MCP-05`, `MCP-06`, `MCP-07`, `MCP-11`, `MCP-12`, `MCP-15`)**:
  - `includesVisa` shall evaluate `Boolean(raw.visa) || upstreamSource === "ecrm"` and `includesTransport` shall evaluate `Boolean(transportRoute?.trim() || raw.visa?.withTransport === true || upstreamSource === "ecrm" || upstreamSource === "upsky")`, replacing `.every()` matrix wipeout with truthful per-option/positive aggregation.
  - `parseMealBoolean()` shall accept `"Meal Included"` (`/^(yes|true|included|meal\s+included|1)$/i`) and explicit negatives (`/^(no|false|not\s+included|none|0)$/i`).
  - `parseDistanceMeters()` shall fall back to `h.name` (`h.location?.distance || h.name`, supporting ranges like `500-550 METER` -> `550`) in both `packages.ts` and `alramlah-studio.ts`.
  - `getMargin()` shall match `/^percent/i` (`"percent"` and `"percentage"`), `isShuttleHotel()` shall drop the hardcoded `>= 1200m` auto-shuttle heuristic, `searchGroupTickets()` shall filter `returnDate < outboundDate` and `outboundDate < todayPKT`, `calculators.ts` shall validate per-row via `safeParse()` (never crashing entire catalog on 1 malformed item) and stop fetching unused `/api/tour-visa-rates` during Umrah sync, `alramlah-studio.ts` shall export `mapUrl -> googleMapsUrl`, `server.ts`/`core.ts` shall expose `exportAlramlah` alongside legacy `export_alramlah`, `session.ts` shall call `waitForTfcPacingSlot()` before browser login submit, `/api/umrahpackages/:id` shall remain strictly blocked on non-ObjectIds, and `pricing.ts` shall not inject `+2,500` infant markup when zero markup is requested.
- **AC-4 (`jinnah-travels-mcp` P0/P1 Fixes — `MCP-08`, `MCP-09`, `MCP-13`, `MCP-15`)**:
  - `packagesSearch` and `exportAlramlah` (`full_filtered`) shall default to `/api/v1/packages` instead of `/api/v1/groups` (restoring the `100/205` hidden groups / `57.36%` seats), reserving `/groups` for explicit `groups_snapshot`; `packageDetails()` shall query `/api/v1/packages` directly for `UG-*` groups without wasting a `/groups` GET and paginate beyond 60 options.
  - `resolveJinnahPagination()` shall detect `requestedPage > resolved.totalPages` and signal `{ items: [], clamped: true, hasMore: false }` to eliminate infinite pagination loops.
  - `src/index.ts` shall throw/exit when `coord.role === "none"` (closing the coordinator lock bypass) and clean up `~/.jinnah-travels-mcp/token` on `SIGINT`/`SIGTERM`.
  - `src/site/api.ts` shall allowlist `/api/v1/filters`, `?code=` on `/api/v1/packages`, and `?rows=false` on `/api/v1/groups`; `JinnahSinglePackageEnvelopeSchema` shall preserve `alternatives[]`; hotel distance parsing shall handle `"850 MERTER"` typo fallback (`(\d+)\s*m(?:e?r?t(?:er|re)s?)?/i`); `alramlah-studio.ts` shall emit `mealIncluded: null` when unknown (removing `!isLowCostCarrier` fabrication), preserve `latitude`/`longitude`/`images` in `mapJinnahHotelsToCalculatorCatalog()`, tighten `airlineIataCode` to `.max(3)` (`/^[A-Z0-9]{2,3}$/`), and align `pricing.ts` infant markup with `web/` (`0` when zero markup requested).
- **AC-5 (`saer-mcp` P1 Fixes — `MCP-14`, `MCP-15`)**:
  - `alramlah-studio.ts` shall enforce `hotel.name.max(160)` (safely truncating before schema validation), add strict ISO date regex + `returnDate >= outboundDate` refine + `.max(2000)` on `hotelOptions`, filter `outboundDate < todayPKT`, export `google_location_link -> googleMapsUrl`, tighten `assertAllowedAlRamlahSyncUrl()`, wrap `saer_package_vs_ticket` in `tracker.runPatient()`, align local v2 schema fields, and fix `pricing.ts` so missing `childWithoutBed` is never charged at 100% full adult rate and infant markup aligns with `web/`.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Parallel 5-Repo Contract & Data-Integrity Upgrade (Zero-Downtime Backward-Compatible v2 Extension).

Upgrading `web/`'s v2 contract and all 4 sibling MCP repositories in one coordinated slice closes all `MCP-01`–`MCP-15` defects at the source while keeping `export_alramlah` aliased to `exportAlramlah` and legacy 5-element `CompactHotelTuple` readable.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `check` (`web/.agents/skills/check/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No Drizzle schema migration required — `Spec 0064` extends JSONB v2 payload schemas (`alRamlahVendorSyncPackageV2Schema`, `CompactHotelTuple` v2) and upgrades the 4 sibling MCP packages (`dist/` rebuilt cleanly in each repo).

### API / RPC Contract Surface
| Component | Contract Change | Backward Compatibility |
| :--- | :--- | :--- |
| `web/lib/domain/vendor-sync-compact.ts` | `CompactHotelTuple` optional slots `[5..9]` (`orSimilar`, `googleMapsUrl`, `latitude`, `longitude`, `vendorHotelRef`) + `CompactHotelOptionTuple` optional slot `[13]` (`stays[]`) | Legacy 5-element hotel tuples and 12/13-element option tuples hydrate identically |
| `web/lib/validations/vendor-sync.ts` | Optional `stays[]`, `vendorHotelRef`, `calculatorCatalog.hotels[].images[]` | Fully additive; existing v2 payloads remain valid |
| `tfctours-mcp` RPC (`:8790`) | Exposes `exportAlramlah` alongside `export_alramlah` alias | Zero breaking window during rollout |
| `web/lib/vendor-sync-runner/mcp-transport.ts` | `filterPayloadDepartureDates()` filters both `packages` and `tickets`; drops `bahrain_one_way` | Protects runner even against older MCP builds |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| UpSky `includesTransport` & `infant` | `true` on `package2` cards (unless negated); `72,000` PKR base net | Pass-2 `confirm-package-old.php` verification (`web/docs/vendors/upsky/`) |
| TFC `includesVisa`, `includesTransport`, `mealIncluded`, `ecrm` distance | `ecrm`/`upsky` rules, `"Meal Included"` regex, `h.name` distance fallback | Pass-2 live `api.tfctours.com` payloads (`web/docs/vendors/tfctours/`) |
| Jinnah `packagesSearch` & `full_filtered` | Complete `/api/v1/packages` catalog (`205/205` groups) + clamped-page detection | Pass-2 live `jinnahtravel.com` + `fullumrahpackage.com` (`web/docs/vendors/jinnah/`) |
| SAER `hotel.name`, `googleMapsUrl`, `CWB` | `max(160)` truncation, `google_location_link`, non-adult CWB fallback | `web/lib/validations/vendor-sync.ts` & `06-mcp-servers-forensic-audit` |

### Security, AuthZ, Zod & Anti-Ban Check
- **Zero live portal scraping during implementation/tests**: All tests in all 5 repos use deterministic offline fixtures/mocks.
- **Coordinator Lock Enforcement**: All 4 MCPs reject `coord.role === "none"` and clean up session tokens on `SIGINT`/`SIGTERM`.
- **TFC Audit Trail Safety**: `/api/umrahpackages/:id` stays strictly excluded from unvalidated allowlist paths.
- **Zero `any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable`**.

### UI & Design Direction
N/A (multi-repo MCP & v2 ingestion contract slice).

### Configuration Required
None — all 4 MCP repos rebuild `dist/index.js` in place (already wired in `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, and plugin config).

---

## Build Plan

- [x] **Task 1 (`64A` — `web/` Contract v2, `CompactHotelTuple` v2 & Runner Alignment)**: Extend `web/lib/validations/vendor-sync.ts` (`stays[]`, `vendorHotelRef`, `images[]`), extend `web/lib/domain/vendor-sync-compact.ts` (`CompactHotelTuple` v2 + `stays[]` lossless round-trip), remove `bahrain_one_way` from `UPSKY_TICKET_ROTATION_CATEGORIES` (`types.ts`), filter tickets in `filterPayloadDepartureDates()` and switch TFC `exportMethod` to `"exportAlramlah"` (`mcp-transport.ts`) — satisfies **AC-1**
- [x] **Task 2 (`64B` — `C:\dev\upsky-mcp` v2 Upgrade)**: Fix `MCP-01` (`includesTransport`), `MCP-02` (`72,000` infant base net + unified infant markup), `MCP-04` (V2 expired ticket filter), `MCP-10` (3-leg `stays[]` + mid-string `" n"` cleaning), `UPV813` airline fallback, QA hotel filter, `bahrain_one_way` removal, whole-room multiple guard, `SIGINT`/`SIGTERM` token cleanup, and local v2 schema parity + build & tests — satisfies **AC-2**
- [x] **Task 3 (`64C` — `C:\dev\tfctours-mcp` v2 Upgrade)**: Fix `MCP-05` (`ecrm`/`upsky` visa & transport + matrix aggregation), `MCP-06` (`"Meal Included"`), `MCP-07` (`h.name` distance fallback), `MCP-11` (`/^percent/i` + remove `>=1200m` shuttle heuristic), `MCP-12` (`searchGroupTickets` date filters + per-row `calculators.ts` `safeParse` + drop `/api/tour-visa-rates` + `mapUrl -> googleMapsUrl`), `exportAlramlah` RPC alias, `session.ts` pacing before login, unified infant markup, and v2 schema parity + build & tests — satisfies **AC-3**
- [x] **Task 4 (`64D` — `C:\dev\jinnah-travels-mcp` v2 Upgrade)**: Fix `MCP-08` (`/api/v1/packages` default + `packageDetails` direct query & pagination), `MCP-09` (`page > totalPages` clamping detection), `MCP-13` (`coord.role === "none"` lock enforcement + `SIGINT`/`SIGTERM` cleanup + allowlist `/api/v1/filters`, `?code=`, `?rows=false` + `alternatives[]`), `"850 MERTER"` distance fallback, `mealIncluded: null` when unknown, hotel `lat`/`lng`/`images`, `airlineIataCode.max(3)`, and unified infant markup + build & tests — satisfies **AC-4**
- [x] **Task 5 (`64E` — `C:\dev\saer-mcp` v2 Upgrade)**: Fix `MCP-14` (`hotel.name.max(160)` safe truncation, strict ISO dates & `returnDate >= outboundDate` + `outboundDate >= todayPKT`, `hotelOptions.max(2000)`, `google_location_link -> googleMapsUrl`, tightened sync URL guard, `saer_package_vs_ticket` `runPatient`, CWB/infant pricing fix, and v2 schema parity) + build & tests — satisfies **AC-5**
- [x] **Task 6 (`64F` — `web/` Spec 0064 Contract Tests & Full Cross-Repo Release Gates)**: Create `web/tests/unit/spec-0064-mcp-contract-unification.test.ts` covering `AC-1`–`AC-5` contract compatibility, reconcile any existing `bahrain_one_way` / `export_alramlah` runner tests, and verify all 4 MCP builds/tests + `web/` `next typegen`, `typecheck`, `e2e tsconfig`, `lint`, Vitest, `npm run build`, and `npm run cdd:check` — satisfies **AC-1..AC-5**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-DOM-01`, `CONST-SYNC-03` | `web/tests/unit/spec-0064-mcp-contract-unification.test.ts` | `npm test` (`web/`) |
| **AC-2** | `CONST-DOM-03`, `CONST-SYNC-02` | `C:\dev\upsky-mcp\tests\**` + `spec-0064-mcp-contract-unification.test.ts` | `npm test` + `npm run build` (`upsky-mcp`) |
| **AC-3** | `CONST-DOM-01`, `CONST-SYNC-02` | `C:\dev\tfctours-mcp\tests\**` + `spec-0064-mcp-contract-unification.test.ts` | `npm test` + `npm run build` (`tfctours-mcp`) |
| **AC-4** | `CONST-SYNC-01`, `CONST-SYNC-02` | `C:\dev\jinnah-travels-mcp\tests\**` + `spec-0064-mcp-contract-unification.test.ts` | `npm test` + `npm run build` (`jinnah-travels-mcp`) |
| **AC-5** | `CONST-DOM-03`, `CONST-SYNC-03` | `C:\dev\saer-mcp\tests\**` + `spec-0064-mcp-contract-unification.test.ts` | `npm test` + `npm run build` (`saer-mcp`) |

**Release Gates Required**:
- All 4 MCP repos (`upsky-mcp`, `tfctours-mcp`, `jinnah-travels-mcp`, `saer-mcp`): `npm run typecheck` (or `tsc --noEmit`), `npm run lint`, `npm test`, `npm run build` — **0 errors**
- `web/`: `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`, `npm run lint`, Vitest unit suites, `npm run build`, `npm run cdd:check` (`9/9` PASS)
- Independent `/check review` subagent verification across all 5 repos (`0` Blockers, `0` Majors)

---

## Context, Options Considered & Consequences

### Context
Report `06` (`web/docs/audit/sync-system-audit/06-mcp-servers-forensic-audit-upsky-tfc-jinnah-saer.md`) documented 15 P0/P1 source defects across the 4 live MCP repositories and `web/`'s compaction layer, including `90.2%` false-negative transport on UpSky, `93.9%` false-negative transport and `100%` lost meal badges/ecrm distances on TFC, `57.36%` hidden Jinnah seats + coordinator lock bypass, and SAER `hotel.name.max(200)` HTTP `400` rejections.

### Options Considered
1. **Option 1 — Coordinated 5-Repo v2 Upgrade with Backward-Compatible Aliases (Chosen)**: Fix every MCP directly at its parsing/formatting source while upgrading `web/`'s `CompactHotelTuple` v2 and keeping `export_alramlah` aliased.
   - *Pros*: Fixes both automated drip sync AND interactive MCP agent queries; zero downtime across restarts.
   - *Cons*: Touches 5 Git repositories in one coordinated slice.
2. **Option 2 — Patch Everything in `web/` Ingestion Layer Only**: Leaves interactive MCP search/quote tools broken (`57.36%` missing Jinnah seats, expired UpSky/TFC tickets, corrupt TFC distances/inclusions).

### Rationale
Option 1 establishes a single clean v2 contract across all 4 existing MCPs, directly setting the stage for `Spec 0065` (`VENDOR_REGISTRY` + `rahimia-mcp` `:8792`).

### Consequences
- **Positive**: Accurate inclusions, distances, coordinates, infant fares, split stays, and full Jinnah inventory across both storefront sync and interactive agent calls.
- **Negative / Tradeoffs**: Each of the 4 sibling MCP repos has uncommitted local changes in `src/`, `tests/`, and rebuilt `dist/` ready for review/commit.
- **Neutral**: No Drizzle DB migration or live portal scraping required.

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`06-mcp-servers-forensic-audit-upsky-tfc-jinnah-saer.md`](../audit/sync-system-audit/06-mcp-servers-forensic-audit-upsky-tfc-jinnah-saer.md) · [`12-target-state-sync-architecture-and-migration-blueprint.md`](../audit/sync-system-audit/12-target-state-sync-architecture-and-migration-blueprint.md)
- [ ] Proceed to `Spec 0065` (`VENDOR_REGISTRY`, `rahimia-mcp` `:8792`, Migration `0015`, `hotel-canonical.ts` upgrades & zero-downtime TFC `ecrm` -> Rahimia cutover) once `Spec 0064` is approved.
