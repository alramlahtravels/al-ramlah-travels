CREATE TYPE "public"."seat_fulfillment_mode" AS ENUM('held_allotment', 'prepaid_unheld', 'on_request');--> statement-breakpoint
ALTER TYPE "public"."city_sequence" ADD VALUE IF NOT EXISTS 'madinah_makkah_madinah';--> statement-breakpoint
ALTER TYPE "public"."vendor_adapter" ADD VALUE IF NOT EXISTS 'skypass_mcp';--> statement-breakpoint
ALTER TYPE "public"."vendor_adapter" ADD VALUE IF NOT EXISTS 'kpt_mcp';--> statement-breakpoint
DROP INDEX IF EXISTS "uq_hotel_aliases_city_normalized";--> statement-breakpoint
DROP INDEX IF EXISTS "uq_hotel_aliases_supplier_vendor_ref";--> statement-breakpoint
ALTER TABLE "group_tickets" ALTER COLUMN "outbound_flight_number" SET DATA TYPE varchar(64);--> statement-breakpoint
ALTER TABLE "group_tickets" ALTER COLUMN "return_flight_number" SET DATA TYPE varchar(64);--> statement-breakpoint
ALTER TABLE "group_tickets" ALTER COLUMN "meal_included" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "group_tickets" ALTER COLUMN "meal_included" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_sync_items" ALTER COLUMN "payload_json" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "is_direct" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "stops_count" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "via_airport_code" varchar(8);--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "segments_json" jsonb;--> statement-breakpoint
ALTER TABLE "group_departures" ADD COLUMN "seats_plus" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "allows_children" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "allows_infants" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "is_direct" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "stops_count" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "via_airport_code" varchar(8);--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "segments_json" jsonb;--> statement-breakpoint
ALTER TABLE "group_tickets" ADD COLUMN "seats_plus" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "seat_fulfillment_mode" "seat_fulfillment_mode" DEFAULT 'held_allotment' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "bank_settlement_ready" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "hold_policy_summary" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "requires_portal_2fa" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "auto_publish_packages" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "auto_publish_tickets" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_catalog_rates" ADD COLUMN "currency" varchar(8) DEFAULT 'PKR' NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_catalog_rates" ADD COLUMN "roe_pkr_per_sar" numeric(8, 4);--> statement-breakpoint
ALTER TABLE "vendor_catalog_rates" ADD COLUMN "valid_from" date;--> statement-breakpoint
ALTER TABLE "vendor_catalog_rates" ADD COLUMN "valid_until" date;--> statement-breakpoint
ALTER TABLE "vendor_catalog_rates" ADD COLUMN "meal_plan" varchar(32);--> statement-breakpoint
ALTER TABLE "vendor_catalog_rates" ADD COLUMN "rates_jsonb" jsonb;--> statement-breakpoint
ALTER TABLE "vendor_catalog_rates" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_sync_runs" ADD COLUMN "failure_kind" varchar(40);--> statement-breakpoint
ALTER TABLE "vendor_sync_runs" ADD COLUMN "warnings_json" jsonb;--> statement-breakpoint
CREATE INDEX "idx_group_tickets_supplier_upstream" ON "group_tickets" USING btree ("supplier_id","upstream_source");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hotel_aliases_global_city_normalized" ON "hotel_aliases" USING btree ("city","normalized_alias") WHERE "hotel_aliases"."supplier_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hotel_aliases_supplier_city_normalized" ON "hotel_aliases" USING btree ("supplier_id","city","normalized_alias") WHERE "hotel_aliases"."supplier_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hotel_aliases_supplier_vendor_ref" ON "hotel_aliases" USING btree ("supplier_id","city","vendor_hotel_ref") WHERE "hotel_aliases"."supplier_id" IS NOT NULL AND "hotel_aliases"."vendor_hotel_ref" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "group_departures" ADD CONSTRAINT "chk_group_departures_stops_bounds" CHECK ("group_departures"."stops_count" >= 0 AND "group_departures"."stops_count" <= 3);--> statement-breakpoint
ALTER TABLE "group_tickets" ADD CONSTRAINT "chk_group_tickets_stops_bounds" CHECK ("group_tickets"."stops_count" >= 0 AND "group_tickets"."stops_count" <= 3);--> statement-breakpoint
ALTER TABLE "vendor_catalog_rates" ADD CONSTRAINT "chk_vendor_catalog_rates_currency" CHECK ("vendor_catalog_rates"."currency" IN ('PKR', 'SAR'));--> statement-breakpoint
ALTER TABLE "vendor_catalog_rates" ADD CONSTRAINT "chk_vendor_catalog_rates_roe_positive" CHECK ("vendor_catalog_rates"."roe_pkr_per_sar" IS NULL OR "vendor_catalog_rates"."roe_pkr_per_sar" > 0);--> statement-breakpoint
UPDATE "suppliers"
SET
  "auto_publish_packages" = "auto_publish_new_items",
  "auto_publish_tickets" = "auto_publish_new_items";--> statement-breakpoint
