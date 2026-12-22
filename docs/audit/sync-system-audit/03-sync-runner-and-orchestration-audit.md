# 03 — Sync Runner, Scheduler, Transport & Orchestration Audit

**Auditor**: `audit-runner-ingest`  
**Audit Date**: `2026-12-21`  
**Scope**: `web/scripts/vendor-sync.ts`, `web/lib/vendor-sync-runner/*` (`index.ts`, `types.ts`, `state-store.ts`, `priority-queue.ts`, `mcp-transport.ts`, `delta-ingestor.ts`, `scheduler-win32.ts`, `orchestrator.ts`), `web/app/api/admin/vendor-sync/{route.ts,config/route.ts}`, `web/vercel.json`, and `web/tests/unit/vendor-drip-sync-runner.test.ts`  
**Mode**: Strictly read-only line-by-line forensic code audit (zero runtime modifications, zero secrets).

---

## 1. Executive Summary & Severity Ledger

Al Ramlah Travels' canonical drip runner (`npm run vendor:sync`, enforcing `CONST-SYNC-01..03`) has strong core anti-ban architecture: paused-by-default `config.json`, PKT `09:00–23:00` active window, two-phase summary-before-deep drip cadence, canonical SHA-256 delta hashing, `>= 2.6s` chunk pacing, and `0`-retry anti-ban cooldowns.

However, line-by-line forensic inspection uncovered **18 concrete defects** across CLI parsing, mutex locking, atomic persistence, Windows scheduling, live config fallback, vendor rotation, transport timeouts, chunk budgeting, and Vercel serverless limits:

