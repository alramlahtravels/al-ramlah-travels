"use server"

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { db, withTransaction } from "@/db"
import { auditLogs } from "@/db/schema/audit-logs"
import {
  customerQuoteOptions,
  customerQuotes,
  customers,
  liveGdsQuotes,
} from "@/db/schema/crm-quotes"
import {
  parseQuoteOptionImmutableSnapshotJsonb,
  parseRoomMixJsonb,
  type QuoteOptionImmutableSnapshot,
  type RoomMixItem,
  type StayLeg,
} from "@/db/schema/jsonb-parsers"
import { groupTickets } from "@/db/schema/packages"
import { umrahPackageOptions } from "@/db/schema/packages-v2"
import { agencySettings } from "@/db/schema/settings"
import type {
  CustomerQuoteStatus,
  VisaDurationBand,
} from "@/db/schema/shared-enums"
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guard"
import {
  evaluateQuoteMarginFloor,
  generateCustomerQuoteCode,
  generatePublicShareToken,
  redactCustomerQuoteForRole,
  redactCustomerQuoteOptionForRole,
  scrubAdminTextForStaff,
  type CustomerQuoteRecord,
  type QuoteOptionRecord,
  type RedactedCustomerQuote,
  type RedactedQuoteOption,
} from "@/lib/domain/v2-admin-ops"
import { toWaMeUrl } from "@/lib/phone"
import {
  buildSmartFamilyRoomMix,
  checkEarlyArrivalHotelTrap,
  expandStayNights,
  queryAndResolveBestHotelRates,
  queryAndResolveBestTransportRates,
  queryAndResolveBestVisaRates,
  type EarlyArrivalTrapCheck,
  type HotelRoomAllocationItem,
  type SmartFamilyRoomMixResult,
} from "@/lib/rates/resolver"
import { V2_VENDOR_POLICIES } from "@/lib/v2-engine/vendor-policy"
import {
  addQuoteOptionSchema,
  approveQuoteDiscountSchema,
  createCustomerQuoteSchema,
  d10CustomQuoteEstimateSchema,
  removeQuoteOptionSchema,
  sendCustomerQuoteSchema,
  updateQuoteOptionSchema,
  type D10CustomQuoteEstimateInput,
} from "@/lib/validations/v2-admin-ops"

const DEFAULT_CUSTOM_QUOTE_MARKUP_PKR = 15_000
const DEFAULT_FALLBACK_ROE = 75

export interface CustomerQuoteActionError {
  readonly ok: false
  readonly error: string
  readonly status?: number
  readonly fieldErrors?: Readonly<Record<string, string[]>>
  readonly missingComponents?: ReadonlyArray<string>
}

export type CustomerQuoteActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | CustomerQuoteActionError

export interface D10StayEstimateSummary {
  readonly city: "makkah" | "madinah"
  readonly hotelId: string | null
  readonly checkIn: string
  readonly checkOut: string
  readonly nightCount: number
  readonly mealPlan: string
  readonly matched: boolean
  readonly propertyGuarantee: "exact" | "or_similar_pool" | null
  readonly poolLabel: string | null
  readonly supplierId?: string
  readonly supplierName?: string | null
  readonly stayTotalNetPkr?: number
}

export interface RedactedD10Estimate {
  readonly roeUsed: number
  readonly totalNights: number
  readonly hotelsMatched: boolean
  readonly stays: ReadonlyArray<D10StayEstimateSummary>
  readonly visaDurationBand: VisaDurationBand | null
  readonly visaMatched: boolean
  readonly transportLegsMatched: boolean
  readonly roomMixSuggestion: SmartFamilyRoomMixResult | null
  readonly earlyArrivalCheck: EarlyArrivalTrapCheck
  readonly missingComponents: ReadonlyArray<string>
  readonly suggestedRetailPkr: number
  readonly totalNetCostPkr?: number
  readonly minAllowedRetailPkr?: number
  readonly marginPkr?: number
  readonly visaNetPkr?: number
  readonly transportNetPkr?: number
}

export interface SentCustomerQuoteResult {
  readonly quoteId: string
  readonly status: CustomerQuoteStatus
  readonly sharePath: string
  readonly waMeHref: string
}

function toFieldErrors(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>
): Record<string, string[]> {
  const map: Record<string, string[]> = {}
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "form"
    if (!map[key]) map[key] = []
    map[key].push(issue.message)
  }
  return map
}

function mapOptionRow(
  row: typeof customerQuoteOptions.$inferSelect
): QuoteOptionRecord {
  const snapshot = parseQuoteOptionImmutableSnapshotJsonb(
    row.immutableSnapshotJson
  ) ?? {
    schemaVersion: 1 as const,
    capturedAtIso: row.createdAt.toISOString(),
    sourceKind:
      row.sourceKind === "umrah_package" ||
      row.sourceKind === "group_ticket" ||
      row.sourceKind === "live_gds" ||
      row.sourceKind === "hotels_only"
        ? row.sourceKind
        : "custom_mix",
    stays: [],
  }

  return {
    id: row.id,
    quoteId: row.quoteId,
    optionOrder: row.optionOrder,
    label: row.label,
    sourceKind: row.sourceKind,
    sourcePackageOptionId: row.sourcePackageOptionId,
    sourceGroupTicketId: row.sourceGroupTicketId,
    sourceLiveGdsQuoteId: row.sourceLiveGdsQuoteId,
    primaryRoomTier: row.primaryRoomTier,
    roomMixJson: parseRoomMixJsonb(row.roomMixJson),
    immutableSnapshotJson: snapshot,
    totalRetailPkr: row.totalRetailPkr,
    totalNetCostPkr: row.totalNetCostPkr,
    marginPkr: row.marginPkr,
    minAllowedRetailPkr: row.minAllowedRetailPkr,
    belowMinMargin: row.belowMinMargin,
    isRecommended: row.isRecommended,
    isSelectedByCustomer: row.isSelectedByCustomer,
    createdAtIso: row.createdAt.toISOString(),
    updatedAtIso: row.updatedAt.toISOString(),
  }
}

