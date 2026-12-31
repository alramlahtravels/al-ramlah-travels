import { relations, sql } from "drizzle-orm"
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { applications } from "./applications"
import { airlines, departureCities } from "./catalog"
import type {
  AirlineValidationFlagsJson,
  FlightSegmentsJson,
} from "./jsonb-parsers"
import {
  groupDepartureStatusEnum,
  infantPolicyEnum,
  inventoryClosedReasonEnum,
  inventoryVisibilityModeEnum,
  markupModeEnum,
  umrahPackageModeEnum,
  vendorPriceBasisEnum,
  type GroupDepartureStatus,
  type InventoryClosedReason,
  type UmrahPackageMode,
} from "./shared-enums"
import { suppliers, vendorSyncItems } from "./suppliers"

export {
  groupDepartureStatusEnum,
  inventoryClosedReasonEnum,
  umrahPackageModeEnum,
  type GroupDepartureStatus,
  type InventoryClosedReason,
  type UmrahPackageMode,
}

// ==========================================
// GROUP TICKETS ENUMS
// ==========================================

export const groupTicketCategoryEnum = pgEnum("group_ticket_category", [
  "umrah",
  "ksa_one_way",
  "uae_one_way",
  "gulf_other",
  "uk_other",
])

export type GroupTicketCategory =
  (typeof groupTicketCategoryEnum.enumValues)[number]

// ==========================================
// STANDALONE GROUP TICKETS INVENTORY (`Spec 0032`)
// ==========================================

