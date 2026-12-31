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
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import {
  airlines,
  cityNameEnum,
  departureCities,
  hotels,
  mealPlanTypeEnum,
} from "./catalog"
import type { FlightSegmentsJson, RoomOccupancyRules } from "./jsonb-parsers"
import {
  groupDepartureStatusEnum,
  inventoryClosedReasonEnum,
  inventoryVisibilityModeEnum,
  markupModeEnum,
  propertyGuaranteeEnum,
  umrahOptionTierEnum,
  umrahPackageModeEnum,
  vendorPriceBasisEnum,
} from "./shared-enums"
import { suppliers } from "./suppliers"

// ==========================================
// 1. NORMALIZED UMRAH FLIGHT GROUPS (`P-01`, `RT-05`, `RT-07`, `RT-11`)
// ==========================================

export const umrahFlightGroups = pgTable(
  "umrah_flight_groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchCode: varchar("batch_code", { length: 48 }).notNull().unique(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    vendorExternalRef: varchar("vendor_external_ref", {
      length: 160,
    }).notNull(),
    upstreamSource: varchar("upstream_source", { length: 64 }),
    canonicalFlightKey: varchar("canonical_flight_key", { length: 160 }),
    packageMode: umrahPackageModeEnum("package_mode")
      .notNull()
      .default("with_flight"),

    // Flight Schedule (nullable when `package_mode = 'land_only'`)
    departureCityId: uuid("departure_city_id").references(
      () => departureCities.id,
      { onDelete: "restrict" }
    ),
    arrivalAirportCode: varchar("arrival_airport_code", { length: 8 }),
    airlineId: uuid("airline_id").references(() => airlines.id, {
      onDelete: "restrict",
    }),
    airlineNameSnapshot: text("airline_name_snapshot"),
    departureDate: date("departure_date"),
    returnDate: date("return_date"),
    durationDays: integer("duration_days"),
    outboundFlightNo: varchar("outbound_flight_no", { length: 64 }),
    outboundDepTime: varchar("outbound_dep_time", { length: 16 }),
    outboundArrTime: varchar("outbound_arr_time", { length: 16 }),
    outboundArrivesNextDay: boolean("outbound_arrives_next_day")
      .notNull()
      .default(false),
    returnFlightNo: varchar("return_flight_no", { length: 64 }),
    returnDepTime: varchar("return_dep_time", { length: 16 }),
    returnArrTime: varchar("return_arr_time", { length: 16 }),
    returnArrivesNextDay: boolean("return_arrives_next_day")
      .notNull()
      .default(false),
    isDirect: boolean("is_direct").notNull().default(true),
    stopsCount: smallint("stops_count").notNull().default(0),
    viaAirportCode: varchar("via_airport_code", { length: 8 }),
    segmentsJson: jsonb("segments_json").$type<FlightSegmentsJson | null>(),
    outboundBaggageKg: integer("outbound_baggage_kg"),
    returnBaggageKg: integer("return_baggage_kg"),
    handCarryKg: integer("hand_carry_kg"),
    baggageLabel: text("baggage_label"),
    inFlightMealIncluded: boolean("in_flight_meal_included"),

    // Atomic Seat Pool (`RT-05`)
    totalSeats: integer("total_seats").notNull().default(0),
    bookedSeats: integer("booked_seats").notNull().default(0),
    vendorAvailableSeats: integer("vendor_available_seats"),
    localUnconfirmedHolds: integer("local_unconfirmed_holds")
      .notNull()
      .default(0),
    vendorReportedSeats: integer("vendor_reported_seats"),
    seatsPlus: boolean("seats_plus").notNull().default(false),
    status: groupDepartureStatusEnum("status").notNull().default("open"),
    closedReason: inventoryClosedReasonEnum("closed_reason"),
    visibilityMode: inventoryVisibilityModeEnum("visibility_mode")
      .notNull()
      .default("live"),
    dedupWinnerGroupId: uuid("dedup_winner_group_id").references(
      (): AnyPgColumn => umrahFlightGroups.id,
      { onDelete: "set null" }
    ),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("uq_umrah_fg_supplier_ref").on(
      table.supplierId,
      table.vendorExternalRef
    ),
    index("idx_fg_live_search")
      .on(
        table.packageMode,
        table.departureCityId,
        table.departureDate,
        table.status
      )
      .where(
        sql`${table.archivedAt} IS NULL AND ${table.visibilityMode} = 'live' AND ${table.status} IN ('open', 'filling_fast')`
      ),
    index("idx_fg_canonical_status").on(table.canonicalFlightKey, table.status),
    check(
      "chk_umrah_fg_with_flight_dates",
      sql`${table.packageMode} = 'land_only' OR (${table.departureDate} IS NOT NULL AND ${table.returnDate} IS NOT NULL AND ${table.returnDate} > ${table.departureDate})`
    ),
    check(
      "chk_umrah_fg_seats_and_stops",
      sql`${table.totalSeats} >= 0 AND ${table.bookedSeats} >= 0 AND ${table.bookedSeats} <= ${table.totalSeats} AND (${table.vendorAvailableSeats} IS NULL OR ${table.vendorAvailableSeats} >= 0) AND ${table.localUnconfirmedHolds} >= 0 AND (${table.vendorReportedSeats} IS NULL OR ${table.vendorReportedSeats} >= 0) AND ${table.stopsCount} BETWEEN 0 AND 3 AND (${table.durationDays} IS NULL OR ${table.durationDays} >= 1)`
    ),
    check(
      "chk_umrah_fg_baggage_non_neg",
      sql`(${table.outboundBaggageKg} IS NULL OR ${table.outboundBaggageKg} >= 0) AND (${table.returnBaggageKg} IS NULL OR ${table.returnBaggageKg} >= 0) AND (${table.handCarryKg} IS NULL OR ${table.handCarryKg} >= 0)`
    ),
  ]
)

