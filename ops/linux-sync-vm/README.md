# Al Ramlah Travels — Linux Cloud Sync VM Manifests (Ubuntu 24.04 LTS)

Production deployment manifests, systemd user units, zero-secret environment templates, and operational scripts for running the canonical 12-vendor **100% Zero-Chrome Pure-HTTP** anti-burst drip sync stack (`CONST-SYNC-01`..`03`, `OD-13`, `D-12`, `Spec 0081`) on a dedicated Ubuntu 24.04 LTS cloud VM. Total steady-state coordinator footprint is **~200–300 MB RAM** (no Chromium, no Xvfb, no CDP).

- **Architecture & Threat Model**: [Spec 0073 — Linux Cloud Sync VM Deployment](../../docs/specs/0073-linux-cloud-sync-vm-deployment.md) · [Spec 0081 — 4 New Pure-HTTP MCPs & Zero-Chrome Droplet](../../docs/specs/0081-v2-slice-4-build-4-new-pure-http-mcps-and-systemd.md)
- **Day-2 Operations & Recovery SOP**: [RB-14 — Linux Cloud Sync VM Operations](../../docs/audit/runbooks/RB-14-linux-cloud-sync-vm-ops.md)
- **Runner Behavior & Failure Taxonomy**: [RB-11 — Vendor Drip Sync Ops](../../docs/audit/runbooks/RB-11-vendor-drip-sync-ops.md) · [vendor-sync-runner/AGENTS.md](../../lib/vendor-sync-runner/AGENTS.md)
- **Constitutional Invariants**: [CONSTITUTION.md](../../docs/CONSTITUTION.md)

## Directory Map

```text
web/ops/linux-sync-vm/
├── README.md
├── systemd/                                 # Installed to ~alramlah/.config/systemd/user/ (with linger)
│   ├── alramlah-vendor-sync.service         # Oneshot invoking canonical `npm run vendor:sync -- run --scheduled`
│   ├── alramlah-vendor-sync.timer           # 60m active timer (PKT 09:00-23:00 enforced inside runner)
│   ├── alramlah-mcp-coordinators.target     # Umbrella target pulling all 12 Pure-HTTP MCP coordinators
│   ├── alramlah-mcp-upsky.service           # UpSky coordinator (127.0.0.1:8788, Pure HTTP)
│   ├── alramlah-mcp-saer.service            # SAER.PK coordinator (127.0.0.1:8789, Pure Direct HTTP v2.1)
│   ├── alramlah-mcp-tfctours.service        # TFC Tours coordinator (127.0.0.1:8790, Pure HTTP)
│   ├── alramlah-mcp-jinnah.service          # Jinnah coordinator (127.0.0.1:8791, Pure HTTP GET)
│   ├── alramlah-mcp-rahimia.service         # Rahimia coordinator (127.0.0.1:8792, Pure HTTP)
│   ├── alramlah-mcp-kpttravels.service      # KPT Travels coordinator (127.0.0.1:8793, Pure HTTP + Dual TOTP)
│   ├── alramlah-mcp-skypass.service         # SkyPass coordinator (127.0.0.1:8794, Pure HTTP)
│   ├── alramlah-mcp-travelnetwork.service   # Travel Network coordinator (127.0.0.1:8795, Pure HTTP 2-GET)
│   ├── alramlah-mcp-alhaider.service        # Al-Haider coordinator (127.0.0.1:8796, Pure HTTP REST API + fallback)
│   ├── alramlah-mcp-alsaboor.service        # Al-Saboor coordinator (127.0.0.1:8797, Pure HTTP Dual-PHP + Sabre GDS/NDC)
│   ├── alramlah-mcp-mct.service             # MCT Travels coordinator (127.0.0.1:8798, Pure HTTP Upheld Laravel JSON)
│   ├── alramlah-mcp-amaarshoaib.service     # Amaar Shoaib coordinator (127.0.0.1:8799, Pure HTTP Journey Online)
│   ├── alramlah-sync-backup.service         # Nightly backup oneshot (invokes backup-sync-state.sh)
│   └── alramlah-sync-backup.timer           # Nightly 03:15 PKT (22:15 UTC) timer
├── env/                                     # Zero-secret templates -> /etc/alramlah/env/*.env (0600)
│   ├── vendor-sync.env.example
│   ├── mcp-upsky.env.example
│   ├── mcp-saer.env.example
│   ├── mcp-tfctours.env.example
│   ├── mcp-jinnah.env.example
│   ├── mcp-rahimia.env.example
│   ├── mcp-kpttravels.env.example
│   ├── mcp-skypass.env.example
│   ├── mcp-travelnetwork.env.example
│   ├── mcp-alhaider.env.example
│   ├── mcp-alsaboor.env.example
│   ├── mcp-mct.env.example
│   └── mcp-amaarshoaib.env.example
└── scripts/
    ├── provision-sync-vm.sh                 # Idempotent Ubuntu 24.04 Zero-Chrome bootstrap (paused by default)
    ├── healthcheck-sync-vm.sh               # Read-only health, NTP, loopback (:8788-:8799) & runner diagnostics
    └── backup-sync-state.sh                 # 0600 backup/restore (excludes sync.lock & boot tokens)
```

