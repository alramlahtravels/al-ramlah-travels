import { and, asc, eq, inArray, isNull } from "drizzle-orm"
import { NextResponse } from "next/server"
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
import { getAuthenticatedAdminOrNull } from "@/lib/auth-guard"
import {
  generateQrSvgString,
  rasterizePosterSvgToPng,
} from "@/lib/studio/rasterizer"
import {
  assertNoWholesaleFieldsInStudioSnapshot,
  buildStudioBrandContact,
  mapRetailOptionToCardInput,
  mapRetailQuoteToPdfInput,
  renderMultiPackageSheetHtml,
  renderMultiPackageSheetSvg,
  renderQuotationPdfHtml,
  renderSingleSpotlightHtml,
  renderSingleSpotlightSvg,
  sortStudioPackageCards,
} from "@/lib/studio/templates"
import type {
  StudioPosterAspectRatio,
  StudioRenderSnapshot,
  StudioRetailOptionRow,
} from "@/lib/studio/types"
import {
  previewStudioDocumentSchema,
  resolveStudioAspectRatio,
  studioRenderQuerySchema,
} from "@/lib/validations/v2-studio"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const BASE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
}

function sanitizeDownloadFilename(raw: string, ext: string): string {
  const safeStem = raw.replace(/[^A-Za-z0-9_-]+/g, "").slice(0, 64) || "alramlah-studio"
  return `${safeStem}.${ext}`
}

async function authorizeRoute(request: Request) {
  try {
    const session = await getAuthenticatedAdminOrNull(request.headers)
    if (!session) {
      return {
        ok: false as const,
        response: NextResponse.json(
          { error: "Unauthorized: Admin session required." },
          { status: 401, headers: BASE_SECURITY_HEADERS }
        ),
      }
    }
    return { ok: true as const, session }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Forbidden: Admin access denied."
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: message },
        { status: 403, headers: BASE_SECURITY_HEADERS }
      ),
    }
  }
}

async function renderSnapshotToResponse(params: {
  snapshot: StudioRenderSnapshot
  docCode: string
  format: "png" | "svg" | "html"
  scale: 1 | 2 | 3
  download: boolean
}): Promise<NextResponse> {
  const { snapshot, docCode, format, scale, download } = params
  assertNoWholesaleFieldsInStudioSnapshot(snapshot)

  if (snapshot.templateKind === "luxury_quote_pdf") {
    if (format !== "html") {
      return NextResponse.json(
        {
          error:
            "Luxury A4 Quotation PDF renders as print-ready vector HTML/PDF (use format=html).",
        },
        { status: 422, headers: BASE_SECURITY_HEADERS }
      )
    }
    const qrTarget =
      snapshot.data.shareUrl || "https://alramlahtravels.com"
    const qrSvg = await generateQrSvgString(qrTarget, 96)
    const html = renderQuotationPdfHtml(snapshot.data, snapshot.brand, qrSvg)
    const headers: Record<string, string> = {
      ...BASE_SECURITY_HEADERS,
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src 'self' data:;",
    }
    if (download) {
      headers["Content-Disposition"] =
        `attachment; filename="${sanitizeDownloadFilename(docCode, "html")}"`
    }
    return new NextResponse(html, { status: 200, headers })
  }

  const qrTarget =
    snapshot.data.qrTargetUrl || "https://alramlahtravels.com/umrah"
  const qrSvg = await generateQrSvgString(qrTarget, 96)

  if (format === "html") {
    const html =
      snapshot.templateKind === "single_spotlight_4k"
        ? renderSingleSpotlightHtml(snapshot.data, snapshot.brand, qrSvg)
        : renderMultiPackageSheetHtml(snapshot.data, snapshot.brand, qrSvg)
    const headers: Record<string, string> = {
      ...BASE_SECURITY_HEADERS,
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src 'self' data:;",
    }
    if (download) {
      headers["Content-Disposition"] =
        `attachment; filename="${sanitizeDownloadFilename(docCode, "html")}"`
    }
    return new NextResponse(html, { status: 200, headers })
  }

  const svg =
    snapshot.templateKind === "single_spotlight_4k"
      ? renderSingleSpotlightSvg(snapshot.data, snapshot.brand, qrSvg)
      : renderMultiPackageSheetSvg(snapshot.data, snapshot.brand, qrSvg)

  if (format === "svg") {
    const headers: Record<string, string> = {
      ...BASE_SECURITY_HEADERS,
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline';",
    }
    if (download) {
      headers["Content-Disposition"] =
        `attachment; filename="${sanitizeDownloadFilename(docCode, "svg")}"`
    }
    return new NextResponse(svg, { status: 200, headers })
  }

  const pngBuffer = await rasterizePosterSvgToPng(svg, { scale })
  const headers: Record<string, string> = {
    ...BASE_SECURITY_HEADERS,
    "Content-Type": "image/png",
  }
  if (download) {
    const suffix = scale === 3 ? "-4K" : scale === 2 ? "-2X" : ""
    headers["Content-Disposition"] =
      `attachment; filename="${sanitizeDownloadFilename(`${docCode}${suffix}`, "png")}"`
  }
  return new NextResponse(new Uint8Array(pngBuffer), { status: 200, headers })
}

