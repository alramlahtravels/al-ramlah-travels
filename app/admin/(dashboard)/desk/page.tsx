import * as React from "react"
import { desc, eq, inArray, sql } from "drizzle-orm"

import { db } from "@/db"
import * as schema from "@/db/schema"
import { requireAdminPageSession } from "@/lib/auth-guard"
import { sanitizeInquirySnapshotForStaff } from "@/lib/domain/application-drift"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"
import {
  DeskHubClient,
  type DeskApplicationItem,
} from "@/components/admin/hubs/desk-hub-client"
import type { ContactMessageData } from "@/components/admin/catalog/messages-client"

export const metadata = {
  title: "Bookings & Inquiries Desk | Al Ramlah Travels Admin",
}

const ACTIVE_PIPELINE_STATUSES = [
  "pending_quote",
  "quoted",
  "revision_requested",
  "approved",
] as const

const TERMINAL_PIPELINE_STATUSES = ["cancelled", "rejected"] as const

const ACTIVE_APPLICATIONS_LIMIT = 1000
const TERMINAL_APPLICATIONS_LIMIT = 100
const MESSAGES_PAGE_SIZE = 50

function getServerNowMs(): number {
  return Date.now()
}

interface AdminDeskPageProps {
  searchParams: Promise<{
    tab?: string
    view?: string
    q?: string
    status?: string
    source?: string
    filter?: string
    msgPage?: string
  }>
}

/**
 * Hub 3: Bookings & Inquiries Desk (/admin/desk) (`OD-12`, `Spec 0036`)
 * Streamlined 2-tab workbench:
 * 1. `pipeline`: All active applications (`pending_quote`, `quoted`, `revision_requested`, `approved`)
 *    plus bounded recent terminal history (`cancelled`, `rejected`)
 * 2. `inquiries`: Consolidated paginated Website Contact Messages (`msgPage`, 50/page)
 */