UPDATE "suppliers"
SET
  "supplier_tier" = 'direct',
  "priority_rank" = 10,
  "default_price_basis" = 'commission_gross',
  "supports_commission_deduction" = true,
  "seat_fulfillment_mode" = 'held_allotment',
  "bank_settlement_ready" = true,
  "requires_portal_2fa" = false
WHERE "vendor_adapter"::text = 'upsky_mcp';--> statement-breakpoint
UPDATE "suppliers"
SET
  "supplier_tier" = 'direct',
  "priority_rank" = 15,
  "default_price_basis" = 'b2b_net',
  "supports_commission_deduction" = false,
  "seat_fulfillment_mode" = 'held_allotment',
  "bank_settlement_ready" = true,
  "requires_portal_2fa" = false
WHERE "vendor_adapter"::text = 'rahimia_mcp';--> statement-breakpoint
UPDATE "suppliers"
SET
  "supplier_tier" = 'direct',
  "priority_rank" = 20,
  "default_price_basis" = 'public_retail',
  "supports_commission_deduction" = false,
  "seat_fulfillment_mode" = 'on_request',
  "bank_settlement_ready" = true,
  "requires_portal_2fa" = false,
  "hold_policy_summary" = COALESCE("hold_policy_summary", 'On-request seat confirmation directly with Jinnah Travels ticketing desk.')
WHERE "vendor_adapter"::text = 'jinnah_mcp';--> statement-breakpoint
UPDATE "suppliers"
SET
  "supplier_tier" = 'consolidator',
  "priority_rank" = 35,
  "default_price_basis" = 'b2b_net',
  "supports_commission_deduction" = false,
  "seat_fulfillment_mode" = 'prepaid_unheld',
  "bank_settlement_ready" = true,
  "requires_portal_2fa" = false,
  "hold_policy_summary" = COALESCE("hold_policy_summary", 'Prepaid unheld consolidator allotment; verify live seat balance and settle promptly.')
WHERE "vendor_adapter"::text = 'saer_mcp';--> statement-breakpoint
UPDATE "suppliers"
SET
  "supplier_tier" = 'reseller',
  "priority_rank" = 50,
  "default_price_basis" = 'b2b_net',
  "supports_commission_deduction" = false,
  "seat_fulfillment_mode" = 'held_allotment',
  "bank_settlement_ready" = true,
  "requires_portal_2fa" = false
