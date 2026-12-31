import { pgEnum } from "drizzle-orm/pg-core"

/**
 * Shared PostgreSQL enums extracted into a leaf module so cross-module schema
 * files (`suppliers.ts`, `packages.ts`, `packages-v2.ts`, `rates.ts`,
 * `crm-quotes.ts`, `applications.ts`, `fulfillment.ts`) never hit ESM circular
 * evaluation order (TDZ) issues in bundled runtimes (Trigger.dev esbuild, Vitest).
 */

// ==========================================
// EXISTING SHARED ENUMS (RE-EXPORTED FROM ORIGINAL MODULES)
// ==========================================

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

/**
 * Expanded 14-value `vendor_adapter` (`Spec 0078`).
 * NOTE: Do NOT reference newly added literals (`travelsnetwork_gds`,
 * `alhaider_mcp`, `alsaboor_mcp`, `mct_mcp`, `amaarshoaib_mcp`) inside
 * `DEFAULT` / `CHECK` / partial index `WHERE` clauses in Migration `0019`.
 */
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
  "travelsnetwork_gds",
  "alhaider_mcp",
  "alsaboor_mcp",
  "mct_mcp",
  "amaarshoaib_mcp",
])

export type VendorAdapter = (typeof vendorAdapterEnum.enumValues)[number]

export const umrahPackageModeEnum = pgEnum("umrah_package_mode", [
  "with_flight",
  "land_only",
])

export type UmrahPackageMode = (typeof umrahPackageModeEnum.enumValues)[number]

export const groupDepartureStatusEnum = pgEnum("group_departure_status", [
  "open",
  "filling_fast",
  "sold_out",
  "closed",
])

export type GroupDepartureStatus =
  (typeof groupDepartureStatusEnum.enumValues)[number]

/**
 * Expanded `inventory_closed_reason` (`Spec 0078`).
 * NOTE: Do NOT reference newly added `'quarantined'` in `DEFAULT` / `CHECK`
 * clauses inside Migration `0019`.
 */
export const inventoryClosedReasonEnum = pgEnum("inventory_closed_reason", [
  "manual_admin",
  "vendor_missing",
  "expired",
  "quarantined",
])

export type InventoryClosedReason =
  (typeof inventoryClosedReasonEnum.enumValues)[number]

/**
 * Moved from `applications.ts` and expanded to 4 cabins (`Crack #4`, `Spec 0078`).
 * Re-exported from `applications.ts` for backwards compatibility.
 */
export const cabinClassEnum = pgEnum("cabin_class", [
  "economy",
  "premium_economy",
  "business",
  "first",
])

export type CabinClass = (typeof cabinClassEnum.enumValues)[number]

/**
 * Moved from `applications.ts` so `fulfillment.ts` (`supplier_payments`) shares
 * the identical enum without circular imports.
 */
export const paymentMethodEnum = pgEnum("payment_method", [
  "bank_transfer",
  "cash_lahore_hq",
  "cheque_pay_order",
  "online_gateway",
  "other",
])

export type PaymentMethod = (typeof paymentMethodEnum.enumValues)[number]

// ==========================================
// V2 DOMAIN ENUMS (`Spec 0078`, `D-10`, `D-17`, `RT-01`..`RT-19`)
// ==========================================

export const propertyGuaranteeEnum = pgEnum("property_guarantee", [
  "exact",
  "or_similar_pool",
])

export type PropertyGuarantee =
  (typeof propertyGuaranteeEnum.enumValues)[number]

export const dateScopeEnum = pgEnum("date_scope", [
  "dated_slab",
  "unbounded_base",
])

export type DateScope = (typeof dateScopeEnum.enumValues)[number]

export const hygieneStatusEnum = pgEnum("hygiene_status", [
  "active",
  "quarantined",
  "ignored",
])

export type HygieneStatus = (typeof hygieneStatusEnum.enumValues)[number]

export const rateCurrencyEnum = pgEnum("rate_currency", ["PKR", "SAR"])

export type RateCurrency = (typeof rateCurrencyEnum.enumValues)[number]

export const hotelTaxModeEnum = pgEnum("hotel_tax_mode", [
  "inclusive",
  "exclusive_ksa_vat_muni",
])

export type HotelTaxMode = (typeof hotelTaxModeEnum.enumValues)[number]

export const hotelRoomKindEnum = pgEnum("hotel_room_kind", [
  "sharing_bed",
  "private_room",
])

export type HotelRoomKind = (typeof hotelRoomKindEnum.enumValues)[number]

export const hotelPricingBasisEnum = pgEnum("hotel_pricing_basis", [
  "per_room_night",
  "per_bed_night",
])