## VM Filesystem Layout

| Path | Owner / Mode | Purpose |
|---|---|---|
| `/opt/alramlah/` | `alramlah:alramlah` (`0750`) | Canonical clones of `al-ramlah-travels/web` and all 12 sibling `*-mcp` repos (always invoked via non-symlinked `dist/index.js` paths). |
| `/var/lib/alramlah/` | `alramlah:alramlah` (`0700`) | Persistent attached SSD volume: `vendor-sync/` (symlinked from `~/.alramlah-vendor-sync`), `mcp/<vendor>/` (symlinked from `~/.<vendor>-mcp`), `exports/<vendor>/`, and `backups/`. |
| `/etc/alramlah/env/` | `alramlah:alramlah` (`0700` dir, `0600` files) | Live environment & credential files loaded via systemd `EnvironmentFile=` (and optional `VENDOR_PROXY_<SLUG>`). Never committed to Git. |
| `/home/alramlah/.config/systemd/user/` | `alramlah:alramlah` (`0644` units) | Managed user systemd units with `loginctl enable-linger alramlah` so `npm run vendor:sync -- schedule:status` works natively. |

## 12-Vendor Loopback Coordinator Topology (100% Zero-Chrome Pure-HTTP)

All 12 coordinators run pure Node 22 ESM HTTP (`~200–300 MB` total steady-state RAM across all 12 services), bind strictly to `127.0.0.1`, support optional per-vendor `VENDOR_PROXY_<SLUG>` egress, and write an ephemeral 48-char hex auth token (`0600`) to `/var/lib/alramlah/mcp/<vendor>/token` on startup.

