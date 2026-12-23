import { relations, sql } from "drizzle-orm"
import {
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
import { airlines, departureCities, hotels, mealPlanTypeEnum } from "./catalog"
import type {
  FlightSegmentsJson,
  RoomOccupancyRules,
  StayLeg,
} from "./jsonb-parsers"
import {
  inventoryVisibilityModeEnum,
  markupModeEnum,
  vendorPriceBasisEnum,
} from "./shared-enums"
import { suppliers, vendorSyncItems } from "./suppliers"

// ==========================================
// GROUP PACKAGES & GROUP TICKETS ENUMS
// ==========================================

export const packageTierEnum = pgEnum("package_tier", [
  "economy",
  "bronze",
  "silver",
  "gold",
  "vip_5star",
])

export const groupDepartureStatusEnum = pgEnum("group_departure_status", [
  "open",
  "filling_fast",
  "sold_out",
  "closed",
])

export const umrahPackageModeEnum = pgEnum("umrah_package_mode", [
  "with_flight",
  "land_only",
])

export const groupTicketCategoryEnum = pgEnum("group_ticket_category", [
  "umrah",
  "ksa_one_way",
  "uae_one_way",
  "gulf_other",
  "uk_other",
])

export const inventoryClosedReasonEnum = pgEnum("inventory_closed_reason", [
  "manual_admin",
  "vendor_missing",
  "expired",
])

export type PackageTier = (typeof packageTierEnum.enumValues)[number]
export type UmrahPackageMode = (typeof umrahPackageModeEnum.enumValues)[number]
export type GroupTicketCategory =
  (typeof groupTicketCategoryEnum.enumValues)[number]
export type InventoryClosedReason =
  (typeof inventoryClosedReasonEnum.enumValues)[number]

// ==========================================
// GROUP PACKAGES & DEPARTURE BATCHES
// ==========================================

export const groupPackages = pgTable(
  "group_packages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    slug: text("slug").notNull().unique(),
    tier: packageTierEnum("tier").notNull(),
    packageMode: umrahPackageModeEnum("package_mode")
      .notNull()
      .default("with_flight"),
    durationDays: integer("duration_days").notNull(),
    makkahNights: integer("makkah_nights").notNull(),
    madinahNights: integer("madinah_nights").notNull(),
    airlineId: uuid("airline_id").references(() => airlines.id, {
      onDelete: "restrict",
    }),
    makkahHotelId: uuid("makkah_hotel_id").references(() => hotels.id, {
      onDelete: "restrict",
    }),
    madinahHotelId: uuid("madinah_hotel_id").references(() => hotels.id, {
      onDelete: "restrict",
    }),
    makkahHotelNameSnapshot: text("makkah_hotel_name_snapshot"),
    makkahDistanceMeters: integer("makkah_distance_meters"),
    makkahStars: integer("makkah_stars"),
    makkahIsShuttle: boolean("makkah_is_shuttle").notNull().default(false),
    makkahOrSimilar: boolean("makkah_or_similar").notNull().default(false),
    madinahHotelNameSnapshot: text("madinah_hotel_name_snapshot"),
    madinahDistanceMeters: integer("madinah_distance_meters"),
    madinahStars: integer("madinah_stars"),
    madinahIsShuttle: boolean("madinah_is_shuttle").notNull().default(false),
    madinahOrSimilar: boolean("madinah_or_similar").notNull().default(false),
    stayLegsJson: jsonb("stay_legs_json")
      .$type<StayLeg[]>()
      .notNull()
      .default([]),
    hotelMealPlan: mealPlanTypeEnum("hotel_meal_plan")
      .notNull()
      .default("room_only"),
    inFlightMealIncluded: boolean("in_flight_meal_included"),
    roomOccupancyRulesJson: jsonb("room_occupancy_rules_json")
      .$type<RoomOccupancyRules>()
      .notNull()
      .default({
        doubleMultiple: 1,
        tripleMultiple: 1,
        quadMultiple: 1,
        quintMultiple: 1,
      }),
    includesVisa: boolean("includes_visa").notNull().default(true),
    includesTransport: boolean("includes_transport").notNull().default(true),
    includesZiyarat: boolean("includes_ziyarat").notNull().default(true),
    quadPricePkr: bigint("quad_price_pkr", { mode: "number" }).notNull(),
    triplePricePkr: bigint("triple_price_pkr", { mode: "number" }).notNull(),
    doublePricePkr: bigint("double_price_pkr", { mode: "number" }).notNull(),
    sharingPricePkr: bigint("sharing_price_pkr", { mode: "number" })
      .notNull()
      .default(0),
    quintPricePkr: bigint("quint_price_pkr", { mode: "number" })
      .notNull()
      .default(0),
    childWithoutBedPricePkr: bigint("child_without_bed_price_pkr", {
      mode: "number",
    })
      .notNull()
      .default(0),
    infantPricePkr: bigint("infant_price_pkr", { mode: "number" })
      .notNull()
      .default(0),
    supplierId: uuid("supplier_id").references(() => suppliers.id, {
      onDelete: "restrict",
    }),
    vendorExternalRef: varchar("vendor_external_ref", { length: 160 }),
    upstreamSource: varchar("upstream_source", { length: 64 }),
    priceBasis: vendorPriceBasisEnum("price_basis")
      .notNull()
      .default("b2b_net"),
    visibilityMode: inventoryVisibilityModeEnum("visibility_mode")
      .notNull()
      .default("live"),
    lockRetailPrices: boolean("lock_retail_prices").notNull().default(false),
    lockCuratedHotels: boolean("lock_curated_hotels").notNull().default(false),
    netSharingPkr: bigint("net_sharing_pkr", { mode: "number" }),
    netQuintPkr: bigint("net_quint_pkr", { mode: "number" }),
    netQuadPkr: bigint("net_quad_pkr", { mode: "number" }),
    netTriplePkr: bigint("net_triple_pkr", { mode: "number" }),
    netDoublePkr: bigint("net_double_pkr", { mode: "number" }),
    netChildWithoutBedPkr: bigint("net_child_without_bed_pkr", {
      mode: "number",
    }),
    netInfantPkr: bigint("net_infant_pkr", { mode: "number" }),
    markupMode: markupModeEnum("markup_mode"),
    markupValue: integer("markup_value"),
    hasCustomMarkup: boolean("has_custom_markup").notNull().default(false),
    isCuratedInStudio: boolean("is_curated_in_studio").notNull().default(false),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    giftedInclusions: jsonb("gifted_inclusions")
      .$type<string[]>()
      .notNull()
      .default([]),
    multiHotelOptions: jsonb("multi_hotel_options")
      .$type<
        Array<{
          pkgCode: string
          label: string
          makkahHotelName: string
          makkahDistance: string
          makkahShuttle?: boolean
          madinahHotelName: string
          madinahDistance: string
          madinahShuttle?: boolean
          sharingPricePkr: number
          quintPricePkr?: number
          quadPricePkr: number
          triplePricePkr: number
          doublePricePkr: number
          vendorExternalRef?: string
          netSharingPkr?: number | null
          netQuintPkr?: number | null
          netQuadPkr?: number | null
          netTriplePkr?: number | null
          netDoublePkr?: number | null
        }>
      >()
      .notNull()
      .default([]),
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
    index("idx_package_tier").on(table.tier),
    index("idx_package_mode").on(table.packageMode),
    index("idx_package_supplier").on(table.supplierId),
    index("idx_package_active").on(table.isActive),
    index("idx_package_featured").on(table.isFeatured),
    index("idx_group_packages_supplier_upstream").on(
      table.supplierId,
      table.upstreamSource
    ),
    index("idx_group_packages_visibility_active").on(
      table.visibilityMode,
      table.isActive
    ),
    uniqueIndex("uq_group_packages_supplier_ref")
      .on(table.supplierId, table.vendorExternalRef)
      .where(
        sql`${table.supplierId} IS NOT NULL AND ${table.vendorExternalRef} IS NOT NULL`
      ),
    check(
      "chk_group_packages_durations_and_prices",
      sql`${table.durationDays} >= 1 AND ${table.makkahNights} >= 0 AND ${table.madinahNights} >= 0 AND ${table.quadPricePkr} >= 0 AND ${table.triplePricePkr} >= 0 AND ${table.doublePricePkr} >= 0 AND ${table.sharingPricePkr} >= 0 AND ${table.quintPricePkr} >= 0 AND ${table.childWithoutBedPricePkr} >= 0 AND ${table.infantPricePkr} >= 0`
    ),
    check(
      "chk_group_packages_net_non_negative",
      sql`(${table.netSharingPkr} IS NULL OR ${table.netSharingPkr} >= 0) AND (${table.netQuintPkr} IS NULL OR ${table.netQuintPkr} >= 0) AND (${table.netQuadPkr} IS NULL OR ${table.netQuadPkr} >= 0) AND (${table.netTriplePkr} IS NULL OR ${table.netTriplePkr} >= 0) AND (${table.netDoublePkr} IS NULL OR ${table.netDoublePkr} >= 0) AND (${table.netChildWithoutBedPkr} IS NULL OR ${table.netChildWithoutBedPkr} >= 0) AND (${table.netInfantPkr} IS NULL OR ${table.netInfantPkr} >= 0) AND (${table.makkahStars} IS NULL OR ${table.makkahStars} BETWEEN 1 AND 5) AND (${table.madinahStars} IS NULL OR ${table.madinahStars} BETWEEN 1 AND 5)`
    ),
  ]
)

