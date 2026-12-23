import * as React from "react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { and, desc, eq, ne, sql } from "drizzle-orm"
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react"

import { loadStudioSyncControlPlaneInternal } from "@/app/actions/studio-queries"
import { db } from "@/db"
import {
  agencySettings,
  auditLogs,
  socialIntegrations,
  suppliers,
  user,
} from "@/db/schema"
import { requireSuperAdminPageSession } from "@/lib/auth-guard"
import { ConnectionsSettingsClient } from "@/components/admin/hubs/connections-settings-client"
import type { SafeSocialIntegration } from "@/app/actions/social-scheduler"
import type { AgencySettingsData } from "@/components/admin/catalog/settings-client"
import type { UserAccountData } from "@/components/admin/catalog/users-client"
import type { AuditLogRow } from "@/components/admin/settings/audit-logs-client"
import {
  projectSafeSocialIntegrationDto,
  resolveSettingsTab,
} from "@/components/admin/settings/safe-settings-dto"
import { evaluateSystemConfigHealth } from "@/components/admin/settings/config-health"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type {
  SocialIntegrationStatus,
  SocialProviderId,
} from "@/lib/social/types"

export const metadata = {
  title: "Settings & Access | Al Ramlah Travels Admin",
  description:
    "Manage Core 5 Social OAuth integrations, agency branding and banking parameters, 10-subsystem config readiness, and staff RBAC.",
}

const AUDIT_LOGS_PAGE_SIZE = 50

interface AdminSettingsPageProps {
  searchParams: Promise<{
    tab?: string
    connected?: string
    error?: string
    oauth_select?: string
    selectAccount?: string
    integrationId?: string
    auditPage?: string
  }>
}

function getServerNowMs(): number {
  return Date.now()
}

function buildAuditPageHref(targetPage: number): string {
  const sp = new URLSearchParams()
  sp.set("tab", "audit-logs")
  if (targetPage > 1) {
    sp.set("auditPage", String(targetPage))
  }
  return `/admin/settings?${sp.toString()}`
}

