"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowUpRight,
  Building2,
  Calendar,
  Car,
  Compass,
  Eye,
  FileCheck,
  MapPin,
  MessageSquare,
  Plane,
  Users,
} from "lucide-react"

import { ApplicationQuickDrawer } from "@/components/admin/applications/application-quick-drawer"
import { StatusBadge, TabularPrice } from "@/components/layout/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DataTable,
  DataTableColumnHeader,
  createDataTableColumnHelper,
  type DataTableColumnDef,
} from "@/components/ui/data-table"
import { formatWhatsAppPhone } from "@/lib/phone"

export interface ApplicationRowItem {
  id: string
  referenceNumber: string
  source: "custom_builder" | "group_booking" | "hajj_inquiry" | "group_ticket"
  status:
    | "pending_quote"
    | "quoted"
    | "revision_requested"
    | "approved"
    | "rejected"
    | "cancelled"
  presetMode: string
  customerName: string
  customerPhone: string
  customerWhatsapp: string
  customerCity: string
  adults: number
  children: number
  childrenWithoutBed?: number
  infants: number
  totalPassportCount: number
  bedAndSeatCount: number
  includeVisa: boolean
  includeFlights: boolean
  includeHotels: boolean
  includeTransport: boolean
  includeZiyarat: boolean
  ksaArrivalDate: string | null
  ksaDepartureDate: string | null
  totalKsaDays: number | null
  citySequence?: string | null
  entryAirport?: string | null
  exitAirport?: string | null
  preferredArrivalDate?: string | null
  ownFlightDetails?: string | null
  isDirectFlight?: boolean | null
  flightStopsCount?: number | null
  viaAirportCode?: string | null
  ticketMealIncluded?: boolean | null
  calculatedVisaTotalPkr: number | null
  agreedTotalPkr?: number
  amountPaidPkr?: number
  paymentStatus?: string
  createdAt: Date
  quotes?: {
    id: string
    grandTotalPkr: number
    paymentStatus: string
    quotedAt: Date | null
  }[]
  departureCity?: {
    cityName: string
    airportCode: string
  } | null
  groupPackage?: {
    title: string
    packageMode?: "with_flight" | "land_only"
  } | null
  groupTicket?: {
    ticketCode: string
    sector: string
    mealIncluded?: boolean | null
    isDirect?: boolean | null
    stopsCount?: number | null
    viaAirportCode?: string | null
  } | null
  bookedHotelsSummary?: string | null
  bookedRoomType?: string | null
  supplierName?: string | null
  vendorAdapter?: string | null
  fulfillmentMode?: "held_allotment" | "prepaid_unheld" | "on_request" | null
  bankSettlementReady?: boolean | null
  holdPolicySummary?: string | null
  requiresPortal2fa?: boolean | null
  hasSupplierPnr?: boolean
  voucherHeldForSupplierPnr?: boolean
}

const applicationColumnHelper =
  createDataTableColumnHelper<ApplicationRowItem>()

function resolveAppTotalPkr(app: ApplicationRowItem): number {
  const latestQuote = app.quotes?.[0]
  return app.agreedTotalPkr && app.agreedTotalPkr > 0
    ? app.agreedTotalPkr
    : (latestQuote?.grandTotalPkr ?? 0)
}