function mapQuoteRecord(
  quote: typeof customerQuotes.$inferSelect,
  options: ReadonlyArray<typeof customerQuoteOptions.$inferSelect>,
  customerMeta?: { fullName: string | null; whatsappE164: string | null }
): CustomerQuoteRecord {
  return {
    id: quote.id,
    quoteCode: quote.quoteCode,
    customerId: quote.customerId,
    ...(customerMeta
      ? {
          customerName: customerMeta.fullName,
          customerWhatsapp: customerMeta.whatsappE164,
        }
      : {}),
    title: quote.title,
    status: quote.status,
    publicShareToken: quote.publicShareToken,
    adults: quote.adults,
    children: quote.children,
    childrenWithoutBed: quote.childrenWithoutBed,
    infants: quote.infants,
    validUntilIso: quote.validUntil?.toISOString() ?? null,
    customerNotes: quote.customerNotes,
    internalNotes: quote.internalNotes,
    approvedDiscountByUserId: quote.approvedDiscountByUserId,
    approvedDiscountAtIso: quote.approvedDiscountAt?.toISOString() ?? null,
    version: quote.version,
    createdAtIso: quote.createdAt.toISOString(),
    updatedAtIso: quote.updatedAt.toISOString(),
    options: options.map(mapOptionRow),
  }
}

function buildDefaultRoomAllocation(
  bedPax: number
): HotelRoomAllocationItem[] {
  if (bedPax <= 0) return [{ roomKind: "private_room", occupancy: 2, roomCount: 1 }]
  if (bedPax === 1) return [{ roomKind: "sharing_bed", occupancy: 1, roomCount: 1 }]
  if (bedPax % 4 === 0) {
    return [{ roomKind: "private_room", occupancy: 4, roomCount: bedPax / 4 }]
  }
  if (bedPax === 5) {
    return [{ roomKind: "private_room", occupancy: 5, roomCount: 1 }]
  }
  if (bedPax === 3) {
    return [{ roomKind: "private_room", occupancy: 3, roomCount: 1 }]
  }
  if (bedPax === 2) {
    return [{ roomKind: "private_room", occupancy: 2, roomCount: 1 }]
  }
  const quads = Math.floor(bedPax / 4)
  const remainder = bedPax % 4
  const items: HotelRoomAllocationItem[] = []
  if (quads > 0) {
    items.push({ roomKind: "private_room", occupancy: 4, roomCount: quads })
  }
  if (remainder === 1) {
    items.push({ roomKind: "private_room", occupancy: 2, roomCount: 1 })
  } else if (remainder > 0) {
    items.push({ roomKind: "private_room", occupancy: remainder, roomCount: 1 })
  }
  return items
}

async function getAgencySarRoe(): Promise<number> {
  try {
    const [row] = await db
      .select({ sarToPkrRate: agencySettings.sarToPkrRate })
      .from(agencySettings)
      .where(eq(agencySettings.id, "default"))
      .limit(1)
    const rate = Number(row?.sarToPkrRate)
    return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_FALLBACK_ROE
  } catch {
    return DEFAULT_FALLBACK_ROE
  }
}

