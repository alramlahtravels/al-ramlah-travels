"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowUpRight,
  Building2,
  Calendar,
  Car,
  Compass,
  FileCheck,
  MapPin,
  MessageSquare,
  Phone,
  Plane,
  Printer,
  Users,
  X,
} from "lucide-react"

import { StatusBadge, TabularPrice } from "@/components/layout/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { formatWhatsAppPhone, toWaMeUrl } from "@/lib/phone"

export interface QuickDrawerApplicationItem {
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
  presetMode?: string
  customerName: string
  customerPhone: string
  customerWhatsapp?: string
  customerCity?: string
  adults: number
  children: number
  infants: number
  totalPassportCount?: number
  bedAndSeatCount?: number
  includeVisa?: boolean
  includeFlights?: boolean
  includeHotels?: boolean
  includeTransport?: boolean
  includeZiyarat?: boolean
  ksaArrivalDate?: string | null
  ksaDepartureDate?: string | null
  totalKsaDays?: number | null
  agreedTotalPkr?: number
  amountPaidPkr?: number
  paymentStatus?: string
  createdAt: Date | string
  quotes?: {
    id: string
    grandTotalPkr: number
    paymentStatus: string
    quotedAt?: Date | null
  }[]
  departureCity?: {
    cityName: string
    airportCode: string
  } | null
  groupPackage?: {
    title: string
  } | null
  groupTicket?: {
    ticketCode: string
    sector: string
  } | null
  bookedHotelsSummary?: string | null
  bookedRoomType?: string | null
  supplierName?: string | null
  vendorAdapter?: string | null
}

interface ApplicationQuickDrawerProps {
  application: QuickDrawerApplicationItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
  slaHours?: number
  nowMs?: number
  isSuperAdmin?: boolean
}

function getSourceLabel(source: QuickDrawerApplicationItem["source"]): string {
  switch (source) {
    case "custom_builder":
      return "Custom Builder"
    case "group_booking":
      return "Group Package"
    case "group_ticket":
      return "Group Ticket"
    case "hajj_inquiry":
      return "Hajj Inquiry"
  }
}

