export type SettingsTabKey = "agency" | "staff" | "health" | "audit-logs"

const SETTINGS_TAB_ALIAS_MAP: Record<string, SettingsTabKey> = {
  agency: "agency",
  staff: "staff",
  users: "staff",
  health: "health",
  "audit-logs": "audit-logs",
  "audit-log": "audit-logs",
  audit: "audit-logs",
  audit_logs: "audit-logs",
}

export function resolveSettingsTab(
  rawTab?: string | null,
  fallbackTab?: string | null
): SettingsTabKey {
  const normalizedPrimary = rawTab?.trim().toLowerCase() ?? ""
  if (normalizedPrimary && SETTINGS_TAB_ALIAS_MAP[normalizedPrimary]) {
    return SETTINGS_TAB_ALIAS_MAP[normalizedPrimary]!
  }

  const normalizedFallback = fallbackTab?.trim().toLowerCase() ?? ""
  if (normalizedFallback && SETTINGS_TAB_ALIAS_MAP[normalizedFallback]) {
    return SETTINGS_TAB_ALIAS_MAP[normalizedFallback]!
  }

  return "agency"
}

export function maskSecretLast4(
  rawValue: string | null | undefined
): string | null {
  if (typeof rawValue !== "string") {
    return null
  }
  const trimmed = rawValue.trim()
  if (!trimmed) {
    return null
  }
  if (trimmed.length < 8) {
    return "••••••••"
  }
  return `••••••••${trimmed.slice(-4)}`
}
