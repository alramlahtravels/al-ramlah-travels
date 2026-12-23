import { pgEnum } from "drizzle-orm/pg-core"

/**
 * Shared enums extracted out of `suppliers.ts` so `packages.ts` and
 * `suppliers.ts` never hit ESM circular evaluation order issues in bundled runtimes
 * (e.g. Trigger.dev esbuild indexer).
 */
export const markupModeEnum = pgEnum("markup_mode", ["fixed_pkr", "percent"])

export type MarkupMode = (typeof markupModeEnum.enumValues)[number]

export const supplierTierEnum = pgEnum("supplier_tier", [
  "direct",
  "consolidator",
  "reseller",
])

export type SupplierTier = (typeof supplierTierEnum.enumValues)[number]

export const vendorPriceBasisEnum = pgEnum("vendor_price_basis", [
  "b2b_net",
  "commission_gross",
  "public_retail",
])

export type VendorPriceBasis = (typeof vendorPriceBasisEnum.enumValues)[number]

export const inventoryVisibilityModeEnum = pgEnum("inventory_visibility_mode", [
  "live",
  "backup_standby",
])

export type InventoryVisibilityMode =
  (typeof inventoryVisibilityModeEnum.enumValues)[number]

export const seatFulfillmentModeEnum = pgEnum("seat_fulfillment_mode", [
  "held_allotment",
  "prepaid_unheld",
  "on_request",
])

export type SeatFulfillmentMode =
  (typeof seatFulfillmentModeEnum.enumValues)[number]