export function ApplicationQuickDrawer({
  application,
  open,
  onOpenChange,
  slaHours = 24,
  nowMs = 0,
  isSuperAdmin = false,
}: ApplicationQuickDrawerProps) {
  if (!application) {
    return (
      <Drawer open={false} onOpenChange={onOpenChange} swipeDirection="right">
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Application Preview</DrawerTitle>
          </DrawerHeader>
        </DrawerContent>
      </Drawer>
    )
  }

  const latestQuote = application.quotes?.[0]
  const resolvedTotalPkr =
    application.agreedTotalPkr && application.agreedTotalPkr > 0
      ? application.agreedTotalPkr
      : (latestQuote?.grandTotalPkr ?? 0)
  const paidPkr = application.amountPaidPkr ?? 0
  const balanceDuePkr = Math.max(0, resolvedTotalPkr - paidPkr)
  const resolvedPaymentStatus =
    application.paymentStatus ?? latestQuote?.paymentStatus ?? "unpaid"

  const voucherReady =
    application.status === "approved" &&
    resolvedTotalPkr > 0 &&
    (resolvedPaymentStatus === "deposit_paid" ||
      resolvedPaymentStatus === "paid_in_full")

  const createdMs = new Date(application.createdAt).getTime()
  const elapsedHours =
    nowMs > 0 && Number.isFinite(createdMs)
      ? Math.floor(Math.max(0, nowMs - createdMs) / 3_600_000)
      : 0
  const isOverdue =
    application.status === "pending_quote" &&
    nowMs > 0 &&
    elapsedHours >= slaHours

  const cleanWa = formatWhatsAppPhone(
    application.customerWhatsapp || application.customerPhone
  )
  const waMessage = `Assalam-o-Alaikum ${application.customerName}, regarding your Al Ramlah Travels inquiry (${application.referenceNumber}).`
  const waUrl = toWaMeUrl(cleanWa, waMessage)

  const totalPassports =
    application.totalPassportCount ??
    application.adults + application.children + application.infants
  const bedAndSeats =
    application.bedAndSeatCount ?? application.adults + application.children

  return (
    <Drawer open={open} onOpenChange={onOpenChange} swipeDirection="right">
      <DrawerContent className="data-[swipe-axis=x]:sm:[--drawer-content-width:28rem]">
        <DrawerHeader className="flex flex-col gap-2 border-b border-border bg-secondary/40 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-sm font-bold text-primary">
                  {application.referenceNumber}
                </span>
                <Badge variant="outline" className="text-xs font-medium">
                  {getSourceLabel(application.source)}
                </Badge>
                {application.bookedRoomType && (
                  <Badge
                    variant="outline"
                    className="border-border bg-card text-xs font-medium text-foreground capitalize"
                  >
                    {application.bookedRoomType.replace(/_/g, " ")} Room
                  </Badge>
                )}
                {isSuperAdmin === true && application.supplierName && (
                  <Badge
                    variant="outline"
                    className="border-status-success-border bg-status-success-bg text-xs font-semibold text-status-success"
                  >
                    {application.supplierName}
                    {application.vendorAdapter &&
                    application.vendorAdapter !== "manual"
                      ? ` · ${application.vendorAdapter.replace(/_mcp$/i, "")}`
                      : ""}
                  </Badge>
                )}
              </div>
              <DrawerTitle className="font-display text-lg font-bold text-foreground">
                {application.customerName}
              </DrawerTitle>
            </div>

            <DrawerClose
              render={
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Close quick dossier drawer"
                />
              }
            >
              <X className="size-4" aria-hidden="true" />
            </DrawerClose>
          </div>

          <DrawerDescription className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3" aria-hidden="true" />
              {application.customerCity || "Pakistan"}
            </span>
            <StatusBadge
              status={application.status}
              createdAt={application.createdAt}
              showSlaWarning={true}
            />
            {isOverdue && (
              <Badge
                variant="outline"
                className="border-status-danger-border bg-status-danger-bg font-mono text-[11px] font-bold text-status-danger"
              >
                {elapsedHours}h+ SLA
              </Badge>
            )}
          </DrawerDescription>
        </DrawerHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4 text-xs">
          {/* Quick Contact Links */}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`tel:${application.customerPhone}`}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-1.5 font-mono text-xs font-medium text-foreground transition-colors hover:bg-secondary/80 motion-reduce:transition-none"
            >
              <Phone className="size-3.5 text-primary" aria-hidden="true" />
              <span>{application.customerPhone}</span>
            </a>

            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-status-success-border bg-status-success-bg px-3 py-1.5 text-xs font-semibold text-status-success transition-colors hover:bg-status-success-bg/80 motion-reduce:transition-none"
              >
                <MessageSquare className="size-3.5" aria-hidden="true" />
                <span>WhatsApp Chat</span>
              </a>
            )}
          </div>

          {/* Pilgrim Breakdown */}
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-secondary/40 p-3">
            <div className="flex items-center justify-between font-semibold text-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Users className="size-3.5 text-primary" aria-hidden="true" />
                <span>Passenger Manifest</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums">
                {totalPassports} Passports · {bedAndSeats} Beds/Seats
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-card p-2">
                <span className="block text-[11px] text-muted-foreground">
                  Adults
                </span>
                <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                  {application.adults}
                </span>
              </div>
              <div className="rounded-lg bg-card p-2">
                <span className="block text-[11px] text-muted-foreground">
                  Children
                </span>
                <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                  {application.children}
                </span>
              </div>
              <div className="rounded-lg bg-card p-2">
                <span className="block text-[11px] text-muted-foreground">
                  Infants
                </span>
                <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                  {application.infants}
                </span>
              </div>
            </div>
          </div>

          {/* Itinerary & Dates */}
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
            <span className="font-semibold text-foreground">
              Itinerary &amp; Schedule
            </span>

            {application.groupPackage?.title && (
              <p className="font-medium text-primary">
                {application.groupPackage.title}
              </p>
            )}

            {application.groupTicket && (
              <p className="font-mono font-semibold text-primary">
                {application.groupTicket.ticketCode} ·{" "}
                {application.groupTicket.sector}
              </p>
            )}

            {(application.bookedHotelsSummary || application.bookedRoomType) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-secondary/50 px-2.5 py-2 text-xs text-foreground">
                <Building2
                  className="size-3.5 shrink-0 text-gold-text"
                  aria-hidden="true"
                />
                <span className="font-medium">
                  {application.bookedHotelsSummary || "Booked Hotel Tier"}
                </span>
                {application.bookedRoomType && (
                  <span className="text-muted-foreground capitalize">
                    ({application.bookedRoomType.replace(/_/g, " ")})
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
              {application.departureCity && (
                <span className="inline-flex items-center gap-1">
                  <Plane className="size-3.5 text-gold-text" aria-hidden="true" />
                  <span>
                    {application.departureCity.cityName} (
                    {application.departureCity.airportCode})
                  </span>
                </span>
              )}

              {(application.ksaArrivalDate || application.ksaDepartureDate) && (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Calendar className="size-3.5 text-primary" aria-hidden="true" />
                  <span>
                    {application.ksaArrivalDate ?? "TBD"} →{" "}
                    {application.ksaDepartureDate ?? "TBD"}
                  </span>
                  {application.totalKsaDays && (
                    <span>({application.totalKsaDays}d)</span>
                  )}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {application.includeVisa && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <FileCheck className="size-3 text-primary" aria-hidden="true" />
                  <span>Visa</span>
                </Badge>
              )}
              {application.includeFlights && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Plane className="size-3 text-status-info" aria-hidden="true" />
                  <span>Flights</span>
                </Badge>
              )}
              {application.includeHotels && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Building2
                    className="size-3 text-status-warning"
                    aria-hidden="true"
                  />
                  <span>Hotels</span>
                </Badge>
              )}
              {application.includeTransport && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Car className="size-3 text-status-success" aria-hidden="true" />
                  <span>Transport</span>
                </Badge>
              )}
              {application.includeZiyarat && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Compass className="size-3 text-gold-text" aria-hidden="true" />
                  <span>Ziyarat</span>
                </Badge>
              )}
            </div>
          </div>

          {/* Payment Summary */}
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-secondary/35 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-foreground">
                Financial Summary
              </span>
              <Badge variant="outline" className="text-[11px] capitalize">
                {resolvedPaymentStatus.replace(/_/g, " ")}
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <span className="block text-[11px] text-muted-foreground">
                  Total PKR
                </span>
                {resolvedTotalPkr > 0 ? (
                  <TabularPrice
                    amount={resolvedTotalPkr}
                    className="text-xs font-bold text-primary"
                  />
                ) : (
                  <span className="font-semibold text-status-warning">
                    Pending
                  </span>
                )}
              </div>
              <div>
                <span className="block text-[11px] text-muted-foreground">
                  Paid
                </span>
                <TabularPrice
                  amount={paidPkr}
                  className="text-xs font-bold text-status-success"
                />
              </div>
              <div>
                <span className="block text-[11px] text-muted-foreground">
                  Balance
                </span>
                <TabularPrice
                  amount={balanceDuePkr}
                  className="text-xs font-bold text-foreground"
                />
              </div>
            </div>
          </div>
        </div>

        <DrawerFooter className="border-t border-border bg-card p-4">
          <div className="flex w-full flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="flex-1 cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              render={<Link href={`/admin/applications/${application.id}`} />}
              nativeButton={false}
            >
              <span>Open Full Dossier</span>
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Button>

            {voucherReady && (
              <Button
                variant="outline"
                size="sm"
                className="cursor-pointer gap-1.5 border-status-success-border bg-status-success-bg text-xs font-semibold text-status-success"
                render={
                  <Link
                    href={`/admin/applications/${application.id}/voucher`}
                    target="_blank"
                  />
                }
                nativeButton={false}
              >
                <Printer className="size-3.5" aria-hidden="true" />
                <span>Voucher</span>
              </Button>
            )}

            <DrawerClose
              render={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="cursor-pointer text-xs"
                />
              }
            >
              Close
            </DrawerClose>
          </div>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
