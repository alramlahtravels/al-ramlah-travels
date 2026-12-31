import { spawnSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { runMigrations } from "../../db/migrate"
import { assertAuditSafeEnvironment } from "../helpers/audit-guard"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(__dirname, "../..")
const MIGTEST_DB_NAME = "alramlah_audit_migtest"

function buildDbUrlForDatabase(baseConnectionString: string, dbName: string): string {
  const parsed = new URL(baseConnectionString)
  if (
    parsed.hostname !== "127.0.0.1" &&
    parsed.hostname !== "localhost" &&
    parsed.hostname !== "::1"
  ) {
    throw new Error(
      `Refusing to create migration test database on non-local host: ${parsed.hostname}`
    )
  }
  parsed.pathname = `/${dbName}`
  return parsed.toString()
}

async function snapshotPublicTableCounts(
  client: pg.Client
): Promise<Record<string, number>> {
  const tablesRes = await client.query<{ table_name: string }>(
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
      ORDER BY table_name ASC`
  )
  const counts: Record<string, number> = {}
  for (const row of tablesRes.rows) {
    const tableName = row.table_name
    if (!/^[a-z0-9_]+$/i.test(tableName)) continue
    const countRes = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM "${tableName}"`
    )
    counts[tableName] = Number.parseInt(countRes.rows[0]?.cnt ?? "0", 10)
  }
  return counts
}

function runSeedSubprocess(migTestUrl: string): {
  status: number | null
  stdout: string
  stderr: string
} {
  const result = spawnSync(
    process.execPath,
    ["./node_modules/tsx/dist/cli.mjs", "./db/seed.ts"],
    {
      cwd: WEB_ROOT,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: migTestUrl,
        DATABASE_URL_POOLED: migTestUrl,
        DATABASE_URL_UNPOOLED: migTestUrl,
      },
    }
  )
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  }
}

