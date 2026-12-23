# RB-14 — Linux Cloud Sync VM Provisioning, Cutover, Session Recovery & Operations

**Runbook ID**: `RB-14`  
**Owner**: Agency Owner & Platform Operations (`super_admin`)  
**Governing Laws**: [`OD-13`](../OWNER_DECISIONS.md) · [`Spec 0073`](../../specs/0073-linux-cloud-sync-vm-deployment.md) · [`Spec 0068`](../../specs/0068-multi-vendor-sync-foundation-dedup-resilience-and-mcp-v2-1/index.md) · [`Spec 0070`](../../specs/0070-saer-v2-quota-safe-direct-sync-rewrite.md) · [`Spec 0071`](../../specs/0071-skypass-dual-engine-onboarding-and-cutover.md) · [`Spec 0072`](../../specs/0072-kpt-travels-multan-direct-originator-onboarding.md) · [`CONST-SYNC-01`..`CONST-SYNC-03`](../../CONSTITUTION.md) · `CONST-SEC-02`..`CONST-SEC-06`  
**Target Platform**: Ubuntu 24.04 LTS (`x86_64`, min. `2 vCPU / 4 GB RAM`, dedicated static IPv4, `20 GB` persistent attached ext4 volume mounted at `/var/lib/alramlah`)  
**Service User & Supervisor**: Dedicated non-root user `alramlah` (`loginctl enable-linger alramlah`) managing `systemd --user` units in `/home/alramlah/.config/systemd/user/`  
**Single Canonical Sync Entrypoint**: `cd /opt/alramlah/al-ramlah-travels/web && npm run vendor:sync -- <subcommand>` ([`web/scripts/vendor-sync.ts`](../../../scripts/vendor-sync.ts))  
**Manifests & Scripts Root**: [`web/ops/linux-sync-vm/`](../../../ops/linux-sync-vm/README.md) · **Related Runbooks**: [`RB-11`](RB-11-vendor-drip-sync-ops.md) (runner internals) · [`RB-03`](RB-03-key-and-token-rotation.md) (vault & key rotation)

> [!IMPORTANT]
> **Five Non-Negotiable VM Operational Laws**:
> 1. **Ephemeral Per-Boot Disk-Token Auth**: None of the 7 vendor coordinators accept a static `*_MCP_TOKEN` environment variable. On startup, each coordinator generates a fresh 48-char hex token (`0600`) at `/var/lib/alramlah/mcp/<vendor>/token` and deletes it on `SIGINT`/`SIGTERM`; the runner reads that file from disk and sends it in the vendor's `x-*-token` header. All 7 coordinators and `alramlah-vendor-sync.service` **must** run as user `alramlah` sharing `/var/lib/alramlah/mcp/<vendor>`.
> 2. **Never Overwrite Managed VM Units with `schedule:install`**: Do **not** run `npm run vendor:sync -- schedule:install` on the cloud VM (`scheduler.ts` generates a minimal unit without `EnvironmentFile=/etc/alramlah/env/vendor-sync.env` or `After=alramlah-mcp-coordinators.target`). Install managed units via [`provision-sync-vm.sh`](../../../ops/linux-sync-vm/scripts/provision-sync-vm.sh) and use `npm run vendor:sync -- schedule:status` strictly for read-only inspection.
> 3. **Canonical Non-Symlinked Entrypoints**: `saer-mcp`, `rahimia-mcp`, and `kpttravels-mcp` guard startup via `import.meta.url === pathToFileURL(process.argv[1]).href` without `realpathSync`. Always invoke `/usr/bin/node /opt/alramlah/<repo>/dist/index.js` directly (never through a symlink).
> 4. **Single Canonical Runner & Paused by Default (`CONST-SYNC-01`, `CONST-SYNC-03`)**: Zero duplicate sync scripts anywhere. `provision-sync-vm.sh` initializes `/var/lib/alramlah/vendor-sync/config.json` with `"enabled": false`, leaves `ALRAMLAH_SYNC_CONFIRMED_HOST=` blank (fail-closed), and never auto-enables `alramlah-vendor-sync.timer`.
> 5. **Loopback-Only Listeners & Zero Automated CAPTCHA Bypass**: Every MCP coordinator (`:8788`–`:8794`) and both CDP browsers (`:9334`, `:9336`) bind strictly to `127.0.0.1`. Never bind MCP, CDP, or VNC to `0.0.0.0`, and never automate Cloudflare/Turnstile/Sucuri/CAPTCHA challenges.

---

## 1. Quick-Reference Topology Table

All 7 coordinators run under `alramlah-mcp-coordinators.target` on loopback `127.0.0.1` only. **ONLY `upsky` (`:9334`, Xvfb `:94`) and `tfctours` (`:9336`, Xvfb `:96`) use Chromium/CDP**; the other 5 vendors are pure Node 22 HTTP with zero browser processes.

| Vendor (`key` / `runnerKey` / `adapter`) | Loopback Port | Systemd Unit (`--user`) | Env File (`/etc/alramlah/env/`, `0600`) | Auth Header & Disk Token | Loopback Health Check (`curl`) & Expected JSON | `usesCdp` & Browser Unit |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **UpSky** (`upsky` / `upsky` / `upsky_mcp`) | `127.0.0.1:8788` | `alramlah-mcp-upsky.service` | `mcp-upsky.env` *(also `UPSKY_MCP_CREDENTIALS_FILE`)* | `x-upsky-token` · `/var/lib/alramlah/mcp/upsky/token` | `curl -fsS http://127.0.0.1:8788/api/health` -> `{"name":"upsky-mcp",...}` | **`true`** · `alramlah-cdp-upsky.service` (`127.0.0.1:9334`, Xvfb `:94`) |
| **SAER.PK** (`saer` / `saer` / `saer_mcp`) | `127.0.0.1:8789` | `alramlah-mcp-saer.service` | `mcp-saer.env` *(also `SAER_MCP_CREDENTIALS_FILE`)* | `x-saer-token` · `/var/lib/alramlah/mcp/saer/token` | `curl -fsS http://127.0.0.1:8789/api/health` -> `{"name":"saer-mcp","version":"2.1.0","transport":"direct_http"}` | **`false`** (Pure Direct HTTP v2.1 — zero browser) |
| **TFC Tours** (`tfctours` / `tfc` / `tfc_mcp`) | `127.0.0.1:8790` | `alramlah-mcp-tfctours.service` | `mcp-tfctours.env` *(uses `TFC_MCP_*` prefix + `TFC_MCP_CREDENTIALS_FILE`)* | `x-tfc-token` · `/var/lib/alramlah/mcp/tfctours/token` | `curl -fsS http://127.0.0.1:8790/api/health` -> `{"name":"tfctours-mcp",...}` | **`true`** · `alramlah-cdp-tfctours.service` (`127.0.0.1:9336`, Xvfb `:96`) |
| **Jinnah** (`jinnah` / `jinnah` / `jinnah_mcp`) | `127.0.0.1:8791` | `alramlah-mcp-jinnah.service` | `mcp-jinnah.env` *(`JINNAH_MCP_ENV_FILE`, no portal creds)* | `x-jinnah-token` · `/var/lib/alramlah/mcp/jinnah/token` | `curl -fsS http://127.0.0.1:8791/api/health` -> `{"name":"jinnah-travels-mcp",...}` | **`false`** (Pure HTTP GET public API — zero browser) |
| **Rahimia** (`rahimia` / `rahimia` / `rahimia_mcp`) | `127.0.0.1:8792` | `alramlah-mcp-rahimia.service` | `mcp-rahimia.env` *(`RAHIMIA_MCP_ENV_FILE`)* | `x-rahimia-token` · `/var/lib/alramlah/mcp/rahimia/token` | `curl -fsS http://127.0.0.1:8792/api/health` -> `{"name":"rahimia-mcp",...}` | **`false`** (Pure HTTP ASP.NET Forms — zero browser) |
| **KPT Travels** (`kpttravels` / `kpt` / `kpt_mcp`) | `127.0.0.1:8793` | `alramlah-mcp-kpttravels.service` | `mcp-kpttravels.env` *(`KPTTRAVELS_MCP_ENV_FILE`)* | `x-kpt-token` · `/var/lib/alramlah/mcp/kpttravels/token` | `curl -fsS http://127.0.0.1:8793/api/health` -> `{"name":"kpttravels-mcp",...}` | **`false`** (Pure HTTP + Dual TOTP — zero browser) |
| **SkyPass** (`skypass` / `skypass` / `skypass_mcp`) | `127.0.0.1:8794` | `alramlah-mcp-skypass.service` | `mcp-skypass.env` *(`SKYPASS_MCP_ENV_FILE`)* | `x-skypass-token` · `/var/lib/alramlah/mcp/skypass/token` | `curl -fsS http://127.0.0.1:8794/api/health` -> `{"name":"skypass-mcp",...}` | **`false`** (Pure HTTP Laravel/Sucuri — zero browser) |

