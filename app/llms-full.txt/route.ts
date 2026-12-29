import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { LIVE_RATE_CONFIRMATION_LABEL } from "@/lib/constants/brand"
import { buildHotelDetailPath } from "@/lib/domain/hotel-canonical"
import { logger } from "@/lib/logger"
import { MCP_ORIGIN } from "@/lib/seo/ai-catalog"
import { deduplicateVerifiedHotels } from "@/lib/seo/hotel-spokes"
import { CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import { DISCOVERY_CACHE_HEADERS } from "@/lib/seo/public-api-schemas"
import {
  getPublicHajjPackages,
  getPublicHotelsCatalog,
  getPublicVisaRates,
  type PublicHajjPackageDto,
  type PublicHotelDto,
  type PublicVisaRateDto,
} from "@/lib/seo/public-queries"
import {
  ALL_PAKISTAN_GATEWAY_CITIES,
  ALL_PAKISTAN_GATEWAY_CITY_SLUGS,
} from "@/lib/seo/slugs"

function buildStaticNapHeader(): string[] {
  return [
    "# Al Ramlah Travels — Expanded Directory (llms-full.txt)",
    "",
    "> Live expanded reference covering Pakistan departure gateways, verified Makkah and Madinah hotels, Saudi Umrah e-visa brackets, indicative Hajj 2027 tiers, MCP/OpenAPI endpoints, and Askari 10 Lahore Cantt contact details.",
    "",
    `- Brand: ${DEFAULT_COMPANY_INFO.agencyName} (سفريات الرملة)`,
    `- Tagline: ${DEFAULT_COMPANY_INFO.tagline}`,
    `- Address: ${DEFAULT_COMPANY_INFO.officeAddress}`,
    `- Primary WhatsApp & Hotline: ${DEFAULT_COMPANY_INFO.primaryWhatsapp} (https://wa.me/923274029701)`,
    `- Secondary Phone: ${DEFAULT_COMPANY_INFO.secondaryPhone}`,
    `- Email: ${DEFAULT_COMPANY_INFO.supportEmail}`,
    `- Hours: ${DEFAULT_COMPANY_INFO.workingHours}`,
    `- Website: ${CANONICAL_ORIGIN}`,
    `- MCP Streamable HTTP Endpoint: ${MCP_ORIGIN}/mcp`,
    `- AI Catalog: ${CANONICAL_ORIGIN}/.well-known/ai-catalog.json`,
    `- OpenAPI 3.1: ${CANONICAL_ORIGIN}/openapi.json`,
    `- Planning Skill: ${CANONICAL_ORIGIN}/skills/umrah-planning/SKILL.md`,
    "",
    "## Pakistan Departure Gateways",
    "",
    ...ALL_PAKISTAN_GATEWAY_CITY_SLUGS.map((slug) => {
      const g = ALL_PAKISTAN_GATEWAY_CITIES[slug]
      return `- [${g.cityName} (${g.airportCode}) Umrah Packages](${CANONICAL_ORIGIN}/umrah-packages/${g.routeSegment}): ${g.airportName}, ${g.province}. ${g.directCarriersSummary}`
    }),
    "",
  ]
}

export async function GET(): Promise<Response> {
  const lines = buildStaticNapHeader()

  let hotels: PublicHotelDto[] = []
  let visaRates: PublicVisaRateDto[] = []
  let hajjPackages: PublicHajjPackageDto[] = []

  try {
    const [rawHotels, rawVisaRates, rawHajjPackages] = await Promise.all([
      getPublicHotelsCatalog(),
      getPublicVisaRates(),
      getPublicHajjPackages(),
    ])
    hotels = deduplicateVerifiedHotels(rawHotels)
    visaRates = rawVisaRates
    hajjPackages = rawHajjPackages
  } catch (err: unknown) {
    logger.error("llms-full.txt live data fetch fell back to static NAP", {
      error: err,
    })
  }

  lines.push("## Saudi Umrah E-Visa Brackets (Fixed PKR)", "")
  if (visaRates.length > 0) {
    for (const rate of visaRates) {
      lines.push(
        `- ${rate.label} (${rate.tier}, up to ${rate.maxDays} days): PKR ${rate.pricePkr.toLocaleString("en-PK")}${rate.notes ? ` — ${rate.notes}` : ""}`
      )
    }
  } else {
    lines.push(
      "- Short-Term Umrah Visa (<= 30 days) and Long-Term Umrah Visa (31-90 days) are server-derived from KSA Arrival Date and KSA Departure Date. Check live PKR tiers at https://alramlahtravels.com/umrah-visa."
    )
  }
  lines.push("")

  lines.push("## Verified Haramain Hotels", "")
  lines.push(`Standalone hotel notice: "${LIVE_RATE_CONFIRMATION_LABEL}".`, "")
  if (hotels.length > 0) {
    for (const h of hotels.slice(0, 60)) {
      const stars = h.starRating ? `${h.starRating}-star` : "Verified"
      const dist =
        h.distanceMeters !== null
          ? `${h.distanceMeters}m`
          : h.distanceLabel || "distance on request"
      lines.push(
        `- [${h.name} (${h.city === "makkah" ? "Makkah" : "Madinah"})](${CANONICAL_ORIGIN}${buildHotelDetailPath(h.city, h.name)}): ${stars}, ${dist}, ${h.accessType === "shuttle" ? "24/7 shuttle" : "walking corridor"}.`
      )
    }
  } else {
    lines.push(
      `- [Makkah Haramain Hotels](${CANONICAL_ORIGIN}/hotels/makkah): Clock Tower courtyard, Ibrahim Al Khalil Road, Ajyad walking, and Kudai shuttle properties.`,
      `- [Madinah Masjid an-Nabawi Hotels](${CANONICAL_ORIGIN}/hotels/madinah): Markaziyah Northern Courtyard, Ladies Gate 25 frontage, and Southern Courtyard properties.`
    )
  }
  lines.push("")

  lines.push("## Hajj 2027 Indicative Pre-Registration Tiers", "")
  lines.push(
    "Disclaimer: Indicative and non-binding only. Final tariffs and quotas remain subject to official Saudi Ministry of Hajj & Umrah and Pakistan MORA announcements.",
    ""
  )
  if (hajjPackages.length > 0) {
    for (const pkg of hajjPackages) {
      lines.push(
        `- ${pkg.title} (Maktab ${pkg.maktabTier}, ${pkg.durationDays} days): Indicative sharing PKR ${pkg.indicativeSharingPkr.toLocaleString("en-PK")} — Makkah: ${pkg.makkahHotelName} (${pkg.makkahDistanceLabel}); Madinah: ${pkg.madinahHotelName} (${pkg.madinahDistanceLabel}).`
      )
    }
  } else {
    lines.push(
      `- [Hajj 2027 Packages & Maktab Guide](${CANONICAL_ORIGIN}/hajj-2027): Maktab A+, A, B, and C indicative pre-registration outlines.`
    )
  }
  lines.push("")

  lines.push("## Governance & Cabin Rules", "")
  lines.push(
    "- Synced group air tickets are Economy Class only. Business and First Class fares are quoted live by the Askari 10 Lahore desk.",
    "- Family capacity: Adults (12+ yrs) + Children (2-11 yrs) count toward hotel beds and vehicle seats; Infants (<2 yrs) occupy 0 beds and 0 seats (passport, visa, and infant airfare required).",
    "- Makkah entry lock: Makkah-first itineraries arrive at Jeddah (JED); Madinah-first itineraries may fly directly to Madinah (MED).",
    ""
  )

  return new Response(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      ...DISCOVERY_CACHE_HEADERS,
    },
  })
}