export function ApplicationsTable({
  applications,
  isSuperAdmin = false,
  slaHours,
  nowMs,
}: {
  applications: ApplicationRowItem[]
  isSuperAdmin?: boolean
  slaHours?: number
  nowMs?: number
}) {
  const [quickViewApp, setQuickViewApp] =
    React.useState<ApplicationRowItem | null>(null)

  const columns = React.useMemo<DataTableColumnDef<ApplicationRowItem>[]>(
    () => [
      applicationColumnHelper.accessor((row): unknown => row.referenceNumber, {
        id: "referenceNumber",
        sortFn: (rowA, rowB) =>
          rowA.original.referenceNumber.localeCompare(
            rowB.original.referenceNumber
          ),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Reference" />
        ),
        cell: ({ row }) => {
          const app = row.original
          return (
            <div className="font-mono text-xs font-bold text-primary">
              <Link
                href={`/admin/applications/${app.id}`}
                className="inline-flex items-center gap-1 rounded hover:text-primary/80 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {app.referenceNumber}
              </Link>
              <div className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                {new Date(app.createdAt).toLocaleDateString("en-PK", {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </div>
            </div>
          )
        },
      }),
      applicationColumnHelper.accessor((row): unknown => row.customerName, {
        id: "customerName",
        sortFn: (rowA, rowB) =>
          rowA.original.customerName.localeCompare(rowB.original.customerName),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Pilgrim Contact" />
        ),
        cell: ({ row }) => {
          const app = row.original
          const cleanWaPhone = formatWhatsAppPhone(
            app.customerWhatsapp || app.customerPhone
          )
          const waLink = `https://wa.me/${cleanWaPhone}`
          return (
            <div className="flex flex-col">
              <span className="text-sm font-semibold text-foreground">
                {app.customerName}
              </span>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <MapPin
                    className="size-3 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {app.customerCity}
                </span>
                <span>•</span>
                <a
                  href={waLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded text-status-success hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  title="Open WhatsApp chat"
                >
                  <MessageSquare className="size-3" aria-hidden="true" />
                  <span className="font-mono text-[11px] tabular-nums">
                    {app.customerPhone}
                  </span>
                </a>
              </div>
            </div>
          )
        },
      }),
      applicationColumnHelper.accessor((row): unknown => row.source, {
        id: "source",
        sortFn: (rowA, rowB) =>
          rowA.original.source.localeCompare(rowB.original.source),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Source & Mode" />
        ),
        cell: ({ row }) => {
          const app = row.original
          return (
            <div className="flex flex-col gap-1">
              {app.source === "custom_builder" ? (
                <Badge
                  variant="outline"
                  className="w-fit border-primary/20 bg-primary/5 text-[11px] font-medium text-primary"
                >
                  Custom Builder
                </Badge>
              ) : app.source === "group_booking" ? (
                <Badge
                  variant="outline"
                  className="w-fit border-gold-border/60 bg-accent text-[11px] font-medium text-gold-foreground"
                >
                  Group Package
                </Badge>
              ) : app.source === "group_ticket" ? (
                <Badge
                  variant="outline"
                  className="w-fit border-status-info-border bg-status-info-bg text-[11px] font-medium text-status-info"
                >
                  Group Ticket
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="w-fit border-border bg-secondary text-[11px] font-medium text-foreground"
                >
                  Hajj Inquiry
                </Badge>
              )}
              <span className="max-w-[140px] truncate text-[11px] text-muted-foreground">
                {app.groupPackage?.title ||
                  app.groupTicket?.sector ||
                  app.presetMode.replace(/_/g, " ")}
              </span>
            </div>
          )
        },
      }),
      applicationColumnHelper.accessor(
        (row): unknown => row.ksaArrivalDate ?? "",
        {
          id: "datesPilgrims",
          sortFn: (rowA, rowB) =>
            (rowA.original.ksaArrivalDate ?? "").localeCompare(
              rowB.original.ksaArrivalDate ?? ""
            ),
          header: ({ column }) => (
            <DataTableColumnHeader column={column} title="Dates & Pilgrims" />
          ),
          cell: ({ row }) => {
            const app = row.original
            const arrivalStr = app.ksaArrivalDate
              ? new Date(app.ksaArrivalDate).toLocaleDateString("en-PK", {
                  month: "short",
                  day: "numeric",
                })
              : null
            const departureStr = app.ksaDepartureDate
              ? new Date(app.ksaDepartureDate).toLocaleDateString("en-PK", {
                  month: "short",
                  day: "numeric",
                })
              : null
            return (
              <div className="flex flex-col gap-0.5 text-xs">
                {arrivalStr && departureStr ? (
                  <div className="flex items-center gap-1 font-medium text-foreground">
                    <Calendar
                      className="size-3 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>
                      {arrivalStr} to {departureStr}
                    </span>
                    {app.totalKsaDays && (
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        ({app.totalKsaDays}d)
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground italic">
                    Flexible Dates
                  </span>
                )}
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Users className="size-3" aria-hidden="true" />
                  <span className="tabular-nums">
                    {app.includeHotels && app.source !== "group_ticket" ? (
                      <>
                        {app.totalPassportCount} Pax (
                        {Math.max(
                          0,
                          app.bedAndSeatCount -
                            Math.min(app.children, app.childrenWithoutBed ?? 0)
                        )}{" "}
                        {Math.max(
                          0,
                          app.bedAndSeatCount -
                            Math.min(app.children, app.childrenWithoutBed ?? 0)
                        ) === 1
                          ? "Bed"
                          : "Beds"}
                        {app.infants > 0 ? `, ${app.infants} Inf` : ""})
                      </>
                    ) : app.source === "group_ticket" ||
                      app.includeFlights ||
                      app.includeTransport ? (
                      <>
                        {app.totalPassportCount} Pax ({app.bedAndSeatCount}{" "}
                        {app.bedAndSeatCount === 1 ? "Seat" : "Seats"}
                        {app.infants > 0 ? `, ${app.infants} Inf` : ""})
                      </>
                    ) : (
                      <>
                        {app.totalPassportCount} Pax
                        {app.infants > 0 ? ` (${app.infants} Inf)` : ""}
                      </>
                    )}
                  </span>
                </div>
              </div>
            )
          },
        }
      ),
      applicationColumnHelper.display({
        id: "pillars",
        header: "Pillars",
        cell: ({ row }) => {
          const app = row.original
          return (
            <div className="flex items-center gap-1">
              <span
                title={app.includeVisa ? "Visa Included" : "No Visa"}
                className={`rounded-md p-1 ${app.includeVisa ? "bg-primary/10 text-primary" : "text-muted-foreground/30"}`}
              >
                <FileCheck className="size-3.5" aria-hidden="true" />
              </span>
              <span
                title={app.includeFlights ? "Flights Included" : "No Flights"}
                className={`rounded-md p-1 ${app.includeFlights ? "bg-status-info-bg text-status-info" : "text-muted-foreground/30"}`}
              >
                <Plane className="size-3.5" aria-hidden="true" />
              </span>
              <span
                title={app.includeHotels ? "Hotels Included" : "No Hotels"}
                className={`rounded-md p-1 ${app.includeHotels ? "bg-status-warning-bg text-status-warning" : "text-muted-foreground/30"}`}
              >
                <Building2 className="size-3.5" aria-hidden="true" />
              </span>
              <span
                title={
                  app.includeTransport ? "Transport Included" : "No Transport"
                }
                className={`rounded-md p-1 ${app.includeTransport ? "bg-status-success-bg text-status-success" : "text-muted-foreground/30"}`}
              >
                <Car className="size-3.5" aria-hidden="true" />
              </span>
              <span
                title={app.includeZiyarat ? "Ziyarat Included" : "No Ziyarat"}
                className={`rounded-md p-1 ${app.includeZiyarat ? "bg-accent text-gold-text" : "text-muted-foreground/30"}`}
              >
                <Compass className="size-3.5" aria-hidden="true" />
              </span>
            </div>
          )
        },
      }),
      applicationColumnHelper.accessor((row): unknown => row.status, {
        id: "status",
        sortFn: (rowA, rowB) =>
          rowA.original.status.localeCompare(rowB.original.status),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => {
          const app = row.original
          return (
            <StatusBadge
              status={app.status}
              createdAt={app.createdAt}
              slaOverdueHours={slaHours}
              nowMs={nowMs}
              showSlaWarning={true}
            />
          )
        },
      }),
      applicationColumnHelper.accessor(
        (row): unknown => resolveAppTotalPkr(row),
        {
          id: "grandTotal",
          sortFn: (rowA, rowB) =>
            resolveAppTotalPkr(rowA.original) -
            resolveAppTotalPkr(rowB.original),
          header: ({ column }) => (
            <div className="flex justify-end">
              <DataTableColumnHeader column={column} title="Grand Total" />
            </div>
          ),
          cell: ({ row }) => {
            const app = row.original
            const latestQuote = app.quotes?.[0]
            const resolvedTotalPkr = resolveAppTotalPkr(app)
            const resolvedPaymentStatus =
              app.paymentStatus ?? latestQuote?.paymentStatus ?? "unpaid"
            const hasActiveQuote = resolvedTotalPkr > 0
            return (
              <div className="text-right">
                {hasActiveQuote ? (
                  <div className="flex flex-col items-end">
                    <TabularPrice
                      amount={resolvedTotalPkr}
                      className="text-sm font-bold text-foreground"
                    />
                    {resolvedPaymentStatus === "paid_in_full" && (
                      <span className="text-[11px] font-semibold text-status-success">
                        Paid Full
                      </span>
                    )}
                    {resolvedPaymentStatus === "deposit_paid" && (
                      <span className="text-[11px] font-semibold text-status-info">
                        Deposit Verified
                      </span>
                    )}
                    {resolvedPaymentStatus === "partially_paid" && (
                      <span className="text-[11px] font-semibold text-status-warning">
                        Partial Deposit
                      </span>
                    )}
                  </div>
                ) : app.calculatedVisaTotalPkr && app.includeVisa ? (
                  <div className="flex flex-col items-end">
                    <TabularPrice
                      amount={app.calculatedVisaTotalPkr}
                      className="font-mono text-xs text-muted-foreground"
                    />
                    <span className="text-[11px] text-muted-foreground/80 italic">
                      Visa Calc
                    </span>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">Pending</span>
                )}
              </div>
            )
          },
        }
      ),
      applicationColumnHelper.display({
        id: "actions",
        header: () => <div className="text-right font-medium">Actions</div>,
        cell: ({ row }) => {
          const app = row.original
          return (
            <div className="flex items-center justify-end gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon-xs"
                aria-label={`Quick view ${app.referenceNumber}`}
                title="Quick dossier preview"
                onClick={() => setQuickViewApp(app)}
                className="cursor-pointer border-border text-muted-foreground hover:border-gold hover:text-primary"
              >
                <Eye className="size-3.5" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="border-border text-xs font-medium hover:border-gold hover:bg-accent/50 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                render={<Link href={`/admin/applications/${app.id}`} />}
                nativeButton={false}
              >
                <span>Dossier</span>
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          )
        },
      }),
    ],
    [slaHours, nowMs]
  )

  return (
    <>
      <DataTable
        data={applications}
        columns={columns}
        getRowId={(row) => row.id}
        enableSearch={false}
        enablePagination={false}
        enableColumnVisibility={false}
        emptyTitle="No Applications Found"
        emptyDescription="No pilgrim inquiries match your active search or filter criteria. Try adjusting your filters."
      />

      <ApplicationQuickDrawer
        application={quickViewApp}
        open={Boolean(quickViewApp)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setQuickViewApp(null)
        }}
        slaHours={slaHours}
        nowMs={nowMs}
        isSuperAdmin={isSuperAdmin}
      />
    </>
  )
}