async function resolveD10CustomRateEstimateInternal(
  input: D10CustomQuoteEstimateInput
): Promise<{
  readonly estimate: RedactedD10Estimate
  readonly authoritativeNetPkr: number | null
  readonly minMarginPkr: number
  readonly stayLegs: StayLeg[]
  readonly roomMix: RoomMixItem[]
  readonly primarySupplierId: string | null
}> {
  const roeUsed = await getAgencySarRoe()
  const childrenWithBed = Math.max(0, input.children - input.childrenWithoutBed)
  const bedPax = input.adults + childrenWithBed
  const defaultAllocation = buildDefaultRoomAllocation(bedPax)
  const earlyArrivalCheck = checkEarlyArrivalHotelTrap(input.ksaArrivalTime)

  const staySummaries: D10StayEstimateSummary[] = []
  const stayLegs: StayLeg[] = []
  const missingComponents: string[] = []
  let totalHotelNetPkr = 0
  let totalNights = 0
  let hotelsMatched = true
  let primarySupplierId: string | null = null

  for (let i = 0; i < input.cityStays.length; i++) {
    const stay = input.cityStays[i]!
    const nights = expandStayNights(stay.checkIn, stay.checkOut)
    totalNights += nights.length

    const resolved = await queryAndResolveBestHotelRates({
      city: stay.city,
      hotelId: stay.hotelId ?? null,
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      roomAllocation: stay.roomAllocation ?? defaultAllocation,
      mealPlan: stay.mealPlan,
      defaultRoePkrPerSar: roeUsed,
      includePools: stay.includePools,
    })

    const offer =
      resolved.winner ??
      (stay.includePools ? resolved.separatePoolAlternatives[0] ?? null : null)

    if (!offer) {
      hotelsMatched = false
      missingComponents.push(
        `No active ${stay.city} hotel rate card covers ${stay.checkIn} to ${stay.checkOut} (${stay.mealPlan}).`
      )
      staySummaries.push({
        city: stay.city,
        hotelId: stay.hotelId ?? null,
        checkIn: stay.checkIn,
        checkOut: stay.checkOut,
        nightCount: nights.length,
        mealPlan: stay.mealPlan,
        matched: false,
        propertyGuarantee: null,
        poolLabel: null,
      })
      continue
    }

    if (!primarySupplierId) {
      primarySupplierId = offer.supplierId
    }
    totalHotelNetPkr += offer.stayTotalPkr
    staySummaries.push({
      city: stay.city,
      hotelId: offer.hotelId,
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      nightCount: offer.nightCount,
      mealPlan: stay.mealPlan,
      matched: true,
      propertyGuarantee: offer.propertyGuarantee,
      poolLabel: offer.poolLabel,
      supplierId: offer.supplierId,
      supplierName: offer.supplierName,
      stayTotalNetPkr: offer.stayTotalPkr,
    })
    stayLegs.push({
      leg: i + 1,
      city: stay.city,
      hotelId: offer.hotelId,
      name:
        offer.propertyGuarantee === "or_similar_pool" && offer.poolLabel
          ? offer.poolLabel
          : `${stay.city === "makkah" ? "Makkah" : "Madinah"} Selected Property`,
      isShuttle: false,
      orSimilar: offer.propertyGuarantee === "or_similar_pool",
      nights: offer.nightCount,
      checkInDate: stay.checkIn,
      checkOutDate: stay.checkOut,
      mealPlan: stay.mealPlan,
    })
  }

  let visaNetPkr = 0
  let visaMatched = true
  let visaDurationBand: VisaDurationBand | null = null
  if (input.includeVisa) {
    visaDurationBand =
      input.visaDurationBand ??
      (totalNights <= 30 ? "short_term_30d" : "long_term_90d")
    const visaResult = await queryAndResolveBestVisaRates({
      visaBundleType:
        input.visaBundleType ??
        (input.includeTransport ? "visa_with_transport" : "visa_only"),
      durationBand: visaDurationBand,
      targetDate: input.cityStays[0]!.checkIn,
      adults: input.adults,
      children: input.children,
      infants: input.infants,
      defaultRoePkrPerSar: roeUsed,
    })
    if (visaResult.winner) {
      visaNetPkr = visaResult.winner.totalPayablePkr
      if (!primarySupplierId) {
        primarySupplierId = visaResult.winner.supplierId
      }
    } else {
      visaMatched = false
      missingComponents.push(
        `No active visa rate card found for ${visaDurationBand}.`
      )
    }
  }

  let transportNetPkr = 0
  let transportLegsMatched = true
  if (input.includeTransport && input.transportLegs && input.transportLegs.length > 0) {
    for (const leg of input.transportLegs) {
      const transportResult = await queryAndResolveBestTransportRates({
        serviceKind: leg.serviceKind,
        vehicleId: leg.vehicleId,
        bookingMode: leg.bookingMode,
        targetDate: leg.targetDate,
        sectorId: leg.sectorId ?? null,
        routeCode: leg.routeCode ?? null,
        originCity: leg.originCity ?? null,
        destinationCity: leg.destinationCity ?? null,
        vehicleCount: leg.vehicleCount,
        paxCount: leg.paxCount ?? input.adults + input.children,
        defaultRoePkrPerSar: roeUsed,
      })
      if (transportResult.winner) {
        transportNetPkr += transportResult.winner.totalPayablePkr
        if (!primarySupplierId) {
          primarySupplierId = transportResult.winner.supplierId
        }
      } else {
        transportLegsMatched = false
        missingComponents.push(
          `No active transport rate card found for ${leg.routeCode ?? `${leg.originCity ?? "?"}-${leg.destinationCity ?? "?"}`} (${leg.targetDate}).`
        )
      }
    }
  }

  const allMatched = hotelsMatched && visaMatched && transportLegsMatched
  const totalNetCostPkr = totalHotelNetPkr + visaNetPkr + transportNetPkr
  const markupPkr =
    input.markupFixedPkr !== undefined
      ? input.markupFixedPkr
      : input.markupPercent !== undefined
        ? Math.round((totalNetCostPkr * input.markupPercent) / 100)
        : DEFAULT_CUSTOM_QUOTE_MARKUP_PKR
  const suggestedRetailPkr = totalNetCostPkr + markupPkr
  const minMarginPkr = Math.min(markupPkr, DEFAULT_CUSTOM_QUOTE_MARKUP_PKR)

  const perBedApprox = bedPax > 0 ? Math.round(suggestedRetailPkr / bedPax) : 0
  const roomMixSuggestion =
    bedPax > 0 && perBedApprox > 0
      ? buildSmartFamilyRoomMix({
          adults: input.adults,
          childrenWithBed,
          tierPrices: {
            quad: perBedApprox,
            triple: Math.round(perBedApprox * 1.08),
            double: Math.round(perBedApprox * 1.22),
            quint: Math.round(perBedApprox * 0.94),
            sharing: Math.round(perBedApprox * 0.9),
          },
          preferPrivate: input.preferPrivateRooms,
        })
      : null

  const estimate: RedactedD10Estimate = {
    roeUsed,
    totalNights,
    hotelsMatched,
    stays: staySummaries,
    visaDurationBand,
    visaMatched,
    transportLegsMatched,
    roomMixSuggestion,
    earlyArrivalCheck,
    missingComponents,
    suggestedRetailPkr,
    totalNetCostPkr,
    minAllowedRetailPkr: totalNetCostPkr + minMarginPkr,
    marginPkr: markupPkr,
    visaNetPkr,
    transportNetPkr,
  }

  return {
    estimate,
    authoritativeNetPkr: allMatched ? totalNetCostPkr : null,
    minMarginPkr,
    stayLegs,
    roomMix: roomMixSuggestion?.roomMix ?? [],
    primarySupplierId,
  }
}

function redactD10EstimateForRole(
  estimate: RedactedD10Estimate,
  role: string
): RedactedD10Estimate {
  if (role === "super_admin") {
    return estimate
  }

  return {
    roeUsed: estimate.roeUsed,
    totalNights: estimate.totalNights,
    hotelsMatched: estimate.hotelsMatched,
    stays: estimate.stays.map((stay) => ({
      city: stay.city,
      hotelId: stay.hotelId,
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      nightCount: stay.nightCount,
      mealPlan: stay.mealPlan,
      matched: stay.matched,
      propertyGuarantee: stay.propertyGuarantee,
      poolLabel: stay.poolLabel ? scrubAdminTextForStaff(stay.poolLabel) : null,
    })),
    visaDurationBand: estimate.visaDurationBand,
    visaMatched: estimate.visaMatched,
    transportLegsMatched: estimate.transportLegsMatched,
    roomMixSuggestion: estimate.roomMixSuggestion,
    earlyArrivalCheck: estimate.earlyArrivalCheck,
    missingComponents: estimate.missingComponents.map((m) =>
      scrubAdminTextForStaff(m)
    ),
    suggestedRetailPkr: estimate.suggestedRetailPkr,
  }
}

function pickTierPrice(
  tier: "sharing" | "quint" | "quad" | "triple" | "double",
  prices: {
    sharing: number | null
    quint: number | null
    quad: number | null
    triple: number | null
    double: number | null
  }
): number | null {
  return prices[tier]
}

