import { relations, sql } from "drizzle-orm"
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { applications } from "./applications"
import { user } from "./auth"
import type { ScheduleSnapshotJson } from "./jsonb-parsers"
import { groupTickets } from "./packages"
import { umrahFlightGroups } from "./packages-v2"
import {
  fulfillmentLineKindEnum,
  paymentMethodEnum,
  rateCurrencyEnum,
  seatFulfillmentModeEnum,
  supplierPayableStatusEnum,
  supplierPaymentEntryTypeEnum,
} from "./shared-enums"
import { suppliers } from "./suppliers"

// ==========================================
// 1. MULTI-VENDOR BOOKING FULFILLMENT LINES (`D-05`, `P-33`, `RT-04`, `RT-11`, `RT-17`)
// ==========================================

export const bookingFulfillmentLines = pgTable(
  "booking_fulfillment_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    lineKind: fulfillmentLineKindEnum("line_kind").notNull(),
    description: text("description").notNull(),
    supplierBookingRef: varchar("supplier_booking_ref", { length: 128 }),
    seatFulfillmentMode: seatFulfillmentModeEnum("seat_fulfillment_mode")
      .notNull()
      .default("held_allotment"),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    currency: rateCurrencyEnum("currency").notNull().default("PKR"),
    netPayableAmount: numeric("net_payable_amount", {
      precision: 12,
      scale: 2,
      mode: "number",
    })
      .notNull()
      .default(0),
    roeAtBooking: numeric("roe_at_booking", {
      precision: 8,
      scale: 4,
      mode: "number",
    })
      .notNull()
      .default(1),
    netPayablePkr: bigint("net_payable_pkr", { mode: "number" })
      .notNull()
      .default(0),
    paidToSupplierPkr: bigint("paid_to_supplier_pkr", { mode: "number" })
      .notNull()
      .default(0),
    payableStatus: supplierPayableStatusEnum("payable_status")
      .notNull()
      .default("unpaid"),
    quoteDriftPkr: bigint("quote_drift_pkr", { mode: "number" })
      .notNull()
      .default(0),
    supplierCancellationFeePkr: bigint("supplier_cancellation_fee_pkr", {
      mode: "number",
    })
      .notNull()
      .default(0),
    supplierRefundReceivedPkr: bigint("supplier_refund_received_pkr", {
      mode: "number",
    })
      .notNull()
      .default(0),
    fxVariancePkr: bigint("fx_variance_pkr", { mode: "number" })
      .notNull()
      .default(0),
    version: integer("version").notNull().default(1),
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
    index("idx_bfl_hold_expiry")
      .on(table.holdExpiresAt, table.payableStatus)
      .where(
        sql`${table.holdExpiresAt} IS NOT NULL AND ${table.payableStatus} IN ('unpaid', 'partial_paid')`
      ),
    index("idx_bfl_application_id").on(table.applicationId),
    index("idx_bfl_supplier_status").on(table.supplierId, table.payableStatus),
    check(
      "chk_bfl_financials_and_version",
      sql`${table.netPayableAmount} >= 0 AND ${table.roeAtBooking} > 0 AND ${table.netPayablePkr} >= 0 AND ${table.paidToSupplierPkr} >= 0 AND ${table.supplierCancellationFeePkr} >= 0 AND ${table.supplierRefundReceivedPkr} >= 0 AND ${table.version} >= 1`
    ),
  ]
)

// ==========================================
// 2. SUPPLIER PAYMENTS LEDGER (`D-05`, `RT-03`, `RT-15`, `RT-19`, `SAER-WIN-07`)
// ==========================================

export const supplierPayments = pgTable(
  "supplier_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    entryType: supplierPaymentEntryTypeEnum("entry_type")
      .notNull()
      .default("payment"),
    amountPkr: bigint("amount_pkr", { mode: "number" }).notNull(),
    unallocatedPkr: bigint("unallocated_pkr", { mode: "number" })
      .notNull()
      .default(0),
    paymentMethod: paymentMethodEnum("payment_method")
      .notNull()
      .default("bank_transfer"),
    bankReference: varchar("bank_reference", { length: 128 }),
    duplicateBankRefOverrideById: text(
      "duplicate_bank_ref_override_by_id"
    ).references(() => user.id, { onDelete: "set null" }),
    sourceFulfillmentLineId: uuid("source_fulfillment_line_id").references(
      () => bookingFulfillmentLines.id,
      { onDelete: "set null" }
    ),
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
    uniqueIndex("uq_supplier_payments_non_voided_bank_ref")
      .on(sql`upper(btrim(${table.bankReference}))`)
      .where(
        sql`${table.voidedAt} IS NULL AND ${table.bankReference} IS NOT NULL AND length(btrim(${table.bankReference})) > 0 AND ${table.duplicateBankRefOverrideById} IS NULL`
      ),
    index("idx_supplier_payments_supplier_created").on(
      table.supplierId,
      table.createdAt
    ),
    check(
      "chk_supplier_payments_amounts",
      sql`${table.amountPkr} > 0 AND ${table.unallocatedPkr} >= 0 AND ${table.unallocatedPkr} <= ${table.amountPkr}`
    ),
    check(
      "chk_supplier_payments_void_reason",
      sql`${table.voidedAt} IS NULL OR (${table.voidReason} IS NOT NULL AND length(btrim(${table.voidReason})) >= 5)`
    ),
  ]
)

// ==========================================
// 3. SUPPLIER PAYMENT ALLOCATIONS (`RT-03`)
// ==========================================

