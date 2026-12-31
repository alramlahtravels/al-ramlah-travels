import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, Building2, Compass, Globe2 } from "lucide-react"
import { HaramainSectionReveal } from "@/components/motion"
import { LandOnlyExplorer } from "@/components/public/umrah/land-only-explorer"
import { Button } from "@/components/ui/button"
import { queryPublicLandOnlyPackages } from "@/lib/public/v2-storefront-queries"
import {
  buildBreadcrumbJsonLd,
  JsonLd,
  ORGANIZATION_JSONLD_ID,
} from "@/lib/seo/json-ld"
import { buildPublicMetadata, CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import { getCachedCompanyInfo } from "@/lib/seo/public-queries"

export const dynamic = "force-dynamic"

export const metadata: Metadata = buildPublicMetadata({
  path: "/umrah-packages/land-only",
  title: "Land-Only Umrah Packages (No Flight) | Al Ramlah Travels",
  description:
    "Book Umrah packages without flights for overseas Pakistanis & own-ticket pilgrims. Verified Makkah & Madinah hotels, Saudi e-visa, and ground transfers in PKR.",
})

export default async function LandOnlyUmrahPackagesPage() {
  const [packages, company] = await Promise.all([
    queryPublicLandOnlyPackages(),
    getCachedCompanyInfo(),
  ])

  const hubUrl = `${CANONICAL_ORIGIN}/umrah-packages/land-only`

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { label: "Home", href: "/" },
    { label: "Umrah Packages", href: "/umrah-packages" },
    { label: "Land-Only Packages", href: "/umrah-packages/land-only" },
  ])

  const itemListJsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": `${hubUrl}#itemlist`,
    name: "Land-Only Umrah Packages (No Flight) in PKR",
    url: hubUrl,
    numberOfItems: packages.length,
    itemListElement: packages.map((pkg, idx) => {
      const hasPositiveLead =
        typeof pkg.leadPricePkr === "number" &&
        Number.isFinite(pkg.leadPricePkr) &&
        pkg.leadPricePkr > 0
      const itemUrl = `${CANONICAL_ORIGIN}/umrah-packages/${encodeURIComponent(pkg.slug)}`
      return {
        "@type": "ListItem",
        position: idx + 1,
        item: {
          "@type": "TouristTrip",
          name: `${pkg.title} (Land-Only)`,
          url: itemUrl,
          touristType: "Umrah Pilgrims",
          provider: {
            "@id": ORGANIZATION_JSONLD_ID,
          },
          ...(hasPositiveLead
            ? {
                offers: {
                  "@type": "Offer",
                  price: Math.round(pkg.leadPricePkr!),
                  priceCurrency: "PKR",
                  availability: "https://schema.org/InStock",
                  url: itemUrl,
                },
              }
            : {}),
        },
      }
    }),
  }

  return (
    <div className="min-h-screen bg-background">
      <JsonLd data={itemListJsonLd} />
      <JsonLd data={breadcrumbJsonLd} />

      {/* Luxury Haramain Hero Banner */}
      <section className="relative overflow-hidden bg-sidebar text-primary-foreground">
        <div
          aria-hidden="true"
          className="bg-haramain-dark-pattern pointer-events-none absolute inset-0 opacity-50"
        />
        <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-14 lg:flex-row lg:items-end lg:justify-between lg:px-8">
          <div className="flex max-w-2xl flex-col gap-3">
            <h1 className="font-heading text-3xl font-bold tracking-[-0.025em] text-balance text-white sm:text-4xl lg:text-5xl">
              Land-Only Umrah Packages (No Flight)
            </h1>
            <p className="text-sm leading-relaxed text-primary-foreground/85 sm:text-base">
              Built for overseas Pakistanis flying from the UK, USA, Canada, and
              UAE or pilgrims holding their own tickets: verified Makkah and
              Madinah hotels, Saudi e-visa, and ground transfers in transparent
              PKR.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                size="lg"
                render={<Link href="/custom-umrah?preset=hotels_only" />}
                nativeButton={false}
                className="h-11 bg-gold px-5 font-semibold whitespace-nowrap text-gold-foreground hover:bg-gold/90 focus-visible:outline-gold"
              >
                <Compass data-icon="inline-start" aria-hidden="true" />
                Build Custom Hotels-Only Plan
              </Button>
              <Button
                size="lg"
                variant="outline"
                render={<Link href="/umrah-packages" />}
                nativeButton={false}
                className="h-11 border-white/25 bg-transparent px-5 font-semibold whitespace-nowrap text-white hover:bg-white/10 hover:text-white focus-visible:outline-gold"
              >
                Browse With-Flight Packages
                <ArrowRight data-icon="inline-end" aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 lg:flex-col lg:items-end">
            <div className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-primary/80 px-3.5 py-1.5 text-xs font-medium text-gold">
              <Globe2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>UK, USA, Canada &amp; UAE Arrivals Welcome</span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-primary/80 px-3.5 py-1.5 text-xs font-medium text-white">
              <Building2
                className="size-3.5 shrink-0 text-gold"
                aria-hidden="true"
              />
              <span>
                <span className="font-mono font-semibold tabular-nums">
                  {packages.length}
                </span>{" "}
                Verified Land-Only Options
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Explorer */}
      <div
        id="land-only-packages"
        className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-10 lg:px-8"
      >
        <LandOnlyExplorer
          packages={packages}
          agencyWhatsapp={company.primaryWhatsapp}
        />

        <HaramainSectionReveal>
          <section
            aria-labelledby="land-only-cta-heading"
            className="flex flex-col justify-between gap-4 rounded-2xl border border-gold-border bg-card p-6 sm:flex-row sm:items-center sm:p-8"
          >
            <div className="flex max-w-2xl flex-col gap-1.5">
              <h2
                id="land-only-cta-heading"
                className="font-heading text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
              >
                Need Custom Check-In Dates or Split Family Rooms?
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Share your confirmed Jeddah or Madinah arrival flight and our
                Lahore Cantt desk will match hotels, visa processing, and
                private Haramain transfers around your exact itinerary.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                size="lg"
                render={<Link href="/custom-umrah?preset=hotels_only" />}
                nativeButton={false}
                className="h-11 px-4 whitespace-nowrap"
              >
                Custom Hotels-Only Plan
                <ArrowRight data-icon="inline-end" aria-hidden="true" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                render={<Link href="/umrah-packages" />}
                nativeButton={false}
                className="h-11 px-4 whitespace-nowrap"
              >
                All Umrah Packages
              </Button>
            </div>
          </section>
        </HaramainSectionReveal>
      </div>
    </div>
  )
}