export async function listCustomerQuotesAction(params?: {
  readonly customerId?: string
  readonly status?: CustomerQuoteStatus
  readonly limit?: number
}): Promise<CustomerQuoteActionResult<RedactedCustomerQuote[]>> {
  const session = await requireAdmin()
  const safeLimit = Math.min(100, Math.max(1, params?.limit ?? 50))

  try {
    const conditions = []
    if (params?.customerId) {
      conditions.push(eq(customerQuotes.customerId, params.customerId))
    }
    if (params?.status) {
      conditions.push(eq(customerQuotes.status, params.status))
    }

    const quoteRows = await db
      .select({
        quote: customerQuotes,
        customerName: customers.fullName,
        customerWhatsapp: customers.whatsappE164,
      })
      .from(customerQuotes)
      .innerJoin(customers, eq(customerQuotes.customerId, customers.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(customerQuotes.updatedAt))
      .limit(safeLimit)

    if (quoteRows.length === 0) {
      return { ok: true, data: [] }
    }

    const allOptions = await db
      .select()
      .from(customerQuoteOptions)
      .orderBy(asc(customerQuoteOptions.optionOrder))

    const optionsByQuote = new Map<
      string,
      Array<typeof customerQuoteOptions.$inferSelect>
    >()
    const quoteIdSet = new Set(quoteRows.map((row) => row.quote.id))
    for (const opt of allOptions) {
      if (!quoteIdSet.has(opt.quoteId)) continue
      const existing = optionsByQuote.get(opt.quoteId)
      if (existing) existing.push(opt)
      else optionsByQuote.set(opt.quoteId, [opt])
    }

    const redacted = quoteRows.map((row) =>
      redactCustomerQuoteForRole(
        mapQuoteRecord(row.quote, optionsByQuote.get(row.quote.id) ?? [], {
          fullName: row.customerName,
          whatsappE164: row.customerWhatsapp,
        }),
        session.user.role
      )
    )

    return { ok: true, data: redacted }
  } catch (err) {
    console.error("[customer-quotes] listCustomerQuotesAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to load customer quotes right now. Please try again.",
    }
  }
}

export async function createCustomerQuoteAction(
  input: unknown
): Promise<CustomerQuoteActionResult<RedactedCustomerQuote>> {
  const session = await requireAdmin()
  const parsed = createCustomerQuoteSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted quote header fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const [customer] = await db
      .select({
        id: customers.id,
        fullName: customers.fullName,
        whatsappE164: customers.whatsappE164,
      })
      .from(customers)
      .where(
        and(
          eq(customers.id, parsed.data.customerId),
          isNull(customers.mergedIntoCustomerId)
        )
      )
      .limit(1)

    if (!customer) {
      return {
        ok: false,
        status: 404,
        error: "Selected customer record was not found or has been merged.",
      }
    }

    const created = await withTransaction(async (tx) => {
      const [row] = await tx
        .insert(customerQuotes)
        .values({
          quoteCode: generateCustomerQuoteCode(),
          customerId: customer.id,
          title: parsed.data.title,
          status: "draft",
          publicShareToken: generatePublicShareToken(),
          adults: parsed.data.adults,
          children: parsed.data.children,
          childrenWithoutBed: parsed.data.childrenWithoutBed,
          infants: parsed.data.infants,
          validUntil: parsed.data.validUntil
            ? new Date(parsed.data.validUntil)
            : null,
          customerNotes: parsed.data.customerNotes ?? null,
          internalNotes: parsed.data.internalNotes ?? null,
          createdByUserId: session.user.id,
        })
        .returning()

      if (!row) {
        throw new Error("customer_quotes insert returned no row.")
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "customer_quote_created",
        entityType: "customer_quote",
        entityId: row.id,
        afterJson: {
          quoteCode: row.quoteCode,
          customerId: row.customerId,
          adults: row.adults,
          children: row.children,
          infants: row.infants,
        },
      })

      return row
    })

    revalidatePath("/admin/desk/quotes")
    return {
      ok: true,
      data: redactCustomerQuoteForRole(
        mapQuoteRecord(created, [], {
          fullName: customer.fullName,
          whatsappE164: customer.whatsappE164,
        }),
        session.user.role
      ),
    }
  } catch (err) {
    console.error("[customer-quotes] createCustomerQuoteAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to create customer quote right now. Please try again.",
    }
  }
}

export async function resolveD10CustomRateEstimateAction(
  input: unknown
): Promise<CustomerQuoteActionResult<RedactedD10Estimate>> {
  const session = await requireAdmin()
  const parsed = d10CustomQuoteEstimateSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted stay/pax parameters.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const resolved = await resolveD10CustomRateEstimateInternal(parsed.data)
    return {
      ok: true,
      data: redactD10EstimateForRole(resolved.estimate, session.user.role),
    }
  } catch (err) {
    console.error(
      "[customer-quotes] resolveD10CustomRateEstimateAction failed:",
      err
    )
    return {
      ok: false,
      status: 500,
      error: "Unable to resolve D-10 custom rates right now.",
    }
  }
}

