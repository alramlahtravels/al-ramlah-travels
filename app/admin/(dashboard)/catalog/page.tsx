import * as React from "react"
import { redirect } from "next/navigation"
import { and, asc, desc, eq, isNotNull } from "drizzle-orm"
import { db } from "@/db"
import {
  hotels,
  hotelRateCards,
  vehicles,
  transportSectors,
  transportRateCards,
  ziyaratPlaces,
  airlines,
  departureCities,
  hajjPackages,
  suppliers,
  visaRateCards,
  heroSlides,
  testimonials,
  faqs,
  agencySettings,
} from "@/db/schema"
import { requireAdminPageSession } from "@/lib/auth-guard"
import {
  CatalogHubClient,
  type WholesaleBenchmarkRecord,
} from "@/components/admin/hubs/catalog-hub-client"
import type { SyncedHotelNightlyRateSummary } from "@/components/admin/catalog/hotels-client"
import type { TransportRateData } from "@/components/admin/catalog/transport-client"
import type { VisaRateData } from "@/components/admin/catalog/visa-client"

function toPositiveRoundedInt(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null
  }
  return Math.round(value)
}

function toPositiveFiniteNumber(
  value: number | null | undefined
): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null
  }
  return value
}

export const metadata = {
  title: "Catalog & Dynamic Inventory | Al Ramlah Travels Admin",
}

interface AdminCatalogPageProps {
  searchParams: Promise<{
    tab?: string
  }>
}

/**
 * Hub 4: Catalog & Suppliers
 * Next.js 16 async searchParams Server Component loading catalog, Hajj 2027,
 * B2B supplier rules (super_admin only per T-061), and CMS tabs.
 */