WHERE "vendor_adapter"::text = 'tfc_mcp';--> statement-breakpoint
UPDATE "group_departures" AS gd
SET "arrival_airport_code" = upper(btrim(vsi."payload_json"->>'arrivalAirportCode'))
FROM (
  SELECT DISTINCT ON ("published_departure_id")
    "published_departure_id",
    "payload_json"
  FROM "vendor_sync_items"
  WHERE "published_departure_id" IS NOT NULL
    AND "payload_json" IS NOT NULL
    AND upper(btrim(COALESCE("payload_json"->>'arrivalAirportCode', ''))) ~ '^[A-Z]{3}$'
  ORDER BY "published_departure_id", "last_synced_at" DESC
) AS vsi
WHERE gd."id" = vsi."published_departure_id"
  AND gd."arrival_airport_code" IS DISTINCT FROM upper(btrim(vsi."payload_json"->>'arrivalAirportCode'));--> statement-breakpoint
WITH normalized_departures AS (
  SELECT
    gd."id",
    upper(btrim(dc."airport_code")) AS gateway_code,
    COALESCE(NULLIF(upper(btrim(gd."arrival_airport_code")), ''), 'JED') AS arrival_code,
    to_char(gd."departure_date", 'YYYY-MM-DD') AS outbound_date_str,
    COALESCE(to_char(gd."return_date", 'YYYY-MM-DD'), 'OW') AS return_date_str,
    NULLIF(upper(btrim(COALESCE(a."iata_code", ''))), '') AS airline_iata,
    gp."package_mode"::text AS package_mode_str,
    out_norm.norm_flight AS norm_outbound,
    ret_norm.norm_flight AS norm_return,
    CASE
      WHEN COALESCE(gd."stops_count", 0) <= 0 THEN '0S'
      WHEN upper(btrim(COALESCE(gd."via_airport_code", ''))) ~ '^[A-Z]{3}$'
        THEN LEAST(gd."stops_count", 3)::text || 'S-' || upper(btrim(gd."via_airport_code"))
      ELSE LEAST(gd."stops_count", 3)::text || 'S'
    END AS stop_token
  FROM "group_departures" gd
  INNER JOIN "group_packages" gp ON gp."id" = gd."package_id"
  INNER JOIN "departure_cities" dc ON dc."id" = gd."departure_city_id"
  LEFT JOIN "airlines" a ON a."id" = gp."airline_id"
  LEFT JOIN LATERAL (
    WITH legs AS (
      SELECT
        ord,
        regexp_replace(upper(btrim(raw_leg)), '[[:space:]:._-]+', '', 'g') AS compact
      FROM unnest(regexp_split_to_array(COALESCE(gd."outbound_flight_number", ''), '[/+,;]+')) WITH ORDINALITY AS t(raw_leg, ord)
    ),
    non_empty AS (
      SELECT
        ord,
        compact,
        (regexp_match(compact, '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]'))[1] AS leg_carrier
      FROM legs
      WHERE compact <> ''
    ),
    carrier_ctx AS (
      SELECT
        COALESCE(
          (SELECT ne.leg_carrier FROM non_empty ne WHERE ne.leg_carrier IS NOT NULL ORDER BY ne.ord LIMIT 1),
          CASE
            WHEN upper(btrim(COALESCE(a."iata_code", ''))) ~ '^[A-Z0-9]{2,3}$'
              THEN upper(btrim(a."iata_code"))
            ELSE ''
          END
        ) AS eff_carrier
    )
    SELECT string_agg(
      CASE
        WHEN ne.compact ~ '^[0-9]+$'
          THEN cc.eff_carrier || regexp_replace(ne.compact, '^0+([0-9]+)$', '\1')
        WHEN ne.compact ~ '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])0+([0-9][A-Z0-9]*)$'
          THEN regexp_replace(ne.compact, '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])0+([0-9][A-Z0-9]*)$', '\1\2')
        ELSE ne.compact
      END,
      '+' ORDER BY ne.ord
    ) AS norm_flight
    FROM non_empty ne
    CROSS JOIN carrier_ctx cc
  ) AS out_norm ON true
  LEFT JOIN LATERAL (
    WITH legs AS (
      SELECT
        ord,
        regexp_replace(upper(btrim(raw_leg)), '[[:space:]:._-]+', '', 'g') AS compact
      FROM unnest(regexp_split_to_array(COALESCE(gd."return_flight_number", ''), '[/+,;]+')) WITH ORDINALITY AS t(raw_leg, ord)
    ),
    non_empty AS (
      SELECT
        ord,
        compact,
        (regexp_match(compact, '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]'))[1] AS leg_carrier
      FROM legs
      WHERE compact <> ''
    ),
    carrier_ctx AS (
      SELECT
        COALESCE(
          (SELECT ne.leg_carrier FROM non_empty ne WHERE ne.leg_carrier IS NOT NULL ORDER BY ne.ord LIMIT 1),
          CASE
            WHEN upper(btrim(COALESCE(a."iata_code", ''))) ~ '^[A-Z0-9]{2,3}$'
              THEN upper(btrim(a."iata_code"))
            ELSE NULL
          END,
          (regexp_match(COALESCE(out_norm.norm_flight, ''), '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]'))[1],
          ''
        ) AS eff_carrier
    )
    SELECT string_agg(
      CASE
        WHEN ne.compact ~ '^[0-9]+$'
          THEN cc.eff_carrier || regexp_replace(ne.compact, '^0+([0-9]+)$', '\1')
        WHEN ne.compact ~ '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])0+([0-9][A-Z0-9]*)$'
          THEN regexp_replace(ne.compact, '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])0+([0-9][A-Z0-9]*)$', '\1\2')
        ELSE ne.compact
      END,
      '+' ORDER BY ne.ord
    ) AS norm_flight
    FROM non_empty ne
    CROSS JOIN carrier_ctx cc
  ) AS ret_norm ON true
  WHERE gp."package_mode" = 'with_flight'
)
UPDATE "group_departures" AS gd
SET "canonical_flight_key" = (
  nd.gateway_code || ':' ||
  nd.arrival_code || ':' ||
  nd.outbound_date_str || ':' ||
  nd.return_date_str || ':' ||
  COALESCE(
    nd.airline_iata,
    (regexp_match(nd.norm_outbound, '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]'))[1],
    'XX'
  ) || ':' ||
  nd.norm_outbound || ':' ||
  COALESCE(NULLIF(nd.norm_return, ''), 'ANY') || ':' ||
  nd.package_mode_str || ':' ||
  nd.stop_token
)
FROM normalized_departures nd
WHERE gd."id" = nd."id"
  AND nd.gateway_code <> ''
  AND nd.gateway_code <> 'KSA'
  AND nd.outbound_date_str IS NOT NULL
  AND COALESCE(nd.norm_outbound, '') <> '';--> statement-breakpoint
