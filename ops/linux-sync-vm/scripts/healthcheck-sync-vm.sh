#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Al Ramlah Travels — Read-Only Linux Sync VM Health & Security Diagnostics
# Spec 0073 | CONST-SYNC-01..03 | RB-14
#
# STRICTLY READ-ONLY: checks 8 loopback MCP health endpoints, 2 CDP endpoints
# (upsky + tfctours ONLY), loopback socket binding, systemd --user unit states,
# chrony NTP skew (< 5s for KPT TOTP), secret file permissions, disk/memory,
# and canonical `npm run vendor:sync -- status` / `schedule:status`.
# NEVER triggers a sync write or modifies service state.
# =============================================================================

WEB_DIR="${ALRAMLAH_WEB_DIR:-/opt/alramlah/al-ramlah-travels/web}"
DATA_ROOT="${ALRAMLAH_DATA_ROOT:-/var/lib/alramlah}"
ENV_ROOT="${ALRAMLAH_ENV_ROOT:-/etc/alramlah/env}"
MAX_NTP_OFFSET_SECONDS="${ALRAMLAH_MAX_NTP_OFFSET_SECONDS:-5.0}"

FAILURES=0
WARNINGS=0

pass() { printf '  [PASS] %s\n' "$1"; }
warn() { printf '  [WARN] %s\n' "$1"; WARNINGS=$((WARNINGS + 1)); }
fail() { printf '  [FAIL] %s\n' "$1"; FAILURES=$((FAILURES + 1)); }

echo "=== 1. Loopback MCP Coordinator Health Endpoints (127.0.0.1:8788-8795) ==="
# Format: vendor_dir|port|expected_health_name
MCP_CHECKS=(
  "upsky|8788|upsky-mcp"
  "saer|8789|saer-mcp"
  "tfctours|8790|tfctours-mcp"
  "jinnah|8791|jinnah-travels-mcp"
  "rahimia|8792|rahimia-mcp"
  "kpttravels|8793|kpttravels-mcp"
  "skypass|8794|skypass-mcp"
  "travelnetwork|8795|travelnetwork-mcp"
)

for entry in "${MCP_CHECKS[@]}"; do
  IFS='|' read -r vendor port expected_name <<< "${entry}"
  url="http://127.0.0.1:${port}/api/health"
  body=""
  if body="$(curl -fsS --max-time 3 "${url}" 2>/dev/null)"; then
    actual_name=""
    if command -v jq >/dev/null 2>&1; then
      actual_name="$(printf '%s' "${body}" | jq -r '.name // empty' 2>/dev/null || true)"
    else
      actual_name="$(printf '%s' "${body}" | sed -n 's/.*"name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
    fi
    if [[ "${actual_name}" == "${expected_name}" ]]; then
      pass "${vendor} (${url}) -> name=${actual_name}"
    else
      fail "${vendor} (${url}) returned unexpected name='${actual_name}' (expected '${expected_name}')"
    fi
  else
    fail "${vendor} (${url}) unreachable or non-200"
  fi

  token_file="${DATA_ROOT}/mcp/${vendor}/token"
  if [[ -f "${token_file}" ]]; then
    token_mode="$(stat -c '%a' "${token_file}" 2>/dev/null || echo 'unknown')"
    if [[ "${token_mode}" == "600" ]]; then
      pass "${vendor} ephemeral token file present (${token_file}, mode 600)"
    else
      fail "${vendor} ephemeral token file ${token_file} has mode ${token_mode} (expected 600)"
    fi
  else
    fail "${vendor} missing ephemeral token file ${token_file}"
  fi
done

echo ""
echo "=== 2. Loopback Chromium CDP Endpoints (UpSky :9334 & TFC Tours :9336 ONLY) ==="
CDP_CHECKS=(
  "upsky|9334"
  "tfctours|9336"
)

for entry in "${CDP_CHECKS[@]}"; do
  IFS='|' read -r vendor cdp_port <<< "${entry}"
  cdp_url="http://127.0.0.1:${cdp_port}/json/version"
  if curl -fsS --max-time 3 "${cdp_url}" >/dev/null 2>&1; then
    pass "${vendor} CDP browser responding at ${cdp_url}"
  else
    fail "${vendor} CDP browser unreachable at ${cdp_url}"
  fi
done

echo ""
echo "=== 3. Loopback-Only Socket Binding Verification (zero 0.0.0.0 / [::] exposure) ==="
if command -v ss >/dev/null 2>&1; then
  EXPOSED_PORTS="$(ss -ltnH | awk '$4 ~ /:(8788|8789|8790|8791|8792|8793|8794|8795|9334|9336)$/ && $4 !~ /^(127\.0\.0\.1|\[::1\]):/ { print $4 }')"
  if [[ -z "${EXPOSED_PORTS}" ]]; then
    pass "All listening MCP (:8788-:8795) and CDP (:9334, :9336) sockets are bound strictly to loopback"
  else
    fail "Non-loopback socket exposure detected: ${EXPOSED_PORTS}"
  fi
