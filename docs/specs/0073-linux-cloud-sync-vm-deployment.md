# 0073. Linux Cloud Sync VM Deployment

**Date**: 2026-12-23
**Status**: Accepted (Implemented)
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #98 (Slice 94)
**Constitutional Invariants**: `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SEC-05`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03` (`OD-13`)
**Owned Paths (Touch Boundary)**:
- `web/docs/specs/0073-linux-cloud-sync-vm-deployment.md` (this specification)
- `web/ops/linux-sync-vm/**` (Ubuntu 24.04 LTS `systemd` user units, `.env.example` templates, provisioning, healthcheck, and backup/restore scripts, README)
- `web/docs/audit/runbooks/RB-14-linux-cloud-sync-vm-ops.md` (operational cutover, SSH session/TOTP/CDP refresh, and disaster recovery runbook)
- `web/tests/unit/spec-0073-linux-sync-vm.test.ts` (executable unit test suite locking `AC-1`..`AC-7`)
- Shared rollups reconciled sequentially: `web/docs/scope/scope.md`, `web/docs/INDEX.md`
**UI Surface Mode**: None (infrastructure and operations slice; remote pause, resume, cadence, and 9 alert badges already operate in `/admin/studio` per Specs 0067 and 0068)

---

## Summary

This specification moves Al Ramlah Travels' automated multi vendor inventory sync off a personal Windows laptop onto a dedicated small Linux cloud virtual machine with a static IPv4 address and persistent attached storage. It deploys the single canonical vendor sync runner alongside all seven localhost vendor coordinators as lingering systemd user services while isolating Chromium debugging browsers strictly to UpSky and TFC Tours. Every scheduled run obeys live pause, resume, cadence, and per vendor settings from Admin Studio over HTTPS, stays inside agency hours from 09:00 to 23:00 Pakistan time, and protects portal credentials in restricted environment files outside Git. Done means all deployment manifests, scripts, operational runbook procedures, unit verification tests, and repository governance gates pass with zero duplicate sync scripts and zero exposed secrets.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Super Admin, I want all seven vendor sync coordinators and the canonical `npm run vendor:sync` runner to operate reliably on a dedicated static-IPv4 Linux cloud VM so storefront Umrah packages and Group Tickets stay fresh during `09:00`–`23:00` PKT without keeping a Windows laptop powered on.
- As a Super Admin, I want to pause, resume, adjust cadence, toggle individual suppliers, and inspect alerts remotely from `/admin/studio` (fail-closed on any config failure) without SSHing into the VM for day-to-day operations.
- As an Operations Engineer, I want clean SSH-tunneled session refresh flows for UpSky/TFC Cloudflare CDP sessions and KPT 24-hour TOTP logins, encrypted nightly state backups on a persistent attached disk, and a strict Windows laptop decommission checklist so dual-runner split-brain and vendor WAF bans cannot occur.

**Acceptance criteria**:
- **AC-1 (Complete Manifest Inventory & Single Canonical Runner — `CONST-SYNC-01`)**:
  - `web/ops/linux-sync-vm/` shall ship the complete 26-file Ubuntu 24.04 LTS deployment pack (`README.md`, 14 `systemd/` user units, 8 `env/*.env.example` templates, and 3 `scripts/*.sh` ops scripts) with zero duplicate vendor sync runner scripts anywhere in `scripts/`, `web/scripts/`, or `web/ops/linux-sync-vm/scripts/`.
  - `web/ops/linux-sync-vm/systemd/alramlah-vendor-sync.service` shall run `Type=oneshot` inside `WorkingDirectory=/opt/alramlah/al-ramlah-travels/web` with `EnvironmentFile=/etc/alramlah/env/vendor-sync.env`, `Environment=ALRAMLAH_SYNC_SCHEDULER_MODE=systemd`, `ExecStart=/usr/bin/env npm run vendor:sync -- run --scheduled --confirm-target=${ALRAMLAH_SYNC_CONFIRMED_HOST}`, `TimeoutStartSec=2520`, `After=network-online.target alramlah-mcp-coordinators.target`, `NoNewPrivileges=yes`, `UMask=0077`, `MemoryHigh=512M`, `MemoryMax=768M`, and `CPUQuota=100%`.
- **AC-2 (Systemd User Timer & `scheduler.ts` Constant Parity — `CONST-SYNC-03`)**:
  - `web/ops/linux-sync-vm/systemd/alramlah-vendor-sync.timer` shall match `SYSTEMD_SYNC_SERVICE_NAME` (`alramlah-vendor-sync.service`), `SYSTEMD_SYNC_TIMER_NAME` (`alramlah-vendor-sync.timer`), and `SYSTEMD_SYNC_INTERVAL_MINUTES` (`45`) from `web/lib/vendor-sync-runner/scheduler.ts` verbatim (`OnBootSec=2min`, `OnUnitActiveSec=45min`, `Persistent=true`, `WantedBy=timers.target`), installed under `/home/alramlah/.config/systemd/user/` with `loginctl enable-linger alramlah` so `npm run vendor:sync -- schedule:status` inspects timer status natively while the canonical runner enforces the `09:00`–`23:00 Asia/Karachi` PKT window, `0..3m` startup jitter, and `34m` post-jitter soft deadline.
- **AC-3 (7-Vendor Loopback Coordinator Topology & Canonical Entrypoints — `CONST-SYNC-02`, `CONST-SEC-02`)**:
  - `alramlah-mcp-coordinators.target` shall pull all 7 vendor coordinator units (`upsky` `:8788`, `saer` `:8789`, `tfctours` `:8790`, `jinnah` `:8791`, `rahimia` `:8792`, `kpttravels` `:8793`, `skypass` `:8794`) matching `VENDOR_REGISTRY` and `mcp-transport.ts` 1:1.
  - Every coordinator unit shall execute its canonical non-symlinked `/usr/bin/node /opt/alramlah/<repo>/dist/index.js` entrypoint with `StandardInput=null`, bind strictly to `127.0.0.1` (zero `0.0.0.0`), run as user `alramlah` sharing `/var/lib/alramlah/mcp/<vendor>` for ephemeral `0600` disk tokens (`<HOME>/token`), explicitly set its credential/env file path (`UPSKY_MCP_CREDENTIALS_FILE`, `SAER_MCP_CREDENTIALS_FILE`, `TFC_MCP_CREDENTIALS_FILE`, `JINNAH_MCP_ENV_FILE`, `RAHIMIA_MCP_ENV_FILE`, `KPTTRAVELS_MCP_ENV_FILE`, `SKYPASS_MCP_ENV_FILE`), use the `TFC_MCP_*` prefix for TFC Tours (never `TFCTOURS_MCP_*`), and enforce systemd `MemoryHigh`/`MemoryMax`/`CPUQuota`/`TasksMax` limits.
- **AC-4 (Strict 2-Vendor Chromium/CDP Isolation — `CONST-SYNC-02`)**:
  - ONLY `upsky` (`alramlah-cdp-upsky.service`, CDP `127.0.0.1:9334`, Xvfb `:94` `-f /var/lib/alramlah/chromium/upsky/.Xauthority` `-nolisten tcp`, `/var/lib/alramlah/chromium/upsky`) and `tfctours` (`alramlah-cdp-tfctours.service`, CDP `127.0.0.1:9336`, Xvfb `:96` `-f /var/lib/alramlah/chromium/tfctours/.Xauthority` `-nolisten tcp`, `/var/lib/alramlah/chromium/tfctours`) shall have Chromium/CDP systemd units (`MemoryHigh=768M`, `MemoryMax=1200M`, `CPUQuota=100%`, `TasksMax=512`, `Restart=on-failure`, non-Snap `/usr/bin/google-chrome`).
  - The 5 pure-HTTP vendors (`saer`, `jinnah`, `rahimia`, `kpttravels`, `skypass`) shall have zero CDP systemd units, zero `CDP_PORT`/`MCP_CHROME` references, and zero browser dependencies.
- **AC-5 (Zero-Secret Manifests, Fail-Closed Confirmation & Paused-by-Default Init — `CONST-SEC-02`, `CONST-SEC-04`, `CONST-SEC-05`, `CONST-SYNC-03`)**:
  - Every file under `web/ops/linux-sync-vm/` and `web/docs/` shall contain zero real tokens, passwords, TOTP seeds, cookies, PEM keys, or hardcoded Windows user-profile paths; all sensitive values in `web/ops/linux-sync-vm/env/*.env.example` shall be blank or explicit `REPLACE_WITH_*` / `age1replace_*` placeholders, with `ALRAMLAH_SYNC_CONFIRMED_HOST=` intentionally blank (fail-closed) until operator cutover.
  - `provision-sync-vm.sh` shall initialize `/var/lib/alramlah/vendor-sync/config.json` matching `vendorSyncConfigSchema` with `"enabled": false` and `activeHoursPkt: { startHour: 9, endHour: 23 }`, and shall NEVER auto-enable `alramlah-vendor-sync.timer`.
- **AC-6 (Bash Script Hygiene, Least-Privilege Permissions, Read-Only Healthcheck & Nightly Backup/Restore — `CONST-SEC-05`, `CONST-SYNC-03`)**:
  - All 26 files under `web/ops/linux-sync-vm/` shall use Unix LF line endings (zero CRLF), and all 3 bash scripts (`provision-sync-vm.sh`, `healthcheck-sync-vm.sh`, `backup-sync-state.sh`) shall begin with `#!/usr/bin/env bash`, enforce `set -euo pipefail`, pass `bash -n`, and apply `chmod 700` / `chmod 600` (`umask 077`).
  - `provision-sync-vm.sh` shall configure `loginctl enable-linger alramlah`, `chrony` NTP, `ufw default deny incoming` (SSH only), `fail2ban`, `unattended-upgrades`, Node 22 LTS, non-Snap Google Chrome + `xvfb` + `x11vnc`, and persistent `/var/lib/alramlah` symlinks.
  - `healthcheck-sync-vm.sh` shall remain strictly read-only (never calling `vendor:sync -- run`), checking all 7 loopback `/api/health` endpoints + `0600` `token` files, both CDP `/json/version` endpoints, `ss -ltnH` loopback binding, `systemctl --user` states, `chronyc tracking` `< 5.0s` drift, disk/memory, and `npm run vendor:sync -- status` + `schedule:status`.
  - `alramlah-sync-backup.service` + `alramlah-sync-backup.timer` (`OnCalendar=*-*-* 22:15:00 UTC` = `03:15 PKT`, `RandomizedDelaySec=10min`, `Persistent=true`) + `backup-sync-state.sh` (`backup` / `restore`) shall archive durable state with `umask 077` (`0600`), excluding `*sync.lock*` and ephemeral `mcp/*/token`, supporting optional `age`/`gpg` encryption and 14-day retention pruning, and refusing live restores while `sync.lock` or the sync service is active.
- **AC-7 (Runbook `RB-14`, Remote Control Plane, Laptop Decommission & Full CDD/Governance Parity)**:
  - `web/docs/audit/runbooks/RB-14-linux-cloud-sync-vm-ops.md` shall provide verbatim SOPs matching `web/ops/linux-sync-vm/**` for provisioning, Windows laptop `schedule:uninstall` decommission, SSH-tunneled UpSky/TFC CDP/VNC refresh, KPT Mode A (`totp_seed` + `chrony`) vs Mode B (`totp_manual_24h`) login, pure-HTTP vendor triage, `/admin/studio` remote control, stale `sync.lock` / drop-breaker diagnostics, secret rotation, and disaster recovery.
  - `web/docs/scope/scope.md` (Feature #98) and `web/docs/INDEX.md` shall index Spec `0073`, `RB-14`, `web/ops/linux-sync-vm/`, and `spec-0073-linux-sync-vm.test.ts` with zero broken links, passing `npm run cdd:check` (`9/9 PASS`), `npx vitest run tests/unit/spec-0073-linux-sync-vm.test.ts` (`7/7`), `npm run typecheck`, and `npm run lint`.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Dedicated Small Static-IPv4 Ubuntu 24.04 LTS Cloud VM Running Lingering `systemd --user` Services + Persistent Attached Volume (`/var/lib/alramlah`) + Loopback-Only Coordinators.

Running native `systemd --user` services as user `alramlah` with `loginctl enable-linger alramlah` gives native compatibility with `web/lib/vendor-sync-runner/scheduler.ts`, eliminates Docker-in-Chromium `/dev/shm` and ephemeral-token bind-mount friction, enforces per-service cgroup v2 `MemoryHigh`/`MemoryMax`/`CPUQuota` isolation, and keeps all 7 coordinators + 2 CDP browsers strictly on `127.0.0.1` without altering canonical `vendor-sync` logic.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `check` (`web/.agents/skills/check/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch

No PostgreSQL or Drizzle schema changes are required in Slice 94. All remote control plane tables (`suppliers`, `vendor_sync_settings`, `vendor_sync_items`, `vendor_sync_runs`) and the `al-ramlah-vendor-sync/v2.1` contract were landed in Spec `0068` (Migration `0016`).

All VM-local durable state is segregated onto an attached ext4 block volume mounted at `/var/lib/alramlah` (`0700`, `alramlah:alramlah`) so OS upgrades or VM rebuilds preserve trusted browser cookies, delta hashes, and cooldown timers:

```text
/opt/alramlah/                              # Git code root (root disk, 0750 alramlah:alramlah)
├── al-ramlah-travels/web/                  # Canonical runner (`npm run vendor:sync`) + ops/linux-sync-vm/
├── upsky-mcp/                              # dist/index.js (:8788, CDP :9334)
├── saer-mcp/                               # dist/index.js (:8789, pure HTTP)
├── tfctours-mcp/                           # dist/index.js (:8790, CDP :9336)
├── jinnah-travels-mcp/                     # dist/index.js (:8791, pure HTTP)
├── rahimia-mcp/                            # dist/index.js (:8792, pure HTTP)
├── kpttravels-mcp/                         # dist/index.js (:8793, pure HTTP)
└── skypass-mcp/                            # dist/index.js (:8794, pure HTTP)

/var/lib/alramlah/                          # Persistent attached 20 GB SSD volume (0700 alramlah:alramlah)
├── vendor-sync/                            # ALRAMLAH_VENDOR_SYNC_DIR (symlinked from ~/.alramlah-vendor-sync)
│   ├── config.json                         # Initialized paused {"enabled": false} (CONST-SYNC-03)
│   ├── state.json & state.json.bak         # Mode-prefixed SHA-256 delta hashes, cursors, cooldowns
│   ├── saer-deep-cache.json                # SAER deep flight cache
│   ├── jinnah-packages-cache.json          # Jinnah paginated sweep cache
│   ├── sync.lock                           # Exclusive heartbeat lock (excluded from backups!)
│   └── logs/vendor-sync.jsonl              # Scrubbed rotating JSONL logs (3 × 5 MB)
├── mcp/                                    # Shared <VENDOR>_MCP_HOME dirs (symlinked from ~/.<vendor>-mcp)
│   ├── upsky/                              # token (0600), cooldown.json, cooldown.json.slot.json, chrome-profile -> ../../chromium/upsky
│   ├── saer/                               # token (0600), session.json (JWT), cooldown.json, pacing-state.json, quota.json
│   ├── tfctours/                           # token (0600), cooldown.json, cooldown.json.slot.json, chrome-profile -> ../../chromium/tfctours
│   ├── jinnah/                             # token (0600), cooldown.json, pacing-state.json
│   ├── rahimia/                            # token (0600), cooldown.json, .slot.json
│   ├── kpttravels/                         # token (0600), session.json (24h 2FA), cooldown.json, .slot.json
│   └── skypass/                            # token (0600), session.json (2h), seat-cache.json (6h), cooldown.json, .slot.json
├── chromium/                               # Persistent Google Chrome user-data-dir ONLY for 2 CDP vendors
│   ├── upsky/                              # UpSky trusted browser profile + Cloudflare/PHPSESSID cookies
│   └── tfctours/                           # TFC Tours trusted browser profile + login/CF cookies
├── exports/                                # Per-vendor diagnostic export scratch (<VENDOR>_MCP_OUTPUT)
└── backups/                                # Nightly 0600 tar.gz / encrypted archives (14-day retention)

/etc/alramlah/env/                          # Secrets directory (0700 dir, 0600 files, alramlah:alramlah, NEVER in Git)
├── vendor-sync.env
├── mcp-upsky.env
├── mcp-saer.env
├── mcp-tfctours.env
├── mcp-jinnah.env
├── mcp-rahimia.env
├── mcp-skypass.env
└── mcp-kpttravels.env
```

### VM Sizing, Cloud Provider Comparison & Static IPv4 Architecture

#### 1. Workload Resource Budget (`2 vCPU / 4 GB RAM` Minimum Recommended)

| Workload Component | Steady-State RAM | Peak RAM (Capped) | CPU Profile | Notes |
| :--- | :---: | :---: | :---: | :--- |
| Ubuntu 24.04 LTS Server minimal (`systemd`, `chrony`, `ufw`, `fail2ban`, `sshd`) | ~350 MB | ~450 MB | ~0.05–0.10 vCPU | Journald capped at `500M`; `unattended-upgrades` enabled with mid-day auto-reboot disabled |
| 5× Pure-HTTP MCP coordinators (`saer`, `jinnah`, `rahimia`, `kpttravels`, `skypass`, Node 22) | ~450 MB | ~750 MB (`MemoryMax=256M` each) | `CPUQuota=50%` each | Serialized by `concurrency = 1`; only 1 vendor parses at a time (`skypass` `20.95 MB` HTML + `kpttravels` `4.57 MB` Brotli never peak simultaneously) |
| 2× CDP-client MCP coordinators (`upsky`, `tfctours`, Node 22) | ~240 MB | ~450 MB (`MemoryMax=384M` each) | `CPUQuota=50%` each | Lightweight Playwright CDP WebSocket attach (never spawns a second Chrome instance) |
| 2× Chromium CDP instances ONLY (`upsky` `:9334` + `tfctours` `:9336`) under `Xvfb` (`:94`, `:96`) | ~900 MB | ~1,600 MB (`MemoryMax=1200M` each) | `CPUQuota=100%` each | Isolated via cgroup v2 `MemoryHigh=768M` / `MemoryMax=1200M`; ZERO Chromium for the 5 pure-HTTP vendors saves ~2.5–3.5 GB RAM |
| Canonical `vendor-sync` oneshot runner (`tsx scripts/vendor-sync.ts`) | 0 MB (idle) | ~350 MB (`MemoryMax=768M`) | `CPUQuota=100%` burst | Runs sequentially every `45m` during `09:00`–`23:00` PKT (`34m` soft work budget inside `42m` hard timeout) |
| Linux page cache + OOM headroom + 2 GB SSD swapfile (`vm.swappiness=10`) | ~400 MB | ~500 MB | — | 2 GB swapfile absorbs occasional `npm ci` / `tsc` rebuild spikes cleanly |
| **Total Sizing Baseline** | **~2.34 GB** | **~3.5–3.8 GB** | **<= 1.6 vCPU burst** | **Recommended Minimum: 2 vCPU / 4 GB RAM (`x86_64`) + 40 GB root SSD + 20 GB persistent attached volume (`/var/lib/alramlah`)** |

> [!NOTE]
> A `2 GB RAM` VM is explicitly **rejected**: two persistent headed/Xvfb Google Chrome instances plus seven Node 22 coordinators and the `tsx` runner exceed `2 GB` under normal operation, causing heavy swap thrashing and `systemd-oomd` kills of healthy coordinators.

#### 2. Static IPv4 & Geographic Region Rationale

- **Dedicated Static IPv4 Required**: B2B portals (`upsky.pk`, `groups.tfctours.com`, `b2b-kpttravels.com`, `skypass.pk` Sucuri WAF, `api.saer.pk`) tie session reputation, KPT's 24-hour `trust_device=1` 2FA cookie, and Cloudflare Turnstile trust scores to a consistent egress IPv4 address. Ephemeral NAT/cloud IPs trigger recurring 2FA kickouts and shared-IP WAF blocks. Prefer outbound IPv4 (`/etc/gai.conf` `precedence ::ffff:0:0/96 100` or `NODE_OPTIONS=--dns-result-order=ipv4first`) so every vendor consistently observes the single static IPv4.
- **Latency-Balanced Region Selection**: Al Ramlah's Next.js app and Neon PostgreSQL database are co-located in **Singapore (`sin1`)** (`Spec 0052`). Deploying the Sync VM in **Singapore** yields `< 5ms` RTT to `https://alramlahtravels.com/api/admin/vendor-sync` (eliminating chunk timeout jitter) while keeping `75–110ms` RTT to Pakistani/KSA/EU-hosted B2B portals over `TW1`/`SMW5`/`PEACE` cables. **Central Europe (Germany/Finland)** is an economical budget option (`~130–145ms` to both `sin1` and Pakistan), while **Middle East (UAE/Bahrain)** is an optional fallback only if a portal ever geo-blocks APAC IP ranges (verify each portal with one read-only `curl -I` before cutover).

#### 3. Cloud VM Tier Comparison (`2 vCPU / 4 GB RAM + Static IPv4 + 20 GB Persistent Volume`, USD/mo)

| Provider & Plan | Region | Arch & Specs | Base VM + Static IPv4 | 20 GB Block Volume | Total Est. (USD/mo) | Tradeoffs & Fit |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **Hetzner Cloud `CX22`** *(Budget Pick)* | Falkenstein / Nuremberg (`fsn1`/`nbg1`, EU) | `x86_64`, 2 vCPU, 4 GB RAM, 40 GB NVMe, 20 TB egress | ~$4.75/mo (`€3.79` + `€0.50` IPv4) | ~$1.05/mo (`€0.044/GB`) | **~$5.80/mo** | Lowest cost, native `x86_64` non-Snap Google Chrome `.deb` support, detachable volumes, clean IPv4 reputation; ~140ms to Vercel `sin1`. |
| **Hetzner Cloud `CPX21` (APAC)** *(Recommended Primary)* | Singapore (`sin`) | `x86_64`, 3 vCPU, 4 GB RAM, 80 GB NVMe, 1 TB egress | ~$11.50/mo | ~$1.20/mo | **~$12.70/mo** | Best price-to-latency fit: co-located with Vercel `sin1` (`< 5ms` ingest), extra 3rd vCPU headroom for Chrome + `tsc`, native `x86_64` Google Chrome `.deb`, low cost. |
| **DigitalOcean Basic Regular Droplet** | Singapore (`sgp1`) | `x86_64`, 2 vCPU, 4 GB RAM, 80 GB SSD, 4 TB egress | $24.00/mo (Reserved IPv4 free while attached) | $2.00/mo (`$0.10/GB`) | **$26.00/mo** | Simple console, native Reserved IPv4 re-assignment across VM rebuilds, mature Singapore network. |
| **AWS Lightsail** | Singapore (`ap-southeast-1`) | `x86_64`, 2 vCPU, 4 GB RAM, 80 GB SSD, 4 TB egress | $24.00/mo (Static IP free while attached) | $2.00/mo (`$0.10/GB`) | **$26.00/mo** | Predictable flat pricing, native snapshots and easy S3/R2 encrypted off-box backup integration. |
| **Oracle Cloud `VM.Standard.A1.Flex`** *(Conditional Alternative)* | Singapore / Dubai (`me-dubai-1`) | `ARM64`, up to 4 OCPU, 24 GB RAM, 200 GB total disk | $0/mo (Always Free; PAYG upgrade recommended) | Included | **$0/mo** *(PAYG-guarded)* | Generous specs, **but** Singapore/Dubai free capacity is frequently out of stock, un-upgraded free accounts risk idle reclamation, and `ARM64` cannot install official `amd64` `google-chrome-stable` (must switch `UPSKY_MCP_CHROME`/`TFC_MCP_CHROME` to non-Snap ARM64 Chromium). |

**Recommended Production Target**: **Hetzner Cloud Singapore (`sin`) `x86_64` 4 GB RAM** (`~$12.70/mo`) — or **DigitalOcean `sgp1` / AWS Lightsail `ap-southeast-1` `x86_64` 4 GB RAM** (`$26/mo`) — running **Ubuntu 24.04 LTS**, with a separate **20 GB attached volume** mounted at `/var/lib/alramlah`.

### Complete 7-Vendor Coordinator & CDP Topology

All 7 MCP repositories use a single entrypoint (`node /opt/alramlah/<repo>/dist/index.js`). Verified directly in `@modelcontextprotocol/sdk` (`1.30.0` / `1.32.2`), `StdioServerTransport` does not exit on stdin EOF, so `node dist/index.js` stays alive cleanly under systemd `StandardInput=null` while serving loopback HTTP, and cleans up `<HOME_DIR>/token` on `SIGINT`/`SIGTERM`.

> [!IMPORTANT]
> **Ephemeral Disk-Token Auth Contract**: None of the 7 coordinators accept a static `*_MCP_TOKEN` environment variable, and `web/lib/vendor-sync-runner/mcp-transport.ts` never reads `*_MCP_URL` or `*_MCP_TOKEN`. Each coordinator generates a fresh 48-char hex token (`randomBytes(24).toString("hex")`) on startup and writes it (`0600`) to `<HOME_DIR>/token`; `vendor-sync` reads `<mcpHomeDir>/token` from disk and sends it in the vendor's `x-*-token` header. Therefore, the sync runner and all 7 coordinators **must** execute under the same Linux user (`alramlah`) sharing identical `/var/lib/alramlah/mcp/<vendor>` home directories.

| Vendor (`key` / `runnerKey` / `adapter`) | Systemd Unit | Port & Bind | Protocol & `usesCdp` | CDP Unit & Port | State Dir (`<VENDOR>_MCP_HOME`) | Env File & File-Var (`/etc/alramlah/env/`) | Auth Header & Token File | Health Endpoint (`GET`, Loopback) | Systemd `MemoryHigh` / `MemoryMax` / `CPUQuota` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **UpSky** (`upsky` / `upsky` / `upsky_mcp`) | `alramlah-mcp-upsky.service` | `127.0.0.1:8788` | HTTP + CDP (`usesCdp: true`) | `alramlah-cdp-upsky.service` (`127.0.0.1:9334`, Xvfb `:94`) | `/var/lib/alramlah/mcp/upsky` (`UPSKY_MCP_HOME`) | `mcp-upsky.env` (`UPSKY_MCP_CREDENTIALS_FILE`) | `x-upsky-token` · `<HOME>/token` | `http://127.0.0.1:8788/api/health` (`name: "upsky-mcp"`) | `256M` / `384M` / `50%` (CDP: `768M` / `1200M` / `100%`) |
| **SAER.PK** (`saer` / `saer` / `saer_mcp`) | `alramlah-mcp-saer.service` | `127.0.0.1:8789` | Pure Direct HTTP `v2.1` (`usesCdp: false`) | **None** | `/var/lib/alramlah/mcp/saer` (`SAER_MCP_HOME`) | `mcp-saer.env` (`SAER_MCP_CREDENTIALS_FILE`) | `x-saer-token` · `<HOME>/token` | `http://127.0.0.1:8789/api/health` (`name: "saer-mcp"`, `transport: "direct_http"`) | `192M` / `256M` / `50%` |
| **TFC Tours** (`tfctours` / `tfc` / `tfc_mcp`) | `alramlah-mcp-tfctours.service` | `127.0.0.1:8790` | HTTP + CDP (`usesCdp: true`) | `alramlah-cdp-tfctours.service` (`127.0.0.1:9336`, Xvfb `:96`) | `/var/lib/alramlah/mcp/tfctours` (`TFC_MCP_HOME`) | `mcp-tfctours.env` (`TFC_MCP_CREDENTIALS_FILE`) | `x-tfc-token` · `<HOME>/token` | `http://127.0.0.1:8790/api/health` (`name: "tfctours-mcp"`) | `256M` / `384M` / `50%` (CDP: `768M` / `1200M` / `100%`) |
| **Jinnah** (`jinnah` / `jinnah` / `jinnah_mcp`) | `alramlah-mcp-jinnah.service` | `127.0.0.1:8791` | Pure HTTP GET-Only (`usesCdp: false`) | **None** | `/var/lib/alramlah/mcp/jinnah` (`JINNAH_MCP_HOME`) | `mcp-jinnah.env` (`JINNAH_MCP_ENV_FILE`) | `x-jinnah-token` · `<HOME>/token` | `http://127.0.0.1:8791/api/health` (`name: "jinnah-travels-mcp"`) | `192M` / `256M` / `50%` |
| **Rahimia** (`rahimia` / `rahimia` / `rahimia_mcp`) | `alramlah-mcp-rahimia.service` | `127.0.0.1:8792` | Pure HTTP ASP.NET (`usesCdp: false`) | **None** | `/var/lib/alramlah/mcp/rahimia` (`RAHIMIA_MCP_HOME`) | `mcp-rahimia.env` (`RAHIMIA_MCP_ENV_FILE`) | `x-rahimia-token` · `<HOME>/token` | `http://127.0.0.1:8792/api/health` (`name: "rahimia-mcp"`) | `192M` / `256M` / `50%` |
| **KPT Travels** (`kpttravels` / `kpt` / `kpt_mcp`) | `alramlah-mcp-kpttravels.service` | `127.0.0.1:8793` | Pure HTTP Dual-TOTP (`usesCdp: false`) | **None** | `/var/lib/alramlah/mcp/kpttravels` (`KPTTRAVELS_MCP_HOME`) | `mcp-kpttravels.env` (`KPTTRAVELS_MCP_ENV_FILE`) | `x-kpt-token` · `<HOME>/token` | `http://127.0.0.1:8793/api/health` (`name: "kpttravels-mcp"`) | `192M` / `256M` / `50%` |
| **SkyPass** (`skypass` / `skypass` / `skypass_mcp`) | `alramlah-mcp-skypass.service` | `127.0.0.1:8794` | Pure HTTP Laravel/Sucuri (`usesCdp: false`) | **None** | `/var/lib/alramlah/mcp/skypass` (`SKYPASS_MCP_HOME`) | `mcp-skypass.env` (`SKYPASS_MCP_ENV_FILE`) | `x-skypass-token` · `<HOME>/token` | `http://127.0.0.1:8794/api/health` (`name: "skypass-mcp"`) | `192M` / `256M` / `50%` |

*(Note: If SkyPass's `20.95 MB` Umrah HTML response ever triggers memory pressure on `alramlah-mcp-skypass.service` in production, operators may raise its user drop-in override `MemoryMax` to `512M` cleanly via `systemctl --user edit alramlah-mcp-skypass.service` without altering base manifests.)*

#### Verified Linux Portability Contracts Enforced by Manifests

1. **Canonical Non-Symlinked `ExecStart=` Paths**: `saer-mcp`, `rahimia-mcp`, and `kpttravels-mcp` guard startup via `import.meta.url === pathToFileURL(process.argv[1]).href` without `realpathSync`; every systemd service invokes `/usr/bin/node /opt/alramlah/<repo>/dist/index.js` directly (never through a symlink).
2. **UpSky & TFC File-Only Credential Loading**: `upsky-mcp/src/auth-vault.ts` and `tfctours-mcp/src/auth-vault.ts` read portal credentials exclusively from `UPSKY_MCP_CREDENTIALS_FILE` / `TFC_MCP_CREDENTIALS_FILE` (not `process.env`). Both service units explicitly export those vars pointing to `/etc/alramlah/env/mcp-upsky.env` and `/etc/alramlah/env/mcp-tfctours.env`.
3. **TFC Prefix Discipline**: Standardize on `TFC_MCP_*` (`TFC_MCP_HOME`, `TFC_MCP_PORT`, `TFC_MCP_CDP_PORT`, `TFC_MCP_CHROME`, `TFC_MCP_CREDENTIALS_FILE`) because `tfctours-mcp` reads `TFC_MCP_*` exclusively while `mcp-transport.ts` accepts both.
4. **UpSky & TFC Chrome Binary + Xvfb Display**: Both repos check `/usr/bin/google-chrome` only and launch headed Chrome. `provision-sync-vm.sh` installs official non-Snap Google Chrome `.deb` (`/usr/bin/google-chrome`) + `xvfb` + `x11vnc`, and dedicated `alramlah-cdp-upsky.service` (`xvfb-run -n 94 -f /var/lib/alramlah/chromium/upsky/.Xauthority`) and `alramlah-cdp-tfctours.service` (`xvfb-run -n 96 -f /var/lib/alramlah/chromium/tfctours/.Xauthority`) launch Chrome with `-nolisten tcp --remote-debugging-address=127.0.0.1 --remote-debugging-port={9334|9336} --user-data-dir=/var/lib/alramlah/chromium/{upsky|tfctours} --disable-dev-shm-usage` plus background-throttling disabled flags (`--disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-features=CalculateNativeWinOcclusion`), avoiding headless Cloudflare/Turnstile detection while keeping deterministic `0600` Xauthority cookies for human SSH-tunneled `x11vnc`/DevTools login.
5. **Managed Unit Preservation**: Never run `npm run vendor:sync -- schedule:install` on the managed cloud VM, because `scheduler.ts`'s `buildSystemdServiceUnit()` generates a minimal unit without `EnvironmentFile=/etc/alramlah/env/vendor-sync.env` or `After=alramlah-mcp-coordinators.target`. Install the hardened units from `web/ops/linux-sync-vm/systemd/` into `/home/alramlah/.config/systemd/user/` and use `npm run vendor:sync -- schedule:status` for read-only inspection only.

### State Transitions

1. **Systemd Boot & Coordinator Dependency Graph**:
   - Host boot (`loginctl enable-linger alramlah` + cgroup v2 delegate) -> `alramlah-mcp-coordinators.target` starts `alramlah-cdp-{upsky,tfctours}.service` first -> `alramlah-mcp-{upsky,tfctours}.service` start after their respective CDP units (`Wants=` + `After=`), while the 5 pure-HTTP coordinator services start in parallel (`Restart=on-failure`, `RestartSec=5s`, `KillSignal=SIGTERM`, `NoNewPrivileges=yes`, `UMask=0077`) -> each coordinator writes its fresh `0600` ephemeral `<HOME>/token` -> `alramlah-vendor-sync.timer` triggers `alramlah-vendor-sync.service` every `45min` (`OnBootSec=2min`, `Persistent=true`).
2. **Fail-Closed Scheduled Run State Machine (`orchestrator.ts`)**:
   - Timer fires -> check local `/var/lib/alramlah/vendor-sync/config.json` (`enabled === false` -> exit `0` `skippedReason: "paused"`, `0` HTTP calls) -> validate `VENDOR_SYNC_TOKEN.length >= 24` & `--confirm-target=${ALRAMLAH_SYNC_CONFIRMED_HOST}` (`alramlahtravels.com`; fails closed when blank!) -> fetch live `GET https://alramlahtravels.com/api/admin/vendor-sync/config` -> if HTTPS config fails -> **fail closed** (`exitCode: 1`, `0` MCP calls); if `syncSettings.globalEnabled === false` -> exit `0` `paused` -> check PKT window (`09:00`–`23:00 Asia/Karachi`) -> acquire exclusive heartbeat `sync.lock` (`15m` silent stale TTL) -> sleep `0..3m` jitter -> start `34m` soft work budget (`TimeoutStartSec=2520` = `42m` hard cap) -> rotate vendors via `roundRobinCursor`, skipping any vendor where `isActive !== true`, `cadenceMinutes` not elapsed, or cooldown active -> invoke loopback coordinator over `127.0.0.1:<port>` (refusing in-process `LocalCore` CDP fallback on `upsky`/`tfc` if coordinator is down: `COORDINATOR_OFFLINE_CDP_BLOCKED`) -> chunk-push deltas (`2.6s` spacing, `65s` timeout) -> rotate `state.json` -> `state.json.bak` -> POST run telemetry to `/api/admin/vendor-sync/runs` -> release `sync.lock`.
3. **Backup & Restore State Machine (`alramlah-sync-backup.timer`)**:
   - Daily off-peak trigger (`OnCalendar=*-*-* 22:15:00 UTC` = `03:15 PKT` with `RandomizedDelaySec=10min`, strictly inside the `23:00`–`09:00 PKT` quiet window) -> `backup-sync-state.sh backup` snapshots `/var/lib/alramlah/vendor-sync/` (excluding `*sync.lock*`), `/var/lib/alramlah/mcp/` (excluding ephemeral `mcp/*/token` files), and Chromium profile cookie/preferences metadata (excluding bloated caches) -> writes `0600` `.tar.gz` (or `.tar.gz.age` / `.tar.gz.gpg` when `ALRAMLAH_BACKUP_ENCRYPT=age|gpg`) -> prunes archives older than `14` days -> `restore <archive>` refuses to overwrite while `sync.lock` or `alramlah-vendor-sync.service` is active.

### API Surface (Remote Control Plane & Loopback Coordinator Endpoints)

| Endpoint / Command | Method / Transport | Auth Guard | Key Inputs | Key Outputs | Key Errors / Fail-Closed Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET https://alramlahtravels.com/api/admin/vendor-sync/config` | HTTPS GET | `Authorization: Bearer <VENDOR_SYNC_TOKEN>` (`>= 24` chars) | None | `{ vendors[], syncSettings: { globalEnabled, windowStartPkt, windowEndPkt, cadenceMinutes, dropBreakerRatio, dropBreakerConfirmations }, serverPktNowIso, inventoryRevision }` | Any non-200 / network error -> runner **fails closed** (`0` MCP calls) |
| `POST https://alramlahtravels.com/api/admin/vendor-sync` | HTTPS POST | `Bearer <VENDOR_SYNC_TOKEN>` | Chunked `al-ramlah-vendor-sync/v2.1` delta (`<= 2.0 MB` pkg / `<= 250` tix, `x-skip-revalidate: 1` on non-final) | `{ success, summary, quarantinedRefs[] }` | `401`/`403`/`413`/`429`/`500` -> preserves partial telemetry, flags `needsRevalidation` |
| `POST https://alramlahtravels.com/api/admin/vendor-sync/runs` | HTTPS POST | `Bearer <VENDOR_SYNC_TOKEN>` | `{ runId, vendor, phase, status, failureKind?, warningsJson?, counts }` | `{ success, id }` (powers `/admin/studio` 9 alert badges) | Non-blocking telemetry error logged scrubbed |
| `POST https://alramlahtravels.com/api/admin/vendor-sync/revalidate` | HTTPS POST | `Bearer <VENDOR_SYNC_TOKEN>` | `{ packagesMutated, ticketsMutated, hotelsMutated, reason }` | `{ success, inventoryRevision, revalidatedTags }` | Retried on next cycle if `needsRevalidation: true` |
| `GET http://127.0.0.1:{8788..8794}/api/health` | Loopback HTTP GET | Loopback `127.0.0.1` + `Host` allowlist | None | `{ name: "<vendor>-mcp", version, ... }` | `403` on non-loopback `Host`; connection refused -> `healthcheck-sync-vm.sh` exit non-zero |
| `GET http://127.0.0.1:{9334,9336}/json/version` | Loopback HTTP GET | Loopback `127.0.0.1` ONLY | None | Chromium DevTools WebSocket metadata | Unreachable -> UpSky/TFC CDP service down (`COORDINATOR_OFFLINE_CDP_BLOCKED` on sync) |