export type HotelPricingBasis =
  (typeof hotelPricingBasisEnum.enumValues)[number]

export const visaBundleTypeEnum = pgEnum("visa_bundle_type", [
  "visa_only",
  "visa_with_transport",
  "visa_with_accommodation",
])

export type VisaBundleType = (typeof visaBundleTypeEnum.enumValues)[number]

export const visaDurationBandEnum = pgEnum("visa_duration_band", [
  "short_term_30d",
  "long_term_90d",
  "masar_10d",
  "masar_15d",
  "masar_21d",
  "masar_28d",
])

export type VisaDurationBand = (typeof visaDurationBandEnum.enumValues)[number]

export const transportServiceKindEnum = pgEnum("transport_service_kind", [
  "point_to_point",
  "roundtrip_circuit",
  "ziyarat_tour",
  "via_detour",
])

export type TransportServiceKind =
  (typeof transportServiceKindEnum.enumValues)[number]

export const transportRateBookingModeEnum = pgEnum(
  "transport_rate_booking_mode",
  ["private_vehicle", "shared_per_pax"]
)

export type TransportRateBookingMode =
  (typeof transportRateBookingModeEnum.enumValues)[number]

export const umrahOptionTierEnum = pgEnum("umrah_option_tier", [
  "economy",
  "3_star",
  "4_star",
  "5_star",
  "vip_5star",
])

export type UmrahOptionTier = (typeof umrahOptionTierEnum.enumValues)[number]

export const infantPolicyEnum = pgEnum("infant_policy", [
  "priced",
  "on_call",
  "not_allowed",
])

export type InfantPolicy = (typeof infantPolicyEnum.enumValues)[number]

export const rateLimitOwnerEnum = pgEnum("rate_limit_owner", [
  "sync",
  "admin_gds",
  "admin_verify",
  "local_mcp",
])

export type RateLimitOwner = (typeof rateLimitOwnerEnum.enumValues)[number]

export const rateLimitCooldownStatusEnum = pgEnum(
  "rate_limit_cooldown_status",
  ["403", "429", "5xx", "challenge", "quota", "totp"]
)

export type RateLimitCooldownStatus =
  (typeof rateLimitCooldownStatusEnum.enumValues)[number]

export const customerTypeEnum = pgEnum("customer_type", [
  "individual",
  "family",
  "corporate",
  "sub_agent",
])

export type CustomerType = (typeof customerTypeEnum.enumValues)[number]

export const customerQuoteStatusEnum = pgEnum("customer_quote_status", [
  "draft",
  "pending_discount_approval",
  "sent",
  "viewed",
  "accepted",
  "expired",
  "archived",
])

export type CustomerQuoteStatus =
  (typeof customerQuoteStatusEnum.enumValues)[number]

export const generatedDocTemplateKindEnum = pgEnum(
  "generated_doc_template_kind",
  ["single_spotlight_4k", "multi_package_sheet", "luxury_quote_pdf"]
)

export type GeneratedDocTemplateKind =
  (typeof generatedDocTemplateKindEnum.enumValues)[number]

export const fulfillmentLineKindEnum = pgEnum("fulfillment_line_kind", [
  "umrah_package",
  "flight_group",
  "flight_gds",
  "hotel_makkah",
  "hotel_madinah",
  "visa",
  "transport",
  "ziyarat",
])

export type FulfillmentLineKind =
  (typeof fulfillmentLineKindEnum.enumValues)[number]

export const supplierPayableStatusEnum = pgEnum("supplier_payable_status", [
  "unpaid",
  "partial_paid",
  "settled",
  "refunded",
  "cancelled",
])

export type SupplierPayableStatus =
  (typeof supplierPayableStatusEnum.enumValues)[number]

export const supplierPaymentEntryTypeEnum = pgEnum(
  "supplier_payment_entry_type",
  ["payment", "refund", "credit_note"]
)

export type SupplierPaymentEntryType =
  (typeof supplierPaymentEntryTypeEnum.enumValues)[number]

export const travellerOperationalStatusEnum = pgEnum(
  "traveller_operational_status",
  ["active", "cancelled", "replaced", "no_show"]
)

export type TravellerOperationalStatus =
  (typeof travellerOperationalStatusEnum.enumValues)[number]

export const travellerVisaStatusEnum = pgEnum("traveller_visa_status", [
  "not_required",
  "pending_docs",
  "submitted_mofa",
  "approved",
  "rejected",
])

export type TravellerVisaStatus =
  (typeof travellerVisaStatusEnum.enumValues)[number]