export default async function AdminCatalogPage({
  searchParams,
}: AdminCatalogPageProps) {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  const isSuperAdmin = session.user.role === "super_admin"

  const params = await searchParams
  const rawTab = (params.tab ?? "").trim().toLowerCase()
  if (rawTab === "messages" || rawTab === "inquiries" || rawTab === "inbox") {
    redirect("/admin/desk?tab=inquiries")
  }
  const activeTab = params.tab || "hotels"

  const [
    allHotels,
    activeVisaCardsRaw,
    allVehicles,
    allSectors,
    activeTransportCardsRaw,
    allZiyaratPlaces,
    allAirlines,
    allCities,
    allHajjPackages,
    allSuppliers,
    hotelBenchmarksRaw,
    visaBenchmarksRaw,
    transportBenchmarksRaw,
    syncedHotelCardsRaw,
    allSlides,
    allReviews,
    allFaqs,
    settingsRows,
  ] = await Promise.all([
    db.select().from(hotels).orderBy(asc(hotels.sortOrder), asc(hotels.name)),
    db
      .select({
        id: visaRateCards.id,
        supplierSlug: suppliers.slug,
        vendorRateRef: visaRateCards.vendorRateRef,
        visaBundleType: visaRateCards.visaBundleType,
        durationBand: visaRateCards.durationBand,
        currency: visaRateCards.currency,
        adultPayable: visaRateCards.adultPayable,
        retailStandalonePkr: visaRateCards.retailStandalonePkr,
        updatedAt: visaRateCards.updatedAt,
      })
      .from(visaRateCards)
      .innerJoin(suppliers, eq(visaRateCards.supplierId, suppliers.id))
      .where(
        and(
          eq(visaRateCards.hygieneStatus, "active"),
          eq(visaRateCards.visaBundleType, "visa_only")
        )
      )
      .orderBy(desc(visaRateCards.updatedAt)),
    db
      .select()
      .from(vehicles)
      .orderBy(asc(vehicles.sortOrder), asc(vehicles.name)),
    db
      .select()
      .from(transportSectors)
      .orderBy(asc(transportSectors.sortOrder), asc(transportSectors.code)),
    isSuperAdmin
      ? db
          .select({
            id: transportRateCards.id,
            supplierSlug: suppliers.slug,
            sectorId: transportRateCards.sectorId,
            vehicleId: transportRateCards.vehicleId,
            currency: transportRateCards.currency,
            vendorPayableAmount: transportRateCards.vendorPayableAmount,
            vendorRoePkrPerSar: transportRateCards.vendorRoePkrPerSar,
          })
          .from(transportRateCards)
          .innerJoin(
            suppliers,
            eq(transportRateCards.supplierId, suppliers.id)
          )
          .where(
            and(
              eq(transportRateCards.hygieneStatus, "active"),
              eq(transportRateCards.bookingMode, "private_vehicle"),
              isNotNull(transportRateCards.sectorId)
            )
          )
          .orderBy(desc(transportRateCards.updatedAt))
      : Promise.resolve([]),
    db
      .select()
      .from(ziyaratPlaces)
      .orderBy(asc(ziyaratPlaces.sortOrder), asc(ziyaratPlaces.name)),
    db
      .select()
      .from(airlines)
      .orderBy(asc(airlines.sortOrder), asc(airlines.name)),
    db
      .select()
      .from(departureCities)
      .orderBy(asc(departureCities.sortOrder), asc(departureCities.cityName)),
    db
      .select()
      .from(hajjPackages)
      .orderBy(asc(hajjPackages.sortOrder), asc(hajjPackages.createdAt)),
    isSuperAdmin
      ? db.select().from(suppliers).orderBy(asc(suppliers.name))
      : Promise.resolve([]),
    isSuperAdmin
      ? db
          .select({
            id: hotelRateCards.id,
            supplierId: hotelRateCards.supplierId,
            supplierName: suppliers.name,
            supplierCodePrefix: suppliers.codePrefix,
            vendorAdapter: suppliers.vendorAdapter,
            vendorRateRef: hotelRateCards.vendorRateRef,
            vendorRoomLabel: hotelRateCards.vendorRoomLabel,
            poolLabel: hotelRateCards.poolLabel,
            hotelId: hotelRateCards.hotelId,
            hotelName: hotels.name,
            hotelCity: hotels.city,
            city: hotelRateCards.city,
            roomKind: hotelRateCards.roomKind,
            minOccupancy: hotelRateCards.minOccupancy,
            maxOccupancy: hotelRateCards.maxOccupancy,
            currency: hotelRateCards.currency,
            vendorPayableAmount: hotelRateCards.vendorPayableAmount,
            vendorRoePkrPerSar: hotelRateCards.vendorRoePkrPerSar,
            dateScope: hotelRateCards.dateScope,
            validFrom: hotelRateCards.validFrom,
            validUntil: hotelRateCards.validUntil,
            mealPlan: hotelRateCards.mealPlan,
            isPeakOverride: hotelRateCards.isPeakOverride,
            hygieneStatus: hotelRateCards.hygieneStatus,
            lastSyncedAt: hotelRateCards.lastSyncedAt,
          })
          .from(hotelRateCards)
          .innerJoin(suppliers, eq(hotelRateCards.supplierId, suppliers.id))
          .leftJoin(hotels, eq(hotelRateCards.hotelId, hotels.id))
          .orderBy(desc(hotelRateCards.lastSyncedAt))
          .limit(200)
      : Promise.resolve([]),
    isSuperAdmin
      ? db
          .select({
            id: visaRateCards.id,
            supplierId: visaRateCards.supplierId,
            supplierName: suppliers.name,
            supplierCodePrefix: suppliers.codePrefix,
            vendorAdapter: suppliers.vendorAdapter,
            vendorRateRef: visaRateCards.vendorRateRef,
            visaBundleType: visaRateCards.visaBundleType,
            durationBand: visaRateCards.durationBand,
            currency: visaRateCards.currency,
            adultPayable: visaRateCards.adultPayable,
            childPayable: visaRateCards.childPayable,
            infantPayable: visaRateCards.infantPayable,
            vendorRoePkrPerSar: visaRateCards.vendorRoePkrPerSar,
            dateScope: visaRateCards.dateScope,
            validFrom: visaRateCards.validFrom,
            validUntil: visaRateCards.validUntil,
            isPeakOverride: visaRateCards.isPeakOverride,
            hygieneStatus: visaRateCards.hygieneStatus,
            lastSyncedAt: visaRateCards.lastSyncedAt,
          })
          .from(visaRateCards)
          .innerJoin(suppliers, eq(visaRateCards.supplierId, suppliers.id))
          .orderBy(desc(visaRateCards.lastSyncedAt))
          .limit(150)
      : Promise.resolve([]),
    isSuperAdmin
      ? db
          .select({
            id: transportRateCards.id,
            supplierId: transportRateCards.supplierId,
            supplierName: suppliers.name,
            supplierCodePrefix: suppliers.codePrefix,
            vendorAdapter: suppliers.vendorAdapter,
            vendorRateRef: transportRateCards.vendorRateRef,
            routeLabel: transportRateCards.routeLabel,
            routeCode: transportRateCards.routeCode,
            vehicleName: vehicles.name,
            bookingMode: transportRateCards.bookingMode,
            currency: transportRateCards.currency,
            vendorPayableAmount: transportRateCards.vendorPayableAmount,
            vendorRoePkrPerSar: transportRateCards.vendorRoePkrPerSar,
            dateScope: transportRateCards.dateScope,
            validFrom: transportRateCards.validFrom,
            validUntil: transportRateCards.validUntil,
            isPeakOverride: transportRateCards.isPeakOverride,
            hygieneStatus: transportRateCards.hygieneStatus,
            lastSyncedAt: transportRateCards.lastSyncedAt,
          })
          .from(transportRateCards)
          .innerJoin(
            suppliers,
            eq(transportRateCards.supplierId, suppliers.id)
          )
          .innerJoin(vehicles, eq(transportRateCards.vehicleId, vehicles.id))
          .orderBy(desc(transportRateCards.lastSyncedAt))
          .limit(150)
      : Promise.resolve([]),
    isSuperAdmin
      ? db
          .select({
            hotelId: hotelRateCards.hotelId,
            supplierName: suppliers.name,
            supplierCodePrefix: suppliers.codePrefix,
            currency: hotelRateCards.currency,
            roomKind: hotelRateCards.roomKind,
            maxOccupancy: hotelRateCards.maxOccupancy,
            vendorRoePkrPerSar: hotelRateCards.vendorRoePkrPerSar,
            vendorPayableAmount: hotelRateCards.vendorPayableAmount,
            lastSyncedAt: hotelRateCards.lastSyncedAt,
          })
          .from(hotelRateCards)
          .innerJoin(suppliers, eq(hotelRateCards.supplierId, suppliers.id))
          .where(
            and(
              eq(hotelRateCards.hygieneStatus, "active"),
              isNotNull(hotelRateCards.hotelId)
            )
          )
          .orderBy(desc(hotelRateCards.lastSyncedAt))
      : Promise.resolve([]),
    db
      .select()
      .from(heroSlides)
      .orderBy(asc(heroSlides.sortOrder), asc(heroSlides.createdAt)),
    db
      .select()
      .from(testimonials)
      .orderBy(asc(testimonials.sortOrder), asc(testimonials.createdAt)),
    db.select().from(faqs).orderBy(asc(faqs.sortOrder), asc(faqs.createdAt)),
    isSuperAdmin
      ? db
          .select({ sarToPkrRate: agencySettings.sarToPkrRate })
          .from(agencySettings)
          .where(eq(agencySettings.id, "default"))
          .limit(1)
      : Promise.resolve([]),
  ])

  const sarToPkrRate = isSuperAdmin ? (settingsRows[0]?.sarToPkrRate ?? 75) : 75

  const safeVehicles = isSuperAdmin
    ? allVehicles
    : allVehicles.map((vehicle) => ({
        ...vehicle,
        defaultRateSar: 0,
        ziyaratRateSar: 0,
      }))

  const safeSectors = isSuperAdmin
    ? allSectors
    : allSectors.map((sector) => ({
        ...sector,
        sharedBusRateSarPerPax: 0,
        terminalParkingFeeSar: 0,
      }))

  const preferredVisaCard = (
    band:
      | "short_term_30d"
      | "long_term_90d"
      | "masar_10d"
      | "masar_15d"
      | "masar_21d"
      | "masar_28d"
  ) => {
    const matches = activeVisaCardsRaw.filter((c) => c.durationBand === band)
    const direct = matches.find((c) => c.supplierSlug === "direct_adhoc")
    return direct ?? matches[0] ?? null
  }

  const cardToSar = (
    card: (typeof activeVisaCardsRaw)[number] | null,
    fallbackSar: number
  ): number => {
    if (!card) return fallbackSar
    if (card.currency === "SAR") {
      return Math.round(Number(card.adultPayable))
    }
    return sarToPkrRate > 0
      ? Math.round(Number(card.adultPayable) / sarToPkrRate)
      : fallbackSar
  }

  const shortCard = preferredVisaCard("short_term_30d")
  const longCard = preferredVisaCard("long_term_90d")
  const masar10Card = preferredVisaCard("masar_10d")
  const masar15Card = preferredVisaCard("masar_15d")
  const masar21Card = preferredVisaCard("masar_21d")
  const masar28Card = preferredVisaCard("masar_28d")

  const normalizedVisaEntries: VisaRateData[] = [
    {
      id: shortCard?.supplierSlug === "direct_adhoc" ? shortCard.id : "",
      tier: "short_term",
      label: "Standard Umrah Visa (Up to 30 Days)",
      maxDays: 30,
      pricePkr:
        shortCard?.retailStandalonePkr != null
          ? Number(shortCard.retailStandalonePkr)
          : 42500,
      priceSar: isSuperAdmin ? cardToSar(shortCard, 470) : 0,
      withoutMasarPriceSar: isSuperAdmin ? cardToSar(shortCard, 470) : null,
      withMasar10DaysSar: isSuperAdmin ? cardToSar(masar10Card, 500) : null,
      withMasar15DaysSar: isSuperAdmin ? cardToSar(masar15Card, 515) : null,
      withMasar21DaysSar: isSuperAdmin ? cardToSar(masar21Card, 530) : null,
      withMasar28DaysSar: isSuperAdmin ? cardToSar(masar28Card, 545) : null,
      notes:
        "Includes Saudi Ministry electronic visa processing & mandatory health coverage.",
      updatedAt: shortCard?.updatedAt ?? null,
    },
    {
      id: longCard?.supplierSlug === "direct_adhoc" ? longCard.id : "",
      tier: "long_term",
      label: "Extended Stay Umrah / Tourist Visa (90 Days)",
      maxDays: 90,
      pricePkr:
        longCard?.retailStandalonePkr != null
          ? Number(longCard.retailStandalonePkr)
          : 68000,
      priceSar: isSuperAdmin ? cardToSar(longCard, 750) : 0,
      withoutMasarPriceSar: isSuperAdmin ? cardToSar(longCard, 750) : null,
      withMasar10DaysSar: isSuperAdmin ? cardToSar(longCard, 750) : null,
      withMasar15DaysSar: isSuperAdmin ? cardToSar(longCard, 750) : null,
      withMasar21DaysSar: isSuperAdmin ? cardToSar(longCard, 750) : null,
      withMasar28DaysSar: isSuperAdmin ? cardToSar(longCard, 750) : null,
      notes:
        "Extended stay allowance over 30 days up to maximum configured stay threshold.",
      updatedAt: longCard?.updatedAt ?? null,
    },
  ]

  const transportEntryMap = new Map<
    string,
    TransportRateData & { isDirect: boolean }
  >()
  if (isSuperAdmin) {
    for (const row of activeTransportCardsRaw) {
      if (!row.sectorId) continue
      const roe = toPositiveFiniteNumber(row.vendorRoePkrPerSar) ?? sarToPkrRate
      const sarAmount =
        row.currency === "SAR"
          ? Math.round(Number(row.vendorPayableAmount))
          : roe > 0
            ? Math.round(Number(row.vendorPayableAmount) / roe)
            : 0
      if (sarAmount <= 0) continue

      const key = `${row.sectorId}:${row.vehicleId}`
      const isDirect = row.supplierSlug === "direct_adhoc"
      const existing = transportEntryMap.get(key)
      if (
        !existing ||
        (isDirect && !existing.isDirect) ||
        (isDirect === existing.isDirect && sarAmount < existing.rateSar)
      ) {
        transportEntryMap.set(key, {
          id: isDirect ? row.id : undefined,
          sectorId: row.sectorId,
          vehicleId: row.vehicleId,
          rateSar: sarAmount,
          ratePkrOverride: null,
          notes: null,
          isDirect,
        })
      }
    }
  }
  const normalizedTransportEntries: TransportRateData[] = Array.from(
    transportEntryMap.values()
  ).map((entry) => ({
    id: entry.id,
    sectorId: entry.sectorId,
    vehicleId: entry.vehicleId,
    rateSar: entry.rateSar,
    ratePkrOverride: entry.ratePkrOverride,
    notes: entry.notes,
  }))

  const wholesaleBenchmarks: WholesaleBenchmarkRecord[] = isSuperAdmin
    ? [
        ...hotelBenchmarksRaw.map((row): WholesaleBenchmarkRecord => ({
          id: row.id,
          supplierId: row.supplierId,
          supplierName: row.supplierName,
          supplierCodePrefix: row.supplierCodePrefix,
          vendorAdapter: row.vendorAdapter,
          rateKind: "hotel_nightly",
          vendorRef: row.vendorRateRef,
          hotelId: row.hotelId,
          hotelName: row.hotelName,
          hotelCity: row.hotelCity,
          city: row.city,
          title:
            row.hotelName ??
            row.poolLabel ??
            row.vendorRoomLabel ??
            row.vendorRateRef,
          routeOrVehicle: null,
          primaryNet: Number(row.vendorPayableAmount),
          secondaryNet: null,
          tertiaryNet: null,
          currency: row.currency === "SAR" ? "SAR" : "PKR",
          roePkrPerSar: toPositiveFiniteNumber(row.vendorRoePkrPerSar),
          dateScope: row.dateScope,
          validityStart: row.validFrom ?? null,
          validityEnd: row.validUntil ?? null,
          mealPlan: row.mealPlan ?? null,
          roomOrBandMeta:
            row.roomKind === "sharing_bed"
              ? "Sharing Bed"
              : `Private (${row.maxOccupancy} pax)`,
          isPeakOverride: row.isPeakOverride,
          hygieneStatus: row.hygieneStatus,
          lastSyncedAt: row.lastSyncedAt.toISOString(),
        })),
        ...visaBenchmarksRaw.map((row): WholesaleBenchmarkRecord => ({
          id: row.id,
          supplierId: row.supplierId,
          supplierName: row.supplierName,
          supplierCodePrefix: row.supplierCodePrefix,
          vendorAdapter: row.vendorAdapter,
          rateKind: "umrah_visa",
          vendorRef: row.vendorRateRef,
          hotelId: null,
          hotelName: null,
          hotelCity: null,
          city: null,
          title: `${row.visaBundleType.replace(/_/g, " ")} · ${row.durationBand.replace(/_/g, " ")}`,
          routeOrVehicle: null,
          primaryNet: Number(row.adultPayable),
          secondaryNet:
            row.childPayable != null ? Number(row.childPayable) : null,
          tertiaryNet:
            row.infantPayable != null ? Number(row.infantPayable) : null,
          currency: row.currency === "SAR" ? "SAR" : "PKR",
          roePkrPerSar: toPositiveFiniteNumber(row.vendorRoePkrPerSar),
          dateScope: row.dateScope,
          validityStart: row.validFrom ?? null,
          validityEnd: row.validUntil ?? null,
          mealPlan: null,
          roomOrBandMeta: row.durationBand.replace(/_/g, " "),
          isPeakOverride: row.isPeakOverride,
          hygieneStatus: row.hygieneStatus,
          lastSyncedAt: row.lastSyncedAt.toISOString(),
        })),
        ...transportBenchmarksRaw.map((row): WholesaleBenchmarkRecord => ({
          id: row.id,
          supplierId: row.supplierId,
          supplierName: row.supplierName,
          supplierCodePrefix: row.supplierCodePrefix,
          vendorAdapter: row.vendorAdapter,
          rateKind: "transport_route",
          vendorRef: row.vendorRateRef,
          hotelId: null,
          hotelName: null,
          hotelCity: null,
          city: null,
          title: row.routeLabel,
          routeOrVehicle: row.vehicleName,
          primaryNet: Number(row.vendorPayableAmount),
          secondaryNet: null,
          tertiaryNet: null,
          currency: row.currency === "SAR" ? "SAR" : "PKR",
          roePkrPerSar: toPositiveFiniteNumber(row.vendorRoePkrPerSar),
          dateScope: row.dateScope,
          validityStart: row.validFrom ?? null,
          validityEnd: row.validUntil ?? null,
          mealPlan: null,
          roomOrBandMeta: row.bookingMode.replace(/_/g, " "),
          isPeakOverride: row.isPeakOverride,
          hygieneStatus: row.hygieneStatus,
          lastSyncedAt: row.lastSyncedAt.toISOString(),
        })),
      ].sort(
        (a, b) =>
          new Date(b.lastSyncedAt).getTime() -
          new Date(a.lastSyncedAt).getTime()
      )
    : []

  const syncedHotelRatesByHotelId: Record<
    string,
    SyncedHotelNightlyRateSummary
  > = {}
  if (isSuperAdmin) {
    for (const row of syncedHotelCardsRaw) {
      if (!row.hotelId) continue
      const amount = toPositiveRoundedInt(Number(row.vendorPayableAmount))
      if (amount === null) continue
      const currency: "SAR" | "PKR" = row.currency === "SAR" ? "SAR" : "PKR"
      const roe = toPositiveFiniteNumber(row.vendorRoePkrPerSar)

      const existing = syncedHotelRatesByHotelId[row.hotelId]
      if (!existing) {
        const entry: SyncedHotelNightlyRateSummary = {
          currency,
          supplierName: row.supplierName,
          supplierCodePrefix: row.supplierCodePrefix,
          roePkrPerSar: roe,
          sharing: null,
          quad: null,
          triple: null,
          double: null,
          room: null,
          primaryNet: amount,
          secondaryNet: null,
          lastSyncedAt: row.lastSyncedAt.toISOString(),
        }
        if (row.roomKind === "sharing_bed") {
          entry.sharing = amount
        } else if (row.maxOccupancy === 4) {
          entry.quad = amount
        } else if (row.maxOccupancy === 3) {
          entry.triple = amount
        } else if (row.maxOccupancy === 2) {
          entry.double = amount
        } else {
          entry.room = amount
          entry.secondaryNet = amount
        }
        syncedHotelRatesByHotelId[row.hotelId] = entry
        continue
      }

      if (existing.currency !== currency) continue

      if (row.roomKind === "sharing_bed" && existing.sharing === null) {
        existing.sharing = amount
      } else if (row.roomKind === "private_room") {
        if (row.maxOccupancy === 4 && existing.quad === null) {
          existing.quad = amount
        } else if (row.maxOccupancy === 3 && existing.triple === null) {
          existing.triple = amount
        } else if (row.maxOccupancy === 2 && existing.double === null) {
          existing.double = amount
        } else if (existing.room === null) {
          existing.room = amount
          existing.secondaryNet = amount
        }
      }
      if (existing.primaryNet === null || amount < existing.primaryNet) {
        existing.primaryNet = amount
      }
    }
  }

  return (
    <CatalogHubClient
      initialTab={activeTab}
      hotels={allHotels}
      syncedHotelRatesByHotelId={syncedHotelRatesByHotelId}
      visaEntries={normalizedVisaEntries}
      activeVisaCardCount={activeVisaCardsRaw.length}
      sarToPkrRate={isSuperAdmin ? sarToPkrRate : 0}
      vehicles={safeVehicles}
      transportSectors={safeSectors}
      transportEntries={normalizedTransportEntries}
      ziyaratPlaces={allZiyaratPlaces}
      airlines={allAirlines}
      departureCities={allCities}
      hajjPackages={allHajjPackages}
      suppliers={allSuppliers}
      wholesaleBenchmarks={wholesaleBenchmarks}
      heroSlides={allSlides}
      testimonials={allReviews}
      faqs={allFaqs}
      canManageCms={isSuperAdmin}
      isSuperAdmin={isSuperAdmin}
    />
  )
}