### Threat Model & Mitigations

| # | Threat Vector | Impact / Blast Radius | Architectural & Operational Mitigation |
| :--- | :--- | :--- | :--- |
| **T-1** | **Compromised SSH Access / Brute Force** | Full access to `/etc/alramlah/env/*.env` B2B portal passwords, `VENDOR_SYNC_TOKEN`, and trusted browser sessions. | Dedicated non-root `alramlah` user; `PermitRootLogin no`, `PasswordAuthentication no`, Ed25519 SSH keys only; UFW default-deny inbound allowing strictly TCP `22` (ideally IP-restricted or Tailscale/WireGuard admin overlay); `fail2ban` SSH jail (`maxretry=5`, `bantime=1h`). |
| **T-2** | **Accidental `0.0.0.0` Exposure of MCP (`:8788–:8794`) or CDP (`:9334`, `:9336`) / VNC Ports** | Unauthenticated remote code execution via Chrome DevTools Protocol (`:9334`/`:9336`) or unauthenticated scraping/session hijacking of B2B portals. | All 7 MCP coordinators pin `*_MCP_HOST=127.0.0.1` AFTER `EnvironmentFile=` + `Host` allowlist; both Chromium CDP units explicitly pass `--remote-debugging-address=127.0.0.1` and `xvfb-run ... -nolisten tcp`; UFW drops ALL inbound traffic except SSH; any `x11vnc` refresh MUST pass `-localhost` over an ephemeral `ssh -L` tunnel; verified by `healthcheck-sync-vm.sh` (`ss -ltnH`) and `spec-0073-linux-sync-vm.test.ts`. |
| **T-3** | **Secrets Leakage via Git, Logs, Process Args, or Plaintext Backups** | Compromise of B2B agency accounts, KPT TOTP seed, or Al Ramlah production sync ingestion endpoint. | Zero real secrets in Git (`web/ops/linux-sync-vm/env/*.env.example` placeholders only); runtime secrets strictly under `/etc/alramlah/env/*.env` (`0700` dir, `0600` files) loaded via systemd `EnvironmentFile=` (never passed on CLI args); `scrubRunnerSecrets()` + per-MCP scrubbers redact headers/passwords/tokens/cookies from JSONL and `journald`; `backup-sync-state.sh` sets `umask 077` (`0600` archives), excludes ephemeral `mcp/*/token` files, and requires encryption (`age`/`gpg`) before any off-box transfer (never storing backups in public R2 prefixes per `CONST-SEC-06`). |
| **T-4** | **B2B Vendor WAF / IP Ban Blast Radius** | Static IPv4 throttled or blacklisted by Cloudflare (`upsky`, `tfctours`), Sucuri (`skypass`), or SAER hourly quota (`180–200/hr`). | Strict `concurrency = 1` human jitter (`4–14s`), SAER `<= 90 req/hr` persistent quota ledger, `0` retries + `>= 60m` persistent cooldown on `429`/`403`/`5xx`/CF/Sucuri (`CONST-SYNC-02`), `09:00`–`23:00` PKT agency-hours window, and per-vendor isolation (`suppliers.is_active = false` in `/admin/studio` isolates one vendor immediately without stopping the other 6). |
| **T-5** | **Dual-Runner Split-Brain (Windows Laptop + Cloud VM Running Concurrently)** | Double-polling all 7 portals from two different IPs simultaneously -> instant KPT 2FA kickouts, SAER hourly quota breach, WAF bans, and race conditions in `vendor_sync_items`. | Mandatory laptop decommission gate in `RB-14`: operator MUST run `npm run vendor:sync -- pause` and `npm run vendor:sync -- schedule:uninstall` on Windows (and verify `schedule:status` shows `not_installed`) BEFORE setting `ALRAMLAH_SYNC_CONFIRMED_HOST=alramlahtravels.com` and enabling `alramlah-vendor-sync.timer` on the Linux VM. On the VM itself, `sync.lock` exclusive creation + `15m` heartbeat renewal prevents overlapping timer runs; stale lock cleanup requires verifying `ps` PID liveness first. |
| **T-6** | **KPT TOTP Clock Drift or Base32 Seed Compromise** | Clock drift `> 15s` causes KPT Mode A `totp_required` 60-minute lockouts; leaked `KPT_TOTP_SECRET` allows 2FA code generation if paired with password. | `chrony` NTP daemon installed by `provision-sync-vm.sh` and audited (`< 5.0s` offset) by `healthcheck-sync-vm.sh`; KPT enforces `<= 15s` skew check + strict 1-attempt submit (`0` retries) preventing account lockouts; Mode B (`totp_manual_24h`, leaving `KPT_TOTP_SECRET` commented/omitted in `mcp-kpttravels.env`) is a first-class zero-seed security option if the agency owner prefers morning 6-digit manual approval over SSH. |
| **T-7** | **Unattended OS Kernel Upgrades Disrupting Active Syncs** | Automatic mid-day kernel reboot kills an in-flight sync chunk, leaving stale `sync.lock` or un-revalidated cache. | Configure `unattended-upgrades` for security patches with automatic reboot **disabled** (or scheduled strictly at `04:00 PKT` / `23:00 UTC` outside `09:00`–`23:00` PKT); `sync.lock` auto-reclaims after reboot (dead PID / `15m` heartbeat TTL), `state.json.bak` protects against mid-write corruption, and `needsRevalidation: true` triggers automatic cache recovery via `/api/admin/vendor-sync/revalidate` on the next run. |

