import { relations, sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import {
  cityNameEnum,
  hotels,
  mealPlanTypeEnum,
  transportSectors,
  vehicles,
} from "./catalog"
import {
  dateScopeEnum,
  hotelPricingBasisEnum,
  hotelRoomKindEnum,
  hotelTaxModeEnum,
  hygieneStatusEnum,
  propertyGuaranteeEnum,
  rateCurrencyEnum,
  transportRateBookingModeEnum,
  transportServiceKindEnum,
  visaBundleTypeEnum,
  visaDurationBandEnum,
} from "./shared-enums"
import { suppliers } from "./suppliers"

// ==========================================
// 1. UNIFIED `D-10` HOTEL RATE CARDS (`RT-01`, `RT-18`)
// ==========================================

export const hotelRateCards = pgTable(
  "hotel_rate_cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    hotelId: uuid("hotel_id").references(() => hotels.id, {
      onDelete: "set null",
    }),
    city: cityNameEnum("city").notNull(),
    poolLabel: text("pool_label"),
    zoneDistanceMaxMeters: integer("zone_distance_max_meters"),
    vendorRateRef: varchar("vendor_rate_ref", { length: 160 }).notNull(),
    vendorRoomLabel: text("vendor_room_label"),
    roomKind: hotelRoomKindEnum("room_kind").notNull(),
    minOccupancy: smallint("min_occupancy").notNull().default(1),
    maxOccupancy: smallint("max_occupancy").notNull().default(1),
    pricingBasis: hotelPricingBasisEnum("pricing_basis").notNull(),
    mealPlan: mealPlanTypeEnum("meal_plan").notNull().default("room_only"),
    propertyGuarantee: propertyGuaranteeEnum("property_guarantee")
      .notNull()
      .default("exact"),
    currency: rateCurrencyEnum("currency").notNull(),
    vendorPayableAmount: numeric("vendor_payable_amount", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
    taxMode: hotelTaxModeEnum("tax_mode").notNull().default("inclusive"),
    taxMultiplier: numeric("tax_multiplier", {
      precision: 6,
      scale: 4,
      mode: "number",
    })
      .notNull()
      .default(1),
    vendorRoePkrPerSar: numeric("vendor_roe_pkr_per_sar", {
      precision: 8,
      scale: 4,
      mode: "number",
    }),
    dateScope: dateScopeEnum("date_scope").notNull().default("dated_slab"),
    validFrom: date("valid_from"),
    validUntil: date("valid_until"),
    weekdayMask: smallint("weekday_mask").notNull().default(127),
    isPeakOverride: boolean("is_peak_override").notNull().default(false),
    hygieneStatus: hygieneStatusEnum("hygiene_status")
      .notNull()
      .default("active"),
    quarantineReason: text("quarantine_reason"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("uq_hrc_supplier_natural_key").on(
      table.supplierId,
      table.city,
      sql`COALESCE(${table.hotelId}::text, '')`,
      sql`COALESCE(${table.poolLabel}, '')`,
      table.vendorRateRef,
      table.roomKind,
      table.minOccupancy,
      table.maxOccupancy,
      table.mealPlan,
      table.dateScope,
      sql`COALESCE(${table.validFrom}, DATE '1970-01-01')`,
      sql`COALESCE(${table.validUntil}, DATE '2099-12-31')`,
      table.weekdayMask
    ),
    index("idx_hrc_lookup")
      .on(
        table.city,
        table.hotelId,
        table.roomKind,
        table.dateScope,
        table.validFrom,
        table.validUntil
      )
      .where(sql`${table.hygieneStatus} = 'active'`),
    index("idx_hrc_supplier_status").on(table.supplierId, table.hygieneStatus),
    check(
      "chk_hrc_rt01_hotel_or_pool",
      sql`(${table.propertyGuarantee} = 'exact' AND ${table.hotelId} IS NOT NULL) OR (${table.propertyGuarantee} = 'or_similar_pool' AND ${table.poolLabel} IS NOT NULL AND length(btrim(${table.poolLabel})) > 0)`
    ),
    check(
      "chk_hrc_zone_dist_positive",
      sql`${table.zoneDistanceMaxMeters} IS NULL OR ${table.zoneDistanceMaxMeters} > 0`
    ),
    check(
      "chk_hrc_occupancy_bounds",
      sql`${table.minOccupancy} BETWEEN 1 AND 8 AND ${table.maxOccupancy} BETWEEN 1 AND 8 AND ${table.maxOccupancy} >= ${table.minOccupancy}`
    ),
    check(
      "chk_hrc_payable_and_tax",
      sql`${table.vendorPayableAmount} > 0 AND ${table.taxMultiplier} > 0 AND (${table.vendorRoePkrPerSar} IS NULL OR ${table.vendorRoePkrPerSar} > 0)`
    ),
    check(
      "chk_hrc_dates_and_weekday",
      sql`${table.weekdayMask} BETWEEN 1 AND 127 AND (${table.dateScope} = 'unbounded_base' OR (${table.validFrom} IS NOT NULL AND ${table.validUntil} IS NOT NULL AND ${table.validUntil} >= ${table.validFrom}))`
    ),
  ]
)

