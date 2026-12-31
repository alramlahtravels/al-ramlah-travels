"use server"

import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { db, withTransaction } from "@/db"
import { auditLogs } from "@/db/schema/audit-logs"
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
import { requireAdmin } from "@/lib/auth-guard"
import {
  assertNoWholesaleFieldsInStudioSnapshot,
  buildStudioBrandContact,
  generateStudioDocCode,
  mapRetailOptionToCardInput,
  mapRetailQuoteToPdfInput,
  sortStudioPackageCards,
} from "@/lib/studio/templates"
import type {
  GeneratedDocumentSummary,
  StudioAspectRatio,
  StudioDocumentRenderUrls,
  StudioPosterAspectRatio,
  StudioRenderSnapshot,
  StudioRetailOptionRow,
  StudioRoomColumn,
  StudioTemplateKind,
} from "@/lib/studio/types"
import {
  generateStudioDocumentSchema,
  resolveStudioAspectRatio,
} from "@/lib/validations/v2-studio"

export interface StudioActionError {
  readonly ok: false
  readonly error: string
  readonly status: number
  readonly fieldErrors?: Readonly<Record<string, string[]>>
}

export type StudioActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | StudioActionError

function toFieldErrors(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>
): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const issue of issues) {
    const key = issue.path.map(String).join(".") || "_root"
    const existing = out[key] ?? []
    existing.push(issue.message)
    out[key] = existing
  }
  return out
}