export async function addCustomerQuoteOptionAction(
  input: unknown
): Promise<CustomerQuoteActionResult<RedactedQuoteOption>> {
  const session = await requireAdmin()
  const isSuperAdmin = session.user.role === "super_admin"
  const parsed = addQuoteOptionSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted quote option fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const [quote] = await db
      .select()
      .from(customerQuotes)
      .where(eq(customerQuotes.id, parsed.data.quoteId))
      .limit(1)

    if (!quote) {
      return { ok: false, status: 404, error: "Customer quote not found." }
    }

    const childrenWithBed = Math.max(0, quote.children - quote.childrenWithoutBed)
    const bedPax = quote.adults + childrenWithBed
    const nowIso = new Date().toISOString()

    let sourcePackageOptionId: string | null = null
    let sourceGroupTicketId: string | null = null
    let sourceLiveGdsQuoteId: string | null = null
    let authoritativeNetPkr: number | null = null
    let derivedMinMarginPkr = DEFAULT_CUSTOM_QUOTE_MARKUP_PKR
    let resolvedRoomMix: RoomMixItem[] = []
    let immutableSnapshot: QuoteOptionImmutableSnapshot

    if (parsed.data.sourceKind === "umrah_package") {
      const pkgOpt = await db.query.umrahPackageOptions.findFirst({
        where: eq(umrahPackageOptions.id, parsed.data.sourceRecordId!),
        with: {
          flightGroup: true,
          stayLegs: true,
          supplier: {
            columns: {
              id: true,
              umrahMarkupValue: true,
              vendorAdapter: true,
            },
          },
        },
      })
      if (!pkgOpt) {
        return { ok: false, status: 404, error: "Selected package option not found." }
      }

      sourcePackageOptionId = pkgOpt.id
      const retailTiers = {
        sharing: pkgOpt.sharingPkr,
        quint: pkgOpt.quintPkr,
        quad: pkgOpt.quadPkr,
        triple: pkgOpt.triplePkr,
        double: pkgOpt.doublePkr,
      }
      const netTiers = {
        sharing: pkgOpt.netSharingPkr,
        quint: pkgOpt.netQuintPkr,
        quad: pkgOpt.netQuadPkr,
        triple: pkgOpt.netTriplePkr,
        double: pkgOpt.netDoublePkr,
      }

      if (parsed.data.roomMix && parsed.data.roomMix.length > 0) {
        let netAccumulator = 0
        let allNetPresent = true
        for (const entry of parsed.data.roomMix) {
          const unitRetail = pickTierPrice(entry.roomTier, retailTiers) ?? 0
          const unitNet = pickTierPrice(entry.roomTier, netTiers)
          if (unitNet === null) {
            allNetPresent = false
          } else {
            netAccumulator += unitNet * entry.paxCount
          }
          resolvedRoomMix.push({
            roomTier: entry.roomTier,
            paxCount: entry.paxCount,
            ...(entry.roomCount !== undefined
              ? { roomCount: entry.roomCount }
              : {}),
            unitRetailPkr: unitRetail,
            unitNetPkr: unitNet,
          })
        }
        if (allNetPresent) {
          const cwbNet =
            quote.childrenWithoutBed > 0 ? pkgOpt.netCwbPkr : 0
          const infNet = quote.infants > 0 ? pkgOpt.netInfantPkr : 0
          if (
            (quote.childrenWithoutBed === 0 || cwbNet !== null) &&
            (quote.infants === 0 || infNet !== null)
          ) {
            authoritativeNetPkr =
              netAccumulator +
              quote.childrenWithoutBed * (cwbNet ?? 0) +
              quote.infants * (infNet ?? 0)
          }
        }
      } else {
        const smartMix = buildSmartFamilyRoomMix({
          adults: quote.adults,
          childrenWithBed,
          tierPrices: retailTiers,
          roomOccupancyRules: pkgOpt.roomOccupancyRulesJson,
        })
        resolvedRoomMix = smartMix.roomMix
        let netAccumulator = 0
        let allNetPresent = smartMix.roomMix.length > 0
        for (const item of smartMix.roomMix) {
          const unitNet = pickTierPrice(item.roomTier, netTiers)
          if (unitNet === null) {
            allNetPresent = false
          } else {
            netAccumulator += unitNet * item.paxCount
          }
        }
        if (allNetPresent) {
          const cwbNet =
            quote.childrenWithoutBed > 0 ? pkgOpt.netCwbPkr : 0
          const infNet = quote.infants > 0 ? pkgOpt.netInfantPkr : 0
          if (
            (quote.childrenWithoutBed === 0 || cwbNet !== null) &&
            (quote.infants === 0 || infNet !== null)
          ) {
            authoritativeNetPkr =
              netAccumulator +
              quote.childrenWithoutBed * (cwbNet ?? 0) +
              quote.infants * (infNet ?? 0)
          }
        }
      }

      derivedMinMarginPkr = pkgOpt.supplier.umrahMarkupValue * Math.max(1, bedPax)
      immutableSnapshot = {
        schemaVersion: 1,
        capturedAtIso: nowIso,
        sourceKind: "umrah_package",
        title: pkgOpt.title,
        packageMode: pkgOpt.flightGroup.packageMode,
        supplierId: pkgOpt.supplierId,
        vendorExternalRef: pkgOpt.vendorExternalRef,
        optionCode: pkgOpt.optionCode,
        flight: {
          outboundFlightNo: pkgOpt.flightGroup.outboundFlightNo,
          departureDate: pkgOpt.flightGroup.departureDate,
          outboundDepTime: pkgOpt.flightGroup.outboundDepTime,
          outboundArrTime: pkgOpt.flightGroup.outboundArrTime,
          returnFlightNo: pkgOpt.flightGroup.returnFlightNo,
          returnDate: pkgOpt.flightGroup.returnDate,
          returnDepTime: pkgOpt.flightGroup.returnDepTime,
          returnArrTime: pkgOpt.flightGroup.returnArrTime,
          baggageLabel: pkgOpt.flightGroup.baggageLabel,
        },
        stays: pkgOpt.stayLegs.map((leg) => ({
          leg: leg.legOrder,
          city: leg.city,
          hotelId: leg.hotelId,
          name: leg.hotelNameSnapshot,
          stars: leg.starsSnapshot,
          distanceMeters: leg.distanceMetersSnapshot,
          isShuttle: leg.isShuttle,
          orSimilar: leg.propertyGuarantee === "or_similar_pool",
          nights: leg.nights,
          checkInDate: leg.checkInDate,
          checkOutDate: leg.checkOutDate,
          mealPlan: pkgOpt.hotelMealPlan,
        })),
        inclusions: {
          visa: pkgOpt.includesVisa,
          transport: pkgOpt.includesTransport,
          ziyarat: pkgOpt.includesZiyarat,
          giftedInclusions: pkgOpt.giftedInclusions,
          hotelMealPlan: pkgOpt.hotelMealPlan,
        },
        pricing: {
          pricingSource: "umrah_package_option",
          totalRetailPkr: parsed.data.totalRetailPkr,
          totalNetCostPkr: authoritativeNetPkr,
        },
      }
    } else if (parsed.data.sourceKind === "group_ticket") {
      const ticket = await db.query.groupTickets.findFirst({
        where: eq(groupTickets.id, parsed.data.sourceRecordId!),
        with: {
          supplier: {
            columns: { id: true, ticketMarkupValue: true },
          },
        },
      })
      if (!ticket) {
        return { ok: false, status: 404, error: "Selected group ticket not found." }
      }

      sourceGroupTicketId = ticket.id
      if (ticket.netAdultPkr !== null) {
        const netChild = ticket.netChildPkr ?? ticket.netAdultPkr
        const netInfant = ticket.netInfantPkr ?? 0
        authoritativeNetPkr =
          quote.adults * ticket.netAdultPkr +
          quote.children * netChild +
          quote.infants * netInfant
      }
      derivedMinMarginPkr =
        (ticket.supplier?.ticketMarkupValue ?? 4_000) * Math.max(1, bedPax)

      immutableSnapshot = {
        schemaVersion: 1,
        capturedAtIso: nowIso,
        sourceKind: "group_ticket",
        title: `${ticket.sector} · ${ticket.airlineNameSnapshot}`,
        supplierId: ticket.supplierId,
        vendorExternalRef: ticket.vendorExternalRef,
        optionCode: ticket.ticketCode,
        flight: {
          originCode: ticket.originCode,
          destinationCode: ticket.destinationCode,
          airlineName: ticket.airlineNameSnapshot,
          outboundFlightNumber: ticket.outboundFlightNumber,
          outboundDate: ticket.outboundDate,
          outboundTime: ticket.outboundTime,
          returnFlightNumber: ticket.returnFlightNumber,
          returnDate: ticket.returnDate,
          returnTime: ticket.returnTime,
          baggageAllowance: ticket.baggageAllowance,
        },
        stays: [],
        pricing: {
          pricingSource: "group_ticket",
          totalRetailPkr: parsed.data.totalRetailPkr,
          totalNetCostPkr: authoritativeNetPkr,
        },
      }
    } else if (parsed.data.sourceKind === "live_gds") {
      const gdsQuote = await db.query.liveGdsQuotes.findFirst({
        where: eq(liveGdsQuotes.id, parsed.data.sourceRecordId!),
      })
      if (!gdsQuote) {
        return { ok: false, status: 404, error: "Selected Live GDS quote not found." }
      }

      sourceLiveGdsQuoteId = gdsQuote.id
      authoritativeNetPkr = gdsQuote.netPayablePkr
      derivedMinMarginPkr =
        V2_VENDOR_POLICIES[gdsQuote.providerAdapter].defaultTicketMarkupValue

      immutableSnapshot = {
        schemaVersion: 1,
        capturedAtIso: nowIso,
        sourceKind: "live_gds",
        title: `${gdsQuote.originCode}-${gdsQuote.destinationCode} (${gdsQuote.cabinClass})`,
        supplierId: gdsQuote.supplierId,
        flight: {
          originCode: gdsQuote.originCode,
          destinationCode: gdsQuote.destinationCode,
          departureDate: gdsQuote.departureDate,
          returnDate: gdsQuote.returnDate,
          cabinClass: gdsQuote.cabinClass,
          airlineIata: gdsQuote.airlineIata,
          airlineName: gdsQuote.airlineNameSnapshot,
          holdTtlMinutes: gdsQuote.holdTtlMinutes,
          segments: gdsQuote.segmentsJson,
          baggage: gdsQuote.baggageJson,
        },
        stays: [],
        pricing: {
          pricingSource: "live_gds_quote",
          totalRetailPkr: parsed.data.totalRetailPkr,
          totalNetCostPkr: authoritativeNetPkr,
        },
        validUntilIso: gdsQuote.expiresAt?.toISOString() ?? null,
      }
    } else {
      // `custom_mix` / `hotels_only` -> server-side `D-10` rate resolution
      if (parsed.data.customD10Input) {
        const resolved = await resolveD10CustomRateEstimateInternal(
          parsed.data.customD10Input
        )
        if (
          resolved.authoritativeNetPkr === null &&
          !parsed.data.allowManualUnpricedQuote
        ) {
          return {
            ok: false,
            status: 422,
            error:
              "Some D-10 rate cards are missing for the requested dates. Add missing rate cards or mark as manual unpriced.",
            missingComponents: isSuperAdmin
              ? resolved.estimate.missingComponents
              : resolved.estimate.missingComponents.map((m) =>
                  scrubAdminTextForStaff(m)
                ),
          }
        }
        authoritativeNetPkr = resolved.authoritativeNetPkr
        derivedMinMarginPkr = resolved.minMarginPkr
        resolvedRoomMix = resolved.roomMix
        immutableSnapshot = {
          schemaVersion: 1,
          capturedAtIso: nowIso,
          sourceKind: parsed.data.sourceKind,
          title: parsed.data.label,
          supplierId: resolved.primarySupplierId,
          stays: resolved.stayLegs,
          inclusions: {
            visa: parsed.data.customD10Input.includeVisa,
            transport: parsed.data.customD10Input.includeTransport,
            ziyarat: false,
            giftedInclusions: [],
            hotelMealPlan:
              parsed.data.customD10Input.cityStays[0]?.mealPlan ?? "room_only",
          },
          pricing: {
            pricingSource:
              authoritativeNetPkr !== null ? "d10_rate_cards" : "manual_unpriced",
            totalRetailPkr: parsed.data.totalRetailPkr,
            totalNetCostPkr: authoritativeNetPkr,
          },
          checkInNotes: resolved.estimate.earlyArrivalCheck.warning,
          roePkrPerSar: resolved.estimate.roeUsed,
        }
      } else {
        immutableSnapshot = {
          schemaVersion: 1,
          capturedAtIso: nowIso,
          sourceKind: parsed.data.sourceKind,
          title: parsed.data.label,
          stays: [],
          pricing: {
            pricingSource: "manual_unpriced",
            totalRetailPkr: parsed.data.totalRetailPkr,
            totalNetCostPkr: null,
          },
        }
      }
    }

    // Security (`D-09`): staff cannot override minMarginPkr downward to bypass approval gate.
    const effectiveMinMarginPkr =
      isSuperAdmin && parsed.data.minMarginPkr !== undefined
        ? parsed.data.minMarginPkr
        : derivedMinMarginPkr

    const floor = evaluateQuoteMarginFloor({
      totalRetailPkr: parsed.data.totalRetailPkr,
      totalNetCostPkr: authoritativeNetPkr,
      minMarginPkr: effectiveMinMarginPkr,
    })

    const created = await withTransaction(async (tx) => {
      const [maxRow] = await tx
        .select({
          maxOrder: sql<number>`COALESCE(max(${customerQuoteOptions.optionOrder}), 0)::int`,
        })
        .from(customerQuoteOptions)
        .where(eq(customerQuoteOptions.quoteId, quote.id))

      const nextOrder = (maxRow?.maxOrder ?? 0) + 1

      const [opt] = await tx
        .insert(customerQuoteOptions)
        .values({
          quoteId: quote.id,
          optionOrder: nextOrder,
          label: parsed.data.label,
          sourceKind: parsed.data.sourceKind,
          sourcePackageOptionId,
          sourceGroupTicketId,
          sourceLiveGdsQuoteId,
          primaryRoomTier: parsed.data.primaryRoomTier ?? null,
          roomMixJson: resolvedRoomMix,
          immutableSnapshotJson: immutableSnapshot,
          totalRetailPkr: parsed.data.totalRetailPkr,
          totalNetCostPkr: authoritativeNetPkr,
          marginPkr: floor.marginPkr,
          minAllowedRetailPkr: floor.minAllowedRetailPkr,
          belowMinMargin: floor.belowMinMargin,
          isRecommended: parsed.data.isRecommended,
        })
        .returning()

      if (!opt) {
        throw new Error("customer_quote_options insert returned no row.")
      }

      if (floor.belowMinMargin) {
        await tx
          .update(customerQuotes)
          .set({
            approvedDiscountAt: null,
            approvedDiscountByUserId: null,
            ...(quote.status === "draft"
              ? { status: "pending_discount_approval" as const }
              : {}),
            version: quote.version + 1,
          })
          .where(eq(customerQuotes.id, quote.id))
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "customer_quote_option_added",
        entityType: "customer_quote_option",
        entityId: opt.id,
        afterJson: {
          quoteId: quote.id,
          optionOrder: nextOrder,
          sourceKind: parsed.data.sourceKind,
          totalRetailPkr: parsed.data.totalRetailPkr,
          totalNetCostPkr: authoritativeNetPkr,
          belowMinMargin: floor.belowMinMargin,
        },
      })

      return opt
    })

    revalidatePath("/admin/desk/quotes")
    return {
      ok: true,
      data: redactCustomerQuoteOptionForRole(
        mapOptionRow(created),
        session.user.role
      ),
    }
  } catch (err) {
    console.error("[customer-quotes] addCustomerQuoteOptionAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to add quote option right now. Please try again.",
    }
  }
}