export const groupTickets = pgTable(
  "group_tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    ticketCode: varchar("ticket_code", { length: 48 }).notNull().unique(),
    category: groupTicketCategoryEnum("category").notNull().default("umrah"),
    isRoundTrip: boolean("is_round_trip").notNull().default(true),
    departureCityId: uuid("departure_city_id").references(
      () => departureCities.id,
      { onDelete: "restrict" }
    ),
    originCode: varchar("origin_code", { length: 8 }).notNull(),
    destinationCode: varchar("destination_code", { length: 8 }).notNull(),
    sector: varchar("sector", { length: 64 }).notNull(),
    airlineId: uuid("airline_id").references(() => airlines.id, {
      onDelete: "restrict",
    }),
    airlineNameSnapshot: text("airline_name_snapshot").notNull(),
    outboundFlightNumber: varchar("outbound_flight_number", {
      length: 64,
    }).notNull(),
    outboundDate: date("outbound_date").notNull(),
    outboundTime: varchar("outbound_time", { length: 16 }),
    outboundArrivesNextDay: boolean("outbound_arrives_next_day")
      .notNull()
      .default(false),
    returnFlightNumber: varchar("return_flight_number", { length: 64 }),
    returnDate: date("return_date"),
    returnTime: varchar("return_time", { length: 16 }),
    returnArrivesNextDay: boolean("return_arrives_next_day")
      .notNull()
      .default(false),
    baggageAllowance: text("baggage_allowance"),
    outboundBaggageKg: integer("outbound_baggage_kg"),
    returnBaggageKg: integer("return_baggage_kg"),
    handCarryKg: integer("hand_carry_kg"),
    mealIncluded: boolean("meal_included"),
    allowsChildren: boolean("allows_children").notNull().default(true),
    allowsInfants: boolean("allows_infants").notNull().default(true),
    infantPolicy: infantPolicyEnum("infant_policy").notNull().default("priced"),
    priceBasis: vendorPriceBasisEnum("price_basis")
      .notNull()
      .default("b2b_net"),
    commissionDeductionPkr: integer("commission_deduction_pkr")
      .notNull()
      .default(0),
    airlineValidationFlagsJson: jsonb(
      "airline_validation_flags_json"
    ).$type<AirlineValidationFlagsJson | null>(),
    isDirect: boolean("is_direct").notNull().default(true),
    stopsCount: smallint("stops_count").notNull().default(0),
    viaAirportCode: varchar("via_airport_code", { length: 8 }),
    segmentsJson: jsonb("segments_json").$type<FlightSegmentsJson | null>(),
    seatsPlus: boolean("seats_plus").notNull().default(false),
    totalSeats: integer("total_seats").notNull(),
    bookedSeats: integer("booked_seats").notNull().default(0),
    vendorAvailableSeats: integer("vendor_available_seats"),
    localUnconfirmedHolds: integer("local_unconfirmed_holds")
      .notNull()
      .default(0),
    vendorReportedSeats: integer("vendor_reported_seats"),
    dedupWinnerTicketId: uuid("dedup_winner_ticket_id").references(
      (): AnyPgColumn => groupTickets.id,
      { onDelete: "set null" }
    ),
    promoDiscountPkr: bigint("promo_discount_pkr", { mode: "number" }),
    promoEndsAt: timestamp("promo_ends_at", { withTimezone: true }),
    quarantineReason: text("quarantine_reason"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    status: groupDepartureStatusEnum("status").notNull().default("open"),
    closedReason: inventoryClosedReasonEnum("closed_reason"),
    adultPricePkr: bigint("adult_price_pkr", { mode: "number" }).notNull(),
    childPricePkr: bigint("child_price_pkr", { mode: "number" })
      .notNull()
      .default(0),
    infantPricePkr: bigint("infant_price_pkr", { mode: "number" })
      .notNull()
      .default(0),
    supplierId: uuid("supplier_id").references(() => suppliers.id, {
      onDelete: "restrict",
    }),
    vendorExternalRef: varchar("vendor_external_ref", { length: 160 }),
    canonicalTicketKey: varchar("canonical_ticket_key", { length: 160 }),
    upstreamSource: varchar("upstream_source", { length: 64 }),
    visibilityMode: inventoryVisibilityModeEnum("visibility_mode")
      .notNull()
      .default("live"),
    lockRetailPrices: boolean("lock_retail_prices").notNull().default(false),
    netAdultPkr: bigint("net_adult_pkr", { mode: "number" }),
    netChildPkr: bigint("net_child_pkr", { mode: "number" }),
    netInfantPkr: bigint("net_infant_pkr", { mode: "number" }),
    markupMode: markupModeEnum("markup_mode"),
    markupValue: integer("markup_value"),
    hasCustomMarkup: boolean("has_custom_markup").notNull().default(false),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    isFeatured: boolean("is_featured").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_group_tickets_category_active").on(
      table.category,
      table.isActive
    ),
    index("idx_group_tickets_outbound_date").on(table.outboundDate),
    index("idx_group_tickets_status").on(table.status),
    index("idx_group_tickets_supplier").on(table.supplierId),
    index("idx_group_tickets_active_status_date").on(
      table.isActive,
      table.status,
      table.outboundDate
    ),
    index("idx_group_tickets_canonical_active").on(
      table.canonicalTicketKey,
      table.isActive,
      table.status
    ),
    index("idx_group_tickets_supplier_upstream").on(
      table.supplierId,
      table.upstreamSource
    ),
    uniqueIndex("uq_group_tickets_supplier_ref")
      .on(table.supplierId, table.vendorExternalRef)
      .where(
        sql`${table.supplierId} IS NOT NULL AND ${table.vendorExternalRef} IS NOT NULL`
      ),
    check(
      "chk_group_tickets_seats_and_prices",
      sql`${table.totalSeats} > 0 AND ${table.bookedSeats} >= 0 AND ${table.bookedSeats} <= ${table.totalSeats} AND (${table.vendorReportedSeats} IS NULL OR ${table.vendorReportedSeats} >= 0) AND ${table.adultPricePkr} > 0 AND ${table.childPricePkr} >= 0 AND ${table.infantPricePkr} >= 0 AND (NOT ${table.isRoundTrip} OR (${table.returnDate} IS NOT NULL AND ${table.returnDate} >= ${table.outboundDate})) AND (${table.returnDate} IS NULL OR ${table.returnDate} >= ${table.outboundDate})`
    ),
    check(
      "chk_group_tickets_net_non_negative",
      sql`(${table.netAdultPkr} IS NULL OR ${table.netAdultPkr} >= 0) AND (${table.netChildPkr} IS NULL OR ${table.netChildPkr} >= 0) AND (${table.netInfantPkr} IS NULL OR ${table.netInfantPkr} >= 0)`
    ),
    check(
      "chk_group_tickets_baggage_non_negative",
      sql`(${table.outboundBaggageKg} IS NULL OR ${table.outboundBaggageKg} >= 0) AND (${table.returnBaggageKg} IS NULL OR ${table.returnBaggageKg} >= 0)`
    ),
    check(
      "chk_group_tickets_stops_bounds",
      sql`${table.stopsCount} >= 0 AND ${table.stopsCount} <= 3`
    ),
    check(
      "chk_group_tickets_oneway_no_return",
      sql`${table.isRoundTrip} OR ${table.returnDate} IS NULL`
    ),
    check(
      "chk_group_tickets_child_lte_adult",
      sql`${table.childPricePkr} = 0 OR ${table.childPricePkr} <= ${table.adultPricePkr}`
    ),
    check(
      "chk_group_tickets_v2_non_negative",
      sql`(${table.handCarryKg} IS NULL OR ${table.handCarryKg} >= 0) AND ${table.commissionDeductionPkr} >= 0 AND (${table.vendorAvailableSeats} IS NULL OR ${table.vendorAvailableSeats} >= 0) AND ${table.localUnconfirmedHolds} >= 0 AND (${table.promoDiscountPkr} IS NULL OR ${table.promoDiscountPkr} >= 0)`
    ),
  ]
)

