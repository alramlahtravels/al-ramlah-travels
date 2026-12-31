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
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { account, session, user } from "./auth"
import {
  airlines,
  cityNameEnum,
  departureCities,
  hotels,
  mealPlanTypeEnum,
  roomCategoryEnum,
  roomTypeEnum,
  transportSectors,
  vehicles,
  visaTierEnum,
} from "./catalog"
import { groupTickets, hajjPackages } from "./packages"
import { umrahFlightGroups, umrahPackageOptions } from "./packages-v2"
import { customerQuoteOptions, customers } from "./crm-quotes"
import type {
  InquirySnapshot,
  OwnFlightJson,
  PaymentScheduleJson,
  RoomMixJson,
} from "./jsonb-parsers"
import {
  cabinClassEnum,
  paymentMethodEnum,
  travellerOperationalStatusEnum,
  travellerVisaStatusEnum,
  type CabinClass,
  type PaymentMethod,
} from "./shared-enums"
import { suppliers } from "./suppliers"

export {
  cabinClassEnum,
  paymentMethodEnum,
  type CabinClass,
  type PaymentMethod,
}

// ==========================================
// APPLICATION ENUMS
// ==========================================

export const applicationSourceEnum = pgEnum("application_source", [
  "custom_builder",
  "group_booking",
  "hajj_inquiry",
  "group_ticket",
])

export const applicationStatusEnum = pgEnum("application_status", [
  "pending_quote",
  "quoted",
  "revision_requested",
  "approved",
  "rejected",
  "cancelled",
])

export type ExtendedApplicationStatus =
  (typeof applicationStatusEnum.enumValues)[number]

export const REVISION_REQUESTED_STATUS: ExtendedApplicationStatus =
  "revision_requested"

export const builderPresetModeEnum = pgEnum("builder_preset_mode", [
  "complete_umrah",
  "visa_only",
  "flights_only",
  "hotels_only",
  "transport_only",
  "custom_mix",
  "group_package",
  "hajj_consultation",
  "group_ticket",
])

export const citySequenceEnum = pgEnum("city_sequence", [
  "makkah_madinah",
  "madinah_makkah",
  "makkah_madinah_makkah",
  "makkah_madinah_jeddah",
  "makkah_only",
  "madinah_only",
  "madinah_makkah_madinah",
])

export const flightRouteTypeEnum = pgEnum("flight_route_type", [
  "direct",
  "connecting",
])

export const transportServiceTypeEnum = pgEnum("transport_service_type", [
  "private",
  "shared",
])

export const ziyaratScopeEnum = pgEnum("ziyarat_scope", [
  "makkah_only",
  "madinah_only",
  "both",
])

export const paymentStatusEnum = pgEnum("payment_status", [
  "unpaid",
  "deposit_paid",
  "partially_paid",
  "paid_in_full",
  "refund_pending",
  "refunded",
])

export type ExtendedPaymentStatus =
  (typeof paymentStatusEnum.enumValues)[number]

export const DEPOSIT_PAID_PAYMENT_STATUS: ExtendedPaymentStatus = "deposit_paid"

export const paymentEntryTypeEnum = pgEnum("payment_entry_type", [
  "payment",
  "refund",
])

export const travellerCategoryEnum = pgEnum("traveller_category", [
  "adult",
  "child",
  "infant",
])

export const pilgrimDocumentTypeEnum = pgEnum("pilgrim_document_type", [
  "passport_bio_page",
  "national_id",
  "visa_photo",
])

export const pilgrimDocumentStatusEnum = pgEnum("pilgrim_document_status", [
  "missing",
  "uploaded",
  "approved",
  "reupload_requested",
  "purged",
])

export type TravellerCategory =
  (typeof travellerCategoryEnum.enumValues)[number]
export type PilgrimDocumentType =
  (typeof pilgrimDocumentTypeEnum.enumValues)[number]
export type PilgrimDocumentStatus =
  (typeof pilgrimDocumentStatusEnum.enumValues)[number]

