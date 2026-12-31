import crypto from "node:crypto"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { and, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm"
import { normalizePhoneE164 } from "../lib/phone"
import { resolveGuardedScriptDatabaseUrl } from "../scripts/_guard"
import type {
  NewBookingFulfillmentLine,
  NewCustomer,
  NewHotelRateCard,
  NewSupplier,
  NewTransportRateCard,
  NewVisaRateCard,
} from "./schema"

export const DIRECT_ADHOC_SUPPLIER_SLUG = "direct_adhoc"

export interface BackfillV2Counts {
  suppliersUpserted: number
  rateLimitStatesEnsured: number
  customersUpserted: number
  applicationsLinked: number
  contactMessagesLinked: number
  visaRateCardsUpserted: number
  transportRateCardsUpserted: number
  hotelRateCardsUpserted: number
  fulfillmentLinesInserted: number
  seatsHeldBackfilled: number
}

export interface RunV2BackfillOptions {
  argv?: readonly string[]
  closePool?: boolean
}

const V2_CANDIDATE_SUPPLIER_SEEDS: readonly NewSupplier[] = [
  {
    name: "Direct / Ad-Hoc Contracts",
    slug: DIRECT_ADHOC_SUPPLIER_SLUG,
    codePrefix: "ART",
    vendorAdapter: "manual",
    supplierTier: "direct",
    priorityRank: 1,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Manual direct contracts and agency-negotiated hotel, visa, and transport rate cards.",
    requiresPortal2fa: false,
    autoPublishPackages: false,
    autoPublishTickets: false,
    autoPublishNewItems: false,
    isActive: true,
  },
  {
    name: "TravelsNetwork.pk GDS",
    slug: "travelsnetwork",
    codePrefix: "TNP",
    vendorAdapter: "travelsnetwork_gds",
    supplierTier: "consolidator",
    priorityRank: 30,
    defaultPriceBasis: "commission_gross",
    supportsCommissionDeduction: true,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: "On-demand multi-provider GDS/NDC live flight quotes.",
    requiresPortal2fa: false,
    autoPublishPackages: false,
    autoPublishTickets: false,
    autoPublishNewItems: false,
    isActive: false,
  },
  {
    name: "Al-Haider Travels",
    slug: "alhaider",
    codePrefix: "AHD",
    vendorAdapter: "alhaider_mcp",
    supplierTier: "direct",
    priorityRank: 25,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    requiresPortal2fa: false,
    autoPublishPackages: false,
    autoPublishTickets: false,
    autoPublishNewItems: false,
    isActive: false,
  },
  {
    name: "Al-Saboor Travels",
    slug: "alsaboor",
    codePrefix: "ASB",
    vendorAdapter: "alsaboor_mcp",
    supplierTier: "direct",
    priorityRank: 22,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    requiresPortal2fa: false,
    autoPublishPackages: false,
    autoPublishTickets: false,
    autoPublishNewItems: false,
    isActive: false,
  },
  {
    name: "MCT Travels",
    slug: "mct",
    codePrefix: "MCT",
    vendorAdapter: "mct_mcp",
    supplierTier: "consolidator",
    priorityRank: 32,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    requiresPortal2fa: false,
    autoPublishPackages: false,
    autoPublishTickets: false,
    autoPublishNewItems: false,
    isActive: false,
  },
  {
    name: "Amaar Shoaib Travels",
    slug: "amaarshoaib",
    codePrefix: "AMS",
    vendorAdapter: "amaarshoaib_mcp",
    supplierTier: "consolidator",
    priorityRank: 38,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    requiresPortal2fa: false,
    autoPublishPackages: false,
    autoPublishTickets: false,
    autoPublishNewItems: false,
    isActive: false,
  },
]

export function buildV2CandidateSupplierSeeds(): NewSupplier[] {
  return V2_CANDIDATE_SUPPLIER_SEEDS.map((seed) => ({ ...seed }))
}

export interface LeadCustomerInput {
  readonly fullName: string
  readonly phone: string | null | undefined
  readonly whatsapp?: string | null
  readonly email?: string | null
  readonly city?: string | null
  readonly assignedStaffId?: string | null
  readonly utmSource?: string | null
  readonly utmMedium?: string | null
  readonly utmCampaign?: string | null
  readonly utmContent?: string | null
  readonly utmTerm?: string | null
  readonly landingPage?: string | null
  readonly httpReferrer?: string | null
}

export function buildCustomerCodeFromPhoneE164(phoneE164: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(phoneE164.trim())
    .digest("hex")
    .slice(0, 12)
    .toUpperCase()
  return `ART-CUST-${hash}`
}

export function buildCustomerRecordFromLead(
  input: LeadCustomerInput
): NewCustomer | null {
  const phoneE164 = normalizePhoneE164(input.phone)
  if (!phoneE164) {
    return null
  }
  const normalizedWhatsapp = normalizePhoneE164(input.whatsapp)
  const cleanName = input.fullName.trim() || "Walk-In Pilgrim"
  const cleanEmail = input.email?.trim() || null
  const cleanCity = input.city?.trim() || null

  return {
    customerCode: buildCustomerCodeFromPhoneE164(phoneE164),
    fullName: cleanName,
    phoneE164,
    whatsappE164: normalizedWhatsapp || phoneE164,
    secondaryPhonesJson: [],
    email: cleanEmail,
    city: cleanCity,
    country: "Pakistan",
    customerType: "individual",
    assignedStaffId: input.assignedStaffId ?? null,
    utmSource: input.utmSource ?? null,
    utmMedium: input.utmMedium ?? null,
    utmCampaign: input.utmCampaign ?? null,
    utmContent: input.utmContent ?? null,
    utmTerm: input.utmTerm ?? null,
    landingPage: input.landingPage ?? null,
    httpReferrer: input.httpReferrer ?? null,
  }
}

export interface LegacyVisaRateInput {
  readonly tier: "short_term" | "long_term"
  readonly pricePkr: number
  readonly priceSar: number
}

export function buildBackfillVisaRateCard(
  directAdhocSupplierId: string,
  visaRate: LegacyVisaRateInput
): NewVisaRateCard {
  const durationBand =
    visaRate.tier === "short_term" ? "short_term_30d" : "long_term_90d"
  const safePkr = Math.max(0, Math.round(visaRate.pricePkr))
  const exceedsCap = safePkr > 200_000

  return {
    supplierId: directAdhocSupplierId,
    vendorRateRef: `legacy-visa-rates-${visaRate.tier}`,
    visaBundleType: "visa_only",
    durationBand,
    currency: "PKR",
    adultPayable: safePkr,
    childPayable: safePkr,
    infantPayable: null,
    retailStandalonePkr: safePkr,
    dateScope: "unbounded_base",
    validFrom: null,
    validUntil: null,
    isPeakOverride: false,
    hygieneStatus: exceedsCap ? "quarantined" : "active",
    quarantineReason: exceedsCap
      ? `Legacy visa_rates.${visaRate.tier} PKR ${safePkr} exceeds 200000 typo cap`
      : null,
  }
}

export interface LegacyTransportRateInput {
  readonly sectorId: string
  readonly vehicleId: string
  readonly rateSar: number
  readonly ratePkrOverride: number | null
  readonly routeLabel?: string | null
  readonly routeCode?: string | null
  readonly originCity?: string | null
  readonly destinationCity?: string | null
}

export function buildBackfillTransportRateCard(
  directAdhocSupplierId: string,
  rate: LegacyTransportRateInput
): NewTransportRateCard | null {
  const useSar = rate.rateSar > 0
  const amount = useSar ? rate.rateSar : (rate.ratePkrOverride ?? 0)
  if (!Number.isFinite(amount) || amount <= 0) {
    return null
  }

  return {
    supplierId: directAdhocSupplierId,
    vendorRateRef: `legacy-transport-${rate.sectorId}-${rate.vehicleId}`,
    sectorId: rate.sectorId,
    serviceKind: "point_to_point",
    routeCode: rate.routeCode ?? null,
    routeLabel:
      rate.routeLabel?.trim() ||
      `Legacy Sector ${rate.sectorId.slice(0, 8)}`,
    originCity: rate.originCity ?? null,
    destinationCity: rate.destinationCity ?? null,
    isDirected: true,
    vehicleId: rate.vehicleId,
    bookingMode: "private_vehicle",
    currency: useSar ? "SAR" : "PKR",
    vendorPayableAmount: amount,
    dateScope: "unbounded_base",
    validFrom: null,
    validUntil: null,
    isPeakOverride: false,
    hygieneStatus: "active",
    quarantineReason: null,
  }
}

export interface LegacyHotelTariffInput {
  readonly id: string
  readonly city: "makkah" | "madinah"
  readonly name: string
  readonly sharingPriceSar: number
  readonly roomPriceSar: number
  readonly quadPriceSar: number
  readonly triplePriceSar: number
  readonly doublePriceSar: number
}

export function buildBackfillHotelRateCards(
  directAdhocSupplierId: string,
  hotel: LegacyHotelTariffInput
): NewHotelRateCard[] {
  const tiers: ReadonlyArray<{
    refSuffix: string
    label: string
    roomKind: "sharing_bed" | "private_room"
    pricingBasis: "per_bed_night" | "per_room_night"
    minOccupancy: number
    maxOccupancy: number
    amount: number
  }> = [
    {
      refSuffix: "sharing",
      label: "Sharing Bed (Legacy)",
      roomKind: "sharing_bed",
      pricingBasis: "per_bed_night",
      minOccupancy: 1,
      maxOccupancy: 1,
      amount: hotel.sharingPriceSar,
    },
    {
      refSuffix: "room",
      label: "Standard Room (Legacy)",
      roomKind: "private_room",
      pricingBasis: "per_room_night",
      minOccupancy: 1,
      maxOccupancy: 4,
      amount: hotel.roomPriceSar,
    },
    {
      refSuffix: "quad",
      label: "Quad Room (Legacy)",
      roomKind: "private_room",
      pricingBasis: "per_room_night",
      minOccupancy: 4,
      maxOccupancy: 4,
      amount: hotel.quadPriceSar,
    },
    {
      refSuffix: "triple",
      label: "Triple Room (Legacy)",
      roomKind: "private_room",
      pricingBasis: "per_room_night",
      minOccupancy: 3,
      maxOccupancy: 3,
      amount: hotel.triplePriceSar,
    },
    {
      refSuffix: "double",
      label: "Double Room (Legacy)",
      roomKind: "private_room",
      pricingBasis: "per_room_night",
      minOccupancy: 2,
      maxOccupancy: 2,
      amount: hotel.doublePriceSar,
    },
  ]

  const rows: NewHotelRateCard[] = []
  for (const tier of tiers) {
    if (!Number.isFinite(tier.amount) || tier.amount <= 0) continue
    rows.push({
      supplierId: directAdhocSupplierId,
      hotelId: hotel.id,
      city: hotel.city,
      poolLabel: null,
      zoneDistanceMaxMeters: null,
      vendorRateRef: `legacy-hotel-${hotel.id}-${tier.refSuffix}`,
      vendorRoomLabel: `${hotel.name} — ${tier.label}`,
      roomKind: tier.roomKind,
      minOccupancy: tier.minOccupancy,
      maxOccupancy: tier.maxOccupancy,
      pricingBasis: tier.pricingBasis,
      mealPlan: "room_only",
      propertyGuarantee: "exact",
      currency: "SAR",
      vendorPayableAmount: tier.amount,
      taxMode: "inclusive",
      taxMultiplier: 1,
      dateScope: "unbounded_base",
      validFrom: null,
      validUntil: null,
      weekdayMask: 127,
      isPeakOverride: false,
      hygieneStatus: "active",
      quarantineReason: null,
    })
  }
  return rows
}

export interface LegacyApplicationFulfillmentInput {
  readonly id: string
  readonly referenceNumber: string
  readonly source: "custom_builder" | "group_booking" | "hajj_inquiry" | "group_ticket"
  readonly status: string
  readonly supplierId: string | null
  readonly supplierPnr: string | null
  readonly vendorExternalRefSnapshot: string | null
  readonly supplierNetCostPkr: number
}

export function buildBackfillFulfillmentLine(
  app: LegacyApplicationFulfillmentInput,
  fallbackSupplierId: string
): NewBookingFulfillmentLine | null {
  const hasSupplier = Boolean(app.supplierId)
  const hasNetCost = app.supplierNetCostPkr > 0
  if (!hasSupplier && !hasNetCost) {
    return null
  }

  const resolvedSupplierId = app.supplierId ?? fallbackSupplierId
  const lineKind =
    app.source === "group_ticket" ? "flight_group" : "umrah_package"
  const netPkr = Math.max(0, Math.round(app.supplierNetCostPkr || 0))
  const payableStatus = app.status === "cancelled" ? "cancelled" : "unpaid"

  return {
    applicationId: app.id,
    supplierId: resolvedSupplierId,
    lineKind,
    description: `Legacy ${app.source} (${app.referenceNumber})`,
    supplierBookingRef:
      app.supplierPnr?.trim() || app.vendorExternalRefSnapshot?.trim() || null,
    seatFulfillmentMode: "held_allotment",
    currency: "PKR",
    netPayableAmount: netPkr,
    roeAtBooking: 1,
    netPayablePkr: netPkr,
    paidToSupplierPkr: 0,
    payableStatus,
    quoteDriftPkr: 0,
    supplierCancellationFeePkr: 0,
    supplierRefundReceivedPkr: 0,
    fxVariancePkr: 0,
    version: 1,
    notes: "Backfilled idempotently from V1 applications table (Spec 0078).",
  }
}

export async function runV2Backfill(
  options?: RunV2BackfillOptions
): Promise<BackfillV2Counts> {
  const argv = options?.argv ?? process.argv
  resolveGuardedScriptDatabaseUrl(argv)

  const [{ closeDatabasePool, db }, schema] = await Promise.all([
    import("./index"),
    import("./schema"),
  ])

  const counts: BackfillV2Counts = {
    suppliersUpserted: 0,
    rateLimitStatesEnsured: 0,
    customersUpserted: 0,
    applicationsLinked: 0,
    contactMessagesLinked: 0,
    visaRateCardsUpserted: 0,
    transportRateCardsUpserted: 0,
    hotelRateCardsUpserted: 0,
    fulfillmentLinesInserted: 0,
    seatsHeldBackfilled: 0,
  }

  try {
    // 1. Seed `direct_adhoc` + 5 inactive V2 candidate suppliers + rate-limit state rows
    const supplierSeeds = buildV2CandidateSupplierSeeds()
    for (const seed of supplierSeeds) {
      const inserted = await db
        .insert(schema.suppliers)
        .values(seed)
        .onConflictDoNothing({ target: schema.suppliers.slug })
        .returning({ id: schema.suppliers.id })
      if (inserted.length > 0) {
        counts.suppliersUpserted++
      }
    }

    const allSuppliers = await db
      .select({ id: schema.suppliers.id, slug: schema.suppliers.slug })
      .from(schema.suppliers)

    const directAdhoc = allSuppliers.find(
      (row) => row.slug === DIRECT_ADHOC_SUPPLIER_SLUG
    )
    if (!directAdhoc) {
      throw new Error(
        `Failed to resolve "${DIRECT_ADHOC_SUPPLIER_SLUG}" supplier after upsert.`
      )
    }

    for (const sup of allSuppliers) {
      const inserted = await db
        .insert(schema.vendorRateLimitState)
        .values({ supplierId: sup.id })
        .onConflictDoNothing({
          target: schema.vendorRateLimitState.supplierId,
        })
        .returning({ supplierId: schema.vendorRateLimitState.supplierId })
      if (inserted.length > 0) {
        counts.rateLimitStatesEnsured++
      }
    }

    // 2. Backfill `customers` from `applications` & `contact_messages`
    const appsForCustomers = await db
      .select({
        id: schema.applications.id,
        customerId: schema.applications.customerId,
        customerName: schema.applications.customerName,
        customerPhone: schema.applications.customerPhone,
        customerWhatsapp: schema.applications.customerWhatsapp,
        customerEmail: schema.applications.customerEmail,
        customerCity: schema.applications.customerCity,
        assignedStaffUserId: schema.applications.assignedStaffUserId,
        utmSource: schema.applications.utmSource,
        utmMedium: schema.applications.utmMedium,
        utmCampaign: schema.applications.utmCampaign,
        utmContent: schema.applications.utmContent,
        utmTerm: schema.applications.utmTerm,
        landingPage: schema.applications.landingPage,
        httpReferrer: schema.applications.httpReferrer,
      })
      .from(schema.applications)

    const msgsForCustomers = await db
      .select({
        id: schema.contactMessages.id,
        customerId: schema.contactMessages.customerId,
        name: schema.contactMessages.name,
        phone: schema.contactMessages.phone,
        whatsapp: schema.contactMessages.whatsapp,
        email: schema.contactMessages.email,
        utmSource: schema.contactMessages.utmSource,
        utmMedium: schema.contactMessages.utmMedium,
        utmCampaign: schema.contactMessages.utmCampaign,
        utmContent: schema.contactMessages.utmContent,
        utmTerm: schema.contactMessages.utmTerm,
        landingPage: schema.contactMessages.landingPage,
        httpReferrer: schema.contactMessages.httpReferrer,
      })
      .from(schema.contactMessages)

    const candidateCustomerMap = new Map<string, NewCustomer>()
    for (const app of appsForCustomers) {
      const record = buildCustomerRecordFromLead({
        fullName: app.customerName,
        phone: app.customerPhone,
        whatsapp: app.customerWhatsapp,
        email: app.customerEmail,
        city: app.customerCity,
        assignedStaffId: app.assignedStaffUserId,
        utmSource: app.utmSource,
        utmMedium: app.utmMedium,
        utmCampaign: app.utmCampaign,
        utmContent: app.utmContent,
        utmTerm: app.utmTerm,
        landingPage: app.landingPage,
        httpReferrer: app.httpReferrer,
      })
      if (record && !candidateCustomerMap.has(record.phoneE164)) {
        candidateCustomerMap.set(record.phoneE164, record)
      }
    }

    for (const msg of msgsForCustomers) {
      const record = buildCustomerRecordFromLead({
        fullName: msg.name,
        phone: msg.phone,
        whatsapp: msg.whatsapp,
        email: msg.email,
        utmSource: msg.utmSource,
        utmMedium: msg.utmMedium,
        utmCampaign: msg.utmCampaign,
        utmContent: msg.utmContent,
        utmTerm: msg.utmTerm,
        landingPage: msg.landingPage,
        httpReferrer: msg.httpReferrer,
      })
      if (record && !candidateCustomerMap.has(record.phoneE164)) {
        candidateCustomerMap.set(record.phoneE164, record)
      }
    }

    for (const record of candidateCustomerMap.values()) {
      const inserted = await db
        .insert(schema.customers)
        .values(record)
        .onConflictDoNothing({ target: schema.customers.phoneE164 })
        .returning({ id: schema.customers.id })
      if (inserted.length > 0) {
        counts.customersUpserted++
      }
    }

    const existingCustomers = await db
      .select({
        id: schema.customers.id,
        phoneE164: schema.customers.phoneE164,
      })
      .from(schema.customers)
    const customerIdByPhone = new Map<string, string>(
      existingCustomers.map((c) => [c.phoneE164, c.id])
    )

    for (const app of appsForCustomers) {
      if (app.customerId) continue
      const phoneE164 = normalizePhoneE164(app.customerPhone)
      const matchedCustomerId = phoneE164
        ? customerIdByPhone.get(phoneE164)
        : undefined
      if (!matchedCustomerId) continue
      await db
        .update(schema.applications)
        .set({ customerId: matchedCustomerId })
        .where(
          and(
            eq(schema.applications.id, app.id),
            isNull(schema.applications.customerId)
          )
        )
      counts.applicationsLinked++
    }

    for (const msg of msgsForCustomers) {
      if (msg.customerId) continue
      const phoneE164 = normalizePhoneE164(msg.phone)
      const matchedCustomerId = phoneE164
        ? customerIdByPhone.get(phoneE164)
        : undefined
      if (!matchedCustomerId) continue
      await db
        .update(schema.contactMessages)
        .set({ customerId: matchedCustomerId })
        .where(
          and(
            eq(schema.contactMessages.id, msg.id),
            isNull(schema.contactMessages.customerId)
          )
        )
      counts.contactMessagesLinked++
    }

    // 3. Legacy V1 rate tables (`visa_rates`, `transport_rates`, flat `hotels` tariffs)
    // were removed in Migration 0021 (`Spec 0087`); D-10 rate cards are now seeded directly by `seed.ts` / `seed-v2.ts`.

    // 4. Backfill `booking_fulfillment_lines` + `seats_currently_held`
    const existingLines = await db
      .select({
        applicationId: schema.bookingFulfillmentLines.applicationId,
        lineKind: schema.bookingFulfillmentLines.lineKind,
        supplierId: schema.bookingFulfillmentLines.supplierId,
      })
      .from(schema.bookingFulfillmentLines)
    const existingLineKeys = new Set<string>(
      existingLines.map(
        (l) => `${l.applicationId}::${l.lineKind}::${l.supplierId}`
      )
    )

    const appsForFulfillment = await db
      .select({
        id: schema.applications.id,
        referenceNumber: schema.applications.referenceNumber,
        source: schema.applications.source,
        status: schema.applications.status,
        supplierId: schema.applications.supplierId,
        supplierPnr: schema.applications.supplierPnr,
        vendorExternalRefSnapshot:
          schema.applications.vendorExternalRefSnapshot,
        supplierNetCostPkr: schema.applications.supplierNetCostPkr,
      })
      .from(schema.applications)
      .where(
        or(
          isNotNull(schema.applications.supplierId),
          gt(schema.applications.supplierNetCostPkr, 0)
        )
      )

    for (const app of appsForFulfillment) {
      const line = buildBackfillFulfillmentLine(app, directAdhoc.id)
      if (!line) continue
      const key = `${line.applicationId}::${line.lineKind}::${line.supplierId}`
      if (existingLineKeys.has(key)) continue
      await db.insert(schema.bookingFulfillmentLines).values(line)
      existingLineKeys.add(key)
      counts.fulfillmentLinesInserted++
    }

    const seatsUpdated = await db
      .update(schema.applications)
      .set({ seatsCurrentlyHeld: sql`${schema.applications.bedAndSeatCount}` })
      .where(
        and(
          eq(schema.applications.status, "approved"),
          eq(schema.applications.seatsCurrentlyHeld, 0),
          or(
            isNotNull(schema.applications.flightGroupId),
            isNotNull(schema.applications.groupTicketId)
          )
        )
      )
      .returning({ id: schema.applications.id })
    counts.seatsHeldBackfilled = seatsUpdated.length

    return counts
  } finally {
    if (options?.closePool !== false) {
      await closeDatabasePool()
    }
  }
}

const isBackfillEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isBackfillEntrypoint) {
  runV2Backfill()
    .then((counts) => {
      console.log("✅ V2 additive backfill completed:", JSON.stringify(counts))
      process.exit(0)
    })
    .catch((error: unknown) => {
      console.error("❌ V2 additive backfill failed:", error)
      process.exit(1)
    })
}