### Secret Injection, Token Architecture & Rotation Strategy

1. **Filesystem Isolation**:
   - Directory `/etc/alramlah/env/` has permissions `0700` owned by `alramlah:alramlah`.
   - Each of the 8 `.env` files (`vendor-sync.env` + 7 `mcp-<vendor>.env`) has permissions `0600` owned by `alramlah:alramlah`.
   - Populate secrets interactively on the VM via `install -m 600` + `nano`/`vi` (with `HISTCONTROL=ignorespace` or `unset HISTFILE`), never via `echo "PASSWORD=..."` in bash history and never committed to Git.
2. **Two Distinct Token Tiers**:
   - **External Ingest Bearer (`VENDOR_SYNC_TOKEN`, `>= 24` chars CSPRNG)**: Shared between Vercel production env (`VENDOR_SYNC_TOKEN`) and VM `/etc/alramlah/env/vendor-sync.env`. Rotation drill (`RB-03` + `RB-14`): (a) pause global sync in `/admin/studio`, (b) generate 32-byte hex token via `openssl rand -hex 32`, (c) update Vercel Production env and redeploy/refresh only when explicitly authorized by owner, (d) update `/etc/alramlah/env/vendor-sync.env`, (e) run `( set -a; source /etc/alramlah/env/vendor-sync.env; set +a; cd /opt/alramlah/al-ramlah-travels/web && npm run vendor:sync -- run --manual --dry-run --confirm-target=alramlahtravels.com )` to confirm `GET /config` returns `200`, (f) resume in `/admin/studio`.
   - **Local Coordinator Ephemeral Tokens (`x-*-token`)**: Auto-generated (`randomBytes(24).toString("hex")`, `0600`) in `/var/lib/alramlah/mcp/<vendor>/token` on every coordinator restart and removed on `SIGINT`/`SIGTERM`. Rotating any vendor's local token requires only `systemctl --user restart alramlah-mcp-<vendor>.service` (zero manual secret management).
