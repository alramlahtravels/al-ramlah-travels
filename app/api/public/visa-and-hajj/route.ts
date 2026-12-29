import { NextResponse, type NextRequest } from "next/server"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { logger } from "@/lib/logger"
import { CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import {
  collectPublicSearchParams,
  ERROR_NO_STORE_HEADERS,
  PUBLIC_API_CACHE_HEADERS,
  publicVisaAndHajjQuerySchema,
} from "@/lib/seo/public-api-schemas"
import {
  getPublicHajjPackages,
  getPublicVisaRates,
  getPublicZiyaratCatalog,
} from "@/lib/seo/public-queries"

const VISA_BRACKET_RULES = {
  shortTermMaxDays: 30,
  longTermMinDays: 31,
  longTermMaxDays: 90,
  ruleSummary:
    "Stay duration is server-derived from KSA Arrival Date and KSA Departure Date: <=30 days maps to Short-Term Umrah Visa (fixed PKR tier); 31-90 days maps to Long-Term Umrah Visa (fixed PKR tier). Mandatory Saudi healthcare and emergency medical insurance are included.",
  infantRule:
    "Infants (<2 years) require a passport, Saudi Umrah e-visa, and infant airfare, while occupying 0 hotel beds and 0 vehicle seats.",
} as const

const HAJJ_DISCLAIMER =
  "All Hajj 2027 Maktab A+, A, B, and C prices and package outlines are indicative and non-binding. Final tariffs, hotel allocations, and pilgrim quotas remain subject to official Saudi Ministry of Hajj & Umrah and Pakistan Ministry of Religious Affairs (MORA) announcements."

const OFFICE_NAP = {
  brandName: DEFAULT_COMPANY_INFO.agencyName,
  legalEntityName: DEFAULT_COMPANY_INFO.legalEntityName,
  tagline: DEFAULT_COMPANY_INFO.tagline,
  officeAddress: DEFAULT_COMPANY_INFO.officeAddress,
  primaryWhatsapp: DEFAULT_COMPANY_INFO.primaryWhatsapp,
  secondaryPhone: DEFAULT_COMPANY_INFO.secondaryPhone,
  whatsappUrl: "https://wa.me/923274029701",
  supportEmail: DEFAULT_COMPANY_INFO.supportEmail,
  workingHours: DEFAULT_COMPANY_INFO.workingHours,
  websiteUrl: CANONICAL_ORIGIN,
  mapsUrl: DEFAULT_COMPANY_INFO.mapsEmbedUrl,
} as const

/**
 * Public read-only Saudi Umrah e-visa brackets, indicative Hajj 2027 tiers,
 * verified Ziyarat sites, and Lahore office NAP (`Spec 0075`, `AC-1`).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const searchParams = (request.nextUrl ?? new URL(request.url)).searchParams
  const collected = collectPublicSearchParams(searchParams)
  if (!collected.ok) {
    return NextResponse.json(
      { error: collected.error },
      { status: 400, headers: ERROR_NO_STORE_HEADERS }
    )
  }

  const normalizedRecord: Record<string, string> = { ...collected.record }
  if (normalizedRecord.topic) {
    normalizedRecord.topic = normalizedRecord.topic.toLowerCase()
  }

  const parsed = publicVisaAndHajjQuerySchema.safeParse(normalizedRecord)
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
      },
      { status: 400, headers: ERROR_NO_STORE_HEADERS }
    )
  }

  const topic = parsed.data.topic
  const includeVisa =
    topic === "all" || topic === "visa_30d" || topic === "visa_90d"
  const includeHajj = topic === "all" || topic === "hajj_2027"
  const includeZiyarat = topic === "all" || topic === "ziyarat"

  try {
    const [rawVisaRates, rawHajjPackages, rawZiyarat] = await Promise.all([
      includeVisa ? getPublicVisaRates() : Promise.resolve([]),
      includeHajj ? getPublicHajjPackages() : Promise.resolve([]),
      includeZiyarat ? getPublicZiyaratCatalog() : Promise.resolve([]),
    ])

    const visaRates = rawVisaRates
      .filter((r) => {
        if (topic === "visa_30d") {
          return r.tier === "short_term" || r.maxDays <= 30
        }
        if (topic === "visa_90d") {
          return r.tier === "long_term" || r.maxDays > 30
        }
        return true
      })
      .map((r) => ({
        tier: r.tier,
        label: r.label,
        maxDays: r.maxDays,
        pricePkr: r.pricePkr,
        notes: r.notes,
      }))

    const hajjPackages = rawHajjPackages.map((p) => ({
      slug: p.slug,
      title: p.title,
      seasonYear: p.seasonYear,
      maktabTier: p.maktabTier,
      durationDays: p.durationDays,
      makkahHotelName: p.makkahHotelName,
      makkahDistanceLabel: p.makkahDistanceLabel,
      madinahHotelName: p.madinahHotelName,
      madinahDistanceLabel: p.madinahDistanceLabel,
      aziziyahStayNotes: p.aziziyahStayNotes,
      indicativeSharingPkr: p.indicativeSharingPkr,
      indicativeQuadPkr: p.indicativeQuadPkr,
      indicativeTriplePkr: p.indicativeTriplePkr,
      indicativeDoublePkr: p.indicativeDoublePkr,
      isIndicative: p.isIndicative,
      regulatoryDisclaimer: p.regulatoryDisclaimer,
      highlights: p.highlights,
    }))

    const ziyarat = rawZiyarat.map((z) => ({
      city: z.city,
      name: z.name,
      arabicName: z.arabicName,
      description: z.description,
      imageUrl: z.imageUrl,
    }))

    return NextResponse.json(
      {
        topic,
        visaRates,
        visaBracketRules: VISA_BRACKET_RULES,
        hajjPackages,
        hajjDisclaimer: HAJJ_DISCLAIMER,
        ziyarat,
        office: OFFICE_NAP,
      },
      { status: 200, headers: PUBLIC_API_CACHE_HEADERS }
    )
  } catch (err: unknown) {
    logger.error("Public visa and Hajj API query failed", { error: err })
    return NextResponse.json(
      { error: "Unable to load visa and Hajj reference information right now." },
      { status: 500, headers: ERROR_NO_STORE_HEADERS }
    )
  }
}
