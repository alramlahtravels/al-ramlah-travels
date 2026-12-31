CREATE TYPE "public"."customer_quote_status" AS ENUM('draft', 'pending_discount_approval', 'sent', 'viewed', 'accepted', 'expired', 'archived');--> statement-breakpoint
CREATE TYPE "public"."customer_type" AS ENUM('individual', 'family', 'corporate', 'sub_agent');--> statement-breakpoint
CREATE TYPE "public"."date_scope" AS ENUM('dated_slab', 'unbounded_base');--> statement-breakpoint
CREATE TYPE "public"."fulfillment_line_kind" AS ENUM('umrah_package', 'flight_group', 'flight_gds', 'hotel_makkah', 'hotel_madinah', 'visa', 'transport', 'ziyarat');--> statement-breakpoint
CREATE TYPE "public"."generated_doc_template_kind" AS ENUM('single_spotlight_4k', 'multi_package_sheet', 'luxury_quote_pdf');--> statement-breakpoint
CREATE TYPE "public"."hotel_pricing_basis" AS ENUM('per_room_night', 'per_bed_night');--> statement-breakpoint
CREATE TYPE "public"."hotel_room_kind" AS ENUM('sharing_bed', 'private_room');--> statement-breakpoint
CREATE TYPE "public"."hotel_tax_mode" AS ENUM('inclusive', 'exclusive_ksa_vat_muni');--> statement-breakpoint
CREATE TYPE "public"."hygiene_status" AS ENUM('active', 'quarantined', 'ignored');--> statement-breakpoint
CREATE TYPE "public"."infant_policy" AS ENUM('priced', 'on_call', 'not_allowed');--> statement-breakpoint
CREATE TYPE "public"."property_guarantee" AS ENUM('exact', 'or_similar_pool');--> statement-breakpoint
CREATE TYPE "public"."rate_currency" AS ENUM('PKR', 'SAR');--> statement-breakpoint
CREATE TYPE "public"."rate_limit_cooldown_status" AS ENUM('403', '429', '5xx', 'challenge', 'quota', 'totp');--> statement-breakpoint
CREATE TYPE "public"."rate_limit_owner" AS ENUM('sync', 'admin_gds', 'admin_verify', 'local_mcp');--> statement-breakpoint
CREATE TYPE "public"."supplier_payable_status" AS ENUM('unpaid', 'partial_paid', 'settled', 'refunded', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."supplier_payment_entry_type" AS ENUM('payment', 'refund', 'credit_note');--> statement-breakpoint
CREATE TYPE "public"."transport_rate_booking_mode" AS ENUM('private_vehicle', 'shared_per_pax');--> statement-breakpoint
CREATE TYPE "public"."transport_service_kind" AS ENUM('point_to_point', 'roundtrip_circuit', 'ziyarat_tour', 'via_detour');--> statement-breakpoint
CREATE TYPE "public"."traveller_operational_status" AS ENUM('active', 'cancelled', 'replaced', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."traveller_visa_status" AS ENUM('not_required', 'pending_docs', 'submitted_mofa', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."umrah_option_tier" AS ENUM('economy', '3_star', '4_star', '5_star', 'vip_5star');--> statement-breakpoint
CREATE TYPE "public"."visa_bundle_type" AS ENUM('visa_only', 'visa_with_transport', 'visa_with_accommodation');--> statement-breakpoint
CREATE TYPE "public"."visa_duration_band" AS ENUM('short_term_30d', 'long_term_90d', 'masar_10d', 'masar_15d', 'masar_21d', 'masar_28d');--> statement-breakpoint
ALTER TYPE "public"."inventory_closed_reason" ADD VALUE 'quarantined';--> statement-breakpoint
ALTER TYPE "public"."cabin_class" ADD VALUE 'premium_economy' BEFORE 'business';--> statement-breakpoint
ALTER TYPE "public"."cabin_class" ADD VALUE 'first';--> statement-breakpoint
ALTER TYPE "public"."vendor_adapter" ADD VALUE 'travelsnetwork_gds';--> statement-breakpoint
ALTER TYPE "public"."vendor_adapter" ADD VALUE 'alhaider_mcp';--> statement-breakpoint
ALTER TYPE "public"."vendor_adapter" ADD VALUE 'alsaboor_mcp';--> statement-breakpoint
ALTER TYPE "public"."vendor_adapter" ADD VALUE 'mct_mcp';--> statement-breakpoint
ALTER TYPE "public"."vendor_adapter" ADD VALUE 'amaarshoaib_mcp';--> statement-breakpoint
CREATE TABLE "umrah_flight_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_code" varchar(48) NOT NULL,
	"supplier_id" uuid NOT NULL,
	"vendor_external_ref" varchar(160) NOT NULL,
	"upstream_source" varchar(64),
	"canonical_flight_key" varchar(160),
	"package_mode" "umrah_package_mode" DEFAULT 'with_flight' NOT NULL,
	"departure_city_id" uuid,
	"arrival_airport_code" varchar(8),
	"airline_id" uuid,
	"airline_name_snapshot" text,
	"departure_date" date,
	"return_date" date,
	"duration_days" integer,
	"outbound_flight_no" varchar(64),
	"outbound_dep_time" varchar(16),
	"outbound_arr_time" varchar(16),
	"outbound_arrives_next_day" boolean DEFAULT false NOT NULL,
	"return_flight_no" varchar(64),
	"return_dep_time" varchar(16),
	"return_arr_time" varchar(16),
	"return_arrives_next_day" boolean DEFAULT false NOT NULL,
	"is_direct" boolean DEFAULT true NOT NULL,
	"stops_count" smallint DEFAULT 0 NOT NULL,
	"via_airport_code" varchar(8),
	"segments_json" jsonb,
	"outbound_baggage_kg" integer,
	"return_baggage_kg" integer,
	"hand_carry_kg" integer,
	"baggage_label" text,
	"in_flight_meal_included" boolean,
	"total_seats" integer DEFAULT 0 NOT NULL,
	"booked_seats" integer DEFAULT 0 NOT NULL,
	"vendor_available_seats" integer,
	"local_unconfirmed_holds" integer DEFAULT 0 NOT NULL,
	"vendor_reported_seats" integer,
	"seats_plus" boolean DEFAULT false NOT NULL,
	"status" "group_departure_status" DEFAULT 'open' NOT NULL,
	"closed_reason" "inventory_closed_reason",
	"visibility_mode" "inventory_visibility_mode" DEFAULT 'live' NOT NULL,
	"dedup_winner_group_id" uuid,
	"archived_at" timestamp with time zone,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "umrah_flight_groups_batch_code_unique" UNIQUE("batch_code"),
	CONSTRAINT "chk_umrah_fg_with_flight_dates" CHECK ("umrah_flight_groups"."package_mode" = 'land_only' OR ("umrah_flight_groups"."departure_date" IS NOT NULL AND "umrah_flight_groups"."return_date" IS NOT NULL AND "umrah_flight_groups"."return_date" > "umrah_flight_groups"."departure_date")),
	CONSTRAINT "chk_umrah_fg_seats_and_stops" CHECK ("umrah_flight_groups"."total_seats" >= 0 AND "umrah_flight_groups"."booked_seats" >= 0 AND "umrah_flight_groups"."booked_seats" <= "umrah_flight_groups"."total_seats" AND ("umrah_flight_groups"."vendor_available_seats" IS NULL OR "umrah_flight_groups"."vendor_available_seats" >= 0) AND "umrah_flight_groups"."local_unconfirmed_holds" >= 0 AND ("umrah_flight_groups"."vendor_reported_seats" IS NULL OR "umrah_flight_groups"."vendor_reported_seats" >= 0) AND "umrah_flight_groups"."stops_count" BETWEEN 0 AND 3 AND ("umrah_flight_groups"."duration_days" IS NULL OR "umrah_flight_groups"."duration_days" >= 1)),
	CONSTRAINT "chk_umrah_fg_baggage_non_neg" CHECK (("umrah_flight_groups"."outbound_baggage_kg" IS NULL OR "umrah_flight_groups"."outbound_baggage_kg" >= 0) AND ("umrah_flight_groups"."return_baggage_kg" IS NULL OR "umrah_flight_groups"."return_baggage_kg" >= 0) AND ("umrah_flight_groups"."hand_carry_kg" IS NULL OR "umrah_flight_groups"."hand_carry_kg" >= 0))
);
--> statement-breakpoint
CREATE TABLE "umrah_package_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"flight_group_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"option_code" varchar(64) NOT NULL,
	"title" text NOT NULL,
	"tier" "umrah_option_tier" DEFAULT 'economy' NOT NULL,
	"supplier_id" uuid NOT NULL,
	"vendor_external_ref" varchar(160) NOT NULL,
	"raw_option_ref" varchar(200),
	"upstream_source" varchar(64),
	"price_basis" "vendor_price_basis" DEFAULT 'b2b_net' NOT NULL,
	"com_type_flag" smallint,
	"commission_deduction_pkr" integer DEFAULT 0 NOT NULL,
	"total_makkah_nights" integer DEFAULT 0 NOT NULL,
	"total_madinah_nights" integer DEFAULT 0 NOT NULL,
	"hotel_meal_plan" "meal_plan_type" DEFAULT 'room_only' NOT NULL,
	"includes_visa" boolean DEFAULT true NOT NULL,
	"includes_transport" boolean DEFAULT true NOT NULL,
	"includes_ziyarat" boolean DEFAULT false NOT NULL,
	"gifted_inclusions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"room_occupancy_rules_json" jsonb DEFAULT '{"doubleMultiple":1,"tripleMultiple":1,"quadMultiple":1,"quintMultiple":1}'::jsonb NOT NULL,
	"is_lead_option" boolean DEFAULT false NOT NULL,
	"is_featured" boolean DEFAULT false NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"visibility_mode" "inventory_visibility_mode" DEFAULT 'live' NOT NULL,
	"seo_indexable" boolean DEFAULT false NOT NULL,
	"expired_redirect_slug" text,
	"quarantine_reason" text,
	"net_sharing_pkr" bigint,
	"net_quint_pkr" bigint,
	"net_quad_pkr" bigint,
	"net_triple_pkr" bigint,
	"net_double_pkr" bigint,
	"net_cwb_pkr" bigint,
	"net_infant_pkr" bigint,
	"sharing_pkr" bigint,
	"quint_pkr" bigint,
	"quad_pkr" bigint,
	"triple_pkr" bigint,
	"double_pkr" bigint,
	"cwb_pkr" bigint,
	"infant_pkr" bigint,
	"lead_price_pkr" bigint,
	"promo_discount_pkr" bigint,
	"promo_ends_at" timestamp with time zone,
	"lock_retail_prices" boolean DEFAULT false NOT NULL,
	"lock_curated_hotels" boolean DEFAULT false NOT NULL,
	"custom_markup_mode" "markup_mode",
	"custom_markup_value" integer,
	"archived_at" timestamp with time zone,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "umrah_package_options_slug_unique" UNIQUE("slug"),
	CONSTRAINT "chk_umrah_opt_net_min_5000" CHECK (("umrah_package_options"."net_sharing_pkr" IS NULL OR "umrah_package_options"."net_sharing_pkr" = 0 OR "umrah_package_options"."net_sharing_pkr" >= 5000) AND ("umrah_package_options"."net_quint_pkr" IS NULL OR "umrah_package_options"."net_quint_pkr" = 0 OR "umrah_package_options"."net_quint_pkr" >= 5000) AND ("umrah_package_options"."net_quad_pkr" IS NULL OR "umrah_package_options"."net_quad_pkr" = 0 OR "umrah_package_options"."net_quad_pkr" >= 5000) AND ("umrah_package_options"."net_triple_pkr" IS NULL OR "umrah_package_options"."net_triple_pkr" = 0 OR "umrah_package_options"."net_triple_pkr" >= 5000) AND ("umrah_package_options"."net_double_pkr" IS NULL OR "umrah_package_options"."net_double_pkr" = 0 OR "umrah_package_options"."net_double_pkr" >= 5000) AND ("umrah_package_options"."net_cwb_pkr" IS NULL OR "umrah_package_options"."net_cwb_pkr" = 0 OR "umrah_package_options"."net_cwb_pkr" >= 5000) AND ("umrah_package_options"."net_infant_pkr" IS NULL OR "umrah_package_options"."net_infant_pkr" = 0 OR "umrah_package_options"."net_infant_pkr" >= 5000)),
	CONSTRAINT "chk_umrah_opt_retail_min_5000" CHECK (("umrah_package_options"."sharing_pkr" IS NULL OR "umrah_package_options"."sharing_pkr" = 0 OR "umrah_package_options"."sharing_pkr" >= 5000) AND ("umrah_package_options"."quint_pkr" IS NULL OR "umrah_package_options"."quint_pkr" = 0 OR "umrah_package_options"."quint_pkr" >= 5000) AND ("umrah_package_options"."quad_pkr" IS NULL OR "umrah_package_options"."quad_pkr" = 0 OR "umrah_package_options"."quad_pkr" >= 5000) AND ("umrah_package_options"."triple_pkr" IS NULL OR "umrah_package_options"."triple_pkr" = 0 OR "umrah_package_options"."triple_pkr" >= 5000) AND ("umrah_package_options"."double_pkr" IS NULL OR "umrah_package_options"."double_pkr" = 0 OR "umrah_package_options"."double_pkr" >= 5000) AND ("umrah_package_options"."cwb_pkr" IS NULL OR "umrah_package_options"."cwb_pkr" = 0 OR "umrah_package_options"."cwb_pkr" >= 5000) AND ("umrah_package_options"."infant_pkr" IS NULL OR "umrah_package_options"."infant_pkr" = 0 OR "umrah_package_options"."infant_pkr" >= 5000) AND ("umrah_package_options"."lead_price_pkr" IS NULL OR "umrah_package_options"."lead_price_pkr" = 0 OR "umrah_package_options"."lead_price_pkr" >= 5000)),
	CONSTRAINT "chk_umrah_opt_nights_and_misc" CHECK ("umrah_package_options"."total_makkah_nights" >= 0 AND "umrah_package_options"."total_madinah_nights" >= 0 AND "umrah_package_options"."commission_deduction_pkr" >= 0 AND ("umrah_package_options"."promo_discount_pkr" IS NULL OR "umrah_package_options"."promo_discount_pkr" >= 0) AND ("umrah_package_options"."custom_markup_value" IS NULL OR "umrah_package_options"."custom_markup_value" >= 0))
);
--> statement-breakpoint
CREATE TABLE "umrah_package_stay_legs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"package_option_id" uuid NOT NULL,
	"leg_order" integer NOT NULL,
	"city" "city_name" NOT NULL,
	"hotel_id" uuid,
	"hotel_name_snapshot" text NOT NULL,
	"stars_snapshot" smallint,
	"distance_meters_snapshot" integer,
	"is_shuttle" boolean DEFAULT false NOT NULL,
	"property_guarantee" "property_guarantee" DEFAULT 'or_similar_pool' NOT NULL,
	"nights" integer NOT NULL,
	"check_in_date" date,
	"check_out_date" date,
	CONSTRAINT "chk_umrah_stay_leg_bounds" CHECK ("umrah_package_stay_legs"."leg_order" >= 1 AND "umrah_package_stay_legs"."nights" > 0 AND ("umrah_package_stay_legs"."stars_snapshot" IS NULL OR "umrah_package_stay_legs"."stars_snapshot" BETWEEN 1 AND 5) AND ("umrah_package_stay_legs"."distance_meters_snapshot" IS NULL OR "umrah_package_stay_legs"."distance_meters_snapshot" > 0) AND ("umrah_package_stay_legs"."check_in_date" IS NULL OR "umrah_package_stay_legs"."check_out_date" IS NULL OR "umrah_package_stay_legs"."check_out_date" > "umrah_package_stay_legs"."check_in_date"))
);
--> statement-breakpoint
CREATE TABLE "hotel_rate_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"hotel_id" uuid,
	"city" "city_name" NOT NULL,
	"pool_label" text,
	"zone_distance_max_meters" integer,
	"vendor_rate_ref" varchar(160) NOT NULL,
	"vendor_room_label" text,
	"room_kind" "hotel_room_kind" NOT NULL,
	"min_occupancy" smallint DEFAULT 1 NOT NULL,
	"max_occupancy" smallint DEFAULT 1 NOT NULL,
	"pricing_basis" "hotel_pricing_basis" NOT NULL,
	"meal_plan" "meal_plan_type" DEFAULT 'room_only' NOT NULL,
	"property_guarantee" "property_guarantee" DEFAULT 'exact' NOT NULL,
	"currency" "rate_currency" NOT NULL,
	"vendor_payable_amount" numeric(12, 2) NOT NULL,
	"tax_mode" "hotel_tax_mode" DEFAULT 'inclusive' NOT NULL,
	"tax_multiplier" numeric(6, 4) DEFAULT 1 NOT NULL,
	"vendor_roe_pkr_per_sar" numeric(8, 4),
	"date_scope" date_scope DEFAULT 'dated_slab' NOT NULL,
	"valid_from" date,
	"valid_until" date,
	"weekday_mask" smallint DEFAULT 127 NOT NULL,
	"is_peak_override" boolean DEFAULT false NOT NULL,
	"hygiene_status" "hygiene_status" DEFAULT 'active' NOT NULL,
	"quarantine_reason" text,
	"last_synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_hrc_rt01_hotel_or_pool" CHECK (("hotel_rate_cards"."property_guarantee" = 'exact' AND "hotel_rate_cards"."hotel_id" IS NOT NULL) OR ("hotel_rate_cards"."property_guarantee" = 'or_similar_pool' AND "hotel_rate_cards"."pool_label" IS NOT NULL AND length(btrim("hotel_rate_cards"."pool_label")) > 0)),
	CONSTRAINT "chk_hrc_zone_dist_positive" CHECK ("hotel_rate_cards"."zone_distance_max_meters" IS NULL OR "hotel_rate_cards"."zone_distance_max_meters" > 0),
	CONSTRAINT "chk_hrc_occupancy_bounds" CHECK ("hotel_rate_cards"."min_occupancy" BETWEEN 1 AND 8 AND "hotel_rate_cards"."max_occupancy" BETWEEN 1 AND 8 AND "hotel_rate_cards"."max_occupancy" >= "hotel_rate_cards"."min_occupancy"),
	CONSTRAINT "chk_hrc_payable_and_tax" CHECK ("hotel_rate_cards"."vendor_payable_amount" > 0 AND "hotel_rate_cards"."tax_multiplier" > 0 AND ("hotel_rate_cards"."vendor_roe_pkr_per_sar" IS NULL OR "hotel_rate_cards"."vendor_roe_pkr_per_sar" > 0)),
	CONSTRAINT "chk_hrc_dates_and_weekday" CHECK ("hotel_rate_cards"."weekday_mask" BETWEEN 1 AND 127 AND ("hotel_rate_cards"."date_scope" = 'unbounded_base' OR ("hotel_rate_cards"."valid_from" IS NOT NULL AND "hotel_rate_cards"."valid_until" IS NOT NULL AND "hotel_rate_cards"."valid_until" >= "hotel_rate_cards"."valid_from")))
);
--> statement-breakpoint
CREATE TABLE "transport_rate_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"vendor_rate_ref" varchar(160) NOT NULL,
	"sector_id" uuid,
	"service_kind" "transport_service_kind" DEFAULT 'point_to_point' NOT NULL,
	"route_code" varchar(64),
	"route_label" text NOT NULL,
	"origin_city" text,
	"destination_city" text,
	"is_directed" boolean DEFAULT true NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"booking_mode" "transport_rate_booking_mode" DEFAULT 'private_vehicle' NOT NULL,
	"currency" "rate_currency" NOT NULL,
	"vendor_payable_amount" numeric(12, 2) NOT NULL,
	"vendor_roe_pkr_per_sar" numeric(8, 4),
	"date_scope" date_scope DEFAULT 'unbounded_base' NOT NULL,
	"valid_from" date,
	"valid_until" date,
	"is_peak_override" boolean DEFAULT false NOT NULL,
	"hygiene_status" "hygiene_status" DEFAULT 'active' NOT NULL,
	"quarantine_reason" text,
	"last_synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_trc_payable_positive" CHECK ("transport_rate_cards"."vendor_payable_amount" > 0 AND ("transport_rate_cards"."vendor_roe_pkr_per_sar" IS NULL OR "transport_rate_cards"."vendor_roe_pkr_per_sar" > 0)),
	CONSTRAINT "chk_trc_dates" CHECK ("transport_rate_cards"."date_scope" = 'unbounded_base' OR ("transport_rate_cards"."valid_from" IS NOT NULL AND "transport_rate_cards"."valid_until" IS NOT NULL AND "transport_rate_cards"."valid_until" >= "transport_rate_cards"."valid_from"))
);
--> statement-breakpoint
CREATE TABLE "vehicle_aliases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"supplier_id" uuid,
	"raw_label" text NOT NULL,
	"normalized_label" varchar(160) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visa_rate_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"vendor_rate_ref" varchar(160) NOT NULL,
	"visa_bundle_type" "visa_bundle_type" DEFAULT 'visa_only' NOT NULL,
	"duration_band" "visa_duration_band" NOT NULL,
	"currency" "rate_currency" NOT NULL,
	"adult_payable" numeric(12, 2) NOT NULL,
	"child_payable" numeric(12, 2),
	"infant_payable" numeric(12, 2),
	"vendor_roe_pkr_per_sar" numeric(8, 4),
	"retail_standalone_pkr" bigint,
	"date_scope" date_scope DEFAULT 'unbounded_base' NOT NULL,
	"valid_from" date,
	"valid_until" date,
	"is_peak_override" boolean DEFAULT false NOT NULL,
	"hygiene_status" "hygiene_status" DEFAULT 'active' NOT NULL,
	"quarantine_reason" text,
	"last_synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_vrc_payables_and_typo_cap" CHECK ("visa_rate_cards"."adult_payable" >= 0 AND ("visa_rate_cards"."child_payable" IS NULL OR "visa_rate_cards"."child_payable" >= 0) AND ("visa_rate_cards"."infant_payable" IS NULL OR "visa_rate_cards"."infant_payable" >= 0) AND ("visa_rate_cards"."retail_standalone_pkr" IS NULL OR "visa_rate_cards"."retail_standalone_pkr" >= 0) AND ("visa_rate_cards"."vendor_roe_pkr_per_sar" IS NULL OR "visa_rate_cards"."vendor_roe_pkr_per_sar" > 0) AND ("visa_rate_cards"."hygiene_status" <> 'active' OR (("visa_rate_cards"."currency" = 'PKR' AND "visa_rate_cards"."adult_payable" <= 200000 AND ("visa_rate_cards"."child_payable" IS NULL OR "visa_rate_cards"."child_payable" <= 200000) AND ("visa_rate_cards"."infant_payable" IS NULL OR "visa_rate_cards"."infant_payable" <= 200000)) OR ("visa_rate_cards"."currency" = 'SAR' AND "visa_rate_cards"."adult_payable" <= 2500 AND ("visa_rate_cards"."child_payable" IS NULL OR "visa_rate_cards"."child_payable" <= 2500) AND ("visa_rate_cards"."infant_payable" IS NULL OR "visa_rate_cards"."infant_payable" <= 2500))))),
	CONSTRAINT "chk_vrc_dates" CHECK ("visa_rate_cards"."date_scope" = 'unbounded_base' OR ("visa_rate_cards"."valid_from" IS NOT NULL AND "visa_rate_cards"."valid_until" IS NOT NULL AND "visa_rate_cards"."valid_until" >= "visa_rate_cards"."valid_from"))
);
--> statement-breakpoint
CREATE TABLE "customer_quote_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid NOT NULL,
	"option_order" integer NOT NULL,
	"label" text NOT NULL,
	"source_kind" varchar(32) NOT NULL,
	"source_package_option_id" uuid,
	"source_group_ticket_id" uuid,
	"source_live_gds_quote_id" uuid,
	"primary_room_tier" "room_type",
	"room_mix_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"immutable_snapshot_json" jsonb NOT NULL,
	"total_retail_pkr" bigint NOT NULL,
	"total_net_cost_pkr" bigint,
	"margin_pkr" bigint,
	"min_allowed_retail_pkr" bigint,
	"below_min_margin" boolean DEFAULT false NOT NULL,
	"is_recommended" boolean DEFAULT false NOT NULL,
	"is_selected_by_customer" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_customer_quote_options_bounds" CHECK ("customer_quote_options"."option_order" >= 1 AND "customer_quote_options"."source_kind" IN ('umrah_package', 'group_ticket', 'live_gds', 'custom_mix', 'hotels_only') AND "customer_quote_options"."total_retail_pkr" >= 0 AND ("customer_quote_options"."total_net_cost_pkr" IS NULL OR "customer_quote_options"."total_net_cost_pkr" >= 0) AND ("customer_quote_options"."min_allowed_retail_pkr" IS NULL OR "customer_quote_options"."min_allowed_retail_pkr" >= 0))
);
--> statement-breakpoint
CREATE TABLE "customer_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_code" varchar(48) NOT NULL,
	"customer_id" uuid NOT NULL,
	"title" text NOT NULL,
	"status" "customer_quote_status" DEFAULT 'draft' NOT NULL,
	"public_share_token" varchar(128) NOT NULL,
	"adults" integer DEFAULT 1 NOT NULL,
	"children" integer DEFAULT 0 NOT NULL,
	"children_without_bed" integer DEFAULT 0 NOT NULL,
	"infants" integer DEFAULT 0 NOT NULL,
	"valid_until" timestamp with time zone,
	"customer_notes" text,
	"internal_notes" text,
	"created_by_user_id" text,
	"approved_discount_by_user_id" text,
	"approved_discount_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_quotes_quote_code_unique" UNIQUE("quote_code"),
	CONSTRAINT "customer_quotes_public_share_token_unique" UNIQUE("public_share_token"),
	CONSTRAINT "chk_customer_quotes_pax_and_version" CHECK ("customer_quotes"."adults" >= 1 AND "customer_quotes"."children" >= 0 AND "customer_quotes"."children_without_bed" >= 0 AND "customer_quotes"."children_without_bed" <= "customer_quotes"."children" AND "customer_quotes"."infants" >= 0 AND "customer_quotes"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_code" varchar(48) NOT NULL,
	"full_name" text NOT NULL,
	"phone_e164" varchar(32) NOT NULL,
	"whatsapp_e164" varchar(32),
	"secondary_phones_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"email" varchar(255),
	"city" text,
	"country" text DEFAULT 'Pakistan' NOT NULL,
	"customer_type" "customer_type" DEFAULT 'individual' NOT NULL,
	"preferred_gateway_id" uuid,
	"assigned_staff_id" text,
	"merged_into_customer_id" uuid,
	"notes" text,
	"utm_source" varchar(120),
	"utm_medium" varchar(120),
	"utm_campaign" varchar(160),
	"utm_content" varchar(160),
	"utm_term" varchar(160),
	"landing_page" text,
	"http_referrer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_customer_code_unique" UNIQUE("customer_code"),
	CONSTRAINT "customers_phone_e164_unique" UNIQUE("phone_e164")
);
--> statement-breakpoint
CREATE TABLE "generated_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"doc_code" varchar(48) NOT NULL,
	"template_kind" "generated_doc_template_kind" NOT NULL,
	"aspect_ratio" varchar(24) NOT NULL,
	"customer_id" uuid,
	"customer_quote_id" uuid,
	"selected_option_ids_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"selected_room_columns_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"render_snapshot_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"valid_until" timestamp with time zone,
	"r2_storage_key" text,
	"r2_purged_at" timestamp with time zone,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "generated_documents_doc_code_unique" UNIQUE("doc_code")
);
--> statement-breakpoint
CREATE TABLE "live_gds_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"provider_adapter" "vendor_adapter" NOT NULL,
	"cabin_class" "cabin_class" DEFAULT 'economy' NOT NULL,
	"is_round_trip" boolean DEFAULT true NOT NULL,
	"is_multi_city" boolean DEFAULT false NOT NULL,
	"origin_code" varchar(8) NOT NULL,
	"destination_code" varchar(8) NOT NULL,
	"departure_date" date NOT NULL,
	"return_date" date,
	"airline_iata" varchar(4),
	"airline_name_snapshot" text,
	"segments_json" jsonb,
	"baggage_json" jsonb,
	"fare_rules_json" jsonb,
	"currency" "rate_currency" DEFAULT 'PKR' NOT NULL,
	"gross_fare_pkr" bigint NOT NULL,
	"commission_deduction_pkr" bigint DEFAULT 0 NOT NULL,
	"net_payable_pkr" bigint NOT NULL,
	"suggested_retail_pkr" bigint NOT NULL,
	"hold_ttl_minutes" integer,
	"hold_pnr" varchar(64),
	"hold_expires_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_live_gds_quotes_fares_and_dates" CHECK ("live_gds_quotes"."gross_fare_pkr" >= 0 AND "live_gds_quotes"."commission_deduction_pkr" >= 0 AND "live_gds_quotes"."net_payable_pkr" >= 0 AND "live_gds_quotes"."suggested_retail_pkr" >= 0 AND ("live_gds_quotes"."hold_ttl_minutes" IS NULL OR "live_gds_quotes"."hold_ttl_minutes" > 0) AND ("live_gds_quotes"."return_date" IS NULL OR "live_gds_quotes"."return_date" >= "live_gds_quotes"."departure_date"))
);
--> statement-breakpoint
CREATE TABLE "booking_fulfillment_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"line_kind" "fulfillment_line_kind" NOT NULL,
	"description" text NOT NULL,
	"supplier_booking_ref" varchar(128),
	"seat_fulfillment_mode" "seat_fulfillment_mode" DEFAULT 'held_allotment' NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"currency" "rate_currency" DEFAULT 'PKR' NOT NULL,
	"net_payable_amount" numeric(12, 2) DEFAULT 0 NOT NULL,
	"roe_at_booking" numeric(8, 4) DEFAULT 1 NOT NULL,
	"net_payable_pkr" bigint DEFAULT 0 NOT NULL,
	"paid_to_supplier_pkr" bigint DEFAULT 0 NOT NULL,
	"payable_status" "supplier_payable_status" DEFAULT 'unpaid' NOT NULL,
	"quote_drift_pkr" bigint DEFAULT 0 NOT NULL,
	"supplier_cancellation_fee_pkr" bigint DEFAULT 0 NOT NULL,
	"supplier_refund_received_pkr" bigint DEFAULT 0 NOT NULL,
	"fx_variance_pkr" bigint DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_bfl_financials_and_version" CHECK ("booking_fulfillment_lines"."net_payable_amount" >= 0 AND "booking_fulfillment_lines"."roe_at_booking" > 0 AND "booking_fulfillment_lines"."net_payable_pkr" >= 0 AND "booking_fulfillment_lines"."paid_to_supplier_pkr" >= 0 AND "booking_fulfillment_lines"."supplier_cancellation_fee_pkr" >= 0 AND "booking_fulfillment_lines"."supplier_refund_received_pkr" >= 0 AND "booking_fulfillment_lines"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "flight_schedule_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"flight_group_id" uuid,
	"group_ticket_id" uuid,
	"old_schedule_json" jsonb NOT NULL,
	"new_schedule_json" jsonb NOT NULL,
	"affected_application_ids_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"acknowledged_by_user_id" text,
	"acknowledged_at" timestamp with time zone,
	"customers_notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_fsa_flight_target_present" CHECK ("flight_schedule_alerts"."flight_group_id" IS NOT NULL OR "flight_schedule_alerts"."group_ticket_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "supplier_payment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_payment_id" uuid NOT NULL,
	"fulfillment_line_id" uuid NOT NULL,
	"allocated_pkr" bigint NOT NULL,
	"allocated_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_spa_allocated_positive" CHECK ("supplier_payment_allocations"."allocated_pkr" > 0)
);
--> statement-breakpoint
CREATE TABLE "supplier_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"entry_type" "supplier_payment_entry_type" DEFAULT 'payment' NOT NULL,
	"amount_pkr" bigint NOT NULL,
	"unallocated_pkr" bigint DEFAULT 0 NOT NULL,
	"payment_method" "payment_method" DEFAULT 'bank_transfer' NOT NULL,
	"bank_reference" varchar(128),
	"duplicate_bank_ref_override_by_id" text,
	"source_fulfillment_line_id" uuid,
	"receipt_r2_key" text,
	"r2_purged_at" timestamp with time zone,
	"notes" text,
	"recorded_by_id" text,
	"verified_by_id" text,
	"verified_at" timestamp with time zone,
	"voided_by_id" text,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_supplier_payments_amounts" CHECK ("supplier_payments"."amount_pkr" > 0 AND "supplier_payments"."unallocated_pkr" >= 0 AND "supplier_payments"."unallocated_pkr" <= "supplier_payments"."amount_pkr"),
	CONSTRAINT "chk_supplier_payments_void_reason" CHECK ("supplier_payments"."voided_at" IS NULL OR ("supplier_payments"."void_reason" IS NOT NULL AND length(btrim("supplier_payments"."void_reason")) >= 5))
);
--> statement-breakpoint
CREATE TABLE "vendor_rate_limit_state" (
	"supplier_id" uuid PRIMARY KEY NOT NULL,
	"rolling_hour_timestamps_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"daily_call_count" integer DEFAULT 0 NOT NULL,
	"daily_bucket_pkt_date" date,
	"last_call_at" timestamp with time zone,
	"cooldown_until" timestamp with time zone,
	"cooldown_status" "rate_limit_cooldown_status",
	"cooldown_reason" text,
	"in_flight_owner" "rate_limit_owner",
	"in_flight_lease_until" timestamp with time zone,
	"active_gds_lock_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_vrls_daily_call_count_non_neg" CHECK ("vendor_rate_limit_state"."daily_call_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "hand_carry_kg" integer;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "infant_policy" "infant_policy" DEFAULT 'priced' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "price_basis" "vendor_price_basis" DEFAULT 'b2b_net' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "commission_deduction_pkr" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "airline_validation_flags_json" jsonb;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "vendor_available_seats" integer;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "local_unconfirmed_holds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "dedup_winner_ticket_id" uuid;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "promo_discount_pkr" bigint;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "promo_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "quarantine_reason" text;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "application_hotel_stays" ADD COLUMN "early_check_in_included" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "application_hotel_stays" ADD COLUMN "late_check_out_included" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "application_hotel_stays" ADD COLUMN "check_in_notes" text;--> statement-breakpoint
ALTER TABLE "application_payments" ADD COLUMN "duplicate_bank_ref_override_by_id" text;--> statement-breakpoint
ALTER TABLE "application_payments" ADD COLUMN "r2_purged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "application_travellers" ADD COLUMN "traveller_status" "traveller_operational_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "application_travellers" ADD COLUMN "visa_status" "traveller_visa_status" DEFAULT 'not_required' NOT NULL;--> statement-breakpoint
ALTER TABLE "application_travellers" ADD COLUMN "e_visa_number" varchar(64);--> statement-breakpoint
ALTER TABLE "application_travellers" ADD COLUMN "e_visa_r2_key" text;--> statement-breakpoint
ALTER TABLE "application_travellers" ADD COLUMN "e_ticket_number" varchar(64);--> statement-breakpoint
ALTER TABLE "application_travellers" ADD COLUMN "room_group_label" varchar(64);--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "accepted_quote_option_id" uuid;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "room_mix_json" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "seats_currently_held" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "cancellation_fee_retained_pkr" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "payment_schedule_json" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "next_payment_due_date" date;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "own_flight_json" jsonb;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "contact_messages" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "supply_role_by_vertical_json" jsonb;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "d17_rate_policy_json" jsonb;--> statement-breakpoint
ALTER TABLE "umrah_flight_groups" ADD CONSTRAINT "umrah_flight_groups_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "umrah_flight_groups" ADD CONSTRAINT "umrah_flight_groups_departure_city_id_departure_cities_id_fk" FOREIGN KEY ("departure_city_id") REFERENCES "public"."departure_cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "umrah_flight_groups" ADD CONSTRAINT "umrah_flight_groups_airline_id_airlines_id_fk" FOREIGN KEY ("airline_id") REFERENCES "public"."airlines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "umrah_flight_groups" ADD CONSTRAINT "umrah_flight_groups_dedup_winner_group_id_umrah_flight_groups_id_fk" FOREIGN KEY ("dedup_winner_group_id") REFERENCES "public"."umrah_flight_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "umrah_package_options" ADD CONSTRAINT "umrah_package_options_flight_group_id_umrah_flight_groups_id_fk" FOREIGN KEY ("flight_group_id") REFERENCES "public"."umrah_flight_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "umrah_package_options" ADD CONSTRAINT "umrah_package_options_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "umrah_package_stay_legs" ADD CONSTRAINT "umrah_package_stay_legs_package_option_id_umrah_package_options_id_fk" FOREIGN KEY ("package_option_id") REFERENCES "public"."umrah_package_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "umrah_package_stay_legs" ADD CONSTRAINT "umrah_package_stay_legs_hotel_id_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "public"."hotels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_rate_cards" ADD CONSTRAINT "hotel_rate_cards_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_rate_cards" ADD CONSTRAINT "hotel_rate_cards_hotel_id_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "public"."hotels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_rate_cards" ADD CONSTRAINT "transport_rate_cards_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_rate_cards" ADD CONSTRAINT "transport_rate_cards_sector_id_transport_sectors_id_fk" FOREIGN KEY ("sector_id") REFERENCES "public"."transport_sectors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_rate_cards" ADD CONSTRAINT "transport_rate_cards_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_aliases" ADD CONSTRAINT "vehicle_aliases_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_aliases" ADD CONSTRAINT "vehicle_aliases_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visa_rate_cards" ADD CONSTRAINT "visa_rate_cards_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_quote_options" ADD CONSTRAINT "customer_quote_options_quote_id_customer_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."customer_quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_quote_options" ADD CONSTRAINT "customer_quote_options_source_package_option_id_umrah_package_options_id_fk" FOREIGN KEY ("source_package_option_id") REFERENCES "public"."umrah_package_options"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_quote_options" ADD CONSTRAINT "customer_quote_options_source_group_ticket_id_group_tickets_id_fk" FOREIGN KEY ("source_group_ticket_id") REFERENCES "public"."group_tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_quote_options" ADD CONSTRAINT "customer_quote_options_source_live_gds_quote_id_live_gds_quotes_id_fk" FOREIGN KEY ("source_live_gds_quote_id") REFERENCES "public"."live_gds_quotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_quotes" ADD CONSTRAINT "customer_quotes_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_quotes" ADD CONSTRAINT "customer_quotes_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_quotes" ADD CONSTRAINT "customer_quotes_approved_discount_by_user_id_user_id_fk" FOREIGN KEY ("approved_discount_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_preferred_gateway_id_departure_cities_id_fk" FOREIGN KEY ("preferred_gateway_id") REFERENCES "public"."departure_cities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_assigned_staff_id_user_id_fk" FOREIGN KEY ("assigned_staff_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_merged_into_customer_id_customers_id_fk" FOREIGN KEY ("merged_into_customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_documents" ADD CONSTRAINT "generated_documents_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_documents" ADD CONSTRAINT "generated_documents_customer_quote_id_customer_quotes_id_fk" FOREIGN KEY ("customer_quote_id") REFERENCES "public"."customer_quotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_documents" ADD CONSTRAINT "generated_documents_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_gds_quotes" ADD CONSTRAINT "live_gds_quotes_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_gds_quotes" ADD CONSTRAINT "live_gds_quotes_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_fulfillment_lines" ADD CONSTRAINT "booking_fulfillment_lines_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_fulfillment_lines" ADD CONSTRAINT "booking_fulfillment_lines_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flight_schedule_alerts" ADD CONSTRAINT "flight_schedule_alerts_flight_group_id_umrah_flight_groups_id_fk" FOREIGN KEY ("flight_group_id") REFERENCES "public"."umrah_flight_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flight_schedule_alerts" ADD CONSTRAINT "flight_schedule_alerts_group_ticket_id_group_tickets_id_fk" FOREIGN KEY ("group_ticket_id") REFERENCES "public"."group_tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flight_schedule_alerts" ADD CONSTRAINT "flight_schedule_alerts_acknowledged_by_user_id_user_id_fk" FOREIGN KEY ("acknowledged_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_supplier_payment_id_supplier_payments_id_fk" FOREIGN KEY ("supplier_payment_id") REFERENCES "public"."supplier_payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_fulfillment_line_id_booking_fulfillment_lines_id_fk" FOREIGN KEY ("fulfillment_line_id") REFERENCES "public"."booking_fulfillment_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_allocated_by_id_user_id_fk" FOREIGN KEY ("allocated_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_duplicate_bank_ref_override_by_id_user_id_fk" FOREIGN KEY ("duplicate_bank_ref_override_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_source_fulfillment_line_id_booking_fulfillment_lines_id_fk" FOREIGN KEY ("source_fulfillment_line_id") REFERENCES "public"."booking_fulfillment_lines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_recorded_by_id_user_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_verified_by_id_user_id_fk" FOREIGN KEY ("verified_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_voided_by_id_user_id_fk" FOREIGN KEY ("voided_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_rate_limit_state" ADD CONSTRAINT "vendor_rate_limit_state_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_umrah_fg_supplier_ref" ON "umrah_flight_groups" USING btree ("supplier_id","vendor_external_ref");--> statement-breakpoint
CREATE INDEX "idx_fg_live_search" ON "umrah_flight_groups" USING btree ("package_mode","departure_city_id","departure_date","status") WHERE "umrah_flight_groups"."archived_at" IS NULL AND "umrah_flight_groups"."visibility_mode" = 'live' AND "umrah_flight_groups"."status" IN ('open', 'filling_fast');--> statement-breakpoint
CREATE INDEX "idx_fg_canonical_status" ON "umrah_flight_groups" USING btree ("canonical_flight_key","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_umrah_opt_supplier_ref" ON "umrah_package_options" USING btree ("supplier_id","vendor_external_ref");--> statement-breakpoint
CREATE INDEX "idx_opt_live_sort" ON "umrah_package_options" USING btree ("tier","lead_price_pkr","flight_group_id") WHERE "umrah_package_options"."archived_at" IS NULL AND "umrah_package_options"."is_published" = true AND "umrah_package_options"."visibility_mode" = 'live' AND "umrah_package_options"."lead_price_pkr" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_opt_flight_group" ON "umrah_package_options" USING btree ("flight_group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_umrah_stay_leg_order" ON "umrah_package_stay_legs" USING btree ("package_option_id","leg_order");--> statement-breakpoint
CREATE INDEX "idx_legs_hotel_city" ON "umrah_package_stay_legs" USING btree ("hotel_id","city") WHERE "umrah_package_stay_legs"."hotel_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hrc_supplier_natural_key" ON "hotel_rate_cards" USING btree ("supplier_id","city",COALESCE("hotel_id"::text, ''),COALESCE("pool_label", ''),"vendor_rate_ref","room_kind","min_occupancy","max_occupancy","meal_plan","date_scope",COALESCE("valid_from", DATE '1970-01-01'),COALESCE("valid_until", DATE '2099-12-31'),"weekday_mask");--> statement-breakpoint
CREATE INDEX "idx_hrc_lookup" ON "hotel_rate_cards" USING btree ("city","hotel_id","room_kind","date_scope","valid_from","valid_until") WHERE "hotel_rate_cards"."hygiene_status" = 'active';--> statement-breakpoint
CREATE INDEX "idx_hrc_supplier_status" ON "hotel_rate_cards" USING btree ("supplier_id","hygiene_status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_trc_supplier_ref_vehicle" ON "transport_rate_cards" USING btree ("supplier_id","vendor_rate_ref","vehicle_id","booking_mode","date_scope",COALESCE("valid_from", DATE '1970-01-01'),COALESCE("valid_until", DATE '2099-12-31'));--> statement-breakpoint
CREATE INDEX "idx_trc_active_lookup" ON "transport_rate_cards" USING btree ("sector_id","vehicle_id","service_kind") WHERE "transport_rate_cards"."hygiene_status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_vehicle_aliases_global_normalized" ON "vehicle_aliases" USING btree ("normalized_label") WHERE "vehicle_aliases"."supplier_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_vehicle_aliases_supplier_normalized" ON "vehicle_aliases" USING btree ("supplier_id","normalized_label") WHERE "vehicle_aliases"."supplier_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_vehicle_aliases_vehicle" ON "vehicle_aliases" USING btree ("vehicle_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_vrc_supplier_ref_band" ON "visa_rate_cards" USING btree ("supplier_id","vendor_rate_ref","visa_bundle_type","duration_band","date_scope",COALESCE("valid_from", DATE '1970-01-01'),COALESCE("valid_until", DATE '2099-12-31'));--> statement-breakpoint
CREATE INDEX "idx_vrc_active_lookup" ON "visa_rate_cards" USING btree ("visa_bundle_type","duration_band","supplier_id") WHERE "visa_rate_cards"."hygiene_status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_customer_quote_option_order" ON "customer_quote_options" USING btree ("quote_id","option_order");--> statement-breakpoint
CREATE INDEX "idx_customer_quote_options_quote" ON "customer_quote_options" USING btree ("quote_id");--> statement-breakpoint
CREATE INDEX "idx_customer_quotes_customer_status" ON "customer_quotes" USING btree ("customer_id","status");--> statement-breakpoint
CREATE INDEX "idx_customer_quotes_valid_until" ON "customer_quotes" USING btree ("valid_until");--> statement-breakpoint
CREATE INDEX "idx_customers_assigned_staff" ON "customers" USING btree ("assigned_staff_id");--> statement-breakpoint
CREATE INDEX "idx_customers_merged_into" ON "customers" USING btree ("merged_into_customer_id") WHERE "customers"."merged_into_customer_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_customers_utm_source_campaign" ON "customers" USING btree ("utm_source","utm_campaign");--> statement-breakpoint
CREATE INDEX "idx_generated_docs_quote" ON "generated_documents" USING btree ("customer_quote_id");--> statement-breakpoint
CREATE INDEX "idx_generated_docs_customer" ON "generated_documents" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_generated_docs_template_created" ON "generated_documents" USING btree ("template_kind","created_at");--> statement-breakpoint
CREATE INDEX "idx_live_gds_quotes_supplier_created" ON "live_gds_quotes" USING btree ("supplier_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_live_gds_quotes_route_date" ON "live_gds_quotes" USING btree ("origin_code","destination_code","departure_date");--> statement-breakpoint
CREATE INDEX "idx_bfl_hold_expiry" ON "booking_fulfillment_lines" USING btree ("hold_expires_at","payable_status") WHERE "booking_fulfillment_lines"."hold_expires_at" IS NOT NULL AND "booking_fulfillment_lines"."payable_status" IN ('unpaid', 'partial_paid');--> statement-breakpoint
CREATE INDEX "idx_bfl_application_id" ON "booking_fulfillment_lines" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "idx_bfl_supplier_status" ON "booking_fulfillment_lines" USING btree ("supplier_id","payable_status");--> statement-breakpoint
CREATE INDEX "idx_fsa_unacknowledged" ON "flight_schedule_alerts" USING btree ("created_at") WHERE "flight_schedule_alerts"."acknowledged_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_spa_payment_line" ON "supplier_payment_allocations" USING btree ("supplier_payment_id","fulfillment_line_id");--> statement-breakpoint
CREATE INDEX "idx_spa_fulfillment_line" ON "supplier_payment_allocations" USING btree ("fulfillment_line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_supplier_payments_non_voided_bank_ref" ON "supplier_payments" USING btree (upper(btrim("bank_reference"))) WHERE "supplier_payments"."voided_at" IS NULL AND "supplier_payments"."bank_reference" IS NOT NULL AND length(btrim("supplier_payments"."bank_reference")) > 0 AND "supplier_payments"."duplicate_bank_ref_override_by_id" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_supplier_payments_supplier_created" ON "supplier_payments" USING btree ("supplier_id","created_at");--> statement-breakpoint
ALTER TABLE "group_tickets" ADD CONSTRAINT "group_tickets_dedup_winner_ticket_id_group_tickets_id_fk" FOREIGN KEY ("dedup_winner_ticket_id") REFERENCES "public"."group_tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_payments" ADD CONSTRAINT "application_payments_duplicate_bank_ref_override_by_id_user_id_fk" FOREIGN KEY ("duplicate_bank_ref_override_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_accepted_quote_option_id_customer_quote_options_id_fk" FOREIGN KEY ("accepted_quote_option_id") REFERENCES "public"."customer_quote_options"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_messages" ADD CONSTRAINT "contact_messages_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_app_payments_non_voided_bank_ref" ON "application_payments" USING btree (upper(btrim("bank_reference"))) WHERE "application_payments"."voided_at" IS NULL AND "application_payments"."bank_reference" IS NOT NULL AND length(btrim("application_payments"."bank_reference")) > 0 AND "application_payments"."duplicate_bank_ref_override_by_id" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_app_customer_id" ON "applications" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_app_next_payment_due" ON "applications" USING btree ("next_payment_due_date") WHERE "applications"."next_payment_due_date" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_contact_customer_id" ON "contact_messages" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "group_tickets" ADD CONSTRAINT "chk_group_tickets_oneway_no_return" CHECK ("group_tickets"."is_round_trip" OR "group_tickets"."return_date" IS NULL);--> statement-breakpoint
ALTER TABLE "group_tickets" ADD CONSTRAINT "chk_group_tickets_child_lte_adult" CHECK ("group_tickets"."child_price_pkr" = 0 OR "group_tickets"."child_price_pkr" <= "group_tickets"."adult_price_pkr");--> statement-breakpoint
ALTER TABLE "group_tickets" ADD CONSTRAINT "chk_group_tickets_v2_non_negative" CHECK (("group_tickets"."hand_carry_kg" IS NULL OR "group_tickets"."hand_carry_kg" >= 0) AND "group_tickets"."commission_deduction_pkr" >= 0 AND ("group_tickets"."vendor_available_seats" IS NULL OR "group_tickets"."vendor_available_seats" >= 0) AND "group_tickets"."local_unconfirmed_holds" >= 0 AND ("group_tickets"."promo_discount_pkr" IS NULL OR "group_tickets"."promo_discount_pkr" >= 0));--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "chk_applications_v2_non_neg_and_version" CHECK ("applications"."seats_currently_held" >= 0 AND "applications"."cancellation_fee_retained_pkr" >= 0 AND "applications"."version" >= 1);