3. **Log & Backup Scrubbing**:
   - `scrubRunnerSecrets()` (`state-store.ts`) + per-MCP scrubbers strip `x-*-token`, `authorization`, `cookie`, `api_key`, portal passwords, `KPT_TOTP_SECRET`, and `PHPSESSID` before writing to `vendor-sync.jsonl` or stderr/`journald`.
   - Off-box backups MUST be encrypted locally (`ALRAMLAH_BACKUP_ENCRYPT=age` or `gpg` in `vendor-sync.env`) by `backup-sync-state.sh` before uploading to a private R2/S3 bucket (never `R2_PUBLIC_URL` public prefixes per `CONST-SEC-06`).
4. **KPT Dual-Mode TOTP Strategy**:
   - **Mode A (`totp_seed` unattended)**: Set `KPT_TOTP_SECRET` inside `0600` `/etc/alramlah/env/mcp-kpttravels.env`; `chrony` keeps clock drift `< 5.0s`. Best for zero-touch 24/7 automation.
   - **Mode B (`totp_manual_24h` zero-seed)**: Leave `KPT_TOTP_SECRET` unset; KPT operates with zero TOTP seed on disk. When the 24-hour trusted-device cookie expires, KPT fails cleanly with `totp_required` (`60m` cooldown, `0` retries) and raises a `/admin/studio` alert until the operator enters a morning 6-digit code over SSH.

