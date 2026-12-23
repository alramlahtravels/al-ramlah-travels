import type { Metadata } from "next"
import Link from "next/link"
import { notFound, permanentRedirect } from "next/navigation"
import { ArrowLeft, ArrowRight, MessageCircle, Phone } from "lucide-react"
import { HaramainSectionReveal } from "@/components/motion"
import { AirlineLogo } from "@/components/public/airline-logo"
import { FaqAccordionClient } from "@/components/public/faq-accordion-client"
import {
  GroupTicketsExplorer,
  type GroupTicketQuickCorridorLink,
} from "@/components/public/group-tickets-explorer"
import { PublicPageHeader } from "@/components/public/public-page-header"
import { formatPkr, toWaMeUrl } from "@/components/public/public-utils"
import {
  ResponsiveDataCell,
  ResponsiveDataTable,
  ResponsiveTableBody,
  ResponsiveTableHead,
  ResponsiveTableHeader,
  ResponsiveTableRow,
} from "@/components/public/responsive-data-table"
import {
  CorridorInsightsTabs,
  type CorridorInsightTabItem,
} from "@/components/public/umrah/corridor-insights-tabs"
import { Badge } from "@/components/ui/badge"
import { formatPkPhoneDisplay, toTelHref } from "@/lib/company-info"
import { BRAND_ARABIC_NAME } from "@/lib/constants/brand"
import {
  getPopularPublicTicketCorridors,
  getTicketCorridorPageData,
} from "@/lib/seo/corridor-queries"
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  buildGroupTicketsHubJsonLd,
  JsonLd,
  WEBSITE_JSONLD_ID,
} from "@/lib/seo/json-ld"
import { buildPublicMetadata, CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import { getCachedCompanyInfo } from "@/lib/seo/public-queries"
import { resolveAnyPakistanGatewayCity } from "@/lib/seo/slugs"
import { formatAirlineShortName } from "@/lib/umrah/display-formatters"

export const revalidate = 1800
export const dynamicParams = true

export async function generateStaticParams(): Promise<
  Array<{ route: string }>
> {
  try {
    const corridors = await getPopularPublicTicketCorridors(60)
    return corridors.map((c) => ({ route: c.routeSlug }))
  } catch {
    return []
  }
}

export interface GroupTicketCorridorPageProps {
  params: Promise<{ route: string }>
}

export async function generateMetadata({
  params,
}: GroupTicketCorridorPageProps): Promise<Metadata> {
  const { route } = await params
  const data = await getTicketCorridorPageData(route)
  if (!data) {
    notFound()
  }

  if ((route ?? "").trim() !== data.corridor.routeSlug) {
    return buildPublicMetadata({
      path: `/group-tickets/${data.corridor.routeSlug}`,
      title: `${data.corridor.originCityName} to ${data.corridor.destCityName} Flights (${data.corridor.originCode}-${data.corridor.destCode}) | Al Ramlah`,
      description: `Book confirmed ${data.corridor.originCityName} (${data.corridor.originCode}) to ${data.corridor.destCityName} (${data.corridor.destCode}) group flights in PKR with live seats, baggage, and instant PNR desk.`,
    })
  }

  const { corridor, stats } = data
  const farePhrase =
    stats.lowestAdultPkr !== null
      ? `from ${formatPkr(stats.lowestAdultPkr)}`
      : "at confirmed PKR fares"

  const titleCandidates = [
    `${corridor.originCityName} to ${corridor.destCityName} Ticket Price (${corridor.originCode}-${corridor.destCode}) | Al Ramlah`,
    `${corridor.originCityName} to ${corridor.destCityName} Flights (${corridor.originCode}-${corridor.destCode}) | Al Ramlah Travels`,
    `${corridor.originCityName} to ${corridor.destCityName} Flights (${corridor.originCode}-${corridor.destCode}) | Al Ramlah`,
  ]
  const resolvedTitle =
    titleCandidates.find((c) => c.length >= 50 && c.length <= 60) ??
    titleCandidates.find((c) => c.length <= 60) ??
    titleCandidates[titleCandidates.length - 1]!

  return buildPublicMetadata({
    path: `/group-tickets/${corridor.routeSlug}`,
    title: resolvedTitle,
    description: `Book confirmed ${corridor.originCityName} (${corridor.originCode}) to ${corridor.destCityName} (${corridor.destCode}) group tickets ${farePhrase} with live seats, checked baggage & instant PNR desk.`,
  })
}

function formatAirlineWithIata(
  name: string | null | undefined,
  iata: string | null | undefined
): { shortName: string; displayLabel: string } {
  const shortName = formatAirlineShortName(name, iata)
  const cleanIata = iata?.trim().toUpperCase() || null
  const displayLabel =
    cleanIata && shortName.toUpperCase() !== cleanIata
      ? `${shortName} (${cleanIata})`
      : shortName
  return { shortName, displayLabel }
}

function formatIsoDateLabel(isoDate: string | null | undefined): string {
  if (!isoDate) return "TBA"
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return isoDate
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0)
  )
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(dt)
}