export async function updateCustomerQuoteOptionAction(
  input: unknown
): Promise<CustomerQuoteActionResult<RedactedQuoteOption>> {
  const session = await requireAdmin()
  const isSuperAdmin = session.user.role === "super_admin"
  const parsed = updateQuoteOptionSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Invalid quote option update.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const [existing] = await db
      .select()
      .from(customerQuoteOptions)
      .where(eq(customerQuoteOptions.id, parsed.data.optionId))
      .limit(1)

    if (!existing) {
      return { ok: false, status: 404, error: "Quote option not found." }
    }

    const nextRetail = parsed.data.totalRetailPkr ?? existing.totalRetailPkr
    const existingMinMargin =
      existing.totalNetCostPkr !== null && existing.minAllowedRetailPkr !== null
        ? Math.max(0, existing.minAllowedRetailPkr - existing.totalNetCostPkr)
        : DEFAULT_CUSTOM_QUOTE_MARKUP_PKR
    const effectiveMinMargin =
      isSuperAdmin && parsed.data.minMarginPkr !== undefined
        ? parsed.data.minMarginPkr
        : existingMinMargin

    const floor = evaluateQuoteMarginFloor({
      totalRetailPkr: nextRetail,
      totalNetCostPkr: existing.totalNetCostPkr,
      minMarginPkr: effectiveMinMargin,
    })

    const updated = await withTransaction(async (tx) => {
      const [row] = await tx
        .update(customerQuoteOptions)
        .set({
          ...(parsed.data.label !== undefined ? { label: parsed.data.label } : {}),
          totalRetailPkr: nextRetail,
          marginPkr: floor.marginPkr,
          minAllowedRetailPkr: floor.minAllowedRetailPkr,
          belowMinMargin: floor.belowMinMargin,
          ...(parsed.data.isRecommended !== undefined
            ? { isRecommended: parsed.data.isRecommended }
            : {}),
        })
        .where(eq(customerQuoteOptions.id, existing.id))
        .returning()

      if (!row) {
        throw new Error("customer_quote_options update returned no row.")
      }

      if (floor.belowMinMargin) {
        await tx
          .update(customerQuotes)
          .set({
            approvedDiscountAt: null,
            approvedDiscountByUserId: null,
            status: "pending_discount_approval",
          })
          .where(eq(customerQuotes.id, existing.quoteId))
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "customer_quote_option_updated",
        entityType: "customer_quote_option",
        entityId: row.id,
        beforeJson: {
          totalRetailPkr: existing.totalRetailPkr,
          belowMinMargin: existing.belowMinMargin,
        },
        afterJson: {
          totalRetailPkr: nextRetail,
          belowMinMargin: floor.belowMinMargin,
        },
      })

      return row
    })

    revalidatePath("/admin/desk/quotes")
    return {
      ok: true,
      data: redactCustomerQuoteOptionForRole(
        mapOptionRow(updated),
        session.user.role
      ),
    }
  } catch (err) {
    console.error("[customer-quotes] updateCustomerQuoteOptionAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to update quote option right now.",
    }
  }
}