export const supplierPaymentAllocations = pgTable(
  "supplier_payment_allocations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierPaymentId: uuid("supplier_payment_id")
      .notNull()
      .references(() => supplierPayments.id, { onDelete: "restrict" }),
    fulfillmentLineId: uuid("fulfillment_line_id")
      .notNull()
      .references(() => bookingFulfillmentLines.id, { onDelete: "restrict" }),
    allocatedPkr: bigint("allocated_pkr", { mode: "number" }).notNull(),
    allocatedById: text("allocated_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_spa_payment_line").on(
      table.supplierPaymentId,
      table.fulfillmentLineId
    ),
    index("idx_spa_fulfillment_line").on(table.fulfillmentLineId),
    check("chk_spa_allocated_positive", sql`${table.allocatedPkr} > 0`),
  ]
)

// ==========================================
// 4. AIRLINE FLIGHT SCHEDULE ALERTS (`SAER-WIN-01`)
// ==========================================

export const flightScheduleAlerts = pgTable(
  "flight_schedule_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    flightGroupId: uuid("flight_group_id").references(
      () => umrahFlightGroups.id,
      { onDelete: "set null" }
    ),
    groupTicketId: uuid("group_ticket_id").references(() => groupTickets.id, {
      onDelete: "set null",
    }),
    oldScheduleJson: jsonb("old_schedule_json")
      .$type<ScheduleSnapshotJson>()
      .notNull(),
    newScheduleJson: jsonb("new_schedule_json")
      .$type<ScheduleSnapshotJson>()
      .notNull(),
    affectedApplicationIdsJson: jsonb("affected_application_ids_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    acknowledgedByUserId: text("acknowledged_by_user_id").references(
      () => user.id,
      { onDelete: "set null" }
    ),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    customersNotifiedAt: timestamp("customers_notified_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_fsa_unacknowledged")
      .on(table.createdAt)
      .where(sql`${table.acknowledgedAt} IS NULL`),
    check(
      "chk_fsa_flight_target_present",
      sql`${table.flightGroupId} IS NOT NULL OR ${table.groupTicketId} IS NOT NULL`
    ),
  ]
)

// ==========================================
// DRIZZLE RELATIONS & INFERRED TYPES
// ==========================================

export const bookingFulfillmentLinesRelations = relations(
  bookingFulfillmentLines,
  ({ one, many }) => ({
    application: one(applications, {
      fields: [bookingFulfillmentLines.applicationId],
      references: [applications.id],
    }),
    supplier: one(suppliers, {
      fields: [bookingFulfillmentLines.supplierId],
      references: [suppliers.id],
    }),
    allocations: many(supplierPaymentAllocations),
  })
)

export const supplierPaymentsRelations = relations(
  supplierPayments,
  ({ one, many }) => ({
    supplier: one(suppliers, {
      fields: [supplierPayments.supplierId],
      references: [suppliers.id],
    }),
    sourceFulfillmentLine: one(bookingFulfillmentLines, {
      fields: [supplierPayments.sourceFulfillmentLineId],
      references: [bookingFulfillmentLines.id],
    }),
    recordedBy: one(user, {
      fields: [supplierPayments.recordedById],
      references: [user.id],
      relationName: "supplierPaymentRecordedBy",
    }),
    verifiedBy: one(user, {
      fields: [supplierPayments.verifiedById],
      references: [user.id],
      relationName: "supplierPaymentVerifiedBy",
    }),
    voidedBy: one(user, {
      fields: [supplierPayments.voidedById],
      references: [user.id],
      relationName: "supplierPaymentVoidedBy",
    }),
    allocations: many(supplierPaymentAllocations),
  })
)

export const supplierPaymentAllocationsRelations = relations(
  supplierPaymentAllocations,
  ({ one }) => ({
    supplierPayment: one(supplierPayments, {
      fields: [supplierPaymentAllocations.supplierPaymentId],
      references: [supplierPayments.id],
    }),
    fulfillmentLine: one(bookingFulfillmentLines, {
      fields: [supplierPaymentAllocations.fulfillmentLineId],
      references: [bookingFulfillmentLines.id],
    }),
    allocatedBy: one(user, {
      fields: [supplierPaymentAllocations.allocatedById],
      references: [user.id],
    }),
  })
)

export const flightScheduleAlertsRelations = relations(
  flightScheduleAlerts,
  ({ one }) => ({
    flightGroup: one(umrahFlightGroups, {
      fields: [flightScheduleAlerts.flightGroupId],
      references: [umrahFlightGroups.id],
    }),
    groupTicket: one(groupTickets, {
      fields: [flightScheduleAlerts.groupTicketId],
      references: [groupTickets.id],
    }),
    acknowledgedByUser: one(user, {
      fields: [flightScheduleAlerts.acknowledgedByUserId],
      references: [user.id],
    }),
  })
)

export type BookingFulfillmentLine =
  typeof bookingFulfillmentLines.$inferSelect
export type NewBookingFulfillmentLine =
  typeof bookingFulfillmentLines.$inferInsert

export type SupplierPayment = typeof supplierPayments.$inferSelect
export type NewSupplierPayment = typeof supplierPayments.$inferInsert

export type SupplierPaymentAllocation =
  typeof supplierPaymentAllocations.$inferSelect
export type NewSupplierPaymentAllocation =
  typeof supplierPaymentAllocations.$inferInsert

export type FlightScheduleAlert = typeof flightScheduleAlerts.$inferSelect
export type NewFlightScheduleAlert = typeof flightScheduleAlerts.$inferInsert
