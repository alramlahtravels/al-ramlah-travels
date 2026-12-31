import Link from "next/link"
import { asc, desc, eq, inArray, isNull } from "drizzle-orm"

import type { SavedLiveGdsQuoteSummary } from "@/app/actions/live-gds"
import {
  QuoteBuilderClient,
  type QuoteCustomerOption,
  type QuoteGroupTicketOption,
  type QuoteHotelOption,
  type QuotePackageOptionItem,
  type QuoteTransportSectorOption,
  type QuoteVehicleOption,
} from "@/components/admin/desk/quote-builder-client"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { db } from "@/db"
import {
  departureCities,
  hotels,
  transportSectors,
  vehicles,
} from "@/db/schema/catalog"
import {
  customerQuoteOptions,
  customerQuotes,
  customers,
  liveGdsQuotes,
} from "@/db/schema/crm-quotes"
import {
  parseQuoteOptionImmutableSnapshotJsonb,
  parseRoomMixJsonb,
} from "@/db/schema/jsonb-parsers"
import { groupTickets } from "@/db/schema/packages"
import { umrahFlightGroups, umrahPackageOptions } from "@/db/schema/packages-v2"
import { requireAdminPageSession } from "@/lib/auth-guard"
import {
  redactCustomerQuoteForRole,
  type CustomerQuoteRecord,
  type QuoteOptionRecord,
  type RedactedCustomerQuote,
} from "@/lib/domain/v2-admin-ops"

export const metadata = {
  title: "Multi-Option Quote Builder | Al Ramlah Travels Admin",
}

function getServerNowMs(): number {
  return Date.now()
}

function pickFirstString(
  raw: string | string[] | undefined
): string | undefined {
  if (typeof raw === "string") {
    const trimmed = raw.trim()
    return trimmed.length > 0 ? trimmed : undefined
  }
  if (Array.isArray(raw) && typeof raw[0] === "string") {
    const trimmed = raw[0].trim()
    return trimmed.length > 0 ? trimmed : undefined
  }
  return undefined
}

function mapOptionRow(
  row: typeof customerQuoteOptions.$inferSelect
): QuoteOptionRecord {
  const snapshot = parseQuoteOptionImmutableSnapshotJsonb(
    row.immutableSnapshotJson
  ) ?? {
    schemaVersion: 1 as const,
    capturedAtIso: row.createdAt.toISOString(),
    sourceKind:
      row.sourceKind === "umrah_package" ||
      row.sourceKind === "group_ticket" ||
      row.sourceKind === "live_gds" ||
      row.sourceKind === "hotels_only"
        ? row.sourceKind
        : "custom_mix",
    stays: [],
  }

  return {
    id: row.id,
    quoteId: row.quoteId,
    optionOrder: row.optionOrder,
    label: row.label,
    sourceKind: row.sourceKind,
    sourcePackageOptionId: row.sourcePackageOptionId,
    sourceGroupTicketId: row.sourceGroupTicketId,
    sourceLiveGdsQuoteId: row.sourceLiveGdsQuoteId,
    primaryRoomTier: row.primaryRoomTier,
    roomMixJson: parseRoomMixJsonb(row.roomMixJson),
    immutableSnapshotJson: snapshot,
    totalRetailPkr: row.totalRetailPkr,
    totalNetCostPkr: row.totalNetCostPkr,
    marginPkr: row.marginPkr,
    minAllowedRetailPkr: row.minAllowedRetailPkr,
    belowMinMargin: row.belowMinMargin,
    isRecommended: row.isRecommended,
    isSelectedByCustomer: row.isSelectedByCustomer,
    createdAtIso: row.createdAt.toISOString(),
    updatedAtIso: row.updatedAt.toISOString(),
  }
}