| ID | Severity | Component & Exact Location | Summary of Finding |
| :--- | :---: | :--- | :--- |
| **R3-01** | **P0** | `web/lib/vendor-sync-runner/state-store.ts` L692–710 | **Stale-Lock Unlink TOCTOU Race**: Two concurrent runners inspecting an expired `sync.lock` can unlink each other's freshly acquired live lock (`fs.unlinkSync` without `lockId` verification), allowing simultaneous dual-runner execution (`CONST-SYNC-01` breach). |
| **R3-02** | **P0** | `web/lib/vendor-sync-runner/orchestrator.ts` L1915–1931 | **UpSky Empty Hotel-Rate Infinite Polling Loop**: `lastHotelRatesAtIso` is ONLY updated when `extraHotels.length > 0`. Because UpSky currently returns `0` hotel rate rows, the runner hits both UpSky hotel-rate PHP pages on **every 45m cycle (~18×/day)** instead of every `12h`! |
| **R3-03** | **P0** | `web/lib/vendor-sync-runner/delta-ingestor.ts` L156–188, L281–289 | **Exact-String Drop-Ratio Breaker Deadlock**: Requires two consecutive runs with identical `${prevCount}->${currCount}` strings (`L173–176`). Any 1-item seasonal drift (`100->35` then `100->34`) resets confirmation to `1/2` forever, permanently disabling reconciliation. |
| **R3-04** | **P0** | `web/app/api/admin/vendor-sync/route.ts` L12 & `web/vercel.json` L1–4 | **Missing `export const maxDuration` on Ingestion Route**: `POST /api/admin/vendor-sync` exports `dynamic = "force-dynamic"` with **no `maxDuration`**, while `delta-ingestor.ts` (`L719`) sets a `120s` client timeout. Large 20-package / 2.0 MB chunks risk Vercel function timeout (`504`) mid-transaction or post-commit desync. |
| **R3-05** | **P0** | `web/lib/vendor-sync-runner/delta-ingestor.ts` L658–661, L758–779 | **`--stage-only` Poisons `itemHashes` Against Subsequent Live Runs**: `ingestVendorDelta` commits `committedHashes` to `state.json` even when `autoPublish: false` (`--stage-only`). Switching back to live auto-publish sends `0` POSTs because hashes match, stranding items in `staged` indefinitely. |
| **R3-06** | **P1** | `web/lib/vendor-sync-runner/orchestrator.ts` L2535–2559, L2571–2595 | **Silent Fallback on Live Config Fetch Failure**: If `GET /api/admin/vendor-sync/config` fails (5xx/timeout/DNS), `liveVendorConfigs` defaults to `{}` — **scraping and pushing vendors disabled in PostgreSQL (`suppliers.isActive = false`)** and silently reverting `upskyCommissionDeductionPkr` to hardcoded `22,000`. |
| **R3-07** | **P1** | `web/lib/vendor-sync-runner/mcp-transport.ts` L446–463, L563–568 | **Zero Timeout on `LocalCore` In-Process Fallback**: `AbortSignal.timeout(300_000)` (`L505`) only wraps HTTP coordinator calls. When falling back to `import(<mcpDir>/dist/core.js)` `LocalCore`, there is **no timeout guard**, allowing a hung upstream socket to stall the runner until Win32 `PT42M` kills it. |
| **R3-08** | **P1** | `web/lib/vendor-sync-runner/mcp-transport.ts` L253–262 | **Over-Broad Cooldown Regex False Positives**: `/\b(?:HTTP\s*)?(?:429|403|500|502|503|504|52\d|530)\b/i` (`L261`) matches bare numbers in non-HTTP errors (e.g., Zod limits `<= 500`, distances `500m`, port numbers), falsely tripping 60-minute anti-ban cooldowns. |
| **R3-09** | **P1** | `web/lib/vendor-sync-runner/delta-ingestor.ts` L42–73, L202–207, L418 | **Silent `hotelOptions` Truncation AFTER Hashing**: `fitPackageToChunkBudget` binary-search truncates `hotelOptions` > 2.0 MB with zero log/warning, while `computeVendorDelta` (`L203`) hashed the **untruncated** object. DB permanently misses tail options and subsequent cycles skip re-pushing. |
| **R3-10** | **P1** | `web/lib/vendor-sync-runner/delta-ingestor.ts` L480–503 | **Unchecked Chunk Byte Overflow on Catalog & Reconciliation**: `calculatorCatalog` (`L480–495`) is attached to `chunks[0]` and `reconciliation` (`L497–503`, up to 30k refs) to `chunks[lastIdx]` **without re-checking byte size**, risking HTTP `413` (`> 3.5 MB` limit at `route.ts` L14). |
| **R3-11** | **P1** | `web/lib/vendor-sync-runner/orchestrator.ts` L1065–1083, L1186–1190 | **Jinnah Multi-Cycle Sweep Starvation**: At 5 pages/cycle (`~58` pages = 12 cycles = ~9h), any 1-page `totalPages` shrinkage mid-sweep resets `nextPage = 1` and wipes `currentSweepSeenRefs`, starving Jinnah reconciliation indefinitely. |
| **R3-12** | **P1** | `web/lib/vendor-sync-runner/orchestrator.ts` L1638–1663 | **SAER Phase 2 Silent-Empty Eviction Trap**: If SAER Phase 2 returns HTTP `200` with `packages: []` and `failedFlightIds: []` (e.g., silent session-expiry HTML parsed as 0 flights), `L1640–1650` evicts all 12 requested flights from `deepCache`, `saerQueue`, and `activePackageRefs`, closing live inventory! |
| **R3-13** | **P1** | `web/scripts/vendor-sync.ts` L96–116 & `orchestrator.ts` L2392–2394, L2452–2462 | **Startup Jitter Eats Soft Deadline + No Signal Cleanup**: `38m` soft deadline is anchored **before** the `0..8m` jitter sleep (`L2393` vs `L2461`), isn't checked inside MCP calls or Jinnah page loops (`L1026`), and `vendor-sync.ts` registers no `SIGINT`/`SIGTERM` handler to release `sync.lock`. |
| **R3-14** | **P1** | `web/lib/vendor-sync-runner/orchestrator.ts` L471–528 | **UpSky `categoryTicketsCache` 4.5-Hour Ghost Ticket Retention**: `mergeUpskyCategoryTickets` appends `tabOnlyRefs` (`L519–525`) absent from fresh `masterTickets` (`groups=all`), keeping sold-out/removed tickets alive for up to 6 rotation cycles (~4.5 hours). |
| **R3-15** | **P2** | `web/lib/vendor-sync-runner/types.ts` L18–25 & `priority-queue.ts` L629–660 | **UpSky `bahrain_one_way` Phantom Rotation Slot**: Wastes 1/6 of UpSky Phase 2 cycles (`16.7%`) calling a non-existent Bahrain tab that `upsky-mcp` silently maps back to `groups=all`. |
| **R3-16** | **P2** | `web/lib/vendor-sync-runner/orchestrator.ts` L325–375 | **Unrecognized CLI Flags Silently Ignored**: `parseVendorSyncCliArgs` has no fallback `else` validation; typos like `--dryrun` or `--stageonly` silently execute a live auto-publish run! |
| **R3-17** | **P2** | `web/scripts/vendor-sync.ts` L73–88 | **Silent Revalidation Swallow in `publish-staged`**: If `--confirm-target` is omitted during live `publish-staged`, `resolveHttpSyncConfig` throws and is silently caught (`L86–88`), leaving ISR and `globalThis.__alRamlahFlightMatrixCache` stale. |
| **R3-18** | **P2** | `web/lib/vendor-sync-runner/state-store.ts` L88–95, L217–238, L240–308 | **Non-Atomic `copyFileSync` Fallback, Heavy Per-Chunk `state.json` I/O, Unbacked Caches, & Windows PID Reuse**: `copyFileSync` fallback on `EPERM`/`EBUSY` truncates in-place; `saveState` re-parses and re-writes `state.json.bak` on every chunk; `saer-deep-cache.json` and `jinnah-packages-cache.json` lack `.bak` recovery; Windows PID reuse can block sync for up to `2h`. |