// ==========================================
// APPLICATIONS & DIRECT BOOKING LEDGER TABLE (`OD-12`)
// ==========================================

export const applications = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    referenceNumber: varchar("reference_number", { length: 32 })
      .notNull()
      .unique(),
    clientSubmissionId: varchar("client_submission_id", {
      length: 64,
    }).unique(),
    voucherToken: varchar("voucher_token", { length: 128 }).unique(),
    documentPortalTokenHash: varchar("document_portal_token_hash", {
      length: 64,
    }).unique(),
    documentPortalTokenEncrypted: text("document_portal_token_encrypted"),
    documentPortalTokenRotatedAt: timestamp(
      "document_portal_token_rotated_at",
      { withTimezone: true }
    ),
    source: applicationSourceEnum("source").notNull(),
    status: applicationStatusEnum("status").notNull().default("pending_quote"),
    presetMode: builderPresetModeEnum("preset_mode").notNull(),

    // Customer Contact & Identification
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    acceptedQuoteOptionId: uuid("accepted_quote_option_id").references(
      () => customerQuoteOptions.id,
      { onDelete: "set null" }
    ),
    customerName: text("customer_name").notNull(),
    customerPhone: varchar("customer_phone", { length: 32 }).notNull(),
    customerWhatsapp: varchar("customer_whatsapp", { length: 32 }).notNull(),
    customerCity: text("customer_city").notNull(),
    customerEmail: varchar("customer_email", { length: 255 }),
    specialRequests: text("special_requests"),
    revisionNotesCustomer: text("revision_notes_customer"),

    // Traveller Counts
    adults: integer("adults").notNull().default(1),
    children: integer("children").notNull().default(0),
    childrenWithoutBed: integer("children_without_bed").notNull().default(0),
    infants: integer("infants").notNull().default(0),
    totalPassportCount: integer("total_passport_count").notNull(), // Adults + Children + Infants
    bedAndSeatCount: integer("bed_and_seat_count").notNull(), // Adults + Children (Infants occupy 0 beds / 0 seats)

    // Selected Service Pillars
    includeVisa: boolean("include_visa").notNull().default(true),
    includeFlights: boolean("include_flights").notNull().default(false),
    includeHotels: boolean("include_hotels").notNull().default(false),
    includeTransport: boolean("include_transport").notNull().default(false),
    includeZiyarat: boolean("include_ziyarat").notNull().default(false),

    // Saudi Arabia Dates & Visa Pricing
    ksaArrivalDate: date("ksa_arrival_date"),
    ksaDepartureDate: date("ksa_departure_date"),
    totalKsaDays: integer("total_ksa_days"),
    calculatedVisaTier: visaTierEnum("calculated_visa_tier"),
    lockedVisaRatePerPersonPkr: bigint("locked_visa_rate_per_person_pkr", {
      mode: "number",
    }),
    calculatedVisaTotalPkr: bigint("calculated_visa_total_pkr", {
      mode: "number",
    }),

    // Flight Configuration & Airport Rules
    citySequence: citySequenceEnum("city_sequence"),
    entryAirport: varchar("entry_airport", { length: 3 }),
    exitAirport: varchar("exit_airport", { length: 3 }),
    departureCityId: uuid("departure_city_id").references(
      () => departureCities.id,
      { onDelete: "restrict" }
    ),
    flightRouteType: flightRouteTypeEnum("flight_route_type"),
    cabinClass: cabinClassEnum("cabin_class"),
    preferredAirlineId: uuid("preferred_airline_id").references(
      () => airlines.id,
      { onDelete: "restrict" }
    ),

    // Group Ticket, V2 Umrah Package or Hajj Links
    groupTicketId: uuid("group_ticket_id").references(() => groupTickets.id, {
      onDelete: "restrict",
    }),
    flightGroupId: uuid("flight_group_id").references(
      () => umrahFlightGroups.id,
      { onDelete: "restrict" }
    ),
    packageOptionId: uuid("package_option_id").references(
      () => umrahPackageOptions.id,
      { onDelete: "restrict" }
    ),
    selectedRoomType: roomTypeEnum("selected_room_type"),
    roomMixJson: jsonb("room_mix_json")
      .$type<RoomMixJson>()
      .notNull()
      .default([]),
    seatsCurrentlyHeld: integer("seats_currently_held").notNull().default(0),
    cancellationFeeRetainedPkr: bigint("cancellation_fee_retained_pkr", {
      mode: "number",
    })
      .notNull()
      .default(0),
    paymentScheduleJson: jsonb("payment_schedule_json")
      .$type<PaymentScheduleJson>()
      .notNull()
      .default([]),
    nextPaymentDueDate: date("next_payment_due_date"),
    ownFlightJson: jsonb("own_flight_json").$type<OwnFlightJson | null>(),
    version: integer("version").notNull().default(1),
    selectedHotelOptionCode: varchar("selected_hotel_option_code", {
      length: 160,
    }),
    hajjPackageId: uuid("hajj_package_id").references(() => hajjPackages.id, {
      onDelete: "restrict",
    }),
    hajjConsultationType: text("hajj_consultation_type"),
    hajjInquiryJson: jsonb("hajj_inquiry_json").$type<Record<
      string,
      unknown
    > | null>(),

    // B2B Supplier Attribution & Immutable Snapshot (`Spec 0062`)
    supplierId: uuid("supplier_id").references(() => suppliers.id, {
      onDelete: "restrict",
    }),
    inquirySnapshotJson: jsonb(
      "inquiry_snapshot_json"
    ).$type<InquirySnapshot | null>(),
    vendorExternalRefSnapshot: varchar("vendor_external_ref_snapshot", {
      length: 160,
    }),
    rawOptionRefSnapshot: varchar("raw_option_ref_snapshot", { length: 200 }),
    upstreamSourceSnapshot: varchar("upstream_source_snapshot", { length: 64 }),
    supplierPnr: varchar("supplier_pnr", { length: 64 }),

    // Direct Booking Financials & Payment Rollups (`OD-12`)
    agreedTotalPkr: bigint("agreed_total_pkr", { mode: "number" })
      .notNull()
      .default(0),
    depositRequiredPkr: bigint("deposit_required_pkr", { mode: "number" })
      .notNull()
      .default(0),
    amountPaidPkr: bigint("amount_paid_pkr", { mode: "number" })
      .notNull()
      .default(0),
    paymentStatus: paymentStatusEnum("payment_status")
      .notNull()
      .default("unpaid"),
    supplierNetCostPkr: bigint("supplier_net_cost_pkr", { mode: "number" })
      .notNull()
      .default(0),
    commissionPkr: bigint("commission_pkr", { mode: "number" })
      .notNull()
      .default(0),
    customerPriceNotes: text("customer_price_notes"),
    internalAdminNotes: text("internal_admin_notes"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),

    // Web SEO, GEO & Paid Campaign First-Touch Attribution (Nullable / Additive)
    utmSource: varchar("utm_source", { length: 120 }),
    utmMedium: varchar("utm_medium", { length: 120 }),
    utmCampaign: varchar("utm_campaign", { length: 160 }),
    utmContent: varchar("utm_content", { length: 160 }),
    utmTerm: varchar("utm_term", { length: 160 }),
    landingPage: text("landing_page"),
    httpReferrer: text("http_referrer"),

    // Ziyarat Selection
    ziyaratScope: ziyaratScopeEnum("ziyarat_scope"),
    ziyaratVehicleId: uuid("ziyarat_vehicle_id").references(() => vehicles.id, {
      onDelete: "restrict",
    }),
    selectedZiyaratPlaceIds: jsonb("selected_ziyarat_place_ids")
      .$type<string[]>()
      .notNull()
      .default([]),

    // Administrative Pipeline Tracking
    assignedStaffUserId: text("assigned_staff_user_id").references(
      () => user.id,
      { onDelete: "set null" }
    ),
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    quoteSentAt: timestamp("quote_sent_at", { withTimezone: true }),
    slaEscalatedAt: timestamp("sla_escalated_at", { withTimezone: true }),
    decisionAt: timestamp("decision_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_app_phone").on(table.customerPhone),
    index("idx_app_status_created").on(table.status, table.createdAt),
    index("idx_app_created").on(table.createdAt),
    index("idx_app_assigned_staff").on(table.assignedStaffUserId),
    index("idx_app_payment_status").on(table.paymentStatus),
    index("idx_app_group_ticket").on(table.groupTicketId),
    index("idx_app_flight_group")
      .on(table.flightGroupId)
      .where(sql`${table.flightGroupId} IS NOT NULL`),
    index("idx_app_package_option")
      .on(table.packageOptionId)
      .where(sql`${table.packageOptionId} IS NOT NULL`),
    index("idx_app_hajj_package").on(table.hajjPackageId),
    index("idx_app_supplier").on(table.supplierId),
    index("idx_app_customer_id").on(table.customerId),
    index("idx_app_next_payment_due")
      .on(table.nextPaymentDueDate)
      .where(sql`${table.nextPaymentDueDate} IS NOT NULL`),
    index("idx_applications_utm_source_campaign").on(
      table.utmSource,
      table.utmCampaign
    ),
    check(
      "chk_applications_traveller_invariants",
      sql`${table.adults} >= 1 AND ${table.children} >= 0 AND ${table.infants} >= 0 AND ${table.totalPassportCount} = (${table.adults} + ${table.children} + ${table.infants}) AND ${table.bedAndSeatCount} = (${table.adults} + ${table.children}) AND (${table.ksaArrivalDate} IS NULL OR ${table.ksaDepartureDate} IS NULL OR ${table.ksaDepartureDate} >= ${table.ksaArrivalDate})`
    ),
    check(
      "chk_applications_cwb_bounds",
      sql`${table.childrenWithoutBed} >= 0 AND ${table.childrenWithoutBed} <= ${table.children}`
    ),
    check(
      "chk_applications_financials_non_negative",
      sql`${table.agreedTotalPkr} >= 0 AND ${table.depositRequiredPkr} >= 0 AND ${table.amountPaidPkr} >= 0 AND ${table.supplierNetCostPkr} >= 0 AND ${table.commissionPkr} >= 0`
    ),
    check(
      "chk_applications_v2_non_neg_and_version",
      sql`${table.seatsCurrentlyHeld} >= 0 AND ${table.cancellationFeeRetainedPkr} >= 0 AND ${table.version} >= 1`
    ),
  ]
)