### Remote Control, Session Recovery & Windows Laptop Cutover Flow

1. **Zero-SSH Day-to-Day Control (`/admin/studio`)**:
   - `globalEnabled` toggle -> remotely pauses/resumes the VM runner on the very next 45m timer tick (`fail-closed` on `GET /config`).
   - `windowStartPkt` / `windowEndPkt` (`09:00`–`23:00`), `cadenceMinutes` (`45`), `dropBreakerRatio` (`0.5`), `dropBreakerConfirmations` (`2`) -> applied dynamically from live `/config` without editing VM files.
   - Per-vendor `isActive`, `autoPublishPackages`, `autoPublishTickets`, and markup/commission rules -> take effect immediately; disabling a misbehaving supplier stops all MCP calls to that portal with `0` network hits.
   - 9 Studio alerts (`cooldown`, `drop_breaker`, `failed`, `auth_expired`, `totp_required`, `waf_cooldown`, `discount_canary`, `partial_chunk_failure`, `runner_stale`) notify the Super Admin whenever manual SSH session recovery is needed.
2. **Loopback-Only SSH Session Refresh**:
   - **UpSky (`:8788` / CDP `:9334` / Xvfb `:94`) & TFC Tours (`:8790` / CDP `:9336` / Xvfb `:96`)**: When Cloudflare Turnstile or portal re-login trips `auth_expired` / `waf_cooldown`, the operator opens an SSH local port-forward tunnel (`ssh -L 9334:127.0.0.1:9334 alramlah@<STATIC_IP>` for `chrome://inspect`, OR ephemeral `x11vnc -display :94 -auth /var/lib/alramlah/chromium/upsky/.Xauthority -localhost -once -rfbport 5904` over `ssh -L 5904:127.0.0.1:5904`, and `-display :96 -auth /var/lib/alramlah/chromium/tfctours/.Xauthority -rfbport 5906` for TFC), completes login/Cloudflare manually inside the persistent Chrome profile under `/var/lib/alramlah/chromium/{upsky|tfctours}`, closes the tunnel, and confirms health via `healthcheck-sync-vm.sh`. **Never** bind CDP or VNC to `0.0.0.0` and **never** attempt automated CAPTCHA/Turnstile solving.
   - **KPT Travels (`:8793`) Mode B**: SSH into VM as `alramlah`, run `cd /opt/alramlah/kpttravels-mcp && set -a && source /etc/alramlah/env/mcp-kpttravels.env && set +a && npm run login`, enter the 6-digit Google Authenticator code (`trust_device=1`), verify `session.json` refreshed (`24h` TTL) and `cooldown.json` cleared.
   - **Pure-HTTP Vendors (`saer`, `jinnah`, `rahimia`, `skypass`)**: Inspect `journalctl --user -u alramlah-mcp-<vendor>.service -n 100`, verify credentials in `/etc/alramlah/env/mcp-<vendor>.env`, respect active WAF cooldowns (never force-retry `429`), and restart only the affected unit (`systemctl --user restart alramlah-mcp-<vendor>.service`) without disturbing the other 6 coordinators.
