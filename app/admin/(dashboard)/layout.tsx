import * as React from "react"
import { redirect } from "next/navigation"
import { sql } from "drizzle-orm"
import { db } from "@/db"
import { requireAdminPageSession } from "@/lib/auth-guard"
import { AdminShellFrame } from "@/components/admin/shell/admin-shell-frame"
import { ClientSafeModeProvider } from "@/components/admin/shell/client-safe-mode-context"
import { MandatoryPasswordChangeGate } from "@/components/admin/shell/mandatory-password-change-gate"
import { AdminSidebar } from "@/components/layout/admin-sidebar"
import { AdminTopbar } from "@/components/layout/admin-topbar"
import { AdminSlaProvider } from "@/components/layout/status-badge"
import { DEFAULT_SLA_OVERDUE_HOURS } from "@/lib/constants/admin-labels"
import { ThemeProvider } from "@/components/theme-provider"

export default async function AdminDashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  let session: Awaited<ReturnType<typeof requireAdminPageSession>>
  try {
    session = await requireAdminPageSession()
  } catch {
    redirect("/admin/login?session_expired=1")
  }

  const mustChangePassword = Boolean(session.user.mustChangePassword)
  if (mustChangePassword) {
    return (
      <ThemeProvider
        forcedTheme="light"
        enableSystem={false}
        disableTransitionOnChange
      >
        <main
          id="main-content"
          tabIndex={-1}
          className="min-h-screen bg-background px-4 outline-none"
        >
          <MandatoryPasswordChangeGate
            userEmail={session.user.email}
            loginHref="/admin/login?change_password=1"
          />
        </main>
      </ThemeProvider>
    )
  }

  let slaHours = DEFAULT_SLA_OVERDUE_HOURS
  let pendingQuoteCount = 0
  let overdueCount = 0
  let unreadMessagesCount = 0

  try {
    const countsRes = await db.execute<{
      sla_hours: number
      pending_quote_count: number
      overdue_count: number
      unread_messages_count: number
    }>(sql`
      WITH cfg AS (
        SELECT GREATEST(
          1,
          COALESCE(
            (SELECT sla_overdue_hours FROM agency_settings WHERE id = 'default' LIMIT 1),
            ${DEFAULT_SLA_OVERDUE_HOURS}
          )
        )::int AS sla_hours
      ),
      app_counts AS (
        SELECT
          COUNT(*)::int AS pending_quote_count,
          COUNT(*) FILTER (
            WHERE created_at < NOW() - ((SELECT sla_hours FROM cfg) * INTERVAL '1 hour')
          )::int AS overdue_count
        FROM applications
        WHERE status = 'pending_quote'
      )
      SELECT
        cfg.sla_hours,
        app_counts.pending_quote_count,
        app_counts.overdue_count,
        (
          SELECT COUNT(*)::int
          FROM contact_messages
          WHERE status = 'unread'
        ) AS unread_messages_count
      FROM cfg, app_counts
    `)

    const row = countsRes.rows[0]
    if (
      typeof row?.sla_hours === "number" &&
      Number.isFinite(row.sla_hours) &&
      row.sla_hours > 0
    ) {
      slaHours = row.sla_hours
    }
    pendingQuoteCount = Number(row?.pending_quote_count ?? 0)
    overdueCount = Number(row?.overdue_count ?? 0)
    unreadMessagesCount = Number(row?.unread_messages_count ?? 0)
  } catch (err) {
    console.error("Failed to load admin live badge counts:", err)
  }

  const user = {
    name: session.user.name,
    email: session.user.email,
    role: session.user.role ?? "staff",
  }

  return (
    <ThemeProvider
      forcedTheme="light"
      enableSystem={false}
      disableTransitionOnChange
    >
      <AdminSlaProvider slaOverdueHours={slaHours}>
        <ClientSafeModeProvider isSuperAdmin={user.role === "super_admin"}>
          <AdminShellFrame
            skipLinkLabel="Skip to main content"
            sidebar={
              <AdminSidebar
                user={user}
                pendingQuotesCount={pendingQuoteCount}
                unreadMessagesCount={unreadMessagesCount}
              />
            }
            topbar={
              <AdminTopbar
                user={user}
                pendingQuoteCount={pendingQuoteCount}
                overdueCount={overdueCount}
                unreadMessagesCount={unreadMessagesCount}
                slaOverdueHours={slaHours}
              />
            }
          >
            {/* Skip target `#main-content` is mounted by `AdminShellFrame` */}
            {children}
          </AdminShellFrame>
        </ClientSafeModeProvider>
      </AdminSlaProvider>
    </ThemeProvider>
  )
}
