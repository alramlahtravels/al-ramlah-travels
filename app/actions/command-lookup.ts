"use server"

import { revalidatePath } from "next/cache"
import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm"
import { z } from "zod"

import { db, withTransaction, type DbOrTx } from "@/db"
import * as schema from "@/db/schema"
import { recordAuditLog } from "@/lib/audit-log"
import { requireAdmin } from "@/lib/auth-guard"
import { allocateUniqueReferenceNumber } from "@/lib/domain/application-reference"
import {
  captureGroupPackageSnapshotTx,
  captureGroupTicketSnapshotTx,
} from "@/lib/domain/inquiry-snapshot"
import { computeDefaultDepositRequiredPkr } from "@/lib/domain/payment-ledger"
import { PILGRIM_DOCUMENT_TYPES } from "@/lib/domain/pilgrim-documents"
import { getVendorSqlPrefixPattern } from "@/lib/domain/vendor-registry"
import { parsePhoneE164 } from "@/lib/phone"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"

const VENDOR_SQL_PREFIX_PATTERN = getVendorSqlPrefixPattern()

export interface CommandLookupItem {
  id: string
  sourceKind?: "group_departure" | "group_ticket"
  postCode: string
  cardNumber: string
  flyerTitle: string
  supplierName: string
  supplierPrefix: string
  airlineName: string
  durationDays: number
  outboundFlightNo: string
  outboundDateLabel: string
  outboundRoute: string
  returnFlightNo: string
  returnDateLabel: string
  makkahHotelName: string
  makkahNights: string
  makkahDistanceLabel: string
  madinahHotelName: string
  madinahNights: string
  madinahDistanceLabel: string
  retailSharingPkr: number
  retailQuadPkr: number
  retailTriplePkr: number
  retailDoublePkr: number
  quintPricePkr?: number
  adultPricePkr?: number
  childPricePkr?: number
  infantPricePkr?: number
  netSharingPkr: number
  commissionPkr: number
  spotlightPosterUrl: string | null
  multiSheetImageUrl: string | null
  availableSeats?: number | null
}

const searchQuerySchema = z.string().max(120)

const convertCommandLookupSchema = z.object({
  packageItemId: z.string().uuid("Invalid inventory ID"),
  sourceKind: z
    .enum(["group_departure", "group_ticket"])
    .default("group_departure"),
  customerName: z
    .string()
    .trim()
    .min(2, "Customer name must be at least 2 characters")
    .max(120),
  customerPhone: z.string().trim().min(7, "Enter a valid phone number").max(32),
  customerCity: z.string().trim().min(2).max(80).default("Lahore"),
  selectedRoomType: z
    .enum(["sharing", "quint", "quad", "triple", "double"])
    .default("sharing"),
  adults: z.coerce
    .number()
    .int()
    .min(1, "At least 1 adult is required")
    .max(50),
  children: z.coerce.number().int().min(0).max(50).default(0),
  infants: z.coerce.number().int().min(0).max(20).default(0),
})

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&")
}

function getTodayPktIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

function formatHotelZoneLabel(
  hotelDistanceLabel: string | null | undefined,
  snapshotMeters: number | null | undefined,
  isShuttle: boolean
): string {
  if (hotelDistanceLabel) return hotelDistanceLabel
  if (isShuttle) {
    return snapshotMeters && snapshotMeters > 0
      ? `${snapshotMeters}m Shuttle`
      : "Dedicated Shuttle"
  }
  if (snapshotMeters !== null && snapshotMeters !== undefined) {
    return `${snapshotMeters}m Haram`
  }
  return "Haramain Zone"
}

function coerceAirportCode(val: string | null | undefined): "JED" | "MED" | null {
  if (val === "JED" || val === "MED") return val
  return null
}

type DerivedCitySequence =
  | "makkah_madinah"
  | "madinah_makkah"
  | "makkah_only"
  | "madinah_only"

function resolveGroupDepartureFlightRouting(input: {
  packageMode: "with_flight" | "land_only"
  makkahNights: number
  madinahNights: number
  routingNote: string | null | undefined
  flightScheduleSummary: string | null | undefined
  depCityCode: string | null | undefined
}): {
  isLandOnly: boolean
  citySequence: DerivedCitySequence | null
  entryAirport: "JED" | "MED" | null
  exitAirport: "JED" | "MED" | null
  outboundRoute: string
} {
  if (input.packageMode === "land_only") {
    return {
      isLandOnly: true,
      citySequence: null,
      entryAirport: null,
      exitAirport: null,
      outboundRoute: "Land Only (No Flight)",
    }
  }

  const combinedRouting = `${input.routingNote ?? ""} ${input.flightScheduleSummary ?? ""}`
  const firstAirportToken = /\b(JED|MED)\b/i.exec(combinedRouting)?.[1]?.toUpperCase()
  const isMadinahFirst =
    firstAirportToken === "MED" ||
    /madinah[-_\s]*(?:first|makkah)/i.test(combinedRouting) ||
    (input.makkahNights === 0 && input.madinahNights > 0)

  const citySeq: DerivedCitySequence = isMadinahFirst
    ? input.makkahNights > 0
      ? "madinah_makkah"
      : "madinah_only"
    : input.madinahNights > 0
      ? "makkah_madinah"
      : "makkah_only"

  const entryAirport: "JED" | "MED" =
    citySeq === "madinah_makkah" || citySeq === "madinah_only" ? "MED" : "JED"
  const exitAirport: "JED" | "MED" =
    citySeq === "madinah_makkah"
      ? "JED"
      : citySeq === "makkah_madinah"
        ? "MED"
        : entryAirport
  const cityCode = (input.depCityCode || "LHE").trim().toUpperCase()

  return {
    isLandOnly: false,
    citySequence: citySeq,
    entryAirport,
    exitAirport,
    outboundRoute: `${cityCode} - ${entryAirport}`,
  }
}

