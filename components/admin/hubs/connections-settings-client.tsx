"use client"

import * as React from "react"
import { useMemo } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  Activity,
  Building2,
  ScrollText,
  Shield,
  ShieldAlert,
} from "lucide-react"

import {
  SettingsClient,
  type AgencySettingsData,
} from "@/components/admin/catalog/settings-client"
import {
  UsersClient,
  type UserAccountData,
} from "@/components/admin/catalog/users-client"
import type { ConfigHealthSnapshot } from "@/components/admin/settings/config-health"
import { ConfigHealthPanel } from "@/components/admin/settings/config-health-panel"
import {
  AuditLogsClient,
  type AuditLogRow,
} from "@/components/admin/settings/audit-logs-client"
import {
  resolveSettingsTab,
  type SettingsTabKey,
} from "@/components/admin/settings/safe-settings-dto"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { cn } from "@/lib/utils"

export type { SettingsTabKey }

export interface ConnectionsSettingsClientProps {
  initialTab?: string
  agencySettings: AgencySettingsData | null
  configHealth?: ConfigHealthSnapshot
  staffUsers: UserAccountData[]
  auditLogs?: AuditLogRow[]
  currentUserId: string
  currentUserRole: string
}

interface TabMeta {
  key: SettingsTabKey
  label: string
  icon: React.ComponentType<{ className?: string }>
  description: string
  superAdminOnly?: boolean
}

const TAB_CONFIG: TabMeta[] = [
  {
    key: "agency",
    label: "Agency Parameters",
    icon: Building2,
    description:
      "Official agency branding, regulatory licenses, banking IBAN governance, SLA thresholds & SAR rate",
  },
  {
    key: "health",
    label: "Config Health",
    icon: Activity,
    description:
      "Zero-secret readiness checks across PostgreSQL, R2, Resend, Trigger.dev, AI Gateway, Vendor MCP Sync & SEO Entity Graph",
  },
  {
    key: "staff",
    label: "Staff & RBAC",
    icon: Shield,
    description:
      "Administrative staff accounts, role-based access control, active status & password resets",
    superAdminOnly: true,
  },
  {
    key: "audit-logs",
    label: "Audit Logs",
    icon: ScrollText,
    description:
      "Immutable security and financial audit trail covering quotes, payments, markups & RBAC",
    superAdminOnly: true,
  },
]

