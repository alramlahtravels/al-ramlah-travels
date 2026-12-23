import type { Metadata } from "next"
import Link from "next/link"
import { notFound, permanentRedirect, redirect } from "next/navigation"
import { ArrowRight } from "lucide-react"
import { HaramainSectionReveal } from "@/components/motion"
import { UmrahFlightOptionsMatrix } from "@/components/public/umrah/umrah-flight-board"
import { UmrahPackageDetailShowcase } from "@/components/public/umrah/umrah-package-detail-showcase"
import { UmrahCityGatewayView } from "@/components/seo/umrah-city-gateway-view"
import { UmrahDeparturesSchedule } from "@/components/seo/umrah-departures-schedule"
import { UmrahNationalDurationSpokeView } from "@/components/seo/umrah-national-duration-spoke-view"
import {
  buildUmrahCitySpokeMetadata,
  buildUmrahPackageSlugMetadata,
  computeLowestPositivePackagePrice,
  TIER_DISPLAY_LABELS,
} from "@/components/seo/umrah-pricing-helpers"
import { getUmrahGatewayCorridorPageData } from "@/lib/seo/corridor-queries"
import {
  buildBreadcrumbJsonLd,
  buildUmrahPackageJsonLd,
  JsonLd,
} from "@/lib/seo/json-ld"
import { buildPublicMetadata, CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import {
  getCachedCompanyInfo,
  getPublicGroupPackageBySlug,
  getPublicGroupPackageSlugs,
  getPublicHotelsCatalog,
  resolveEvergreenSpokeWithMatrixCheck,
  resolveUmrahPackageSeoIndexing,
  type PublicGroupPackageDto,
} from "@/lib/seo/public-queries"
import { getTodayPktIso } from "@/lib/domain/date-formatters"
import { resolveInactiveUmrahPackageRedirectBySlug } from "@/lib/seo/package-redirects"
import {
  ALL_PAKISTAN_GATEWAY_CITY_SLUGS,
  isEphemeralDateHashPackageSlug,
  resolveAnyPakistanGatewayCity,
  type PakistanGatewayCityInfo,
} from "@/lib/seo/slugs"
import {
  buildNationalUmrahDurationSeoMetadata,
  getNationalUmrahDurationPageData,
  isNationalUmrahDurationSlug,
  NATIONAL_UMRAH_DURATION_SLUGS,
  resolveLegacyNationalUmrahDurationRedirectPath,
} from "@/lib/seo/umrah-facets"
import {
  buildOptionCode,
  classifyUmrahDistanceBand,
  parseUmrahBoardSearchParams,
  queryPublicFlightHotelOptions,
  queryPublicUmrahFlightBoard,
  type PublicFlightGroupCardDto,
  type PublicFlightHotelOptionDto,
  type UmrahBoardFilterInput,
} from "@/lib/umrah/flight-matrix-engine"
import {
  formatHotelDisplayName,
  formatPublicHotelDistanceLabel,
} from "@/lib/umrah/display-formatters"

export const revalidate = 3600
export const dynamicParams = true

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  const citySegments = ALL_PAKISTAN_GATEWAY_CITY_SLUGS.map((city) => ({
    slug: `from-${city}`,
  }))
  const nationalDurationSegments = NATIONAL_UMRAH_DURATION_SLUGS.map(
    (durationSlug) => ({
      slug: durationSlug,
    })
  )
  try {
    const packages = await getPublicGroupPackageSlugs(12)
    return [
      ...nationalDurationSegments,
      ...citySegments,
      ...packages
        .filter(
          (pkg) =>
            pkg.slug.trim().length > 0 &&
            !isEphemeralDateHashPackageSlug(pkg.slug)
        )
        .map((pkg) => ({ slug: pkg.slug })),
    ]
  } catch {
    return [...nationalDurationSegments, ...citySegments]
  }
}

export interface UmrahPackageDetailPageProps {
  params: Promise<{ slug: string }>
}

export type UmrahPackagePageProps = UmrahPackageDetailPageProps