3. **Zero-Split-Brain Windows Laptop Decommission Checklist**:
   1. On Windows laptop (`c:\dev\al-ramlah-travels\web`): run `npm run vendor:sync -- pause` and `npm run vendor:sync -- schedule:uninstall`.
   2. Verify `npm run vendor:sync -- schedule:status` reports `installed: false` / `not_installed`.
   3. Confirm no residual `AlRamlahVendorSync` task exists in Windows Task Scheduler and stop any local MCP coordinator terminals.
   4. On Linux Cloud VM: complete `provision-sync-vm.sh`, `.env` population, repo builds, `healthcheck-sync-vm.sh`, and one manual `--dry-run` verification.
   5. Only then set `ALRAMLAH_SYNC_CONFIRMED_HOST=alramlahtravels.com` in `/etc/alramlah/env/vendor-sync.env`, run `npm run vendor:sync -- resume` (setting local `config.json` `enabled: true`), enable `alramlah-vendor-sync.timer`, and enable global sync in `/admin/studio`.

### Value Sourcing

| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `alramlah-vendor-sync.service` & `.timer` | Unit names (`alramlah-vendor-sync.service`, `alramlah-vendor-sync.timer`), interval (`45min`), timeout (`2520s`) | `web/lib/vendor-sync-runner/scheduler.ts` (`SYSTEMD_SYNC_SERVICE_NAME`, `SYSTEMD_SYNC_TIMER_NAME`, `SYSTEMD_SYNC_INTERVAL_MINUTES`) + `orchestrator.ts` (`34m` soft deadline after `0..3m` jitter) |
| 7 MCP coordinator ports, headers & dir names | `:8788` (`upsky`/`x-upsky-token`), `:8789` (`saer`/`x-saer-token`), `:8790` (`tfctours`/`x-tfc-token`), `:8791` (`jinnah`/`x-jinnah-token`), `:8792` (`rahimia`/`x-rahimia-token`), `:8793` (`kpttravels`/`x-kpt-token`), `:8794` (`skypass`/`x-skypass-token`) | `web/lib/domain/vendor-registry.ts` (`VENDOR_REGISTRY`) & `web/lib/vendor-sync-runner/mcp-transport.ts` |
| 2-vendor CDP boundary, CDP ports & Xvfb displays | `usesCdp: true` strictly for `upsky` (`:9334`, Xvfb `:94`) and `tfctours` (`:9336`, Xvfb `:96`); `usesCdp: false` for `saer`, `jinnah`, `rahimia`, `kpttravels`, `skypass` | `web/lib/vendor-sync-runner/mcp-transport.ts` (`CDP_BACKED_RUNNER_VENDORS`) + sibling MCP source (`upsky-mcp`, `tfctours-mcp`, `saer-mcp` v2.1) + `web/ops/linux-sync-vm/systemd/alramlah-cdp-*.service` |
| Ephemeral coordinator token auth | Disk token `<HOME>/token` (`0600`, 48-char hex) read by runner & deleted on `SIGINT`/`SIGTERM` | Verified across all 7 sibling MCP `src/server.ts` + `web/lib/vendor-sync-runner/mcp-transport.ts` |
| Remote pause/resume/cadence & PKT window | `globalEnabled` (default `false`), `windowStartPkt: "09:00"`, `windowEndPkt: "23:00"`, `cadenceMinutes: 45`, `dropBreakerRatio: 0.5`, `dropBreakerConfirmations: 2` | `web/app/api/admin/vendor-sync/config/route.ts` + `web/db/schema/suppliers.ts` (`vendor_sync_settings`) |
| Persistent local state, lock TTL & nightly backup | `config.json` (`enabled: false`), `state.json` + `state.json.bak`, `sync.lock` (`15m` silent heartbeat TTL), backup timer `22:15:00 UTC` (`03:15 PKT`) + `14`-day retention | `web/lib/vendor-sync-runner/state-store.ts` (`DEFAULT_LOCK_STALE_MS = 900_000`) + `web/ops/linux-sync-vm/systemd/alramlah-sync-backup.timer` + `CONST-SYNC-03` |
| UpSky & TFC credential file loading | `UPSKY_MCP_CREDENTIALS_FILE=/etc/alramlah/env/mcp-upsky.env`, `TFC_MCP_CREDENTIALS_FILE=/etc/alramlah/env/mcp-tfctours.env`, `TFC_MCP_*` prefix | Verified in `upsky-mcp/src/auth-vault.ts` and `tfctours-mcp/src/auth-vault.ts` |
| Cloud VM cost & sizing estimates | `2 vCPU / 4 GB RAM` + `20 GB` volume (`~$5.80`–`$26/mo` across Hetzner/DO/Lightsail) | Workload memory accounting (7 Node 22 + 2 Chromium CDP + runner peak ~3.5–3.8 GB) + provider published pricing baselines |