// ==========================================
// APPLICATION HOTEL STAYS
// ==========================================

export const applicationHotelStays = pgTable(
  "application_hotel_stays",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    stayOrder: integer("stay_order").notNull(),
    city: cityNameEnum("city").notNull(),
    hotelId: uuid("hotel_id")
      .notNull()
      .references(() => hotels.id, { onDelete: "restrict" }),
    checkInDate: date("check_in_date").notNull(),
    checkOutDate: date("check_out_date").notNull(),
    nights: integer("nights").notNull(),
    roomCategory: roomCategoryEnum("room_category")
      .notNull()
      .default("private"),
    sharedRoomType: roomTypeEnum("shared_room_type"),
    privateRoomAllocation: jsonb("private_room_allocation")
      .$type<{ double: number; triple: number; quad: number; quint?: number }>()
      .default({ double: 0, triple: 0, quad: 0 }),
    mealPlan: mealPlanTypeEnum("meal_plan").notNull().default("room_only"),
    includeBreakfast: boolean("include_breakfast").notNull().default(false),
    includeLunch: boolean("include_lunch").notNull().default(false),
    includeDinner: boolean("include_dinner").notNull().default(false),
    earlyCheckInIncluded: boolean("early_check_in_included")
      .notNull()
      .default(false),
    lateCheckOutIncluded: boolean("late_check_out_included")
      .notNull()
      .default(false),
    checkInNotes: text("check_in_notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_stay_app_id").on(table.applicationId),
    index("idx_stay_hotel_id").on(table.hotelId),
    check(
      "chk_app_hotel_stays_dates_nights",
      sql`${table.nights} >= 1 AND ${table.checkOutDate} > ${table.checkInDate}`
    ),
  ]
)