function formatPackageSeatsRemainingLabel(seatsRemaining: number): string {
  if (seatsRemaining <= 0) return "Sold Out"
  return `${seatsRemaining} ${seatsRemaining === 1 ? "seat" : "seats"} left`
}

function buildGatewayMetadata(gateway: PakistanGatewayCityInfo): Metadata {
  if (
    gateway.slug === "lahore" ||
    gateway.slug === "karachi" ||
    gateway.slug === "islamabad"
  ) {
    return buildUmrahCitySpokeMetadata(gateway.slug)
  }

  const shortBrandTitle = `Umrah Packages from ${gateway.cityName} (${gateway.airportCode}) 2027 | Al Ramlah`
  const fullBrandTitle = `Umrah Packages from ${gateway.cityName} (${gateway.airportCode}) 2027 | Al Ramlah Travels`
  const title = fullBrandTitle.length <= 60 ? fullBrandTitle : shortBrandTitle

  return buildPublicMetadata({
    path: `/umrah-packages/from-${gateway.slug}`,
    title,
    description: `Compare fixed-departure Umrah packages from ${gateway.airportName} (${gateway.airportCode}) to Jeddah & Madinah with verified Haramain hotels and PKR rates.`,
  })
}

export async function generateMetadata({
  params,
}: UmrahPackageDetailPageProps): Promise<Metadata> {
  const { slug } = await params
  const rawSlug = (slug ?? "").trim()
  const normalizedSlug = rawSlug.toLowerCase()

  const legacyDurationRedirect =
    resolveLegacyNationalUmrahDurationRedirectPath(rawSlug)
  if (legacyDurationRedirect) {
    return buildPublicMetadata({
      path: legacyDurationRedirect,
      title: "Umrah Packages from Pakistan Price | Al Ramlah Travels",
      description:
        "Compare confirmed 7, 10, 15, 21 & 28 days Umrah packages from Pakistan across Lahore, Karachi & Islamabad with verified Haramain hotels and Saudi e-visa.",
    })
  }

  if (isNationalUmrahDurationSlug(rawSlug)) {
    const nationalData = await getNationalUmrahDurationPageData(rawSlug)
    if (!nationalData) {
      notFound()
    }
    return buildNationalUmrahDurationSeoMetadata(nationalData)
  }

  if (normalizedSlug.startsWith("from-")) {
    const gateway = resolveAnyPakistanGatewayCity(normalizedSlug)
    if (!gateway) {
      return buildPublicMetadata({
        path: "/umrah-packages",
        title: "Departure Gateway Not Found | Al Ramlah Travels",
        description:
          "The requested Umrah departure city page is unavailable. Explore verified group departures from Lahore, Karachi, Islamabad, Multan & Sialkot.",
        noIndex: true,
      })
    }
    return buildGatewayMetadata(gateway)
  }

  const pkg = await getPublicGroupPackageBySlug(normalizedSlug)
  if (!pkg || !pkg.isActive) {
    const inactiveRedirect =
      await resolveInactiveUmrahPackageRedirectBySlug(normalizedSlug)
    return buildPublicMetadata({
      path: inactiveRedirect?.targetPath ?? "/umrah-packages",
      title: inactiveRedirect
        ? "Umrah Departures & Packages | Al Ramlah Travels"
        : "Umrah Package Not Found | Al Ramlah Travels",
      description:
        "This Umrah group package is no longer active. Browse current 2026-2027 fixed-departure Umrah packages from Lahore, Karachi, and Islamabad in PKR.",
      noIndex: !inactiveRedirect,
    })
  }

  const baseMeta = buildUmrahPackageSlugMetadata(pkg)
  const seoResolution = await resolveUmrahPackageSeoIndexing(pkg.slug, pkg)
  const selfPath = `/umrah-packages/${pkg.slug}`

  if (seoResolution.canonicalPath === selfPath && !seoResolution.noIndex) {
    return baseMeta
  }

  const canonicalUrl = `${CANONICAL_ORIGIN}${seoResolution.canonicalPath}`
  return {
    ...baseMeta,
    alternates: {
      canonical: canonicalUrl,
    },
    ...(baseMeta.openGraph
      ? {
          openGraph: {
            ...baseMeta.openGraph,
            url: canonicalUrl,
          },
        }
      : {}),
    ...(seoResolution.noIndex
      ? seoResolution.followLinks
        ? {
            robots: {
              index: false,
              follow: true,
              googleBot: {
                index: false,
                follow: true,
              },
            },
          }
        : {
            robots: {
              index: false,
              follow: false,
              noarchive: true,
              nosnippet: true,
              googleBot: {
                index: false,
                follow: false,
                noimageindex: true,
              },
            },
          }
      : {}),
  }
}