// ==========================================
// 2. UNIFIED `D-10` VISA RATE CARDS (TFC `450k` Typo Cap)
// ==========================================

export const visaRateCards = pgTable(
  "visa_rate_cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    vendorRateRef: varchar("vendor_rate_ref", { length: 160 }).notNull(),
    visaBundleType: visaBundleTypeEnum("visa_bundle_type")
      .notNull()
      .default("visa_only"),
    durationBand: visaDurationBandEnum("duration_band").notNull(),
    currency: rateCurrencyEnum("currency").notNull(),
    adultPayable: numeric("adult_payable", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
    childPayable: numeric("child_payable", {
      precision: 12,
      scale: 2,
      mode: "number",
    }),
    infantPayable: numeric("infant_payable", {
      precision: 12,
      scale: 2,
      mode: "number",
    }),
    vendorRoePkrPerSar: numeric("vendor_roe_pkr_per_sar", {
      precision: 8,
      scale: 4,
      mode: "number",
    }),
    retailStandalonePkr: bigint("retail_standalone_pkr", { mode: "number" }),
    dateScope: dateScopeEnum("date_scope").notNull().default("unbounded_base"),
    validFrom: date("valid_from"),
    validUntil: date("valid_until"),
    isPeakOverride: boolean("is_peak_override").notNull().default(false),
    hygieneStatus: hygieneStatusEnum("hygiene_status")
      .notNull()
      .default("active"),
    quarantineReason: text("quarantine_reason"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("uq_vrc_supplier_ref_band").on(
      table.supplierId,
      table.vendorRateRef,
      table.visaBundleType,
      table.durationBand,
      table.dateScope,
      sql`COALESCE(${table.validFrom}, DATE '1970-01-01')`,
      sql`COALESCE(${table.validUntil}, DATE '2099-12-31')`
    ),
    index("idx_vrc_active_lookup")
      .on(table.visaBundleType, table.durationBand, table.supplierId)
      .where(sql`${table.hygieneStatus} = 'active'`),
    check(
      "chk_vrc_payables_and_typo_cap",
      sql`${table.adultPayable} >= 0 AND (${table.childPayable} IS NULL OR ${table.childPayable} >= 0) AND (${table.infantPayable} IS NULL OR ${table.infantPayable} >= 0) AND (${table.retailStandalonePkr} IS NULL OR ${table.retailStandalonePkr} >= 0) AND (${table.vendorRoePkrPerSar} IS NULL OR ${table.vendorRoePkrPerSar} > 0) AND (${table.hygieneStatus} <> 'active' OR ((${table.currency} = 'PKR' AND ${table.adultPayable} <= 200000 AND (${table.childPayable} IS NULL OR ${table.childPayable} <= 200000) AND (${table.infantPayable} IS NULL OR ${table.infantPayable} <= 200000)) OR (${table.currency} = 'SAR' AND ${table.adultPayable} <= 2500 AND (${table.childPayable} IS NULL OR ${table.childPayable} <= 2500) AND (${table.infantPayable} IS NULL OR ${table.infantPayable} <= 2500))))`
    ),
    check(
      "chk_vrc_dates",
      sql`${table.dateScope} = 'unbounded_base' OR (${table.validFrom} IS NOT NULL AND ${table.validUntil} IS NOT NULL AND ${table.validUntil} >= ${table.validFrom})`
    ),
  ]
)

// ==========================================
// 3. UNIFIED `D-10` TRANSPORT RATE CARDS
// ==========================================

export const transportRateCards = pgTable(
  "transport_rate_cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    vendorRateRef: varchar("vendor_rate_ref", { length: 160 }).notNull(),
    sectorId: uuid("sector_id").references(() => transportSectors.id, {
      onDelete: "set null",
    }),
    serviceKind: transportServiceKindEnum("service_kind")
      .notNull()
      .default("point_to_point"),
    routeCode: varchar("route_code", { length: 64 }),
    routeLabel: text("route_label").notNull(),
    originCity: text("origin_city"),
    destinationCity: text("destination_city"),
    isDirected: boolean("is_directed").notNull().default(true),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "restrict" }),
    bookingMode: transportRateBookingModeEnum("booking_mode")
      .notNull()
      .default("private_vehicle"),
    currency: rateCurrencyEnum("currency").notNull(),
    vendorPayableAmount: numeric("vendor_payable_amount", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
    vendorRoePkrPerSar: numeric("vendor_roe_pkr_per_sar", {
      precision: 8,
      scale: 4,
      mode: "number",
    }),
    dateScope: dateScopeEnum("date_scope").notNull().default("unbounded_base"),
    validFrom: date("valid_from"),
    validUntil: date("valid_until"),
    isPeakOverride: boolean("is_peak_override").notNull().default(false),
    hygieneStatus: hygieneStatusEnum("hygiene_status")
      .notNull()
      .default("active"),
    quarantineReason: text("quarantine_reason"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("uq_trc_supplier_ref_vehicle").on(
      table.supplierId,
      table.vendorRateRef,
      table.vehicleId,
      table.bookingMode,
      table.dateScope,
      sql`COALESCE(${table.validFrom}, DATE '1970-01-01')`,
      sql`COALESCE(${table.validUntil}, DATE '2099-12-31')`
    ),
    index("idx_trc_active_lookup")
      .on(table.sectorId, table.vehicleId, table.serviceKind)
      .where(sql`${table.hygieneStatus} = 'active'`),
    check(
      "chk_trc_payable_positive",
      sql`${table.vendorPayableAmount} > 0 AND (${table.vendorRoePkrPerSar} IS NULL OR ${table.vendorRoePkrPerSar} > 0)`
    ),
    check(
      "chk_trc_dates",
      sql`${table.dateScope} = 'unbounded_base' OR (${table.validFrom} IS NOT NULL AND ${table.validUntil} IS NOT NULL AND ${table.validUntil} >= ${table.validFrom})`
    ),
  ]
)