export default async function AdminDeskPage({
  searchParams,
}: AdminDeskPageProps) {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  const isSuperAdmin = session.user.role === "super_admin"

  const params = await searchParams
  const rawTab = (params.tab || "").trim().toLowerCase()
  const activeTab =
    rawTab === "inquiries" || rawTab === "web_messages" || rawTab === "messages"
      ? "inquiries"
      : "pipeline"

  const requestedMsgPage = Math.max(
    1,
    Number.parseInt(params.msgPage ?? "1", 10) || 1
  )

  const loadErrors: string[] = []

function summarizeBookedHotelsForDesk(raw: unknown): {
  bookedHotelsSummary: string | null
  bookedRoomType: string | null
} {
  const safe = sanitizeInquirySnapshotForStaff(raw)
  if (!safe) {
    return { bookedHotelsSummary: null, bookedRoomType: null }
  }
  const names: string[] = []
  if (safe.hotels?.stayLegs && safe.hotels.stayLegs.length > 0) {
    for (const leg of safe.hotels.stayLegs) {
      const cleaned = leg.hotelName.trim()
      if (cleaned && !names.includes(cleaned)) {
        names.push(cleaned)
      }
    }
  } else {
    if (safe.hotels?.makkahHotelName?.trim()) {
      names.push(safe.hotels.makkahHotelName.trim())
    }
    if (safe.hotels?.madinahHotelName?.trim()) {
      names.push(safe.hotels.madinahHotelName.trim())
    }
  }
  return {
    bookedHotelsSummary: names.length > 0 ? names.join(" / ") : null,
    bookedRoomType: safe.pricing.selectedRoomType ?? null,
  }
}

  // Fetch active pipeline dossiers separately from bounded recent terminal rows,
  // SQL total counts, message counts, and agency SLA settings in parallel.
  const [
    activeRawApplications,
    terminalRawApplications,
    appCountRows,
    msgCountRows,
    settingsRows,
    supplierRows,
  ] = await Promise.all([
    db.query.applications
      .findMany({
        where: inArray(schema.applications.status, [...ACTIVE_PIPELINE_STATUSES]),
        orderBy: [desc(schema.applications.createdAt)],
        columns: {
          documentPortalTokenHash: false,
          documentPortalTokenEncrypted: false,
          vendorExternalRefSnapshot: false,
          rawOptionRefSnapshot: false,
          upstreamSourceSnapshot: false,
          supplierPnr: false,
        },
        with: {
          departureCity: {
            columns: { cityName: true, airportCode: true },
          },
          groupPackage: {
            columns: { title: true },
          },
          groupTicket: {
            columns: { ticketCode: true, sector: true },
          },
        },
        limit: ACTIVE_APPLICATIONS_LIMIT,
      })
      .catch((err) => {
        console.error("[desk-page] Active applications query failed:", err)
        loadErrors.push("Unable to load active applications pipeline.")
        return []
      }),
    db.query.applications
      .findMany({
        where: inArray(schema.applications.status, [...TERMINAL_PIPELINE_STATUSES]),
        orderBy: [desc(schema.applications.updatedAt)],
        columns: {
          documentPortalTokenHash: false,
          documentPortalTokenEncrypted: false,
          vendorExternalRefSnapshot: false,
          rawOptionRefSnapshot: false,
          upstreamSourceSnapshot: false,
          supplierPnr: false,
        },
        with: {
          departureCity: {
            columns: { cityName: true, airportCode: true },
          },
          groupPackage: {
            columns: { title: true },
          },
          groupTicket: {
            columns: { ticketCode: true, sector: true },
          },
        },
        limit: TERMINAL_APPLICATIONS_LIMIT,
      })
      .catch((err) => {
        console.error("[desk-page] Terminal applications query failed:", err)
        loadErrors.push("Unable to load recent closed applications.")
        return []
      }),
    db
      .select({
        totalCount: sql<number>`COUNT(*)::int`,
        terminalCount: sql<number>`COUNT(*) FILTER (WHERE ${schema.applications.status} IN ('cancelled', 'rejected'))::int`,
      })
      .from(schema.applications)
      .catch((err) => {
        console.error("[desk-page] Applications count query failed:", err)
        loadErrors.push("Unable to load total applications count.")
        return []
      }),
    db
      .select({
        totalCount: sql<number>`COUNT(*)::int`,
        unreadCount: sql<number>`COUNT(*) FILTER (WHERE ${schema.contactMessages.status} = 'unread')::int`,
      })
      .from(schema.contactMessages)
      .catch((err) => {
        console.error("[desk-page] Contact messages count query failed:", err)
        loadErrors.push("Unable to load contact messages count.")
        return []
      }),
    db
      .select({
        slaOverdueHours: schema.agencySettings.slaOverdueHours,
      })
      .from(schema.agencySettings)
      .where(eq(schema.agencySettings.id, "default"))
      .limit(1)
      .catch((err) => {
        console.error("[desk-page] Agency settings query failed:", err)
        loadErrors.push("Unable to load SLA threshold settings.")
        return []
      }),
    isSuperAdmin
      ? db
          .select({
            id: schema.suppliers.id,
            name: schema.suppliers.name,
            vendorAdapter: schema.suppliers.vendorAdapter,
          })
          .from(schema.suppliers)
          .catch((err) => {
            console.error("[desk-page] Suppliers lookup failed:", err)
            return []
          })
      : Promise.resolve([]),
  ])

  const supplierById = new Map(
    supplierRows.map((row) => [
      row.id,
      { name: row.name, vendorAdapter: row.vendorAdapter },
    ])
  )

  const totalMessagesCount = Number(msgCountRows[0]?.totalCount ?? 0)
  const unreadMessagesTotalCount = Number(msgCountRows[0]?.unreadCount ?? 0)
  const totalMessagesPages = Math.max(
    1,
    Math.ceil(totalMessagesCount / MESSAGES_PAGE_SIZE)
  )
  const currentMsgPage = Math.min(requestedMsgPage, totalMessagesPages)
  const msgOffset = (currentMsgPage - 1) * MESSAGES_PAGE_SIZE

  const contactMessagesList: ContactMessageData[] = await db
    .select({
      id: schema.contactMessages.id,
      name: schema.contactMessages.name,
      email: schema.contactMessages.email,
      phone: schema.contactMessages.phone,
      whatsapp: schema.contactMessages.whatsapp,
      subject: schema.contactMessages.subject,
      message: schema.contactMessages.message,
      status: schema.contactMessages.status,
      adminNotes: schema.contactMessages.adminNotes,
      utmSource: schema.contactMessages.utmSource,
      utmMedium: schema.contactMessages.utmMedium,
      utmCampaign: schema.contactMessages.utmCampaign,
      utmContent: schema.contactMessages.utmContent,
      utmTerm: schema.contactMessages.utmTerm,
      landingPage: schema.contactMessages.landingPage,
      httpReferrer: schema.contactMessages.httpReferrer,
      createdAt: schema.contactMessages.createdAt,
    })
    .from(schema.contactMessages)
    .orderBy(desc(schema.contactMessages.createdAt))
    .limit(MESSAGES_PAGE_SIZE)
    .offset(msgOffset)
    .catch((err): ContactMessageData[] => {
      console.error("[desk-page] Contact messages query failed:", err)
      loadErrors.push("Unable to load contact messages inbox.")
      return []
    })

  const mergedById = new Map(
    [...activeRawApplications, ...terminalRawApplications].map((app) => [
      app.id,
      app,
    ])
  )
  const mergedRawApplications = Array.from(mergedById.values())

  const applicationsList: DeskApplicationItem[] = mergedRawApplications.map(
    (app) => {
      const snapshotSummary = summarizeBookedHotelsForDesk(
        app.inquirySnapshotJson
      )
      const supplierMeta =
        isSuperAdmin && app.supplierId
          ? (supplierById.get(app.supplierId) ?? null)
          : null

      return {
        id: app.id,
        referenceNumber: app.referenceNumber,
        source: app.source,
        status: app.status,
        presetMode: app.presetMode,
        customerName: app.customerName,
        customerPhone: app.customerPhone,
        customerWhatsapp: app.customerWhatsapp,
        customerCity: app.customerCity,
        adults: app.adults,
        children: app.children,
        infants: app.infants,
        totalPassportCount: app.totalPassportCount,
        bedAndSeatCount: app.bedAndSeatCount,
        includeVisa: app.includeVisa,
        includeFlights: app.includeFlights,
        includeHotels: app.includeHotels,
        includeTransport: app.includeTransport,
        includeZiyarat: app.includeZiyarat,
        ksaArrivalDate: app.ksaArrivalDate,
        ksaDepartureDate: app.ksaDepartureDate,
        totalKsaDays: app.totalKsaDays,
        calculatedVisaTotalPkr: app.calculatedVisaTotalPkr,
        agreedTotalPkr: app.agreedTotalPkr,
        amountPaidPkr: app.amountPaidPkr,
        paymentStatus: app.paymentStatus,
        createdAt: app.createdAt,
        bookedHotelsSummary: snapshotSummary.bookedHotelsSummary,
        bookedRoomType: snapshotSummary.bookedRoomType,
        supplierName: supplierMeta?.name ?? null,
        vendorAdapter: supplierMeta?.vendorAdapter ?? null,
        quotes:
          app.agreedTotalPkr > 0
            ? [
                {
                  id: app.id,
                  grandTotalPkr: app.agreedTotalPkr,
                  paymentStatus: app.paymentStatus,
                  quotedAt: app.quoteSentAt,
                },
              ]
            : [],
        departureCity: app.departureCity
          ? {
              cityName: app.departureCity.cityName,
              airportCode: app.departureCity.airportCode,
            }
          : null,
        groupPackage: app.groupPackage
          ? {
              title: app.groupPackage.title,
            }
          : null,
        groupTicket: app.groupTicket
          ? {
              ticketCode: isSuperAdmin
                ? app.groupTicket.ticketCode
                : maskPublicVendorCode(app.groupTicket.ticketCode),
              sector: app.groupTicket.sector,
            }
          : null,
      }
    }
  )

  const totalApplicationsCount = Number(
    appCountRows[0]?.totalCount ?? applicationsList.length
  )
  const terminalApplicationsTotalCount = Number(
    appCountRows[0]?.terminalCount ?? terminalRawApplications.length
  )
  const slaHours = settingsRows[0]?.slaOverdueHours || 24
  const loadError = loadErrors.length > 0 ? loadErrors.join(" ") : null

  return (
    <DeskHubClient
      initialTab={activeTab}
      initialView={params.view === "table" ? "table" : "kanban"}
      initialQuery={params.q || ""}
      initialStatus={params.status || "all"}
      initialSource={params.source || "all"}
      initialFilter={params.filter === "overdue" ? "overdue" : ""}
      initialNowMs={getServerNowMs()}
      applications={applicationsList}
      totalApplicationsCount={totalApplicationsCount}
      terminalApplicationsTotalCount={terminalApplicationsTotalCount}
      loadedTerminalCount={terminalRawApplications.length}
      slaHours={slaHours}
      contactMessages={contactMessagesList}
      messagesPage={currentMsgPage}
      messagesPageSize={MESSAGES_PAGE_SIZE}
      totalMessagesCount={totalMessagesCount}
      unreadMessagesTotalCount={unreadMessagesTotalCount}
      isSuperAdmin={isSuperAdmin}
      loadError={loadError}
    />
  )
}