async function insertInitialTravellerSlotsTx(
  tx: DbOrTx,
  applicationId: string,
  passengers: { adults: number; children: number; infants: number },
  now: Date
): Promise<void> {
  const adults = Math.max(0, Math.floor(passengers.adults))
  const children = Math.max(0, Math.floor(passengers.children))
  const infants = Math.max(0, Math.floor(passengers.infants))

  const slots: Array<{
    applicationId: string
    slotIndex: number
    category: "adult" | "child" | "infant"
    categoryOrdinal: number
    createdAt: Date
    updatedAt: Date
  }> = []

  let slotIndex = 1
  for (let i = 1; i <= adults; i++) {
    slots.push({
      applicationId,
      slotIndex: slotIndex++,
      category: "adult",
      categoryOrdinal: i,
      createdAt: now,
      updatedAt: now,
    })
  }
  for (let i = 1; i <= children; i++) {
    slots.push({
      applicationId,
      slotIndex: slotIndex++,
      category: "child",
      categoryOrdinal: i,
      createdAt: now,
      updatedAt: now,
    })
  }
  for (let i = 1; i <= infants; i++) {
    slots.push({
      applicationId,
      slotIndex: slotIndex++,
      category: "infant",
      categoryOrdinal: i,
      createdAt: now,
      updatedAt: now,
    })
  }

  if (slots.length === 0) return

  const insertedTravellers = await tx
    .insert(schema.applicationTravellers)
    .values(slots)
    .onConflictDoNothing()
    .returning({ id: schema.applicationTravellers.id })

  const docsToInsert: Array<typeof schema.applicationDocuments.$inferInsert> =
    []
  for (const trav of insertedTravellers) {
    for (const docType of PILGRIM_DOCUMENT_TYPES) {
      docsToInsert.push({
        applicationId,
        travellerId: trav.id,
        docType,
        status: "missing",
        createdAt: now,
        updatedAt: now,
      })
    }
  }

  if (docsToInsert.length > 0) {
    await tx
      .insert(schema.applicationDocuments)
      .values(docsToInsert)
      .onConflictDoNothing()
  }
}

/**
 * Global Command+K (`Cmd+K`) Inventory Reverse-Lookup Action (`T-024`, `T-061`, `Spec 0032`).
 * Queries active upcoming `group_departures` + `group_packages` and standalone `group_tickets`.
 * Enforces strict `T-061` wholesale redaction (`netSharingPkr: 0`, `commissionPkr: 0`) for `staff`.
 */