---

## 2. End-to-End Execution Architecture

```mermaid
flowchart TD
    WIN["Win32 Task Scheduler (PT42M / every 45m)"] -->|"powershell -EncodedCommand"| CLI["web/scripts/vendor-sync.ts"]
    CLI -->|"parseVendorSyncCliArgs()"| ORCH["orchestrator.ts: executeVendorSyncCommand()"]
    ORCH -->|"Check enabled & 09:00-23:00 PKT"| LOCK["state-store.ts: acquireSyncLock (linkSync)"]
    LOCK -->|"--scheduled: 0..8m jitter"| MIG["migrateLegacyVendorSyncStore()"]
    MIG -->|"GET /api/admin/vendor-sync/config"| LIVE_CFG["config/route.ts (Bearer >=24 chars)"]
    LIVE_CFG -->|"Fallback {} on error!"| LOOP["Sequential Vendor Loop: upsky -> tfc -> saer -> jinnah"]
    LOOP -->|"Check cooldown.json + state.json"| MCP["mcp-transport.ts: HTTP :8788-8791 OR LocalCore import()"]
    MCP -->|"Phase 1 Summary -> Phase 2 Drip"| DELTA["delta-ingestor.ts: SHA-256 + Drop Breaker"]
    DELTA -->|"<=20 pkgs / <=2.0MB / <=250 tkts / >=2.6s"| POST["POST /api/admin/vendor-sync (3.5MB cap, 60/min RL)"]
    POST -->|"withTransaction + Advisory Lock"| DB["PostgreSQL 16 (vendor_sync_items + live tables)"]
    POST -->|"Final chunk: x-force-revalidate: 1"| REVAL["revalidateInventorySeoPaths() + local globalThis clear"]
    DELTA -->|"onChunkCommitted"| STATE["state.json + state.json.bak (atomic rename / copy fallback)"]
```

---

## 3. Line-by-Line Audit by Subsystem

### 3.1 CLI Entrypoint, Flags & Target Guards (`web/scripts/vendor-sync.ts` & `orchestrator.ts` L104–202, L307–403)

1. **Actual Supported Subcommands (`types.ts` L30–40)**:
   `status`, `run`, `bootstrap`, `pause`, `resume`, `publish-staged`, `schedule:status`, `schedule:install`, `schedule:uninstall`.
   *(Documentation drift note: `web/docs/vendors/_current-repo-sync-and-cdd-audit.md` L52 erroneously lists `once`, `enable`, `config`, `reset-cooldown`, `install-task` — none of those exist in `VENDOR_SYNC_CLI_COMMANDS`.)*
2. **Silent Flag Typo Hazard (`R3-16`, `orchestrator.ts` L325–375)**:
   The `for` loop rejects an unknown positional subcommand (`L333–335`), but has **no `else` clause for unknown `-` / `--` flags**. Passing `npm run vendor:sync -- run --manual --dryrun` or `--stageonly` silently ignores the typo and executes a live auto-publishing run.
3. **Missing Value Check on Pair Flags (`orchestrator.ts` L354–374)**:
   Flags like `--vendor`, `--max-cycles`, `--confirm-env`, `--confirm-target` consume `argv[i + 1]` unconditionally (`i += 1`) without checking whether `argv[i + 1]` is missing or is another flag (`--dry-run`).
4. **Target Host Safety (`orchestrator.ts` L104–202)**:
   `assertLocalOrConfirmedSyncUrl` (`L104–126`) reliably blocks non-local targets unless `--confirm-target=<hostname>` or `ALRAMLAH_SYNC_CONFIRMED_HOST=<hostname>` matches.
   - **Precedence Trap (`L160–184`)**: `resolveHttpSyncConfig` loads `.env.local` and `.env` from `web/` AND `.env` from all 4 `~/.<vendor>-mcp/.env` directories. For `explicitUrl` (`L177–184`), `upskyEnv.ALRAMLAH_SYNC_URL` takes precedence over `web/.env.local`'s `NEXT_PUBLIC_APP_URL` — an old production URL left inside `~/.upsky-mcp/.env` silently hijacks `syncUrl` even when testing locally!
5. **`publish-staged` Silent Revalidation Swallow (`R3-17`, `web/scripts/vendor-sync.ts` L73–88)**:
   After promoting staged rows directly in PostgreSQL (`autoPublishStagedSyncItemsTx`), `runPublishStagedCommand` tries `resolveHttpSyncConfig` + `triggerNextjsCacheRevalidation`. If `--confirm-target` was omitted against a remote host, `assertLocalOrConfirmedSyncUrl` throws and the bare `catch {}` (`L86–88`) swallows it silently, returning `revalidatedViaHttp: false` with exit code `0`.

### 3.2 Lockfile (`sync.lock`), Atomic State Store & `.bak` Recovery (`state-store.ts` L23–806)

