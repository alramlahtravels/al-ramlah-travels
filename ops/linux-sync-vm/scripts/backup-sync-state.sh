#!/usr/bin/env bash
set -euo pipefail
umask 077

# =============================================================================
# Al Ramlah Travels — Vendor Sync State & Session Backup / Restore Tool
# Spec 0073 | CONST-SYNC-02..03 | RB-14
#
# Backs up persistent runner state (/var/lib/alramlah/vendor-sync, EXCLUDING
# sync.lock and logs) and persistent MCP session/cooldown metadata (EXCLUDING
# ephemeral per-boot token files), plus compact UpSky/TFC Chromium cookie state.
# Enforces 0600 permissions, optional age/gpg encryption, and 14-day retention.
# =============================================================================

DATA_ROOT="${ALRAMLAH_DATA_ROOT:-/var/lib/alramlah}"
BACKUP_DIR="${ALRAMLAH_BACKUP_DIR:-${DATA_ROOT}/backups}"
RETENTION_DAYS="${ALRAMLAH_BACKUP_RETENTION_DAYS:-14}"
ENCRYPT_MODE="${ALRAMLAH_BACKUP_ENCRYPT:-none}"
AGE_RECIPIENT="${ALRAMLAH_BACKUP_AGE_RECIPIENT:-}"
AGE_IDENTITY="${ALRAMLAH_BACKUP_AGE_IDENTITY:-}"
GPG_PASSPHRASE_FILE="${ALRAMLAH_BACKUP_GPG_PASSPHRASE_FILE:-}"
RESTORE_TMP_TAR=""

cleanup_restore_tmp() {
  if [[ -n "${RESTORE_TMP_TAR:-}" ]] && [[ -f "${RESTORE_TMP_TAR}" ]]; then
    rm -f "${RESTORE_TMP_TAR}"
  fi
}

usage() {
  cat <<'EOF'
Usage:
  bash backup-sync-state.sh backup
  bash backup-sync-state.sh restore <archive-path>

Environment variables:
  ALRAMLAH_DATA_ROOT                Persistent data mount (default: /var/lib/alramlah)
  ALRAMLAH_BACKUP_DIR               Backup output dir (default: /var/lib/alramlah/backups)
  ALRAMLAH_BACKUP_RETENTION_DAYS    Local archive retention days (default: 14)
  ALRAMLAH_BACKUP_ENCRYPT           "none" | "age" | "gpg" (default: none)
  ALRAMLAH_BACKUP_AGE_RECIPIENT     age public recipient key (when ENCRYPT=age)
  ALRAMLAH_BACKUP_AGE_IDENTITY      age private key file for restore (when restoring .age)
  ALRAMLAH_BACKUP_GPG_PASSPHRASE_FILE  0600 passphrase file for symmetric AES-256 gpg
EOF
}

do_backup() {
  mkdir -p "${BACKUP_DIR}"
  chmod 700 "${BACKUP_DIR}"

  local stamp
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  local raw_archive="${BACKUP_DIR}/alramlah-sync-state-${stamp}.tar.gz"
  local final_archive="${raw_archive}"

  local -a include_paths=()
  if [[ -d "${DATA_ROOT}/vendor-sync" ]]; then
    include_paths+=("vendor-sync")
  fi
  if [[ -d "${DATA_ROOT}/mcp" ]]; then
    include_paths+=("mcp")
  fi
  # Include compact UpSky & TFC Chromium cookie/storage files while omitting large caches
  for cdp_vendor in upsky tfctours; do
    for rel_item in \
      "chromium/${cdp_vendor}/Local State" \
      "chromium/${cdp_vendor}/Default/Cookies" \
      "chromium/${cdp_vendor}/Default/Preferences" \
      "chromium/${cdp_vendor}/Default/Network" \
      "chromium/${cdp_vendor}/Default/Local Storage"; do
      if [[ -e "${DATA_ROOT}/${rel_item}" ]]; then
        include_paths+=("${rel_item}")
      fi
    done
  done

  if [[ "${#include_paths[@]}" -eq 0 ]]; then
    echo "[backup] ERROR: Nothing to back up under ${DATA_ROOT}." >&2
    exit 1
  fi

  # Explicitly exclude sync.lock, ephemeral per-boot coordinator token files, temp files, logs, and browser caches
  tar -C "${DATA_ROOT}" -czf "${raw_archive}" \
    --exclude='*sync.lock*' \
    --exclude='*.tmp' \
    --exclude='*.lock' \
    --exclude='vendor-sync/logs' \
    --exclude='vendor-sync/logs/*' \
    --exclude='mcp/*/token' \
    --exclude='mcp/*/chrome-profile' \
    --exclude='chromium/*/Default/Cache*' \
    --exclude='chromium/*/Default/Code Cache*' \
    --exclude='chromium/*/Default/GPUCache*' \
    "${include_paths[@]}"

  chmod 600 "${raw_archive}"

  case "${ENCRYPT_MODE}" in
    none|"")
      final_archive="${raw_archive}"
      ;;
    age)
      if [[ -z "${AGE_RECIPIENT}" ]]; then
        rm -f "${raw_archive}"
        echo "[backup] ERROR: ALRAMLAH_BACKUP_ENCRYPT=age requires ALRAMLAH_BACKUP_AGE_RECIPIENT." >&2
        exit 1
      fi
      final_archive="${raw_archive}.age"
      age -r "${AGE_RECIPIENT}" -o "${final_archive}" "${raw_archive}"
      chmod 600 "${final_archive}"
      rm -f "${raw_archive}"
      ;;
    gpg)
      if [[ -z "${GPG_PASSPHRASE_FILE}" ]] || [[ ! -f "${GPG_PASSPHRASE_FILE}" ]]; then
        rm -f "${raw_archive}"
        echo "[backup] ERROR: ALRAMLAH_BACKUP_ENCRYPT=gpg requires readable ALRAMLAH_BACKUP_GPG_PASSPHRASE_FILE." >&2
        exit 1
      fi
      final_archive="${raw_archive}.gpg"
      gpg --batch --yes --symmetric --cipher-algo AES256 \
        --passphrase-file "${GPG_PASSPHRASE_FILE}" \
        --output "${final_archive}" "${raw_archive}"
      chmod 600 "${final_archive}"
      rm -f "${raw_archive}"
      ;;
    *)
      rm -f "${raw_archive}"
      echo "[backup] ERROR: Unsupported ALRAMLAH_BACKUP_ENCRYPT='${ENCRYPT_MODE}' (use none, age, or gpg)." >&2
      exit 1
      ;;
  esac

  # Prune local archives older than RETENTION_DAYS
  find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'alramlah-sync-state-*.tar.gz*' \
    -mtime "+${RETENTION_DAYS}" -delete

  printf '[backup] Created %s (mode 600; pruned archives older than %s days).\n' \
    "${final_archive}" "${RETENTION_DAYS}"
}

