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
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { user } from "./auth"
import { departureCities, roomTypeEnum } from "./catalog"
import type {
  FlightSegmentsJson,
  GdsBaggageJson,
  GdsFareRulesJson,
  QuoteOptionImmutableSnapshot,
  RoomMixJson,
} from "./jsonb-parsers"
import { groupTickets } from "./packages"
import { umrahPackageOptions } from "./packages-v2"
import {
  cabinClassEnum,
  customerQuoteStatusEnum,
  customerTypeEnum,
  generatedDocTemplateKindEnum,
  rateCurrencyEnum,
  vendorAdapterEnum,
} from "./shared-enums"
import { suppliers } from "./suppliers"

// ==========================================
// 1. UNIFIED CUSTOMER CRM (`D-06`, `RT-09`)
// ==========================================

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerCode: varchar("customer_code", { length: 48 }).notNull().unique(),
    fullName: text("full_name").notNull(),
    phoneE164: varchar("phone_e164", { length: 32 }).notNull().unique(),
    whatsappE164: varchar("whatsapp_e164", { length: 32 }),
    secondaryPhonesJson: jsonb("secondary_phones_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    email: varchar("email", { length: 255 }),
    city: text("city"),
    country: text("country").notNull().default("Pakistan"),
    customerType: customerTypeEnum("customer_type")
      .notNull()
      .default("individual"),
    preferredGatewayId: uuid("preferred_gateway_id").references(
      () => departureCities.id,
      { onDelete: "set null" }
    ),
    assignedStaffId: text("assigned_staff_id").references(() => user.id, {
      onDelete: "set null",
    }),
    mergedIntoCustomerId: uuid("merged_into_customer_id").references(
      (): AnyPgColumn => customers.id,
      { onDelete: "set null" }
    ),
    notes: text("notes"),

    // First-touch SEO / GEO / Paid Attribution
    utmSource: varchar("utm_source", { length: 120 }),
    utmMedium: varchar("utm_medium", { length: 120 }),
    utmCampaign: varchar("utm_campaign", { length: 160 }),
    utmContent: varchar("utm_content", { length: 160 }),
    utmTerm: varchar("utm_term", { length: 160 }),
    landingPage: text("landing_page"),
    httpReferrer: text("http_referrer"),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_customers_assigned_staff").on(table.assignedStaffId),
    index("idx_customers_merged_into")
      .on(table.mergedIntoCustomerId)
      .where(sql`${table.mergedIntoCustomerId} IS NOT NULL`),
    index("idx_customers_utm_source_campaign").on(
      table.utmSource,
      table.utmCampaign
    ),
  ]
)

// ==========================================
// 2. CUSTOMER QUOTES (`D-06`, `D-09`, `D-16`, `RT-17`)
// ==========================================

export const customerQuotes = pgTable(
  "customer_quotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    quoteCode: varchar("quote_code", { length: 48 }).notNull().unique(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    status: customerQuoteStatusEnum("status").notNull().default("draft"),
    publicShareToken: varchar("public_share_token", { length: 128 })
      .notNull()
      .unique(),
    adults: integer("adults").notNull().default(1),
    children: integer("children").notNull().default(0),
    childrenWithoutBed: integer("children_without_bed").notNull().default(0),
    infants: integer("infants").notNull().default(0),
    validUntil: timestamp("valid_until", { withTimezone: true }),
    customerNotes: text("customer_notes"),
    internalNotes: text("internal_notes"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    approvedDiscountByUserId: text("approved_discount_by_user_id").references(
      () => user.id,
      { onDelete: "set null" }
    ),
    approvedDiscountAt: timestamp("approved_discount_at", {
      withTimezone: true,
    }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_customer_quotes_customer_status").on(
      table.customerId,
      table.status
    ),
    index("idx_customer_quotes_valid_until").on(table.validUntil),
    check(
      "chk_customer_quotes_pax_and_version",
      sql`${table.adults} >= 1 AND ${table.children} >= 0 AND ${table.childrenWithoutBed} >= 0 AND ${table.childrenWithoutBed} <= ${table.children} AND ${table.infants} >= 0 AND ${table.version} >= 1`
    ),
  ]
)

// ==========================================
// 3. LIVE GDS / NDC QUOTES (`D-03`, Admin Desk Only)
// ==========================================