1. **Stale-Lock Unlink TOCTOU Race (`R3-01`, `state-store.ts` L592–710)**:
   - Acquisition uses `fs.writeFileSync(tempPath)` + `fs.linkSync(tempPath, paths.lockFile)` (`L599–600`), which is atomic for creation.
   - `release()` (`L622–635`) properly verifies `current.data.lockId === lockId` before calling `fs.unlinkSync`.
   - **Defect**: Stale-lock eviction (`L683–685` and `L703–706`) calls `fs.unlinkSync(paths.lockFile)` **without verifying that `paths.lockFile` still contains the stale `lockId` (or inode) that was just inspected!** If Runner A and Runner B wake simultaneously and find a dead PID's lock:
     1. Runner A unlinks stale lock (`L705`) and links its fresh lock (`L600`).
     2. Runner B immediately executes `fs.unlinkSync(paths.lockFile)` (`L705`) — **deleting Runner A's active lock!**
     3. Runner B links its own lock (`L600`), and **both runners hit all 4 B2B portals concurrently** (double traffic, corrupted `state.json` writes).
   - **Windows `EPERM`/`EBUSY` on `linkSync` (`L603–606`)**: Only `EEXIST` continues to lock inspection; transient Windows Defender `EPERM`/`EBUSY` on `linkSync` throws immediately.
   - **Windows PID Reuse (`L548–558`, `L696–697`)**: `isProcessAlive` runs `process.kill(pid, 0)`. Because Windows aggressively recycles PIDs, a crashed runner's PID reassigned to another OS process causes `alive === true`, blocking all scheduled syncs for the full `DEFAULT_LOCK_STALE_MS = 2 hours` (`L23`).
2. **Atomic Write Fallback & Backup Consistency (`R3-18`, `state-store.ts` L77–238)**:
   - `writeJsonAtomic` (`L85–95`) falls back to `fs.copyFileSync(tmpPath, filePath)` on Windows `EPERM`/`EBUSY`. Unlike `renameSync`, `copyFileSync` truncates and streams bytes in-place — a process kill or disk error mid-copy corrupts `state.json`.
   - `loadOrInitState` (`L165–215`) is well-hardened: restores from `state.json.bak` if primary is missing or invalid, and archives non-empty corrupt primary to `state.json.corrupt.<ts>` and throws (refusing to silently wipe cooldowns/hashes).
   - **Performance Amplification (`L217–238` + `delta-ingestor.ts` L800–808)**: `saveState` re-reads and Zod-validates the entire existing `state.json` (which embeds full `upskyCursor.categoryTicketsCache` ticket arrays + thousands of hashes) to write `state.json.bak` on **every chunk commit** (`onChunkCommitted`).
   - **Unprotected Cache Files (`L240–308`)**: `saer-deep-cache.json` and `jinnah-packages-cache.json` have **no `.bak` backup** and silently return `{}` on JSON parse error (`L260`, `L296`), triggering expensive full re-hydration.
   - **Secret Scrubbing Gap (`L715–736`)**: `scrubRunnerSecrets` only loads `VENDOR_SYNC_TOKEN` and `ALRAMLAH_SYNC_TOKEN` from `process.env` (`L757–758`), NOT the token resolved from `.env.local` / `~/.<vendor>-mcp/.env` by `resolveHttpSyncConfig` (`orchestrator.ts` L160–175), because `new RotatingRunnerLogger(paths)` is instantiated at `orchestrator.ts` L2244 **before** `resolveHttpSyncConfig` runs at `L2529`!

### 3.3 Windows Task Scheduler & Soft Deadline Budget (`scheduler-win32.ts` & `orchestrator.ts` L70–74, L2392–2495)

1. **Task Configuration (`scheduler-win32.ts` L4–5, L128–181)**:
   - Task name: `AlRamlah-VendorDripSync`, interval `45m`, duration `3650d`, `ExecutionTimeLimit = 42m` (`PT42M`), `-MultipleInstances IgnoreNew`, `-WindowStyle Hidden`, `-ExecutionPolicy Bypass`.
   - Encodes `& '<nodeExe>' '<tsxCli>' '<syncScript>' 'run' '--scheduled' ['--confirm-target=<host>']` as UTF-16LE Base64 (`-EncodedCommand`).
   - **Brittle Absolute Paths (`L133–136`)**: Captures `process.execPath` and `node_modules/tsx/dist/cli.mjs` at install time; upgrading Node (e.g., nvm switch) silently breaks the scheduled task.
   - **Missing `--confirm-target` Persistence**: If installed without `--confirm-target` and without `ALRAMLAH_SYNC_CONFIRMED_HOST` in the environment, scheduled runs against a non-local target will throw on every 45m trigger.
