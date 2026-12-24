import { relations, sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { applications } from "./applications"
import { user } from "./auth"
import { cityNameEnum, hotels } from "./catalog"
import type {
  VendorCatalogRatesJson,
  VendorSyncRunWarningsJson,
} from "./jsonb-parsers"
import { groupDepartures, groupPackages, groupTickets } from "./packages"
import {
  inventoryVisibilityModeEnum,
  markupModeEnum,
  seatFulfillmentModeEnum,
  supplierTierEnum,
  vendorPriceBasisEnum,
  type InventoryVisibilityMode,
  type MarkupMode,
  type SeatFulfillmentMode,
  type SupplierTier,
  type VendorPriceBasis,
} from "./shared-enums"

export {
  inventoryVisibilityModeEnum,
  markupModeEnum,
  seatFulfillmentModeEnum,
  supplierTierEnum,
  vendorPriceBasisEnum,
  type InventoryVisibilityMode,
  type MarkupMode,
  type SeatFulfillmentMode,
  type SupplierTier,
  type VendorPriceBasis,
}

// ==========================================
// 1. SUPPLIER & VENDOR SYNC ENUMS (`OD-12`)
// ==========================================

export const vendorAdapterEnum = pgEnum("vendor_adapter", [
  "manual",
  "upsky_mcp",
  "saer_mcp",
  "tfc_mcp",
  "jinnah_mcp",
  "rahimia_mcp",
  "skypass_mcp",
  "kpt_mcp",
  "travelnetwork_mcp",
])

export const vendorSyncKindEnum = pgEnum("vendor_sync_kind", [
  "umrah_package",
  "group_ticket",
])

export const vendorSyncStatusEnum = pgEnum("vendor_sync_status", [
  "staged",
  "published",
  "dismissed",
  "removed_upstream",
  "quarantined",
])

export const vendorCatalogRateKindEnum = pgEnum("vendor_catalog_rate_kind", [
  "hotel_nightly",
  "umrah_visa",
  "transport_route",
])

export type VendorAdapter = (typeof vendorAdapterEnum.enumValues)[number]
export type VendorSyncKind = (typeof vendorSyncKindEnum.enumValues)[number]
export type VendorSyncStatus = (typeof vendorSyncStatusEnum.enumValues)[number]
export type VendorCatalogRateKind =
  (typeof vendorCatalogRateKindEnum.enumValues)[number]

// ==========================================
// 2. B2B SUPPLIERS & VENDOR MARKUP RULES
// ==========================================

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: varchar("slug", { length: 64 }).notNull().unique(),
    codePrefix: varchar("code_prefix", { length: 12 }).notNull(),
    vendorAdapter: vendorAdapterEnum("vendor_adapter")
      .notNull()
      .default("manual"),
    supplierTier: supplierTierEnum("supplier_tier").notNull().default("direct"),
    priorityRank: integer("priority_rank").notNull().default(100),
    defaultPriceBasis: vendorPriceBasisEnum("default_price_basis")
      .notNull()
      .default("b2b_net"),
    supportsCommissionDeduction: boolean("supports_commission_deduction")
      .notNull()
      .default(false),
    seatFulfillmentMode: seatFulfillmentModeEnum("seat_fulfillment_mode")
      .notNull()
      .default("held_allotment"),
    bankSettlementReady: boolean("bank_settlement_ready")
      .notNull()
      .default(true),
    holdPolicySummary: text("hold_policy_summary"),
    requiresPortal2fa: boolean("requires_portal_2fa").notNull().default(false),
    autoPublishPackages: boolean("auto_publish_packages")
      .notNull()
      .default(true),
    autoPublishTickets: boolean("auto_publish_tickets").notNull().default(true),
    autoPublishNewItems: boolean("auto_publish_new_items")
      .notNull()
      .default(true),
    infantMarkupMode: markupModeEnum("infant_markup_mode")
      .notNull()
      .default("fixed_pkr"),
    infantMarkupValue: integer("infant_markup_value").notNull().default(0),
    cwbMarkupValue: integer("cwb_markup_value"),
    umrahMarkupMode: markupModeEnum("umrah_markup_mode")
      .notNull()
      .default("fixed_pkr"),
    umrahMarkupValue: integer("umrah_markup_value").notNull().default(20000),
    ticketMarkupMode: markupModeEnum("ticket_markup_mode")
      .notNull()
      .default("fixed_pkr"),
    ticketMarkupValue: integer("ticket_markup_value").notNull().default(4000),
    commissionDeductionPkr: integer("commission_deduction_pkr")
      .notNull()
      .default(0),
    ticketUmrahCommissionDeductionPkr: integer(
      "ticket_umrah_commission_deduction_pkr"
    )
      .notNull()
      .default(0),
    ticketOtherCommissionDeductionPkr: integer(
      "ticket_other_commission_deduction_pkr"
    )
      .notNull()
      .default(0),
    autoUpdatePublishedOnSync: boolean("auto_update_published_on_sync")
      .notNull()
      .default(true),
    contactPerson: text("contact_person"),
    whatsappNumber: varchar("whatsapp_number", { length: 32 }),
    phone: varchar("phone", { length: 32 }),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_supplier_active").on(table.isActive),
    uniqueIndex("uq_suppliers_vendor_adapter_non_manual")
      .on(table.vendorAdapter)
      .where(sql`${table.vendorAdapter} <> 'manual'`),
    check(
      "chk_suppliers_markups_non_negative",
      sql`${table.umrahMarkupValue} >= 0 AND ${table.ticketMarkupValue} >= 0 AND ${table.commissionDeductionPkr} >= 0 AND ${table.ticketUmrahCommissionDeductionPkr} >= 0 AND ${table.ticketOtherCommissionDeductionPkr} >= 0`
    ),
    check(
      "chk_suppliers_priority_rank_positive",
      sql`${table.priorityRank} >= 1`
    ),
    check(
      "chk_suppliers_infant_cwb_markups_non_negative",
      sql`${table.infantMarkupValue} >= 0 AND (${table.cwbMarkupValue} IS NULL OR ${table.cwbMarkupValue} >= 0)`
    ),
  ]
)

