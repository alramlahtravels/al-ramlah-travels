ALTER TABLE "applications" DROP CONSTRAINT IF EXISTS "chk_applications_single_inventory_target";--> statement-breakpoint
ALTER TABLE "applications" DROP CONSTRAINT IF EXISTS "applications_group_package_id_group_packages_id_fk";--> statement-breakpoint
ALTER TABLE "applications" DROP CONSTRAINT IF EXISTS "applications_group_departure_id_group_departures_id_fk";--> statement-breakpoint
ALTER TABLE "vendor_sync_items" DROP CONSTRAINT IF EXISTS "vendor_sync_items_published_package_id_group_packages_id_fk";--> statement-breakpoint
ALTER TABLE "vendor_sync_items" DROP CONSTRAINT IF EXISTS "vendor_sync_items_published_departure_id_group_departures_id_fk";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_app_group_package";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_app_group_departure";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_vsi_published_pkg";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_vsi_published_departure";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "breakfast_price_sar_per_pax";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "lunch_price_sar_per_pax";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "dinner_price_sar_per_pax";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "full_board_price_sar_per_pax";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "sharing_price_sar";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "room_price_sar";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "quad_price_sar";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "triple_price_sar";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "double_price_sar";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "valid_from";--> statement-breakpoint
ALTER TABLE "hotels" DROP COLUMN "valid_until";--> statement-breakpoint
ALTER TABLE "applications" DROP COLUMN "group_package_id";--> statement-breakpoint
ALTER TABLE "applications" DROP COLUMN "group_departure_id";--> statement-breakpoint
ALTER TABLE "vendor_sync_items" DROP COLUMN "published_package_id";--> statement-breakpoint
ALTER TABLE "vendor_sync_items" DROP COLUMN "published_departure_id";--> statement-breakpoint
ALTER TABLE "transport_rates" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "visa_rates" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "group_departures" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "group_packages" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_catalog_rates" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "group_departures" CASCADE;--> statement-breakpoint
DROP TABLE "group_packages" CASCADE;--> statement-breakpoint
DROP TABLE "vendor_catalog_rates" CASCADE;--> statement-breakpoint
DROP TABLE "visa_rates" CASCADE;--> statement-breakpoint
DROP TABLE "transport_rates" CASCADE;--> statement-breakpoint
DROP TYPE "public"."package_tier";--> statement-breakpoint
DROP TYPE "public"."vendor_catalog_rate_kind";