### Security, AuthZ, Zod & SAR-Redaction Check

- **AuthN / AuthZ**: Remote control plane (`GET /api/admin/vendor-sync/config`, `POST /api/admin/vendor-sync`, `/runs`, `/revalidate`) enforces timing-safe `VENDOR_SYNC_TOKEN` (`>= 24` chars) or `requireSuperAdmin()` (`CONST-SEC-02`). Local VM coordinators enforce `127.0.0.1` loopback binding, `Host` allowlist, and timing-safe ephemeral `0600` `x-*-token` files.
- **Input & Script Hygiene**: All 26 manifest files under `web/ops/linux-sync-vm/` use LF line endings; bash scripts enforce `#!/usr/bin/env bash`, `set -euo pipefail`, `0700`/`0600` permissions, and zero duplicate sync runner entrypoints (`CONST-SYNC-01`). Unit tests under `web/tests/unit/spec-0073-linux-sync-vm.test.ts` follow strict TypeScript with zero `any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable` (`CONST-SEC-03`).
- **Wholesale Cost & Secret Redaction**: Zero real tokens, passwords, TOTP seeds, cookies, or personal workstation paths exist in Git; runtime logs flow through `scrubRunnerSecrets()` and per-MCP secret scrubbers (`CONST-SEC-04`, `CONST-SEC-05`); backups remain private (`0600`) and encrypted before off-box transfer (`CONST-SEC-06`).

### UI & Design Direction

N/A (infrastructure, systemd manifests, operational scripts, and runbook slice; `/admin/studio` control plane UI already conforms to `DESIGN.md` `Operate` surface mode from Specs 0067 and 0068).

### Configuration Required

All runtime configuration resides strictly outside Git in `/etc/alramlah/env/*.env` (`0600`, `alramlah:alramlah`), copied from `web/ops/linux-sync-vm/env/*.env.example`:
- `/etc/alramlah/env/vendor-sync.env`: `ALRAMLAH_SYNC_URL`, `VENDOR_SYNC_TOKEN` (`>= 24` chars), `ALRAMLAH_SYNC_CONFIRMED_HOST` (blank fail-closed until cutover -> `alramlahtravels.com`), `ALRAMLAH_SYNC_SCHEDULER_MODE=systemd`, `ALRAMLAH_MCP_ROOT=/opt/alramlah`, `ALRAMLAH_VENDOR_SYNC_DIR=/var/lib/alramlah/vendor-sync`, `ALRAMLAH_MCP_HOST=127.0.0.1`, all 7 `<VENDOR>_MCP_{DIR,HOME,HOST,PORT,COOLDOWN_FILE}` routes, and `ALRAMLAH_BACKUP_{DIR,RETENTION_DAYS,ENCRYPT,AGE_RECIPIENT,AGE_IDENTITY,GPG_PASSPHRASE_FILE}`.
- `/etc/alramlah/env/mcp-upsky.env`: `UPSKY_MCP_HOME`, `UPSKY_MCP_PORT=8788`, `UPSKY_MCP_CDP_PORT=9334`, `UPSKY_MCP_CHROME=/usr/bin/google-chrome`, `UPSKY_MCP_CREDENTIALS_FILE=/etc/alramlah/env/mcp-upsky.env`, `UPSKY_AGENT_CODE`, `UPSKY_EMAIL`, `UPSKY_PASSWORD`.
- `/etc/alramlah/env/mcp-saer.env`: `SAER_MCP_HOME`, `SAER_MCP_PORT=8789`, `SAER_MCP_CREDENTIALS_FILE=/etc/alramlah/env/mcp-saer.env`, `SAER_MCP_HOURLY_CAP=90`, `SAER_RAW_ALREADY_NET=true`, `SAER_EMAIL`, `SAER_PASSWORD`.
- `/etc/alramlah/env/mcp-tfctours.env`: `TFC_MCP_HOME`, `TFC_MCP_PORT=8790`, `TFC_MCP_CDP_PORT=9336`, `TFC_MCP_CHROME=/usr/bin/google-chrome`, `TFC_MCP_CREDENTIALS_FILE=/etc/alramlah/env/mcp-tfctours.env`, `TFC_EMAIL`, `TFC_PASSWORD`.
- `/etc/alramlah/env/mcp-jinnah.env`: `JINNAH_MCP_HOME`, `JINNAH_MCP_PORT=8791`, `JINNAH_MCP_ENV_FILE=/etc/alramlah/env/mcp-jinnah.env`, `JINNAH_COMMISSION_DEDUCTION_PKR=0` (public API, no login credentials).
- `/etc/alramlah/env/mcp-rahimia.env`: `RAHIMIA_MCP_HOME`, `RAHIMIA_MCP_PORT=8792`, `RAHIMIA_MCP_ENV_FILE=/etc/alramlah/env/mcp-rahimia.env`, `RAHIMIA_USERNAME`, `RAHIMIA_PASSWORD`.
- `/etc/alramlah/env/mcp-skypass.env`: `SKYPASS_MCP_HOME`, `SKYPASS_MCP_PORT=8794`, `SKYPASS_MCP_ENV_FILE=/etc/alramlah/env/mcp-skypass.env`, `SKYPASS_EMAIL`, `SKYPASS_PASSWORD`.
- `/etc/alramlah/env/mcp-kpttravels.env`: `KPTTRAVELS_MCP_HOME`, `KPTTRAVELS_MCP_PORT=8793`, `KPTTRAVELS_MCP_ENV_FILE=/etc/alramlah/env/mcp-kpttravels.env`, `KPT_EMAIL`, `KPT_PASSWORD`, optional `KPT_AGENT_CODE`, optional `KPT_TOTP_SECRET` (commented by default for Mode B 24h manual login).

---

## Build Plan