// ==========================================
// APPLICATION TRANSPORT SEGMENTS
// ==========================================

export const applicationTransportSegments = pgTable(
  "application_transport_segments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    segmentOrder: integer("segment_order").notNull(),
    sectorId: uuid("sector_id")
      .notNull()
      .references(() => transportSectors.id, { onDelete: "restrict" }),
    serviceType: transportServiceTypeEnum("service_type")
      .notNull()
      .default("private"),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "restrict" }),
    vehicleQuantity: integer("vehicle_quantity").notNull().default(1),
    scheduledDate: date("scheduled_date"),
    pickupTime: varchar("pickup_time", { length: 5 }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_segment_app_id").on(table.applicationId),
    index("idx_segment_sector_id").on(table.sectorId),
    check("chk_app_transport_segments_qty", sql`${table.vehicleQuantity} >= 1`),
  ]
)

// ==========================================
// APPLICATION PAYMENTS LEDGER (`OD-03`, `OD-12`, `T-042`)
// ==========================================

export const applicationPayments = pgTable(
  "application_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "restrict" }),
    entryType: paymentEntryTypeEnum("entry_type").notNull().default("payment"),
    amountPkr: bigint("amount_pkr", { mode: "number" }).notNull(),
    paymentMethod: paymentMethodEnum("payment_method")
      .notNull()
      .default("bank_transfer"),
    bankReference: varchar("bank_reference", { length: 128 }),
    duplicateBankRefOverrideById: text(
      "duplicate_bank_ref_override_by_id"
    ).references(() => user.id, { onDelete: "set null" }),
    receiptR2Key: text("receipt_r2_key"),
    r2PurgedAt: timestamp("r2_purged_at", { withTimezone: true }),
    notes: text("notes"),
    recordedById: text("recorded_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    verifiedById: text("verified_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    voidedById: text("voided_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_payment_app_created").on(table.applicationId, table.createdAt),
    uniqueIndex("uq_app_payments_non_voided_bank_ref")
      .on(sql`upper(btrim(${table.bankReference}))`)
      .where(
        sql`${table.voidedAt} IS NULL AND ${table.bankReference} IS NOT NULL AND length(btrim(${table.bankReference})) > 0 AND ${table.duplicateBankRefOverrideById} IS NULL`
      ),
    check(
      "chk_application_payments_positive_amount",
      sql`${table.amountPkr} > 0`
    ),
    check(
      "chk_app_payments_void_reason",
      sql`${table.voidedAt} IS NULL OR (${table.voidReason} IS NOT NULL AND length(btrim(${table.voidReason})) >= 5)`
    ),
  ]
)

