#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Al Ramlah Travels — Idempotent Ubuntu 24.04 LTS Cloud Sync VM Bootstrap
# Spec 0073 | CONST-SYNC-01..03 | OD-13 | RB-14
#
# Run as root (sudo bash provision-sync-vm.sh).
# Safe to re-run: preserves existing /etc/alramlah/env/*.env and config.json,
# enforces 0700/0600 secret hygiene, installs systemd user units with linger,
# and keeps automated sync PAUSED BY DEFAULT (enabled: false).
# =============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OPS_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
UNIT_SOURCE_DIR="${OPS_ROOT}/systemd"
ENV_SOURCE_DIR="${OPS_ROOT}/env"

SERVICE_USER="${ALRAMLAH_SERVICE_USER:-alramlah}"
SERVICE_GROUP="${ALRAMLAH_SERVICE_GROUP:-alramlah}"
CODE_ROOT="${ALRAMLAH_CODE_ROOT:-/opt/alramlah}"
DATA_ROOT="${ALRAMLAH_DATA_ROOT:-/var/lib/alramlah}"
ENV_ROOT="${ALRAMLAH_ENV_ROOT:-/etc/alramlah/env}"
SKIP_PACKAGES="false"

usage() {
  cat <<'EOF'
Usage: sudo bash provision-sync-vm.sh [OPTIONS]

Options:
  --skip-packages         Skip apt/NodeSource/Chrome installation (re-apply dirs, symlinks, units, perms)
  --unit-source <dir>     Override systemd unit source directory (default: ../systemd)
  --env-source <dir>      Override .env.example source directory (default: ../env)
  -h, --help              Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-packages)
      SKIP_PACKAGES="true"
      shift
      ;;
    --unit-source)
      UNIT_SOURCE_DIR="$2"
      shift 2
      ;;
    --env-source)
      ENV_SOURCE_DIR="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "[provision] ERROR: Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ "${EUID}" -ne 0 ]]; then
  echo "[provision] ERROR: Must run as root (e.g., sudo bash $0)." >&2
  exit 1
fi

if [[ ! -d "${UNIT_SOURCE_DIR}" ]] || [[ ! -d "${ENV_SOURCE_DIR}" ]]; then
  echo "[provision] ERROR: Missing systemd/ or env/ source directories under ${OPS_ROOT}." >&2
  exit 1
fi

log() {
  printf '[provision] %s\n' "$1"
}

ensure_symlink() {
  local link_path="$1"
  local target_path="$2"

  if [[ -L "${link_path}" ]]; then
    local current_target
    current_target="$(readlink "${link_path}")"
    if [[ "${current_target}" != "${target_path}" ]]; then
      ln -sfn "${target_path}" "${link_path}"
    fi
  elif [[ -d "${link_path}" ]]; then
    if [[ -z "$(ls -A "${link_path}")" ]]; then
      rmdir "${link_path}"
      ln -s "${target_path}" "${link_path}"
    else
      log "WARN: ${link_path} is a non-empty real directory; leaving intact (migrate contents into ${target_path} manually)."
    fi
  elif [[ -e "${link_path}" ]]; then
    log "WARN: ${link_path} exists as a file; leaving intact."
  else
    ln -s "${target_path}" "${link_path}"
  fi
  chown -h "${SERVICE_USER}:${SERVICE_GROUP}" "${link_path}"
}

# 1. Create dedicated non-root service user & enable systemd linger
if ! id -u "${SERVICE_USER}" >/dev/null 2>&1; then
  log "Creating dedicated non-root user '${SERVICE_USER}'..."
  useradd --create-home --shell /bin/bash --user-group "${SERVICE_USER}"
else
  log "User '${SERVICE_USER}' already exists."
fi

SERVICE_HOME="$(getent passwd "${SERVICE_USER}" | cut -d: -f6)"
if [[ -z "${SERVICE_HOME}" ]] || [[ ! -d "${SERVICE_HOME}" ]]; then
  echo "[provision] ERROR: Could not resolve home directory for ${SERVICE_USER}." >&2
  exit 1
fi

log "Enabling systemd linger for '${SERVICE_USER}' so --user units survive logout and reboot..."
loginctl enable-linger "${SERVICE_USER}"

