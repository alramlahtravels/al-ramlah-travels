ALTER TYPE "public"."vendor_adapter" ADD VALUE IF NOT EXISTS 'travelnetwork_mcp';--> statement-breakpoint
ALTER TABLE "suppliers" DROP CONSTRAINT IF EXISTS "chk_suppliers_markups_non_negative";--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "ticket_umrah_commission_deduction_pkr" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "ticket_other_commission_deduction_pkr" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "chk_suppliers_markups_non_negative" CHECK ("suppliers"."umrah_markup_value" >= 0 AND "suppliers"."ticket_markup_value" >= 0 AND "suppliers"."commission_deduction_pkr" >= 0 AND "suppliers"."ticket_umrah_commission_deduction_pkr" >= 0 AND "suppliers"."ticket_other_commission_deduction_pkr" >= 0);--> statement-breakpoint
UPDATE "suppliers"
SET
  "default_price_basis" = 'commission_gross',
  "supports_commission_deduction" = true,
  "commission_deduction_pkr" = CASE WHEN "commission_deduction_pkr" = 0 THEN 25000 ELSE "commission_deduction_pkr" END
WHERE "vendor_adapter"::text = 'rahimia_mcp';--> statement-breakpoint
UPDATE "suppliers"
SET
  "default_price_basis" = 'commission_gross',
  "supports_commission_deduction" = true,
  "commission_deduction_pkr" = CASE WHEN "commission_deduction_pkr" = 0 THEN 25000 ELSE "commission_deduction_pkr" END
WHERE "vendor_adapter"::text = 'kpt_mcp';--> statement-breakpoint
UPDATE "suppliers"
SET
  "default_price_basis" = 'public_retail',
  "supports_commission_deduction" = true,
  "commission_deduction_pkr" = CASE WHEN "commission_deduction_pkr" = 0 THEN 20000 ELSE "commission_deduction_pkr" END,
  "umrah_markup_value" = CASE WHEN "umrah_markup_value" = 0 THEN 20000 ELSE "umrah_markup_value" END,
  "ticket_markup_value" = CASE WHEN "ticket_markup_value" = 0 THEN 4000 ELSE "ticket_markup_value" END
WHERE "vendor_adapter"::text = 'jinnah_mcp';--> statement-breakpoint
UPDATE "suppliers"
SET
  "default_price_basis" = 'commission_gross',
  "supports_commission_deduction" = true,
  "commission_deduction_pkr" = CASE WHEN "commission_deduction_pkr" = 0 THEN 15000 ELSE "commission_deduction_pkr" END
WHERE "vendor_adapter"::text = 'tfc_mcp';