export const liveGdsQuotes = pgTable(
  "live_gds_quotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    providerAdapter: vendorAdapterEnum("provider_adapter").notNull(),
    cabinClass: cabinClassEnum("cabin_class").notNull().default("economy"),
    isRoundTrip: boolean("is_round_trip").notNull().default(true),
    isMultiCity: boolean("is_multi_city").notNull().default(false),
    originCode: varchar("origin_code", { length: 8 }).notNull(),
    destinationCode: varchar("destination_code", { length: 8 }).notNull(),
    departureDate: date("departure_date").notNull(),
    returnDate: date("return_date"),
    airlineIata: varchar("airline_iata", { length: 4 }),
    airlineNameSnapshot: text("airline_name_snapshot"),
    segmentsJson: jsonb("segments_json").$type<FlightSegmentsJson | null>(),
    baggageJson: jsonb("baggage_json").$type<GdsBaggageJson | null>(),
    fareRulesJson: jsonb("fare_rules_json").$type<GdsFareRulesJson | null>(),
    currency: rateCurrencyEnum("currency").notNull().default("PKR"),
    grossFarePkr: bigint("gross_fare_pkr", { mode: "number" }).notNull(),
    commissionDeductionPkr: bigint("commission_deduction_pkr", {
      mode: "number",
    })
      .notNull()
      .default(0),
    netPayablePkr: bigint("net_payable_pkr", { mode: "number" }).notNull(),
    suggestedRetailPkr: bigint("suggested_retail_pkr", {
      mode: "number",
    }).notNull(),
    holdTtlMinutes: integer("hold_ttl_minutes"),
    holdPnr: varchar("hold_pnr", { length: 64 }),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_live_gds_quotes_supplier_created").on(
      table.supplierId,
      table.createdAt
    ),
    index("idx_live_gds_quotes_route_date").on(
      table.originCode,
      table.destinationCode,
      table.departureDate
    ),
    check(
      "chk_live_gds_quotes_fares_and_dates",
      sql`${table.grossFarePkr} >= 0 AND ${table.commissionDeductionPkr} >= 0 AND ${table.netPayablePkr} >= 0 AND ${table.suggestedRetailPkr} >= 0 AND (${table.holdTtlMinutes} IS NULL OR ${table.holdTtlMinutes} > 0) AND (${table.returnDate} IS NULL OR ${table.returnDate} >= ${table.departureDate})`
    ),
  ]
)

// ==========================================
// 4. CUSTOMER QUOTE OPTIONS (`D-06`, `D-09`, `RT-07`, `RT-13`, Law #9)
// ==========================================

export const customerQuoteOptions = pgTable(
  "customer_quote_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => customerQuotes.id, { onDelete: "cascade" }),
    optionOrder: integer("option_order").notNull(),
    label: text("label").notNull(),
    sourceKind: varchar("source_kind", { length: 32 }).notNull(),
    sourcePackageOptionId: uuid("source_package_option_id").references(
      () => umrahPackageOptions.id,
      { onDelete: "set null" }
    ),
    sourceGroupTicketId: uuid("source_group_ticket_id").references(
      () => groupTickets.id,
      { onDelete: "set null" }
    ),
    sourceLiveGdsQuoteId: uuid("source_live_gds_quote_id").references(
      () => liveGdsQuotes.id,
      { onDelete: "set null" }
    ),
    primaryRoomTier: roomTypeEnum("primary_room_tier"),
    roomMixJson: jsonb("room_mix_json")
      .$type<RoomMixJson>()
      .notNull()
      .default([]),
    immutableSnapshotJson: jsonb("immutable_snapshot_json")
      .$type<QuoteOptionImmutableSnapshot>()
      .notNull(),
    totalRetailPkr: bigint("total_retail_pkr", { mode: "number" }).notNull(),
    totalNetCostPkr: bigint("total_net_cost_pkr", { mode: "number" }),
    marginPkr: bigint("margin_pkr", { mode: "number" }),
    minAllowedRetailPkr: bigint("min_allowed_retail_pkr", { mode: "number" }),
    belowMinMargin: boolean("below_min_margin").notNull().default(false),
    isRecommended: boolean("is_recommended").notNull().default(false),
    isSelectedByCustomer: boolean("is_selected_by_customer")
      .notNull()
      .default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("uq_customer_quote_option_order").on(
      table.quoteId,
      table.optionOrder
    ),
    index("idx_customer_quote_options_quote").on(table.quoteId),
    check(
      "chk_customer_quote_options_bounds",
      sql`${table.optionOrder} >= 1 AND ${table.sourceKind} IN ('umrah_package', 'group_ticket', 'live_gds', 'custom_mix', 'hotels_only') AND ${table.totalRetailPkr} >= 0 AND (${table.totalNetCostPkr} IS NULL OR ${table.totalNetCostPkr} >= 0) AND (${table.minAllowedRetailPkr} IS NULL OR ${table.minAllowedRetailPkr} >= 0)`
    ),
  ]
)