### Supporting Units & Directories

| Component | Exact Path / Unit Name | Schedule / Resource Guardrails |
| :--- | :--- | :--- |
| **Umbrella Target** | `alramlah-mcp-coordinators.target` | Pulls 2 CDP units + all 7 MCP units (`After=alramlah-cdp-upsky.service alramlah-cdp-tfctours.service`) |
| **Canonical Sync Service** | [`alramlah-vendor-sync.service`](../../../ops/linux-sync-vm/systemd/alramlah-vendor-sync.service) | `Type=oneshot`, `TimeoutStartSec=2520` (`42m`), `34m` post-jitter soft deadline, `MemoryMax=768M`, `CPUQuota=100%`, `EnvironmentFile=/etc/alramlah/env/vendor-sync.env` |
| **Canonical Sync Timer** | [`alramlah-vendor-sync.timer`](../../../ops/linux-sync-vm/systemd/alramlah-vendor-sync.timer) | `OnBootSec=2min`, `OnUnitActiveSec=45min`, `Persistent=true` (`09:00`–`23:00` PKT enforced inside canonical runner) |
| **CDP Browsers (2 Only)** | `alramlah-cdp-upsky.service` (`:9334`) · `alramlah-cdp-tfctours.service` (`:9336`) | `xvfb-run -n {94|96} -f /var/lib/alramlah/chromium/{upsky|tfctours}/.Xauthority -s "-screen 0 1366x900x24 -nolisten tcp"`, `/usr/bin/google-chrome`, `--remote-debugging-address=127.0.0.1`, `MemoryMax=1200M` |
| **Nightly Backup** | `alramlah-sync-backup.service` + [`alramlah-sync-backup.timer`](../../../ops/linux-sync-vm/systemd/alramlah-sync-backup.timer) | `OnCalendar=*-*-* 22:15:00 UTC` (`03:15 PKT` quiet window) + `RandomizedDelaySec=10min`, `Persistent=true` |
| **Code & Persistent State** | `/opt/alramlah/` (`0750`) · `/var/lib/alramlah/` (`0700`) · `/etc/alramlah/env/` (`0700`/`0600`) | `~/.alramlah-vendor-sync` -> `/var/lib/alramlah/vendor-sync`; `~/.<vendor>-mcp` -> `/var/lib/alramlah/mcp/<vendor>`; `chrome-profile` -> `/var/lib/alramlah/chromium/{upsky,tfctours}` |

---

## 2. Initial VM Provisioning & Cutover SOP

### 2.1 Cloud VM Creation, Static IPv4, Persistent Volume & SSH Hardening

1. **Provision the VM** (per [`Spec 0073`](../../specs/0073-linux-cloud-sync-vm-deployment.md) sizing baseline):
   - **Image**: Ubuntu 24.04 LTS (`x86_64`).
   - **Size**: Minimum `2 vCPU / 4 GB RAM` (recommended: Hetzner Cloud Singapore `CPX21` 3 vCPU / 4 GB RAM or DigitalOcean `sgp1` / AWS Lightsail `ap-southeast-1` 2 vCPU / 4 GB RAM). Do **not** size down to `2 GB RAM`.
   - **Networking**: Attach a **dedicated Static / Reserved IPv4** (required for KPT 24h trusted-device cookies, Cloudflare trust score, and Sucuri WAF stability). Configure cloud firewall to allow inbound **TCP `22` (SSH) only** (ideally restricted to operator IP/VPN).
   - **Storage**: Attach a separate **`20 GB` persistent SSD block volume** so cookies, Chromium profiles, delta hashes, and backups survive OS rebuilds.
2. **Mount `/var/lib/alramlah`, add `2 GB` swapfile, prefer IPv4, and harden `sshd`** (as initial `root`/sudo user):
   ```bash
   # Identify attached 20 GB block device (e.g., /dev/sdb or /dev/disk/by-id/scsi-...)
   lsblk -f

   # FIRST TIME ONLY on a brand-new blank volume (SKIP if re-attaching an existing volume!):
   sudo mkfs.ext4 -L alramlah-data /dev/disk/by-id/<VOLUME_DEVICE_ID>

   # Mount persistently by UUID at /var/lib/alramlah
   sudo mkdir -p /var/lib/alramlah
   VOLUME_UUID="$(sudo blkid -s UUID -o value /dev/disk/by-id/<VOLUME_DEVICE_ID>)"
   echo "UUID=${VOLUME_UUID} /var/lib/alramlah ext4 defaults,noatime,nofail 0 2" | sudo tee -a /etc/fstab
   sudo mount -a
   df -h /var/lib/alramlah

   # Add 2 GB swapfile with low swappiness for npm ci / tsc headroom
   sudo fallocate -l 2G /swapfile
   sudo chmod 600 /swapfile
   sudo mkswap /swapfile
   sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-alramlah-swap.conf
   sudo sysctl --system

   # Prefer the single static IPv4 for all outbound B2B portal traffic
   echo 'precedence ::ffff:0:0/96  100' | sudo tee -a /etc/gai.conf

   # Enforce SSH key-only access (disable root password & password auth)
   sudo tee /etc/ssh/sshd_config.d/99-alramlah-hardening.conf >/dev/null <<'EOF'
   PermitRootLogin no
   PasswordAuthentication no
   KbdInteractiveAuthentication no
   PubkeyAuthentication yes
   X11Forwarding no
   AllowTcpForwarding local
   EOF
   sudo sshd -t && sudo systemctl reload ssh
   ```
   *(Note: `AllowTcpForwarding local` permits `ssh -L` local tunnels for loopback-only UpSky/TFC session refreshes while keeping `GatewayPorts no` default so forwarded ports never bind `0.0.0.0`.)*

### 2.2 Clone Manifests & Run `provision-sync-vm.sh`

