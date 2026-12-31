import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
  title: "Inventory & Sync Redirect | Al Ramlah Travels Admin",
  robots: { index: false, follow: false },
}

interface AdminStudioRedirectPageProps {
  searchParams: Promise<{
    tab?: string
  }>
}

export default async function AdminStudioRedirectPage({
  searchParams,
}: AdminStudioRedirectPageProps) {
  const resolved = await searchParams
  const tab = (resolved?.tab ?? "").trim().toLowerCase()

  if (tab === "sync" || tab === "vendor-sync" || tab === "vendor_sync" || tab === "inbox") {
    redirect("/admin/sync")
  }
  if (tab === "posters" || tab === "studio" || tab === "flyers") {
    redirect("/admin/inventory/studio")
  }
  if (tab === "tickets" || tab === "group-tickets" || tab === "group_tickets") {
    redirect("/admin/inventory?tab=tickets")
  }
  redirect("/admin/inventory")
}