// ==========================================
// HAJJ 2027 INDICATIVE PACKAGES (`OD-09e`)
// ==========================================

export const hajjPackages = pgTable(
  "hajj_packages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 96 }).notNull().unique(),
    title: text("title").notNull(),
    seasonYear: integer("season_year").notNull().default(2027),
    maktabTier: varchar("maktab_tier", { length: 32 }).notNull().default("A"),
    durationDays: integer("duration_days").notNull().default(21),
    makkahHotelName: text("makkah_hotel_name").notNull(),
    makkahDistanceLabel: text("makkah_distance_label").notNull(),
    madinahHotelName: text("madinah_hotel_name").notNull(),
    madinahDistanceLabel: text("madinah_distance_label").notNull(),
    aziziyahStayNotes: text("aziziyah_stay_notes"),
    indicativeSharingPkr: bigint("indicative_sharing_pkr", {
      mode: "number",
    }).notNull(),
    indicativeQuadPkr: bigint("indicative_quad_pkr", { mode: "number" }),
    indicativeTriplePkr: bigint("indicative_triple_pkr", { mode: "number" }),
    indicativeDoublePkr: bigint("indicative_double_pkr", { mode: "number" }),
    isIndicative: boolean("is_indicative").notNull().default(true),
    regulatoryDisclaimer: text("regulatory_disclaimer")
      .notNull()
      .default(
        "Indicative 2027 package structure — final Maktab tariff & quota subject to Saudi Ministry of Hajj & Umrah and Pakistan MORA announcement."
      ),
    highlights: jsonb("highlights").$type<string[]>().notNull().default([]),
    isFeatured: boolean("is_featured").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_hajj_packages_active_sort").on(table.isActive, table.sortOrder),
    check(
      "chk_hajj_packages_positive_prices",
      sql`${table.durationDays} >= 1 AND ${table.indicativeSharingPkr} >= 0`
    ),
  ]
)

export type GroupTicket = typeof groupTickets.$inferSelect
export type NewGroupTicket = typeof groupTickets.$inferInsert

export type HajjPackage = typeof hajjPackages.$inferSelect
export type NewHajjPackage = typeof hajjPackages.$inferInsert

// ==========================================
// DRIZZLE RELATIONS GRAPH
// ==========================================

export const groupTicketsRelations = relations(
  groupTickets,
  ({ one, many }) => ({
    departureCity: one(departureCities, {
      fields: [groupTickets.departureCityId],
      references: [departureCities.id],
    }),
    airline: one(airlines, {
      fields: [groupTickets.airlineId],
      references: [airlines.id],
    }),
    supplier: one(suppliers, {
      fields: [groupTickets.supplierId],
      references: [suppliers.id],
    }),
    applications: many(applications),
    syncItems: many(vendorSyncItems),
  })
)