function formatCorridorBaggageText(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim()
  if (!trimmed) return "Standard Baggage"
  if (/^\d+$/.test(trimmed)) return `${trimmed} kg checked`
  const singleMatch = /^\s*(\d+)\s*\+\s*(\d+)\s*(?:kg)?\s*$/i.exec(trimmed)
  if (singleMatch) {
    const a = Number(singleMatch[1])
    const b = Number(singleMatch[2])
    return b <= 10 ? `${a} kg checked + ${b} kg cabin` : `${a} + ${b} kg`
  }
  const dualMatch =
    /^\s*(\d+)\s*\+\s*(\d+)\s*(?:kg)?[\s,/]+(\d+)\s*\+\s*(\d+)\s*(?:kg)?\s*$/i.exec(
      trimmed
    )
  if (dualMatch) {
    const a1 = Number(dualMatch[1])
    const a2 = Number(dualMatch[2])
    const b1 = Number(dualMatch[3])
    const b2 = Number(dualMatch[4])
    if (a1 === b1 && a2 === b2) {
      return a2 <= 10 ? `${a1} kg checked + ${a2} kg cabin` : `${a1} + ${a2} kg`
    }
    return `Out ${a1}+${a2} kg / Ret ${b1}+${b2} kg`
  }
  return trimmed
}

const SAUDI_CORRIDOR_CODES = new Set([
  "JED",
  "MED",
  "RUH",
  "DMM",
  "ELQ",
  "TUU",
  "TIF",
  "YNB",
  "GIZ",
  "AHB",
  "HAS",
  "ABT",
])

const GULF_CORRIDOR_CODES = new Set([
  "DXB",
  "SHJ",
  "AUH",
  "RKT",
  "AAN",
  "FJR",
  "DOH",
  "MCT",
  "SLL",
  "OHS",
  "BAH",
  "KWI",
])

type CorridorRegionKind = "saudi" | "gulf" | "international"

function resolveCorridorRegionKind(destCode: string): CorridorRegionKind {
  const normalized = destCode.trim().toUpperCase()
  if (SAUDI_CORRIDOR_CODES.has(normalized)) return "saudi"
  if (GULF_CORRIDOR_CODES.has(normalized)) return "gulf"
  return "international"
}

interface CarrierComparisonRow {
  tier: string
  badgeLabel: string
  badgeTone: "outline" | "success"
  carriers: string
  checkedBaggage: string
  cabinBaggage: string
  mealsAndZamzam: string
  pnrRule: string
}