export async function removeCustomerQuoteOptionAction(
  input: unknown
): Promise<CustomerQuoteActionResult<{ optionId: string }>> {
  const session = await requireAdmin()
  const parsed = removeQuoteOptionSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, status: 422, error: "Invalid quote option ID." }
  }

  try {
    const deleted = await withTransaction(async (tx) => {
      const [row] = await tx
        .delete(customerQuoteOptions)
        .where(eq(customerQuoteOptions.id, parsed.data.optionId))
        .returning({ id: customerQuoteOptions.id, quoteId: customerQuoteOptions.quoteId })

      if (!row) return null

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "customer_quote_option_removed",
        entityType: "customer_quote_option",
        entityId: row.id,
        beforeJson: { quoteId: row.quoteId },
      })

      return row
    })

    if (!deleted) {
      return { ok: false, status: 404, error: "Quote option not found." }
    }

    revalidatePath("/admin/desk/quotes")
    return { ok: true, data: { optionId: deleted.id } }
  } catch (err) {
    console.error("[customer-quotes] removeCustomerQuoteOptionAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to remove quote option right now.",
    }
  }
}

export async function approveCustomerQuoteDiscountAction(
  input: unknown
): Promise<
  CustomerQuoteActionResult<{ quoteId: string; approvedDiscountAtIso: string }>
