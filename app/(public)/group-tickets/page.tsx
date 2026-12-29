import type { Metadata } from "next"
import Link from "next/link"
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Luggage,
  ShieldCheck,
} from "lucide-react"
import { HaramainSectionReveal } from "@/components/motion"
import { GroupTicketsExplorer } from "@/components/public/group-tickets-explorer"
import { PublicPageHeader } from "@/components/public/public-page-header"
import { formatPkr } from "@/components/public/public-utils"
import { BRAND_ARABIC_NAME } from "@/lib/constants/brand"
import {
  deriveGroupTicketDisplay,
  sortGroupTickets,
} from "@/lib/domain/group-ticket-display"
import { getPopularPublicTicketCorridors } from "@/lib/seo/corridor-queries"
import {
  buildBreadcrumbJsonLd,
  buildGroupTicketsHubJsonLd,
  JsonLd,
} from "@/lib/seo/json-ld"
import { buildPublicMetadata } from "@/lib/seo/metadata"
import {
  getCachedCompanyInfo,
  getPublicGroupTickets,
  type PublicGroupTicketDto,
} from "@/lib/seo/public-queries"

const INITIAL_SSR_TICKET_SEED_LIMIT = 64

function selectInitialSsrGroupTickets(
  allTickets: ReadonlyArray<PublicGroupTicketDto>
): PublicGroupTicketDto[] {
  if (allTickets.length <= INITIAL_SSR_TICKET_SEED_LIMIT) {
    return [...allTickets]
  }

  const defaultParty = { adults: 1, children: 0, infants: 0 }
  const derived = allTickets.map((t) =>
    deriveGroupTicketDisplay(t, defaultParty)
  )
  const bestReturn = sortGroupTickets(
    derived.filter((d) => d.eligible && d.ticket.isRoundTrip),
    "best_value"
  )
  const bestOneWay = sortGroupTickets(
    derived.filter((d) => d.eligible && !d.ticket.isRoundTrip),
    "best_value"
  )

  const pickedIds = new Set<string>()
  const picked: PublicGroupTicketDto[] = []
  const addTicket = (t: PublicGroupTicketDto) => {
    if (pickedIds.has(t.id)) return
    pickedIds.add(t.id)
    picked.push(t)
  }

  // 1. Always preserve the exact initial 24 best-value Return cards so SSR Page 1 matches 1:1
  for (const item of bestReturn.slice(0, 24)) {
    addTicket(item.ticket)
  }
  // 2. Include featured blocks (up to 12)
  for (const t of allTickets) {
    if (picked.length >= 36) break
    if (t.isFeatured) addTicket(t)
  }
  // 3. Include top 12 best-value One-way blocks
  for (const item of bestOneWay.slice(0, 12)) {
    if (picked.length >= 48) break
    addTicket(item.ticket)
  }
  // 4. Ensure every active origin/destination airport pair has a representative for dropdowns
  const seenRoutes = new Set<string>(
    picked.map((t) => `${t.originCode}:${t.destinationCode}`)
  )
  for (const item of [...bestReturn, ...bestOneWay]) {
    if (picked.length >= INITIAL_SSR_TICKET_SEED_LIMIT) break
    const routeKey = `${item.originCode}:${item.destinationCode}`
    if (!seenRoutes.has(routeKey)) {
      seenRoutes.add(routeKey)
      addTicket(item.ticket)
    }
  }
  for (const item of bestReturn) {
    if (picked.length >= INITIAL_SSR_TICKET_SEED_LIMIT) break
    addTicket(item.ticket)
  }

  return picked
}

export const revalidate = 1800

export const metadata: Metadata = buildPublicMetadata({
  path: "/group-tickets",
  title: "Confirmed Group Air Tickets Pakistan | Al Ramlah Travels",
  description:
    "Book confirmed group air tickets from Lahore, Karachi, and Islamabad to Saudi Arabia, UAE, Gulf, and UK in PKR with live seat availability and baggage.",
})