function buildFallbackOptionAndFlight(pkg: PublicGroupPackageDto): {
  flight: PublicFlightGroupCardDto
  options: PublicFlightHotelOptionDto[]
} {
  const makkahName = formatHotelDisplayName(
    pkg.makkahHotel?.name ?? pkg.makkahHotelNameSnapshot ?? "Makkah Hotel"
  )
  const rawMadinahName =
    pkg.madinahHotel?.name ?? pkg.madinahHotelNameSnapshot ?? null
  const madinahName = rawMadinahName
    ? formatHotelDisplayName(rawMadinahName)
    : null
  const makkahMeters =
    pkg.makkahHotel?.distanceMeters ?? pkg.makkahDistanceMeters ?? null
  const madinahMeters =
    pkg.madinahHotel?.distanceMeters ?? pkg.madinahDistanceMeters ?? null
  const makkahShuttle =
    pkg.makkahHotel?.accessType === "shuttle" || pkg.makkahIsShuttle
  const madinahShuttle =
    pkg.madinahHotel?.accessType === "shuttle" || pkg.madinahIsShuttle
  const fallbackMealIncluded =
    typeof pkg.inFlightMealIncluded === "boolean"
      ? pkg.inFlightMealIncluded
      : null
  const fallbackStays =
    Array.isArray(pkg.stayLegsJson) && pkg.stayLegsJson.length > 0
      ? pkg.stayLegsJson
      : undefined

  const lowest = computeLowestPositivePackagePrice(pkg)
  const firstDep = pkg.departures[0] ?? null

  const leadOption: PublicFlightHotelOptionDto = {
    optionCode: buildOptionCode(pkg.id, "base"),
    title: madinahName ? `${makkahName} & ${madinahName}` : makkahName,
    makkahNights: pkg.makkahNights,
    madinahNights: pkg.madinahNights,
    makkahHotelName: makkahName,
    makkahStars: pkg.makkahHotel?.starRating ?? pkg.makkahStars ?? null,
    makkahDistanceMeters: makkahMeters,
    makkahDistanceLabel:
      formatPublicHotelDistanceLabel(pkg.makkahHotel?.distanceLabel) ??
      (makkahMeters !== null ? `${makkahMeters} m` : "Haram Access"),
    makkahDistanceBand: classifyUmrahDistanceBand(makkahMeters, makkahShuttle),
    makkahRoad: pkg.makkahHotel?.locationNotes ?? null,
    makkahIsShuttle: makkahShuttle,
    makkahHotelId: pkg.makkahHotel?.id ?? null,
    makkahHotelImageUrl: pkg.makkahHotel?.imageUrl ?? null,
    makkahGoogleMapsUrl: pkg.makkahHotel?.googleMapsUrl ?? null,
    madinahHotelName: madinahName,
    madinahStars: pkg.madinahHotel?.starRating ?? pkg.madinahStars ?? null,
    madinahDistanceMeters: madinahMeters,
    madinahDistanceLabel:
      formatPublicHotelDistanceLabel(pkg.madinahHotel?.distanceLabel) ??
      (madinahMeters !== null ? `${madinahMeters} m` : null),
    madinahDistanceBand: madinahName
      ? classifyUmrahDistanceBand(madinahMeters, madinahShuttle)
      : null,
    madinahRoad: pkg.madinahHotel?.locationNotes ?? null,
    madinahIsShuttle: madinahShuttle,
    madinahHotelId: pkg.madinahHotel?.id ?? null,
    madinahHotelImageUrl: pkg.madinahHotel?.imageUrl ?? null,
    madinahGoogleMapsUrl: pkg.madinahHotel?.googleMapsUrl ?? null,
    makkahOrSimilar: Boolean(pkg.makkahOrSimilar),
    madinahOrSimilar: Boolean(pkg.madinahOrSimilar),
    seatsRemaining: firstDep?.seatsRemaining ?? 0,
    includesVisa: pkg.includesVisa,
    includesTransport: pkg.includesTransport,
    includesZiyarat: pkg.includesZiyarat,
    giftedInclusions: pkg.giftedInclusions,
    mealIncluded: fallbackMealIncluded,
    baggageAllowance: firstDep?.baggageAllowance ?? null,
    ...(fallbackStays ? { stays: fallbackStays } : {}),
    ...(pkg.roomOccupancyRulesJson
      ? { roomOccupancyRules: pkg.roomOccupancyRulesJson }
      : {}),
    sourcePackageId: pkg.id,
    sourceDepartureId: firstDep?.id ?? null,
    sharingPricePkr: pkg.sharingPricePkr,
    quintPricePkr: pkg.quintPricePkr,
    quadPricePkr: pkg.quadPricePkr,
    triplePricePkr: pkg.triplePricePkr,
    doublePricePkr: pkg.doublePricePkr,
    childWithoutBedPricePkr: pkg.childWithoutBedPricePkr,
    infantPricePkr: pkg.infantPricePkr,
    lowestPositivePricePkr: lowest,
    lowestPositiveRoomType:
      pkg.quadPricePkr > 0
        ? "quad"
        : pkg.sharingPricePkr > 0
          ? "sharing"
          : pkg.quintPricePkr > 0
            ? "quint"
            : pkg.triplePricePkr > 0
              ? "triple"
              : pkg.doublePricePkr > 0
                ? "double"
                : null,
  }

  const firstDepMeta = firstDep as
    | (NonNullable<typeof firstDep> & {
        arrivalAirportCode?: string | null
        isDirect?: boolean
        stopsCount?: number
        viaAirportCode?: string | null
        segments?: PublicFlightGroupCardDto["segments"]
        seatsPlus?: boolean
      })
    | undefined
  const inferredArrivalAirport =
    pkg.packageMode === "land_only"
      ? null
      : (firstDepMeta?.arrivalAirportCode?.trim().toUpperCase() ||
          (fallbackStays && fallbackStays[0]?.city === "madinah"
            ? "MED"
            : pkg.makkahNights === 0 && pkg.madinahNights > 0
              ? "MED"
              : "JED"))
  const inferredReturnAirport =
    pkg.packageMode === "land_only"
      ? null
      : fallbackStays &&
          fallbackStays[fallbackStays.length - 1]?.city === "madinah"
        ? "MED"
        : inferredArrivalAirport
  const inferredIsDirect =
    typeof firstDepMeta?.isDirect === "boolean"
      ? firstDepMeta.isDirect
      : typeof firstDepMeta?.stopsCount === "number"
        ? firstDepMeta.stopsCount <= 0
        : pkg.airline?.isDirectAvailable ?? true

  const flight: PublicFlightGroupCardDto = {
    packageId: pkg.id,
    departureId: firstDep?.id ?? null,
    slug: pkg.slug,
    batchCode: firstDep?.batchCode ?? null,
    title: pkg.title,
    tier: pkg.tier,
    packageMode: pkg.packageMode,
    durationDays: pkg.durationDays,
    makkahNights: pkg.makkahNights,
    madinahNights: pkg.madinahNights,
    gatewayCode:
      firstDep?.departureCity?.airportCode?.toUpperCase() ??
      (pkg.packageMode === "land_only" ? "KSA" : "LHE"),
    gatewayCityName:
      firstDep?.departureCity?.cityName ??
      (pkg.packageMode === "land_only"
        ? "Land-Only (Flexible Arrival)"
        : "Pakistan"),
    arrivalAirportCode: inferredArrivalAirport,
    returnAirportCode: inferredReturnAirport,
    sectorSummary:
      firstDep?.routingNote ??
      (pkg.packageMode === "land_only" ? "Land-Only Ground" : "Round-Trip"),
    airlineName: pkg.airline?.name ?? null,
    airlineIataCode: pkg.airline?.iataCode ?? null,
    airlineLogoUrl: pkg.airline?.logoUrl ?? null,
    outboundFlightNumber: firstDep?.outboundFlightNumber ?? null,
    outboundDate: firstDep?.departureDate ?? null,
    outboundDepartureTime: null,
    outboundArrivalTime: null,
    outboundTimeWindow: null,
    returnFlightNumber: firstDep?.returnFlightNumber ?? null,
    returnDate: firstDep?.returnDate ?? null,
    returnDepartureTime: null,
    returnArrivalTime: null,
    baggageAllowance: firstDep?.baggageAllowance ?? null,
    mealIncluded: Boolean(pkg.inFlightMealIncluded),
    isDirect: inferredIsDirect,
    ...(typeof firstDepMeta?.stopsCount === "number"
      ? { stopsCount: firstDepMeta.stopsCount }
      : {}),
    ...(firstDepMeta?.viaAirportCode
      ? { viaAirportCode: firstDepMeta.viaAirportCode }
      : {}),
    ...(firstDepMeta?.segments ? { segments: firstDepMeta.segments } : {}),
    ...(typeof firstDepMeta?.seatsPlus === "boolean"
      ? { seatsPlus: firstDepMeta.seatsPlus }
      : {}),
    seatsRemaining: firstDep?.seatsRemaining ?? 0,
    totalSeats: firstDep?.totalSeats ?? 0,
    departureStatus:
      pkg.packageMode === "land_only"
        ? "land_only"
        : firstDep?.status === "filling_fast"
          ? "filling_fast"
          : firstDep?.status === "sold_out" || firstDep?.status === "closed"
            ? "sold_out"
            : "open",
    includesVisa: pkg.includesVisa,
    includesTransport: pkg.includesTransport,
    includesZiyarat: pkg.includesZiyarat,
    giftedInclusions: pkg.giftedInclusions,
    totalOptionsCount: 1,
    matchingOptionsCount: 1,
    lowestMatchingPkr: lowest,
    lowestMatchingRoomType: leadOption.lowestPositiveRoomType,
    previewOption: leadOption,
    closestMakkahMeters: makkahMeters,
    infantPricePkr: pkg.infantPricePkr,
    isFeatured: pkg.isFeatured,
  }

  return { flight, options: [leadOption] }
}

