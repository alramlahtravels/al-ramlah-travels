import * as React from "react"
import { redirect } from "next/navigation"
import { asc, desc, eq } from "drizzle-orm"
import { db } from "@/db"
import {
  hotels,
  visaRates,
  vehicles,
  transportSectors,
  transportRates,
  ziyaratPlaces,
  airlines,
  departureCities,
  hajjPackages,
  suppliers,
  vendorCatalogRates,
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
import type { VisaRateData } from "@/components/admin/catalog/visa-client"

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
    allVisaRates,
    allVehicles,
    allSectors,
    allTransportRates,
    allZiyaratPlaces,
    allAirlines,
    allCities,
    allHajjPackages,
    allSuppliers,
    wholesaleBenchmarksRaw,
    allSlides,
    allReviews,
    allFaqs,
    settingsRows,
  ] = await Promise.all([
    db.select().from(hotels).orderBy(asc(hotels.sortOrder), asc(hotels.name)),
    db.select().from(visaRates).orderBy(asc(visaRates.maxDays)),
    db
      .select()
      .from(vehicles)
      .orderBy(asc(vehicles.sortOrder), asc(vehicles.name)),
    db
      .select()
      .from(transportSectors)
      .orderBy(asc(transportSectors.sortOrder), asc(transportSectors.code)),
    isSuperAdmin ? db.select().from(transportRates) : Promise.resolve([]),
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
            id: vendorCatalogRates.id,
            supplierId: vendorCatalogRates.supplierId,
            supplierName: suppliers.name,
            supplierCodePrefix: suppliers.codePrefix,
            vendorAdapter: suppliers.vendorAdapter,
            rateKind: vendorCatalogRates.rateKind,
            vendorRef: vendorCatalogRates.vendorRef,
            hotelId: vendorCatalogRates.hotelId,
            hotelName: hotels.name,
            hotelCity: hotels.city,
            city: vendorCatalogRates.city,
            title: vendorCatalogRates.title,
            routeOrVehicle: vendorCatalogRates.routeOrVehicle,
            primaryNetPkr: vendorCatalogRates.primaryNetPkr,
            secondaryNetPkr: vendorCatalogRates.secondaryNetPkr,
            tertiaryNetPkr: vendorCatalogRates.tertiaryNetPkr,
            includesTransport: vendorCatalogRates.includesTransport,
            lastSyncedAt: vendorCatalogRates.lastSyncedAt,
          })
          .from(vendorCatalogRates)
          .innerJoin(suppliers, eq(vendorCatalogRates.supplierId, suppliers.id))
          .leftJoin(hotels, eq(vendorCatalogRates.hotelId, hotels.id))
          .orderBy(desc(vendorCatalogRates.lastSyncedAt))
          .limit(500)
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

  const safeHotels = isSuperAdmin
    ? allHotels
    : allHotels.map((hotel) => ({
        ...hotel,
        sharingPriceSar: 0,
        roomPriceSar: 0,
        quadPriceSar: 0,
        triplePriceSar: 0,
        doublePriceSar: 0,
        breakfastPriceSarPerPax: 0,
        lunchPriceSarPerPax: 0,
        dinnerPriceSarPerPax: 0,
        fullBoardPriceSarPerPax: 0,
      }))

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

  const normalizedVisaRates: VisaRateData[] = allVisaRates.map((rate) => ({
    id: rate.id,
    tier: rate.tier === "long_term" ? "long_term" : "short_term",
    label: rate.label,
    maxDays: rate.maxDays,
    pricePkr: rate.pricePkr,
    priceSar: isSuperAdmin ? rate.priceSar : 0,
    withoutMasarPriceSar: isSuperAdmin ? rate.withoutMasarPriceSar : null,
    withMasar10DaysSar: isSuperAdmin ? rate.withMasar10DaysSar : null,
    withMasar15DaysSar: isSuperAdmin ? rate.withMasar15DaysSar : null,
    withMasar21DaysSar: isSuperAdmin ? rate.withMasar21DaysSar : null,
    withMasar28DaysSar: isSuperAdmin ? rate.withMasar28DaysSar : null,
    notes: rate.notes,
    updatedAt: rate.updatedAt,
  }))

  const wholesaleBenchmarks: WholesaleBenchmarkRecord[] = isSuperAdmin
    ? wholesaleBenchmarksRaw.map((row) => ({
        ...row,
        lastSyncedAt: row.lastSyncedAt.toISOString(),
      }))
    : []

  return (
    <CatalogHubClient
      initialTab={activeTab}
      hotels={safeHotels}
      visaRates={normalizedVisaRates}
      sarToPkrRate={isSuperAdmin ? (settingsRows[0]?.sarToPkrRate ?? 75) : 0}
      vehicles={safeVehicles}
      transportSectors={safeSectors}
      transportRates={isSuperAdmin ? allTransportRates : []}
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
