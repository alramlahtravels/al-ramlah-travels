CREATE TYPE "public"."inventory_visibility_mode" AS ENUM('live', 'backup_standby');--> statement-breakpoint
CREATE TYPE "public"."supplier_tier" AS ENUM('direct', 'consolidator', 'reseller');--> statement-breakpoint
CREATE TYPE "public"."vendor_price_basis" AS ENUM('b2b_net', 'commission_gross', 'public_retail');--> statement-breakpoint
ALTER TYPE "public"."vendor_adapter" ADD VALUE 'rahimia_mcp';--> statement-breakpoint
ALTER TYPE "public"."vendor_sync_status" ADD VALUE 'quarantined';--> statement-breakpoint
CREATE TABLE "vendor_sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" varchar(64) NOT NULL,
	"supplier_id" uuid NOT NULL,
	"trigger_kind" varchar(24) NOT NULL,
	"phase" varchar(24) NOT NULL,
	"status" varchar(32) NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"http_status" integer,
	"cooldown_until" timestamp with time zone,
	"items_fetched" integer DEFAULT 0 NOT NULL,
	"items_changed" integer DEFAULT 0 NOT NULL,
	"items_published" integer DEFAULT 0 NOT NULL,
	"items_staged" integer DEFAULT 0 NOT NULL,
	"items_quarantined" integer DEFAULT 0 NOT NULL,
	"items_closed" integer DEFAULT 0 NOT NULL,
	"drop_ratio_prev" integer,
	"drop_ratio_curr" integer,
	"error_summary" text,
	"metrics_json" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vendor_sync_settings" (
	"id" varchar(32) PRIMARY KEY DEFAULT 'default' NOT NULL,
	"global_enabled" boolean DEFAULT false NOT NULL,
	"window_start_pkt" varchar(5) DEFAULT '09:00' NOT NULL,
	"window_end_pkt" varchar(5) DEFAULT '23:00' NOT NULL,
	"cadence_minutes" integer DEFAULT 45 NOT NULL,
	"drop_breaker_ratio" numeric(4, 2) DEFAULT 0.5 NOT NULL,
	"drop_breaker_confirmations" integer DEFAULT 2 NOT NULL,
	"updated_by_user_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_vendor_sync_settings_singleton" CHECK ("vendor_sync_settings"."id" = 'default'),
	CONSTRAINT "chk_vendor_sync_settings_cadence_bounds" CHECK ("vendor_sync_settings"."cadence_minutes" BETWEEN 15 AND 720),
	CONSTRAINT "chk_vendor_sync_settings_drop_confirmations_bounds" CHECK ("vendor_sync_settings"."drop_breaker_confirmations" BETWEEN 1 AND 5)
);
--> statement-breakpoint
ALTER TABLE "group_departures" ALTER COLUMN "baggage_allowance" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "group_packages" ALTER COLUMN "sharing_price_pkr" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "group_packages" ALTER COLUMN "infant_price_pkr" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "agency_settings" ADD COLUMN "inventory_revision" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "children_without_bed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "inquiry_snapshot_json" jsonb;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "vendor_external_ref_snapshot" varchar(160);--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "raw_option_ref_snapshot" varchar(200);--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "upstream_source_snapshot" varchar(64);--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "supplier_pnr" varchar(64);--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "canonical_flight_key" varchar(160);--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "arrival_airport_code" varchar(8) DEFAULT 'JED' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "outbound_time" varchar(16);--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "outbound_arrival_time" varchar(16);--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "outbound_arrives_next_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "return_time" varchar(16);--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "return_arrival_time" varchar(16);--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "return_arrives_next_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "outbound_baggage_kg" integer;--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "return_baggage_kg" integer;--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "makkah_or_similar" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "madinah_or_similar" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "stay_legs_json" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "hotel_meal_plan" "meal_plan_type" DEFAULT 'room_only' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "in_flight_meal_included" boolean;--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "room_occupancy_rules_json" jsonb DEFAULT '{"doubleMultiple":1,"tripleMultiple":1,"quadMultiple":1,"quintMultiple":1}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "upstream_source" varchar(64);--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "price_basis" "vendor_price_basis" DEFAULT 'b2b_net' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "visibility_mode" "inventory_visibility_mode" DEFAULT 'live' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "lock_retail_prices" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "group_packages" ADD COLUMN "lock_curated_hotels" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "outbound_arrives_next_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "return_arrives_next_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "outbound_baggage_kg" integer;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "return_baggage_kg" integer;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "canonical_ticket_key" varchar(160);--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "visibility_mode" "inventory_visibility_mode" DEFAULT 'live' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "lock_retail_prices" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "supplier_tier" "supplier_tier" DEFAULT 'direct' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "priority_rank" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "default_price_basis" "vendor_price_basis" DEFAULT 'b2b_net' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "supports_commission_deduction" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "auto_publish_new_items" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "infant_markup_mode" "markup_mode" DEFAULT 'fixed_pkr' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "infant_markup_value" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "cwb_markup_value" integer;--> statement-breakpoint
ALTER TABLE "vendor_sync_runs" ADD CONSTRAINT "vendor_sync_runs_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_sync_settings" ADD CONSTRAINT "vendor_sync_settings_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_vendor_sync_runs_supplier_started" ON "vendor_sync_runs" USING btree ("supplier_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_group_departures_canonical_status_date" ON "group_departures" USING btree ("canonical_flight_key","status","departure_date");--> statement-breakpoint
CREATE INDEX "idx_group_departures_status_date" ON "group_departures" USING btree ("status","departure_date");--> statement-breakpoint
CREATE INDEX "idx_group_packages_supplier_upstream" ON "group_packages" USING btree ("supplier_id","upstream_source");--> statement-breakpoint
CREATE INDEX "idx_group_packages_visibility_active" ON "group_packages" USING btree ("visibility_mode","is_active");--> statement-breakpoint
CREATE INDEX "idx_group_tickets_active_status_date" ON "group_tickets" USING btree ("is_active","status","outbound_date");--> statement-breakpoint
CREATE INDEX "idx_group_tickets_canonical_active" ON "group_tickets" USING btree ("canonical_ticket_key","is_active","status");--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "chk_applications_cwb_bounds" CHECK ("applications"."children_without_bed" >= 0 AND "applications"."children_without_bed" <= "applications"."children");--> statement-breakpoint
ALTER TABLE "group_departures" ADD CONSTRAINT "chk_group_departures_baggage_non_negative" CHECK (("group_departures"."outbound_baggage_kg" IS NULL OR "group_departures"."outbound_baggage_kg" >= 0) AND ("group_departures"."return_baggage_kg" IS NULL OR "group_departures"."return_baggage_kg" >= 0));--> statement-breakpoint
ALTER TABLE "group_departures" ADD CONSTRAINT "chk_group_departures_overrides_non_negative" CHECK (("group_departures"."sharing_price_override_pkr" IS NULL OR "group_departures"."sharing_price_override_pkr" >= 0) AND ("group_departures"."quint_price_override_pkr" IS NULL OR "group_departures"."quint_price_override_pkr" >= 0) AND ("group_departures"."quad_price_override_pkr" IS NULL OR "group_departures"."quad_price_override_pkr" >= 0) AND ("group_departures"."triple_price_override_pkr" IS NULL OR "group_departures"."triple_price_override_pkr" >= 0) AND ("group_departures"."double_price_override_pkr" IS NULL OR "group_departures"."double_price_override_pkr" >= 0));--> statement-breakpoint
ALTER TABLE "group_tickets" ADD CONSTRAINT "chk_group_tickets_baggage_non_negative" CHECK (("group_tickets"."outbound_baggage_kg" IS NULL OR "group_tickets"."outbound_baggage_kg" >= 0) AND ("group_tickets"."return_baggage_kg" IS NULL OR "group_tickets"."return_baggage_kg" >= 0));--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "chk_suppliers_priority_rank_positive" CHECK ("suppliers"."priority_rank" >= 1);--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "chk_suppliers_infant_cwb_markups_non_negative" CHECK ("suppliers"."infant_markup_value" >= 0 AND ("suppliers"."cwb_markup_value" IS NULL OR "suppliers"."cwb_markup_value" >= 0));