// ==========================================
// 3. STAGED VENDOR SYNC ITEMS (`Spec 0032`)
// ==========================================

export const vendorSyncItems = pgTable(
  "vendor_sync_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    itemKind: vendorSyncKindEnum("item_kind").notNull(),
    vendorExternalRef: varchar("vendor_external_ref", {
      length: 160,
    }).notNull(),
    flightGroupKey: varchar("flight_group_key", { length: 160 }),
    upstreamSource: varchar("upstream_source", { length: 64 }),
    payloadJson: jsonb("payload_json").$type<Record<string, unknown> | null>(),
    status: vendorSyncStatusEnum("status").notNull().default("staged"),
    publishedPackageId: uuid("published_package_id").references(
      () => groupPackages.id,
      { onDelete: "set null" }
    ),
    publishedDepartureId: uuid("published_departure_id").references(
      () => groupDepartures.id,
      { onDelete: "set null" }
    ),
    publishedTicketId: uuid("published_ticket_id").references(
      () => groupTickets.id,
      { onDelete: "set null" }
    ),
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
    uniqueIndex("uq_vendor_sync_supplier_ref").on(
      table.supplierId,
      table.vendorExternalRef
    ),
    index("idx_vendor_sync_status_kind_group").on(
      table.status,
      table.itemKind,
      table.flightGroupKey
    ),
    index("idx_vsi_published_pkg").on(table.publishedPackageId),
    index("idx_vsi_published_tkt").on(table.publishedTicketId),
    index("idx_vsi_supplier_status_kind_upstream").on(
      table.supplierId,
      table.status,
      table.itemKind,
      table.upstreamSource
    ),
    index("idx_vsi_published_departure")
      .on(table.publishedDepartureId)
      .where(sql`${table.publishedDepartureId} IS NOT NULL`),
  ]
)

// ==========================================
// 4. CANONICAL HOTEL ALIASES & VENDOR CATALOG RATES (`Spec 0046`)
// ==========================================
// Note: `hotelAliases` lives alongside `vendorCatalogRates` here (and is
// re-exported from `@/db/schema`) because `catalog.ts` owns enums like
// `cityNameEnum` that `applications.ts`, `packages.ts`, and `suppliers.ts`
// invoke synchronously at module load time; keeping `catalog.ts` free of
// runtime imports from `./suppliers` avoids ESM circular TDZ crashes.