1. **Clone `al-ramlah-travels` into `/opt/alramlah/al-ramlah-travels`** and run the idempotent bootstrap script [`web/ops/linux-sync-vm/scripts/provision-sync-vm.sh`](../../../ops/linux-sync-vm/scripts/provision-sync-vm.sh):
   ```bash
   sudo mkdir -p /opt/alramlah
   sudo git clone <AL_RAMLAH_REPO_URL> /opt/alramlah/al-ramlah-travels
   sudo bash /opt/alramlah/al-ramlah-travels/web/ops/linux-sync-vm/scripts/provision-sync-vm.sh
   ```
   What `provision-sync-vm.sh` automates idempotently (safe to re-run later with `--skip-packages` to refresh units/symlinks/perms without touching apt):
   - Creates dedicated non-root user `alramlah`, enables `loginctl enable-linger alramlah`, and configures cgroup v2 `Delegate=cpu cpuset io memory pids` for `user@.service`.
   - Installs Node 22 LTS, non-Snap `google-chrome-stable` `.deb` (avoiding Ubuntu 24.04 Snap confinement on `/var/lib/alramlah`), `xvfb`, `x11vnc`, `chrony`, `ufw` (default deny incoming, OpenSSH only), `fail2ban`, `unattended-upgrades`, `age`, `jq`, and `iproute2`.
   - Prepares `/opt/alramlah` (`0750`), `/var/lib/alramlah/{vendor-sync,mcp,chromium,exports,backups}` (`0700`), and `/etc/alramlah/env` (`0700`), creates all `~/.*` and `chrome-profile` symlinks, seeds missing `0600` `.env` templates from [`web/ops/linux-sync-vm/env/`](../../../ops/linux-sync-vm/env/vendor-sync.env.example), installs all 14 systemd user units to `/home/alramlah/.config/systemd/user/`, and initializes `/var/lib/alramlah/vendor-sync/config.json` **paused** (`"enabled": false`).
2. **Authorize your operator Ed25519 SSH public key for user `alramlah`** and fix ownership of the initial repo clone:
   ```bash
   sudo chown -R alramlah:alramlah /opt/alramlah/al-ramlah-travels
   sudo install -d -m 0700 -o alramlah -g alramlah /home/alramlah/.ssh
   sudo cp ~/.ssh/authorized_keys /home/alramlah/.ssh/authorized_keys
   sudo chown alramlah:alramlah /home/alramlah/.ssh/authorized_keys
   sudo chmod 600 /home/alramlah/.ssh/authorized_keys
   ```
3. **Reconnect via SSH directly as `alramlah`** (required so `XDG_RUNTIME_DIR=/run/user/$(id -u)` and the systemd user D-Bus session are active cleanly):
   ```bash
   ssh alramlah@<STATIC_IP>
   ```

### 2.3 Clone & Build `web/` and All 7 Sibling `*-mcp` Repos Under `/opt/alramlah/`

Run strictly as user `alramlah`:

```bash
# 1. Install web dependencies for the canonical runner (no Next.js build needed on sync VM)
cd /opt/alramlah/al-ramlah-travels/web
npm ci

# 2. Clone and build all 7 sibling MCP coordinators under /opt/alramlah/
cd /opt/alramlah
for repo in upsky-mcp saer-mcp tfctours-mcp jinnah-travels-mcp rahimia-mcp kpttravels-mcp skypass-mcp; do
  if [[ ! -d "/opt/alramlah/${repo}" ]]; then
    git clone "<ORG_GIT_BASE>/${repo}.git" "/opt/alramlah/${repo}"
  fi
  (cd "/opt/alramlah/${repo}" && npm ci && npm run build)
done

# Confirm every canonical dist/index.js entrypoint exists
ls -l /opt/alramlah/*-mcp/dist/index.js
```

### 2.4 Populate `/etc/alramlah/env/*.env` (`chmod 600`, Zero Shell History / Zero Git)

`provision-sync-vm.sh` seeded all 8 placeholder files under `/etc/alramlah/env/` (`chmod 600`) from `web/ops/linux-sync-vm/env/*.env.example`. Populate them interactively with shell history disabled so zero credentials ever hit `~/.bash_history`:

```bash
unset HISTFILE
chmod 700 /etc/alramlah/env
chmod 600 /etc/alramlah/env/*.env

# Edit each file with nano/vi (replace all REPLACE_WITH_* placeholders):
nano /etc/alramlah/env/vendor-sync.env      # Set VENDOR_SYNC_TOKEN (>= 24 chars); KEEP ALRAMLAH_SYNC_CONFIRMED_HOST= BLANK until Step 2.7!
nano /etc/alramlah/env/mcp-upsky.env        # UPSKY_AGENT_CODE, UPSKY_EMAIL, UPSKY_PASSWORD (keep UPSKY_MCP_CREDENTIALS_FILE=/etc/alramlah/env/mcp-upsky.env)
nano /etc/alramlah/env/mcp-saer.env         # SAER_EMAIL, SAER_PASSWORD (keep SAER_RAW_ALREADY_NET=true, SAER_MCP_HOURLY_CAP=90)
nano /etc/alramlah/env/mcp-tfctours.env     # TFC_EMAIL, TFC_PASSWORD (keep TFC_MCP_* prefix & TFC_MCP_CREDENTIALS_FILE=/etc/alramlah/env/mcp-tfctours.env)
nano /etc/alramlah/env/mcp-jinnah.env       # No portal credentials required (public GET-only API)
nano /etc/alramlah/env/mcp-rahimia.env      # RAHIMIA_USERNAME, RAHIMIA_PASSWORD
nano /etc/alramlah/env/mcp-kpttravels.env   # KPT_EMAIL, KPT_PASSWORD; uncomment KPT_TOTP_SECRET for Mode A OR leave commented for Mode B
nano /etc/alramlah/env/mcp-skypass.env      # SKYPASS_EMAIL, SKYPASS_PASSWORD

# Verify zero placeholders remain (ignore comments) and strict 0600 permissions
grep -n 'REPLACE_WITH_' /etc/alramlah/env/*.env || echo "All placeholders replaced."
stat -c '%a %U:%G %n' /etc/alramlah/env /etc/alramlah/env/*.env
```

### 2.5 Start Coordinators, Verify `healthcheck-sync-vm.sh` & Run Safe Dry-Run

```bash
# 1. Reload systemd user manager and start all 7 MCP coordinators + 2 CDP browsers + nightly backup timer
systemctl --user daemon-reload
systemctl --user enable --now alramlah-mcp-coordinators.target
systemctl --user enable --now alramlah-sync-backup.timer

# 2. Run strictly read-only VM health diagnostics (0 writes, 0 upstream portal hits)
#    Expect 0 failure(s); 1 warning for paused alramlah-vendor-sync.timer is normal pre-cutover.
bash /opt/alramlah/al-ramlah-travels/web/ops/linux-sync-vm/scripts/healthcheck-sync-vm.sh

# 3. Complete initial interactive sign-ins if needed before dry-run:
#    - UpSky & TFC Tours: see Section 3.2 if Cloudflare/login is required on the new static IPv4.
#    - KPT Travels Mode B (no KPT_TOTP_SECRET): run morning SSH login per Section 3.1.

# 4. Run ONE calm manual dry-run (0 HTTP writes to production; loads env only in subshell)
(
  set -a
  source /etc/alramlah/env/vendor-sync.env
  set +a
  cd /opt/alramlah/al-ramlah-travels/web
  npm run vendor:sync -- run --manual --dry-run --confirm-target=alramlahtravels.com
)
```

Confirm the dry-run fetches `GET https://alramlahtravels.com/api/admin/vendor-sync/config` (`200 OK`), talks to the active loopback coordinators, and exits `0` with zero ingestion POSTs.

### 2.6 CRITICAL — Windows Laptop Decommission Checklist (Prevent Split-Brain & WAF Bans)