export default async function AdminSettingsPage({
  searchParams,
}: AdminSettingsPageProps) {
  let session: Awaited<ReturnType<typeof requireSuperAdminPageSession>>
  try {
    session = await requireSuperAdminPageSession()
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : ""
    if (
      message.includes("Unauthorized") ||
      message.includes("deactivated")
    ) {
      redirect("/admin/login?session_expired=1")
    }
    redirect("/admin")
  }

  if (session.user.mustChangePassword) {
    return null
  }

  const currentUser = session.user as {
    id: string
    role?: string
    name?: string
    email?: string
  }
  const currentUserRole = currentUser.role ?? "staff"
  const isSuperAdmin = currentUserRole === "super_admin"

  const resolvedSearchParams = await searchParams
  const activeSettingsTab = resolveSettingsTab(resolvedSearchParams.tab)
  const requestedAuditPage = Math.max(
    1,
    Number.parseInt(resolvedSearchParams.auditPage ?? "1", 10) || 1
  )

  // 1. Fetch Agency Settings
  const [settings] = await db
    .select()
    .from(agencySettings)
    .where(eq(agencySettings.id, "default"))
    .limit(1)

  // 2. Fetch Connected Social Publishing Integrations & project strict secret-free DTOs (`T-038`)
  const socialRows = await db
    .select({
      id: socialIntegrations.id,
      provider: socialIntegrations.provider,
      name: socialIntegrations.name,
      handle: socialIntegrations.handle,
      avatarUrl: socialIntegrations.avatarUrl,
      internalAccountId: socialIntegrations.internalAccountId,
      status: socialIntegrations.status,
      isActive: socialIntegrations.isActive,
      tokenExpiresAt: socialIntegrations.tokenExpiresAt,
      scopes: socialIntegrations.scopes,
      metadata: socialIntegrations.metadata,
      hasAccessToken: sql<boolean>`length(trim(${socialIntegrations.encryptedAccessToken})) > 0`,
      hasRefreshToken: sql<boolean>`coalesce(length(trim(${socialIntegrations.encryptedRefreshToken})), 0) > 0`,
      lastSyncedAt: socialIntegrations.lastSyncedAt,
      createdAt: socialIntegrations.createdAt,
    })
    .from(socialIntegrations)
    .orderBy(desc(socialIntegrations.createdAt))

  const safeSocialIntegrations: SafeSocialIntegration[] = socialRows.map(
    (row) =>
      projectSafeSocialIntegrationDto({
        ...row,
        provider: row.provider as SocialProviderId,
        status: (row.status as SocialIntegrationStatus) || "ACTIVE",
      })
  )

  // 3. Count Active Non-Manual Vendor MCP Sync Suppliers
  const [vendorCountRow] = await db
    .select({
      count: sql<number>`COUNT(*)::int`,
    })
    .from(suppliers)
    .where(
      and(
        eq(suppliers.isActive, true),
        ne(suppliers.vendorAdapter, "manual")
      )
    )

  const activeVendorAdaptersCount = Number(vendorCountRow?.count ?? 0)

  // 4. Fetch Staff Accounts strictly for Super Admin (`T-061`)
  let staffUsers: UserAccountData[] = []
  if (isSuperAdmin) {
    const allUsers = await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
      })
      .from(user)
      .orderBy(desc(user.createdAt))

    staffUsers = allUsers.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role === "super_admin" ? "super_admin" : "staff",
      isActive: u.isActive,
      createdAt: u.createdAt,
    }))
  }

  // 4b. Fetch Server-Paginated Immutable Audit Log Entries strictly for Super Admin (`AUD-43b`)
  let auditLogRows: AuditLogRow[] = []
  let auditLogsTotalCount = 0
  let currentAuditPage = 1
  let totalAuditPages = 1
  let auditLogsError: string | null = null

  if (isSuperAdmin) {
    try {
      const [countRow] = await db
        .select({
          count: sql<number>`COUNT(*)::int`,
        })
        .from(auditLogs)

      auditLogsTotalCount = Number(countRow?.count ?? 0)
      totalAuditPages = Math.max(
        1,
        Math.ceil(auditLogsTotalCount / AUDIT_LOGS_PAGE_SIZE)
      )
      currentAuditPage = Math.min(requestedAuditPage, totalAuditPages)
      const auditOffset = (currentAuditPage - 1) * AUDIT_LOGS_PAGE_SIZE

      const rows = await db
        .select({
          id: auditLogs.id,
          actorId: auditLogs.actorId,
          actorRole: auditLogs.actorRole,
          action: auditLogs.action,
          entityType: auditLogs.entityType,
          entityId: auditLogs.entityId,
          beforeJson: auditLogs.beforeJson,
          afterJson: auditLogs.afterJson,
          ipHash: auditLogs.ipHash,
          requestId: auditLogs.requestId,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(AUDIT_LOGS_PAGE_SIZE)
        .offset(auditOffset)

      auditLogRows = rows.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        actorRole: row.actorRole,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        beforeJson: row.beforeJson ?? null,
        afterJson: row.afterJson ?? null,
        ipHash: row.ipHash,
        requestId: row.requestId,
        createdAt: row.createdAt.toISOString(),
      }))
    } catch (err: unknown) {
      console.error("[settings-page] Audit logs query failed:", err)
      auditLogRows = []
      auditLogsError =
        "Unable to load immutable audit log records from the database. Please refresh or inspect PostgreSQL health."
    }
  }

  // 5. Evaluate 10-Subsystem Config Health (`OD-12`, zero secrets transmitted)
  const syncControlPlane = isSuperAdmin
    ? await loadStudioSyncControlPlaneInternal().catch((err: unknown) => {
        console.error(
          "[settings-page] Vendor sync control plane query failed:",
          err
        )
        return null
      })
    : null

  const configHealth = evaluateSystemConfigHealth(process.env, {
    activeSocialCount: safeSocialIntegrations.filter((s) => s.isActive).length,
    ibanVerified: settings?.ibanVerified ?? false,
    activeVendorAdaptersCount,
    vendorSyncGlobalEnabled: syncControlPlane?.settings.globalEnabled,
    vendorSyncAlertCount: syncControlPlane?.activeAlerts.length,
    vendorSyncLatestRunAt: syncControlPlane?.recentRuns[0]?.startedAt ?? null,
    vendorSyncWindowStartPkt: syncControlPlane?.settings.windowStartPkt,
    vendorSyncWindowEndPkt: syncControlPlane?.settings.windowEndPkt,
    vendorSyncCadenceMinutes: syncControlPlane?.settings.cadenceMinutes,
  })

  const safeAgencySettings: AgencySettingsData | null = settings
    ? {
        agencyName: settings.agencyName,
        legalEntityName: settings.legalEntityName,
        tagline: settings.tagline,
        primaryWhatsapp: settings.primaryWhatsapp,
        secondaryPhone: settings.secondaryPhone,
        supportEmail: settings.supportEmail,
        officeAddress: settings.officeAddress,
        mapsEmbedUrl: settings.mapsEmbedUrl,
        facebookUrl: settings.facebookUrl,
        instagramUrl: settings.instagramUrl,
        youtubeUrl: settings.youtubeUrl,
        tiktokUrl: settings.tiktokUrl,
        workingHours: settings.workingHours,
        slaOverdueHours: settings.slaOverdueHours,
        sarToPkrRate: settings.sarToPkrRate,
        dtsLicense: settings.dtsLicense,
        moraLicense: settings.moraLicense,
        iataCode: settings.iataCode,
        ntnNumber: settings.ntnNumber,
        bankName: settings.bankName,
        accountTitle: settings.accountTitle,
        officialIban: isSuperAdmin ? settings.officialIban : null,
        ibanVerified: settings.ibanVerified,
      }
    : null

  const auditRangeStart =
    auditLogsTotalCount === 0
      ? 0
      : (currentAuditPage - 1) * AUDIT_LOGS_PAGE_SIZE + 1
  const auditRangeEnd = Math.min(
    currentAuditPage * AUDIT_LOGS_PAGE_SIZE,
    auditLogsTotalCount
  )

  return (
    <div className="flex flex-col gap-4">
      {auditLogsError && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle
            className="size-4 text-status-danger"
            aria-hidden="true"
          />
          <AlertTitle className="text-xs font-bold text-status-danger">
            Audit Logs Unavailable
          </AlertTitle>
          <AlertDescription className="text-xs text-status-danger">
            {auditLogsError}
          </AlertDescription>
        </Alert>
      )}

      <ConnectionsSettingsClient
        initialTab={resolvedSearchParams.tab}
        connectedProvider={resolvedSearchParams.connected}
        urlError={resolvedSearchParams.error}
        oauthSelectProvider={
          resolvedSearchParams.oauth_select ||
          resolvedSearchParams.selectAccount
        }
        pendingIntegrationId={resolvedSearchParams.integrationId}
        agencySettings={safeAgencySettings}
        socialIntegrations={safeSocialIntegrations}
        configHealth={configHealth}
        staffUsers={staffUsers}
        auditLogs={auditLogRows}
        currentUserId={currentUser.id}
        currentUserRole={currentUserRole}
        initialNowMs={getServerNowMs()}
      />

      {isSuperAdmin &&
        activeSettingsTab === "audit-logs" &&
        !auditLogsError && (
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
            <span className="text-muted-foreground">
              Showing{" "}
              <strong className="font-mono text-foreground tabular-nums">
                {auditRangeStart}
              </strong>{" "}
              to{" "}
              <strong className="font-mono text-foreground tabular-nums">
                {auditRangeEnd}
              </strong>{" "}
              of{" "}
              <strong className="font-mono text-foreground tabular-nums">
                {auditLogsTotalCount}
              </strong>{" "}
              audit log entries (Page{" "}
              <span className="font-mono tabular-nums">{currentAuditPage}</span>{" "}
              of{" "}
              <span className="font-mono tabular-nums">{totalAuditPages}</span>)
            </span>

            <div className="flex items-center gap-2">
              {currentAuditPage > 1 ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  render={
                    <Link href={buildAuditPageHref(currentAuditPage - 1)} />
                  }
                  nativeButton={false}
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled
                  className="gap-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </Button>
              )}

              {currentAuditPage < totalAuditPages ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  render={
                    <Link href={buildAuditPageHref(currentAuditPage + 1)} />
                  }
                  nativeButton={false}
                >
                  <span>Next</span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled
                  className="gap-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span>Next</span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        )}
    </div>
  )
}