// ==========================================
// 2. NORMALIZED UMRAH PACKAGE OPTIONS (`D-20`, `P-07`, `P-10`, `P-20`, `RT-08`, `SAER-WIN-06`)
// ==========================================

export const umrahPackageOptions = pgTable(
  "umrah_package_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    flightGroupId: uuid("flight_group_id")
      .notNull()
      .references(() => umrahFlightGroups.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    optionCode: varchar("option_code", { length: 64 }).notNull(),
    title: text("title").notNull(),
    tier: umrahOptionTierEnum("tier").notNull().default("economy"),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    vendorExternalRef: varchar("vendor_external_ref", {
      length: 160,
    }).notNull(),
    rawOptionRef: varchar("raw_option_ref", { length: 200 }),
    upstreamSource: varchar("upstream_source", { length: 64 }),
    priceBasis: vendorPriceBasisEnum("price_basis")
      .notNull()
      .default("b2b_net"),
    comTypeFlag: smallint("com_type_flag"),
    commissionDeductionPkr: integer("commission_deduction_pkr")
      .notNull()
      .default(0),

    // Stay & Inclusion Summary (`D-20` fail-closed `includes_ziyarat = false`)
    totalMakkahNights: integer("total_makkah_nights").notNull().default(0),
    totalMadinahNights: integer("total_madinah_nights").notNull().default(0),
    hotelMealPlan: mealPlanTypeEnum("hotel_meal_plan")
      .notNull()
      .default("room_only"),
    includesVisa: boolean("includes_visa").notNull().default(true),
    includesTransport: boolean("includes_transport").notNull().default(true),
    includesZiyarat: boolean("includes_ziyarat").notNull().default(false),
    giftedInclusions: jsonb("gifted_inclusions")
      .$type<string[]>()
      .notNull()
      .default([]),
    roomOccupancyRulesJson: jsonb("room_occupancy_rules_json")
      .$type<RoomOccupancyRules>()
      .notNull()
      .default({
        doubleMultiple: 1,
        tripleMultiple: 1,
        quadMultiple: 1,
        quintMultiple: 1,
      }),
    isLeadOption: boolean("is_lead_option").notNull().default(false),
    isFeatured: boolean("is_featured").notNull().default(false),
    isPublished: boolean("is_published").notNull().default(false),
    visibilityMode: inventoryVisibilityModeEnum("visibility_mode")
      .notNull()
      .default("live"),
    seoIndexable: boolean("seo_indexable").notNull().default(false),
    expiredRedirectSlug: text("expired_redirect_slug"),
    quarantineReason: text("quarantine_reason"),

    // Strict 7-Tier Net PKR (`super_admin` ONLY — NULL not offered, 0 on request, >= 5000 exact)
    netSharingPkr: bigint("net_sharing_pkr", { mode: "number" }),
    netQuintPkr: bigint("net_quint_pkr", { mode: "number" }),
    netQuadPkr: bigint("net_quad_pkr", { mode: "number" }),
    netTriplePkr: bigint("net_triple_pkr", { mode: "number" }),
    netDoublePkr: bigint("net_double_pkr", { mode: "number" }),
    netCwbPkr: bigint("net_cwb_pkr", { mode: "number" }),
    netInfantPkr: bigint("net_infant_pkr", { mode: "number" }),

    // Strict 7-Tier Retail PKR (Storefront & `staff` — NULL not offered, 0 on request, >= 5000 exact)
    sharingPkr: bigint("sharing_pkr", { mode: "number" }),
    quintPkr: bigint("quint_pkr", { mode: "number" }),
    quadPkr: bigint("quad_pkr", { mode: "number" }),
    triplePkr: bigint("triple_pkr", { mode: "number" }),
    doublePkr: bigint("double_pkr", { mode: "number" }),
    cwbPkr: bigint("cwb_pkr", { mode: "number" }),
    infantPkr: bigint("infant_pkr", { mode: "number" }),

    leadPricePkr: bigint("lead_price_pkr", { mode: "number" }),
    promoDiscountPkr: bigint("promo_discount_pkr", { mode: "number" }),
    promoEndsAt: timestamp("promo_ends_at", { withTimezone: true }),
    lockRetailPrices: boolean("lock_retail_prices").notNull().default(false),
    lockCuratedHotels: boolean("lock_curated_hotels").notNull().default(false),
    customMarkupMode: markupModeEnum("custom_markup_mode"),
    customMarkupValue: integer("custom_markup_value"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("uq_umrah_opt_supplier_ref").on(
      table.supplierId,
      table.vendorExternalRef
    ),
    index("idx_opt_live_sort")
      .on(table.tier, table.leadPricePkr, table.flightGroupId)
      .where(
        sql`${table.archivedAt} IS NULL AND ${table.isPublished} = true AND ${table.visibilityMode} = 'live' AND ${table.leadPricePkr} IS NOT NULL`
      ),
    index("idx_opt_flight_group").on(table.flightGroupId),
    check(
      "chk_umrah_opt_net_min_5000",
      sql`(${table.netSharingPkr} IS NULL OR ${table.netSharingPkr} = 0 OR ${table.netSharingPkr} >= 5000) AND (${table.netQuintPkr} IS NULL OR ${table.netQuintPkr} = 0 OR ${table.netQuintPkr} >= 5000) AND (${table.netQuadPkr} IS NULL OR ${table.netQuadPkr} = 0 OR ${table.netQuadPkr} >= 5000) AND (${table.netTriplePkr} IS NULL OR ${table.netTriplePkr} = 0 OR ${table.netTriplePkr} >= 5000) AND (${table.netDoublePkr} IS NULL OR ${table.netDoublePkr} = 0 OR ${table.netDoublePkr} >= 5000) AND (${table.netCwbPkr} IS NULL OR ${table.netCwbPkr} = 0 OR ${table.netCwbPkr} >= 5000) AND (${table.netInfantPkr} IS NULL OR ${table.netInfantPkr} = 0 OR ${table.netInfantPkr} >= 5000)`
    ),
    check(
      "chk_umrah_opt_retail_min_5000",
      sql`(${table.sharingPkr} IS NULL OR ${table.sharingPkr} = 0 OR ${table.sharingPkr} >= 5000) AND (${table.quintPkr} IS NULL OR ${table.quintPkr} = 0 OR ${table.quintPkr} >= 5000) AND (${table.quadPkr} IS NULL OR ${table.quadPkr} = 0 OR ${table.quadPkr} >= 5000) AND (${table.triplePkr} IS NULL OR ${table.triplePkr} = 0 OR ${table.triplePkr} >= 5000) AND (${table.doublePkr} IS NULL OR ${table.doublePkr} = 0 OR ${table.doublePkr} >= 5000) AND (${table.cwbPkr} IS NULL OR ${table.cwbPkr} = 0 OR ${table.cwbPkr} >= 5000) AND (${table.infantPkr} IS NULL OR ${table.infantPkr} = 0 OR ${table.infantPkr} >= 5000) AND (${table.leadPricePkr} IS NULL OR ${table.leadPricePkr} = 0 OR ${table.leadPricePkr} >= 5000)`
    ),
    check(
      "chk_umrah_opt_nights_and_misc",
      sql`${table.totalMakkahNights} >= 0 AND ${table.totalMadinahNights} >= 0 AND ${table.commissionDeductionPkr} >= 0 AND (${table.promoDiscountPkr} IS NULL OR ${table.promoDiscountPkr} >= 0) AND (${table.customMarkupValue} IS NULL OR ${table.customMarkupValue} >= 0)`
    ),
  ]
)

// ==========================================
// 3. NORMALIZED UMRAH PACKAGE STAY LEGS (`Crack #6`, SAER `0m` Ban, `RT-11`)
// ==========================================

export const umrahPackageStayLegs = pgTable(
  "umrah_package_stay_legs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    packageOptionId: uuid("package_option_id")
      .notNull()
      .references(() => umrahPackageOptions.id, { onDelete: "cascade" }),
    legOrder: integer("leg_order").notNull(),
    city: cityNameEnum("city").notNull(),
    hotelId: uuid("hotel_id").references(() => hotels.id, {
      onDelete: "set null",
    }),
    hotelNameSnapshot: text("hotel_name_snapshot").notNull(),
    starsSnapshot: smallint("stars_snapshot"),
    distanceMetersSnapshot: integer("distance_meters_snapshot"),
    isShuttle: boolean("is_shuttle").notNull().default(false),
    propertyGuarantee: propertyGuaranteeEnum("property_guarantee")
      .notNull()
      .default("or_similar_pool"),
    nights: integer("nights").notNull(),
    checkInDate: date("check_in_date"),
    checkOutDate: date("check_out_date"),
  },
  (table) => [
    uniqueIndex("uq_umrah_stay_leg_order").on(
      table.packageOptionId,
      table.legOrder
    ),
    index("idx_legs_hotel_city")
      .on(table.hotelId, table.city)
      .where(sql`${table.hotelId} IS NOT NULL`),
    check(
      "chk_umrah_stay_leg_bounds",
      sql`${table.legOrder} >= 1 AND ${table.nights} > 0 AND (${table.starsSnapshot} IS NULL OR ${table.starsSnapshot} BETWEEN 1 AND 5) AND (${table.distanceMetersSnapshot} IS NULL OR ${table.distanceMetersSnapshot} > 0) AND (${table.checkInDate} IS NULL OR ${table.checkOutDate} IS NULL OR ${table.checkOutDate} > ${table.checkInDate})`
    ),
  ]
)