do_restore() {
  local archive_path="$1"
  if [[ -z "${archive_path}" ]] || [[ ! -f "${archive_path}" ]]; then
    echo "[restore] ERROR: Archive not found: ${archive_path}" >&2
    exit 1
  fi

  # Safety guard: refuse live restore while sync runner is active or holds sync.lock
  if [[ -f "${DATA_ROOT}/vendor-sync/sync.lock" ]]; then
    echo "[restore] REFUSED: ${DATA_ROOT}/vendor-sync/sync.lock exists. Stop timer & coordinators before restoring." >&2
    exit 1
  fi
  if command -v systemctl >/dev/null 2>&1; then
    if [[ "$(systemctl --user is-active alramlah-vendor-sync.service 2>/dev/null || true)" == "active" ]]; then
      echo "[restore] REFUSED: alramlah-vendor-sync.service is currently active. Stop services before restoring." >&2
      exit 1
    fi
  fi

  mkdir -p "${DATA_ROOT}"
  chmod 700 "${DATA_ROOT}"
  mkdir -p "${BACKUP_DIR}"
  chmod 700 "${BACKUP_DIR}"

  RESTORE_TMP_TAR=""
  trap cleanup_restore_tmp EXIT

  case "${archive_path}" in
    *.tar.gz.age)
      if [[ -z "${AGE_IDENTITY}" ]] || [[ ! -f "${AGE_IDENTITY}" ]]; then
        echo "[restore] ERROR: Restoring .age archive requires ALRAMLAH_BACKUP_AGE_IDENTITY." >&2
        exit 1
      fi
      RESTORE_TMP_TAR="$(mktemp "${BACKUP_DIR}/.restore-XXXXXX.tar.gz")"
      chmod 600 "${RESTORE_TMP_TAR}"
      age -d -i "${AGE_IDENTITY}" -o "${RESTORE_TMP_TAR}" "${archive_path}"
      tar -C "${DATA_ROOT}" -xzf "${RESTORE_TMP_TAR}"
      ;;
    *.tar.gz.gpg)
      if [[ -z "${GPG_PASSPHRASE_FILE}" ]] || [[ ! -f "${GPG_PASSPHRASE_FILE}" ]]; then
        echo "[restore] ERROR: Restoring .gpg archive requires ALRAMLAH_BACKUP_GPG_PASSPHRASE_FILE." >&2
        exit 1
      fi
      RESTORE_TMP_TAR="$(mktemp "${BACKUP_DIR}/.restore-XXXXXX.tar.gz")"
      chmod 600 "${RESTORE_TMP_TAR}"
      gpg --batch --yes --decrypt --passphrase-file "${GPG_PASSPHRASE_FILE}" \
        --output "${RESTORE_TMP_TAR}" "${archive_path}"
      tar -C "${DATA_ROOT}" -xzf "${RESTORE_TMP_TAR}"
      ;;
    *.tar.gz)
      tar -C "${DATA_ROOT}" -xzf "${archive_path}"
      ;;
    *)
      echo "[restore] ERROR: Unsupported archive extension: ${archive_path}" >&2
      exit 1
      ;;
  esac

  # Ensure zero stale lock or ephemeral boot tokens survive restoration
  rm -f "${DATA_ROOT}/vendor-sync/sync.lock"
  rm -f "${DATA_ROOT}"/mcp/*/token

  # Enforce least-privilege permissions on restored state & session directories/files
  find "${DATA_ROOT}/vendor-sync" "${DATA_ROOT}/mcp" -type d -exec chmod 700 {} + 2>/dev/null || true
  find "${DATA_ROOT}/vendor-sync" "${DATA_ROOT}/mcp" -type f -name '*.json*' -exec chmod 600 {} + 2>/dev/null || true

  printf '[restore] Restored %s into %s (permissions enforced; start coordinators and verify healthcheck).\n' \
    "${archive_path}" "${DATA_ROOT}"
}

COMMAND="${1:-}"
case "${COMMAND}" in
  backup)
    do_backup
    ;;
  restore)
    shift
    do_restore "${1:-}"
    ;;
  -h|--help|"")
    usage
    [[ -n "${COMMAND}" ]] && exit 0 || exit 1
    ;;
  *)
    echo "[backup] ERROR: Unknown command '${COMMAND}'." >&2
    usage >&2
    exit 1
    ;;
esac