2. **Deadline Accounting & Signal Gaps (`R3-13`)**:
   - `runDeadlineAtMs = initialNow.getTime() + 38 * 60 * 1000` (`orchestrator.ts` L2392–2394) is computed **before** the `0..480s` (`0..8m`) startup jitter (`L2452–2462`), shrinking worst-case run time to `30m`.
   - `runDeadlineAtMs` is checked only **before starting a vendor** (`L2643`), **before a bootstrap wave** (`L2755`), and **before sending chunk `i > 0`** (`delta-ingestor.ts` L670–672). It is **NOT checked** inside Jinnah's 5-page Phase 2 loop (`L1026`), UpSky's category-tab loop (`L1881`), or any `300s` MCP call!
   - `web/scripts/vendor-sync.ts` installs **zero `SIGINT`/`SIGTERM` handlers**; if Task Scheduler terminates the process at `PT42M`, `finally { lockHandle.release() }` is bypassed, leaving `sync.lock` on disk (and if PID is reused, blocking for 2h).

### 3.4 Live HTTPS Config Fetch (`GET /api/admin/vendor-sync/config`, `orchestrator.ts` L210–272, L2535–2619)

1. **Endpoint Implementation (`web/app/api/admin/vendor-sync/config/route.ts`)**:
   - Auth: Constant-time `Bearer VENDOR_SYNC_TOKEN` (`>= 24` chars) or Better Auth `super_admin` session; failed auth rate-limited `15/60s` per IP; authorized requests rate-limited `60/60s`.
   - Returns all non-`manual` rows from `suppliers` (`vendor`, `commissionDeductionPkr`, `umrahMarkup*`, `ticketMarkup*`, `autoUpdatePublishedOnSync`, `isActive`).
2. **Fail-Open Fallback Defect (`R3-06`, `orchestrator.ts` L2545–2595, L2611–2618)**:
   - On any network/HTTP error from `/api/admin/vendor-sync/config`, `orchestrator.ts` logs `config.live_fetch_failed` and continues with `liveVendorConfigs = {}`.
   - Consequence 1: Any vendor disabled in `/admin/studio` (`suppliers.isActive = false`, e.g., paused SAER or a troubled vendor) passes `liveVendorConfigs[candidate]?.isActive === false` as `false` and **gets scraped and synced anyway** unless also duplicated in local `config.json.disabledVendors`!
   - Consequence 2: `commissionPkr` silently falls back to `DEFAULT_UPSKY_COMMISSION_DEDUCTION_PKR = 22_000` (`L2614`), potentially conflicting with Studio's configured commission and causing `upsky-mcp` to compute wrong net prices before ingestion!
   - Consequence 3: Only `upsky` and `jinnah` commissions are extracted (`L2611–2618`); `saer` and `tfc` (and any future 5th vendor like Rahimia) cannot receive live commission overrides from `orchestrator.ts`.

### 3.5 Phase 1 vs Phase 2 Orchestration & `priority-queue.ts` Audit

| Vendor | Phase 1 (Summary) | Phase 2 (Drip) | Audited Defects |
| :--- | :--- | :--- | :--- |
| **UpSky** (`orchestrator.ts` L1817–2057) | 2 sequential RPCs (`packages tab:"both"`, then `tickets category:"all"`) | `1–2` rotated ticket tabs (`upskyTabsPerCycle`) + `fetchUpskyHotelRates` (TTL `12h`) | **R3-02 (P0)**: `lastHotelRatesAtIso` only updates when `extraHotels.length > 0` (`L1922–1931`), so empty UpSky hotel pages are polled **every 45m forever**!<br>**R3-15 (P2)**: `bahrain_one_way` (`types.ts` L24) doesn't exist upstream, wasting 1/6 cycles on redundant `groups=all`.<br>**R3-14 (P1)**: `mergeUpskyCategoryTickets` (`L519–525`) re-injects stale `tabOnlyRefs` cached up to 6 cycles (~4.5h) ago even after disappearance from `groups=all`.<br>**Minor**: `fetchUpskySummary` (`mcp-transport.ts` L703–748) does NOT call `filterPayloadDepartureDates`, allowing expired V2 tickets (`fixid=3769`) into ingestion. |
| **TFC Tours** (`orchestrator.ts` L2059–2225) | 1 RPC (`export_alramlah`: all pkgs + all tickets) | `fetchTfcCalculatorCatalog` every `6h` (`tfcCatalogTtlHours`) | Decoupled Phase 1 reconciliation from Phase 2 catalog failure (`E-040`, `L2138`) — well designed.<br>**Gap**: `fetchTfcSummary` (`mcp-transport.ts` L805) filters `packages` departure dates, **NOT `tickets`** (`filterPayloadDepartureDates` L296–308 ignores `payload.tickets`!). Also if Phase 2 catalog succeeds on a dry run or deadline abort, `lastCalculatorCatalogAtIso` is properly NOT advanced (`L2198`). |
| **SAER** (`orchestrator.ts` L1416–1815, `priority-queue.ts` L294–621) | 1 RPC (`expandAllRows: false`) + `computeSaerPriceFingerprint` (seat-free) + in-place seat patching | Expand up to `saerFlightsPerCycle` (default `12`, hard max `15`): `changed_price` > `0_30d` > `31_60d` > `61d_plus` > `stale_refresh` (`6h`/`24h`) | **R3-12 (P1)**: `evictedFlightIds` (`L1638–1650`) evicts any requested flight missing from Phase 2 when `failedFlightSet.size === 0`. If Phase 2 hits a silent session-expiry HTML returning `0` packages and `failedFlightIds: []`, all 12 flights are deleted from `deepCache`, `saerQueue`, and `activePackageRefs`, causing reconciliation to close live flights!<br>**Subtle**: When `changed_price` count exceeds `12` (`L1520–1524`), unexpanded flights with `>3` cached options are skipped from `workingPackages` (kept in `activePackageRefs`) — safe against 3-row regression, but prices stay stale until next cycle. |
| **Jinnah** (`orchestrator.ts` L859–1318, `priority-queue.ts` L682–1012) | 1 RPC (`groups_snapshot`: `/groups` + `/hotels`) | Cursor-persisted `packages_page` (`pageSize=60`, `5` pages/cycle, max `8`) | **R3-11 (P1)**: Full sweep takes `~58 / 5 = 12` cycles (~9h). Any `pageTotalPages < prevTotalPages` (`L1065–1083`) wipes `currentSweepSeenRefs` & `seenOptionRefsByGroup` and resets `nextPage = 1`! Because Jinnah's live catalog fluctuates daily across page 58 boundaries, Jinnah can **loop forever without ever completing reconciliation**!<br>**Subtle**: Phase 1 `/groups` only sees `105/205` groups (hiding `100` groups); `phase1SeatsAuthoritative` (`priority-queue.ts` L745–749) protects Phase 1 seats, while package-only groups have 2-sweep miss grace (`L1156–1162`). |