> {
  let session: Awaited<ReturnType<typeof requireSuperAdmin>>
  try {
    session = await requireSuperAdmin()
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Forbidden: Super Admin required"
    return {
      ok: false,
      status: message.startsWith("Unauthorized") ? 401 : 403,
      error: message,
    }
  }

  const parsed = approveQuoteDiscountSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Invalid discount approval payload.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const now = new Date()
    const updated = await withTransaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(customerQuotes)
        .where(eq(customerQuotes.id, parsed.data.quoteId))
        .limit(1)
      if (!existing) return null

      const nextStatus: CustomerQuoteStatus =
        existing.status === "pending_discount_approval"
          ? "draft"
          : existing.status

      const [row] = await tx
        .update(customerQuotes)
        .set({
          approvedDiscountByUserId: session.user.id,
          approvedDiscountAt: now,
          status: nextStatus,
          version: existing.version + 1,
        })
        .where(eq(customerQuotes.id, existing.id))
        .returning()

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "customer_quote_discount_approved",
        entityType: "customer_quote",
        entityId: existing.id,
        afterJson: {
          quoteCode: existing.quoteCode,
          approvedDiscountAtIso: now.toISOString(),
          approvalNote: parsed.data.approvalNote ?? null,
        },
      })

      return row
    })

    if (!updated) {
      return { ok: false, status: 404, error: "Customer quote not found." }
    }

    revalidatePath("/admin/desk/quotes")
    revalidatePath("/admin")
    return {
      ok: true,
      data: {
        quoteId: updated.id,
        approvedDiscountAtIso: now.toISOString(),
      },
    }
  } catch (err) {
    console.error(
      "[customer-quotes] approveCustomerQuoteDiscountAction failed:",
      err
    )
    return {
      ok: false,
      status: 500,
      error: "Unable to approve quote discount right now.",
    }
  }
}

export async function sendCustomerQuoteAction(
  input: unknown
): Promise<CustomerQuoteActionResult<SentCustomerQuoteResult>> {
  const session = await requireAdmin()
  const isSuperAdmin = session.user.role === "super_admin"
  const parsed = sendCustomerQuoteSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, status: 422, error: "Invalid quote ID." }
  }

  try {
    const [quoteRow] = await db
      .select({
        quote: customerQuotes,
        customerName: customers.fullName,
        customerWhatsapp: customers.whatsappE164,
        customerPhone: customers.phoneE164,
      })
      .from(customerQuotes)
      .innerJoin(customers, eq(customerQuotes.customerId, customers.id))
      .where(eq(customerQuotes.id, parsed.data.quoteId))
      .limit(1)

    if (!quoteRow) {
      return { ok: false, status: 404, error: "Customer quote not found." }
    }

    const options = await db
      .select()
      .from(customerQuoteOptions)
      .where(eq(customerQuoteOptions.quoteId, quoteRow.quote.id))
      .orderBy(asc(customerQuoteOptions.optionOrder))

    if (options.length === 0) {
      return {
        ok: false,
        status: 422,
        error: "Add at least one option before sending this quote.",
      }
    }

    const hasBelowFloorOption = options.some((opt) => opt.belowMinMargin)
    const needsApproval =
      hasBelowFloorOption && quoteRow.quote.approvedDiscountAt === null

    if (needsApproval && !isSuperAdmin) {
      // Strictly zero net-cost / shortfall leakage (`T-061`, `UX-RT-02`)
      return {
        ok: false,
        status: 403,
        error:
          "One or more quote options are below agency floor. Request Super Admin discount approval before sending.",
      }
    }

    const now = new Date()
    await withTransaction(async (tx) => {
      await tx
        .update(customerQuotes)
        .set({
          status: "sent",
          ...(needsApproval && isSuperAdmin
            ? {
                approvedDiscountByUserId: session.user.id,
                approvedDiscountAt: now,
              }
            : {}),
          version: quoteRow.quote.version + 1,
        })
        .where(eq(customerQuotes.id, quoteRow.quote.id))

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "customer_quote_sent",
        entityType: "customer_quote",
        entityId: quoteRow.quote.id,
        afterJson: {
          quoteCode: quoteRow.quote.quoteCode,
          optionCount: options.length,
          autoApprovedBySuperAdmin: needsApproval && isSuperAdmin,
        },
      })
    })

    const sharePath = `/quote/${quoteRow.quote.publicShareToken}`
    const summaryLines = options
      .slice(0, 3)
      .map(
        (opt, idx) =>
          `Option ${String.fromCharCode(65 + idx)}: ${scrubAdminTextForStaff(opt.label)} — PKR ${opt.totalRetailPkr.toLocaleString("en-US")}`
      )
    const waMessage = [
      `Assalam-o-Alaikum ${quoteRow.customerName},`,
      `Your customized Al Ramlah Travels quote (${quoteRow.quote.quoteCode}) is ready:`,
      ...summaryLines,
      `View full quote details: https://alramlahtravels.com${sharePath}`,
    ].join("\n")
    const waMeHref = toWaMeUrl(
      quoteRow.customerWhatsapp ?? quoteRow.customerPhone,
      waMessage
    )

    revalidatePath("/admin/desk/quotes")
    revalidatePath("/admin")

    return {
      ok: true,
      data: {
        quoteId: quoteRow.quote.id,
        status: "sent",
        sharePath,
        waMeHref,
      },
    }
  } catch (err) {
    console.error("[customer-quotes] sendCustomerQuoteAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to send customer quote right now. Please try again.",
    }
  }
}