export default async function UmrahPackageDetailPage({
  params,
}: UmrahPackageDetailPageProps) {
  const { slug } = await params
  const rawSlug = (slug ?? "").trim()
  const normalizedSlug = rawSlug.toLowerCase()

  const legacyDurationRedirect =
    resolveLegacyNationalUmrahDurationRedirectPath(rawSlug)
  if (legacyDurationRedirect) {
    permanentRedirect(legacyDurationRedirect)
  }

  if (isNationalUmrahDurationSlug(rawSlug)) {
    const [nationalData, company] = await Promise.all([
      getNationalUmrahDurationPageData(rawSlug),
      getCachedCompanyInfo(),
    ])
    if (!nationalData) {
      notFound()
    }
    const [makkahHotels, madinahHotels] =
      nationalData.stats.matchingFlightsCount === 0
        ? await Promise.all([
            getPublicHotelsCatalog("makkah"),
            getPublicHotelsCatalog("madinah"),
          ])
        : [undefined, undefined]
    return (
      <UmrahNationalDurationSpokeView
        data={nationalData}
        company={company}
        makkahHotels={makkahHotels}
        madinahHotels={madinahHotels}
      />
    )
  }

  // Route `/umrah-packages/from-*` across all 8 gateways identically to `from-[city]/page.tsx`
  // Keep server render free of request query params so Vercel serves Edge ISR `HIT`; client
  // `<UmrahFlightBoard>` hydrates query filters inside `<Suspense>` (`Spec 0052`).
  if (normalizedSlug.startsWith("from-")) {
    const gateway = resolveAnyPakistanGatewayCity(normalizedSlug)
    if (!gateway) {
      notFound()
    }
    const lockedFilters: UmrahBoardFilterInput = {
      ...parseUmrahBoardSearchParams({}),
      departureCities: [gateway.airportCode],
    }

    const [corridorData, boardData, company] = await Promise.all([
      getUmrahGatewayCorridorPageData(gateway.slug),
      queryPublicUmrahFlightBoard(lockedFilters),
      getCachedCompanyInfo(),
    ])

    if (!corridorData) {
      notFound()
    }

    return (
      <UmrahCityGatewayView
        corridorData={corridorData}
        boardData={boardData}
        activeFilters={lockedFilters}
        company={company}
      />
    )
  }

  const [pkg, optionsResult, company] = await Promise.all([
    getPublicGroupPackageBySlug(normalizedSlug),
    queryPublicFlightHotelOptions(normalizedSlug, {
      limit: 600,
    }),
    getCachedCompanyInfo(),
  ])

  if (!pkg || !pkg.isActive) {
    const inactiveRedirect =
      await resolveInactiveUmrahPackageRedirectBySlug(normalizedSlug)
    if (inactiveRedirect) {
      if (inactiveRedirect.statusCode === 307) {
        redirect(inactiveRedirect.targetPath)
      }
      permanentRedirect(inactiveRedirect.targetPath)
    }
    notFound()
  }

  const todayPktIso = getTodayPktIso()
  const hasOpenUpcomingPkgDeparture = pkg.departures.some(
    (dep) =>
      (dep.status === "open" || dep.status === "filling_fast") &&
      dep.departureDate >= todayPktIso &&
      dep.seatsRemaining > 0
  )
  const isActiveSoldOut =
    pkg.packageMode !== "land_only" &&
    (!hasOpenUpcomingPkgDeparture ||
      optionsResult?.flight.departureStatus === "sold_out" ||
      (optionsResult?.flight !== undefined &&
        optionsResult.flight.seatsRemaining <= 0))

  let checkedActiveFailover = false
  if (isActiveSoldOut) {
    checkedActiveFailover = true
    const activeFailover =
      await resolveInactiveUmrahPackageRedirectBySlug(normalizedSlug)
    if (activeFailover?.statusCode === 307) {
      redirect(activeFailover.targetPath)
    }
  }

  const seoResolution = await resolveUmrahPackageSeoIndexing(pkg.slug, pkg)
  if (seoResolution.expiredRedirectPath) {
    if (!checkedActiveFailover) {
      const expiredFailover =
        await resolveInactiveUmrahPackageRedirectBySlug(normalizedSlug)
      if (expiredFailover?.statusCode === 307) {
        redirect(expiredFailover.targetPath)
      }
    }
    permanentRedirect(seoResolution.expiredRedirectPath)
  }

  const fallback = buildFallbackOptionAndFlight(pkg)
  const flight = optionsResult?.flight ?? fallback.flight
  const options = optionsResult?.options ?? fallback.options
  const totalMatching = optionsResult?.totalMatching ?? options.length

  const isLandOnly = pkg.packageMode === "land_only"
  const makkahHotelName = formatHotelDisplayName(
    pkg.makkahHotel?.name ??
      pkg.makkahHotelNameSnapshot ??
      flight.previewOption?.makkahHotelName ??
      "Verified Makkah Hotel"
  )
  const madinahHotelName = formatHotelDisplayName(
    pkg.madinahHotel?.name ??
      pkg.madinahHotelNameSnapshot ??
      flight.previewOption?.madinahHotelName ??
      "Verified Madinah Hotel"
  )

  const dynamicServiceInclusions = Array.from(
    new Set(
      [
        pkg.includesVisa ? "Saudi E-Visa" : null,
        pkg.includesTransport ? "Ground Transfers" : null,
        pkg.includesZiyarat ? "Ziyarat Tours" : null,
        ...pkg.giftedInclusions,
      ].filter((item): item is string => Boolean(item && item.trim()))
    )
  )

  const matrixPositivePrices = options.flatMap((opt) =>
    [
      opt.sharingPricePkr,
      opt.quintPricePkr,
      opt.quadPricePkr,
      opt.triplePricePkr,
      opt.doublePricePkr,
    ].filter(
      (price) =>
        typeof price === "number" && Number.isFinite(price) && price > 0
    )
  )
  const positiveOptionsCount = options.filter(
    (opt) =>
      typeof opt.lowestPositivePricePkr === "number" &&
      opt.lowestPositivePricePkr > 0
  ).length
  const matrixPriceRange =
    matrixPositivePrices.length > 0
      ? {
          lowPricePkr: Math.min(...matrixPositivePrices),
          highPricePkr: Math.max(...matrixPositivePrices),
          offerCount: Math.max(positiveOptionsCount, 1),
        }
      : undefined

  const leadOptionForLd = options[0] ?? flight.previewOption ?? null
  const leadStays =
    leadOptionForLd?.stays && leadOptionForLd.stays.length > 0
      ? leadOptionForLd.stays
      : Array.isArray(pkg.stayLegsJson) && pkg.stayLegsJson.length > 0
        ? pkg.stayLegsJson
        : undefined

  const packageJsonLd = buildUmrahPackageJsonLd({
    slug: pkg.slug,
    title: pkg.title,
    durationDays: pkg.durationDays,
    makkahNights: pkg.makkahNights,
    madinahNights: pkg.madinahNights,
    makkahHotelName,
    madinahHotelName,
    sharingPricePkr: pkg.sharingPricePkr,
    quintPricePkr: pkg.quintPricePkr,
    quadPricePkr: pkg.quadPricePkr,
    triplePricePkr: pkg.triplePricePkr,
    doublePricePkr: pkg.doublePricePkr,
    isActive: pkg.isActive,
    departures: pkg.departures,
    arrivalAirportCode: flight.arrivalAirportCode,
    ...(leadStays ? { stays: leadStays } : {}),
    ...(matrixPriceRange ? { matrixPriceRange } : {}),
  })

  const primaryGatewayInfo =
    resolveAnyPakistanGatewayCity(
      flight.gatewayCode ||
        pkg.departures[0]?.departureCity?.airportCode ||
        seoResolution.primaryGatewayCitySlug ||
        ""
    ) ?? null
  const resolvedEvergreenHubPath = primaryGatewayInfo
    ? await resolveEvergreenSpokeWithMatrixCheck(
        primaryGatewayInfo.slug,
        pkg.durationDays
      )
    : null
  const durationFacetMatch = resolvedEvergreenHubPath
    ? /\/(\d+)-days$/i.exec(resolvedEvergreenHubPath)
    : null
  const durationFacetDays = durationFacetMatch?.[1] ?? null

  const breadcrumbItems: Array<{ label: string; href: string }> = [
    { label: "Home", href: "/" },
    { label: "Umrah Packages", href: "/umrah-packages" },
    ...(primaryGatewayInfo
      ? [
          {
            label: `From ${primaryGatewayInfo.cityName}`,
            href: `/umrah-packages/${primaryGatewayInfo.routeSegment}`,
          },
        ]
      : []),
    ...(primaryGatewayInfo && resolvedEvergreenHubPath && durationFacetDays
      ? [
          {
            label: `${durationFacetDays} Days Packages`,
            href: resolvedEvergreenHubPath,
          },
        ]
      : []),
    { label: pkg.title, href: `/umrah-packages/${pkg.slug}` },
  ]

  const backHubHref =
    primaryGatewayInfo && resolvedEvergreenHubPath && durationFacetDays
      ? resolvedEvergreenHubPath
      : primaryGatewayInfo
        ? `/umrah-packages/${primaryGatewayInfo.routeSegment}`
        : "/umrah-packages"
  const backHubLabel =
    primaryGatewayInfo && resolvedEvergreenHubPath && durationFacetDays
      ? `${durationFacetDays} Days from ${primaryGatewayInfo.cityName}`
      : primaryGatewayInfo
        ? `From ${primaryGatewayInfo.cityName}`
        : "All Umrah Packages"
  const initialSeatsCount =
    leadOptionForLd?.seatsRemaining ?? flight.seatsRemaining
  const initialSeatsLabel = isLandOnly
    ? "Land-Only Flexible Arrival"
    : formatPackageSeatsRemainingLabel(initialSeatsCount)

  return (
    <div className="min-h-screen bg-background">
      <JsonLd data={packageJsonLd} />
      <JsonLd data={buildBreadcrumbJsonLd(breadcrumbItems)} />

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 pt-6 pb-12 sm:px-6 sm:pt-8 lg:px-8">
        <UmrahPackageDetailShowcase
          pkgTitle={pkg.title}
          tierLabel={TIER_DISPLAY_LABELS[pkg.tier]}
          initialFlight={flight}
          options={options}
          dynamicServiceInclusions={dynamicServiceInclusions}
          giftedInclusions={pkg.giftedInclusions}
          includesVisa={pkg.includesVisa}
          includesTransport={pkg.includesTransport}
          includesZiyarat={pkg.includesZiyarat}
          agencyWhatsapp={company.primaryWhatsapp}
          agencyPhone={company.secondaryPhone || company.primaryWhatsapp}
          backHubHref={backHubHref}
          backHubLabel={backHubLabel}
          initialSeatsLabel={initialSeatsLabel}
        />

        <UmrahFlightOptionsMatrix
          flight={flight}
          options={options}
          totalMatching={totalMatching}
          agencyWhatsapp={company.primaryWhatsapp}
        />

        {pkg.departures.length > 1 ? (
          <HaramainSectionReveal>
            <section
              aria-labelledby="batches-heading"
              className="flex flex-col gap-4"
            >
              <h2
                id="batches-heading"
                className="text-2xl font-bold tracking-[-0.02em] text-primary"
              >
                All Departure Dates &amp; Gateways for {pkg.title}
              </h2>
              <UmrahDeparturesSchedule
                departures={pkg.departures}
                defaultQuadPricePkr={pkg.quadPricePkr}
                packageMode={pkg.packageMode}
              />
            </section>
          </HaramainSectionReveal>
        ) : null}

        <nav
          aria-label="Explore related Umrah gateways and services"
          className="flex flex-wrap items-center gap-2 border-t border-border pt-6"
        >
          <Link
            href="/umrah-packages"
            className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
          >
            <span>All Umrah Packages</span>
            <ArrowRight className="size-3" aria-hidden="true" />
          </Link>
          {primaryGatewayInfo &&
          resolvedEvergreenHubPath &&
          durationFacetDays ? (
            <Link
              href={resolvedEvergreenHubPath}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-primary/30 bg-accent px-3 py-1.5 text-xs font-bold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              <span>
                All {durationFacetDays} Days from {primaryGatewayInfo.cityName}
              </span>
              <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          ) : null}
          <Link
            href="/umrah-packages/from-lahore"
            className="inline-flex min-h-9 items-center rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
          >
            From Lahore (LHE)
          </Link>
          <Link
            href="/umrah-packages/from-islamabad"
            className="inline-flex min-h-9 items-center rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
          >
            From Islamabad (ISB)
          </Link>
          <Link
            href="/umrah-packages/from-karachi"
            className="inline-flex min-h-9 items-center rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
          >
            From Karachi (KHI)
          </Link>
          <Link
            href="/group-tickets"
            className="inline-flex min-h-9 items-center rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
          >
            Group Air Tickets
          </Link>
          <Link
            href="/umrah-visa"
            className="inline-flex min-h-9 items-center rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
          >
            Umrah Visa PKR Rates
          </Link>
          <Link
            href="/faq"
            className="inline-flex min-h-9 items-center rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
          >
            Pilgrimage FAQs
          </Link>
        </nav>
      </div>
    </div>
  )
}