describe("T-040: Isolated PostgreSQL Migrations, Idempotent Seed, Constraints & Audit Immutability", () => {
  let adminUrl = ""
  let migTestUrl = ""
  let migClient: pg.Client | null = null

  beforeAll(async () => {
    assertAuditSafeEnvironment()
    const baseUrl =
      process.env.DATABASE_URL_UNPOOLED?.trim() ||
      process.env.DATABASE_URL?.trim() ||
      "postgresql://postgres:auditpass@127.0.0.1:54329/alramlah_audit"

    adminUrl = buildDbUrlForDatabase(baseUrl, "postgres")
    migTestUrl = buildDbUrlForDatabase(baseUrl, MIGTEST_DB_NAME)

    // Never touch alramlah_audit — create dedicated isolated alramlah_audit_migtest
    const adminClient = new pg.Client({ connectionString: adminUrl })
    await adminClient.connect()
    try {
      await adminClient.query(
        `DROP DATABASE IF EXISTS "${MIGTEST_DB_NAME}" WITH (FORCE)`
      )
      await adminClient.query(`CREATE DATABASE "${MIGTEST_DB_NAME}"`)
    } finally {
      await adminClient.end()
    }
  }, 60_000)

  afterAll(async () => {
    if (migClient) {
      await migClient.end().catch(() => undefined)
      migClient = null
    }
    if (adminUrl) {
      const adminClient = new pg.Client({ connectionString: adminUrl })
      await adminClient.connect()
      try {
        await adminClient.query(
          `DROP DATABASE IF EXISTS "${MIGTEST_DB_NAME}" WITH (FORCE)`
        )
      } finally {
        await adminClient.end()
      }
    }
  }, 60_000)

  it(
    "applies all 22 Drizzle SQL migrations cleanly onto a blank database and creates exactly 48 schema tables (31 surviving V1 + 17 V2) with zero legacy V1 drops remaining",
    async () => {
      await runMigrations({ connectionString: migTestUrl, argv: [] })

      migClient = new pg.Client({ connectionString: migTestUrl })
      await migClient.connect()

      const tablesRes = await migClient.query<{ table_name: string }>(
        `SELECT table_name
           FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_type = 'BASE TABLE'
          ORDER BY table_name ASC`
      )
      const tableNames = tablesRes.rows.map((r) => r.table_name)
      expect(tableNames).toHaveLength(48)

      // Spec 0077 + Spec 0087 (Migration 0021): dropped social & legacy V1 tables MUST be absent
      for (const droppedTable of [
        "scheduled_post_targets",
        "scheduled_posts",
        "social_integrations",
        "group_packages",
        "group_departures",
        "vendor_catalog_rates",
        "visa_rates",
        "transport_rates",
      ]) {
        expect(tableNames).not.toContain(droppedTable)
      }

      const expectedAll48Tables = [
        "account",
        "agency_settings",
        "airlines",
        "application_documents",
        "application_hotel_stays",
        "application_payments",
        "application_transport_segments",
        "application_travellers",
        "applications",
        "audit_logs",
        "booking_fulfillment_lines",
        "contact_messages",
        "customer_quote_options",
        "customer_quotes",
        "customers",
        "departure_cities",
        "faqs",
        "flight_schedule_alerts",
        "generated_documents",
        "group_tickets",
        "hajj_packages",
        "hero_slides",
        "hotel_aliases",
        "hotel_rate_cards",
        "hotels",
        "live_gds_quotes",
        "rate_limit",
        "rate_limit_buckets",
        "session",
        "supplier_payment_allocations",
        "supplier_payments",
        "suppliers",
        "testimonials",
        "transport_rate_cards",
        "transport_sectors",
        "umrah_flight_groups",
        "umrah_package_options",
        "umrah_package_stay_legs",
        "user",
        "vehicle_aliases",
        "vehicles",
        "vendor_rate_limit_state",
        "vendor_sync_items",
        "vendor_sync_runs",
        "vendor_sync_settings",
        "verification",
        "visa_rate_cards",
        "ziyarat_places",
      ] as const
      expect(tableNames).toEqual([...expectedAll48Tables])

      // Verify Migration 0021 dropped the 11 flat legacy tariff columns from `hotels`
      const hotelColsRes = await migClient.query<{ column_name: string }>(
        `SELECT column_name
           FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'hotels'`
      )
      const hotelCols = hotelColsRes.rows.map((r) => r.column_name)
      for (const droppedHotelCol of [
        "breakfast_price_sar_per_pax",
        "lunch_price_sar_per_pax",
        "dinner_price_sar_per_pax",
        "full_board_price_sar_per_pax",
        "sharing_price_sar",
        "room_price_sar",
        "quad_price_sar",
        "triple_price_sar",
        "double_price_sar",
        "valid_from",
        "valid_until",
      ]) {
        expect(hotelCols).not.toContain(droppedHotelCol)
      }

      // Verify Migration 0021 dropped the 4 legacy V1 FKs and kept the 4 V2 FKs
      const fkColsRes = await migClient.query<{
        table_name: string
        column_name: string
      }>(
        `SELECT table_name, column_name
           FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name IN ('applications', 'vendor_sync_items')
            AND column_name = ANY($1::text[])`,
        [
          [
            "group_package_id",
            "group_departure_id",
            "flight_group_id",
            "package_option_id",
            "published_package_id",
            "published_departure_id",
            "published_flight_group_id",
            "published_option_id",
          ],
        ]
      )
      const foundFkCols = fkColsRes.rows.map(
        (r) => `${r.table_name}.${r.column_name}`
      )
      expect(foundFkCols).not.toContain("applications.group_package_id")
      expect(foundFkCols).not.toContain("applications.group_departure_id")
      expect(foundFkCols).not.toContain("vendor_sync_items.published_package_id")
      expect(foundFkCols).not.toContain("vendor_sync_items.published_departure_id")
      expect(foundFkCols).toContain("applications.flight_group_id")
      expect(foundFkCols).toContain("applications.package_option_id")
      expect(foundFkCols).toContain("vendor_sync_items.published_flight_group_id")
      expect(foundFkCols).toContain("vendor_sync_items.published_option_id")

      const expectedUniqueIndexes = [
        "uq_app_payments_non_voided_bank_ref",
        "uq_app_traveller_cat_ord",
        "uq_app_traveller_slot",
        "uq_app_travellers_passport_per_booking",
        "uq_group_tickets_supplier_ref",
        "uq_hotel_aliases_global_city_normalized",
        "uq_hotel_aliases_supplier_city_normalized",
        "uq_hotel_aliases_supplier_vendor_ref",
        "uq_hotels_city_canonical_key",
        "uq_hrc_supplier_natural_key",
        "uq_supplier_payments_non_voided_bank_ref",
        "uq_suppliers_vendor_adapter_non_manual",
        "uq_traveller_doc_type",
        "uq_trc_supplier_ref_vehicle",
        "uq_umrah_fg_supplier_ref",
        "uq_umrah_opt_supplier_ref",
        "uq_umrah_stay_leg_order",
        "uq_vendor_sync_supplier_ref",
        "uq_vrc_supplier_ref_band",
      ] as const
      const indexRes = await migClient.query<{ indexname: string }>(
        `SELECT indexname
           FROM pg_indexes
          WHERE schemaname = 'public'
            AND indexname = ANY($1::text[])`,
        [expectedUniqueIndexes]
      )
      const foundIndexes = indexRes.rows.map((r) => r.indexname)
      for (const expectedIndex of expectedUniqueIndexes) {
        expect(foundIndexes).toContain(expectedIndex)
      }

      // Spec 0077 (AC-1) + Spec 0087 (Migration 0021): confirm all 7 social enums + 2 obsolete V1 enums are dropped cleanly
      const droppedEnumsRes = await migClient.query<{ typname: string }>(
        `SELECT typname FROM pg_type WHERE typname = ANY($1::text[])`,
        [
          [
            "social_provider",
            "social_integration_status",
            "social_post_format",
            "scheduled_post_type",
            "scheduled_post_campaign_stage",
            "scheduled_post_status",
            "scheduled_post_target_status",
            "package_tier",
            "vendor_catalog_rate_kind",
          ],
        ]
      )
      expect(droppedEnumsRes.rows.map((r) => r.typname)).toEqual([])
    },
    60_000
  )

  it(
    "executes db/seed.ts twice back-to-back idempotently and preserves visa_rate_cards (30d PKR 42,500 / 90d PKR 68,000) + OD-10 Lahore HQ address",
    async () => {
      expect(migClient).not.toBeNull()
      const client = migClient!

      const firstRun = runSeedSubprocess(migTestUrl)
      expect(
        firstRun.status,
        `First seed failed:\n${firstRun.stderr}\n${firstRun.stdout}`
      ).toBe(0)
      const countsAfterFirst = await snapshotPublicTableCounts(client)

      const secondRun = runSeedSubprocess(migTestUrl)
      expect(
        secondRun.status,
        `Second seed failed:\n${secondRun.stderr}\n${secondRun.stdout}`
      ).toBe(0)
      const countsAfterSecond = await snapshotPublicTableCounts(client)

      expect(countsAfterSecond).toEqual(countsAfterFirst)
      expect(countsAfterSecond.user).toBeGreaterThanOrEqual(2)
      expect(countsAfterSecond.hotels).toBeGreaterThan(0)
      expect(countsAfterSecond.umrah_flight_groups).toBeGreaterThan(0)
      expect(countsAfterSecond.umrah_package_options).toBeGreaterThan(0)

      const visaRes = await client.query<{
        duration_band: string
        retail_standalone_pkr: string
      }>(
        `SELECT duration_band, retail_standalone_pkr::text
           FROM visa_rate_cards
          WHERE vendor_rate_ref IN ('direct:visa:short_term_30d', 'direct:visa:long_term_90d')
          ORDER BY duration_band ASC`
      )
      expect(visaRes.rowCount).toBe(2)
      const shortTermRow = visaRes.rows.find(
        (r) => r.duration_band === "short_term_30d"
      )
      const longTermRow = visaRes.rows.find(
        (r) => r.duration_band === "long_term_90d"
      )
      expect(Number(shortTermRow?.retail_standalone_pkr)).toBe(42500)
      expect(Number(longTermRow?.retail_standalone_pkr)).toBe(68000)

      const agencyRes = await client.query<{ office_address: string }>(
        `SELECT office_address FROM agency_settings WHERE id = 'default'`
      )
      expect(agencyRes.rows[0]?.office_address).toContain(
        "Askari 10, Airport Road, Lahore Cantt"
      )
    },
    420_000
  )

  it("enforces SQL CHECK constraints on negative money, umrah_flight_groups oversold seats, 0004 pilgrim document portal constraints, and blocks UPDATE/DELETE on audit_logs", async () => {
    expect(migClient).not.toBeNull()
    const client = migClient!

    // 1. Negative money CHECK constraint on visa_rate_cards
    await expect(
      client.query(
        `UPDATE visa_rate_cards
            SET retail_standalone_pkr = -100
          WHERE vendor_rate_ref = 'direct:visa:short_term_30d'`
      )
    ).rejects.toThrow(/chk_vrc_payables_and_typo_cap|violates check constraint/i)

    // 2. Seat capacity CHECK constraint (booked_seats <= total_seats) on umrah_flight_groups
    await expect(
      client.query(
        `UPDATE umrah_flight_groups SET booked_seats = total_seats + 1`
      )
    ).rejects.toThrow(
      /chk_umrah_fg_seats_and_stops|booked_seats|violates check constraint/i
    )

    // 2b. Verify all five 0004_pilgrim_document_portal CHECK constraints exist in pg_constraint
    const expectedPortalChecks = [
      "chk_app_traveller_slot_pos",
      "chk_app_traveller_override_reason",
      "chk_app_doc_size_bounds",
      "chk_app_doc_rejection_reason",
      "chk_app_doc_visa_photo_mime",
    ] as const

    const portalChecksRes = await client.query<{
      conname: string
      table_name: string
    }>(
      `SELECT c.conname, t.relname AS table_name
         FROM pg_constraint c
         JOIN pg_class t ON t.oid = c.conrelid
         JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND c.contype = 'c'
          AND c.conname = ANY($1::text[])`,
      [expectedPortalChecks]
    )
    const foundCheckNames = portalChecksRes.rows.map((r) => r.conname)
    for (const checkName of expectedPortalChecks) {
      expect(foundCheckNames).toContain(checkName)
    }

    // Exercise actual PostgreSQL rejection on 0004 CHECK constraints in the isolated migtest DB
    const probeAppRes = await client.query<{ id: string }>(
      `INSERT INTO applications (
         reference_number, source, preset_mode, customer_name, customer_phone,
         customer_whatsapp, customer_city, adults, children, infants,
         total_passport_count, bed_and_seat_count
       ) VALUES (
         'ART-MIGTEST-CHK04', 'custom_builder', 'visa_only', 'Migtest Pilgrim',
         '+923001112233', '+923001112233', 'Lahore', 1, 0, 0, 1, 1
       ) RETURNING id`
    )
    const probeAppId = probeAppRes.rows[0]?.id
    expect(probeAppId).toBeTruthy()

    const probeTravRes = await client.query<{ id: string }>(
      `INSERT INTO application_travellers (
         application_id, slot_index, category, category_ordinal
       ) VALUES ($1, 1, 'adult', 1) RETURNING id`,
      [probeAppId]
    )
    const probeTravId = probeTravRes.rows[0]?.id
    expect(probeTravId).toBeTruthy()

    await expect(
      client.query(
        `INSERT INTO application_travellers (
           application_id, slot_index, category, category_ordinal
         ) VALUES ($1, 0, 'adult', 2)`,
        [probeAppId]
      )
    ).rejects.toThrow(/chk_app_traveller_slot_pos|violates check constraint/i)

    await expect(
      client.query(
        `UPDATE application_travellers
            SET expiry_override_by_staff = true, expiry_override_reason = '   '
          WHERE id = $1`,
        [probeTravId]
      )
    ).rejects.toThrow(/chk_app_traveller_override_reason|violates check constraint/i)

    await expect(
      client.query(
        `INSERT INTO application_documents (
           application_id, traveller_id, doc_type, status, size_bytes
         ) VALUES ($1, $2, 'passport_bio_page', 'uploaded', 10485761)`,
        [probeAppId, probeTravId]
      )
    ).rejects.toThrow(/chk_app_doc_size_bounds|violates check constraint/i)

    await expect(
      client.query(
        `INSERT INTO application_documents (
           application_id, traveller_id, doc_type, status, rejection_reason
         ) VALUES ($1, $2, 'national_id', 'reupload_requested', '   ')`,
        [probeAppId, probeTravId]
      )
    ).rejects.toThrow(/chk_app_doc_rejection_reason|violates check constraint/i)

    await expect(
      client.query(
        `INSERT INTO application_documents (
           application_id, traveller_id, doc_type, status, mime_type
         ) VALUES ($1, $2, 'visa_photo', 'uploaded', 'application/pdf')`,
        [probeAppId, probeTravId]
      )
    ).rejects.toThrow(/chk_app_doc_visa_photo_mime|violates check constraint/i)

    await client.query(`DELETE FROM applications WHERE id = $1`, [probeAppId])

    // 2c. Spec 0030 (`0005`): hero_slides.video_url nullable column + chk_hero_slides_non_empty_video_url
    const heroColRes = await client.query<{
      column_name: string
      is_nullable: string
      data_type: string
    }>(
      `SELECT column_name, is_nullable, data_type
         FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'hero_slides'
          AND column_name IN ('image_url', 'video_url')`
    )
    const imageUrlCol = heroColRes.rows.find(
      (r) => r.column_name === "image_url"
    )
    const videoUrlCol = heroColRes.rows.find(
      (r) => r.column_name === "video_url"
    )
    expect(imageUrlCol?.is_nullable).toBe("NO")
    expect(videoUrlCol?.is_nullable).toBe("YES")
    expect(videoUrlCol?.data_type).toBe("text")

    await expect(
      client.query(
        `INSERT INTO hero_slides (title, subtitle, image_url, video_url, primary_cta_label, primary_cta_url)
         VALUES ('Blank Video Probe', 'Should fail check', 'https://images.unsplash.com/photo-1591604129939-f1efa4d9f7fa', '   ', 'Plan', '/#journey-builder')`
      )
    ).rejects.toThrow(
      /chk_hero_slides_non_empty_video_url|violates check constraint/i
    )

    // 3. Append-only audit_logs immutability trigger blocks UPDATE and DELETE
    const insertedAudit = await client.query<{ id: string }>(
      `INSERT INTO audit_logs (actor_role, action, entity_type, entity_id)
       VALUES ('super_admin', 'migration.test_probe', 'system', 'migtest-1')
       RETURNING id`
    )
    const auditId = insertedAudit.rows[0]?.id
    expect(auditId).toBeTruthy()

    await expect(
      client.query(`UPDATE audit_logs SET action = 'tampered' WHERE id = $1`, [
        auditId,
      ])
    ).rejects.toThrow(/immutable|append-only|cannot be modified|update/i)

    await expect(
      client.query(`DELETE FROM audit_logs WHERE id = $1`, [auditId])
    ).rejects.toThrow(/immutable|append-only|cannot be modified|delete/i)
  })
})