export function ConnectionsSettingsClient({
  initialTab = "agency",
  agencySettings,
  configHealth,
  staffUsers,
  auditLogs = [],
  currentUserId,
  currentUserRole,
}: ConnectionsSettingsClientProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const isSuperAdmin = currentUserRole === "super_admin"

  const activeTab: SettingsTabKey = useMemo(() => {
    return resolveSettingsTab(searchParams.get("tab"), initialTab)
  }, [searchParams, initialTab])

  const handleTabChange = (key: SettingsTabKey) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set("tab", key)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  const tabCounts: Record<SettingsTabKey, string> = {
    agency: "Active",
    health: configHealth
      ? `${configHealth.readyCount}/${configHealth.totalSubsystems}`
      : "9",
    staff: `${staffUsers.length}`,
    "audit-logs": `${auditLogs.length}`,
  }

  const activeMeta =
    TAB_CONFIG.find((t) => t.key === activeTab) || TAB_CONFIG[0]!

  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) => handleTabChange(v as SettingsTabKey)}
      className="flex flex-col gap-6"
    >
      {/* Hub Header */}
      <div className="flex flex-col gap-2 border-b border-border/80 pb-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Settings &amp; Access Control
            </h1>
            <p className="mt-1 max-w-3xl text-xs text-muted-foreground sm:text-sm">
              Manage agency branding &amp; banking parameters, 9-subsystem config readiness, audit trail, and staff RBAC.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="border-gold-border bg-accent/40 text-[11px] font-medium text-gold-text"
              >
                System Governance
              </Badge>
              {configHealth && (
                <Badge
                  variant="outline"
                  className="border-primary/25 bg-primary/5 text-[11px] text-primary tabular-nums"
                >
                  <span className="font-mono font-semibold">
                    {configHealth.readyCount}/{configHealth.totalSubsystems}
                  </span>{" "}
                  Health Ready
                </Badge>
              )}
              {isSuperAdmin && (
                <Badge
                  variant="outline"
                  className="border-primary/25 bg-primary/5 text-[11px] text-primary tabular-nums"
                >
                  <span className="font-mono font-semibold">
                    {staffUsers.length}
                  </span>{" "}
                  Staff
                </Badge>
              )}
            </div>
          </div>
        </div>

        {/* Official Base UI Tab Navigation */}
        <TabsList
          aria-label="Settings sections"
          className="no-scrollbar mt-3 flex h-auto w-full justify-start gap-1.5 overflow-x-auto rounded-xl border border-border/80 bg-muted/40 p-1.5"
        >
          {TAB_CONFIG.filter((t) => !t.superAdminOnly || isSuperAdmin).map(
            (tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.key
              const badgeValue = tabCounts[tab.key]

              return (
                <TabsTrigger
                  key={tab.key}
                  value={tab.key}
                  className="flex h-auto flex-none shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold data-active:border data-active:border-gold-border data-active:bg-card data-active:text-primary data-active:shadow-xs"
                >
                  <Icon
                    className={cn(
                      "size-4 shrink-0 transition-colors motion-reduce:transition-none",
                      isActive ? "text-gold-text" : "text-muted-foreground"
                    )}
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "ml-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {badgeValue}
                  </span>
                </TabsTrigger>
              )
            }
          )}
        </TabsList>
      </div>

      {/* Tab Context Banner */}
      <div className="flex items-center justify-between rounded-lg border border-border/60 bg-card px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-foreground">
            {activeMeta.label}:
          </span>
          <span className="hidden text-muted-foreground sm:inline">
            {activeMeta.description}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="font-mono text-[11px] text-muted-foreground"
          >
            ?tab={activeTab}
          </Badge>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: Agency Parameters & Defaults                                       */}
      {/* ========================================================================= */}
      <TabsContent value="agency" className="mt-0">
        {activeTab === "agency" && (
          <div className="min-h-[500px]">
            <SettingsClient
              initialSettings={agencySettings}
              isSuperAdmin={isSuperAdmin}
            />
          </div>
        )}
      </TabsContent>

      {/* ========================================================================= */}
      {/* TAB 2: Zero-Secret System Configuration Health (`?tab=health`)            */}
      {/* ========================================================================= */}
      <TabsContent value="health" className="mt-0">
        {activeTab === "health" && configHealth && (
          <div className="min-h-[500px]">
            <ConfigHealthPanel initialSnapshot={configHealth} />
          </div>
        )}
      </TabsContent>

      {/* ========================================================================= */}
      {/* TAB 3: Staff Accounts & RBAC (Super Admin Only)                           */}
      {/* ========================================================================= */}
      {isSuperAdmin && (
        <TabsContent value="staff" className="mt-0">
          {activeTab === "staff" && (
            <div className="min-h-[500px]">
              <UsersClient
                initialUsers={staffUsers}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
              />
            </div>
          )}
        </TabsContent>
      )}
      {!isSuperAdmin && activeTab === "staff" && (
        <TabsContent value="staff" className="mt-0">
          <Empty className="border-status-danger-border bg-status-danger-bg/40 p-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldAlert
                  className="size-6 text-status-danger"
                  aria-hidden="true"
                />
              </EmptyMedia>
              <EmptyTitle>Access Restricted to Super Administrators</EmptyTitle>
              <EmptyDescription className="text-xs">
                Managing staff accounts, role-based access control, and password
                resets requires <code>super_admin</code> privileges.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </TabsContent>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: Immutable Audit Logs (Super Admin Only)                            */}
      {/* ========================================================================= */}
      {isSuperAdmin && (
        <TabsContent value="audit-logs" className="mt-0">
          {activeTab === "audit-logs" && (
            <div className="min-h-[500px]">
              <AuditLogsClient logs={auditLogs} />
            </div>
          )}
        </TabsContent>
      )}
      {!isSuperAdmin && activeTab === "audit-logs" && (
        <TabsContent value="audit-logs" className="mt-0">
          <Empty className="border-status-danger-border bg-status-danger-bg/40 p-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldAlert
                  className="size-6 text-status-danger"
                  aria-hidden="true"
                />
              </EmptyMedia>
              <EmptyTitle>Access Restricted to Super Administrators</EmptyTitle>
              <EmptyDescription className="text-xs">
                Viewing the security &amp; financial audit trail requires{" "}
                <code>super_admin</code> privileges.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </TabsContent>
      )}
    </Tabs>
  )
}