else
  warn "'ss' command not available; skipped socket binding verification"
fi

echo ""
echo "=== 4. Systemd User Service & Timer States ==="
if command -v systemctl >/dev/null 2>&1; then
  SYSTEMD_UNITS=(
    "alramlah-mcp-coordinators.target"
    "alramlah-cdp-upsky.service"
    "alramlah-cdp-tfctours.service"
    "alramlah-mcp-upsky.service"
    "alramlah-mcp-saer.service"
    "alramlah-mcp-tfctours.service"
    "alramlah-mcp-jinnah.service"
    "alramlah-mcp-rahimia.service"
    "alramlah-mcp-kpttravels.service"
    "alramlah-mcp-skypass.service"
    "alramlah-mcp-travelnetwork.service"
    "alramlah-vendor-sync.timer"
    "alramlah-sync-backup.timer"
  )
  for unit in "${SYSTEMD_UNITS[@]}"; do
    active_state="$(systemctl --user is-active "${unit}" 2>/dev/null || true)"
    enabled_state="$(systemctl --user is-enabled "${unit}" 2>/dev/null || true)"
    if [[ "${active_state}" == "active" ]]; then
      pass "${unit} active (enabled=${enabled_state})"
    elif [[ "${unit}" == "alramlah-vendor-sync.timer" ]]; then
      warn "${unit} state=${active_state:-unknown} (enabled=${enabled_state:-unknown}) — expected if paused by default"
    else
      fail "${unit} state=${active_state:-unknown} (enabled=${enabled_state:-unknown})"
    fi
  done
else
  fail "systemctl not found"
fi

echo ""
echo "=== 5. Chrony NTP Clock Skew Check (< ${MAX_NTP_OFFSET_SECONDS}s required for KPT RFC 6238 TOTP) ==="
if command -v chronyc >/dev/null 2>&1; then
  tracking_out="$(chronyc tracking 2>/dev/null || true)"
  offset_sec="$(printf '%s\n' "${tracking_out}" | awk '/System time/ { print $4 }')"
  if [[ -n "${offset_sec}" ]]; then
    within_limit="$(awk -v off="${offset_sec}" -v max="${MAX_NTP_OFFSET_SECONDS}" 'BEGIN { if (off < 0) off = -off; print (off < max) ? "ok" : "fail" }')"
    if [[ "${within_limit}" == "ok" ]]; then
      pass "chrony System time offset=${offset_sec}s (< ${MAX_NTP_OFFSET_SECONDS}s)"
    else
      fail "chrony System time offset=${offset_sec}s exceeds ${MAX_NTP_OFFSET_SECONDS}s TOTP threshold"
    fi
  else
    warn "Could not parse 'chronyc tracking' offset; inspect 'chronyc tracking' manually"
  fi
else
  fail "chronyc not installed (NTP drift breaks KPT Travels RFC 6238 TOTP)"
fi

echo ""
echo "=== 6. Secret File Permissions, Disk & Memory Headroom ==="
if [[ -d "${ENV_ROOT}" ]]; then
  env_dir_mode="$(stat -c '%a' "${ENV_ROOT}" 2>/dev/null || echo 'unknown')"
  if [[ "${env_dir_mode}" == "700" ]]; then
    pass "${ENV_ROOT} directory mode is 700"
  else
    fail "${ENV_ROOT} directory mode is ${env_dir_mode} (expected 700)"
  fi
  for env_file in "${ENV_ROOT}"/*.env; do
    [[ -e "${env_file}" ]] || continue
    file_mode="$(stat -c '%a' "${env_file}" 2>/dev/null || echo 'unknown')"
    if [[ "${file_mode}" == "600" ]]; then
      pass "${env_file} mode is 600"
    else
      fail "${env_file} mode is ${file_mode} (expected 600)"
    fi
  done
else
  fail "Missing secrets directory ${ENV_ROOT}"
fi

df -h "${DATA_ROOT}" "${WEB_DIR}" 2>/dev/null || df -h /
free -h || true

echo ""
echo "=== 7. Canonical Runner Read-Only Status (CONST-SYNC-01) ==="
if [[ -f "${WEB_DIR}/package.json" ]]; then
  (
    export ALRAMLAH_MCP_ROOT="${ALRAMLAH_CODE_ROOT:-/opt/alramlah}"
    export ALRAMLAH_VENDOR_SYNC_DIR="${DATA_ROOT}/vendor-sync"
    export ALRAMLAH_SYNC_SCHEDULER_MODE="systemd"
    cd "${WEB_DIR}"
    npm run vendor:sync -- status
    npm run vendor:sync -- schedule:status
  )
else
  warn "Canonical web repository not yet cloned at ${WEB_DIR}"
fi

echo ""
echo "=== Summary: ${FAILURES} failure(s), ${WARNINGS} warning(s) ==="
if [[ "${FAILURES}" -gt 0 ]]; then
  exit 1
fi
exit 0