export async function searchPostPackagesCommandAction(
  query: string
): Promise<CommandLookupItem[]> {
  const session = await requireAdmin()
  const isSuperAdmin = session.user.role === "super_admin"

  const parsedQuery = searchQuerySchema.safeParse(query ?? "")
  const q = (parsedQuery.success ? parsedQuery.data : "").trim()
  const escaped = escapeIlikePattern(q)
  const ilikeTerm = `%${escaped}%`
  const cleanNumeric = q.replace(/[^\d]/g, "")
  const numericPrice =
    cleanNumeric.length >= 4 ? Number.parseInt(cleanNumeric, 10) : 0
  const hasPriceSearch = Number.isFinite(numericPrice) && numericPrice > 0
  const todayPkt = getTodayPktIsoDate()

  // 1. Search upcoming active Group Departures + Packages
  const groupSearchConditions = [
    eq(schema.groupPackages.isActive, true),
    inArray(schema.groupDepartures.status, ["open", "filling_fast"]),
    gte(schema.groupDepartures.departureDate, todayPkt),
  ]

  if (q.length > 0) {
    const groupPredicates = [
      isSuperAdmin
        ? sql`${schema.groupDepartures.batchCode} ILIKE ${ilikeTerm} ESCAPE '\\'`
        : sql`REGEXP_REPLACE(${schema.groupDepartures.batchCode}, '${sql.raw(VENDOR_SQL_PREFIX_PATTERN)}', 'ART-', 'i') ILIKE ${ilikeTerm} ESCAPE '\\'`,
      sql`${schema.groupPackages.title} ILIKE ${ilikeTerm} ESCAPE '\\'`,
      sql`${schema.groupPackages.slug} ILIKE ${ilikeTerm} ESCAPE '\\'`,
      sql`COALESCE(${schema.groupPackages.makkahHotelNameSnapshot}, '') ILIKE ${ilikeTerm} ESCAPE '\\'`,
      sql`COALESCE(${schema.groupPackages.madinahHotelNameSnapshot}, '') ILIKE ${ilikeTerm} ESCAPE '\\'`,
      sql`COALESCE(${schema.airlines.name}, '') ILIKE ${ilikeTerm} ESCAPE '\\'`,
      ...(isSuperAdmin
        ? [
            sql`COALESCE(${schema.suppliers.name}, '') ILIKE ${ilikeTerm} ESCAPE '\\'`,
            sql`COALESCE(${schema.suppliers.codePrefix}, '') ILIKE ${ilikeTerm} ESCAPE '\\'`,
          ]
        : []),
    ]
    if (hasPriceSearch) {
      groupPredicates.push(
        eq(schema.groupPackages.sharingPricePkr, numericPrice),
        eq(schema.groupPackages.quintPricePkr, numericPrice),
        eq(schema.groupPackages.quadPricePkr, numericPrice),
        eq(schema.groupPackages.triplePricePkr, numericPrice),
        eq(schema.groupPackages.doublePricePkr, numericPrice),
        eq(schema.groupDepartures.sharingPriceOverridePkr, numericPrice),
        eq(schema.groupDepartures.quintPriceOverridePkr, numericPrice),
        eq(schema.groupDepartures.quadPriceOverridePkr, numericPrice),
        eq(schema.groupDepartures.triplePriceOverridePkr, numericPrice),
        eq(schema.groupDepartures.doublePriceOverridePkr, numericPrice)
      )
    }
    groupSearchConditions.push(or(...groupPredicates)!)
  }

  const groupRows = await db
    .select({
      dep: schema.groupDepartures,
      pkg: schema.groupPackages,
      airlineName: schema.airlines.name,
      depCityCode: schema.departureCities.airportCode,
      supplierName: schema.suppliers.name,
      supplierCodePrefix: schema.suppliers.codePrefix,
    })
    .from(schema.groupDepartures)
    .innerJoin(
      schema.groupPackages,
      eq(schema.groupDepartures.packageId, schema.groupPackages.id)
    )
    .leftJoin(
      schema.airlines,
      eq(schema.groupPackages.airlineId, schema.airlines.id)
    )
    .leftJoin(
      schema.departureCities,
      eq(schema.groupDepartures.departureCityId, schema.departureCities.id)
    )
    .leftJoin(
      schema.suppliers,
      eq(schema.groupPackages.supplierId, schema.suppliers.id)
    )
    .where(and(...groupSearchConditions))
    .orderBy(
      q.length > 0
        ? isSuperAdmin
          ? sql`CASE WHEN UPPER(${schema.groupDepartures.batchCode}) = UPPER(${q}) THEN 0 WHEN ${schema.groupDepartures.batchCode} ILIKE ${`${escaped}%`} ESCAPE '\\' THEN 1 ELSE 2 END`
          : sql`CASE WHEN UPPER(REGEXP_REPLACE(${schema.groupDepartures.batchCode}, '${sql.raw(VENDOR_SQL_PREFIX_PATTERN)}', 'ART-', 'i')) = UPPER(${q}) THEN 0 WHEN REGEXP_REPLACE(${schema.groupDepartures.batchCode}, '${sql.raw(VENDOR_SQL_PREFIX_PATTERN)}', 'ART-', 'i') ILIKE ${`${escaped}%`} ESCAPE '\\' THEN 1 ELSE 2 END`
        : desc(schema.groupDepartures.departureDate),
      desc(schema.groupDepartures.createdAt)
    )
    .limit(15)

  const hotelIds = Array.from(
    new Set(
      groupRows
        .flatMap((r) => [r.pkg.makkahHotelId, r.pkg.madinahHotelId])
        .filter((id): id is string => Boolean(id))
    )
  )
  const hotelRows =
    hotelIds.length > 0
      ? await db
          .select({
            id: schema.hotels.id,
            name: schema.hotels.name,
            distanceLabel: schema.hotels.distanceLabel,
            distanceMeters: schema.hotels.distanceMeters,
          })
          .from(schema.hotels)
          .where(inArray(schema.hotels.id, hotelIds))
      : []
  const hotelById = new Map(hotelRows.map((h) => [h.id, h]))

  const results: CommandLookupItem[] = []

  for (const row of groupRows) {
    const availableSeats = Math.max(0, row.dep.totalSeats - row.dep.bookedSeats)
    if (availableSeats <= 0) continue

    const sharingPkr =
      row.dep.sharingPriceOverridePkr ?? row.pkg.sharingPricePkr
    const quintPkr = row.dep.quintPriceOverridePkr ?? row.pkg.quintPricePkr
    const quadPkr = row.dep.quadPriceOverridePkr ?? row.pkg.quadPricePkr
    const triplePkr = row.dep.triplePriceOverridePkr ?? row.pkg.triplePricePkr
    const doublePkr = row.dep.doublePriceOverridePkr ?? row.pkg.doublePricePkr

    const hasPositivePrice =
      sharingPkr > 0 ||
      quintPkr > 0 ||
      quadPkr > 0 ||
      triplePkr > 0 ||
      doublePkr > 0
    if (!hasPositivePrice) continue

    const makkahHotel = row.pkg.makkahHotelId
      ? hotelById.get(row.pkg.makkahHotelId)
      : undefined
    const madinahHotel = row.pkg.madinahHotelId
      ? hotelById.get(row.pkg.madinahHotelId)
      : undefined

    const netSharing = row.pkg.netSharingPkr ?? 0
    const commission =
      netSharing > 0 && sharingPkr > 0
        ? Math.max(0, sharingPkr - netSharing)
        : 0

    const routing = resolveGroupDepartureFlightRouting({
      packageMode: row.pkg.packageMode,
      makkahNights: row.pkg.makkahNights,
      madinahNights: row.pkg.madinahNights,
      routingNote: row.dep.routingNote,
      flightScheduleSummary: row.dep.flightScheduleSummary,
      depCityCode: row.depCityCode,
    })

    results.push({
      id: row.dep.id,
      sourceKind: "group_departure",
      postCode: isSuperAdmin
        ? row.dep.batchCode
        : maskPublicVendorCode(row.dep.batchCode),
      cardNumber: "GRP",
      flyerTitle: row.pkg.title,
      supplierName: isSuperAdmin
        ? row.supplierName || "Al Ramlah Group Inventory"
        : "Al Ramlah Group Inventory",
      supplierPrefix: isSuperAdmin ? row.supplierCodePrefix || "GRP" : "GRP",
      airlineName: routing.isLandOnly
        ? "Land-Only Package (No Flight)"
        : row.airlineName || "Confirmed Carrier",
      durationDays: row.pkg.durationDays,
      outboundFlightNo: routing.isLandOnly
        ? "Land Only"
        : row.dep.outboundFlightNumber || "TBD",
      outboundDateLabel: row.dep.departureDate,
      outboundRoute: routing.outboundRoute,
      returnFlightNo: routing.isLandOnly
        ? "Land Only"
        : row.dep.returnFlightNumber || "TBD",
      returnDateLabel: row.dep.returnDate,
      makkahHotelName:
        makkahHotel?.name ??
        row.pkg.makkahHotelNameSnapshot ??
        `${row.pkg.makkahNights}N Makkah Package Hotel`,
      makkahNights: `${row.pkg.makkahNights}N`,
      makkahDistanceLabel: formatHotelZoneLabel(
        makkahHotel?.distanceLabel,
        row.pkg.makkahDistanceMeters,
        row.pkg.makkahIsShuttle
      ),
      madinahHotelName:
        madinahHotel?.name ??
        row.pkg.madinahHotelNameSnapshot ??
        `${row.pkg.madinahNights}N Madinah Package Hotel`,
      madinahNights: `${row.pkg.madinahNights}N`,
      madinahDistanceLabel: formatHotelZoneLabel(
        madinahHotel?.distanceLabel,
        row.pkg.madinahDistanceMeters,
        row.pkg.madinahIsShuttle
      ),
      retailSharingPkr: sharingPkr,
      retailQuadPkr: quadPkr,
      retailTriplePkr: triplePkr,
      retailDoublePkr: doublePkr,
      quintPricePkr: quintPkr,
      infantPricePkr: row.pkg.infantPricePkr,
      netSharingPkr: isSuperAdmin ? netSharing : 0,
      commissionPkr: isSuperAdmin ? commission : 0,
      spotlightPosterUrl: null,
      multiSheetImageUrl: null,
      availableSeats,
    })
  }

  // 2. Search active standalone Group Tickets
  if (results.length < 20) {
    const ticketConditions = [
      eq(schema.groupTickets.isActive, true),
      inArray(schema.groupTickets.status, ["open", "filling_fast"]),
      gte(schema.groupTickets.outboundDate, todayPkt),
    ]

    if (q.length > 0) {
      const ticketPredicates = [
        isSuperAdmin
          ? sql`${schema.groupTickets.ticketCode} ILIKE ${ilikeTerm} ESCAPE '\\'`
          : sql`REGEXP_REPLACE(${schema.groupTickets.ticketCode}, '${sql.raw(VENDOR_SQL_PREFIX_PATTERN)}', 'ART-', 'i') ILIKE ${ilikeTerm} ESCAPE '\\'`,
        sql`${schema.groupTickets.sector} ILIKE ${ilikeTerm} ESCAPE '\\'`,
        sql`${schema.groupTickets.originCode} ILIKE ${ilikeTerm} ESCAPE '\\'`,
        sql`${schema.groupTickets.destinationCode} ILIKE ${ilikeTerm} ESCAPE '\\'`,
        sql`${schema.groupTickets.airlineNameSnapshot} ILIKE ${ilikeTerm} ESCAPE '\\'`,
        sql`${schema.groupTickets.outboundFlightNumber} ILIKE ${ilikeTerm} ESCAPE '\\'`,
      ]
      if (hasPriceSearch) {
        ticketPredicates.push(
          eq(schema.groupTickets.adultPricePkr, numericPrice),
          eq(schema.groupTickets.childPricePkr, numericPrice)
        )
      }
      ticketConditions.push(or(...ticketPredicates)!)
    }

    const ticketRows = await db
      .select({
        ticket: schema.groupTickets,
        supplierName: schema.suppliers.name,
        supplierCodePrefix: schema.suppliers.codePrefix,
      })
      .from(schema.groupTickets)
      .leftJoin(
        schema.suppliers,
        eq(schema.groupTickets.supplierId, schema.suppliers.id)
      )
      .where(and(...ticketConditions))
      .orderBy(
        desc(schema.groupTickets.isFeatured),
        desc(schema.groupTickets.outboundDate)
      )
      .limit(20 - results.length)

    for (const row of ticketRows) {
      const t = row.ticket
      const availableSeats = Math.max(0, t.totalSeats - t.bookedSeats)
      if (availableSeats <= 0) continue

      const netAdult = t.netAdultPkr ?? 0
      const margin = netAdult > 0 ? Math.max(0, t.adultPricePkr - netAdult) : 0

      results.push({
        id: t.id,
        sourceKind: "group_ticket",
        postCode: isSuperAdmin
          ? t.ticketCode
          : maskPublicVendorCode(t.ticketCode),
        cardNumber: "TKT",
        flyerTitle: `Group Ticket: ${t.sector} (${t.category.replace(/_/g, " ")})`,
        supplierName: isSuperAdmin
          ? row.supplierName || "Al Ramlah Group Ticket"
          : "Al Ramlah Group Ticket",
        supplierPrefix: isSuperAdmin ? row.supplierCodePrefix || "TKT" : "TKT",
        airlineName: t.airlineNameSnapshot,
        durationDays: 0,
        outboundFlightNo: t.outboundFlightNumber,
        outboundDateLabel: t.outboundDate,
        outboundRoute: t.sector,
        returnFlightNo: t.returnFlightNumber || "One-Way",
        returnDateLabel: t.returnDate || "One-Way",
        makkahHotelName: "Flight-Only Inventory",
        makkahNights: "N/A",
        makkahDistanceLabel: t.baggageAllowance || "Standard Baggage",
        madinahHotelName: t.mealIncluded
          ? "In-Flight Meal Included"
          : "Seat Only",
        madinahNights: "N/A",
        madinahDistanceLabel: t.isRoundTrip ? "Round Trip" : "One Way",
        retailSharingPkr: t.adultPricePkr,
        retailQuadPkr: t.adultPricePkr,
        retailTriplePkr: t.childPricePkr,
        retailDoublePkr: 0,
        adultPricePkr: t.adultPricePkr,
        childPricePkr: t.childPricePkr,
        infantPricePkr: t.infantPricePkr,
        netSharingPkr: isSuperAdmin ? netAdult : 0,
        commissionPkr: isSuperAdmin ? margin : 0,
        spotlightPosterUrl: null,
        multiSheetImageUrl: null,
        availableSeats,
      })
    }
  }

  return results.slice(0, 20)
}