export type ApplicationPayment = typeof applicationPayments.$inferSelect
export type NewApplicationPayment = typeof applicationPayments.$inferInsert

// ==========================================
// APPLICATION TRAVELLERS & DOCUMENTS (`Spec 0029`)
// ==========================================

export const applicationTravellers = pgTable(
  "application_travellers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    slotIndex: integer("slot_index").notNull(),
    category: travellerCategoryEnum("category").notNull(),
    categoryOrdinal: integer("category_ordinal").notNull(),
    fullName: text("full_name"),
    passportNumber: varchar("passport_number", { length: 32 }),
    passportExpiryDate: date("passport_expiry_date"),
    nationalIdNumber: varchar("national_id_number", { length: 32 }),
    expiryOverrideByStaff: boolean("expiry_override_by_staff")
      .notNull()
      .default(false),
    expiryOverrideReason: text("expiry_override_reason"),
    travellerStatus: travellerOperationalStatusEnum("traveller_status")
      .notNull()
      .default("active"),
    visaStatus: travellerVisaStatusEnum("visa_status")
      .notNull()
      .default("not_required"),
    eVisaNumber: varchar("e_visa_number", { length: 64 }),
    eVisaR2Key: text("e_visa_r2_key"),
    eTicketNumber: varchar("e_ticket_number", { length: 64 }),
    roomGroupLabel: varchar("room_group_label", { length: 64 }),
    piiPurgedAt: timestamp("pii_purged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("uq_app_traveller_slot").on(
      table.applicationId,
      table.slotIndex
    ),
    uniqueIndex("uq_app_traveller_cat_ord").on(
      table.applicationId,
      table.category,
      table.categoryOrdinal
    ),
    check(
      "chk_app_traveller_slot_pos",
      sql`${table.slotIndex} >= 1 AND ${table.categoryOrdinal} >= 1`
    ),
    check(
      "chk_app_traveller_override_reason",
      sql`${table.expiryOverrideByStaff} = false OR (${table.expiryOverrideReason} IS NOT NULL AND length(btrim(${table.expiryOverrideReason})) > 0)`
    ),
    uniqueIndex("uq_app_travellers_passport_per_booking")
      .on(table.applicationId, sql`upper(btrim(${table.passportNumber}))`)
      .where(
        sql`${table.passportNumber} IS NOT NULL AND length(btrim(${table.passportNumber})) > 0`
      ),
  ]
)