// ==========================================
// DRIZZLE RELATIONS & INFERRED TYPES
// ==========================================

export const umrahFlightGroupsRelations = relations(
  umrahFlightGroups,
  ({ one, many }) => ({
    supplier: one(suppliers, {
      fields: [umrahFlightGroups.supplierId],
      references: [suppliers.id],
    }),
    departureCity: one(departureCities, {
      fields: [umrahFlightGroups.departureCityId],
      references: [departureCities.id],
    }),
    airline: one(airlines, {
      fields: [umrahFlightGroups.airlineId],
      references: [airlines.id],
    }),
    options: many(umrahPackageOptions),
  })
)

export const umrahPackageOptionsRelations = relations(
  umrahPackageOptions,
  ({ one, many }) => ({
    flightGroup: one(umrahFlightGroups, {
      fields: [umrahPackageOptions.flightGroupId],
      references: [umrahFlightGroups.id],
    }),
    supplier: one(suppliers, {
      fields: [umrahPackageOptions.supplierId],
      references: [suppliers.id],
    }),
    stayLegs: many(umrahPackageStayLegs),
  })
)

export const umrahPackageStayLegsRelations = relations(
  umrahPackageStayLegs,
  ({ one }) => ({
    packageOption: one(umrahPackageOptions, {
      fields: [umrahPackageStayLegs.packageOptionId],
      references: [umrahPackageOptions.id],
    }),
    hotel: one(hotels, {
      fields: [umrahPackageStayLegs.hotelId],
      references: [hotels.id],
    }),
  })
)

export type UmrahFlightGroup = typeof umrahFlightGroups.$inferSelect
export type NewUmrahFlightGroup = typeof umrahFlightGroups.$inferInsert

export type UmrahPackageOption = typeof umrahPackageOptions.$inferSelect
export type NewUmrahPackageOption = typeof umrahPackageOptions.$inferInsert

export type UmrahPackageStayLeg = typeof umrahPackageStayLegs.$inferSelect
export type NewUmrahPackageStayLeg = typeof umrahPackageStayLegs.$inferInsert