export const hotelAliases = pgTable(
  "hotel_aliases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hotelId: uuid("hotel_id")
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    city: cityNameEnum("city").notNull(),
    aliasName: text("alias_name").notNull(),
    normalizedAlias: varchar("normalized_alias", { length: 160 }).notNull(),
    supplierId: uuid("supplier_id").references(() => suppliers.id, {
      onDelete: "set null",
    }),
    vendorHotelRef: varchar("vendor_hotel_ref", { length: 160 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_hotel_aliases_global_city_normalized")
      .on(table.city, table.normalizedAlias)
      .where(sql`${table.supplierId} IS NULL`),
    uniqueIndex("uq_hotel_aliases_supplier_city_normalized")
      .on(table.supplierId, table.city, table.normalizedAlias)
      .where(sql`${table.supplierId} IS NOT NULL`),
    index("idx_hotel_aliases_hotel").on(table.hotelId),
    index("idx_hotel_aliases_supplier_ref").on(
      table.supplierId,
      table.vendorHotelRef
    ),
    uniqueIndex("uq_hotel_aliases_supplier_vendor_ref")
      .on(table.supplierId, table.city, table.vendorHotelRef)
      .where(
        sql`${table.supplierId} IS NOT NULL AND ${table.vendorHotelRef} IS NOT NULL`
      ),
  ]
)

export const vendorCatalogRates = pgTable(
  "vendor_catalog_rates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    rateKind: vendorCatalogRateKindEnum("rate_kind").notNull(),
    vendorRef: varchar("vendor_ref", { length: 160 }).notNull(),
    hotelId: uuid("hotel_id").references(() => hotels.id, {
      onDelete: "set null",
    }),
    city: cityNameEnum("city"),
    title: text("title").notNull(),
    routeOrVehicle: text("route_or_vehicle"),
    primaryNetPkr: bigint("primary_net_pkr", { mode: "number" }).notNull(),
    secondaryNetPkr: bigint("secondary_net_pkr", { mode: "number" }),
    tertiaryNetPkr: bigint("tertiary_net_pkr", { mode: "number" }),
    currency: varchar("currency", { length: 8 }).notNull().default("PKR"),
    roePkrPerSar: numeric("roe_pkr_per_sar", {
      precision: 8,
      scale: 4,
      mode: "number",
    }),
    validFrom: date("valid_from"),
    validUntil: date("valid_until"),
    mealPlan: varchar("meal_plan", { length: 32 }),
    ratesJsonb: jsonb("rates_jsonb").$type<VendorCatalogRatesJson | null>(),
    isActive: boolean("is_active").notNull().default(true),
    includesTransport: boolean("includes_transport"),
    metadataJson: jsonb("metadata_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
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
    uniqueIndex("uq_vendor_catalog_rates_supplier_kind_ref").on(
      table.supplierId,
      table.rateKind,
      table.vendorRef
    ),
    index("idx_vendor_catalog_rates_hotel").on(table.hotelId),
    index("idx_vendor_catalog_rates_kind_city").on(table.rateKind, table.city),
    check(
      "chk_vendor_catalog_rates_non_negative",
      sql`${table.primaryNetPkr} >= 0 AND (${table.secondaryNetPkr} IS NULL OR ${table.secondaryNetPkr} >= 0) AND (${table.tertiaryNetPkr} IS NULL OR ${table.tertiaryNetPkr} >= 0)`
    ),
    check(
      "chk_vendor_catalog_rates_currency",
      sql`${table.currency} IN ('PKR', 'SAR')`
    ),
    check(
      "chk_vendor_catalog_rates_roe_positive",
      sql`${table.roePkrPerSar} IS NULL OR ${table.roePkrPerSar} > 0`
    ),
  ]
)

// ==========================================
// 5. SERVER-SIDE SYNC OBSERVABILITY & CONTROL PLANE (`Spec 0062`)
// ==========================================

export const vendorSyncRuns = pgTable(
  "vendor_sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: varchar("run_id", { length: 64 }).notNull(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    triggerKind: varchar("trigger_kind", { length: 24 }).notNull(), // scheduled | manual | bootstrap | publish_staged
    phase: varchar("phase", { length: 24 }).notNull(), // phase1_fast | phase2_deep | reconcile
    status: varchar("status", { length: 32 }).notNull(), // running | succeeded | partial | cooldown | drop_breaker | failed
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    httpStatus: integer("http_status"),
    cooldownUntil: timestamp("cooldown_until", { withTimezone: true }),
    itemsFetched: integer("items_fetched").notNull().default(0),
    itemsChanged: integer("items_changed").notNull().default(0),
    itemsPublished: integer("items_published").notNull().default(0),
    itemsStaged: integer("items_staged").notNull().default(0),
    itemsQuarantined: integer("items_quarantined").notNull().default(0),
    itemsClosed: integer("items_closed").notNull().default(0),
    dropRatioPrev: integer("drop_ratio_prev"),
    dropRatioCurr: integer("drop_ratio_curr"),
    errorSummary: text("error_summary"),
    failureKind: varchar("failure_kind", { length: 40 }),
    warningsJson: jsonb("warnings_json").$type<VendorSyncRunWarningsJson | null>(),
    metricsJson: jsonb("metrics_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (table) => [
    index("idx_vendor_sync_runs_supplier_started").on(
      table.supplierId,
      table.startedAt.desc()
    ),
    index("idx_vendor_sync_runs_run_supplier_phase").on(
      table.runId,
      table.supplierId,
      table.phase
    ),
  ]
)

export const vendorSyncSettings = pgTable(
  "vendor_sync_settings",
  {
    id: varchar("id", { length: 32 }).primaryKey().default("default"),
    globalEnabled: boolean("global_enabled").notNull().default(false),
    windowStartPkt: varchar("window_start_pkt", { length: 5 })
      .notNull()
      .default("09:00"),
    windowEndPkt: varchar("window_end_pkt", { length: 5 })
      .notNull()
      .default("23:00"),
    cadenceMinutes: integer("cadence_minutes").notNull().default(45),
    dropBreakerRatio: numeric("drop_breaker_ratio", {
      precision: 4,
      scale: 2,
      mode: "number",
    })
      .notNull()
      .default(0.5),
    dropBreakerConfirmations: integer("drop_breaker_confirmations")
      .notNull()
      .default(2),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check("chk_vendor_sync_settings_singleton", sql`${table.id} = 'default'`),
    check(
      "chk_vendor_sync_settings_cadence_bounds",
      sql`${table.cadenceMinutes} BETWEEN 15 AND 720`
    ),
    check(
      "chk_vendor_sync_settings_drop_confirmations_bounds",
      sql`${table.dropBreakerConfirmations} BETWEEN 1 AND 5`
    ),
    check(
      "chk_vendor_sync_settings_drop_ratio_bounds",
      sql`${table.dropBreakerRatio} > 0 AND ${table.dropBreakerRatio} <= 1`
    ),
  ]
)

// ==========================================
// 6. DRIZZLE RELATIONS & INFERENCES
// ==========================================

export const hotelsRelations = relations(hotels, ({ many }) => ({
  aliases: many(hotelAliases),
  catalogRates: many(vendorCatalogRates),
}))

export const hotelAliasesRelations = relations(hotelAliases, ({ one }) => ({
  hotel: one(hotels, {
    fields: [hotelAliases.hotelId],
    references: [hotels.id],
  }),
  supplier: one(suppliers, {
    fields: [hotelAliases.supplierId],
    references: [suppliers.id],
  }),
}))

export const vendorCatalogRatesRelations = relations(
  vendorCatalogRates,
  ({ one }) => ({
    supplier: one(suppliers, {
      fields: [vendorCatalogRates.supplierId],
      references: [suppliers.id],
    }),
    hotel: one(hotels, {
      fields: [vendorCatalogRates.hotelId],
      references: [hotels.id],
    }),
  })
)

export const suppliersRelations = relations(suppliers, ({ many }) => ({
  syncItems: many(vendorSyncItems),
  syncRuns: many(vendorSyncRuns),
  catalogRates: many(vendorCatalogRates),
  hotelAliases: many(hotelAliases),
  packages: many(groupPackages),
  tickets: many(groupTickets),
  applications: many(applications),
}))

export const vendorSyncRunsRelations = relations(vendorSyncRuns, ({ one }) => ({
  supplier: one(suppliers, {
    fields: [vendorSyncRuns.supplierId],
    references: [suppliers.id],
  }),
}))

export const vendorSyncSettingsRelations = relations(
  vendorSyncSettings,
  ({ one }) => ({
    updatedByUser: one(user, {
      fields: [vendorSyncSettings.updatedByUserId],
      references: [user.id],
    }),
  })
)

export const vendorSyncItemsRelations = relations(
  vendorSyncItems,
  ({ one }) => ({
    supplier: one(suppliers, {
      fields: [vendorSyncItems.supplierId],
      references: [suppliers.id],
    }),
    publishedPackage: one(groupPackages, {
      fields: [vendorSyncItems.publishedPackageId],
      references: [groupPackages.id],
    }),
    publishedDeparture: one(groupDepartures, {
      fields: [vendorSyncItems.publishedDepartureId],
      references: [groupDepartures.id],
    }),
    publishedTicket: one(groupTickets, {
      fields: [vendorSyncItems.publishedTicketId],
      references: [groupTickets.id],
    }),
  })
)

export type Supplier = typeof suppliers.$inferSelect
export type NewSupplier = typeof suppliers.$inferInsert

export type VendorSyncItem = typeof vendorSyncItems.$inferSelect
export type NewVendorSyncItem = typeof vendorSyncItems.$inferInsert

export type HotelAlias = typeof hotelAliases.$inferSelect
export type NewHotelAlias = typeof hotelAliases.$inferInsert

export type VendorCatalogRate = typeof vendorCatalogRates.$inferSelect
export type NewVendorCatalogRate = typeof vendorCatalogRates.$inferInsert

export type VendorSyncRun = typeof vendorSyncRuns.$inferSelect
export type NewVendorSyncRun = typeof vendorSyncRuns.$inferInsert

export type VendorSyncSettings = typeof vendorSyncSettings.$inferSelect
export type NewVendorSyncSettings = typeof vendorSyncSettings.$inferInsert