export async function GET(request: Request): Promise<NextResponse> {
  const authResult = await authorizeRoute(request)
  if (!authResult.ok) return authResult.response

  const url = new URL(request.url)
  const parsed = studioRenderQuerySchema.safeParse({
    docId: url.searchParams.get("docId"),
    format: url.searchParams.get("format") ?? undefined,
    scale: url.searchParams.get("scale") ?? undefined,
    download: url.searchParams.get("download") ?? undefined,
  })
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid render query." },
      { status: 422, headers: BASE_SECURITY_HEADERS }
    )
  }

  try {
    const [doc] = await db
      .select({
        id: generatedDocuments.id,
        docCode: generatedDocuments.docCode,
        templateKind: generatedDocuments.templateKind,
        customerQuoteId: generatedDocuments.customerQuoteId,
        renderSnapshotJson: generatedDocuments.renderSnapshotJson,
      })
      .from(generatedDocuments)
      .where(eq(generatedDocuments.id, parsed.data.docId))
      .limit(1)

    if (!doc) {
      return NextResponse.json(
        { error: "Generated document not found." },
        { status: 404, headers: BASE_SECURITY_HEADERS }
      )
    }

    // Re-check `D-09` floor gate for `staff` on PDF exports
    if (
      doc.templateKind === "luxury_quote_pdf" &&
      doc.customerQuoteId &&
      authResult.session.user.role !== "super_admin"
    ) {
      const [quoteMeta] = await db
        .select({ approvedDiscountAt: customerQuotes.approvedDiscountAt })
        .from(customerQuotes)
        .where(eq(customerQuotes.id, doc.customerQuoteId))
        .limit(1)
      if (quoteMeta && quoteMeta.approvedDiscountAt === null) {
        const opts = await db
          .select({ belowMinMargin: customerQuoteOptions.belowMinMargin })
          .from(customerQuoteOptions)
          .where(eq(customerQuoteOptions.quoteId, doc.customerQuoteId))
        if (opts.some((opt) => opt.belowMinMargin)) {
          return NextResponse.json(
            {
              error:
                "Quote contains options below agency floor. Super Admin discount approval is required before exporting PDF.",
            },
            { status: 403, headers: BASE_SECURITY_HEADERS }
          )
        }
      }
    }

    const snapshot = doc.renderSnapshotJson as unknown as StudioRenderSnapshot
    return await renderSnapshotToResponse({
      snapshot,
      docCode: doc.docCode,
      format: parsed.data.format,
      scale: parsed.data.scale,
      download: parsed.data.download,
    })
  } catch (err) {
    console.error("[api/admin/studio/render] GET failed:", err)
    return NextResponse.json(
      { error: "Failed to render Studio document." },
      { status: 500, headers: BASE_SECURITY_HEADERS }
    )
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const authResult = await authorizeRoute(request)
  if (!authResult.ok) return authResult.response

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: BASE_SECURITY_HEADERS }
    )
  }

  const parsed = previewStudioDocumentSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid preview request." },
      { status: 422, headers: BASE_SECURITY_HEADERS }
    )
  }

  const data = parsed.data
  const isSuperAdmin = authResult.session.user.role === "super_admin"
  if (!isSuperAdmin && data.customMarkupDeltaPkr < 0) {
    return NextResponse.json(
      {
        error:
          "Staff cannot apply negative poster price adjustments below agency retail floor.",
      },
      { status: 403, headers: BASE_SECURITY_HEADERS }
    )
  }

  try {
    const [settingsRow] = await db
      .select({
        agencyName: agencySettings.agencyName,
        tagline: agencySettings.tagline,
        primaryWhatsapp: agencySettings.primaryWhatsapp,
        secondaryPhone: agencySettings.secondaryPhone,
        supportEmail: agencySettings.supportEmail,
        officeAddress: agencySettings.officeAddress,
        bankName: agencySettings.bankName,
        accountTitle: agencySettings.accountTitle,
        officialIban: agencySettings.officialIban,
        ibanVerified: agencySettings.ibanVerified,
      })
      .from(agencySettings)
      .where(eq(agencySettings.id, "default"))
      .limit(1)

    const brand = buildStudioBrandContact(settingsRow ?? null)
    const now = new Date()
    const aspectRatio = resolveStudioAspectRatio(
      data.templateKind,
      data.aspectRatio
    )
    let snapshot: StudioRenderSnapshot

    if (data.templateKind === "luxury_quote_pdf") {
      const [quoteRow] = await db
        .select({
          id: customerQuotes.id,
          quoteCode: customerQuotes.quoteCode,
          title: customerQuotes.title,
          publicShareToken: customerQuotes.publicShareToken,
          adults: customerQuotes.adults,
          children: customerQuotes.children,
          childrenWithoutBed: customerQuotes.childrenWithoutBed,
          infants: customerQuotes.infants,
          validUntil: customerQuotes.validUntil,
          customerNotes: customerQuotes.customerNotes,
          approvedDiscountAt: customerQuotes.approvedDiscountAt,
          customerName: customers.fullName,
        })
        .from(customerQuotes)
        .innerJoin(customers, eq(customerQuotes.customerId, customers.id))
        .where(eq(customerQuotes.id, data.quoteId!))
        .limit(1)

      if (!quoteRow) {
        return NextResponse.json(
          { error: "Customer quote not found." },
          { status: 404, headers: BASE_SECURITY_HEADERS }
        )
      }

      const quoteOptions = await db
        .select({
          id: customerQuoteOptions.id,
          optionOrder: customerQuoteOptions.optionOrder,
          label: customerQuoteOptions.label,
          sourceKind: customerQuoteOptions.sourceKind,
          totalRetailPkr: customerQuoteOptions.totalRetailPkr,
          isRecommended: customerQuoteOptions.isRecommended,
          belowMinMargin: customerQuoteOptions.belowMinMargin,
          roomMixJson: customerQuoteOptions.roomMixJson,
          immutableSnapshotJson: customerQuoteOptions.immutableSnapshotJson,
        })
        .from(customerQuoteOptions)
        .where(eq(customerQuoteOptions.quoteId, quoteRow.id))
        .orderBy(asc(customerQuoteOptions.optionOrder))

      const hasUnapprovedBelowFloor =
        quoteOptions.some((opt) => opt.belowMinMargin) &&
        quoteRow.approvedDiscountAt === null
      if (hasUnapprovedBelowFloor && !isSuperAdmin) {
        return NextResponse.json(
          {
            error:
              "Quote contains options below agency floor. Super Admin discount approval is required before exporting PDF.",
          },
          { status: 403, headers: BASE_SECURITY_HEADERS }
        )
      }

      const bankDetails =
        data.showBankIban &&
        settingsRow?.ibanVerified === true &&
        settingsRow.officialIban
          ? {
              bankName: settingsRow.bankName?.trim() || "Bank Account",
              accountTitle:
                settingsRow.accountTitle?.trim() || "Al Ramlah Travels",
              iban: settingsRow.officialIban.trim(),
              ibanVerified: true,
            }
          : null

      snapshot = {
        schemaVersion: 1,
        templateKind: "luxury_quote_pdf",
        aspectRatio: "a4",
        brand,
        generatedAtIso: now.toISOString(),
        customTitle: data.customTitle ?? null,
        showBankIban: data.showBankIban,
        data: mapRetailQuoteToPdfInput(
          {
            id: quoteRow.id,
            quoteCode: quoteRow.quoteCode,
            title: data.customTitle?.trim() || quoteRow.title,
            publicShareToken: quoteRow.publicShareToken,
            adults: quoteRow.adults,
            children: quoteRow.children,
            childrenWithoutBed: quoteRow.childrenWithoutBed,
            infants: quoteRow.infants,
            validUntil: quoteRow.validUntil,
            customerNotes: quoteRow.customerNotes,
            approvedDiscountAt: quoteRow.approvedDiscountAt,
            customerName: quoteRow.customerName,
            options: quoteOptions,
          },
          {
            bankDetails,
            showBankIban: data.showBankIban,
            validUntilIso: data.validUntilIso ?? null,
          }
        ),
      }
    } else {
      const optionRows = await db
        .select({
          id: umrahPackageOptions.id,
          slug: umrahPackageOptions.slug,
          optionCode: umrahPackageOptions.optionCode,
          title: umrahPackageOptions.title,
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
          outboundArrivesNextDay: umrahFlightGroups.outboundArrivesNextDay,
          returnFlightNo: umrahFlightGroups.returnFlightNo,
          returnDepTime: umrahFlightGroups.returnDepTime,
          returnArrTime: umrahFlightGroups.returnArrTime,
          returnArrivesNextDay: umrahFlightGroups.returnArrivesNextDay,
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
            inArray(umrahPackageOptions.id, data.optionIds),
            isNull(umrahPackageOptions.archivedAt)
          )
        )

      if (optionRows.length === 0) {
        return NextResponse.json(
          { error: "Selected package option(s) were not found." },
          { status: 404, headers: BASE_SECURITY_HEADERS }
        )
      }

      const foundIds = optionRows.map((r) => r.id)
      const stayRows = await db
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
          checkInDate: umrahPackageStayLegs.checkInDate,
          checkOutDate: umrahPackageStayLegs.checkOutDate,
        })
        .from(umrahPackageStayLegs)
        .where(inArray(umrahPackageStayLegs.packageOptionId, foundIds))
        .orderBy(asc(umrahPackageStayLegs.legOrder))

      const legsByOption = new Map<
        string,
        StudioRetailOptionRow["stayLegs"][number][]
      >()
      for (const leg of stayRows) {
        const list = legsByOption.get(leg.packageOptionId) ?? []
        list.push({
          legOrder: leg.legOrder,
          city: leg.city,
          hotelNameSnapshot: leg.hotelNameSnapshot,
          starsSnapshot: leg.starsSnapshot,
          distanceMetersSnapshot: leg.distanceMetersSnapshot,
          isShuttle: leg.isShuttle,
          propertyGuarantee: leg.propertyGuarantee,
          nights: leg.nights,
          checkInDate: leg.checkInDate,
          checkOutDate: leg.checkOutDate,
        })
        legsByOption.set(leg.packageOptionId, list)
      }

      const retailRows: StudioRetailOptionRow[] = optionRows.map((row) => ({
        id: row.id,
        slug: row.slug,
        optionCode: row.optionCode,
        title: row.title,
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
        promoDiscountPkr: row.promoDiscountPkr,
        promoEndsAt: row.promoEndsAt,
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
          outboundArrivesNextDay: row.outboundArrivesNextDay,
          returnFlightNo: row.returnFlightNo,
          returnDepTime: row.returnDepTime,
          returnArrTime: row.returnArrTime,
          returnArrivesNextDay: row.returnArrivesNextDay,
          isDirect: row.isDirect,
          baggageLabel: row.baggageLabel,
        },
        stayLegs: legsByOption.get(row.id) ?? [],
      }))

      const cards = sortStudioPackageCards(
        retailRows.map((row, idx) =>
          mapRetailOptionToCardInput(row, idx, {
            markupDeltaPkr: data.customMarkupDeltaPkr,
            validUntilIso: data.validUntilIso ?? null,
            now,
          })
        )
      )
      const posterAspect = aspectRatio as StudioPosterAspectRatio
      const firstCard = cards[0]!

      if (data.templateKind === "single_spotlight_4k") {
        snapshot = {
          schemaVersion: 1,
          templateKind: "single_spotlight_4k",
          aspectRatio: posterAspect,
          brand,
          generatedAtIso: now.toISOString(),
          customTitle: data.customTitle ?? null,
          data: {
            card: firstCard,
            selectedRoomColumns: data.selectedRoomColumns,
            aspectRatio: posterAspect,
            customTitle: data.customTitle ?? null,
            validUntilIso: data.validUntilIso ?? null,
            qrTargetUrl: firstCard.qrTargetUrl,
          },
        }
      } else {
        snapshot = {
          schemaVersion: 1,
          templateKind: "multi_package_sheet",
          aspectRatio: posterAspect,
          brand,
          generatedAtIso: now.toISOString(),
          customTitle: data.customTitle ?? null,
          data: {
            title: data.customTitle ?? "UMRAH PACKAGES",
            daysTitle: firstCard.daysTitle,
            routePill: firstCard.routePill,
            airlineName: firstCard.airlineName,
            refCode: "PREVIEW",
            cards,
            selectedRoomColumns: data.selectedRoomColumns,
            isDense: cards.length >= 7,
            aspectRatio: posterAspect,
            validUntilIso: data.validUntilIso ?? null,
            qrTargetUrl: firstCard.qrTargetUrl,
          },
        }
      }
    }

    const previewFormat =
      data.templateKind === "luxury_quote_pdf" ? "html" : data.format
    return await renderSnapshotToResponse({
      snapshot,
      docCode: "PREVIEW",
      format: previewFormat,
      scale: data.scale,
      download: false,
    })
  } catch (err) {
    console.error("[api/admin/studio/render] POST failed:", err)
    return NextResponse.json(
      { error: "Failed to preview Studio document." },
      { status: 500, headers: BASE_SECURITY_HEADERS }
    )
  }
}
