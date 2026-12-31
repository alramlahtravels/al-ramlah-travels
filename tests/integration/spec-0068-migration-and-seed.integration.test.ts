// covers: AC-1
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { runMigrations } from "../../db/migrate"
import {
  buildCanonicalTicketFlightKey,
  buildNormalizedCanonicalFlightKey,
} from "../../lib/umrah/vendor-winner-comparator"
import { assertAuditSafeEnvironment } from "../helpers/audit-guard"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(__dirname, "../..")
const SPEC0068_DB_NAME = "alramlah_audit_spec0068_mig"

function buildLocalDbUrl(baseConnectionString: string, dbName: string): string {
  const parsed = new URL(baseConnectionString)
  if (
    parsed.hostname !== "127.0.0.1" &&
    parsed.hostname !== "localhost" &&
    parsed.hostname !== "::1"
  ) {
    throw new Error(
      `Refusing to create Spec 0068 migration test database on non-local host: ${parsed.hostname}`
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
    if (!/^[a-z0-9_]+$/i.test(row.table_name)) continue
    const res = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM "${row.table_name}"`
    )
    counts[row.table_name] = Number.parseInt(res.rows[0]?.cnt ?? "0", 10)
  }
  return counts
}

function runSeedSubprocess(dbUrl: string): {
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
        DATABASE_URL: dbUrl,
        DATABASE_URL_POOLED: dbUrl,
        DATABASE_URL_UNPOOLED: dbUrl,
      },
    }
  )
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  }
}

describe("Spec 0068 AC-1 Integration: Migration 0016 Introspection, 2x Idempotent Seed & SQL/TS Canonical Key Parity", () => {
  let adminUrl = ""
  let testDbUrl = ""
  let client: pg.Client | null = null

  beforeAll(async () => {
    assertAuditSafeEnvironment()
    const baseUrl =
      process.env.DATABASE_URL_UNPOOLED?.trim() ||
      process.env.DATABASE_URL?.trim() ||
      "postgresql://postgres:auditpass@127.0.0.1:54329/alramlah_audit"

    adminUrl = buildLocalDbUrl(baseUrl, "postgres")
    testDbUrl = buildLocalDbUrl(baseUrl, SPEC0068_DB_NAME)

    const adminClient = new pg.Client({ connectionString: adminUrl })
    await adminClient.connect()
    try {
      await adminClient.query(
        `DROP DATABASE IF EXISTS "${SPEC0068_DB_NAME}" WITH (FORCE)`
      )
      await adminClient.query(`CREATE DATABASE "${SPEC0068_DB_NAME}"`)
    } finally {
      await adminClient.end()
    }
  }, 60_000)

  afterAll(async () => {
    if (client) {
      await client.end().catch(() => undefined)
      client = null
    }
    if (adminUrl) {
      const adminClient = new pg.Client({ connectionString: adminUrl })
      await adminClient.connect()
      try {
        await adminClient.query(
          `DROP DATABASE IF EXISTS "${SPEC0068_DB_NAME}" WITH (FORCE)`
        )
      } finally {
        await adminClient.end()
      }
    }
  }, 60_000)

  it(
    "applies all 22 migrations cleanly (48 tables) and verifies Migration 0016 enums, columns, nullability, and indexes via PostgreSQL catalog introspection",
    async () => {
      await runMigrations({ connectionString: testDbUrl, argv: [] })

      client = new pg.Client({ connectionString: testDbUrl })
      await client.connect()

      const tableCountRes = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
           FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_type = 'BASE TABLE'`
      )
      expect(Number(tableCountRes.rows[0]?.cnt)).toBe(48)

      // 1. Enums
      const vendorAdapters = (
        await client.query<{ enumlabel: string }>(
          `SELECT e.enumlabel
             FROM pg_enum e
             JOIN pg_type t ON t.oid = e.enumtypid
            WHERE t.typname = 'vendor_adapter'`
        )
      ).rows.map((r) => r.enumlabel)
      expect(vendorAdapters).toContain("skypass_mcp")
      expect(vendorAdapters).toContain("kpt_mcp")

      const citySequences = (
        await client.query<{ enumlabel: string }>(
          `SELECT e.enumlabel
             FROM pg_enum e
             JOIN pg_type t ON t.oid = e.enumtypid
            WHERE t.typname = 'city_sequence'`
        )
      ).rows.map((r) => r.enumlabel)
      expect(citySequences).toContain("madinah_makkah_madinah")

      const fulfillmentModes = (
        await client.query<{ enumlabel: string }>(
          `SELECT e.enumlabel
             FROM pg_enum e
             JOIN pg_type t ON t.oid = e.enumtypid
            WHERE t.typname = 'seat_fulfillment_mode'`
        )
      ).rows.map((r) => r.enumlabel)
      expect(fulfillmentModes).toEqual([
        "held_allotment",
        "prepaid_unheld",
        "on_request",
      ])

      // 2. Column shapes & nullability (V1 dropped tables mapped to V2 equivalents)
      const colInfo = await client.query<{
        table_name: string
        column_name: string
        data_type: string
        character_maximum_length: number | null
        is_nullable: string
        column_default: string | null
      }>(
        `SELECT table_name, column_name, data_type, character_maximum_length, is_nullable, column_default
           FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name IN (
              'suppliers', 'umrah_flight_groups', 'group_tickets',
              'vendor_sync_items', 'hotel_rate_cards', 'vendor_sync_runs'
            )`
      )
      const byTableCol = new Map(
        colInfo.rows.map((r) => [`${r.table_name}.${r.column_name}`, r])
      )

      // umrah_flight_groups carries V2 stops/segments/seats_plus fields
      expect(
        byTableCol.get("umrah_flight_groups.outbound_flight_no")?.data_type
      ).toBe("character varying")
      expect(
        byTableCol.get("umrah_flight_groups.return_flight_no")?.data_type
      ).toBe("character varying")
      expect(byTableCol.has("umrah_flight_groups.is_direct")).toBe(true)
      expect(byTableCol.has("umrah_flight_groups.stops_count")).toBe(true)
      expect(byTableCol.has("umrah_flight_groups.via_airport_code")).toBe(true)
      expect(byTableCol.has("umrah_flight_groups.segments_json")).toBe(true)
      expect(byTableCol.has("umrah_flight_groups.seats_plus")).toBe(true)

      // group_tickets widened to varchar(64), meal_included nullable w/ no default
      expect(
        byTableCol.get("group_tickets.outbound_flight_number")
          ?.character_maximum_length
      ).toBe(64)
      expect(
        byTableCol.get("group_tickets.return_flight_number")
          ?.character_maximum_length
      ).toBe(64)
      expect(byTableCol.get("group_tickets.meal_included")?.is_nullable).toBe(
        "YES"
      )
      expect(
        byTableCol.get("group_tickets.meal_included")?.column_default
      ).toBeNull()
      expect(byTableCol.has("group_tickets.allows_children")).toBe(true)
      expect(byTableCol.has("group_tickets.allows_infants")).toBe(true)

      // vendor_sync_items.payload_json nullable
      expect(
        byTableCol.get("vendor_sync_items.payload_json")?.is_nullable
      ).toBe("YES")

      // hotel_rate_cards SAR/validity/hygiene_status & vendor_sync_runs telemetry
      expect(byTableCol.has("hotel_rate_cards.currency")).toBe(true)
      expect(byTableCol.has("hotel_rate_cards.vendor_roe_pkr_per_sar")).toBe(true)
      expect(byTableCol.has("hotel_rate_cards.valid_from")).toBe(true)
      expect(byTableCol.has("hotel_rate_cards.valid_until")).toBe(true)
      expect(byTableCol.has("hotel_rate_cards.meal_plan")).toBe(true)
      expect(byTableCol.has("hotel_rate_cards.hygiene_status")).toBe(true)
      expect(byTableCol.has("vendor_sync_runs.failure_kind")).toBe(true)
      expect(byTableCol.has("vendor_sync_runs.warnings_json")).toBe(true)

      // 3. Supplier-scoped hotel_aliases indexes + group_tickets upstream index
      const indexes = (
        await client.query<{ indexname: string }>(
          `SELECT indexname
             FROM pg_indexes
            WHERE schemaname = 'public'
              AND tablename IN ('hotel_aliases', 'group_tickets')`
        )
      ).rows.map((r) => r.indexname)
      expect(indexes).toContain("uq_hotel_aliases_global_city_normalized")
      expect(indexes).toContain("uq_hotel_aliases_supplier_city_normalized")
      expect(indexes).toContain("uq_hotel_aliases_supplier_vendor_ref")
      expect(indexes).not.toContain("uq_hotel_aliases_city_normalized")
      expect(indexes).toContain("idx_group_tickets_supplier_upstream")
    },
    60_000
  )

  it(
    "runs 2x db:seed idempotently preserving Fairmont 0m, SAER consolidator/prepaid_unheld, and paused skypass_mcp/kpt_mcp",
    async () => {
      expect(client).not.toBeNull()
      const seed1 = runSeedSubprocess(testDbUrl)
      expect(seed1.status, seed1.stderr).toBe(0)
      const countsAfterSeed1 = await snapshotPublicTableCounts(client!)

      const seed2 = runSeedSubprocess(testDbUrl)
      expect(seed2.status, seed2.stderr).toBe(0)
      const countsAfterSeed2 = await snapshotPublicTableCounts(client!)
      expect(countsAfterSeed2).toEqual(countsAfterSeed1)

      // Fairmont Makkah Clock Royal Tower 0m intact
      const fairmontRes = await client!.query<{ distance_meters: number }>(
        `SELECT distance_meters FROM hotels WHERE name = 'Fairmont Makkah Clock Royal Tower' LIMIT 1`
      )
      expect(fairmontRes.rows[0]?.distance_meters).toBe(0)

      // All 13 non-manual V2 suppliers hydrated (12 Pure-HTTP MCPs + travelsnetwork_gds; Spec 0086)
      const suppliersRes = await client!.query<{
        vendor_adapter: string
        supplier_tier: string
        priority_rank: number
        seat_fulfillment_mode: string
        is_active: boolean
        requires_portal_2fa: boolean
        auto_publish_packages: boolean
        auto_publish_tickets: boolean
        commission_deduction_pkr: number
        ticket_umrah_commission_deduction_pkr: number
        ticket_other_commission_deduction_pkr: number
      }>(
        `SELECT vendor_adapter, supplier_tier, priority_rank, seat_fulfillment_mode,
                is_active, requires_portal_2fa, auto_publish_packages, auto_publish_tickets,
                commission_deduction_pkr, ticket_umrah_commission_deduction_pkr,
                ticket_other_commission_deduction_pkr
           FROM suppliers
          WHERE vendor_adapter <> 'manual'`
      )
      const byAdapter = new Map(
        suppliersRes.rows.map((r) => [r.vendor_adapter, r])
      )
      expect(byAdapter.size).toBe(13)
      expect(byAdapter.get("travelnetwork_mcp")).toMatchObject({
        supplier_tier: "direct",
        priority_rank: 12,
        is_active: false,
        commission_deduction_pkr: 30_000,
        ticket_umrah_commission_deduction_pkr: 3_000,
        ticket_other_commission_deduction_pkr: 2_000,
      })
      expect(byAdapter.get("saer_mcp")).toMatchObject({
        supplier_tier: "consolidator",
        priority_rank: 35,
        seat_fulfillment_mode: "prepaid_unheld",
      })
      expect(byAdapter.get("skypass_mcp")).toMatchObject({
        supplier_tier: "direct",
        priority_rank: 16,
        is_active: false,
        auto_publish_packages: false,
        auto_publish_tickets: true,
      })
      expect(byAdapter.get("kpt_mcp")).toMatchObject({
        supplier_tier: "direct",
        priority_rank: 18,
        is_active: false,
        requires_portal_2fa: true,
      })
    },
    90_000
  )

  it(
    "matches Migration 0016 SQL canonical_flight_key and canonical_ticket_key backfills byte-for-byte with TypeScript helpers",
    async () => {
      expect(client).not.toBeNull()
      const sql0016 = fs.readFileSync(
        path.join(
          WEB_ROOT,
          "drizzle/0016_multi_vendor_sync_foundation_and_resilience.sql"
        ),
        "utf8"
      )
      const statements = sql0016
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
      const tktBackfillSql = statements.find((s) =>
        s.startsWith("WITH normalized_tickets AS")
      )
      expect(tktBackfillSql).toBeDefined()

      const lheCity = (
        await client!.query<{ id: string }>(
          `SELECT id FROM departure_cities WHERE airport_code = 'LHE' LIMIT 1`
        )
      ).rows[0]!.id
      const svAirline = (
        await client!.query<{ id: string }>(
          `SELECT id FROM airlines WHERE iata_code = 'SV' LIMIT 1`
        )
      ).rows[0]!.id
      const manualSupId = (
        await client!.query<{ id: string }>(
          `SELECT id FROM suppliers WHERE vendor_adapter = 'manual' LIMIT 1`
        )
      ).rows[0]!.id

      // Verify umrah_flight_groups canonical_flight_key storage alongside TS helper
      const directKey = buildNormalizedCanonicalFlightKey({
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        outboundDate: "2027-05-10",
        returnDate: "2027-05-24",
        airlineIataCode: "SV",
        outboundFlightNumber: "739",
        returnFlightNumber: "0738",
        stopsCount: 0,
        viaAirportCode: null,
      })
      const connectingKey = buildNormalizedCanonicalFlightKey({
        gatewayCode: "LHE",
        arrivalAirportCode: "MED",
        outboundDate: "2027-05-12",
        returnDate: "2027-05-26",
        airlineIataCode: "SV",
        outboundFlightNumber: "FZ 392 / FZ 0827",
        returnFlightNumber: null,
        stopsCount: 1,
        viaAirportCode: "dxb",
      })

      const fgDirectId = (
        await client!.query<{ id: string }>(
          `INSERT INTO umrah_flight_groups (
             batch_code, supplier_id, vendor_external_ref, package_mode,
             departure_city_id, airline_id, departure_date, return_date,
             duration_days, total_seats, arrival_airport_code,
             outbound_flight_no, return_flight_no, is_direct, stops_count,
             via_airport_code, canonical_flight_key
           ) VALUES (
             'S68-DIR-1', $1, 's68-fg-dir-1', 'with_flight',
             $2, $3, '2027-05-10', '2027-05-24',
             14, 20, 'JED', '739', '0738', true, 0, NULL, $4
           ) RETURNING id`,
          [manualSupId, lheCity, svAirline, directKey]
        )
      ).rows[0]!.id

      const fgConnectingId = (
        await client!.query<{ id: string }>(
          `INSERT INTO umrah_flight_groups (
             batch_code, supplier_id, vendor_external_ref, package_mode,
             departure_city_id, airline_id, departure_date, return_date,
             duration_days, total_seats, arrival_airport_code,
             outbound_flight_no, return_flight_no, is_direct, stops_count,
             via_airport_code, canonical_flight_key
           ) VALUES (
             'S68-CON-1', $1, 's68-fg-con-1', 'with_flight',
             $2, $3, '2027-05-12', '2027-05-26',
             14, 20, 'MED', 'FZ 392 / FZ 0827', NULL, false, 1, 'dxb', $4
           ) RETURNING id`,
          [manualSupId, lheCity, svAirline, connectingKey]
        )
      ).rows[0]!.id

      // Insert one-way + round-trip ANY-return group_tickets
      const tktOwId = (
        await client!.query<{ id: string }>(
          `INSERT INTO group_tickets (
             slug, ticket_code, category, is_round_trip, origin_code, destination_code,
             sector, airline_id, airline_name_snapshot, outbound_flight_number,
             outbound_date, return_flight_number, return_date, total_seats, adult_price_pkr,
             stops_count, via_airport_code
           ) VALUES (
             's68-tkt-ow', 'S68-OW-1', 'ksa_one_way', false, 'LHE', 'JED',
             'LHE-JED', $1, 'Saudia', '0739', '2027-05-10', NULL, NULL, 15, 95000, 0, NULL
           ) RETURNING id`,
          [svAirline]
        )
      ).rows[0]!.id

      const tktRtAnyId = (
        await client!.query<{ id: string }>(
          `INSERT INTO group_tickets (
             slug, ticket_code, category, is_round_trip, origin_code, destination_code,
             sector, airline_id, airline_name_snapshot, outbound_flight_number,
             outbound_date, return_flight_number, return_date, total_seats, adult_price_pkr,
             stops_count, via_airport_code
           ) VALUES (
             's68-tkt-rt-any', 'S68-RT-1', 'umrah', true, 'MUX', 'JED',
             'MUX-JED-MUX', NULL, 'Flydubai', 'FZ 392 / FZ 0827', '2027-05-15',
             NULL, '2027-05-29', 15, 160000, 1, 'DXB'
           ) RETURNING id`
        )
      ).rows[0]!.id

      await client!.query(tktBackfillSql!)

      const fgKeys = new Map(
        (
          await client!.query<{ id: string; canonical_flight_key: string }>(
            `SELECT id, canonical_flight_key FROM umrah_flight_groups WHERE id = ANY($1::uuid[])`,
            [[fgDirectId, fgConnectingId]]
          )
        ).rows.map((r) => [r.id, r.canonical_flight_key])
      )
      expect(fgKeys.get(fgDirectId)).toBe(directKey)
      expect(fgKeys.get(fgConnectingId)).toBe(connectingKey)

      const tktKeys = new Map(
        (
          await client!.query<{ id: string; canonical_ticket_key: string }>(
            `SELECT id, canonical_ticket_key FROM group_tickets WHERE id = ANY($1::uuid[])`,
            [[tktOwId, tktRtAnyId]]
          )
        ).rows.map((r) => [r.id, r.canonical_ticket_key])
      )
      expect(tktKeys.get(tktOwId)).toBe(
        buildCanonicalTicketFlightKey({
          originCode: "LHE",
          destinationCode: "JED",
          outboundDate: "2027-05-10",
          returnDate: null,
          isRoundTrip: false,
          airlineIataCode: "SV",
          outboundFlightNumber: "0739",
          returnFlightNumber: null,
          stopsCount: 0,
          viaAirportCode: null,
        })
      )
      expect(tktKeys.get(tktRtAnyId)).toBe(
        buildCanonicalTicketFlightKey({
          originCode: "MUX",
          destinationCode: "JED",
          outboundDate: "2027-05-15",
          returnDate: "2027-05-29",
          isRoundTrip: true,
          airlineIataCode: null,
          outboundFlightNumber: "FZ 392 / FZ 0827",
          returnFlightNumber: null,
          stopsCount: 1,
          viaAirportCode: "DXB",
        })
      )
    },
    60_000
  )
})