function buildCorridorCarrierRows(
  destCode: string
): ReadonlyArray<CarrierComparisonRow> {
  const region = resolveCorridorRegionKind(destCode)
  if (region === "saudi") {
    return [
      {
        tier: "Full-Service Flag Carriers",
        badgeLabel: "5L Zamzam Eligible",
        badgeTone: "success",
        carriers: "Saudia (SV), Riyadh Air (RX), PIA (PK), AirSial (PF)",
        checkedBaggage: "30 kg or 2×23 kg checked",
        cabinBaggage: "7 kg cabin",
        mealsAndZamzam:
          "Hot meals included plus standard 5-liter sealed Zamzam allowance on eligible Umrah and Saudi return tickets (subject to airline & GACA seasonal rules).",
        pnrRule: "Fixed group PNR dates (typically 14, 20, or 21 days)",
      },
      {
        tier: "Budget Direct Carriers",
        badgeLabel: "Value PKR Fares",
        badgeTone: "outline",
        carriers:
          "Airblue (PA), Fly Jinnah (9P), Flynas (XY), flyadeal (F3), SalamAir (OV)",
        checkedBaggage: "20–30 kg checked",
        cabinBaggage: "5–7 kg cabin",
        mealsAndZamzam:
          "Value PKR fares with optional snacks; 5L Zamzam carriage depends on carrier and GACA seasonal rules and is often excluded on point-to-point budget fares.",
        pnrRule: "Fixed group PNR dates (locked outbound/return)",
      },
    ]
  }

  if (region === "gulf") {
    return [
      {
        tier: "Full-Service Flag Carriers",
        badgeLabel: "Hot Meals & Full Baggage",
        badgeTone: "success",
        carriers:
          "Saudia (SV), PIA (PK), AirSial (PF), Emirates (EK), Qatar Airways (QR), Gulf Air (GF), Oman Air (WY)",
        checkedBaggage: "30 kg or 2×23 kg checked",
        cabinBaggage: "7 kg cabin",
        mealsAndZamzam:
          "Hot meals included; Saudi 5L Zamzam allowance applies only on eligible Umrah/Saudi return sectors, not standalone Gulf flights.",
        pnrRule: "Fixed group PNR dates",
      },
      {
        tier: "Budget Direct Carriers",
        badgeLabel: "Value PKR Fares",
        badgeTone: "outline",
        carriers:
          "Airblue (PA), Fly Jinnah (9P), Air Arabia (G9), Flydubai (FZ)",
        checkedBaggage: "20–30 kg checked",
        cabinBaggage: "7 kg cabin",
        mealsAndZamzam:
          "Value PKR fares with optional buy-on-board snacks; standalone Gulf sectors do not include Saudi 5L Zamzam entitlements.",
        pnrRule: "Fixed group PNR dates (locked departure & return)",
      },
    ]
  }

  return [
    {
      tier: "Full-Service Flag Carriers",
      badgeLabel: "Hot Meals Included",
      badgeTone: "success",
      carriers:
        "PIA (PK), Saudia (SV), Riyadh Air (RX), AirSial (PF), Gulf Air (GF), Oman Air (WY) & full-service carriers",
      checkedBaggage: "30 kg or 2×23 kg checked",
      cabinBaggage: "7 kg cabin",
      mealsAndZamzam:
        "Hot meals included; 5L Zamzam applies solely on eligible Umrah and Saudi return sectors.",
      pnrRule: "Fixed group PNR dates",
    },
    {
      tier: "Budget & Value Carriers",
      badgeLabel: "Value PKR Fares",
      badgeTone: "outline",
      carriers: "Airblue (PA), Fly Jinnah (9P), Flynas (XY) & value partners",
      checkedBaggage: "20–30 kg checked",
      cabinBaggage: "7 kg cabin",
      mealsAndZamzam:
        "Value PKR fares with optional meals depending on sector.",
      pnrRule: "Fixed group PNR dates",
    },
  ]
}

function buildBaggageZamzamFaq(corridor: {
  originCityName: string
  originCode: string
  destCityName: string
  destCode: string
}): { question: string; answer: string } {
  const region = resolveCorridorRegionKind(corridor.destCode)

  if (region === "saudi") {
    return {
      question: `What checked baggage and 5L Zamzam allowance applies on ${corridor.originCityName} (${corridor.originCode}) to ${corridor.destCityName} (${corridor.destCode}) flights?`,
      answer: `Full-service flag carriers including Saudia (SV), PIA (PK), and AirSial (PF) typically provide 30 kg or 2×23 kg checked baggage plus 7 kg hand carry, hot meals, and a standard 5-liter sealed Zamzam allowance on eligible Umrah or Saudi return tickets (subject to airline and GACA seasonal rules). Budget direct carriers such as Airblue (PA), Fly Jinnah (9P), and Flynas (XY) typically offer 20–30 kg checked baggage plus 7 kg hand carry at value PKR fares on fixed group PNR dates.`,
    }
  }

  if (region === "gulf") {
    return {
      question: `What checked baggage applies on ${corridor.originCityName} (${corridor.originCode}) to ${corridor.destCityName} (${corridor.destCode}) flights, and is 5L Zamzam included?`,
      answer: `On Gulf corridors (DXB, SHJ, AUH, DOH, MCT), budget direct carriers such as Airblue (PA), Fly Jinnah (9P), and Flynas (XY) typically include 20–30 kg checked baggage plus 7 kg hand carry, whereas full-service flag carriers like PIA (PK), AirSial (PF), and Saudia (SV) typically provide 30 kg or 2×23 kg checked baggage plus 7 kg hand carry and hot meals. Standard 5-liter sealed Zamzam allowances apply only on eligible Umrah or Saudi return tickets (subject to airline and GACA seasonal rules), not standalone Gulf sector tickets.`,
    }
  }

  return {
    question: `What checked baggage allowance applies on ${corridor.originCityName} (${corridor.originCode}) to ${corridor.destCityName} (${corridor.destCode}) flights, and does 5L Zamzam apply?`,
    answer: `Full-service flag carriers typically include 30 kg or 2×23 kg checked baggage plus 7 kg hand carry and hot meals on fixed group PNR dates, while budget direct carriers typically include 20–30 kg checked baggage plus 7 kg hand carry. Standard 5-liter sealed Zamzam allowances apply solely to eligible Umrah and Saudi return tickets (subject to airline and GACA seasonal rules), not ${corridor.destCode} sectors.`,
  }
}