export default async function AdminQuoteBuilderPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  const isSuperAdmin = session.user.role === "super_admin"
  const roleLabel = isSuperAdmin ? "super_admin" : "staff"
  const resolvedParams = await searchParams

  const initialCustomerId = pickFirstString(resolvedParams.customerId)
  const initialQuoteId = pickFirstString(resolvedParams.quoteId)
  const rawTab = pickFirstString(resolvedParams.tab)
  const initialTab =
    isSuperAdmin && rawTab === "discounts" ? "discounts" : "builder"

  const [
    quoteRows,
    customerRows,
    packageOptionRows,
    ticketRows,
    hotelRows,
    sectorRows,
    vehicleRows,
    gdsRows,
  ] = await Promise.all([
    db
      .select({
        quote: customerQuotes,
        customerName: customers.fullName,
        customerWhatsapp: customers.whatsappE164,
      })
      .from(customerQuotes)
      .innerJoin(customers, eq(customerQuotes.customerId, customers.id))
      .orderBy(desc(customerQuotes.updatedAt))
      .limit(60)
      .catch((err) => {
        console.error("[quotes-page] Failed loading customer quotes:", err)
        return []
      }),
    db
      .select({
        id: customers.id,
        customerCode: customers.customerCode,
        fullName: customers.fullName,
        phoneE164: customers.phoneE164,
        whatsappE164: customers.whatsappE164,
      })
      .from(customers)
      .where(isNull(customers.mergedIntoCustomerId))
      .orderBy(asc(customers.fullName))
      .limit(200)
      .catch((err) => {
        console.error("[quotes-page] Failed loading customers:", err)
        return []
      }),
    db
      .select({
        id: umrahPackageOptions.id,
        optionCode: umrahPackageOptions.optionCode,
        title: umrahPackageOptions.title,
        tier: umrahPackageOptions.tier,
        totalMakkahNights: umrahPackageOptions.totalMakkahNights,
        totalMadinahNights: umrahPackageOptions.totalMadinahNights,
        sharingPkr: umrahPackageOptions.sharingPkr,
        quintPkr: umrahPackageOptions.quintPkr,
        quadPkr: umrahPackageOptions.quadPkr,
        triplePkr: umrahPackageOptions.triplePkr,
        doublePkr: umrahPackageOptions.doublePkr,
        cwbPkr: umrahPackageOptions.cwbPkr,
        infantPkr: umrahPackageOptions.infantPkr,
        leadPricePkr: umrahPackageOptions.leadPricePkr,
        packageMode: umrahFlightGroups.packageMode,
        departureDate: umrahFlightGroups.departureDate,
        returnDate: umrahFlightGroups.returnDate,
        airlineNameSnapshot: umrahFlightGroups.airlineNameSnapshot,
        outboundFlightNo: umrahFlightGroups.outboundFlightNo,
        cityName: departureCities.cityName,
        airportCode: departureCities.airportCode,
      })
      .from(umrahPackageOptions)
      .innerJoin(
        umrahFlightGroups,
        eq(umrahPackageOptions.flightGroupId, umrahFlightGroups.id)
      )
      .leftJoin(
        departureCities,
        eq(umrahFlightGroups.departureCityId, departureCities.id)
      )
      .where(isNull(umrahPackageOptions.archivedAt))
      .orderBy(desc(umrahPackageOptions.updatedAt))
      .limit(80)
      .catch((err) => {
        console.error("[quotes-page] Failed loading package options:", err)
        return []
      }),
    db
      .select({
        id: groupTickets.id,
        ticketCode: groupTickets.ticketCode,
        sector: groupTickets.sector,
        originCode: groupTickets.originCode,
        destinationCode: groupTickets.destinationCode,
        airlineNameSnapshot: groupTickets.airlineNameSnapshot,
        outboundFlightNumber: groupTickets.outboundFlightNumber,
        outboundDate: groupTickets.outboundDate,
        returnDate: groupTickets.returnDate,
        adultPricePkr: groupTickets.adultPricePkr,
        childPricePkr: groupTickets.childPricePkr,
        infantPricePkr: groupTickets.infantPricePkr,
        totalSeats: groupTickets.totalSeats,
        bookedSeats: groupTickets.bookedSeats,
      })
      .from(groupTickets)
      .where(isNull(groupTickets.archivedAt))
      .orderBy(asc(groupTickets.outboundDate))
      .limit(80)
      .catch((err) => {
        console.error("[quotes-page] Failed loading group tickets:", err)
        return []
      }),
    db
      .select({
        id: hotels.id,
        name: hotels.name,
        city: hotels.city,
        starRating: hotels.starRating,
      })
      .from(hotels)
      .where(eq(hotels.isActive, true))
      .orderBy(asc(hotels.city), asc(hotels.name))
      .limit(200)
      .catch((err) => {
        console.error("[quotes-page] Failed loading hotels:", err)
        return []
      }),
    db
      .select({
        id: transportSectors.id,
        code: transportSectors.code,
        label: transportSectors.label,
        originCity: transportSectors.originCity,
        destinationCity: transportSectors.destinationCity,
      })
      .from(transportSectors)
      .where(eq(transportSectors.isActive, true))
      .orderBy(asc(transportSectors.sortOrder), asc(transportSectors.label))
      .limit(100)
      .catch((err) => {
        console.error("[quotes-page] Failed loading transport sectors:", err)
        return []
      }),
    db
      .select({
        id: vehicles.id,
        name: vehicles.name,
        seatCapacity: vehicles.seatCapacity,
      })
      .from(vehicles)
      .where(eq(vehicles.isActive, true))
      .orderBy(asc(vehicles.sortOrder), asc(vehicles.seatCapacity))
      .limit(50)
      .catch((err) => {
        console.error("[quotes-page] Failed loading vehicles:", err)
        return []
      }),
    // Server-side `T-061` projection: never select wholesale columns for `staff`.
    isSuperAdmin
      ? db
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
          .then((rows): SavedLiveGdsQuoteSummary[] =>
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
            console.error("[quotes-page] Failed loading live GDS quotes:", err)
            return []
          })
      : db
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
          .then((rows): SavedLiveGdsQuoteSummary[] =>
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
            console.error("[quotes-page] Failed loading live GDS quotes:", err)
            return []
          }),
  ])

  const quoteIds = quoteRows.map((row) => row.quote.id)
  const optionRows =
    quoteIds.length > 0
      ? await db
          .select()
          .from(customerQuoteOptions)
          .where(inArray(customerQuoteOptions.quoteId, quoteIds))
          .orderBy(asc(customerQuoteOptions.optionOrder))
          .catch((err) => {
            console.error("[quotes-page] Failed loading quote options:", err)
            return []
          })
      : []

  const optionsByQuote = new Map<string, QuoteOptionRecord[]>()
  for (const row of optionRows) {
    const mapped = mapOptionRow(row)
    const bucket = optionsByQuote.get(row.quoteId)
    if (bucket) {
      bucket.push(mapped)
    } else {
      optionsByQuote.set(row.quoteId, [mapped])
    }
  }

  const initialQuotes: RedactedCustomerQuote[] = quoteRows.map((row) => {
    const record: CustomerQuoteRecord = {
      id: row.quote.id,
      quoteCode: row.quote.quoteCode,
      customerId: row.quote.customerId,
      customerName: row.customerName,
      customerWhatsapp: row.customerWhatsapp,
      title: row.quote.title,
      status: row.quote.status,
      publicShareToken: row.quote.publicShareToken,
      adults: row.quote.adults,
      children: row.quote.children,
      childrenWithoutBed: row.quote.childrenWithoutBed,
      infants: row.quote.infants,
      validUntilIso: row.quote.validUntil?.toISOString() ?? null,
      customerNotes: row.quote.customerNotes,
      internalNotes: row.quote.internalNotes,
      approvedDiscountByUserId: row.quote.approvedDiscountByUserId,
      approvedDiscountAtIso: row.quote.approvedDiscountAt?.toISOString() ?? null,
      version: row.quote.version,
      createdAtIso: row.quote.createdAt.toISOString(),
      updatedAtIso: row.quote.updatedAt.toISOString(),
      options: optionsByQuote.get(row.quote.id) ?? [],
    }
    // Enforce server-side `T-061` redaction before crossing RSC boundary.
    return redactCustomerQuoteForRole(record, roleLabel)
  })

  const packageOptions: QuotePackageOptionItem[] = packageOptionRows.map(
    (row) => ({
      id: row.id,
      optionCode: row.optionCode,
      title: row.title,
      tier: row.tier,
      totalMakkahNights: row.totalMakkahNights,
      totalMadinahNights: row.totalMadinahNights,
      sharingPkr: row.sharingPkr,
      quintPkr: row.quintPkr,
      quadPkr: row.quadPkr,
      triplePkr: row.triplePkr,
      doublePkr: row.doublePkr,
      cwbPkr: row.cwbPkr,
      infantPkr: row.infantPkr,
      leadPricePkr: row.leadPricePkr,
      packageMode: row.packageMode,
      departureDate: row.departureDate,
      returnDate: row.returnDate,
      airlineNameSnapshot: row.airlineNameSnapshot,
      outboundFlightNo: row.outboundFlightNo,
      departureCityLabel:
        row.airportCode && row.cityName
          ? `${row.cityName} (${row.airportCode})`
          : null,
    })
  )

  const tickets: QuoteGroupTicketOption[] = ticketRows.map((row) => ({
    id: row.id,
    ticketCode: row.ticketCode,
    sector: row.sector,
    originCode: row.originCode,
    destinationCode: row.destinationCode,
    airlineNameSnapshot: row.airlineNameSnapshot,
    outboundFlightNumber: row.outboundFlightNumber,
    outboundDate: row.outboundDate,
    returnDate: row.returnDate,
    adultPricePkr: row.adultPricePkr,
    childPricePkr: row.childPricePkr,
    infantPricePkr: row.infantPricePkr,
    availableSeats: Math.max(0, row.totalSeats - row.bookedSeats),
  }))

  const customerOptions: QuoteCustomerOption[] = customerRows
  const hotelOptions: QuoteHotelOption[] = hotelRows
  const transportSectorOptions: QuoteTransportSectorOption[] = sectorRows
  const vehicleOptions: QuoteVehicleOption[] = vehicleRows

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
            <BreadcrumbPage>Multi-Option Quote Builder</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <QuoteBuilderClient
        initialQuotes={initialQuotes}
        customers={customerOptions}
        packageOptions={packageOptions}
        groupTickets={tickets}
        hotels={hotelOptions}
        transportSectors={transportSectorOptions}
        vehicles={vehicleOptions}
        initialSavedGdsQuotes={gdsRows}
        isSuperAdmin={isSuperAdmin}
        initialNowMs={getServerNowMs()}
        initialCustomerId={initialCustomerId}
        initialQuoteId={initialQuoteId}
        initialTab={initialTab}
      />
    </div>
  )
}