export type ApplicationTraveller = typeof applicationTravellers.$inferSelect
export type NewApplicationTraveller = typeof applicationTravellers.$inferInsert

export const applicationDocuments = pgTable(
  "application_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    travellerId: uuid("traveller_id")
      .notNull()
      .references(() => applicationTravellers.id, { onDelete: "cascade" }),
    docType: pilgrimDocumentTypeEnum("doc_type").notNull(),
    status: pilgrimDocumentStatusEnum("status").notNull().default("missing"),
    storageKey: text("storage_key"),
    originalFilename: varchar("original_filename", { length: 200 }),
    mimeType: varchar("mime_type", { length: 64 }),
    sizeBytes: integer("size_bytes"),
    rejectionReason: text("rejection_reason"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
    reviewedByUserId: text("reviewed_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    piiPurgedAt: timestamp("pii_purged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("uq_traveller_doc_type").on(table.travellerId, table.docType),
    index("idx_app_docs_app_status").on(table.applicationId, table.status),
    check(
      "chk_app_doc_size_bounds",
      sql`${table.sizeBytes} IS NULL OR (${table.sizeBytes} > 0 AND ${table.sizeBytes} <= 10485760)`
    ),
    check(
      "chk_app_doc_rejection_reason",
      sql`${table.status} != 'reupload_requested' OR (${table.rejectionReason} IS NOT NULL AND length(btrim(${table.rejectionReason})) > 0)`
    ),
    check(
      "chk_app_doc_visa_photo_mime",
      sql`${table.docType} != 'visa_photo' OR ${table.mimeType} IS NULL OR ${table.mimeType} IN ('image/jpeg', 'image/png', 'image/webp')`
    ),
    check(
      "chk_app_doc_uploaded_storage_key",
      sql`${table.status} NOT IN ('uploaded', 'approved') OR (${table.storageKey} IS NOT NULL AND length(btrim(${table.storageKey})) > 0)`
    ),
  ]
)

export type ApplicationDocument = typeof applicationDocuments.$inferSelect
export type NewApplicationDocument = typeof applicationDocuments.$inferInsert

// ==========================================
// DRIZZLE RELATIONS GRAPH
// ==========================================

export const applicationsRelations = relations(
  applications,
  ({ one, many }) => ({
    departureCity: one(departureCities, {
      fields: [applications.departureCityId],
      references: [departureCities.id],
    }),
    preferredAirline: one(airlines, {
      fields: [applications.preferredAirlineId],
      references: [airlines.id],
    }),
    groupTicket: one(groupTickets, {
      fields: [applications.groupTicketId],
      references: [groupTickets.id],
    }),
    flightGroup: one(umrahFlightGroups, {
      fields: [applications.flightGroupId],
      references: [umrahFlightGroups.id],
    }),
    packageOption: one(umrahPackageOptions, {
      fields: [applications.packageOptionId],
      references: [umrahPackageOptions.id],
    }),
    hajjPackage: one(hajjPackages, {
      fields: [applications.hajjPackageId],
      references: [hajjPackages.id],
    }),
    ziyaratVehicle: one(vehicles, {
      fields: [applications.ziyaratVehicleId],
      references: [vehicles.id],
    }),
    assignedStaff: one(user, {
      fields: [applications.assignedStaffUserId],
      references: [user.id],
    }),
    supplier: one(suppliers, {
      fields: [applications.supplierId],
      references: [suppliers.id],
    }),
    customer: one(customers, {
      fields: [applications.customerId],
      references: [customers.id],
    }),
    acceptedQuoteOption: one(customerQuoteOptions, {
      fields: [applications.acceptedQuoteOptionId],
      references: [customerQuoteOptions.id],
    }),
    hotelStays: many(applicationHotelStays),
    transportSegments: many(applicationTransportSegments),
    payments: many(applicationPayments),
    travellers: many(applicationTravellers),
    documents: many(applicationDocuments),
  })
)

export const applicationTravellersRelations = relations(
  applicationTravellers,
  ({ one, many }) => ({
    application: one(applications, {
      fields: [applicationTravellers.applicationId],
      references: [applications.id],
    }),
    documents: many(applicationDocuments),
  })
)

export const applicationDocumentsRelations = relations(
  applicationDocuments,
  ({ one }) => ({
    application: one(applications, {
      fields: [applicationDocuments.applicationId],
      references: [applications.id],
    }),
    traveller: one(applicationTravellers, {
      fields: [applicationDocuments.travellerId],
      references: [applicationTravellers.id],
    }),
    reviewedByUser: one(user, {
      fields: [applicationDocuments.reviewedByUserId],
      references: [user.id],
    }),
  })
)

export const applicationHotelStaysRelations = relations(
  applicationHotelStays,
  ({ one }) => ({
    application: one(applications, {
      fields: [applicationHotelStays.applicationId],
      references: [applications.id],
    }),
    hotel: one(hotels, {
      fields: [applicationHotelStays.hotelId],
      references: [hotels.id],
    }),
  })
)

export const applicationTransportSegmentsRelations = relations(
  applicationTransportSegments,
  ({ one }) => ({
    application: one(applications, {
      fields: [applicationTransportSegments.applicationId],
      references: [applications.id],
    }),
    sector: one(transportSectors, {
      fields: [applicationTransportSegments.sectorId],
      references: [transportSectors.id],
    }),
    vehicle: one(vehicles, {
      fields: [applicationTransportSegments.vehicleId],
      references: [vehicles.id],
    }),
  })
)

export const applicationPaymentsRelations = relations(
  applicationPayments,
  ({ one }) => ({
    application: one(applications, {
      fields: [applicationPayments.applicationId],
      references: [applications.id],
    }),
    recordedBy: one(user, {
      fields: [applicationPayments.recordedById],
      references: [user.id],
      relationName: "paymentRecordedBy",
    }),
    verifiedBy: one(user, {
      fields: [applicationPayments.verifiedById],
      references: [user.id],
      relationName: "paymentVerifiedBy",
    }),
    voidedBy: one(user, {
      fields: [applicationPayments.voidedById],
      references: [user.id],
      relationName: "paymentVoidedBy",
    }),
  })
)

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  assignedApplications: many(applications),
}))