### 3.6 MCP Transport Layer (`mcp-transport.ts` L1–867)

1. **Architecture Clarification (HTTP Coordinator vs In-Process `LocalCore` — NOT Stdio Spawning)**:
   `invokeMcpEndpoint` (`L465–569`) NEVER spawns a stdio MCP subprocess. Instead:
   - Step 1: Probes `http://127.0.0.1:<port>/api/health` (`8788` UpSky, `8789` SAER, `8790` TFC, `8791` Jinnah) with `1,500 ms` timeout (`L477–491`).
   - Step 2: If alive AND `~/.<vendor>-mcp/token` exists, sends HTTP `POST /api/<method>` with `x-<vendor>-token` and `AbortSignal.timeout(300_000)` (`L493–561`).
   - Step 3: Otherwise, dynamically imports `pathToFileURL(<mcpDir>/dist/core.js)` and instantiates `new mod.LocalCore(port)` **in-process** (`L446–463`, `L563–568`).
2. **Critical Transport Failure Modes**:
   - **Zero Timeout on `LocalCore` (`R3-07`, `L563–568`)**: `fn.call(core, args)` has no `AbortSignal` or `Promise.race` timeout. A stalled upstream socket or infinite pagination loop hangs the runner indefinitely.
   - **Stderr / Console Leakage & Resource Leaks**: Because `LocalCore` executes in the same Node process, any `console.log`/`console.error` or unhandled Playwright/HTTP handles bypass `RotatingRunnerLogger`'s PII/secret scrubber (`state-store.ts` L781–806) and leak directly to stdout/stderr or keep the Node event loop alive after `executeVendorSyncCommand` returns.
   - **False-Positive Anti-Ban Regex (`R3-08`, `L253–275`)**: `detectAntiBanOrChallengeError` tests `/\b(?:HTTP\s*)?(?:429|403|500|502|503|504|52\d|530)\b/i` against the entire error string (`L261`). Any Zod validation failure mentioning `500` (e.g., `max 500`, `distance 500`, `500_000_000`) or TFC `:id` `500 CastError` triggers a **60-minute anti-ban cooldown**!
   - **HTTP 200 Non-JSON Coordinator Response (`L508–560`)**: If a port conflict or proxy returns `200 OK` with HTML/plain text, `rpcJson` remains `null` (`L509–519`), returning `null` into `unwrapExportPayload` (`L288–294`) and failing with a cryptic Zod error instead of a clear transport error.

### 3.7 SHA-256 Delta Engine, Chunking, Pacing & Ingestion API (`delta-ingestor.ts` & `route.ts`)

1. **Canonical Hashing (`delta-ingestor.ts` L75–98, L200–257)**:
   - `canonicalJsonStringify` recursively sorts object keys and omits `undefined` values — deterministic and clean.
   - **Gap**: `hashCanonicalItem(pkg)` runs on the **untruncated** package **before** `fitPackageToChunkBudget` (`L203` vs `L418`), AND `committedHashes` ignores `autoPublish` mode (`R3-05`, `R3-09`).
   - **State Desync vs DB**: There is no server-side ETag/version check or CLI `--force-push` / `--reset-hashes` command. If PostgreSQL is restored from backup, a row is deleted in Studio, or supplier markup/commission changes, `state.json` hashes still match upstream JSON → **0 HTTP POSTs sent forever** until the vendor mutates the item.