WITH normalized_tickets AS (
  SELECT
    gt."id",
    upper(btrim(gt."origin_code")) AS origin_code,
    upper(btrim(gt."destination_code")) AS destination_code,
    to_char(gt."outbound_date", 'YYYY-MM-DD') AS outbound_date_str,
    CASE
      WHEN gt."is_round_trip"
        THEN COALESCE(to_char(gt."return_date", 'YYYY-MM-DD'), 'OW')
      ELSE 'OW'
    END AS return_date_str,
    gt."is_round_trip",
    NULLIF(upper(btrim(COALESCE(a."iata_code", ''))), '') AS airline_iata,
    out_norm.norm_flight AS norm_outbound,
    ret_norm.norm_flight AS norm_return,
    CASE
      WHEN COALESCE(gt."stops_count", 0) <= 0 THEN '0S'
      WHEN upper(btrim(COALESCE(gt."via_airport_code", ''))) ~ '^[A-Z]{3}$'
        THEN LEAST(gt."stops_count", 3)::text || 'S-' || upper(btrim(gt."via_airport_code"))
      ELSE LEAST(gt."stops_count", 3)::text || 'S'
    END AS stop_token
  FROM "group_tickets" gt
  LEFT JOIN "airlines" a ON a."id" = gt."airline_id"
  LEFT JOIN LATERAL (
    WITH legs AS (
      SELECT
        ord,
        regexp_replace(upper(btrim(raw_leg)), '[[:space:]:._-]+', '', 'g') AS compact
      FROM unnest(regexp_split_to_array(COALESCE(gt."outbound_flight_number", ''), '[/+,;]+')) WITH ORDINALITY AS t(raw_leg, ord)
    ),
    non_empty AS (
      SELECT
        ord,
        compact,
        (regexp_match(compact, '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]'))[1] AS leg_carrier
      FROM legs
      WHERE compact <> ''
    ),
    carrier_ctx AS (
      SELECT
        COALESCE(
          (SELECT ne.leg_carrier FROM non_empty ne WHERE ne.leg_carrier IS NOT NULL ORDER BY ne.ord LIMIT 1),
          CASE
            WHEN upper(btrim(COALESCE(a."iata_code", ''))) ~ '^[A-Z0-9]{2,3}$'
              THEN upper(btrim(a."iata_code"))
            ELSE ''
          END
        ) AS eff_carrier
    )
    SELECT string_agg(
      CASE
        WHEN ne.compact ~ '^[0-9]+$'
          THEN cc.eff_carrier || regexp_replace(ne.compact, '^0+([0-9]+)$', '\1')
        WHEN ne.compact ~ '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])0+([0-9][A-Z0-9]*)$'
          THEN regexp_replace(ne.compact, '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])0+([0-9][A-Z0-9]*)$', '\1\2')
        ELSE ne.compact
      END,
      '+' ORDER BY ne.ord
    ) AS norm_flight
    FROM non_empty ne
    CROSS JOIN carrier_ctx cc
  ) AS out_norm ON true
  LEFT JOIN LATERAL (
    WITH legs AS (
      SELECT
        ord,
        regexp_replace(upper(btrim(raw_leg)), '[[:space:]:._-]+', '', 'g') AS compact
      FROM unnest(regexp_split_to_array(COALESCE(gt."return_flight_number", ''), '[/+,;]+')) WITH ORDINALITY AS t(raw_leg, ord)
    ),
    non_empty AS (
      SELECT
        ord,
        compact,
        (regexp_match(compact, '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]'))[1] AS leg_carrier
      FROM legs
      WHERE compact <> ''
    ),
    carrier_ctx AS (
      SELECT
        COALESCE(
          (SELECT ne.leg_carrier FROM non_empty ne WHERE ne.leg_carrier IS NOT NULL ORDER BY ne.ord LIMIT 1),
          CASE
            WHEN upper(btrim(COALESCE(a."iata_code", ''))) ~ '^[A-Z0-9]{2,3}$'
              THEN upper(btrim(a."iata_code"))
            ELSE NULL
          END,
          (regexp_match(COALESCE(out_norm.norm_flight, ''), '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]'))[1],
          ''
        ) AS eff_carrier
    )
    SELECT string_agg(
      CASE
        WHEN ne.compact ~ '^[0-9]+$'
          THEN cc.eff_carrier || regexp_replace(ne.compact, '^0+([0-9]+)$', '\1')
        WHEN ne.compact ~ '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])0+([0-9][A-Z0-9]*)$'
          THEN regexp_replace(ne.compact, '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])0+([0-9][A-Z0-9]*)$', '\1\2')
        ELSE ne.compact
      END,
      '+' ORDER BY ne.ord
    ) AS norm_flight
    FROM non_empty ne
    CROSS JOIN carrier_ctx cc
  ) AS ret_norm ON true
)
UPDATE "group_tickets" AS gt
SET "canonical_ticket_key" = (
  nt.origin_code || ':' ||
  nt.destination_code || ':' ||
  nt.outbound_date_str || ':' ||
  nt.return_date_str || ':' ||
  COALESCE(
    nt.airline_iata,
    (regexp_match(nt.norm_outbound, '^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]'))[1],
    'XX'
  ) || ':' ||
  nt.norm_outbound || ':' ||
  CASE
    WHEN NOT nt."is_round_trip" THEN 'OW'
    ELSE COALESCE(NULLIF(nt.norm_return, ''), 'ANY')
  END || ':' ||
  nt.stop_token
)
FROM normalized_tickets nt
WHERE gt."id" = nt."id"
  AND nt.origin_code <> ''
  AND nt.destination_code <> ''
  AND nt.outbound_date_str IS NOT NULL
  AND COALESCE(nt.norm_outbound, '') <> '';--> statement-breakpoint