// ==========================================
// 5. GENERATED DOCUMENTS (`D-06`, `RT-17`, `RT-19`)
// ==========================================

export const generatedDocuments = pgTable(
  "generated_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    docCode: varchar("doc_code", { length: 48 }).notNull().unique(),
    templateKind: generatedDocTemplateKindEnum("template_kind").notNull(),
    aspectRatio: varchar("aspect_ratio", { length: 24 }).notNull(),
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    customerQuoteId: uuid("customer_quote_id").references(
      () => customerQuotes.id,
      { onDelete: "set null" }
    ),
    selectedOptionIdsJson: jsonb("selected_option_ids_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    selectedRoomColumnsJson: jsonb("selected_room_columns_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    renderSnapshotJson: jsonb("render_snapshot_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    validUntil: timestamp("valid_until", { withTimezone: true }),
    r2StorageKey: text("r2_storage_key"),
    r2PurgedAt: timestamp("r2_purged_at", { withTimezone: true }),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_generated_docs_quote").on(table.customerQuoteId),
    index("idx_generated_docs_customer").on(table.customerId),
    index("idx_generated_docs_template_created").on(
      table.templateKind,
      table.createdAt
    ),
  ]
)

// ==========================================
// DRIZZLE RELATIONS & INFERRED TYPES
// ==========================================

export const customersRelations = relations(customers, ({ one, many }) => ({
  preferredGateway: one(departureCities, {
    fields: [customers.preferredGatewayId],
    references: [departureCities.id],
  }),
  assignedStaff: one(user, {
    fields: [customers.assignedStaffId],
    references: [user.id],
  }),
  quotes: many(customerQuotes),
  generatedDocuments: many(generatedDocuments),
}))

export const customerQuotesRelations = relations(
  customerQuotes,
  ({ one, many }) => ({
    customer: one(customers, {
      fields: [customerQuotes.customerId],
      references: [customers.id],
    }),
    createdByUser: one(user, {
      fields: [customerQuotes.createdByUserId],
      references: [user.id],
      relationName: "quoteCreatedBy",
    }),
    approvedDiscountByUser: one(user, {
      fields: [customerQuotes.approvedDiscountByUserId],
      references: [user.id],
      relationName: "quoteDiscountApprovedBy",
    }),
    options: many(customerQuoteOptions),
    generatedDocuments: many(generatedDocuments),
  })
)

export const customerQuoteOptionsRelations = relations(
  customerQuoteOptions,
  ({ one }) => ({
    quote: one(customerQuotes, {
      fields: [customerQuoteOptions.quoteId],
      references: [customerQuotes.id],
    }),
    sourcePackageOption: one(umrahPackageOptions, {
      fields: [customerQuoteOptions.sourcePackageOptionId],
      references: [umrahPackageOptions.id],
    }),
    sourceGroupTicket: one(groupTickets, {
      fields: [customerQuoteOptions.sourceGroupTicketId],
      references: [groupTickets.id],
    }),
    sourceLiveGdsQuote: one(liveGdsQuotes, {
      fields: [customerQuoteOptions.sourceLiveGdsQuoteId],
      references: [liveGdsQuotes.id],
    }),
  })
)

export const liveGdsQuotesRelations = relations(liveGdsQuotes, ({ one }) => ({
  supplier: one(suppliers, {
    fields: [liveGdsQuotes.supplierId],
    references: [suppliers.id],
  }),
  createdByUser: one(user, {
    fields: [liveGdsQuotes.createdByUserId],
    references: [user.id],
  }),
}))

export const generatedDocumentsRelations = relations(
  generatedDocuments,
  ({ one }) => ({
    customer: one(customers, {
      fields: [generatedDocuments.customerId],
      references: [customers.id],
    }),
    customerQuote: one(customerQuotes, {
      fields: [generatedDocuments.customerQuoteId],
      references: [customerQuotes.id],
    }),
    createdByUser: one(user, {
      fields: [generatedDocuments.createdByUserId],
      references: [user.id],
    }),
  })
)

export type Customer = typeof customers.$inferSelect
export type NewCustomer = typeof customers.$inferInsert

export type CustomerQuote = typeof customerQuotes.$inferSelect
export type NewCustomerQuote = typeof customerQuotes.$inferInsert

export type CustomerQuoteOption = typeof customerQuoteOptions.$inferSelect
export type NewCustomerQuoteOption = typeof customerQuoteOptions.$inferInsert

export type LiveGdsQuote = typeof liveGdsQuotes.$inferSelect
export type NewLiveGdsQuote = typeof liveGdsQuotes.$inferInsert

export type GeneratedDocument = typeof generatedDocuments.$inferSelect
export type NewGeneratedDocument = typeof generatedDocuments.$inferInsert