export default async function GroupTicketCorridorPage({
  params,
}: GroupTicketCorridorPageProps) {
  const { route } = await params
  const [corridorData, company] = await Promise.all([
    getTicketCorridorPageData(route),
    getCachedCompanyInfo(),
  ])

  if (!corridorData) {
    notFound()
  }

  if ((route ?? "").trim() !== corridorData.corridor.routeSlug) {
    permanentRedirect(`/group-tickets/${corridorData.corridor.routeSlug}`)
  }

  const {
    corridor,
    stats,
    tickets,
    priceByDate,
    priceByAirline,
    relatedFromOrigin,
    relatedToDestination,
  } = corridorData

  const corridorUrl = `${CANONICAL_ORIGIN}/group-tickets/${corridor.routeSlug}`
  const originGateway = resolveAnyPakistanGatewayCity(corridor.originCode)
  const originUmrahHref = originGateway
    ? `/umrah-packages/from-${originGateway.slug}`
    : "/umrah-packages"

  const lowestRateLabel =
    stats.lowestAdultPkr !== null
      ? formatPkr(stats.lowestAdultPkr)
      : "On Request"

  const carrierRows = buildCorridorCarrierRows(corridor.destCode)
  const isSaudiCorridor =
    resolveCorridorRegionKind(corridor.destCode) === "saudi"

  const seenQuickSlugs = new Set<string>()
  const quickCorridors: GroupTicketQuickCorridorLink[] = []
  for (const rel of [...relatedFromOrigin, ...relatedToDestination]) {
    if (seenQuickSlugs.has(rel.routeSlug)) continue
    seenQuickSlugs.add(rel.routeSlug)
    quickCorridors.push({
      routeSlug: rel.routeSlug,
      originCode: rel.originCode,
      destCode: rel.destCode,
      originCityName: rel.originCityName,
      destCityName: rel.destCityName,
      lowestAdultPkr: rel.lowestAdultPkr,
    })
    if (quickCorridors.length >= 5) break
  }

  const primaryPhoneDisplay = formatPkPhoneDisplay(company.primaryWhatsapp)
  const primaryTelHref = toTelHref(company.primaryWhatsapp)
  const corridorWaHref = toWaMeUrl(
    company.primaryWhatsapp,
    `Assalam o Alaikum, I would like to inquire about ${corridor.originCityName} (${corridor.originCode}) to ${corridor.destCityName} (${corridor.destCode}) group flight seats.`
  )

  const corridorFaqs = [
    {
      question: `What is the lowest ${corridor.originCityName} (${corridor.originCode}) to ${corridor.destCityName} (${corridor.destCode}) group ticket fare right now?`,
      answer:
        stats.lowestAdultPkr !== null
          ? `Confirmed adult group fares on ${corridor.originCityName} to ${corridor.destCityName} (${corridor.originCode} to ${corridor.destCode}) currently start from ${formatPkr(stats.lowestAdultPkr)} across ${stats.flightBlocksCount} active flight blocks.`
          : `Fares on ${corridor.originCityName} to ${corridor.destCityName} (${corridor.originCode} to ${corridor.destCode}) are confirmed live on request via our Lahore ticketing desk based on travel date.`,
    },
    {
      question: `Which airlines operate ${corridor.originCode} to ${corridor.destCode} group blocks?`,
      answer:
        priceByAirline.length > 0
          ? `Active ${corridor.originCityName} to ${corridor.destCityName} departures include ${priceByAirline.map((a) => (a.airlineIata ? `${a.airlineName} (${a.airlineIata})` : a.airlineName)).join(", ")} with verified baggage allowances listed on each flight card.`
          : `Carrier availability for ${corridor.originCode} to ${corridor.destCode} rotates seasonally across Saudia, PIA, Airblue, SereneAir, and Gulf airlines.`,
    },
    buildBaggageZamzamFaq(corridor),
    {
      question: `How are child and infant tickets priced on ${corridor.originCode} to ${corridor.destCode}?`,
      answer:
        "Children (2 to 11 years) occupy an individual aircraft seat subtracted from live seat counts alongside adults. Infants under 2 years travel on an adult lap with zero seat allocation and a discounted infant tariff in PKR.",
    },
    {
      question: `Can I pair ${corridor.originCityName} to ${corridor.destCityName} flights with a Land-Only Umrah package or e-visa?`,
      answer:
        "Yes. You can reserve confirmed seats on this corridor online and pair them with our Land-Only Umrah hotel packages or standalone 5-pillar Custom Umrah Builder from Lahore.",
    },
  ]

  const insightTabs: CorridorInsightTabItem[] = [
    ...(priceByAirline.length > 0
      ? [
          {
            id: "by-airline",
            label: "Fares by Airline",
            badge: String(priceByAirline.length),
            content: (
              <div className="overflow-hidden rounded-2xl border border-border bg-card">
                <ResponsiveDataTable
                  caption={`Airline price comparison for ${corridor.originCityName} to ${corridor.destCityName}`}
                >
                  <ResponsiveTableHeader className="bg-secondary/40">
                    <ResponsiveTableRow className="border-border hover:bg-secondary/40">
                      <ResponsiveTableHead className="md:py-3">
                        Airline
                      </ResponsiveTableHead>
                      <ResponsiveTableHead className="md:px-3 md:py-3">
                        Typical Baggage
                      </ResponsiveTableHead>
                      <ResponsiveTableHead
                        align="right"
                        className="md:px-3 md:py-3"
                      >
                        Active Blocks
                      </ResponsiveTableHead>
                      <ResponsiveTableHead align="right" className="md:py-3">
                        Lowest Adult PKR
                      </ResponsiveTableHead>
                    </ResponsiveTableRow>
                  </ResponsiveTableHeader>
                  <ResponsiveTableBody>
                    {priceByAirline.map((row) => {
                      const { shortName, displayLabel } = formatAirlineWithIata(
                        row.airlineName,
                        row.airlineIata
                      )
                      return (
                        <ResponsiveTableRow
                          key={`${row.airlineName}-${row.airlineIata ?? ""}`}
                          className="border-border hover:bg-secondary/40"
                        >
                          <ResponsiveDataCell isRowHeader>
                            <div className="flex items-center gap-2.5">
                              <AirlineLogo
                                iataCode={row.airlineIata}
                                airlineName={shortName}
                                size="xs"
                              />
                              <span>{displayLabel}</span>
                            </div>
                          </ResponsiveDataCell>
                          <ResponsiveDataCell
                            label="Typical Baggage"
                            mobileLayout="inline"
                            className="md:px-3 md:py-3"
                            valueClassName="text-xs text-muted-foreground"
                          >
                            {formatCorridorBaggageText(row.baggageSummary)}
                          </ResponsiveDataCell>
                          <ResponsiveDataCell
                            label="Active Blocks"
                            mobileLayout="inline"
                            align="right"
                            className="md:px-3 md:py-3"
                            valueClassName="font-mono text-xs tabular-nums"
                          >
                            {row.flightsCount}
                          </ResponsiveDataCell>
                          <ResponsiveDataCell
                            label="Lowest Adult PKR"
                            mobileLayout="inline"
                            align="right"
                            className="md:py-3"
                            valueClassName="font-mono text-xs font-bold text-primary tabular-nums"
                          >
                            {row.lowestAdultPkr > 0
                              ? formatPkr(row.lowestAdultPkr)
                              : "On Request"}
                          </ResponsiveDataCell>
                        </ResponsiveTableRow>
                      )
                    })}
                  </ResponsiveTableBody>
                </ResponsiveDataTable>
              </div>
            ),
          },
        ]
      : []),
    ...(priceByDate.length > 0
      ? [
          {
            id: "by-date",
            label: "Fares by Date",
            badge: String(priceByDate.length),
            content: (
              <div className="overflow-hidden rounded-2xl border border-border bg-card">
                <ResponsiveDataTable
                  caption={`Ticket price by departure date for ${corridor.originCode} to ${corridor.destCode}`}
                >
                  <ResponsiveTableHeader className="bg-secondary/40">
                    <ResponsiveTableRow className="border-border hover:bg-secondary/40">
                      <ResponsiveTableHead className="md:py-3">
                        Departure Date
                      </ResponsiveTableHead>
                      <ResponsiveTableHead
                        align="right"
                        className="md:px-3 md:py-3"
                      >
                        Blocks
                      </ResponsiveTableHead>
                      <ResponsiveTableHead
                        align="right"
                        className="md:px-3 md:py-3"
                      >
                        Open Seats
                      </ResponsiveTableHead>
                      <ResponsiveTableHead align="right" className="md:py-3">
                        Lowest Adult PKR
                      </ResponsiveTableHead>
                    </ResponsiveTableRow>
                  </ResponsiveTableHeader>
                  <ResponsiveTableBody
                    initialRows={8}
                    mobileItemLabel="departure dates"
                  >
                    {priceByDate.map((row) => (
                      <ResponsiveTableRow
                        key={row.date}
                        className="border-border hover:bg-secondary/40"
                      >
                        <ResponsiveDataCell
                          isRowHeader
                          className="tabular-nums"
                        >
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <span className="font-mono whitespace-nowrap">
                              {formatIsoDateLabel(row.date)}
                            </span>
                            {row.isCheapest ? (
                              <Badge className="bg-status-success-bg text-status-success">
                                Best Fare
                              </Badge>
                            ) : null}
                          </span>
                        </ResponsiveDataCell>
                        <ResponsiveDataCell
                          label="Blocks"
                          mobileLayout="inline"
                          align="right"
                          className="md:px-3 md:py-3"
                          valueClassName="font-mono text-xs tabular-nums"
                        >
                          {row.flightsCount}
                        </ResponsiveDataCell>
                        <ResponsiveDataCell
                          label="Open Seats"
                          mobileLayout="inline"
                          align="right"
                          className="md:px-3 md:py-3"
                          valueClassName="font-mono text-xs tabular-nums"
                        >
                          {row.seatsCount}
                        </ResponsiveDataCell>
                        <ResponsiveDataCell
                          label="Lowest Adult PKR"
                          mobileLayout="inline"
                          align="right"
                          className="md:py-3"
                          valueClassName="font-mono text-xs font-bold text-primary tabular-nums"
                        >
                          {row.lowestAdultPkr > 0
                            ? formatPkr(row.lowestAdultPkr)
                            : "On Request"}
                        </ResponsiveDataCell>
                      </ResponsiveTableRow>
                    ))}
                  </ResponsiveTableBody>
                </ResponsiveDataTable>
              </div>
            ),
          },
        ]
      : []),
    {
      id: "baggage-rules",
      label: isSaudiCorridor ? "Baggage & 5L Zamzam" : "Baggage & PNR Rules",
      content: (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <ResponsiveDataTable
            className="md:min-w-[680px]"
            caption={`Carrier baggage, meals, 5L Zamzam, and fixed group PNR rules for ${corridor.originCode} to ${corridor.destCode}`}
          >
            <ResponsiveTableHeader className="bg-secondary/40">
              <ResponsiveTableRow className="border-border hover:bg-secondary/40">
                <ResponsiveTableHead className="md:py-3">
                  Carrier Tier
                </ResponsiveTableHead>
                <ResponsiveTableHead className="md:px-3 md:py-3">
                  Airlines
                </ResponsiveTableHead>
                <ResponsiveTableHead className="md:px-3 md:py-3">
                  Allowance
                </ResponsiveTableHead>
                <ResponsiveTableHead className="md:px-3 md:py-3">
                  Meals &amp; Zamzam
                </ResponsiveTableHead>
                <ResponsiveTableHead className="md:py-3">
                  Group PNR Rule
                </ResponsiveTableHead>
              </ResponsiveTableRow>
            </ResponsiveTableHeader>
            <ResponsiveTableBody>
              {carrierRows.map((row) => (
                <ResponsiveTableRow
                  key={row.tier}
                  className="border-border hover:bg-secondary/40"
                >
                  <ResponsiveDataCell isRowHeader>
                    <div className="flex flex-col items-start gap-1">
                      <span className="text-xs font-bold text-primary sm:text-sm">
                        {row.tier}
                      </span>
                      {row.badgeTone === "success" ? (
                        <Badge className="h-auto bg-status-success-bg px-2 py-0.5 text-xs font-semibold text-status-success">
                          {row.badgeLabel}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="h-auto border-gold-border bg-background px-2 py-0.5 text-xs font-semibold text-gold-text"
                        >
                          {row.badgeLabel}
                        </Badge>
                      )}
                    </div>
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Airlines"
                    mobileLayout="stacked"
                    className="md:px-3"
                    valueClassName="text-xs font-semibold text-foreground"
                  >
                    {row.carriers}
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Allowance"
                    mobileLayout="stacked"
                    className="md:px-3"
                    valueClassName="font-mono text-xs tabular-nums"
                  >
                    <span className="block font-bold text-primary">
                      {row.checkedBaggage}
                    </span>
                    <span className="block text-muted-foreground">
                      + {row.cabinBaggage}
                    </span>
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Meals & Zamzam"
                    mobileLayout="stacked"
                    className="md:px-3"
                    valueClassName="text-xs leading-relaxed text-muted-foreground"
                  >
                    {row.mealsAndZamzam}
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Group PNR Rule"
                    mobileLayout="stacked"
                    valueClassName="font-mono text-xs text-muted-foreground tabular-nums"
                  >
                    {row.pnrRule}
                  </ResponsiveDataCell>
                </ResponsiveTableRow>
              ))}
            </ResponsiveTableBody>
          </ResponsiveDataTable>
        </div>
      ),
    },
  ]

  const baseTicketSchemas = buildGroupTicketsHubJsonLd(tickets, company)
  const scopedTicketSchemas = baseTicketSchemas.map((schemaObj, idx) => {
    if (idx === 0) {
      return {
        ...schemaObj,
        "@id": `${corridorUrl}#collection`,
        url: corridorUrl,
        name: `${corridor.originCityName} to ${corridor.destCityName} Group Air Tickets (${corridor.originCode} to ${corridor.destCode})`,
        description: `Confirmed ${corridor.originCityName} (${corridor.originAirportName}) to ${corridor.destCityName} (${corridor.destAirportName}) group airline seat blocks in PKR.`,
        isPartOf: { "@id": WEBSITE_JSONLD_ID },
        mainEntity: { "@id": `${corridorUrl}#itemlist` },
      }
    }
    return {
      ...schemaObj,
      "@id": `${corridorUrl}#itemlist`,
      name: `${corridor.originCode} to ${corridor.destCode} Confirmed Flight Blocks in PKR`,
      url: corridorUrl,
    }
  })

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { label: "Home", href: "/" },
    { label: "Group Air Tickets", href: "/group-tickets" },
    {
      label: `${corridor.originCityName} to ${corridor.destCityName}`,
      href: `/group-tickets/${corridor.routeSlug}`,
    },
  ])
  const faqJsonLd = buildFaqPageJsonLd(corridorFaqs)

  const jsonLdGraphs: Record<string, unknown>[] = [
    ...scopedTicketSchemas,
    breadcrumbJsonLd,
    ...(faqJsonLd ? [faqJsonLd] : []),
  ]

  return (
    <div className="min-h-screen bg-background">
      <JsonLd data={jsonLdGraphs} />

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <PublicPageHeader
          container="inline"
          topSlot={
            <Link
              href="/group-tickets"
              className="inline-flex min-h-8 w-fit items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
            >
              <ArrowLeft
                className="size-3.5 text-gold-text"
                aria-hidden="true"
              />
              <span>All Group Air Tickets</span>
            </Link>
          }
          title={`${corridor.originCityName} to ${corridor.destCityName} Flights (${corridor.originCode} to ${corridor.destCode})`}
          description={`Confirmed group airfare blocks from ${corridor.originAirportName} to ${corridor.destAirportName} in PKR.`}
          arabicText={BRAND_ARABIC_NAME}
        />

        {/* Filtered Route Flight Explorer (Sticky Left Filter Rail + Flight Cards Feed) */}
        <div id="route-flights-explorer">
          <GroupTicketsExplorer
            tickets={tickets}
            agencyWhatsapp={company.primaryWhatsapp}
            lockedOrigin={corridor.originCode}
            lockedDestination={corridor.destCode}
            quickCorridors={quickCorridors}
          />
        </div>

        {/* Compact 3-Tab Route Fare & Baggage Breakdown (100% SSR-Mounted for Google Featured Snippets) */}
        <HaramainSectionReveal>
          <section
            aria-labelledby="corridor-fare-intel-heading"
            className="flex flex-col gap-4 border-t border-border/70 pt-8"
          >
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div className="flex flex-col gap-1">
                <h2
                  id="corridor-fare-intel-heading"
                  className="font-heading text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
                >
                  {corridor.originCityName} ({corridor.originCode}) to{" "}
                  {corridor.destCityName} ({corridor.destCode}) Fare &amp;
                  Baggage Summary
                </h2>
                <p className="text-xs text-muted-foreground sm:text-sm">
                  Published adult group fares, carrier baggage limits, and fixed
                  PNR rules on this route.
                </p>
              </div>

              <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <div className="flex items-baseline gap-1.5">
                  <dt className="text-muted-foreground">From</dt>
                  <dd className="font-mono font-bold text-primary tabular-nums">
                    {lowestRateLabel}
                  </dd>
                </div>
                <div className="flex items-baseline gap-1.5 border-l border-border pl-4">
                  <dt className="text-muted-foreground">Blocks</dt>
                  <dd className="font-mono font-semibold text-foreground tabular-nums">
                    {stats.flightBlocksCount}
                  </dd>
                </div>
                <div className="flex items-baseline gap-1.5 border-l border-border pl-4">
                  <dt className="text-muted-foreground">Open seats</dt>
                  <dd className="font-mono font-semibold text-foreground tabular-nums">
                    {stats.totalOpenSeats}
                  </dd>
                </div>
                <div className="flex items-baseline gap-1.5 border-l border-border pl-4">
                  <dt className="text-muted-foreground">Airlines</dt>
                  <dd className="font-mono font-semibold text-foreground tabular-nums">
                    {stats.airlinesCount}
                  </dd>
                </div>
              </dl>
            </div>

            <CorridorInsightsTabs
              ariaLabel={`${corridor.originCode} to ${corridor.destCode} fare and baggage tables`}
              tabs={insightTabs}
              defaultTabId={insightTabs[0]?.id}
            />
          </section>
        </HaramainSectionReveal>

        {/* Corridor FAQs (1:1 DOM Parity with FAQPage JSON-LD) */}
        <section
          aria-labelledby="corridor-faq-heading"
          className="border-t border-border/70 pt-8"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-24 lg:col-span-4">
              <h2
                id="corridor-faq-heading"
                className="font-heading text-2xl font-bold tracking-[-0.02em] text-primary"
              >
                {corridor.originCityName} to {corridor.destCityName} Flight FAQs
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Need live {corridor.originCode} to {corridor.destCode} seat
                holds, baggage verification, or Umrah e-visa pairing? Speak with
                our Askari 10, Lahore Cantt ticketing desk.
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={primaryTelHref}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs font-semibold text-primary tabular-nums transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                >
                  <Phone
                    className="size-3.5 text-gold-text"
                    aria-hidden="true"
                  />
                  <span>{primaryPhoneDisplay}</span>
                </a>

                <a
                  href={corridorWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-wa-surface="group_ticket_corridor_faq"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
                >
                  <MessageCircle className="size-3.5" aria-hidden="true" />
                  <span>WhatsApp Desk</span>
                </a>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-8">
              <FaqAccordionClient
                faqs={corridorFaqs.map((item, idx) => ({
                  id: `${corridor.routeSlug}-faq-${idx}`,
                  question: item.question,
                  answer: item.answer,
                }))}
              />
            </div>
          </div>
        </section>

        {/* Cross-Route Internal Link Pills */}
        <section aria-labelledby="related-corridors-heading">
          <div className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6 sm:p-8">
            <h2
              id="related-corridors-heading"
              className="text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
            >
              Related Routes &amp; Departure Gateways
            </h2>

            <nav
              aria-label="Related flight corridors and Umrah gateways"
              className="flex flex-wrap gap-2.5"
            >
              <Link
                href={originUmrahHref}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-1.5 text-xs font-bold text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
              >
                <span>Umrah Packages from {corridor.originCityName}</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>

              <Link
                href="/group-tickets"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
              >
                <span>All Group Air Corridors</span>
              </Link>

              {relatedFromOrigin.map((rel) => (
                <Link
                  key={rel.routeSlug}
                  href={`/group-tickets/${rel.routeSlug}`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:bg-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                >
                  <span>
                    {rel.originCityName} to {rel.destCityName} (
                    {formatPkr(rel.lowestAdultPkr)})
                  </span>
                </Link>
              ))}

              {relatedToDestination.map((rel) => (
                <Link
                  key={rel.routeSlug}
                  href={`/group-tickets/${rel.routeSlug}`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:bg-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                >
                  <span>
                    {rel.originCityName} to {rel.destCityName} (
                    {formatPkr(rel.lowestAdultPkr)})
                  </span>
                </Link>
              ))}
            </nav>
          </div>
        </section>
      </div>
    </div>
  )
}
