# Canonical Anti-Burst Drip Vendor Sync Runner (`vendor-sync-runner`)

## Overview

OS-agnostic single-runner orchestration library behind [vendor-sync.ts](../../scripts/vendor-sync.ts) (`CONST-SYNC-01`, `OD-13`). Runs anti-burst two-phase drip ingestion across all 12 canonical Zero-Chrome Pure-HTTP vendors registered in [vendor-registry.ts](../domain/vendor-registry.ts) (`upsky`, `travelnetwork`, `rahimia`, `skypass`, `kpt`, `jinnah`, `saer`, `tfc`, `alhaider`, `alsaboor`, `mct`, `amaarshoaib` on `:8788–:8799`, `usesCdp: false`), paused by default and governed live by `GET /api/admin/vendor-sync/config`.

## Key files

| File | Owns |
|---|---|
| [types.ts](./types.ts) | 12-vendor `RUNNER_VENDOR_KEYS`, `VendorFailureKind` union, `state.json` + `sync.lock` Zod schemas, `RunnerScheduleStatus` |
| [scheduler.ts](./scheduler.ts) & [scheduler-win32.ts](./scheduler-win32.ts) | OS-pluggable scheduler (`win32` Task Scheduler, `linux` systemd user timer, `manual`/container mode via `ALRAMLAH_SYNC_SCHEDULER_MODE`) |
| [state-store.ts](./state-store.ts) | Atomic `state.json` + `.bak` recovery, `sync.lock` (`hostname` + `heartbeatAtMs` renewal, `15m` silent-heartbeat stale TTL), `scrubRunnerSecrets` |
| [mcp-transport.ts](./mcp-transport.ts) | Registry-driven 12-vendor Pure-HTTP endpoint config (`:8788–:8799`, `*_MCP_DIR`/`*_MCP_HOME`/`ALRAMLAH_MCP_ROOT`), envelope-first `v2`/`v2.1` unwrapping, `classifyVendorError()` |
| [delta-ingestor.ts](./delta-ingestor.ts) | Mode-prefixed SHA-256 hashes (`pub:`/`stg:`), `65s` chunk POSTs, independent per-vertical reconciliation, `quarantinedRefs[]` hash skip, `/revalidate` recovery |
| [priority-queue.ts](./priority-queue.ts) | PKT clock window checks, SAER deep-expansion (`<= 10`/RPC) + 12h land/hotel cursors, UpSky/TFC/Jinnah/KPT secondary cursors |
| [orchestrator.ts](./orchestrator.ts) | CLI execution, `3m` startup jitter, `34m` post-jitter deadline, `cadenceMinutes` + `roundRobinCursor` fairness, telemetry posting |

## Commands (run inside `web/`)

```bash
npm run vendor:sync -- status                    # Read-only status, cooldowns, SAER/Jinnah cursors
npm run vendor:sync -- run --manual --dry-run    # Safe one-off dry run (0 HTTP writes)
npm run vendor:sync -- schedule:status           # Inspect win32 / systemd / manual schedule state
```

## Conventions

- **Schedule Budget & Fairness (`Spec 0068`, `AC-4`)**: Cap startup jitter at `3m` (`180_000ms`), compute the `34m` soft deadline **after** jitter, pass remaining `deadlineAtMs` into MCP RPC timeouts, honor `syncSettings.cadenceMinutes`, rotate scheduled order via persisted `state.roundRobinCursor`, and fail-closed whenever live `/config` reports `isActive !== true`.
- **Heartbeat-Renewed `sync.lock`**: Renew `heartbeatAtMs` (and `utimesSync`) per RPC and per chunk so long `bootstrap` / `--manual` runs (`>50m`) are never stolen; reclaim only on `>=15m` silent heartbeat or dead same-host non-PID-1 process.
- **Mode-Prefixed Hashes & Header Governance**: Store `"pub:sha256:<hex>"` vs `"stg:sha256:<hex>"` per vertical from live `autoPublishPackages`/`autoPublishTickets` (or CLI `--stage-only`) so staged feeds delta-skip cleanly and auto-invalidate on publish-mode flips. Omit `x-auto-publish*` headers on normal runs so DB `suppliers.auto_publish_{packages,tickets}` govern; send `"x-auto-publish-packages": "0"` and `"x-auto-publish-tickets": "0"` only on explicit `--stage-only`.
- **Independent Per-Vertical Reconciliation**: Evaluate `packageScanHealthy` and `ticketScanHealthy` independently (`count > 0 || explicitEmpty*Scope`); never auto-wipe on `0` items without explicit empty scope or `--force-reconcile`, and never commit hashes for server-returned `quarantinedRefs[]`.
- **Structured Failure State Machine**: Classify into `auth_expired` (`0` retries, no `60m` ban), `totp_required` (`60m` cooldown), `waf_cooldown` (`Math.max(3600s, Retry-After + 120s)`), `transient_reload` (SAER `:59..:03` `502` -> `4m` deferral), `rpc_timeout` (no false WAF ban), `partial_chunk_failure` (preserving partial telemetry), and `discount_canary`.

## Gotchas

- **100% Zero-Chrome Pure-HTTP Fleet (`D-12`, `Spec 0080`, `Spec 0081`, `Spec 0086`)**: All 12 canonical vendor MCPs (`:8788–:8799`) run with `usesCdp: false`; `invokeMcpEndpoint` refuses in-process `LocalCore` fallback for any CDP-flagged vendor during `--scheduled` runs.
- **Per-Row Quarantine Preservation**: Never add whole-payload strict Zod validation to `unwrapExportPayload` — envelope-level `vendorSyncEnvelopeSchema` + per-row `safeParse` passthrough ensures malformed rows reach server-side quarantine.
- **Zero Hardcoded Win32 Coupling**: Never import `./scheduler-win32` directly in `orchestrator.ts` or `index.ts`; route through [scheduler.ts](./scheduler.ts).

## Related docs

- [CONSTITUTION.md](../../docs/CONSTITUTION.md) (`CONST-SYNC-01`..`03`, `OD-13`)
- [Spec 0068 — Multi-Vendor Sync Foundation, Dedup Resilience & MCP v2.1](../../docs/specs/0068-multi-vendor-sync-foundation-dedup-resilience-and-mcp-v2-1/index.md)