// ==========================================
// 4. VEHICLE ALIASES (`D-10`)
// ==========================================

export const vehicleAliases = pgTable(
  "vehicle_aliases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    supplierId: uuid("supplier_id").references(() => suppliers.id, {
      onDelete: "set null",
    }),
    rawLabel: text("raw_label").notNull(),
    normalizedLabel: varchar("normalized_label", { length: 160 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_vehicle_aliases_global_normalized")
      .on(table.normalizedLabel)
      .where(sql`${table.supplierId} IS NULL`),
    uniqueIndex("uq_vehicle_aliases_supplier_normalized")
      .on(table.supplierId, table.normalizedLabel)
      .where(sql`${table.supplierId} IS NOT NULL`),
    index("idx_vehicle_aliases_vehicle").on(table.vehicleId),
  ]
)

// ==========================================
// DRIZZLE RELATIONS & INFERRED TYPES
// ==========================================

export const hotelRateCardsRelations = relations(hotelRateCards, ({ one }) => ({
  supplier: one(suppliers, {
    fields: [hotelRateCards.supplierId],
    references: [suppliers.id],
  }),
  hotel: one(hotels, {
    fields: [hotelRateCards.hotelId],
    references: [hotels.id],
  }),
}))

export const visaRateCardsRelations = relations(visaRateCards, ({ one }) => ({
  supplier: one(suppliers, {
    fields: [visaRateCards.supplierId],
    references: [suppliers.id],
  }),
}))

export const transportRateCardsRelations = relations(
  transportRateCards,
  ({ one }) => ({
    supplier: one(suppliers, {
      fields: [transportRateCards.supplierId],
      references: [suppliers.id],
    }),
    sector: one(transportSectors, {
      fields: [transportRateCards.sectorId],
      references: [transportSectors.id],
    }),
    vehicle: one(vehicles, {
      fields: [transportRateCards.vehicleId],
      references: [vehicles.id],
    }),
  })
)

export const vehicleAliasesRelations = relations(vehicleAliases, ({ one }) => ({
  vehicle: one(vehicles, {
    fields: [vehicleAliases.vehicleId],
    references: [vehicles.id],
  }),
  supplier: one(suppliers, {
    fields: [vehicleAliases.supplierId],
    references: [suppliers.id],
  }),
}))

export type HotelRateCard = typeof hotelRateCards.$inferSelect
export type NewHotelRateCard = typeof hotelRateCards.$inferInsert

export type VisaRateCard = typeof visaRateCards.$inferSelect
export type NewVisaRateCard = typeof visaRateCards.$inferInsert

export type TransportRateCard = typeof transportRateCards.$inferSelect
export type NewTransportRateCard = typeof transportRateCards.$inferInsert

export type VehicleAlias = typeof vehicleAliases.$inferSelect
export type NewVehicleAlias = typeof vehicleAliases.$inferInsert
