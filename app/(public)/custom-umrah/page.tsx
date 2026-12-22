import * as React from "react"
import { Suspense } from "react"
import type { Metadata } from "next"
import { asc, eq } from "drizzle-orm"
import { CustomJourneyBuilder } from "@/components/planner/custom-journey-builder"
import { sanitizeHomePlannerCatalog } from "@/components/seo/trust-home-overview"
import { db } from "@/db"
import * as schema from "@/db/schema"
import {
  buildBreadcrumbJsonLd,
  buildTravelAgencyJsonLd,
  JsonLd,
} from "@/lib/seo/json-ld"
import { buildPublicMetadata } from "@/lib/seo/metadata"
import {
  getCachedCompanyInfo,
  getPublicHotelsCatalog,
  getPublicVehiclesCatalog,
  getPublicZiyaratCatalog,
} from "@/lib/seo/public-queries"

export const revalidate = 3600

export const metadata: Metadata = buildPublicMetadata({
  path: "/custom-umrah",
  title: "Custom Umrah Package Builder Pakistan | Al Ramlah Travels",
  description:
    "Design your bespoke Umrah package from Pakistan in 5 steps: Saudi e-visa, Makkah & Madinah Haramain hotels, flights, private SUVs, and guided Ziyarat.",
})

function BuilderLoadingFallback(): React.ReactElement {
  return (
    <div
      aria-hidden="true"
      className="mx-auto my-10 min-h-[540px] w-full max-w-7xl rounded-2xl border border-border bg-card px-4 sm:px-6 lg:px-8"
    />
  )
}

export default async function CustomUmrahBuilderPage(): Promise<React.ReactElement> {
  const [
    rawVisaRates,
    publicHotels,
    publicVehicles,
    rawTransportSectors,
    publicZiyaratPlaces,
    rawAirlines,
    rawDepartureCities,
    companyInfo,
  ] = await Promise.all([
    db
      .select({
        id: schema.visaRates.id,
        tier: schema.visaRates.tier,
        label: schema.visaRates.label,
        maxDays: schema.visaRates.maxDays,
        pricePkr: schema.visaRates.pricePkr,
        notes: schema.visaRates.notes,
        updatedAt: schema.visaRates.updatedAt,
      })
      .from(schema.visaRates)
      .catch(() => []),
    getPublicHotelsCatalog(),
    getPublicVehiclesCatalog(),
    db
      .select({
        id: schema.transportSectors.id,
        code: schema.transportSectors.code,
        label: schema.transportSectors.label,
        originCity: schema.transportSectors.originCity,
        destinationCity: schema.transportSectors.destinationCity,
        originType: schema.transportSectors.originType,
        destinationType: schema.transportSectors.destinationType,
        supportsTrain: schema.transportSectors.supportsTrain,
        isSharedBusEligible: schema.transportSectors.isSharedBusEligible,
        approxDistanceKm: schema.transportSectors.approxDistanceKm,
        approxDurationMinutes: schema.transportSectors.approxDurationMinutes,
        isActive: schema.transportSectors.isActive,
        sortOrder: schema.transportSectors.sortOrder,
      })
      .from(schema.transportSectors)
      .where(eq(schema.transportSectors.isActive, true))
      .orderBy(asc(schema.transportSectors.sortOrder))
      .catch(() => []),
    getPublicZiyaratCatalog(),
    db
      .select({
        id: schema.airlines.id,
        name: schema.airlines.name,
        iataCode: schema.airlines.iataCode,
        logoUrl: schema.airlines.logoUrl,
        isDirectAvailable: schema.airlines.isDirectAvailable,
        isConnectingAvailable: schema.airlines.isConnectingAvailable,
        isActive: schema.airlines.isActive,
        sortOrder: schema.airlines.sortOrder,
      })
      .from(schema.airlines)
      .where(eq(schema.airlines.isActive, true))
      .orderBy(asc(schema.airlines.sortOrder))
      .catch(() => []),
    db
      .select({
        id: schema.departureCities.id,
        cityName: schema.departureCities.cityName,
        airportCode: schema.departureCities.airportCode,
        airportName: schema.departureCities.airportName,
        isActive: schema.departureCities.isActive,
        sortOrder: schema.departureCities.sortOrder,
      })
      .from(schema.departureCities)
      .where(eq(schema.departureCities.isActive, true))
      .orderBy(asc(schema.departureCities.sortOrder))
      .catch(() => []),
    getCachedCompanyInfo(),
  ])

  const orderedPublicHotels = [...publicHotels].sort(
    (a, b) =>
      Number(b.isFeatured) - Number(a.isFeatured) || a.sortOrder - b.sortOrder
  )

  const sanitizedPlannerProps = sanitizeHomePlannerCatalog({
    visaRates: rawVisaRates,
    hotels: orderedPublicHotels,
    vehicles: publicVehicles,
    transportSectors: rawTransportSectors,
    ziyaratPlaces: publicZiyaratPlaces,
    airlines: rawAirlines,
    departureCities: rawDepartureCities,
  })

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { label: "Home", href: "/" },
    { label: "Custom Umrah Builder", href: "/custom-umrah" },
  ])

  return (
    <div className="min-h-screen bg-background">
      <JsonLd data={buildTravelAgencyJsonLd(companyInfo)} />
      <JsonLd data={breadcrumbJsonLd} />

      <div id="journey-builder" className="scroll-mt-20">
        <Suspense fallback={<BuilderLoadingFallback />}>
          <CustomJourneyBuilder
            headingLevel="h1"
            visaRates={sanitizedPlannerProps.visaRates}
            hotels={sanitizedPlannerProps.hotels}
            vehicles={sanitizedPlannerProps.vehicles}
            transportSectors={sanitizedPlannerProps.transportSectors}
            ziyaratPlaces={sanitizedPlannerProps.ziyaratPlaces}
            airlines={sanitizedPlannerProps.airlines}
            departureCities={sanitizedPlannerProps.departureCities}
            sarToPkrRate={companyInfo.sarToPkrRate}
          />
        </Suspense>
      </div>
    </div>
  )
}