2. **Exact-String Drop-Ratio Breaker Bug (`R3-03`, `delta-ingestor.ts` L156–188)**:
   ```ts
   const signature = `${params.prevCount}->${params.currCount}`
   const prevEntry = params.prevConfirmations[params.category]
   const nextCount = prevEntry && prevEntry.signature === signature ? prevEntry.count + 1 : 1
   ```
   - Trigger condition: `prevCount >= 10 && currCount < prevCount * 0.5`.
   - Because `prevCount` comes from `Object.keys(prevPackages).length` (`L282`) — which only shrinks AFTER reconciliation succeeds (`L781–789`) — if seasonal inventory legitimately drops `100 -> 38`, then next cycle `100 -> 37`, then `100 -> 36`, `signature` changes every single run and `nextCount` is stuck at `1/2` permanently!
   - Conversely, when `prevCount < 10` (`L167`), a `9 -> 0` outage bypasses the breaker completely on scan #1.
3. **Chunk Size & Body Limit Mismatches (`R3-09`, `R3-10`, `delta-ingestor.ts` L15–19, L414–506; `route.ts` L14)**:
   - Package chunks target `<= 20` packages and `<= 2.0 MB` (`MAX_PACKAGE_CHUNK_BYTES`).
   - `fitPackageToChunkBudget` (`L42–73`) silently drops tail `hotelOptions` via binary search if a single flight exceeds `2.0 MB` (zero warning logged).
   - `chunks[0]` gets `calculatorCatalog` bolted on AFTER byte-budgeting (`L480–495`), and `chunks[lastIdx]` gets `reconciliation` (`activePackageRefs` + `activeTicketRefs`) bolted on AFTER byte-budgeting (`L497–503`). Neither re-verifies against `route.ts`'s `MAX_VENDOR_SYNC_BODY_BYTES = 3.5 MB` (`L14`), risking HTTP `413`.
   - Ticket chunks (`L446–456`) cap count at `250` with no byte check.
4. **Pacing, Rate Limits & Vercel Timeout (`R3-04`, `delta-ingestor.ts` L697–752; `route.ts` L12, L192–214)**:
   - Pacing: `chunkDelayMs` clamped to `[2500, 60000]` ms (default `2600ms` = `~23 req/min`), safely beneath `route.ts`'s PostgreSQL rate limit (`max: 60, windowSec: 60` per `${actorId ?? "bearer"}:${vendor}`, `L192–199`). *(Note: `_current-repo-sync-and-cdd-audit.md` L43/66 inaccurately cites `30 req/min`; actual code is `60 req/min`.)*
   - **Vercel Serverless Timeout Hazard (`R3-04`)**: `route.ts` lacks `export const maxDuration = 60` (or higher on Pro), while `web/vercel.json` only sets `{ "regions": ["sin1"] }`. A 20-package chunk running canonical hotel matching + `FOR UPDATE` locks + bulk `VALUES` updates + reconciliation can exceed default serverless execution limits (`504`), whereas `delta-ingestor.ts` waits `120s` (`L719`).
   - **Partial Push Failure Recovery (`delta-ingestor.ts` L666–809)**:
     - Non-final chunks send `x-skip-revalidate: 1`; final chunk sends `x-force-revalidate: 1` when `chunks.length > 1` or `forceRevalidate` is true.
     - If chunk `k+1` fails, `DeltaIngestionError` carries `needsRevalidation = sentSkippedRevalidate`, and `orchestrator.ts` persists `state.vendors[v].needsRevalidation = true` so the next run triggers a revalidation-only empty POST even if 0 items changed (`L595`, `L467`) — **solid design**.
     - **Minor gap**: On `DeltaIngestionError`, `orchestrator.ts` does NOT persist `nextConsecutiveDropConfirmations`, and if `chunk 1` times out (`504`) *after* PostgreSQL committed, chunk 1 is safely re-sent idempotently on the next run.

---

## 4. Complete Failure-Mode Matrix