> [!CAUTION]
> **NEVER enable `alramlah-vendor-sync.timer` on the Linux Cloud VM until the Windows laptop Task Scheduler job is completely uninstalled.** Running both hosts concurrently double-polls all 7 portals from two different IP addresses, causing immediate KPT 2FA kickouts, SAER hourly quota breaches, Sucuri/Cloudflare WAF bans, and concurrent write races on `vendor_sync_items`.

Execute on the old Windows laptop in **Windows PowerShell 5.1**:

```powershell
Set-Location c:\dev\al-ramlah-travels\web

# 1. Pause local config.json and completely remove the Windows Scheduled Task
npm run vendor:sync -- pause
npm run vendor:sync -- schedule:uninstall

# 2. Verify scheduler reports installed: false / not_installed
npm run vendor:sync -- schedule:status

# 3. Double-check Windows Task Scheduler has zero Al Ramlah sync tasks remaining
Get-ScheduledTask -TaskName "*AlRamlah*" -ErrorAction SilentlyContinue
```

- [ ] `npm run vendor:sync -- schedule:status` reports `installed: false` / `not_installed`.
- [ ] `Get-ScheduledTask -TaskName "*AlRamlah*"` returns zero tasks.
- [ ] All local MCP coordinator terminals (`:8788`–`:8794`) and dedicated UpSky/TFC Chrome CDP windows (`:9334`, `:9336`) on the laptop are closed.
- [ ] *(Optional)* Copy existing `~/.alramlah-vendor-sync/state.json` (excluding `sync.lock`) to the VM only if preserving historical delta hashes; otherwise let the VM hydrate cleanly on first live cycle.

### 2.7 Authorize Production Target & Enable VM Timer

Only after **both** Section 2.5 (healthcheck + dry-run pass) and Section 2.6 (Windows laptop decommissioned) are verified:

```bash
# 1. Authorize production host in /etc/alramlah/env/vendor-sync.env
#    Set: ALRAMLAH_SYNC_CONFIRMED_HOST=alramlahtravels.com
nano /etc/alramlah/env/vendor-sync.env
chmod 600 /etc/alramlah/env/vendor-sync.env

# 2. Unpause local config.json (enabled: true) and enable the managed 45-minute systemd timer
cd /opt/alramlah/al-ramlah-travels/web
npm run vendor:sync -- resume
systemctl --user enable --now alramlah-vendor-sync.timer

# 3. Verify timer is active & armed (NEVER run schedule:install!)
npm run vendor:sync -- schedule:status
bash /opt/alramlah/al-ramlah-travels/web/ops/linux-sync-vm/scripts/healthcheck-sync-vm.sh
```

Finally, open **`https://alramlahtravels.com/admin/studio`** as `super_admin`, enable **Global Sync (`globalEnabled = true`)**, confirm active suppliers and publish flags, and monitor the first scheduled cycle in `journalctl --user -u alramlah-vendor-sync.service -f`.

---

## 3. Session & Auth Refresh Over SSH (Per-Vendor Procedures)

### 3.1 KPT Travels (`:8793`, `alramlah-mcp-kpttravels.service`, Pure HTTP + Dual TOTP)

KPT (`https://b2b-kpttravels.com/agent-login.php`) uses `redirect: "manual"`, hard-blocks `/` and `/index.php` (`KPT-BUG-01` HTTP 500), enforces a **strict 1-attempt submit** (`0` retries -> 60m `totp_required` cooldown), and persists a 24-hour `trust_device=1` session in `/var/lib/alramlah/mcp/kpttravels/session.json` (`0600`).

#### Mode A — Unattended RFC 6238 TOTP (`KPT_TOTP_SECRET` Configured)

1. **Verify `chrony` NTP offset is `< 5.0s`** (KPT enforces an internal `<= 15s` local-vs-HTTP-`Date` clock-skew guard plus `< 3s` step-boundary wait before generating codes):
   ```bash
   chronyc tracking
   chronyc sources -v
   timedatectl status
   ```
   Look for `System time : 0.000xxxxxx seconds fast/slow of NTP time` (`< 5.0s`).
2. **Diagnose clock-skew `totp_required` failures**:
   - Inspect `/var/lib/alramlah/mcp/kpttravels/cooldown.json` and `journalctl --user -u alramlah-mcp-kpttravels.service -n 80 --no-pager`.
   - If NTP drifted (e.g., after VM suspend/resume), force an immediate step as sudoer (`sudo chronyc makestep && sudo systemctl restart chrony`), verify `< 5.0s` offset, and wait for the 60m cooldown to clear (or restart after verifying root cause).
3. **Rotate `KPT_TOTP_SECRET`**:
   ```bash
   unset HISTFILE
   nano /etc/alramlah/env/mcp-kpttravels.env   # Update KPT_TOTP_SECRET (Base32)
   chmod 600 /etc/alramlah/env/mcp-kpttravels.env
   rm -f /var/lib/alramlah/mcp/kpttravels/session.json
   systemctl --user restart alramlah-mcp-kpttravels.service
   curl -fsS http://127.0.0.1:8793/api/health
   ```

#### Mode B — Zero-Seed 24-Hour Morning Login Over SSH (`totp_manual_24h`)

When `KPT_TOTP_SECRET` is intentionally omitted from `/etc/alramlah/env/mcp-kpttravels.env`, automated sync fast-fails cleanly with **0 retries** and a 60m `totp_required` cooldown once the 24-hour trusted-device cookie expires, surfacing a `totp_required` alert in `/admin/studio`. *(Note: `kpttravels-mcp` error strings mention a Windows path hint — ignore it and run the exact Linux command below.)*

```bash
ssh alramlah@<STATIC_IP>
cd /opt/alramlah/kpttravels-mcp
KPTTRAVELS_MCP_ENV_FILE=/etc/alramlah/env/mcp-kpttravels.env \
KPTTRAVELS_MCP_HOME=/var/lib/alramlah/mcp/kpttravels \
npm run login
```

1. Enter the fresh 6-digit Google Authenticator code when prompted on stdin.
2. `npm run login` clears any stale `totp_required` cooldown file, submits the code once (`trust_device=1`), verifies `/users/index.php`, and writes `/var/lib/alramlah/mcp/kpttravels/session.json` (`0600`, `24h` TTL).
3. Confirm recovery:
   ```bash
   systemctl --user restart alramlah-mcp-kpttravels.service
   curl -fsS http://127.0.0.1:8793/api/health
   cd /opt/alramlah/al-ramlah-travels/web && npm run vendor:sync -- status
   ```
   Verify `kpt` reports no active `totp_required` cooldown (`cooldown.json` absent or expired) and `session.json` has a fresh timestamp.

### 3.2 UpSky (`:8788` / CDP `:9334`) & TFC Tours (`:8790` / CDP `:9336`) — CDP Session / Cloudflare Refresh Over SSH

> [!CAUTION]
> **Loopback-Only SSH Tunnel Required — Zero Public CDP/VNC Exposure**:
> - **NEVER** expose CDP (`:9334`, `:9336`) or `x11vnc` (`:5904`, `:5906`) on `0.0.0.0`, and **NEVER** open those ports in UFW.
> - **NEVER** run automated scripts to bypass Cloudflare Turnstile or CAPTCHAs. A human operator must complete portal login/Turnstile/OTP manually inside the persistent Chromium profile (`/var/lib/alramlah/chromium/{upsky,tfctours}`) over an SSH local tunnel.