# Ensure systemd delegates cgroup v2 controllers (cpu, memory, pids) to user@.service
install -d -m 0755 /etc/systemd/system/user@.service.d
cat <<'EOF' > /etc/systemd/system/user@.service.d/delegate.conf
[Service]
Delegate=cpu cpuset io memory pids
EOF
systemctl daemon-reload

# 2. Install Ubuntu 24.04 packages (Node 22 LTS, Chrome Stable .deb, Xvfb, chrony, UFW, fail2ban)
if [[ "${SKIP_PACKAGES}" == "false" ]]; then
  if ! command -v apt-get >/dev/null 2>&1; then
    echo "[provision] ERROR: apt-get not found; this bootstrap targets Ubuntu 24.04 LTS." >&2
    exit 1
  fi

  export DEBIAN_FRONTEND=noninteractive
  log "Updating apt cache and installing base system packages..."
  apt-get update -y
  apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    git \
    jq \
    tar \
    gzip \
    chrony \
    ufw \
    fail2ban \
    unattended-upgrades \
    age \
    xvfb \
    x11vnc \
    iproute2

  # Node.js 22 LTS (required by web + all 8 MCP coordinators)
  NEED_NODE="true"
  if command -v node >/dev/null 2>&1; then
    NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
    if [[ "${NODE_MAJOR}" -ge 22 ]]; then
      NEED_NODE="false"
      log "Node.js $(node -v) already satisfies >= 22 LTS."
    fi
  fi
  if [[ "${NEED_NODE}" == "true" ]]; then
    log "Installing Node.js 22 LTS from NodeSource..."
    install -d -m 0755 /etc/apt/keyrings
    curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
      | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
    chmod 0644 /etc/apt/keyrings/nodesource.gpg
    echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" \
      > /etc/apt/sources.list.d/nodesource.list
    apt-get update -y
    apt-get install -y nodejs
  fi

  # Official Google Chrome Stable .deb for UpSky & TFC CDP ONLY (avoids Ubuntu 24.04 Snap confinement on /var/lib/alramlah)
  ARCH="$(dpkg --print-architecture)"
  if [[ "${ARCH}" == "amd64" ]]; then
    if ! command -v google-chrome >/dev/null 2>&1; then
      log "Installing Google Chrome Stable (.deb, non-Snap) for UpSky & TFC CDP services..."
      install -d -m 0755 /etc/apt/keyrings
      curl -fsSL https://dl.google.com/linux/linux_signing_key.pub \
        | gpg --dearmor --yes -o /etc/apt/keyrings/google-chrome.gpg
      chmod 0644 /etc/apt/keyrings/google-chrome.gpg
      echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" \
        > /etc/apt/sources.list.d/google-chrome.list
      apt-get update -y
      apt-get install -y google-chrome-stable
    else
      log "Google Chrome already installed at $(command -v google-chrome)."
    fi
  else
    log "WARN: Architecture '${ARCH}' is not amd64; install Playwright Chromium manually and set UPSKY_MCP_CHROME / TFC_MCP_CHROME in /etc/alramlah/env/mcp-{upsky,tfctours}.env."
  fi

  # Enable NTP (chrony — critical for KPT Travels RFC 6238 TOTP < 5s offset), fail2ban & unattended security updates
  systemctl enable --now chrony
  systemctl enable --now fail2ban
  systemctl enable --now unattended-upgrades

  # UFW firewall: default deny incoming, allow OpenSSH ONLY (all 8 MCPs + 2 CDPs stay loopback 127.0.0.1)
  log "Configuring UFW firewall (default deny incoming, SSH only)..."
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow OpenSSH
  ufw --force enable
else
  log "Skipping package and firewall installation (--skip-packages)."
fi

# 3. Prepare directories with strict least-privilege permissions
log "Preparing ${CODE_ROOT}, ${DATA_ROOT}, and ${ENV_ROOT}..."
install -d -m 0750 -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" "${CODE_ROOT}"
install -d -m 0750 -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" "$(dirname "${ENV_ROOT}")"
install -d -m 0700 -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" "${ENV_ROOT}"
chmod 700 "${ENV_ROOT}"