DELETE FROM "hotels" AS h
WHERE h."is_verified" = false
  AND (
    btrim(h."name") ~* '^(?:abc|xyz)\M'
    OR btrim(h."name") ~* '\m(?:testing|test[[:space:]]+hotel|on[[:space:]]+cash|out[[:space:]]+source|kpt[[:space:]]+special|apna[[:space:]]+hotel)\M'
    OR btrim(h."name") ~* '^(?:(?:makkah|madinah|mecca|medina)[[:space:]]+)?(?:transport|ziy?arat)(?:[[:space:]]+only)?$'
    OR btrim(h."name") ~* '^(?:(?:makkah|madinah|mecca|medina)[[:space:]]+)?markaziy?ah?$'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "group_packages" gp
    WHERE gp."makkah_hotel_id" = h."id" OR gp."madinah_hotel_id" = h."id"
  )
  AND NOT EXISTS (
    SELECT 1 FROM "application_hotel_stays" ahs
    WHERE ahs."hotel_id" = h."id"
  )
  AND NOT EXISTS (
    SELECT 1 FROM "vendor_catalog_rates" vcr
    WHERE vcr."hotel_id" = h."id"
  );--> statement-breakpoint
DELETE FROM "hotel_aliases" AS ha
USING "hotels" AS h
WHERE ha."hotel_id" = h."id"
  AND h."is_verified" = false
  AND (
    ha."normalized_alias" IN (
      'hotel', 'tower', 'towers', 'plaza', 'suite', 'suites',
      'residence', 'residences', 'convention', 'markazia', 'markaziyah'
    )
    OR (
      ha."normalized_alias" ~ '^[a-z0-9]+$'
      AND h."name" ~* '\m(?:towers?|plaza|suites?|residences?|convention)\M'
    )
  );--> statement-breakpoint