| Failure Scenario | What Currently Happens | Data / Operational Impact |
| :--- | :--- | :--- |
| **Partial push failure (chunk 3/6 returns HTTP 500/504)** | Chunks 1–2 hashes saved via `onChunkCommitted`; chunk 3 throws `DeltaIngestionError`; `needsRevalidation = true` saved; reconciliation skipped. | Safe idempotent retry on next cycle; chunks 1–2 remain un-revalidated on storefront until next cycle (up to 45m). |
| **Mid-run Win32 `PT42M` kill** | Process terminated; `finally { lockHandle.release() }` bypassed; `sync.lock` left on disk. | If PID not reused, next run recovers lock (`!alive`). If Windows reuses PID, sync halts for up to 2 hours (`R3-01`/`R3-18`). |
| **Two runners wake on stale lock** | Both see stale lock; Runner B unlinks Runner A's new lock (`L705`) and starts concurrently. | Concurrent scraping of vendor portals + racing `state.json` writes (`R3-01`). |
| **`POST /api/admin/vendor-sync` hits Vercel timeout (`504`)** | Runner waits up to `120s` or receives `504` HTML; `res.json().catch(() => ({}))` yields `{}`; throws `DeltaIngestionError`. | If PG rolled back, retries next cycle; if PG committed, next cycle re-ingests idempotently. Missing `maxDuration` makes this frequent on big chunks (`R3-04`). |
| **`GET /api/admin/vendor-sync/config` 500/timeout** | Runner logs warning, sets `liveVendorConfigs = {}`, proceeds with local defaults. | **Disabled DB vendors are scraped & published**, and UpSky commission silently reverts to `22,000` (`R3-06`). |
| **`--stage-only` followed by live `run`** | `--stage-only` commits SHA-256 hashes (`L758–779`); subsequent live `run` computes `hasAnyChange = false` (`0` POSTs). | Staged items never auto-publish until upstream changes or `state.json` is manually edited (`R3-05`). |
| **DB restored from backup / Studio manual delete** | `state.json` retains old `itemHashes`; `computeVendorDelta` skips unchanged items (`0` POSTs). | Permanent drift between local `state.json` and PostgreSQL; no `--force-full-push` / `--reset-hashes` CLI flag exists. |
| **Seasonal `>50%` drop with 1-item fluctuation** | `100->35` (`1/2`), next cycle `100->34` (`1/2`) — `signature` mismatch resets streak forever. | Vanished packages stay open/bookable on `/umrah-packages` indefinitely (`R3-03`). |

---

## 5. Prioritized Remediation Recommendations

1. **Fix Stale-Lock Unlink Race (`state-store.ts`)**: Before unlinking a stale `sync.lock`, compare the lockfile's `lockId` (or rename `sync.lock` to `sync.lock.stale.<uuid>` before unlinking) and record process start time alongside PID. Register `SIGINT`/`SIGTERM` handlers in `vendor-sync.ts`.
2. **Fix `evaluateDropBreaker` (`delta-ingestor.ts`)**: Track consecutive `< 50%` drops via a boolean band (e.g., `currCount < prevCount * 0.5`) rather than exact `${prevCount}->${currCount}` string equality, and enforce a minimum drop guard even when `prevCount` is `3..9` and `currCount === 0`.
3. **Fix UpSky Hotel-Rate Infinite Polling & Phantom Bahrain Tab (`orchestrator.ts`, `types.ts`)**: Stamp `state.upskyCursor.lastHotelRatesAtIso = nowIso` on every **successful** `fetchUpskyHotelRates` HTTP call regardless of `extraHotels.length > 0`; remove `"bahrain_one_way"` from `UPSKY_TICKET_ROTATION_CATEGORIES`; drop stale `tabOnlyRefs` absent from healthy `masterTickets`.
4. **Add `export const maxDuration = 60` (or `120`) to `web/app/api/admin/vendor-sync/route.ts`** and enforce `3.5 MB` budget checks AFTER attaching `calculatorCatalog` and `reconciliation` in `buildSyncPayloadChunks` (plus log & mark truncation in `fitPackageToChunkBudget`, hashing post-fit or splitting large single flights).
5. **Fix `--stage-only` Hash Namespace (`delta-ingestor.ts`)**: Either skip committing `itemHashes` when `autoPublish === false` or include `autoPublish` in the hash envelope, and add a `--reset-hashes` / `--force-push` CLI flag (plus fail-fast on unknown CLI flags!).
6. **Fail-Closed on `/api/admin/vendor-sync/config` Failure (`orchestrator.ts`)**: On scheduled runs, refuse to fall back to `{}` when live supplier `isActive` / `commissionDeductionPkr` cannot be fetched (or cache last-known-good live config in `state.json`).
7. **Wrap `LocalCore` Fallback with `Promise.race` Timeout & Narrow Anti-Ban Regex (`mcp-transport.ts`)**: Enforce `rpcTimeoutMs` on in-process `LocalCore` calls and require `HTTP` / `status` prefix before matching `403`/`429`/`500`–`530` in error text.
8. **Harden Jinnah Sweep & SAER Phase 2 Eviction (`orchestrator.ts`)**: For Jinnah, tolerate `totalPages` shrinking by `<= 2` pages without wiping `currentSweepSeenRefs` (just clamp loop end to `pageTotalPages`); for SAER Phase 2, refuse to evict all requested flights when `deepPkgs.length === 0 && selectedFlightIds.length >= 2`.