install -d -m 0700 -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" \
  "${DATA_ROOT}" \
  "${DATA_ROOT}/vendor-sync" \
  "${DATA_ROOT}/vendor-sync/logs" \
  "${DATA_ROOT}/backups" \
  "${DATA_ROOT}/mcp" \
  "${DATA_ROOT}/exports" \
  "${DATA_ROOT}/chromium" \
  "${DATA_ROOT}/chromium/upsky" \
  "${DATA_ROOT}/chromium/tfctours"

for vendor in upsky saer tfctours jinnah rahimia kpttravels skypass travelnetwork; do
  install -d -m 0700 -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" \
    "${DATA_ROOT}/mcp/${vendor}" \
    "${DATA_ROOT}/exports/${vendor}"
done

# 4. Symlink ~/.alramlah-vendor-sync and ~/.<vendor>-mcp to persistent volume /var/lib/alramlah
log "Creating persistent-volume symlinks under ${SERVICE_HOME}..."
ensure_symlink "${SERVICE_HOME}/.alramlah-vendor-sync" "${DATA_ROOT}/vendor-sync"
ensure_symlink "${SERVICE_HOME}/.upsky-mcp" "${DATA_ROOT}/mcp/upsky"
ensure_symlink "${SERVICE_HOME}/.saer-mcp" "${DATA_ROOT}/mcp/saer"
ensure_symlink "${SERVICE_HOME}/.tfctours-mcp" "${DATA_ROOT}/mcp/tfctours"
ensure_symlink "${SERVICE_HOME}/.jinnah-travels-mcp" "${DATA_ROOT}/mcp/jinnah"
ensure_symlink "${SERVICE_HOME}/.rahimia-mcp" "${DATA_ROOT}/mcp/rahimia"
ensure_symlink "${SERVICE_HOME}/.kpttravels-mcp" "${DATA_ROOT}/mcp/kpttravels"
ensure_symlink "${SERVICE_HOME}/.skypass-mcp" "${DATA_ROOT}/mcp/skypass"
ensure_symlink "${SERVICE_HOME}/.travelnetwork-mcp" "${DATA_ROOT}/mcp/travelnetwork"

# Share persistent Chromium profiles between alramlah-cdp-{upsky,tfctours}.service and MCP home dirs
ensure_symlink "${DATA_ROOT}/mcp/upsky/chrome-profile" "${DATA_ROOT}/chromium/upsky"
ensure_symlink "${DATA_ROOT}/mcp/tfctours/chrome-profile" "${DATA_ROOT}/chromium/tfctours"

