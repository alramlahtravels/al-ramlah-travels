import * as React from "react"
import Link from "next/link"
import { desc } from "drizzle-orm"

import type { SavedLiveGdsQuoteSummary } from "@/app/actions/live-gds"
import { LiveGdsDesk } from "@/components/admin/gds"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { db } from "@/db"
import { liveGdsQuotes } from "@/db/schema/crm-quotes"
import { requireAdminPageSession } from "@/lib/auth-guard"

export const metadata = {
  title: "Live GDS Desk | Al Ramlah Travels Admin",
}

function getServerNowMs(): number {
  return Date.now()
}

export default async function AdminLiveGdsDeskPage() {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  const isSuperAdmin = session.user.role === "super_admin"

  // Server-side `T-061` projection: only query wholesale columns for `super_admin`.
  const recentSavedQuotes: SavedLiveGdsQuoteSummary[] = isSuperAdmin
    ? await db
        .select({
          id: liveGdsQuotes.id,
          originCode: liveGdsQuotes.originCode,
          destinationCode: liveGdsQuotes.destinationCode,
          departureDate: liveGdsQuotes.departureDate,
          returnDate: liveGdsQuotes.returnDate,
          cabinClass: liveGdsQuotes.cabinClass,
          airlineIata: liveGdsQuotes.airlineIata,
          airlineNameSnapshot: liveGdsQuotes.airlineNameSnapshot,
          suggestedRetailPkr: liveGdsQuotes.suggestedRetailPkr,
          holdTtlMinutes: liveGdsQuotes.holdTtlMinutes,
          createdAt: liveGdsQuotes.createdAt,
          expiresAt: liveGdsQuotes.expiresAt,
          providerAdapter: liveGdsQuotes.providerAdapter,
          netPayablePkr: liveGdsQuotes.netPayablePkr,
        })
        .from(liveGdsQuotes)
        .orderBy(desc(liveGdsQuotes.createdAt))
        .limit(20)
        .then((rows) =>
          rows.map((row) => ({
            id: row.id,
            originCode: row.originCode,
            destinationCode: row.destinationCode,
            departureDate: row.departureDate,
            returnDate: row.returnDate,
            cabinClass: row.cabinClass,
            airlineIata: row.airlineIata,
            airlineNameSnapshot: row.airlineNameSnapshot,
            suggestedRetailPkr: row.suggestedRetailPkr,
            holdTtlMinutes: row.holdTtlMinutes,
            createdAtIso: row.createdAt.toISOString(),
            expiresAtIso: row.expiresAt?.toISOString() ?? null,
            providerAdapter: row.providerAdapter,
            netPayablePkr: row.netPayablePkr,
            marginPkr: row.suggestedRetailPkr - row.netPayablePkr,
          }))
        )
        .catch((err) => {
          console.error("[live-gds-page] Failed loading saved quotes:", err)
          return []
        })
    : await db
        .select({
          id: liveGdsQuotes.id,
          originCode: liveGdsQuotes.originCode,
          destinationCode: liveGdsQuotes.destinationCode,
          departureDate: liveGdsQuotes.departureDate,
          returnDate: liveGdsQuotes.returnDate,
          cabinClass: liveGdsQuotes.cabinClass,
          airlineIata: liveGdsQuotes.airlineIata,
          airlineNameSnapshot: liveGdsQuotes.airlineNameSnapshot,
          suggestedRetailPkr: liveGdsQuotes.suggestedRetailPkr,
          holdTtlMinutes: liveGdsQuotes.holdTtlMinutes,
          createdAt: liveGdsQuotes.createdAt,
          expiresAt: liveGdsQuotes.expiresAt,
        })
        .from(liveGdsQuotes)
        .orderBy(desc(liveGdsQuotes.createdAt))
        .limit(20)
        .then((rows) =>
          rows.map((row) => ({
            id: row.id,
            originCode: row.originCode,
            destinationCode: row.destinationCode,
            departureDate: row.departureDate,
            returnDate: row.returnDate,
            cabinClass: row.cabinClass,
            airlineIata: row.airlineIata,
            airlineNameSnapshot: row.airlineNameSnapshot,
            suggestedRetailPkr: row.suggestedRetailPkr,
            holdTtlMinutes: row.holdTtlMinutes,
            createdAtIso: row.createdAt.toISOString(),
            expiresAtIso: row.expiresAt?.toISOString() ?? null,
          }))
        )
        .catch((err) => {
          console.error("[live-gds-page] Failed loading saved quotes:", err)
          return []
        })

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/admin" />}>
              Admin
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/admin/desk" />}>
              Bookings &amp; Inquiries Desk
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Live GDS Desk</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <LiveGdsDesk
        isSuperAdmin={isSuperAdmin}
        initialNowMs={getServerNowMs()}
        recentSavedQuotes={recentSavedQuotes}
      />
    </div>
  )
}