WITH disambiguated_hotels AS (
  SELECT
    h."id",
    h."city",
    h."canonical_key" || '-' || CASE
      WHEN h."name" ~* '\mtowers?\M' THEN 'tower'
      WHEN h."name" ~* '\mplaza\M' THEN 'plaza'
      WHEN h."name" ~* '\msuites?\M' THEN 'suite'
      WHEN h."name" ~* '\mresidences?\M' THEN 'residence'
      WHEN h."name" ~* '\mconvention\M' THEN 'convention'
    END AS next_key
  FROM "hotels" h
  WHERE h."is_verified" = false
    AND h."canonical_key" ~ '^[a-z0-9]+$'
    AND h."name" ~* '\m(?:towers?|plaza|suites?|residences?|convention)\M'
),
deduped AS (
  SELECT DISTINCT ON ("city", next_key) "id", "city", next_key
  FROM disambiguated_hotels
  WHERE length(next_key) <= 160
  ORDER BY "city", next_key, "id"
)
UPDATE "hotels" AS h
SET "canonical_key" = d.next_key
FROM deduped AS d
WHERE h."id" = d."id"
  AND NOT EXISTS (
    SELECT 1 FROM "hotels" existing
    WHERE existing."city" = d."city"
      AND existing."canonical_key" = d.next_key
  );