export default async function GroupTicketsHubPage() {
  const [tickets, popularCorridors, company] = await Promise.all([
    getPublicGroupTickets(),
    getPopularPublicTicketCorridors(36),
    getCachedCompanyInfo(),
  ])

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { label: "Home", href: "/" },
    { label: "Group Air Tickets", href: "/group-tickets" },
  ])

  const compactTickets = tickets.map((ticket) => ({
    ...ticket,
    departureCity: null,
  }))
  const initialSsrTickets = selectInitialSsrGroupTickets(compactTickets)
  const deferFullCatalog = compactTickets.length > initialSsrTickets.length

  const initialCorridors = popularCorridors.slice(0, 4)
  const extraCorridors = popularCorridors.slice(4)

  const renderCorridorCard = (corridor: (typeof popularCorridors)[number]) => (
    <Link
      key={corridor.routeSlug}
      href={`/group-tickets/${corridor.routeSlug}`}
      className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-primary">
          <span>{corridor.originCityName}</span>
          <ArrowRight
            className="size-3.5 shrink-0 text-gold-text"
            aria-hidden="true"
          />
          <span>{corridor.destCityName}</span>
        </span>
        <span className="text-xs text-muted-foreground">
          {corridor.originCode} to {corridor.destCode}
        </span>
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <span className="text-sm font-bold text-primary tabular-nums">
          {formatPkr(corridor.lowestAdultPkr)}
        </span>
        <span className="text-xs text-muted-foreground">per adult</span>
      </div>
    </Link>
  )

  return (
    <div className="min-h-screen bg-background">
      <JsonLd data={buildGroupTicketsHubJsonLd(tickets, company)} />
      <JsonLd data={breadcrumbJsonLd} />

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-4 sm:gap-7 sm:px-6 sm:py-8 lg:px-8">
        <PublicPageHeader
          container="inline"
          title="Group Air Tickets"
          description="Live group PKR airfares from Pakistan to KSA, UAE, and UK."
          arabicText={BRAND_ARABIC_NAME}
        />

        <GroupTicketsExplorer
          tickets={initialSsrTickets}
          deferFullCatalog={deferFullCatalog}
          agencyWhatsapp={company.primaryWhatsapp}
        />

        {/* Popular Route Corridors Quick Strip (Relocated below live inventory with disclosure) */}
        {popularCorridors.length > 0 ? (
          <section
            aria-labelledby="popular-ticket-corridors-heading"
            className="mt-8 flex flex-col gap-3 border-t border-border pt-6"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2
                id="popular-ticket-corridors-heading"
                className="text-lg font-bold tracking-[-0.02em] text-foreground sm:text-xl"
              >
                Popular Flight Corridors from Pakistan
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {initialCorridors.map(renderCorridorCard)}
            </div>

            {extraCorridors.length > 0 ? (
              <details className="group rounded-2xl border border-border bg-card/70 px-4 py-2">
                <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-2 text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                  <span>Show all {popularCorridors.length} corridors</span>
                  <ChevronDown
                    className="size-3.5 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </summary>
                <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-4">
                  {extraCorridors.map(renderCorridorCard)}
                </div>
              </details>
            ) : null}
          </section>
        ) : null}

        {/* Ticketing Rules, Baggage Policy & Cross-Hub Navigation */}
        <HaramainSectionReveal>
          <section
            aria-labelledby="ticketing-rules-heading"
            className="flex flex-col gap-6 rounded-2xl border border-border bg-card p-6 sm:p-8"
          >
            <div className="flex items-center gap-2.5 border-b border-border pb-4">
              <ShieldCheck
                className="size-5 shrink-0 text-gold-text"
                aria-hidden="true"
              />
              <h2
                id="ticketing-rules-heading"
                className="font-heading text-xl font-bold tracking-[-0.02em] text-foreground sm:text-2xl"
              >
                Group Air Ticketing Rules, Baggage &amp; Passport Guidance
              </h2>
            </div>

            <ul className="grid grid-cols-1 gap-5 text-xs leading-relaxed text-muted-foreground sm:text-sm md:grid-cols-2 md:gap-x-8 md:gap-y-6">
              <li className="flex items-start gap-3 border-b border-border pb-5">
                <CheckCircle2
                  className="mt-0.5 size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  <strong className="text-foreground">
                    Live Seat Allocation &amp; PNR Issuance:
                  </strong>{" "}
                  Group seats are allocated on a first-confirmed basis from
                  locked carrier inventories. Soft online holds reserve your
                  seat count until passport copies and deposit verification are
                  completed.
                </span>
              </li>
              <li className="flex items-start gap-3 border-b border-border pb-5">
                <Luggage
                  className="mt-0.5 size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  <strong className="text-foreground">
                    Infant (&lt;2 Years) 0-Seat Rule:
                  </strong>{" "}
                  Ticket seat counts subtract{" "}
                  <strong className="text-foreground">Adults + Children</strong>
                  . Infants under 24 months travel on an adult lap with a
                  dedicated infant fare and do not consume a passenger seat.
                </span>
              </li>
              <li className="flex items-start gap-3 border-b border-border pb-5 md:border-b-0 md:pb-0">
                <CheckCircle2
                  className="mt-0.5 size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  <strong className="text-foreground">
                    Umrah Ticket &amp; Visa Pairing:
                  </strong>{" "}
                  Need hotels and Saudi Umrah e-visa alongside your Umrah Return
                  flight? Combine any confirmed flight here with our Land-Only
                  Umrah packages or request a custom 5-pillar itinerary.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <CheckCircle2
                  className="mt-0.5 size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  <strong className="text-foreground">
                    Passport Name &amp; Validity Requirement:
                  </strong>{" "}
                  Ensure passport validity exceeds 6 months from travel date and
                  spelling matches machine-readable passport lines prior to
                  final group name-list ticketing.
                </span>
              </li>
            </ul>

            <nav
              aria-label="Related Umrah Packages and Visa Services"
              className="flex flex-wrap gap-2.5 border-t border-border pt-5"
            >
              <Link
                href="/umrah-packages"
                className="inline-flex min-h-9 items-center rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
              >
                All Group &amp; Land-Only Umrah Packages
              </Link>
              <Link
                href="/umrah-visa"
                className="inline-flex min-h-9 items-center rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
              >
                Saudi Umrah Visa PKR Rates
              </Link>
              <Link
                href="/umrah-packages/from-lahore"
                className="inline-flex min-h-9 items-center rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
              >
                Umrah from Lahore (LHE)
              </Link>
              <Link
                href="/umrah-packages/from-karachi"
                className="inline-flex min-h-9 items-center rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
              >
                Umrah from Karachi (KHI)
              </Link>
              <Link
                href="/umrah-packages/from-islamabad"
                className="inline-flex min-h-9 items-center rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
              >
                Umrah from Islamabad (ISB)
              </Link>
              <Link
                href="/hotels/makkah"
                className="inline-flex min-h-9 items-center rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
              >
                Makkah Haram Hotels
              </Link>
              <Link
                href="/custom-umrah"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-1.5 text-xs font-bold text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
              >
                <span>Custom Flight &amp; Visa Builder</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </nav>
          </section>
        </HaramainSectionReveal>
      </div>
    </div>
  )
}