function classifyAuthError(err: unknown): StudioActionError | null {
  if (!(err instanceof Error)) return null
  if (err.message.startsWith("Unauthorized:")) {
    return { ok: false, status: 401, error: err.message }
  }
  if (err.message.startsWith("Forbidden:")) {
    return { ok: false, status: 403, error: err.message }
  }
  return null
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

async function fetchRetailPackageOptionRows(
  optionIds: readonly string[]
): Promise<StudioRetailOptionRow[]> {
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
        inArray(umrahPackageOptions.id, [...optionIds]),
        isNull(umrahPackageOptions.archivedAt)
      )
    )

  if (optionRows.length === 0) {
    return []
  }

  const foundIds = optionRows.map((row) => row.id)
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

  const legsByOption = new Map<string, StudioRetailOptionRow["stayLegs"][number][]>()
  for (const leg of stayRows) {
    const existing = legsByOption.get(leg.packageOptionId) ?? []
    existing.push({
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
    legsByOption.set(leg.packageOptionId, existing)
  }

  return optionRows.map((row) => ({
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
}

/**
 * Generates and persists a zero-Chrome Al Ramlah Studio poster or quotation PDF snapshot.
 * Enforces `requireAdmin()`, `D-09` floor block for `staff`, `D-20` inclusion fidelity,
 * `OD-03` IBAN verification gate, and `T-061` zero-wholesale snapshot assertion.
 */
export async function generateStudioDocumentAction(
  input: unknown
): Promise<StudioActionResult<GeneratedDocumentSummary>> {
  let session: Awaited<ReturnType<typeof requireAdmin>>
  try {
    session = await requireAdmin()
  } catch (err) {
    return (
      classifyAuthError(err) ?? {
        ok: false,
        status: 401,
        error: "Unauthorized: Admin access required.",
      }
    )
  }

  const parsed = generateStudioDocumentSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: parsed.error.issues[0]?.message ?? "Invalid Studio document input.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const data = parsed.data
  const isSuperAdmin = session.user.role === "super_admin"

  if (!isSuperAdmin && data.customMarkupDeltaPkr < 0) {
    return {
      ok: false,
      status: 403,
      error:
        "Staff cannot apply negative poster price adjustments below agency retail floor.",
    }
  }

  const aspectRatio = resolveStudioAspectRatio(
    data.templateKind,
    data.aspectRatio
  )
  const now = new Date()
  const docCode = generateStudioDocCode(data.templateKind, now)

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

    let snapshot: StudioRenderSnapshot
    let customerId: string | null = null
    let customerQuoteId: string | null = null
    let persistedOptionIds: string[] = []
    let persistedValidUntil: Date | null = data.validUntilIso
      ? new Date(data.validUntilIso)
      : null

    if (data.templateKind === "luxury_quote_pdf") {
      const [quoteRow] = await db
        .select({
          id: customerQuotes.id,
          quoteCode: customerQuotes.quoteCode,
          customerId: customerQuotes.customerId,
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
        return {
          ok: false,
          status: 404,
          error: "Customer quote not found.",
        }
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
        return {
          ok: false,
          status: 403,
          error:
            "Quote contains options below agency floor. Super Admin discount approval is required before exporting PDF.",
        }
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

      const pdfInput = mapRetailQuoteToPdfInput(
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
      )

      snapshot = {
        schemaVersion: 1,
        templateKind: "luxury_quote_pdf",
        aspectRatio: "a4",
        brand,
        data: pdfInput,
        generatedAtIso: now.toISOString(),
        customTitle: data.customTitle ?? null,
        showBankIban: data.showBankIban,
      }
      customerId = quoteRow.customerId
      customerQuoteId = quoteRow.id
      persistedOptionIds = quoteOptions.map((o) => o.id)
      persistedValidUntil =
        persistedValidUntil ?? quoteRow.validUntil ?? null
    } else {
      const rows = await fetchRetailPackageOptionRows(data.optionIds)
      if (rows.length === 0) {
        return {
          ok: false,
          status: 404,
          error: "Selected package option(s) were not found or are archived.",
        }
      }

      const cards = sortStudioPackageCards(
        rows.map((row, idx) =>
          mapRetailOptionToCardInput(row, idx, {
            markupDeltaPkr: data.customMarkupDeltaPkr,
            validUntilIso: data.validUntilIso ?? null,
            now,
          })
        )
      )
      const posterAspect = aspectRatio as StudioPosterAspectRatio

      if (data.templateKind === "single_spotlight_4k") {
        const card = cards[0]!
        snapshot = {
          schemaVersion: 1,
          templateKind: "single_spotlight_4k",
          aspectRatio: posterAspect,
          brand,
          data: {
            card: {
              ...card,
              refCode: docCode,
            },
            selectedRoomColumns: data.selectedRoomColumns,
            aspectRatio: posterAspect,
            customTitle: data.customTitle ?? null,
            validUntilIso: data.validUntilIso ?? null,
            qrTargetUrl: card.qrTargetUrl,
          },
          generatedAtIso: now.toISOString(),
          customTitle: data.customTitle ?? null,
        }
      } else {
        const firstCard = cards[0]!
        snapshot = {
          schemaVersion: 1,
          templateKind: "multi_package_sheet",
          aspectRatio: posterAspect,
          brand,
          data: {
            title: data.customTitle ?? "UMRAH PACKAGES",
            daysTitle: firstCard.daysTitle,
            routePill: firstCard.routePill,
            airlineName: firstCard.airlineName,
            refCode: docCode,
            cards,
            selectedRoomColumns: data.selectedRoomColumns,
            isDense: cards.length >= 7,
            aspectRatio: posterAspect,
            validUntilIso: data.validUntilIso ?? null,
            qrTargetUrl: firstCard.qrTargetUrl,
          },
          generatedAtIso: now.toISOString(),
          customTitle: data.customTitle ?? null,
        }
      }
      persistedOptionIds = rows.map((r) => r.id)
    }

    // Hard fail-closed guard: NEVER persist wholesale/net/supplier keys (`T-061`)
    assertNoWholesaleFieldsInStudioSnapshot(snapshot)

    const inserted = await withTransaction(async (tx) => {
      const [row] = await tx
        .insert(generatedDocuments)
        .values({
          docCode,
          templateKind: data.templateKind,
          aspectRatio,
          customerId,
          customerQuoteId,
          selectedOptionIdsJson: persistedOptionIds,
          selectedRoomColumnsJson: [...data.selectedRoomColumns],
          renderSnapshotJson: snapshot as unknown as Record<string, unknown>,
          validUntil: persistedValidUntil,
          createdByUserId: session.user.id,
        })
        .returning({
          id: generatedDocuments.id,
          docCode: generatedDocuments.docCode,
          templateKind: generatedDocuments.templateKind,
          aspectRatio: generatedDocuments.aspectRatio,
          customerId: generatedDocuments.customerId,
          customerQuoteId: generatedDocuments.customerQuoteId,
          validUntil: generatedDocuments.validUntil,
          createdAt: generatedDocuments.createdAt,
        })

      if (!row) {
        throw new Error("Failed to insert generated_documents row.")
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "studio_document_generated",
        entityType: "generated_document",
        entityId: row.id,
        afterJson: {
          docCode: row.docCode,
          templateKind: row.templateKind,
          aspectRatio: row.aspectRatio,
          customerQuoteId: row.customerQuoteId,
          selectedOptionCount: persistedOptionIds.length,
        },
      })

      return row
    })

    revalidatePath("/admin/inventory/studio")

    const summary: GeneratedDocumentSummary = {
      id: inserted.id,
      docCode: inserted.docCode,
      templateKind: inserted.templateKind,
      aspectRatio: inserted.aspectRatio as StudioAspectRatio,
      customerId: inserted.customerId,
      customerQuoteId: inserted.customerQuoteId,
      selectedOptionCount: persistedOptionIds.length,
      selectedRoomColumns: [...data.selectedRoomColumns] as StudioRoomColumn[],
      validUntilIso: inserted.validUntil
        ? inserted.validUntil.toISOString()
        : null,
      createdAtIso: inserted.createdAt.toISOString(),
      renderUrls: buildRenderUrls(inserted.id, inserted.templateKind),
    }

    return { ok: true, data: summary }
  } catch (err) {
    console.error("[studio-documents] generateStudioDocumentAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to generate Studio document right now.",
    }
  }
}

/**
 * Lists recent generated Studio documents (retail metadata only; zero wholesale keys).
 */
export async function listGeneratedDocumentsAction(
  limit = 30
): Promise<StudioActionResult<GeneratedDocumentSummary[]>> {
  try {
    await requireAdmin()
  } catch (err) {
    return (
      classifyAuthError(err) ?? {
        ok: false,
        status: 401,
        error: "Unauthorized: Admin access required.",
      }
    )
  }

  const safeLimit = Math.max(1, Math.min(100, Math.round(limit)))

  try {
    const rows = await db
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
      .limit(safeLimit)

    const items: GeneratedDocumentSummary[] = rows.map((row) => ({
      id: row.id,
      docCode: row.docCode,
      templateKind: row.templateKind,
      aspectRatio: row.aspectRatio as StudioAspectRatio,
      customerId: row.customerId,
      customerQuoteId: row.customerQuoteId,
      selectedOptionCount: Array.isArray(row.selectedOptionIdsJson)
        ? row.selectedOptionIdsJson.length
        : 0,
      selectedRoomColumns: Array.isArray(row.selectedRoomColumnsJson)
        ? (row.selectedRoomColumnsJson as StudioRoomColumn[])
        : [],
      validUntilIso: row.validUntil ? row.validUntil.toISOString() : null,
      createdAtIso: row.createdAt.toISOString(),
      renderUrls: buildRenderUrls(row.id, row.templateKind),
    }))

    return { ok: true, data: items }
  } catch (err) {
    console.error("[studio-documents] listGeneratedDocumentsAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to load generated documents right now.",
    }
  }
}