- [x] **Task 1 (Architecture & Governance — Spec `0073`, `scope.md`, `INDEX.md`)**: Author `web/docs/specs/0073-linux-cloud-sync-vm-deployment.md` covering VM sizing, cloud tier matrix, 7-vendor topology, threat model, secret injection/rotation, and remote control/cutover flows; update `web/docs/scope/scope.md` Feature #98 and `web/docs/INDEX.md` — satisfies **AC-1**..**AC-7**
- [x] **Task 2 (Systemd Units & Env Templates — `web/ops/linux-sync-vm/{README.md,systemd/*,env/*}`)**: Create lingering user systemd units (`alramlah-vendor-sync.{service,timer}`, `alramlah-mcp-coordinators.target`, 7× `alramlah-mcp-*.service`, 2× `alramlah-cdp-{upsky,tfctours}.service` ONLY, `alramlah-sync-backup.{service,timer}`) and 8 secret-free `.env.example` templates aligned 1:1 with `VENDOR_REGISTRY`, `scheduler.ts`, and all 7 sibling MCP repos — satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**
- [x] **Task 3 (Idempotent Ops Scripts — `web/ops/linux-sync-vm/scripts/*.sh`)**: Create LF-clean `set -euo pipefail` bash scripts (`provision-sync-vm.sh`, `healthcheck-sync-vm.sh`, `backup-sync-state.sh`) enforcing paused-by-default initialization, `chrony` NTP, UFW + `fail2ban`, read-only diagnostics, and encrypted `0600` backup/restore — satisfies **AC-5**, **AC-6**
- [x] **Task 4 (Operations Runbook — `web/docs/audit/runbooks/RB-14-linux-cloud-sync-vm-ops.md`)**: Author `RB-14` covering initial provisioning, Windows laptop decommission, SSH-tunneled UpSky/TFC CDP refresh, KPT Mode A/B TOTP flows, pure-HTTP vendor triage, `/admin/studio` remote ops, lock/drop-breaker triage, secret rotation, and disaster recovery — satisfies **AC-7**
- [x] **Task 5 (Automated Verification Suite — `web/tests/unit/spec-0073-linux-sync-vm.test.ts`)**: Build deterministic 7-test Vitest suite validating all 26 manifest files, ports, loopback bindings, 2-vendor CDP isolation, zero duplicate sync scripts, zero leaked secrets, `scheduler.ts` parity, and bash hygiene; verify `cdd:check`, Vitest, `typecheck`, and `lint` — satisfies **AC-1**..**AC-7**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / Verification Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SYNC-01` | [`web/tests/unit/spec-0073-linux-sync-vm.test.ts`](../../tests/unit/spec-0073-linux-sync-vm.test.ts) + `scripts/verify-cdd.mjs` Gate 5 | `npx vitest run tests/unit/spec-0073-linux-sync-vm.test.ts` + `npm run cdd:check` |
| **AC-2** | `CONST-SYNC-03` | [`web/tests/unit/spec-0073-linux-sync-vm.test.ts`](../../tests/unit/spec-0073-linux-sync-vm.test.ts) (`scheduler.ts` parity) | `npx vitest run tests/unit/spec-0073-linux-sync-vm.test.ts` |
| **AC-3** | `CONST-SYNC-02`, `CONST-SEC-02` | [`web/tests/unit/spec-0073-linux-sync-vm.test.ts`](../../tests/unit/spec-0073-linux-sync-vm.test.ts) (`VENDOR_REGISTRY` & `mcp-transport.ts` parity) | `npx vitest run tests/unit/spec-0073-linux-sync-vm.test.ts` |
| **AC-4** | `CONST-SYNC-02` | [`web/tests/unit/spec-0073-linux-sync-vm.test.ts`](../../tests/unit/spec-0073-linux-sync-vm.test.ts) (2-vendor CDP isolation & `TFC_MCP_*` guard) | `npx vitest run tests/unit/spec-0073-linux-sync-vm.test.ts` |
| **AC-5** | `CONST-SEC-02`, `CONST-SEC-04`, `CONST-SEC-05`, `CONST-SYNC-03` | [`web/tests/unit/spec-0073-linux-sync-vm.test.ts`](../../tests/unit/spec-0073-linux-sync-vm.test.ts) (secret scan, blank host confirmation, paused `config.json`) | `npx vitest run tests/unit/spec-0073-linux-sync-vm.test.ts` |
| **AC-6** | `CONST-SEC-05`, `CONST-SYNC-03` | [`web/tests/unit/spec-0073-linux-sync-vm.test.ts`](../../tests/unit/spec-0073-linux-sync-vm.test.ts) (LF, `set -euo pipefail`, `chmod`, read-only healthcheck, backup) | `npx vitest run tests/unit/spec-0073-linux-sync-vm.test.ts` |
| **AC-7** | `CONST-SEC-03`, `CONST-SYNC-01` | [`web/scripts/verify-cdd.mjs`](../../scripts/verify-cdd.mjs) (`9/9` gates) + [`RB-14`](../audit/runbooks/RB-14-linux-cloud-sync-vm-ops.md) link audit | `npm run cdd:check && npm run typecheck && npm run lint && npx vitest run tests/unit/spec-0073-linux-sync-vm.test.ts` |

**Critical Test Scenarios**:
- **Happy Path & Registry Parity**: Every vendor in `VENDOR_REGISTRY` (`upsky`, `saer`, `tfctours`, `jinnah`, `rahimia`, `kpttravels`, `skypass`) has a matching systemd coordinator unit, `.env.example`, exact port (`:8788`–`:8794`), canonical non-symlinked `dist/index.js` entrypoint, and loopback `127.0.0.1` binding; `alramlah-vendor-sync.{service,timer}` matches `scheduler.ts` exports verbatim — covers **AC-1**, **AC-2**, **AC-3**.
- **2-Vendor CDP Isolation & Zero Duplicate Scripts**: Only `upsky` (`:9334`, Xvfb `:94`) and `tfctours` (`:9336`, Xvfb `:96`) have CDP systemd units and Google Chrome env/profile bindings; zero Chromium/CDP units or env refs exist for `saer`, `jinnah`, `rahimia`, `kpttravels`, or `skypass`; zero duplicate sync runner scripts exist anywhere — covers **AC-1**, **AC-4**.
- **Security, Paused-by-Default & Script Hygiene**: Zero `0.0.0.0` listeners, zero real secrets/tokens/personal Windows paths across all 26 manifest files, `ALRAMLAH_SYNC_CONFIRMED_HOST=` blank fail-closed, `config.json` initializes with `"enabled": false` and `09:00`–`23:00` PKT, `backup-sync-state.sh` excludes `*sync.lock*` and `mcp/*/token` with `umask 077` / `0600` permissions, `healthcheck-sync-vm.sh` is strictly read-only, and all files use Unix LF line endings + `set -euo pipefail` — covers **AC-5**, **AC-6**, **AC-7**.

**Release Gates Required** (inside `web/`):
- `npm run cdd:check` (`9/9 PASS`)
- `npx vitest run tests/unit/spec-0073-linux-sync-vm.test.ts` (`7/7` passing)
- `npm run typecheck` (`0` errors)
- `npm run lint` (`0` errors)

---

## Context, Options Considered & Consequences

### Context
Slices 89–93 (`Specs 0068`–`0072`) completed the 7-vendor `al-ramlah-vendor-sync/v2.1` architecture, rewrote SAER onto pure direct HTTP (`Spec 0070`), onboarded pure-HTTP SkyPass (`Spec 0071`) and KPT Travels (`Spec 0072`), and made `web/lib/vendor-sync-runner/` OS-agnostic (`scheduler.ts` supports `win32`, `systemd`, and `manual` modes). However, production syncing still depended on a single Windows developer laptop remaining powered on and connected during `09:00`–`23:00` PKT, with a rotating residential ISP IP that triggered extra 2FA/Cloudflare challenges. Moving the runner and all 7 coordinators onto a dedicated, static-IPv4 Linux cloud VM with persistent disk completes the 24/7 operational architecture while preserving the single-runner anti-ban constitution (`CONST-SYNC-01`..`03`).

### Options Considered
1. **Option 1 — Dedicated Small Static-IPv4 Ubuntu 24.04 LTS Cloud VM with Lingering `systemd --user` Units & Persistent Block Volume (`/var/lib/alramlah`)** *(Chosen)*:
   - *Pros*: Native compatibility with `scheduler.ts` (`systemctl --user`, `alramlah-vendor-sync.timer`), zero container-overhead/shared-memory friction for the 2 Chromium CDP instances, straightforward shared-UID (`alramlah`) ephemeral `0600` disk tokens, deterministic per-unit cgroup v2 `MemoryHigh`/`MemoryMax`/`CPUQuota` caps, simple SSH local port-forward recovery for UpSky/TFC/KPT, lowest cost (`~$6–$26/mo`).
   - *Cons*: Requires one-time `provision-sync-vm.sh` host bootstrap and OS package updates (`unattended-upgrades`), plus manual VM-side `git pull && npm ci && npm run build` on MCP code releases.
2. **Option 2 — Docker Compose Stack on Cloud VM (`ALRAMLAH_SYNC_SCHEDULER_MODE=manual`)**:
   - *Pros*: Declarative container images and isolated container filesystems.
   - *Cons*: Adds significant operational friction for 2 Chromium CDP profiles (`--shm-size=1g`, seccomp/dbus/Xvfb container layers, UID/GID permission drift on bind-mounted `0600` ephemeral `<HOME>/token` files across 8 containers), duplicates host scheduling via cron/ofelia instead of native `systemd` (`scheduler.ts` falls back to `container_manual_mode`), and complicates SSH-tunneled VNC/DevTools manual login.
3. **Option 3 — Serverless Cron / Vercel Functions / Trigger.dev Cloud Workers**:
   - *Pros*: Zero VM maintenance.
   - *Cons*: Violates operational reality — serverless functions lack a static IPv4 (triggering immediate B2B WAF/2FA bans), cannot host persistent Chromium CDP browser profiles for UpSky/TFC or stateful `concurrency = 1` pacing/quota ledgers, and hit execution time ceilings well below a multi-vendor calm drip cycle (`34m` soft budget).

### Rationale
Option 1 directly satisfies `CONST-SYNC-01`..`03` and `CONST-SEC-02`..`05` with minimal moving parts: a single dedicated `x86_64` static-IPv4 Ubuntu 24.04 LTS VM (`2 vCPU / 4 GB RAM`, `~$12.70/mo` on Hetzner Singapore or `$26/mo` on DO/Lightsail Singapore) keeps all 7 coordinators and 2 Google Chrome browsers cleanly isolated on `127.0.0.1`, shares ephemeral `0600` disk tokens natively under user `alramlah`, mounts all durable state on a detachable `20 GB` volume at `/var/lib/alramlah`, and stays 100% remotely governable from `/admin/studio`.

### Consequences
- **Positive**: Continuous, unattended `09:00`–`23:00` PKT multi-vendor syncing independent of any personal laptop; stable static IPv4 reputation with B2B portals; `< 5ms` ingest latency from Singapore to Vercel `sin1`; clean 2-vendor CDP RAM isolation; automated encrypted nightly state backups.
- **Negative / Tradeoffs**: Introduces ~$6–$26/mo fixed cloud VM cost and requires disciplined OS patching + SSH-tunneled human intervention whenever UpSky/TFC Cloudflare or KPT Mode B 24-hour 2FA expires.
- **Neutral**: Windows Task Scheduler (`scheduler-win32.ts`) remains intact for local development/testing, but must be uninstalled on the agency laptop prior to cloud VM cutover to prevent split-brain polling.

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`INDEX.md`](../INDEX.md) · [`OWNER_DECISIONS.md`](../audit/OWNER_DECISIONS.md) · [`RB-11`](../audit/runbooks/RB-11-vendor-drip-sync-ops.md) · [`RB-14`](../audit/runbooks/RB-14-linux-cloud-sync-vm-ops.md) · [`web/ops/linux-sync-vm/README.md`](../../ops/linux-sync-vm/README.md) · [`Spec 0068`](0068-multi-vendor-sync-foundation-dedup-resilience-and-mcp-v2-1/index.md) · [`Spec 0070`](0070-saer-v2-quota-safe-direct-sync-rewrite.md) · [`Spec 0071`](0071-skypass-dual-engine-onboarding-and-cutover.md) · [`Spec 0072`](0072-kpt-travels-multan-direct-originator-onboarding.md)
- [ ] Operator post-merge deployment drill: provision target cloud VM with static IPv4 + 20 GB `/var/lib/alramlah` volume, execute `provision-sync-vm.sh`, verify single read-only `curl -I` portal reachability from static IP, decommission Windows Task Scheduler (`schedule:uninstall`), and verify first dry-run + live cycle in `/admin/studio`.