| Vendor | Repo Dir | Loopback Port | Auth Header | Health Endpoint (`GET`) | Transport | Systemd Unit |
|---|---|---|---|---|---|---|
| UpSky | `upsky-mcp` | `127.0.0.1:8788` | `x-upsky-token` | `/api/health` (`upsky-mcp`) | Pure HTTP (`PHPSESSID`) | `alramlah-mcp-upsky.service` |
| SAER.PK | `saer-mcp` | `127.0.0.1:8789` | `x-saer-token` | `/api/health` (`saer-mcp`) | Pure Direct HTTP v2.1 | `alramlah-mcp-saer.service` |
| TFC Tours | `tfctours-mcp` | `127.0.0.1:8790` | `x-tfc-token` | `/api/health` (`tfctours-mcp`) | Pure HTTP (JWT Bearer) | `alramlah-mcp-tfctours.service` |
| Jinnah | `jinnah-travels-mcp` | `127.0.0.1:8791` | `x-jinnah-token` | `/api/health` (`jinnah-travels-mcp`) | Pure HTTP GET public API | `alramlah-mcp-jinnah.service` |
| Rahimia | `rahimia-mcp` | `127.0.0.1:8792` | `x-rahimia-token` | `/api/health` (`rahimia-mcp`) | Pure HTTP Forms Auth | `alramlah-mcp-rahimia.service` |
| KPT Travels | `kpttravels-mcp` | `127.0.0.1:8793` | `x-kpt-token` | `/api/health` (`kpttravels-mcp`) | Pure HTTP + Dual TOTP | `alramlah-mcp-kpttravels.service` |
| SkyPass | `skypass-mcp` | `127.0.0.1:8794` | `x-skypass-token` | `/api/health` (`skypass-mcp`) | Pure HTTP Laravel session | `alramlah-mcp-skypass.service` |
| Travel Network | `travelnetwork-mcp` | `127.0.0.1:8795` | `x-travelnetwork-token` | `/api/health` (`travelnetwork-mcp`) | Pure HTTP 2-GET Laravel session | `alramlah-mcp-travelnetwork.service` |
| Al-Haider | `alhaider-mcp` | `127.0.0.1:8796` | `x-alhaider-token` | `/api/health` (`alhaider-mcp`) | Pure HTTP REST API + fallback | `alramlah-mcp-alhaider.service` |
| Al-Saboor | `alsaboor-mcp` | `127.0.0.1:8797` | `x-alsaboor-token` | `/api/health` (`alsaboor-mcp`) | Pure HTTP Dual-PHP + Sabre GDS/NDC | `alramlah-mcp-alsaboor.service` |
| MCT Travels | `mct-mcp` | `127.0.0.1:8798` | `x-mct-token` | `/api/health` (`mct-mcp`) | Pure HTTP Upheld Laravel JSON | `alramlah-mcp-mct.service` |
| Amaar Shoaib | `amaarshoaib-mcp` | `127.0.0.1:8799` | `x-amaarshoaib-token` | `/api/health` (`amaarshoaib-mcp`) | Pure HTTP Journey Online | `alramlah-mcp-amaarshoaib.service` |

## Quick-Start Commands

```bash
# 1. Bootstrap Ubuntu 24.04 LTS VM (run as root; leaves sync PAUSED by default)
sudo bash /opt/alramlah/al-ramlah-travels/web/ops/linux-sync-vm/scripts/provision-sync-vm.sh

# 2. Switch to service user, populate /etc/alramlah/env/*.env (0600), and start all 12 coordinators + backups
sudo -iu alramlah
systemctl --user daemon-reload
systemctl --user enable --now alramlah-mcp-coordinators.target
systemctl --user enable --now alramlah-sync-backup.timer

# 3. Read-only health check & safe dry-run (0 HTTP writes to production)
bash /opt/alramlah/al-ramlah-travels/web/ops/linux-sync-vm/scripts/healthcheck-sync-vm.sh
( set -a; source /etc/alramlah/env/vendor-sync.env; set +a; cd /opt/alramlah/al-ramlah-travels/web && npm run vendor:sync -- run --manual --dry-run --confirm-target=alramlahtravels.com )

# 4. ONLY AFTER uninstalling Windows Task Scheduler on laptop (`npm run vendor:sync -- schedule:uninstall`),
#    set ALRAMLAH_SYNC_CONFIRMED_HOST=alramlahtravels.com in /etc/alramlah/env/vendor-sync.env, then:
cd /opt/alramlah/al-ramlah-travels/web && npm run vendor:sync -- resume
systemctl --user enable --now alramlah-vendor-sync.timer

# 5. Inspect logs, schedule status (never overwrite with schedule:install!), and trigger manual backup
journalctl --user -u alramlah-vendor-sync.service -n 100 --no-pager
cd /opt/alramlah/al-ramlah-travels/web && npm run vendor:sync -- schedule:status
bash /opt/alramlah/al-ramlah-travels/web/ops/linux-sync-vm/scripts/backup-sync-state.sh backup
```