Both `alramlah-cdp-upsky.service` (`DISPLAY=:94`, CDP `127.0.0.1:9334`, profile `/var/lib/alramlah/chromium/upsky`) and `alramlah-cdp-tfctours.service` (`DISPLAY=:96`, CDP `127.0.0.1:9336`, profile `/var/lib/alramlah/chromium/tfctours`) run headed Chrome inside loopback-only Xvfb displays (`-nolisten tcp`) with deterministic `0600` MIT-MAGIC-COOKIE auth files at `/var/lib/alramlah/chromium/{upsky,tfctours}/.Xauthority` (`xvfb-run -f ...`).

#### Option 1 (Recommended) — Ephemeral Loopback `x11vnc` Over SSH Tunnel

1. From your local operator workstation, open an SSH tunnel strictly to loopback:
   - **UpSky (`DISPLAY=:94`)**:
     ```bash
     ssh -L 5904:127.0.0.1:5904 alramlah@<STATIC_IP>
     ```
   - **TFC Tours (`DISPLAY=:96`)**:
     ```bash
     ssh -L 5906:127.0.0.1:5906 alramlah@<STATIC_IP>
     ```
2. Inside the SSH session, launch a one-shot loopback-only `x11vnc` attached to the live Xvfb display (`-auth` authenticates against the unit's `.Xauthority` file; `-localhost` enforces `127.0.0.1`; `-once` terminates `x11vnc` automatically when you close your VNC viewer):
   - **UpSky**:
     ```bash
     x11vnc -display :94 -auth /var/lib/alramlah/chromium/upsky/.Xauthority -localhost -once -rfbport 5904
     ```
   - **TFC Tours**:
     ```bash
     x11vnc -display :96 -auth /var/lib/alramlah/chromium/tfctours/.Xauthority -localhost -once -rfbport 5906
     ```
3. Open a local VNC viewer (TigerVNC / RealVNC) and connect to `127.0.0.1:5904` (UpSky) or `127.0.0.1:5906` (TFC Tours).
4. In the remote Chrome window, navigate to `https://upsky.pk/agent-login.php` (UpSky) or `https://groups.tfctours.com/auth/login` (TFC Tours), complete the Cloudflare Turnstile / OTP / portal login manually as a human operator, and verify the authenticated agent dashboard loads.
5. Disconnect your VNC viewer (`x11vnc` exits immediately due to `-once`).

#### Option 2 (Alternative) — Chrome DevTools `chrome://inspect` Over SSH CDP Tunnel

```bash
# UpSky CDP (:9334)
ssh -N -L 9334:127.0.0.1:9334 alramlah@<STATIC_IP>
# OR TFC Tours CDP (:9336)
ssh -N -L 9336:127.0.0.1:9336 alramlah@<STATIC_IP>
```

Open `chrome://inspect/#devices` in your local Chrome browser -> click **Configure...** -> add `127.0.0.1:9334` (or `127.0.0.1:9336`) -> click **inspect** on the remote tab -> complete login/Turnstile manually -> close the `ssh -N -L` tunnel immediately when finished.

#### Post-Refresh Verification (UpSky & TFC Tours)

```bash
# 1. Confirm persistent profile cookies updated & symlink intact
ls -la /var/lib/alramlah/mcp/upsky/chrome-profile /var/lib/alramlah/chromium/upsky/Default/
ls -la /var/lib/alramlah/mcp/tfctours/chrome-profile /var/lib/alramlah/chromium/tfctours/Default/

# 2. Confirm CDP browser and MCP coordinator health endpoints respond on loopback
curl -fsS http://127.0.0.1:9334/json/version | jq '{Browser, webSocketDebuggerUrl}'
curl -fsS http://127.0.0.1:8788/api/health
curl -fsS http://127.0.0.1:9336/json/version | jq '{Browser, webSocketDebuggerUrl}'
curl -fsS http://127.0.0.1:8790/api/health

# 3. Respect any active WAF cooldown (NEVER force-retry a 429!).
#    Once cooldown is inactive (or after auth_expired refresh), confirm with a read-only dry-run:
(
  set -a; source /etc/alramlah/env/vendor-sync.env; set +a
  cd /opt/alramlah/al-ramlah-travels/web
  npm run vendor:sync -- run --manual --vendor=upsky --dry-run --confirm-target=alramlahtravels.com
)
```

*(Note: Both `upsky-mcp` and `tfctours-mcp` read auto-login credentials exclusively from `UPSKY_MCP_CREDENTIALS_FILE` / `TFC_MCP_CREDENTIALS_FILE`, not `process.env`. If `auth_expired` recurs on every run, verify `/etc/alramlah/env/mcp-upsky.env` or `/etc/alramlah/env/mcp-tfctours.env` has valid credentials and `0600` permissions.)*

### 3.3 Pure-HTTP Vendors (`saer` `:8789`, `jinnah` `:8791`, `rahimia` `:8792`, `skypass` `:8794`)

All four pure-HTTP vendors run independently without Chromium/CDP. Restarting one coordinator rotates only its ephemeral `<HOME>/token` and never disturbs the other 6 vendors:

```bash
systemctl --user restart alramlah-mcp-<vendor>.service
curl -fsS http://127.0.0.1:<port>/api/health
```

- **SAER.PK (`:8789`, `alramlah-mcp-saer.service`, Direct HTTP v2.1)**:
  - **`:59..:03` `502` `transient_reload` vs `waf_cooldown`**: SAER performs brief hourly reloads at minutes `:59`–`:03` PKT. `saer-mcp` returns structured `502` `TRANSIENT_RELOAD`, and the runner schedules an automatic **`4m` deferral** (`deferredUntilIso`, status `partial`, **no** 60m WAF ban). No operator action is needed for `transient_reload`.
  - **Rolling Quota & `waf_cooldown`**: `saer-mcp` enforces persistent caps in `/var/lib/alramlah/mcp/saer/quota.json` (`90 req/hr` via `SAER_MCP_HOURLY_CAP`, max `120`; `60/hr` `/flight-board`; `5/min`). If `waf_cooldown` opens, let `cooldown.json` expire naturally (`>= 60m` or `Retry-After + 120s`).
  - **`auth_expired` / `totp_required`**: Inspect `journalctl --user -u alramlah-mcp-saer.service -n 80` and `/var/lib/alramlah/mcp/saer/session.json`. SAER auto-refreshes its Bearer JWT at `exp - now <= 15m` via `POST /api/auth/refresh`. If credentials changed, update `SAER_EMAIL`/`SAER_PASSWORD` in `/etc/alramlah/env/mcp-saer.env`, delete stale `session.json`, and restart `alramlah-mcp-saer.service`.
- **SkyPass (`:8794`, `alramlah-mcp-skypass.service`, Laravel + Sucuri)**:
  - **`auth_expired`**: `skypass-mcp` stores a 2-hour `skypass_travel_tours_session` + `XSRF-TOKEN` in `/var/lib/alramlah/mcp/skypass/session.json` (`0600`) and a 6-hour `seat-cache.json`. If password rotated, update `SKYPASS_EMAIL`/`SKYPASS_PASSWORD` in `/etc/alramlah/env/mcp-skypass.env`, remove `session.json`, and restart `alramlah-mcp-skypass.service`.
  - **Sucuri `waf_cooldown`**: Enforces `4–14s` jitter and sliding cap `<= 5 req/60s` (`skypassair.com` hard-blocked). On Sucuri `403`/challenge, **0 retries** occur and a 60m cooldown opens. Wait out the cooldown; if the static IPv4 ever gets repeatedly challenged by Sucuri, disable `skypass` temporarily in `/admin/studio` (`isActive = false`) while investigating with SkyPass support.
- **Rahimia (`:8792`, `alramlah-mcp-rahimia.service`, ASP.NET Forms Auth)**:
  - Uses an in-memory `.ASPXAUTH` cookie jar (`GET /CRM/Login.aspx` -> masked `GET /CRM/LoginVerify.aspx`) and auto-relogins once on `302`/`401`/`{Logout}`. On `auth_expired`, verify `RAHIMIA_USERNAME`/`RAHIMIA_PASSWORD` in `/etc/alramlah/env/mcp-rahimia.env` and restart `alramlah-mcp-rahimia.service`.
- **Jinnah (`:8791`, `alramlah-mcp-jinnah.service`, Public GET-Only API)**:
  - Zero login/cookies (`https://api.jinnahtravel.com/api/v1`). Opens a `15m` `ratelimit_low` cooldown whenever `ratelimit-remaining <= 10`, or `60m` on `429`/`403`/`5xx`/CF. Always let cooldowns expire naturally; restart `alramlah-mcp-jinnah.service` only if the daemon is unreachable or missing `/var/lib/alramlah/mcp/jinnah/token`.

---

## 4. Remote Pause, Resume & Cadence Operations via Admin Studio (`/admin/studio`)

Day-to-day control requires **zero SSH**. Before every scheduled or manual `run`/`bootstrap`, the VM runner calls `GET https://alramlahtravels.com/api/admin/vendor-sync/config` (`Authorization: Bearer <VENDOR_SYNC_TOKEN>`) and **fails closed** (`exitCode: 1`, `0` MCP calls) if the endpoint is unreachable, returns non-200, or the token is `< 24` chars.

### 4.1 Live Control Plane Parameters Governed from `/admin/studio`

| Studio Setting | Backing Action / Table | Effect on Linux Cloud Sync VM |
| :--- | :--- | :--- |
| **Global Sync (`globalEnabled`)** | `updateVendorSyncSettingsAction` (`vendor_sync_settings`) | `false` -> scheduled timer ticks exit `0` (`skippedReason: "paused"`) with `0` MCP calls. |
| **Agency Hours (`windowStartPkt`, `windowEndPkt`)** | `vendor_sync_settings` (`09:00`–`23:00` PKT default) | Enforced pre-lock, post-jitter (`0..3m`), and before every vendor in Wave 0. |
| **Cadence (`cadenceMinutes`)** | `vendor_sync_settings` (`15..720`, default `45`) | Checked against persisted `state.vendors[v].lastRunAtIso` on `--scheduled`; rotates fairness via `roundRobinCursor`. |
| **Drop Breaker (`dropBreakerRatio`, `dropBreakerConfirmations`)** | `vendor_sync_settings` (`0.5`, `2` defaults) | Suppresses destructive reconciliation until 2 consecutive low-ratio scans confirm contraction. |
| **Per-Supplier `isActive`** | `toggleSupplierSyncFlagsAction` (`suppliers`) | `false` skips vendor before any coordinator/network hit (`skippedReason: "vendor_disabled"`). |
| **Per-Supplier `autoPublishPackages` / `autoPublishTickets`** | `suppliers` | Controls mode-prefixed SHA-256 hashes (`pub:` vs `stg:`) and auto-invalidates on mode flips. |

### 4.2 Emergency Hard-Stop: Admin Studio vs SSH

- **Remote Pause (Zero SSH — Recommended First)**: Open `/admin/studio` -> toggle **Global Sync = Paused** (or disable a single supplier via `isActive = false`). Takes effect cleanly before the next vendor/cycle without aborting an in-flight chunk mid-write.
- **Immediate In-Flight Hard-Stop Over SSH (Incident / Runaway)**:
  ```bash
  ssh alramlah@<STATIC_IP>
  systemctl --user stop alramlah-vendor-sync.timer
  systemctl --user stop alramlah-vendor-sync.service   # Sends SIGTERM -> releases sync.lock cleanly
  cd /opt/alramlah/al-ramlah-travels/web && npm run vendor:sync -- pause
  ```

### 4.3 Triaging the 9 Studio Alerts, Staged/Quarantined Items & Stuck Cooldowns

| Studio Alert Badge | Root Cause | Operator Action |
| :--- | :--- | :--- |
| `runner_stale` | No telemetry for `> 2× cadenceMinutes` inside active PKT window while `globalEnabled: true` | SSH into VM -> run `healthcheck-sync-vm.sh`, check `alramlah-vendor-sync.timer`, `sync.lock`, and `journalctl --user -u alramlah-vendor-sync.service`. |
| `auth_expired` | HTTP `401` or portal login redirect (`0` retries, no 60m ban) | Refresh session/credentials per Section 3 (`3.2` for UpSky/TFC; `3.3` for SAER/Rahimia/SkyPass). |
| `totp_required` | KPT (or SAER) 2FA challenge / clock skew (`0` retries, 60m cooldown) | Run KPT Mode A `chrony` check or Mode B `npm run login` over SSH per Section 3.1. |
| `waf_cooldown` / `cooldown` | Upstream `429`/`403`/`5xx`/Cloudflare/Sucuri/Jinnah low-ratelimit (`>= 60m` or `15m`) | **Wait out cooldown naturally** — never delete `cooldown.json` to force-retry a `429`! If repeated on UpSky/TFC, solve Turnstile manually via SSH tunnel (Section 3.2) once cooldown nears expiry. |
| `drop_breaker` | Healthy scan dropped `< 50%` vs previous active catalog (`E-037`) | Inspect portal & logs (Section 5.3); let `confirmation 2/2` proceed if seasonal, or override with `--force-reconcile`. |
| `discount_canary` | Sudden suspicious price collapse detected during ingestion | Inspect affected `staged` / `quarantined` rows in `/admin/studio` before approving/publishing; verify `commissionDeductionPkr` and `SAER_RAW_ALREADY_NET`. |
| `partial_chunk_failure` | Mid-chunk HTTP error posting to `/api/admin/vendor-sync` | Partial telemetry & `needsRevalidation: true` are preserved automatically; inspect Vercel/API logs and let next cycle self-heal cache via `/revalidate`. |
| `failed` | Unclassified RPC/coordinator/runtime error (e.g., `COORDINATOR_OFFLINE_CDP_BLOCKED`, `rpc_timeout`) | Run `healthcheck-sync-vm.sh` and inspect `journalctl --user -u alramlah-mcp-<vendor>.service`. |

- **Quarantined & Staged Items**: Malformed upstream rows land in `/admin/studio` with `status = "quarantined"` and are **never** committed into `state.json` hashes (`quarantinedRefs[]`), so fixed upstream rows re-ingest automatically on the next cycle. `staged` items (including `backup_standby` resold items or `--stage-only` runs) can be reviewed and published from `/admin/studio`.
- **Clearing a Verified Non-WAF Stuck Cooldown**: Only clear a cooldown file after fixing a **non-WAF** condition (such as KPT Mode B `npm run login`, which clears `cooldown.json` automatically). Never delete a `waf_cooldown` file to hammer a rate-limiting portal.

---

## 5. Log Inspection, Lock Triage & Health Diagnostics

### 5.1 Standard Diagnostic Commands (Strictly Read-Only)

```bash
# 1. Full VM health check (7 MCP /api/health + 0600 tokens, 2 CDP /json/version, loopback sockets, systemd, chrony, perms, status)
bash /opt/alramlah/al-ramlah-travels/web/ops/linux-sync-vm/scripts/healthcheck-sync-vm.sh

# 2. Canonical runner status & timer schedule (0 network calls)
cd /opt/alramlah/al-ramlah-travels/web
npm run vendor:sync -- status
npm run vendor:sync -- schedule:status

# 3. Inspect systemd user journals (runner, individual MCPs, CDP browsers, nightly backup)
journalctl --user -u alramlah-vendor-sync.service -n 100 --no-pager
journalctl --user -u alramlah-mcp-saer.service -n 100 --no-pager
journalctl --user -u alramlah-cdp-upsky.service -n 80 --no-pager
journalctl --user -u alramlah-sync-backup.service -n 50 --no-pager

# 4. Inspect scrubbed rotating JSONL runner log (3 × 5 MB)
tail -n 30 /var/lib/alramlah/vendor-sync/logs/vendor-sync.jsonl | jq .
```

### 5.2 Stale `sync.lock` Inspection & Recovery (`15m` Silent Heartbeat TTL)

`state-store.ts` acquires `/var/lib/alramlah/vendor-sync/sync.lock` exclusively (`"wx"`) with `{ lockId, pid, hostname, acquiredAtIso, heartbeatAtMs, heartbeatAtIso }`. During every MCP RPC and chunk POST, `renewSyncLockHeartbeat()` refreshes `heartbeatAtMs` (and `mtime`) so legitimate long `--manual` or `bootstrap` runs (`> 50m`) are never stolen. Stale locks are auto-reclaimed when `heartbeatAtMs` is silent for **`>= 15 minutes`** (`DEFAULT_LOCK_STALE_MS = 900_000`) or when the recorded same-host non-PID-1 process is dead.

> [!WARNING]
> **NEVER run `rm /var/lib/alramlah/vendor-sync/sync.lock` blindly while a runner process is alive.** Removing an active lock allows a second overlapping runner to launch concurrently, violating `concurrency = 1` (`CONST-SYNC-02`).

Safe lock triage sequence:

```bash
# 1. Inspect lock payload and systemd service state
cat /var/lib/alramlah/vendor-sync/sync.lock
systemctl --user is-active alramlah-vendor-sync.service

# 2. Check whether the PID recorded in sync.lock is actually alive
LOCK_PID="$(jq -r '.pid // empty' /var/lib/alramlah/vendor-sync/sync.lock)"
ps -p "${LOCK_PID}" -o pid,ppid,etime,cmd || echo "PID ${LOCK_PID} is dead (safe for auto-reclaim)"
```

- If `alramlah-vendor-sync.service` is `activating`/`active` and `ps` shows a live `tsx scripts/vendor-sync.ts` process with a recent `heartbeatAtIso` (`< 15m`), **do nothing** — wait for the run to finish cleanly within the `34m` soft / `42m` hard (`TimeoutStartSec=2520`) budget.
- If `ps` confirms the PID is dead, the next scheduled or manual run will atomically reclaim the stale lock via `.reclaim` without manual deletion. Only remove `sync.lock` manually if `systemctl --user is-active alramlah-vendor-sync.service` is `inactive` **and** `ps` confirms no `vendor-sync.ts` process exists **and** the lock file is corrupt.

### 5.3 `> 50%` 2-Scan Drop-Ratio Breaker & Corrupt `state.json` Triage

- **Drop-Ratio Breaker (`E-037`)**: When `prevActive >= 10` and a healthy scan returns `< 50%` (`dropBreakerRatio = 0.5`) of prior active packages or tickets, reconciliation is suppressed (`confirmation 1/2`) so a silent upstream outage cannot close half the storefront catalog.
  1. Check coordinator logs (`journalctl --user -u alramlah-mcp-<vendor>.service -n 100`) and run a single-vendor `--dry-run` to distinguish a genuine seasonal drop (e.g., post-Ramadan dates expiring) from a broken parser or partial session.
  2. If genuine, either allow the next scheduled cycle to confirm (`confirmation 2/2`, automatically unlocking reconciliation) or override explicitly once:
     ```bash
     (
       set -a; source /etc/alramlah/env/vendor-sync.env; set +a
       cd /opt/alramlah/al-ramlah-travels/web
       npm run vendor:sync -- run --manual --vendor=<vendor> --force-reconcile --confirm-target=alramlahtravels.com
     )
     ```
- **Corrupt `state.json` Recovery**: Every `saveState()` rotates the previous validated `state.json` to `state.json.bak`. If `state.json` is corrupt, `loadOrInitState()` restores from `state.json.bak` automatically. If **both** are corrupt, the runner archives `state.json.corrupt.<ts>` and hard-aborts (refusing to wipe cooldowns/hashes) — restore the latest clean archive per Section 6.3.

---

## 6. Backup, Restore & Disaster Recovery (`~/.alramlah-vendor-sync/` & Persistent MCP State)

### 6.1 Automated Nightly Backup (`alramlah-sync-backup.timer` + `backup-sync-state.sh`)

[`alramlah-sync-backup.timer`](../../../ops/linux-sync-vm/systemd/alramlah-sync-backup.timer) triggers [`backup-sync-state.sh`](../../../ops/linux-sync-vm/scripts/backup-sync-state.sh) nightly at **`03:15 PKT` (`22:15:00 UTC` + up to `10min` jitter)** — safely inside the `23:00`–`09:00` PKT quiet window when scheduled sync is idle.

- **Included**: `/var/lib/alramlah/vendor-sync/` (`config.json`, `state.json`, `state.json.bak`, `saer-deep-cache.json`, `jinnah-packages-cache.json`), `/var/lib/alramlah/mcp/` (all 7 vendors' `session.json`, `cooldown.json`, `pacing-state.json`, `quota.json`, `seat-cache.json`), and compact UpSky/TFC Chromium cookie/storage metadata (`Local State`, `Default/Cookies`, `Default/Preferences`, `Default/Network`, `Default/Local Storage`).
- **Explicitly Excluded**: `*sync.lock*`, `*.tmp`, `*.lock`, `vendor-sync/logs/*`, ephemeral per-boot `mcp/*/token` files, `mcp/*/chrome-profile` symlinks, and large browser caches (`Cache*`, `Code Cache*`, `GPUCache*`).
- **Hygiene & Retention**: Enforces `umask 077`, `chmod 600`, and automatic pruning of local archives older than `ALRAMLAH_BACKUP_RETENTION_DAYS=14`.

Trigger an on-demand backup anytime (e.g., before OS/code upgrades):

```bash
bash /opt/alramlah/al-ramlah-travels/web/ops/linux-sync-vm/scripts/backup-sync-state.sh backup
ls -lh /var/lib/alramlah/backups/
```

### 6.2 Mandatory Encryption for Off-Box Backups (Private R2/S3 or Encrypted SSH Pull)

> [!CAUTION]
> **NEVER upload plaintext `.tar.gz` backups off-box or into any public R2 prefix (`CONST-SEC-06`).** State backups contain live B2B JWTs (`session.json`) and authenticated Chromium cookie databases (`Default/Cookies`). Always enable `age` (recommended) or `gpg` AES-256 encryption before copying archives off the VM.

1. **Enable `age` public-key encryption** (zero decryption private key stored on the VM!):
   - Generate an `age` keypair on your offline operator workstation (`age-keygen -o alramlah-sync-backup-age.key`) and store the private key in the Founder's offline password vault.
   - Add the **public** recipient (`age1...`) to `/etc/alramlah/env/vendor-sync.env`:
     ```dotenv
     ALRAMLAH_BACKUP_ENCRYPT=age
     ALRAMLAH_BACKUP_AGE_RECIPIENT=age1<OPERATOR_PUBLIC_RECIPIENT>
     ```
   - *(Alternative: symmetric AES-256 `gpg` with `ALRAMLAH_BACKUP_ENCRYPT=gpg` and a `0600` passphrase file at `ALRAMLAH_BACKUP_GPG_PASSPHRASE_FILE=/etc/alramlah/env/backup-gpg-passphrase.key`.)*
2. **Off-box replication options**:
   - **Encrypted SSH Pull (Zero Cloud Credentials on VM)**: Pull the latest `.tar.gz.age` archive weekly/daily from your operator workstation via `scp alramlah@<STATIC_IP>:/var/lib/alramlah/backups/alramlah-sync-state-*.tar.gz.age ./alramlah-vm-backups/`.
   - **Dedicated Private R2/S3 Bucket**: Sync only encrypted `*.tar.gz.age` (or `*.tar.gz.gpg`) files to a **dedicated private** R2/S3 bucket (never `R2_PUBLIC_URL` prefixes `cms/`, `hotels/`, `posters/`) using a write-only scoped key stored `0600` under `/etc/alramlah/env/`.

### 6.3 Step-by-Step VM Rebuild & Restore Drill

1. **Pause Global Sync** in `/admin/studio` (`globalEnabled = false`).
2. **Provision replacement Ubuntu 24.04 LTS VM**:
   - Re-attach the existing **Static / Reserved IPv4**.
   - If the `20 GB` persistent volume survived, re-attach and mount it at `/var/lib/alramlah` (skip `mkfs.ext4`!), then re-run Sections 2.2–2.4 and jump to Step 5.
   - If rebuilding from scratch onto a fresh volume, complete Sections 2.1–2.4 (leaving `ALRAMLAH_SYNC_CONFIRMED_HOST=` blank and `alramlah-vendor-sync.timer` disabled).
3. **Ensure all sync & coordinator units are stopped** before restoring (`backup-sync-state.sh restore` hard-refuses if `sync.lock` exists or `alramlah-vendor-sync.service` is active):
   ```bash
   systemctl --user stop alramlah-vendor-sync.timer alramlah-vendor-sync.service alramlah-mcp-coordinators.target || true
   ```
4. **Decrypt and restore the latest archive** into `/var/lib/alramlah`:
   ```bash
   # Example for age-encrypted archive (place operator identity file temporarily with chmod 600, shred/rm immediately after restore!)
   ALRAMLAH_BACKUP_AGE_IDENTITY=/tmp/restore-age-identity.key \
   bash /opt/alramlah/al-ramlah-travels/web/ops/linux-sync-vm/scripts/backup-sync-state.sh restore \
     /var/lib/alramlah/backups/alramlah-sync-state-<TIMESTAMP>.tar.gz.age
   rm -f /tmp/restore-age-identity.key
   ```
   *(For `.tar.gz.gpg`, pass `ALRAMLAH_BACKUP_GPG_PASSPHRASE_FILE=...`; for local `.tar.gz`, invoke `restore <archive>` directly. `backup-sync-state.sh` automatically strips any stale `sync.lock` or boot `token` files and re-enforces `0700`/`0600` permissions.)*
5. **Post-Restore Verification**:
   ```bash
   systemctl --user daemon-reload
   systemctl --user enable --now alramlah-mcp-coordinators.target
   systemctl --user enable --now alramlah-sync-backup.timer
   bash /opt/alramlah/al-ramlah-travels/web/ops/linux-sync-vm/scripts/healthcheck-sync-vm.sh

   # Confirm restored hashes/cooldowns and run one dry-run (0 production writes)
   (
     set -a; source /etc/alramlah/env/vendor-sync.env; set +a
     cd /opt/alramlah/al-ramlah-travels/web
     npm run vendor:sync -- status
     npm run vendor:sync -- run --manual --dry-run --confirm-target=alramlahtravels.com
   )
   ```
   Refresh any expired UpSky/TFC/KPT sessions per Section 3, set `ALRAMLAH_SYNC_CONFIRMED_HOST=alramlahtravels.com`, enable `alramlah-vendor-sync.timer`, and resume Global Sync in `/admin/studio`.

---

## 7. Security & Secret Rotation Checklist

Run quarterly (or immediately upon suspected exposure, staff departure, or SSH key loss):

- [ ] **`VENDOR_SYNC_TOKEN` Rotation (Cross-Ref [`RB-03`](RB-03-key-and-token-rotation.md))**:
  1. Pause Global Sync in `/admin/studio`.
  2. Mint a fresh 64-hex CSPRNG token (`openssl rand -hex 32`; minimum `24` chars enforced by `GET /api/admin/vendor-sync/config`).
  3. Update `VENDOR_SYNC_TOKEN` in Vercel Production env (redeploy/refresh only when explicitly authorized by owner).
  4. Update `VENDOR_SYNC_TOKEN` in `/etc/alramlah/env/vendor-sync.env` (`unset HISTFILE`, verify `chmod 600`).
  5. Verify with `( set -a; source /etc/alramlah/env/vendor-sync.env; set +a; cd /opt/alramlah/al-ramlah-travels/web && npm run vendor:sync -- run --manual --dry-run --confirm-target=alramlahtravels.com )` -> confirms `GET /config` returns `200 OK`.
  6. Resume Global Sync in `/admin/studio`.
- [ ] **Per-MCP Ephemeral Token Rotation (`x-*-token`)**:
  - No static tokens exist to manage. Restarting any single coordinator (`systemctl --user restart alramlah-mcp-<vendor>.service`) automatically mints a fresh 48-char hex token at `/var/lib/alramlah/mcp/<vendor>/token` (`0600`).
- [ ] **B2B Portal Password & KPT TOTP Seed Rotation**:
  - Rotate credential on vendor portal -> update `/etc/alramlah/env/mcp-<vendor>.env` (`unset HISTFILE`, `chmod 600`) -> remove stale `/var/lib/alramlah/mcp/<vendor>/session.json` (if present) -> `systemctl --user restart alramlah-mcp-<vendor>.service` -> verify with `curl -fsS http://127.0.0.1:<port>/api/health` and a single-vendor `--dry-run`.
- [ ] **SSH Key Rotation & Network Exposure Audit**:
  - Append new Ed25519 public key to `/home/alramlah/.ssh/authorized_keys`, verify login with the new key in a second terminal, then remove the retired key.
  - Confirm firewall, SSH jail, and loopback-only sockets:
    ```bash
    sudo ufw status verbose
    sudo fail2ban-client status sshd
    ss -ltnH | awk '$4 ~ /:(8788|8789|8790|8791|8792|8793|8794|9334|9336|5904|5906)$/'
    ```
    Every listed socket **must** begin with `127.0.0.1:` (zero `0.0.0.0:` or `[::]:`).
- [ ] **Unattended Security Upgrades & Off-Peak Kernel Reboots**:
  - Verify `/etc/apt/apt.conf.d/50unattended-upgrades` keeps `Unattended-Upgrade::Automatic-Reboot "false";` (or schedules reboots strictly during off-peak `23:00 UTC` / `04:00 PKT` outside `09:00`–`23:00` PKT agency hours) so active sync runs are never killed mid-chunk.
  - When `/var/run/reboot-required` exists, wait for an off-peak window (or pause in `/admin/studio` and confirm `alramlah-vendor-sync.service` is `inactive`), run `sudo reboot`, and verify after boot that `loginctl enable-linger alramlah` automatically restored `alramlah-mcp-coordinators.target` and `healthcheck-sync-vm.sh` passes with `0 failure(s)`.
