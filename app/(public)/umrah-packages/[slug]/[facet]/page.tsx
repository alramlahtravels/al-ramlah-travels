import type { Metadata } from "next"
import { notFound, permanentRedirect } from "next/navigation"
import { UmrahFacetSpokeView } from "@/components/seo/umrah-facet-spoke-view"
import { buildPublicMetadata } from "@/lib/seo/metadata"
import {
  getCachedCompanyInfo,
  getPublicHotelsCatalog,
} from "@/lib/seo/public-queries"
import type { UmrahGatewayCitySlug } from "@/lib/seo/slugs"
import {
  buildUmrahFacetSeoMetadata,
  getUmrahFacetPageData,
  resolveLegacyUmrahFacetRedirectPath,
  UMRAH_DURATION_FACETS,
  UMRAH_TIER_FACETS,
} from "@/lib/seo/umrah-facets"

export const revalidate = 3600
export const dynamicParams = true

function extractFromCitySlug(rawSlug: string | undefined): string | null {
  const normalized = (rawSlug ?? "").trim()
  if (!normalized.startsWith("from-")) {
    return null
  }
  const citySlug = normalized.slice("from-".length).trim()
  return citySlug.length > 0 && citySlug === citySlug.toLowerCase()
    ? citySlug
    : null
}

const TIER_1_GATEWAY_SLUGS: readonly UmrahGatewayCitySlug[] = [
  "lahore",
  "karachi",
  "islamabad",
]

export function generateStaticParams(): Array<{
  slug: string
  facet: string
}> {
  const staticFacetSlugs = [
    ...UMRAH_DURATION_FACETS.map((d) => d.slug),
    ...UMRAH_TIER_FACETS.map((t) => t.slug),
  ]

  const paramsList: Array<{ slug: string; facet: string }> = []
  for (const city of TIER_1_GATEWAY_SLUGS) {
    for (const facet of staticFacetSlugs) {
      paramsList.push({ slug: `from-${city}`, facet })
    }
  }
  return paramsList
}

export interface UmrahSlugFacetPageProps {
  params: Promise<{ slug?: string; facet?: string }>
}

export async function generateMetadata({
  params,
}: UmrahSlugFacetPageProps): Promise<Metadata> {
  const resolved = await params
  const legacyRedirectPath = resolveLegacyUmrahFacetRedirectPath(
    resolved?.slug,
    resolved?.facet
  )
  if (legacyRedirectPath) {
    return buildPublicMetadata({
      path: legacyRedirectPath,
      title: "Umrah Packages from Pakistan | Al Ramlah Travels",
      description:
        "Compare confirmed PKR Umrah packages from Lahore, Karachi, and Islamabad with verified Haramain hotels, Saudi e-visa processing, and live flight blocks.",
    })
  }

  const rawFacet = (resolved?.facet ?? "").trim()
  const citySlug = extractFromCitySlug(resolved?.slug)
  if (!citySlug || !rawFacet || rawFacet !== rawFacet.toLowerCase()) {
    notFound()
  }

  const data = await getUmrahFacetPageData(citySlug, rawFacet)
  if (!data) {
    notFound()
  }

  return buildUmrahFacetSeoMetadata(data)
}

export default async function UmrahPackagesSlugFacetPage({
  params,
}: UmrahSlugFacetPageProps) {
  const resolved = await params
  const legacyRedirectPath = resolveLegacyUmrahFacetRedirectPath(
    resolved?.slug,
    resolved?.facet
  )
  if (legacyRedirectPath) {
    permanentRedirect(legacyRedirectPath)
  }

  const rawFacet = (resolved?.facet ?? "").trim()
  const citySlug = extractFromCitySlug(resolved?.slug)
  if (!citySlug || !rawFacet || rawFacet !== rawFacet.toLowerCase()) {
    notFound()
  }

  const [data, company] = await Promise.all([
    getUmrahFacetPageData(citySlug, rawFacet),
    getCachedCompanyInfo(),
  ])

  if (!data) {
    notFound()
  }

  const [makkahHotels, madinahHotels] =
    data.stats.matchingFlightsCount === 0
      ? await Promise.all([
          getPublicHotelsCatalog("makkah"),
          getPublicHotelsCatalog("madinah"),
        ])
      : [undefined, undefined]

  return (
    <UmrahFacetSpokeView
      data={data}
      company={company}
      makkahHotels={makkahHotels}
      madinahHotels={madinahHotels}
    />
  )
}