export const groupDepartures = pgTable(
  "group_departures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    packageId: uuid("package_id")
      .notNull()
      .references(() => groupPackages.id, { onDelete: "restrict" }),
    batchCode: varchar("batch_code", { length: 32 }).notNull().unique(),
    departureCityId: uuid("departure_city_id")
      .notNull()
      .references(() => departureCities.id, { onDelete: "restrict" }),
    departureDate: date("departure_date").notNull(),
    returnDate: date("return_date").notNull(),
    totalSeats: integer("total_seats").notNull(),
    bookedSeats: integer("booked_seats").notNull().default(0),
    vendorReportedSeats: integer("vendor_reported_seats"),
    status: groupDepartureStatusEnum("status").notNull().default("open"),
    closedReason: inventoryClosedReasonEnum("closed_reason"),
    quadPriceOverridePkr: bigint("quad_price_override_pkr", { mode: "number" }),
    triplePriceOverridePkr: bigint("triple_price_override_pkr", {
      mode: "number",
    }),
    doublePriceOverridePkr: bigint("double_price_override_pkr", {
      mode: "number",
    }),
    sharingPriceOverridePkr: bigint("sharing_price_override_pkr", {
      mode: "number",
    }),
    quintPriceOverridePkr: bigint("quint_price_override_pkr", {
      mode: "number",
    }),
    vendorExternalRef: varchar("vendor_external_ref", { length: 160 }),
    canonicalFlightKey: varchar("canonical_flight_key", { length: 160 }),
    arrivalAirportCode: varchar("arrival_airport_code", { length: 8 })
      .notNull()
      .default("JED"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    outboundFlightNumber: text("outbound_flight_number"),
    outboundTime: varchar("outbound_time", { length: 16 }),
    outboundArrivalTime: varchar("outbound_arrival_time", { length: 16 }),
    outboundArrivesNextDay: boolean("outbound_arrives_next_day")
      .notNull()
      .default(false),
    returnFlightNumber: text("return_flight_number"),
    returnTime: varchar("return_time", { length: 16 }),
    returnArrivalTime: varchar("return_arrival_time", { length: 16 }),
    returnArrivesNextDay: boolean("return_arrives_next_day")
      .notNull()
      .default(false),
    flightScheduleSummary: text("flight_schedule_summary"),
    routingNote: text("routing_note"),
    baggageAllowance: text("baggage_allowance"),
    outboundBaggageKg: integer("outbound_baggage_kg"),
    returnBaggageKg: integer("return_baggage_kg"),
    isDirect: boolean("is_direct").notNull().default(true),
    stopsCount: smallint("stops_count").notNull().default(0),
    viaAirportCode: varchar("via_airport_code", { length: 8 }),
    segmentsJson: jsonb("segments_json").$type<FlightSegmentsJson | null>(),
    seatsPlus: boolean("seats_plus").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_departure_package").on(table.packageId),
    index("idx_departure_date").on(table.departureDate),
    index("idx_departure_status").on(table.status),
    index("idx_group_departures_canonical_status_date").on(
      table.canonicalFlightKey,
      table.status,
      table.departureDate
    ),
    index("idx_group_departures_status_date").on(
      table.status,
      table.departureDate
    ),
    check(
      "chk_group_departures_seats_and_dates",
      sql`${table.totalSeats} > 0 AND ${table.bookedSeats} >= 0 AND ${table.bookedSeats} <= ${table.totalSeats} AND (${table.vendorReportedSeats} IS NULL OR ${table.vendorReportedSeats} >= 0) AND ${table.returnDate} >= ${table.departureDate}`
    ),
    check(
      "chk_group_departures_baggage_non_negative",
      sql`(${table.outboundBaggageKg} IS NULL OR ${table.outboundBaggageKg} >= 0) AND (${table.returnBaggageKg} IS NULL OR ${table.returnBaggageKg} >= 0)`
    ),
    check(
      "chk_group_departures_overrides_non_negative",
      sql`(${table.sharingPriceOverridePkr} IS NULL OR ${table.sharingPriceOverridePkr} >= 0) AND (${table.quintPriceOverridePkr} IS NULL OR ${table.quintPriceOverridePkr} >= 0) AND (${table.quadPriceOverridePkr} IS NULL OR ${table.quadPriceOverridePkr} >= 0) AND (${table.triplePriceOverridePkr} IS NULL OR ${table.triplePriceOverridePkr} >= 0) AND (${table.doublePriceOverridePkr} IS NULL OR ${table.doublePriceOverridePkr} >= 0)`
    ),
    check(
      "chk_group_departures_stops_bounds",
      sql`${table.stopsCount} >= 0 AND ${table.stopsCount} <= 3`
    ),
  ]
)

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
    mealIncluded: boolean("meal_included"),
    allowsChildren: boolean("allows_children").notNull().default(true),
    allowsInfants: boolean("allows_infants").notNull().default(true),
    isDirect: boolean("is_direct").notNull().default(true),
    stopsCount: smallint("stops_count").notNull().default(0),
    viaAirportCode: varchar("via_airport_code", { length: 8 }),
    segmentsJson: jsonb("segments_json").$type<FlightSegmentsJson | null>(),
    seatsPlus: boolean("seats_plus").notNull().default(false),
    totalSeats: integer("total_seats").notNull(),
    bookedSeats: integer("booked_seats").notNull().default(0),
    vendorReportedSeats: integer("vendor_reported_seats"),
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