/**
 * 1-Click Booking Conversion from `Cmd+K` Lookup (`T-024`, `OD-12`).
 * Writes direct financials (`agreedTotalPkr`, `paymentStatus`, `supplierNetCostPkr`, `commissionPkr`)
 * directly onto `applications` (`Spec 0032`).
 */
export async function convertCommandLookupToApplicationAction(
  rawInput: unknown
) {
  const session = await requireAdmin()
  const isSuperAdmin = session.user.role === "super_admin"

  const parsed = convertCommandLookupSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error: parsed.error.issues[0]?.message || "Invalid conversion input.",
    }
  }

  const input = parsed.data
  const phoneCheck = parsePhoneE164(input.customerPhone)
  if (!phoneCheck.valid) {
    return {
      success: false as const,
      code: "INVALID_PHONE" as const,
      error: "Please enter a valid Pakistani or international phone number.",
    }
  }

  const adults = input.adults
  const children = input.children
  const infants = input.infants
  const bedAndSeatCount = adults + children
  const totalPassportCount = adults + children + infants
  const todayPkt = getTodayPktIsoDate()

  try {
    const txRes = await withTransaction(async (tx) => {
      if (input.sourceKind === "group_ticket") {
        const [ticket] = await tx
          .select()
          .from(schema.groupTickets)
          .where(eq(schema.groupTickets.id, input.packageItemId))
          .limit(1)

        if (!ticket) {
          return {
            success: false as const,
            code: "NOT_FOUND" as const,
            error: "Group ticket inventory record not found.",
          }
        }
        if (!ticket.isActive) {
          return {
            success: false as const,
            code: "TICKET_INACTIVE" as const,
            error: "Cannot convert an inactive group ticket.",
          }
        }
        if (
          ticket.status === "closed" ||
          ticket.status === "sold_out" ||
          ticket.outboundDate < todayPkt
        ) {
          return {
            success: false as const,
            code: "TICKET_EXPIRED_OR_CLOSED" as const,
            error:
              "Cannot convert an expired, closed, or sold-out group ticket.",
          }
        }
        if (ticket.bookedSeats + bedAndSeatCount > ticket.totalSeats) {
          const rem = Math.max(0, ticket.totalSeats - ticket.bookedSeats)
          const errCode = isSuperAdmin
            ? ticket.ticketCode
            : maskPublicVendorCode(ticket.ticketCode)
          return {
            success: false as const,
            code: "INSUFFICIENT_SEATS" as const,
            error: `Only ${rem} seat(s) available on ticket ${errCode}, but ${bedAndSeatCount} (adults + children) requested.`,
          }
        }

        const childUnit =
          ticket.childPricePkr > 0 ? ticket.childPricePkr : ticket.adultPricePkr
        const grandTotalPkr =
          adults * ticket.adultPricePkr +
          children * childUnit +
          infants * Math.max(0, ticket.infantPricePkr)

        const netAdult = ticket.netAdultPkr ?? 0
        const netChild =
          ticket.netChildPkr && ticket.netChildPkr > 0
            ? ticket.netChildPkr
            : netAdult
        const netInfant = Math.max(0, ticket.netInfantPkr ?? 0)
        const supplierNetCostPkr =
          netAdult > 0
            ? adults * netAdult + children * netChild + infants * netInfant
            : 0
        const commissionPkr =
          supplierNetCostPkr > 0
            ? Math.max(0, grandTotalPkr - supplierNetCostPkr)
            : 0

        const referenceNumber = await allocateUniqueReferenceNumber(tx)
        const now = new Date()
        const isKsaTicket =
          ticket.category === "umrah" || ticket.category === "ksa_one_way"

        const ticketSnapshotBundle = await captureGroupTicketSnapshotTx(tx, {
          ticket,
          pax: { adults, children, infants },
          pricing: {
            unitRetailPkr: ticket.adultPricePkr,
            unitNetPkr: ticket.netAdultPkr ?? null,
            infantRetailPkr: Math.max(0, ticket.infantPricePkr),
            infantNetPkr: ticket.netInfantPkr ?? null,
            totalRetailPkr: grandTotalPkr,
            totalNetPkr: supplierNetCostPkr > 0 ? supplierNetCostPkr : null,
          },
          todayPktIso: todayPkt,
          now,
        })

        const [app] = await tx
          .insert(schema.applications)
          .values({
            referenceNumber,
            source: "group_ticket",
            presetMode: "group_ticket",
            status: "quoted",
            customerName: input.customerName,
            customerPhone: phoneCheck.e164,
            customerWhatsapp: phoneCheck.e164,
            customerCity: input.customerCity,
            adults,
            children,
            childrenWithoutBed: 0,
            infants,
            bedAndSeatCount,
            totalPassportCount,
            includeVisa: false,
            includeFlights: true,
            includeHotels: false,
            includeTransport: false,
            includeZiyarat: false,
            ksaArrivalDate: isKsaTicket ? ticket.outboundDate : null,
            ksaDepartureDate: isKsaTicket
              ? (ticket.returnDate ?? ticket.outboundDate)
              : null,
            entryAirport: isKsaTicket
              ? coerceAirportCode(ticket.destinationCode)
              : null,
            exitAirport:
              isKsaTicket && ticket.isRoundTrip
                ? coerceAirportCode(ticket.destinationCode)
                : null,
            departureCityId: ticket.departureCityId,
            preferredAirlineId: ticket.airlineId,
            groupTicketId: ticket.id,
            supplierId: ticket.supplierId,
            inquirySnapshotJson: ticketSnapshotBundle.inquirySnapshotJson,
            vendorExternalRefSnapshot:
              ticketSnapshotBundle.vendorExternalRefSnapshot,
            rawOptionRefSnapshot: ticketSnapshotBundle.rawOptionRefSnapshot,
            upstreamSourceSnapshot: ticketSnapshotBundle.upstreamSourceSnapshot,
            agreedTotalPkr: grandTotalPkr,
            depositRequiredPkr: computeDefaultDepositRequiredPkr(grandTotalPkr),
            amountPaidPkr: 0,
            paymentStatus: "unpaid",
            supplierNetCostPkr,
            commissionPkr,
            customerPriceNotes: `Group Ticket ${maskPublicVendorCode(ticket.ticketCode)} (${ticket.sector}) — ${adults} Adult(s), ${children} Child(ren), ${infants} Infant(s).`,
            internalAdminNotes:
              isSuperAdmin && supplierNetCostPkr > 0
                ? `Vendor Net: PKR ${supplierNetCostPkr.toLocaleString()} | Margin: PKR ${commissionPkr.toLocaleString()}`
                : null,
            assignedStaffUserId: session.user.id,
            quoteSentAt: now,
            specialRequests: `Converted via Cmd+K Lookup: Ticket ${isSuperAdmin ? ticket.ticketCode : maskPublicVendorCode(ticket.ticketCode)} (${ticket.sector}, ${adults}A/${children}C/${infants}I)`,
          })
          .returning({ id: schema.applications.id })

        await insertInitialTravellerSlotsTx(
          tx,
          app.id,
          { adults, children, infants },
          now
        )

        await recordAuditLog(
          {
            actorId: session.user.id,
            actorRole: session.user.role,
            action: "command_lookup.convert_ticket",
            entityType: "application",
            entityId: app.id,
            after: {
              referenceNumber,
              ticketCode: ticket.ticketCode,
              adults,
              children,
              infants,
              bedAndSeatCount,
              totalPassportCount,
              agreedTotalPkr: grandTotalPkr,
            },
          },
          tx
        )

        return {
          success: true as const,
          applicationId: app.id,
          referenceNumber,
          grandTotalPkr,
          bedAndSeatCount,
          totalPassportCount,
        }
      }

      // Group Departure conversion
      const [depRow] = await tx
        .select({
          dep: schema.groupDepartures,
          pkg: schema.groupPackages,
          depCityCode: schema.departureCities.airportCode,
        })
        .from(schema.groupDepartures)
        .innerJoin(
          schema.groupPackages,
          eq(schema.groupDepartures.packageId, schema.groupPackages.id)
        )
        .leftJoin(
          schema.departureCities,
          eq(schema.groupDepartures.departureCityId, schema.departureCities.id)
        )
        .where(eq(schema.groupDepartures.id, input.packageItemId))
        .limit(1)

      if (!depRow) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Group departure batch not found.",
        }
      }
      if (!depRow.pkg.isActive) {
        return {
          success: false as const,
          code: "PACKAGE_INACTIVE" as const,
          error: "Cannot convert an inactive or unpublished group package.",
        }
      }
      if (
        depRow.dep.status === "closed" ||
        depRow.dep.status === "sold_out" ||
        depRow.dep.departureDate < todayPkt
      ) {
        return {
          success: false as const,
          code: "PACKAGE_EXPIRED_OR_CLOSED" as const,
          error:
            "Cannot convert an expired, closed, or sold-out departure batch.",
        }
      }
      if (depRow.dep.bookedSeats + bedAndSeatCount > depRow.dep.totalSeats) {
        const rem = Math.max(0, depRow.dep.totalSeats - depRow.dep.bookedSeats)
        const errBatchCode = isSuperAdmin
          ? depRow.dep.batchCode
          : maskPublicVendorCode(depRow.dep.batchCode)
        return {
          success: false as const,
          code: "INSUFFICIENT_SEATS" as const,
          error: `Only ${rem} seat(s) available in batch ${errBatchCode}, but ${bedAndSeatCount} (adults + children) requested.`,
        }
      }

      const tierRate =
        input.selectedRoomType === "sharing"
          ? (depRow.dep.sharingPriceOverridePkr ?? depRow.pkg.sharingPricePkr)
          : input.selectedRoomType === "quint"
            ? (depRow.dep.quintPriceOverridePkr ?? depRow.pkg.quintPricePkr)
            : input.selectedRoomType === "quad"
              ? (depRow.dep.quadPriceOverridePkr ?? depRow.pkg.quadPricePkr)
              : input.selectedRoomType === "triple"
                ? (depRow.dep.triplePriceOverridePkr ??
                  depRow.pkg.triplePricePkr)
                : (depRow.dep.doublePriceOverridePkr ??
                  depRow.pkg.doublePricePkr)

      if (!tierRate || tierRate <= 0) {
        return {
          success: false as const,
          code: "UNPRICED_TIER" as const,
          error: `Selected room tier "${input.selectedRoomType}" is not priced for this package.`,
        }
      }

      const infantRate = Math.max(0, depRow.pkg.infantPricePkr ?? 65000)
      const grandTotalPkr = bedAndSeatCount * tierRate + infants * infantRate

      const tierNet =
        input.selectedRoomType === "sharing"
          ? depRow.pkg.netSharingPkr
          : input.selectedRoomType === "quint"
            ? depRow.pkg.netQuintPkr
            : input.selectedRoomType === "quad"
              ? depRow.pkg.netQuadPkr
              : input.selectedRoomType === "triple"
                ? depRow.pkg.netTriplePkr
                : depRow.pkg.netDoublePkr
      const netInfant = Math.max(0, depRow.pkg.netInfantPkr ?? 0)
      const supplierNetCostPkr =
        tierNet && tierNet > 0
          ? bedAndSeatCount * tierNet + infants * netInfant
          : 0
      const commissionPkr =
        supplierNetCostPkr > 0
          ? Math.max(0, grandTotalPkr - supplierNetCostPkr)
          : 0

      const routing = resolveGroupDepartureFlightRouting({
        packageMode: depRow.pkg.packageMode,
        makkahNights: depRow.pkg.makkahNights,
        madinahNights: depRow.pkg.madinahNights,
        routingNote: depRow.dep.routingNote,
        flightScheduleSummary: depRow.dep.flightScheduleSummary,
        depCityCode: depRow.depCityCode,
      })

      const referenceNumber = await allocateUniqueReferenceNumber(tx)
      const now = new Date()

      const groupSnapshotBundle = await captureGroupPackageSnapshotTx(tx, {
        packageRow: depRow.pkg,
        departureRow: depRow.dep,
        supplierId: depRow.pkg.supplierId ?? null,
        airlineId: routing.isLandOnly ? null : (depRow.pkg.airlineId ?? null),
        departureCityId: routing.isLandOnly
          ? null
          : (depRow.dep.departureCityId ?? null),
        optionCode: null,
        includesVisa: depRow.pkg.includesVisa,
        includesTransport: depRow.pkg.includesTransport,
        includesZiyarat: depRow.pkg.includesZiyarat,
        roomType: input.selectedRoomType,
        pax: {
          adults,
          childrenWithBed: children,
          childrenWithoutBed: 0,
          infants,
        },
        pricing: {
          unitRetailPkr: tierRate,
          unitNetPkr: tierNet ?? null,
          cwbRetailPkr: depRow.pkg.childWithoutBedPricePkr ?? null,
          cwbNetPkr: depRow.pkg.netChildWithoutBedPkr ?? null,
          infantRetailPkr: infantRate,
          infantNetPkr: depRow.pkg.netInfantPkr ?? null,
          totalRetailPkr: grandTotalPkr,
          totalNetPkr: supplierNetCostPkr > 0 ? supplierNetCostPkr : null,
        },
        todayPktIso: todayPkt,
        now,
      })

      const [app] = await tx
        .insert(schema.applications)
        .values({
          referenceNumber,
          source: "group_booking",
          presetMode: "group_package",
          status: "quoted",
          customerName: input.customerName,
          customerPhone: phoneCheck.e164,
          customerWhatsapp: phoneCheck.e164,
          customerCity: input.customerCity,
          adults,
          children,
          childrenWithoutBed: 0,
          infants,
          bedAndSeatCount,
          totalPassportCount,
          includeVisa: depRow.pkg.includesVisa,
          includeFlights: !routing.isLandOnly,
          includeHotels: true,
          includeTransport: depRow.pkg.includesTransport,
          includeZiyarat: depRow.pkg.includesZiyarat,
          ksaArrivalDate: depRow.dep.departureDate,
          ksaDepartureDate: depRow.dep.returnDate,
          totalKsaDays: depRow.pkg.durationDays,
          calculatedVisaTier:
            depRow.pkg.durationDays > 30 ? "long_term" : "short_term",
          citySequence: routing.citySequence,
          entryAirport: routing.entryAirport,
          exitAirport: routing.exitAirport,
          departureCityId: routing.isLandOnly
            ? null
            : depRow.dep.departureCityId,
          preferredAirlineId: routing.isLandOnly ? null : depRow.pkg.airlineId,
          groupPackageId: depRow.pkg.id,
          groupDepartureId: depRow.dep.id,
          selectedRoomType: input.selectedRoomType,
          supplierId: depRow.pkg.supplierId,
          inquirySnapshotJson: groupSnapshotBundle.inquirySnapshotJson,
          vendorExternalRefSnapshot:
            groupSnapshotBundle.vendorExternalRefSnapshot,
          rawOptionRefSnapshot: groupSnapshotBundle.rawOptionRefSnapshot,
          upstreamSourceSnapshot: groupSnapshotBundle.upstreamSourceSnapshot,
          agreedTotalPkr: grandTotalPkr,
          depositRequiredPkr: computeDefaultDepositRequiredPkr(grandTotalPkr),
          amountPaidPkr: 0,
          paymentStatus: "unpaid",
          supplierNetCostPkr,
          commissionPkr,
          customerPriceNotes: `${depRow.pkg.title} (${maskPublicVendorCode(depRow.dep.batchCode)}) — ${input.selectedRoomType.toUpperCase()} Room for ${adults} Adult(s), ${children} Child(ren), ${infants} Infant(s).`,
          internalAdminNotes:
            isSuperAdmin && supplierNetCostPkr > 0
              ? `Vendor Net: PKR ${supplierNetCostPkr.toLocaleString()} | Margin: PKR ${commissionPkr.toLocaleString()}`
              : null,
          assignedStaffUserId: session.user.id,
          quoteSentAt: now,
          specialRequests: `Converted via Cmd+K Lookup: ${depRow.pkg.title} (${isSuperAdmin ? depRow.dep.batchCode : maskPublicVendorCode(depRow.dep.batchCode)}) — ${input.selectedRoomType.toUpperCase()} (${adults}A/${children}C/${infants}I)`,
        })
        .returning({ id: schema.applications.id })

      await insertInitialTravellerSlotsTx(
        tx,
        app.id,
        { adults, children, infants },
        now
      )

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "command_lookup.convert_quote",
          entityType: "application",
          entityId: app.id,
          after: {
            referenceNumber,
            batchCode: depRow.dep.batchCode,
            adults,
            children,
            infants,
            bedAndSeatCount,
            totalPassportCount,
            agreedTotalPkr: grandTotalPkr,
          },
        },
        tx
      )

      return {
        success: true as const,
        applicationId: app.id,
        referenceNumber,
        grandTotalPkr,
        bedAndSeatCount,
        totalPassportCount,
      }
    })

    if (!txRes.success) {
      return txRes
    }

    revalidatePath("/admin")
    revalidatePath("/admin/desk")
    revalidatePath("/admin/applications")
    return txRes
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "UNEXPECTED_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to convert lookup item into booking.",
    }
  }
}
