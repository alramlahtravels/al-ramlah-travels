import Link from "next/link"
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm"

import {
  V2PosterPdfStudioClient,
  type StudioAgencyBankStatus,
  type StudioSelectablePackage,
  type StudioSelectableQuote,
} from "@/components/admin/studio/v2-poster-pdf-studio-client"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { db } from "@/db"
import { airlines, departureCities } from "@/db/schema/catalog"
import {
  customerQuoteOptions,
  customerQuotes,
  customers,
  generatedDocuments,
} from "@/db/schema/crm-quotes"
import {
  umrahFlightGroups,
  umrahPackageOptions,
  umrahPackageStayLegs,
} from "@/db/schema/packages-v2"
import { agencySettings } from "@/db/schema/settings"
import { requireAdminPageSession } from "@/lib/auth-guard"
import type {
  GeneratedDocumentSummary,
  StudioAspectRatio,
  StudioDocumentRenderUrls,
  StudioRoomColumn,
  StudioTemplateKind,
} from "@/lib/studio/types"

export const metadata = {
  title: "Poster & Quotation PDF Studio | Al Ramlah Travels Admin",
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function getServerNowMs(): number {
  return Date.now()
}

function pickFirstString(
  raw: string | string[] | undefined
): string | undefined {
  if (typeof raw === "string") {
    const trimmed = raw.trim()
    return trimmed.length > 0 ? trimmed : undefined
  }
  if (Array.isArray(raw) && typeof raw[0] === "string") {
    const trimmed = raw[0].trim()
    return trimmed.length > 0 ? trimmed : undefined
  }
  return undefined
}

function parseOptionIds(raw: string | string[] | undefined): string[] {
  if (!raw) return []
  const chunks = Array.isArray(raw) ? raw : [raw]
  const seen = new Set<string>()
  for (const chunk of chunks) {
    for (const part of chunk.split(",")) {
      const id = part.trim()
      if (UUID_REGEX.test(id)) {
        seen.add(id)
      }
      if (seen.size >= 10) break
    }
    if (seen.size >= 10) break
  }
  return [...seen]
}

function normalizeInitialTemplate(
  rawTemplate: string | undefined,
  quoteId: string | undefined,
  optionIds: readonly string[]
): StudioTemplateKind {
  const lowered = rawTemplate?.trim().toLowerCase()
  if (lowered === "single_spotlight" || lowered === "single_spotlight_4k") {
    return "single_spotlight_4k"
  }
  if (lowered === "multi_package_sheet") {
    return "multi_package_sheet"
  }
  if (lowered === "quotation_pdf" || lowered === "luxury_quote_pdf") {
    return "luxury_quote_pdf"
  }
  if (quoteId) {
    return "luxury_quote_pdf"
  }
  if (optionIds.length > 1) {
    return "multi_package_sheet"
  }
  return "single_spotlight_4k"
}

function buildRenderUrls(
  docId: string,
  templateKind: StudioTemplateKind
): StudioDocumentRenderUrls {
  const encodedId = encodeURIComponent(docId)
  if (templateKind === "luxury_quote_pdf") {
    return {
      png: null,
      png4k: null,
      svg: null,
      html: `/api/admin/studio/render?docId=${encodedId}&format=html`,
    }
  }
  return {
    png: `/api/admin/studio/render?docId=${encodedId}&format=png&scale=1`,
    png4k: `/api/admin/studio/render?docId=${encodedId}&format=png&scale=3`,
    svg: `/api/admin/studio/render?docId=${encodedId}&format=svg`,
    html: `/api/admin/studio/render?docId=${encodedId}&format=html`,
  }
}

export default async function AdminPosterPdfStudioPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }

  const params = await searchParams
  const isSuperAdmin = session.user.role === "super_admin"
  const rawTemplate = pickFirstString(params.template)
  const rawQuoteId = pickFirstString(params.quoteId)
  const initialQuoteId =
    rawQuoteId && UUID_REGEX.test(rawQuoteId) ? rawQuoteId : undefined
  const initialOptionIds = parseOptionIds(params.optionIds)
  const initialTemplate = normalizeInitialTemplate(
    rawTemplate,
    initialQuoteId,
    initialOptionIds
  )
  const serverNowMs = getServerNowMs()

  // Strictly retail-only projections (`T-061`): never select net*, commission*, supplier*, margin*, or officialIban.
  const [rawPackageRows, rawQuoteRows, rawDocRows, settingsRow] =
    await Promise.all([
      db
        .select({
          id: umrahPackageOptions.id,
          optionCode: umrahPackageOptions.optionCode,
          title: umrahPackageOptions.title,
          tier: umrahPackageOptions.tier,
          totalMakkahNights: umrahPackageOptions.totalMakkahNights,
          totalMadinahNights: umrahPackageOptions.totalMadinahNights,
          hotelMealPlan: umrahPackageOptions.hotelMealPlan,
          includesVisa: umrahPackageOptions.includesVisa,
          includesTransport: umrahPackageOptions.includesTransport,
          includesZiyarat: umrahPackageOptions.includesZiyarat,
          giftedInclusions: umrahPackageOptions.giftedInclusions,
          sharingPkr: umrahPackageOptions.sharingPkr,
          quintPkr: umrahPackageOptions.quintPkr,
          quadPkr: umrahPackageOptions.quadPkr,
          triplePkr: umrahPackageOptions.triplePkr,
          doublePkr: umrahPackageOptions.doublePkr,
          cwbPkr: umrahPackageOptions.cwbPkr,
          infantPkr: umrahPackageOptions.infantPkr,
          leadPricePkr: umrahPackageOptions.leadPricePkr,
          promoDiscountPkr: umrahPackageOptions.promoDiscountPkr,
          promoEndsAt: umrahPackageOptions.promoEndsAt,
          batchCode: umrahFlightGroups.batchCode,
          packageMode: umrahFlightGroups.packageMode,
          departureCityCode: departureCities.airportCode,
          arrivalAirportCode: umrahFlightGroups.arrivalAirportCode,
          airlineName: airlines.name,
          airlineNameSnapshot: umrahFlightGroups.airlineNameSnapshot,
          departureDate: umrahFlightGroups.departureDate,
          returnDate: umrahFlightGroups.returnDate,
          durationDays: umrahFlightGroups.durationDays,
          outboundFlightNo: umrahFlightGroups.outboundFlightNo,
          outboundDepTime: umrahFlightGroups.outboundDepTime,
          outboundArrTime: umrahFlightGroups.outboundArrTime,
          returnFlightNo: umrahFlightGroups.returnFlightNo,
          returnDepTime: umrahFlightGroups.returnDepTime,
          returnArrTime: umrahFlightGroups.returnArrTime,
          isDirect: umrahFlightGroups.isDirect,
          baggageLabel: umrahFlightGroups.baggageLabel,
        })
        .from(umrahPackageOptions)
        .innerJoin(
          umrahFlightGroups,
          eq(umrahPackageOptions.flightGroupId, umrahFlightGroups.id)
        )
        .leftJoin(
          departureCities,
          eq(umrahFlightGroups.departureCityId, departureCities.id)
        )
        .leftJoin(airlines, eq(umrahFlightGroups.airlineId, airlines.id))
        .where(
          and(
            eq(umrahPackageOptions.isPublished, true),
            isNull(umrahPackageOptions.archivedAt)
          )
        )
        .orderBy(desc(umrahPackageOptions.updatedAt))
        .limit(120)
        .catch((err) => {
          console.error(
            "[inventory-studio-page] Failed loading package options:",
            err
          )
          return []
        }),
      db
        .select({
          id: customerQuotes.id,
          quoteCode: customerQuotes.quoteCode,
          title: customerQuotes.title,
          status: customerQuotes.status,
          adults: customerQuotes.adults,
          children: customerQuotes.children,
          childrenWithoutBed: customerQuotes.childrenWithoutBed,
          infants: customerQuotes.infants,
          validUntil: customerQuotes.validUntil,
          updatedAt: customerQuotes.updatedAt,
          approvedDiscountAt: customerQuotes.approvedDiscountAt,
          customerName: customers.fullName,
          customerCode: customers.customerCode,
        })
        .from(customerQuotes)
        .innerJoin(customers, eq(customerQuotes.customerId, customers.id))
        .orderBy(desc(customerQuotes.updatedAt))
        .limit(60)
        .catch((err) => {
          console.error(
            "[inventory-studio-page] Failed loading customer quotes:",
            err
          )
          return []
        }),
      db
        .select({
          id: generatedDocuments.id,
          docCode: generatedDocuments.docCode,
          templateKind: generatedDocuments.templateKind,
          aspectRatio: generatedDocuments.aspectRatio,
          customerId: generatedDocuments.customerId,
          customerQuoteId: generatedDocuments.customerQuoteId,
          selectedOptionIdsJson: generatedDocuments.selectedOptionIdsJson,
          selectedRoomColumnsJson: generatedDocuments.selectedRoomColumnsJson,
          validUntil: generatedDocuments.validUntil,
          createdAt: generatedDocuments.createdAt,
        })
        .from(generatedDocuments)
        .orderBy(desc(generatedDocuments.createdAt))
        .limit(30)
        .catch((err) => {
          console.error(
            "[inventory-studio-page] Failed loading generated documents:",
            err
          )
          return []
        }),
      db
        .select({
          ibanVerified: agencySettings.ibanVerified,
          bankName: agencySettings.bankName,
          accountTitle: agencySettings.accountTitle,
        })
        .from(agencySettings)
        .where(eq(agencySettings.id, "default"))
        .limit(1)
        .then((rows) => rows[0] ?? null)
        .catch((err) => {
          console.error(
            "[inventory-studio-page] Failed loading agency settings:",
            err
          )
          return null
        }),
    ])

  const packageIds = rawPackageRows.map((row) => row.id)
  const quoteIds = rawQuoteRows.map((row) => row.id)

  const [stayLegRows, quoteOptionRows] = await Promise.all([
    packageIds.length > 0
      ? db
          .select({
            packageOptionId: umrahPackageStayLegs.packageOptionId,
            legOrder: umrahPackageStayLegs.legOrder,
            city: umrahPackageStayLegs.city,
            hotelNameSnapshot: umrahPackageStayLegs.hotelNameSnapshot,
            starsSnapshot: umrahPackageStayLegs.starsSnapshot,
            distanceMetersSnapshot: umrahPackageStayLegs.distanceMetersSnapshot,
            isShuttle: umrahPackageStayLegs.isShuttle,
            propertyGuarantee: umrahPackageStayLegs.propertyGuarantee,
            nights: umrahPackageStayLegs.nights,
          })
          .from(umrahPackageStayLegs)
          .where(inArray(umrahPackageStayLegs.packageOptionId, packageIds))
          .orderBy(asc(umrahPackageStayLegs.legOrder))
          .catch((err) => {
            console.error(
              "[inventory-studio-page] Failed loading stay legs:",
              err
            )
            return []
          })
      : Promise.resolve([]),
    quoteIds.length > 0
      ? db
          .select({
            id: customerQuoteOptions.id,
            quoteId: customerQuoteOptions.quoteId,
            optionOrder: customerQuoteOptions.optionOrder,
            label: customerQuoteOptions.label,
            totalRetailPkr: customerQuoteOptions.totalRetailPkr,
            belowMinMargin: customerQuoteOptions.belowMinMargin,
          })
          .from(customerQuoteOptions)
          .where(inArray(customerQuoteOptions.quoteId, quoteIds))
          .orderBy(asc(customerQuoteOptions.optionOrder))
          .catch((err) => {
            console.error(
              "[inventory-studio-page] Failed loading quote options:",
              err
            )
            return []
          })
      : Promise.resolve([]),
  ])

  const legsByPackage = new Map<string, StudioSelectablePackage["stayLegs"][number][]>()
  for (const leg of stayLegRows) {
    const existing = legsByPackage.get(leg.packageOptionId) ?? []
    existing.push({
      legOrder: leg.legOrder,
      city: leg.city,
      hotelName: leg.hotelNameSnapshot,
      stars: leg.starsSnapshot,
      distanceMeters: leg.distanceMetersSnapshot,
      isShuttle: leg.isShuttle,
      propertyGuarantee: leg.propertyGuarantee,
      nights: leg.nights,
    })
    legsByPackage.set(leg.packageOptionId, existing)
  }

  const optionsByQuote = new Map<
    string,
    Array<{
      readonly id: string
      readonly label: string
      readonly totalRetailPkr: number
      readonly belowMinMargin: boolean
    }>
  >()
  for (const opt of quoteOptionRows) {
    const existing = optionsByQuote.get(opt.quoteId) ?? []
    existing.push({
      id: opt.id,
      label: opt.label,
      totalRetailPkr: opt.totalRetailPkr,
      belowMinMargin: opt.belowMinMargin,
    })
    optionsByQuote.set(opt.quoteId, existing)
  }

  const packages: StudioSelectablePackage[] = rawPackageRows.map((row) => ({
    id: row.id,
    optionCode: row.optionCode,
    title: row.title,
    tier: row.tier,
    totalMakkahNights: row.totalMakkahNights,
    totalMadinahNights: row.totalMadinahNights,
    hotelMealPlan: row.hotelMealPlan,
    includesVisa: row.includesVisa,
    includesTransport: row.includesTransport,
    includesZiyarat: row.includesZiyarat,
    giftedInclusions: Array.isArray(row.giftedInclusions)
      ? row.giftedInclusions
      : [],
    sharingPkr: row.sharingPkr,
    quintPkr: row.quintPkr,
    quadPkr: row.quadPkr,
    triplePkr: row.triplePkr,
    doublePkr: row.doublePkr,
    cwbPkr: row.cwbPkr,
    infantPkr: row.infantPkr,
    leadPricePkr: row.leadPricePkr,
    promoDiscountPkr: row.promoDiscountPkr,
    promoEndsAtIso: row.promoEndsAt ? row.promoEndsAt.toISOString() : null,
    flightGroup: {
      batchCode: row.batchCode,
      packageMode: row.packageMode,
      departureCityCode: row.departureCityCode,
      arrivalAirportCode: row.arrivalAirportCode,
      airlineName: row.airlineName ?? row.airlineNameSnapshot,
      departureDate: row.departureDate,
      returnDate: row.returnDate,
      durationDays: row.durationDays,
      outboundFlightNo: row.outboundFlightNo,
      outboundDepTime: row.outboundDepTime,
      outboundArrTime: row.outboundArrTime,
      returnFlightNo: row.returnFlightNo,
      returnDepTime: row.returnDepTime,
      returnArrTime: row.returnArrTime,
      isDirect: row.isDirect,
      baggageLabel: row.baggageLabel,
    },
    stayLegs: legsByPackage.get(row.id) ?? [],
  }))

  const quotes: StudioSelectableQuote[] = rawQuoteRows.map((quote) => {
    const opts = optionsByQuote.get(quote.id) ?? []
    const hasUnapprovedBelowFloor =
      !quote.approvedDiscountAt && opts.some((opt) => opt.belowMinMargin)
    return {
      id: quote.id,
      quoteCode: quote.quoteCode,
      title: quote.title,
      status: quote.status,
      customerName: quote.customerName,
      customerCode: quote.customerCode,
      adults: quote.adults,
      children: quote.children,
      childrenWithoutBed: quote.childrenWithoutBed,
      infants: quote.infants,
      validUntilIso: quote.validUntil ? quote.validUntil.toISOString() : null,
      updatedAtIso: quote.updatedAt.toISOString(),
      hasUnapprovedBelowFloor,
      options: opts,
    }
  })

  const initialDocuments: GeneratedDocumentSummary[] = rawDocRows.map((doc) => ({
    id: doc.id,
    docCode: doc.docCode,
    templateKind: doc.templateKind,
    aspectRatio: doc.aspectRatio as StudioAspectRatio,
    customerId: doc.customerId,
    customerQuoteId: doc.customerQuoteId,
    selectedOptionCount: Array.isArray(doc.selectedOptionIdsJson)
      ? doc.selectedOptionIdsJson.length
      : 0,
    selectedRoomColumns: Array.isArray(doc.selectedRoomColumnsJson)
      ? (doc.selectedRoomColumnsJson as StudioRoomColumn[])
      : [],
    validUntilIso: doc.validUntil ? doc.validUntil.toISOString() : null,
    createdAtIso: doc.createdAt.toISOString(),
    renderUrls: buildRenderUrls(doc.id, doc.templateKind),
  }))

  const agencyBank: StudioAgencyBankStatus = {
    ibanVerified: settingsRow?.ibanVerified === true,
    bankName: settingsRow?.bankName ?? null,
    accountTitle: settingsRow?.accountTitle ?? null,
  }

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/admin" />}>
              Admin
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/admin/inventory" />}>
              Inventory &amp; Rates
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Poster &amp; Quotation PDF Studio</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <V2PosterPdfStudioClient
        packages={packages}
        quotes={quotes}
        initialDocuments={initialDocuments}
        agencyBank={agencyBank}
        isSuperAdmin={isSuperAdmin}
        initialNowMs={serverNowMs}
        initialTemplate={initialTemplate}
        initialOptionIds={initialOptionIds}
        initialQuoteId={initialQuoteId}
      />
    </div>
  )
}
