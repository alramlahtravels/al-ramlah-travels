import { redirect } from "next/navigation"
import { SyncControlPlaneClient } from "@/components/admin/sync/sync-control-plane-client"
import { requireAdminPageSession } from "@/lib/auth-guard"
import {
  DEFAULT_SYNC_GLOBAL_SETTINGS,
  buildTwelveDaemonHealthSnapshot,
  queryTwelveDaemonSyncHealth,
} from "@/lib/queries/v2-inventory-sync"

export const metadata = {
  title: "12-Daemon Sync Control Plane | Al Ramlah Travels Admin",
}

function getServerNowMs(): number {
  return Date.now()
}

export default async function AdminSyncControlPlanePage() {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  // Strict `CONST-SEC-04`: 12-Daemon sync control plane is `super_admin`-only.
  if (session.user.role !== "super_admin") {
    redirect("/admin")
  }

  const serverNowMs = getServerNowMs()
  const data = await queryTwelveDaemonSyncHealth({ nowMs: serverNowMs }).catch(
    (err) => {
      console.error("[sync-page] Failed loading 12-daemon sync health:", err)
      return buildTwelveDaemonHealthSnapshot({
        globalSettings: DEFAULT_SYNC_GLOBAL_SETTINGS,
        suppliers: [],
        rateLimitStates: [],
        latestRuns: [],
        quarantinedCountsBySupplierId: {},
        walletCreditBySupplierId: {},
        stagedItems: [],
        quarantinedItems: [],
        nowMs: serverNowMs,
      })
    }
  )

  return (
    <SyncControlPlaneClient initialData={data} initialNowMs={serverNowMs} />
  )
}