export type GroupPackage = typeof groupPackages.$inferSelect
export type NewGroupPackage = typeof groupPackages.$inferInsert

export type GroupDeparture = typeof groupDepartures.$inferSelect
export type NewGroupDeparture = typeof groupDepartures.$inferInsert

export type GroupTicket = typeof groupTickets.$inferSelect
export type NewGroupTicket = typeof groupTickets.$inferInsert

export type HajjPackage = typeof hajjPackages.$inferSelect
export type NewHajjPackage = typeof hajjPackages.$inferInsert

// ==========================================
// DRIZZLE RELATIONS GRAPH
// ==========================================

export const groupPackagesRelations = relations(
  groupPackages,
  ({ one, many }) => ({
    airline: one(airlines, {
      fields: [groupPackages.airlineId],
      references: [airlines.id],
    }),
    makkahHotel: one(hotels, {
      fields: [groupPackages.makkahHotelId],
      references: [hotels.id],
    }),
    madinahHotel: one(hotels, {
      fields: [groupPackages.madinahHotelId],
      references: [hotels.id],
    }),
    supplier: one(suppliers, {
      fields: [groupPackages.supplierId],
      references: [suppliers.id],
    }),
    departures: many(groupDepartures),
    applications: many(applications),
    syncItems: many(vendorSyncItems),
  })
)

export const groupDeparturesRelations = relations(
  groupDepartures,
  ({ one, many }) => ({
    package: one(groupPackages, {
      fields: [groupDepartures.packageId],
      references: [groupPackages.id],
    }),
    departureCity: one(departureCities, {
      fields: [groupDepartures.departureCityId],
      references: [departureCities.id],
    }),
    applications: many(applications),
    syncItems: many(vendorSyncItems),
  })
)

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