# 5. Seed /etc/alramlah/env/*.env templates without overwriting existing secret files
log "Seeding missing environment files in ${ENV_ROOT} (chmod 600)..."
for template in "${ENV_SOURCE_DIR}"/*.env.example; do
  [[ -e "${template}" ]] || continue
  base_name="$(basename "${template}" .example)"
  target_env="${ENV_ROOT}/${base_name}"
  if [[ ! -f "${target_env}" ]]; then
    install -m 0600 -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" "${template}" "${target_env}"
    log "  Created placeholder ${target_env} (populate before starting services)."
  else
    chown "${SERVICE_USER}:${SERVICE_GROUP}" "${target_env}"
    chmod 600 "${target_env}"
    log "  Preserved existing ${target_env} (enforced chmod 600)."
  fi
done

# 6. Install all 15 managed systemd user unit files (do NOT auto-enable vendor-sync.timer!)
USER_SYSTEMD_DIR="${SERVICE_HOME}/.config/systemd/user"
install -d -m 0755 -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" "${SERVICE_HOME}/.config"
install -d -m 0755 -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" "${SERVICE_HOME}/.config/systemd"
install -d -m 0755 -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" "${USER_SYSTEMD_DIR}"

log "Installing hardened systemd user units into ${USER_SYSTEMD_DIR}..."
for unit_file in "${UNIT_SOURCE_DIR}"/*.service "${UNIT_SOURCE_DIR}"/*.timer "${UNIT_SOURCE_DIR}"/*.target; do
  [[ -e "${unit_file}" ]] || continue
  unit_name="$(basename "${unit_file}")"
  install -m 0644 -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" "${unit_file}" "${USER_SYSTEMD_DIR}/${unit_name}"
done

# 7. Initialize canonical vendor sync config.json PAUSED BY DEFAULT (CONST-SYNC-03)
CONFIG_JSON="${DATA_ROOT}/vendor-sync/config.json"
if [[ ! -f "${CONFIG_JSON}" ]]; then
  log "Initializing paused-by-default ${CONFIG_JSON} (enabled: false)..."
  cat <<'EOF' > "${CONFIG_JSON}"
{
  "schemaVersion": 1,
  "enabled": false,
  "disabledVendors": [],
  "activeHoursPkt": {
    "startHour": 9,
    "endHour": 23
  },
  "saerFlightsPerCycle": 10,
  "upskyTabsPerCycle": 1,
  "jinnahPagesPerCycle": 5,
  "upskyHotelRatesTtlHours": 12,
  "tfcCatalogTtlHours": 6,
  "saerDeepRefreshTtlHours": 24,
  "chunkDelayMs": 2600,
  "autoPublish": true
}
EOF
  chown "${SERVICE_USER}:${SERVICE_GROUP}" "${CONFIG_JSON}"
  chmod 600 "${CONFIG_JSON}"
else
  chown "${SERVICE_USER}:${SERVICE_GROUP}" "${CONFIG_JSON}"
  chmod 600 "${CONFIG_JSON}"
  log "Preserved existing ${CONFIG_JSON} (enforced chmod 600)."
fi

# Reload user daemon if the user manager bus is already active
SERVICE_UID="$(id -u "${SERVICE_USER}")"
if [[ -S "/run/user/${SERVICE_UID}/bus" ]]; then
  su - "${SERVICE_USER}" -c "XDG_RUNTIME_DIR=/run/user/${SERVICE_UID} systemctl --user daemon-reload" || true
fi

cat <<EOF

===============================================================================
Al Ramlah Travels Linux Sync VM bootstrap complete (PAUSED BY DEFAULT).
===============================================================================
Next operator steps (run as user '${SERVICE_USER}'):

1. Clone & build repositories under ${CODE_ROOT}:
   - ${CODE_ROOT}/al-ramlah-travels/web  (npm ci)
   - ${CODE_ROOT}/{upsky,saer,tfctours,jinnah-travels,rahimia,kpttravels,skypass,travelnetwork}-mcp (npm ci && npm run build)
2. Populate secrets in ${ENV_ROOT}/*.env (verify chmod 600; leave ALRAMLAH_SYNC_CONFIRMED_HOST blank until dry-run passes).
3. Start the 8 MCP coordinators + 2 CDP browsers:
     systemctl --user daemon-reload
     systemctl --user enable --now alramlah-mcp-coordinators.target
     systemctl --user enable --now alramlah-sync-backup.timer
4. Verify health & dry-run (0 production writes):
     bash ${CODE_ROOT}/al-ramlah-travels/web/ops/linux-sync-vm/scripts/healthcheck-sync-vm.sh
     ( set -a; source ${ENV_ROOT}/vendor-sync.env; set +a; cd ${CODE_ROOT}/al-ramlah-travels/web && npm run vendor:sync -- run --manual --dry-run --confirm-target=alramlahtravels.com )
5. CRITICAL (prevent dual-runner split-brain): On the old Windows laptop, run:
     npm run vendor:sync -- schedule:uninstall
6. Authorize production target and enable timer ONLY after steps 4 & 5 pass:
   - Set ALRAMLAH_SYNC_CONFIRMED_HOST=alramlahtravels.com in ${ENV_ROOT}/vendor-sync.env
   - Run: cd ${CODE_ROOT}/al-ramlah-travels/web && npm run vendor:sync -- resume
   - Run: systemctl --user enable --now alramlah-vendor-sync.timer
   - Enable Global Sync & desired suppliers in Admin Studio (/admin/studio)
   - Inspect status anytime (do NOT run schedule:install): npm run vendor:sync -- schedule:status
===============================================================================
EOF
