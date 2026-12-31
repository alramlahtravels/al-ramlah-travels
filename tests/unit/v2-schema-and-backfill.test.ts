// covers: AC-1, AC-2, AC-3, AC-4
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { getTableName, isTable } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import {
  DIRECT_ADHOC_SUPPLIER_SLUG,
  buildBackfillFulfillmentLine,
  buildBackfillHotelRateCards,
  buildBackfillTransportRateCard,
  buildBackfillVisaRateCard,
  buildCustomerRecordFromLead,
  buildV2CandidateSupplierSeeds,
} from "../../db/backfill-v2"
import {
  V2_SEED_BANK_REF,
  V2_SEED_SHARE_TOKEN_ACTIVE,
  buildV2SupplierSeedRows,
  seedV2PlatformData,
} from "../../db/seed-v2"
import * as schema from "../../db/schema"
import { ALL_V2_VENDOR_ADAPTERS } from "../../lib/v2-engine/vendor-policy"
import {
  parseAirlineValidationFlagsJsonb,
  parseD17RatePolicyJsonb,
  parseGdsBaggageJsonb,
  parseGdsFareRulesJsonb,
  parseNumberArrayJsonb,
  parseOwnFlightJsonb,
  parsePaymentScheduleJsonb,
  parsePrivateRoomAllocationJsonb,
  parseQuoteOptionImmutableSnapshotJsonb,
  parseRoomMixJsonb,
  parseScheduleSnapshotJsonb,
  parseSupplyRoleByVerticalJsonb,
} from "../../db/schema/jsonb-parsers"
import {
  UnsafeScriptTargetError,
  assertSafeScriptTarget,
} from "../../scripts/_guard"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")
const MIGRATION_0019_PATH = path.join(
  WEB_ROOT,
  "drizzle",
  "0019_v2_additive_schema_foundation.sql"
)
const MIGRATION_0020_PATH = path.join(
  WEB_ROOT,
  "drizzle",
  "0020_v2_booking_and_sync_fks.sql"
)
const MIGRATION_0021_PATH = path.join(
  WEB_ROOT,
  "drizzle",
  "0021_v2_drop_legacy_v1_tables.sql"
)
const SNAPSHOT_0018_PATH = path.join(
  WEB_ROOT,
  "drizzle",
  "meta",
  "0018_snapshot.json"
)
const SNAPSHOT_0019_PATH = path.join(
  WEB_ROOT,
  "drizzle",
  "meta",
  "0019_snapshot.json"
)
const SNAPSHOT_0020_PATH = path.join(
  WEB_ROOT,
  "drizzle",
  "meta",
  "0020_snapshot.json"
)
const SNAPSHOT_0021_PATH = path.join(
  WEB_ROOT,
  "drizzle",
  "meta",
  "0021_snapshot.json"
)
const JOURNAL_PATH = path.join(WEB_ROOT, "drizzle", "meta", "_journal.json")

const EXPECTED_NEW_V2_TABLES = [
  "vendor_rate_limit_state",
  "hotel_rate_cards",
  "visa_rate_cards",
  "transport_rate_cards",
  "vehicle_aliases",
  "umrah_flight_groups",
  "umrah_package_options",
  "umrah_package_stay_legs",
  "customers",
  "customer_quotes",
  "customer_quote_options",
  "live_gds_quotes",
  "generated_documents",
  "booking_fulfillment_lines",
  "supplier_payments",
  "supplier_payment_allocations",
  "flight_schedule_alerts",
] as const

const DROPPED_LEGACY_V1_TABLES = [
  "group_packages",
  "group_departures",
  "vendor_catalog_rates",
  "visa_rates",
  "transport_rates",
] as const

describe("Spec 0078 / 0087 — V2 Target 48-Table Schema, Migrations 0019–0021 & Backfill", () => {
  // covers: AC-1
  it("exports exactly 48 Drizzle tables cleanly with zero circular TDZ errors, zero dropped V1 tables/enums, and expanded shared enums", () => {
    const exportedTables = new Set<string>()
    for (const value of Object.values(schema)) {
      if (isTable(value)) {
        exportedTables.add(getTableName(value))
      }
    }

    expect(exportedTables.size).toBe(48)
    for (const tbl of EXPECTED_NEW_V2_TABLES) {
      expect(exportedTables.has(tbl), `Missing V2 table "${tbl}"`).toBe(true)
    }
    for (const legacy of DROPPED_LEGACY_V1_TABLES) {
      expect(
        exportedTables.has(legacy),
        `Migration 0021 must drop legacy table "${legacy}"`
      ).toBe(false)
    }
    expect("packageTierEnum" in schema).toBe(false)
    expect("vendorCatalogRateKindEnum" in schema).toBe(false)
    for (const droppedHotelCol of [
      "sharingPriceSar",
      "roomPriceSar",
      "quadPriceSar",
      "triplePriceSar",
      "doublePriceSar",
      "breakfastPriceSarPerPax",
      "lunchPriceSarPerPax",
      "dinnerPriceSarPerPax",
      "fullBoardPriceSarPerPax",
      "validFrom",
      "validUntil",
    ]) {
      expect(droppedHotelCol in schema.hotels).toBe(false)
    }

    expect(schema.vendorAdapterEnum.enumValues).toHaveLength(14)
    expect(schema.vendorAdapterEnum.enumValues).toEqual(
      expect.arrayContaining([
        "manual",
        "travelsnetwork_gds",
        "alhaider_mcp",
        "alsaboor_mcp",
        "mct_mcp",
        "amaarshoaib_mcp",
      ])
    )
    expect(schema.cabinClassEnum.enumValues).toEqual([
      "economy",
      "premium_economy",
      "business",
      "first",
    ])
    expect(schema.inventoryClosedReasonEnum.enumValues).toContain("quarantined")
  })

  // covers: AC-1, AC-2, AC-4
  it("validates Migration 0019 SQL is 100% additive, chains cleanly from 0018, and enforces all D-20 / RT / SAER-WIN constraints", () => {
    const sqlText = fs.readFileSync(MIGRATION_0019_PATH, "utf8")

    // Zero destructive drops
    expect(sqlText).not.toMatch(/\bDROP\s+(TABLE|COLUMN|TYPE|CONSTRAINT)\b/i)

    // All 17 CREATE TABLE statements
    for (const tbl of EXPECTED_NEW_V2_TABLES) {
      expect(sqlText).toContain(`CREATE TABLE "${tbl}"`)
    }

    // Expanded enum ALTER TYPE statements
    const newEnumLiterals = [
      "quarantined",
      "premium_economy",
      "first",
      "travelsnetwork_gds",
      "alhaider_mcp",
      "alsaboor_mcp",
      "mct_mcp",
      "amaarshoaib_mcp",
    ] as const
    for (const lit of newEnumLiterals) {
      expect(sqlText).toContain(`ADD VALUE '${lit}'`)
    }

    // Confirm no newly added enum literal from ALTER TYPE is referenced in DEFAULT / CHECK / WHERE
    for (const lit of [
      "travelsnetwork_gds",
      "alhaider_mcp",
      "alsaboor_mcp",
      "mct_mcp",
      "amaarshoaib_mcp",
      "premium_economy",
      "first",
    ] as const) {
      expect(sqlText).not.toMatch(new RegExp(`DEFAULT\\s+'${lit}'`, "i"))
      expect(sqlText).not.toMatch(new RegExp(`CHECK\\s*\\([^;]*'${lit}'`, "i"))
      expect(sqlText).not.toMatch(new RegExp(`WHERE\\s+[^;]*'${lit}'`, "i"))
    }
    expect(sqlText).not.toMatch(/DEFAULT\s+'quarantined'/i)

    // D-20 fail-closed default & RT-08 seo_indexable default false
    expect(sqlText).toMatch(/"includes_ziyarat"\s+boolean\s+DEFAULT\s+false\s+NOT\s+NULL/i)
    expect(sqlText).toMatch(/"seo_indexable"\s+boolean\s+DEFAULT\s+false\s+NOT\s+NULL/i)

    // Key structural CHECK constraints
    expect(sqlText).toContain("chk_hrc_rt01_hotel_or_pool")
    expect(sqlText).toContain('"property_guarantee" = \'exact\' AND "hotel_rate_cards"."hotel_id" IS NOT NULL')
    expect(sqlText).toContain('"property_guarantee" = \'or_similar_pool\' AND "hotel_rate_cards"."pool_label" IS NOT NULL')
    expect(sqlText).toContain("chk_umrah_opt_net_min_5000")
    expect(sqlText).toContain("chk_umrah_opt_retail_min_5000")
    expect(sqlText).toContain(">= 5000")
    expect(sqlText).toContain("chk_group_tickets_oneway_no_return")
    expect(sqlText).toContain("chk_group_tickets_child_lte_adult")
    expect(sqlText).toContain('"child_price_pkr" <= "group_tickets"."adult_price_pkr"')
    expect(sqlText).toContain("chk_vrc_payables_and_typo_cap")
    expect(sqlText).toContain("<= 200000")
    expect(sqlText).toContain("<= 2500")
    expect(sqlText).toContain("chk_umrah_stay_leg_bounds")
    expect(sqlText).toContain('"distance_meters_snapshot" > 0')
    expect(sqlText).toContain("chk_fsa_flight_target_present")

    // All 5 high-throughput partial B-tree indexes
    for (const idx of [
      "idx_fg_live_search",
      "idx_opt_live_sort",
      "idx_legs_hotel_city",
      "idx_hrc_lookup",
      "idx_bfl_hold_expiry",
    ] as const) {
      expect(sqlText).toContain(`CREATE INDEX "${idx}"`)
    }

    // Both SAER-WIN-07 partial unique bank_reference indexes
    expect(sqlText).toContain(
      'CREATE UNIQUE INDEX "uq_app_payments_non_voided_bank_ref"'
    )
    expect(sqlText).toContain(
      'CREATE UNIQUE INDEX "uq_supplier_payments_non_voided_bank_ref"'
    )

    // Snapshot & journal chaining (0018 -> 0019)
    const snap18 = JSON.parse(fs.readFileSync(SNAPSHOT_0018_PATH, "utf8")) as {
      id: string
    }
    const snap19 = JSON.parse(fs.readFileSync(SNAPSHOT_0019_PATH, "utf8")) as {
      id: string
      prevId: string
      tables: Record<string, unknown>
    }
    const journal = JSON.parse(fs.readFileSync(JOURNAL_PATH, "utf8")) as {
      entries: Array<{ idx: number; tag: string }>
    }

    expect(snap19.prevId).toBe(snap18.id)
    expect(Object.keys(snap19.tables)).toHaveLength(53)
    const entry19 = journal.entries.find((e) => e.idx === 19)
    expect(entry19?.tag).toBe("0019_v2_additive_schema_foundation")
    const entry20 = journal.entries.find((e) => e.idx === 20)
    expect(entry20?.tag).toBe("0020_v2_booking_and_sync_fks")
    const lastEntry = journal.entries.at(-1)
    expect(lastEntry?.idx).toBe(21)
    expect(lastEntry?.tag).toBe("0021_v2_drop_legacy_v1_tables")
  })

  // covers: AC-1
  it("parses valid V2 JSONB payloads and safely falls back on malformed inputs", () => {
    expect(
      parsePrivateRoomAllocationJsonb({ double: 1, triple: 2, quad: 0, quint: 1 })
    ).toEqual({ double: 1, triple: 2, quad: 0, quint: 1 })
    expect(
      parsePrivateRoomAllocationJsonb({ double: 1, triple: 0, quad: 1 })
    ).toEqual({ double: 1, triple: 0, quad: 1 })
    expect(parsePrivateRoomAllocationJsonb("broken")).toEqual({
      double: 0,
      triple: 0,
      quad: 0,
    })

    expect(
      parseSupplyRoleByVerticalJsonb({
        packages_with_flight: "direct",
        live_gds: "consolidator",
      })?.packages_with_flight
    ).toBe("direct")
    expect(parseSupplyRoleByVerticalJsonb([])).toBeNull()

    expect(
      parseD17RatePolicyJsonb({
        enabledVerticals: ["packages"],
        minDelayMs: 8000,
        maxDelayMs: 15000,
        maxCallsPerHour: 15,
        cadenceMinutes: 45,
        dailyOnly: false,
        skipMinutesOfHour: [59, 0, 1, 2, 3],
      })?.skipMinutesOfHour
    ).toEqual([59, 0, 1, 2, 3])
    expect(parseD17RatePolicyJsonb({ maxCallsPerHour: -5 })).toBeNull()

    expect(
      parseAirlineValidationFlagsJsonb({ passportRequired: true })
        ?.passportRequired
    ).toBe(true)
    expect(parseAirlineValidationFlagsJsonb(null)).toBeNull()

    expect(
      parseRoomMixJsonb([
        { roomTier: "triple", paxCount: 3, unitRetailPkr: 245000 },
        { bad: true },
      ])
    ).toEqual([{ roomTier: "triple", paxCount: 3, unitRetailPkr: 245000 }])
    expect(parseRoomMixJsonb({})).toEqual([])

    expect(
      parsePaymentScheduleJsonb([
        { label: "Deposit", amountPkr: 50000, dueDate: "2027-01-15" },
        { label: "Bad Date", amountPkr: 50000, dueDate: "15-01-2027" },
      ])
    ).toEqual([{ label: "Deposit", amountPkr: 50000, dueDate: "2027-01-15" }])

    expect(
      parseOwnFlightJsonb({ airline: "Saudia", pnr: "ABC123" })?.pnr
    ).toBe("ABC123")
    expect(parseOwnFlightJsonb({ pnr: "NO_AIRLINE" })).toBeNull()

    expect(
      parseGdsBaggageJsonb({ outbound: "23kg x 2", handCarryKg: 7 })?.handCarryKg
    ).toBe(7)
    expect(parseGdsBaggageJsonb("bad")).toBeNull()

    expect(
      parseGdsFareRulesJsonb({ refundable: true, changePenaltyPkr: 15000 })
        ?.refundable
    ).toBe(true)
    expect(parseGdsFareRulesJsonb(42)).toBeNull()

    expect(
      parseQuoteOptionImmutableSnapshotJsonb({
        schemaVersion: 1,
        capturedAtIso: "2026-12-30T00:00:00Z",
        sourceKind: "umrah_package",
        stays: [],
      })?.sourceKind
    ).toBe("umrah_package")
    expect(
      parseQuoteOptionImmutableSnapshotJsonb({ schemaVersion: 2 })
    ).toBeNull()

    expect(
      parseScheduleSnapshotJsonb({ outboundFlightNumber: "SV739" })
        ?.outboundFlightNumber
    ).toBe("SV739")
    expect(parseScheduleSnapshotJsonb([])).toBeNull()

    expect(parseNumberArrayJsonb([100, 200, 300])).toEqual([100, 200, 300])
    expect(parseNumberArrayJsonb(["bad"])).toEqual([])
  })

  // covers: AC-3
  it("builds deterministic, idempotent backfill records and blocks remote Neon/Aiven hosts without --confirm-env", () => {
    const seeds = buildV2CandidateSupplierSeeds()
    expect(seeds).toHaveLength(6)
    const direct = seeds.find((s) => s.slug === DIRECT_ADHOC_SUPPLIER_SLUG)
    expect(direct?.vendorAdapter).toBe("manual")
    expect(direct?.isActive).toBe(true)

    const inactiveAdapters = seeds
      .filter((s) => s.slug !== DIRECT_ADHOC_SUPPLIER_SLUG)
      .map((s) => ({ adapter: s.vendorAdapter, isActive: s.isActive }))
    expect(inactiveAdapters).toEqual([
      { adapter: "travelsnetwork_gds", isActive: false },
      { adapter: "alhaider_mcp", isActive: false },
      { adapter: "alsaboor_mcp", isActive: false },
      { adapter: "mct_mcp", isActive: false },
      { adapter: "amaarshoaib_mcp", isActive: false },
    ])

    // Customer normalization & deterministic code idempotency
    const c1 = buildCustomerRecordFromLead({
      fullName: "Ahmad Raza",
      phone: "0327-4029701",
      whatsapp: "0327 4029701",
      city: "Lahore",
    })
    const c2 = buildCustomerRecordFromLead({
      fullName: "Ahmad Raza",
      phone: "+92 327 4029701",
      city: "Lahore",
    })
    expect(c1?.phoneE164).toBe("+923274029701")
    expect(c1?.customerCode).toBe(c2?.customerCode)
    expect(
      buildCustomerRecordFromLead({ fullName: "Invalid", phone: "-------" })
    ).toBeNull()

    // Visa card typo cap quarantine
    const activeVisa = buildBackfillVisaRateCard("sup-1", {
      tier: "short_term",
      pricePkr: 48000,
      priceSar: 470,
    })
    expect(activeVisa.hygieneStatus).toBe("active")
    expect(activeVisa.durationBand).toBe("short_term_30d")

    const typoVisa = buildBackfillVisaRateCard("sup-1", {
      tier: "long_term",
      pricePkr: 450000,
      priceSar: 500,
    })
    expect(typoVisa.hygieneStatus).toBe("quarantined")

    // Transport card skips non-positive tariffs
    expect(
      buildBackfillTransportRateCard("sup-1", {
        sectorId: "sec-1",
        vehicleId: "veh-1",
        rateSar: 0,
        ratePkrOverride: null,
      })
    ).toBeNull()
    expect(
      buildBackfillTransportRateCard("sup-1", {
        sectorId: "sec-1",
        vehicleId: "veh-1",
        rateSar: 250,
        ratePkrOverride: null,
        routeLabel: "JED Airport -> Makkah Hotel",
      })?.currency
    ).toBe("SAR")

    // Hotel cards emit only non-zero SAR columns under exact guarantee
    const hotelCards = buildBackfillHotelRateCards("sup-1", {
      id: "hotel-1",
      city: "makkah",
      name: "Swissotel Makkah",
      sharingPriceSar: 0,
      roomPriceSar: 0,
      quadPriceSar: 600,
      triplePriceSar: 0,
      doublePriceSar: 450,
    })
    expect(hotelCards).toHaveLength(2)
    expect(hotelCards.every((c) => c.propertyGuarantee === "exact")).toBe(true)
    expect(hotelCards.every((c) => c.taxMode === "inclusive")).toBe(true)

    // Fulfillment line mapping
    expect(
      buildBackfillFulfillmentLine(
        {
          id: "app-0",
          referenceNumber: "ART-000",
          source: "custom_builder",
          status: "pending_quote",
          supplierId: null,
          supplierPnr: null,
          vendorExternalRefSnapshot: null,
          supplierNetCostPkr: 0,
        },
        "sup-direct"
      )
    ).toBeNull()
    const line = buildBackfillFulfillmentLine(
      {
        id: "app-1",
        referenceNumber: "ART-101",
        source: "group_ticket",
        status: "approved",
        supplierId: "sup-saer",
        supplierPnr: "XYZ999",
        vendorExternalRefSnapshot: null,
        supplierNetCostPkr: 145000,
      },
      "sup-direct"
    )
    expect(line?.lineKind).toBe("flight_group")
    expect(line?.supplierId).toBe("sup-saer")
    expect(line?.supplierBookingRef).toBe("XYZ999")

    // CONST-SEC-08 script guard blocks Neon and Aiven hosts without --confirm-env
    expect(() =>
      assertSafeScriptTarget(
        "postgresql://user:pass@ep-cool-pooler.us-east-1.aws.neon.tech/neondb",
        []
      )
    ).toThrow(UnsafeScriptTargetError)
    expect(() =>
      assertSafeScriptTarget(
        "postgresql://user:pass@pg-prod.aivencloud.com:12345/defaultdb",
        []
      )
    ).toThrow(UnsafeScriptTargetError)
    expect(
      assertSafeScriptTarget(
        "postgresql://postgres:auditpass@127.0.0.1:54329/alramlah_audit",
        []
      ).isLocal
    ).toBe(true)
  })
})

describe("Spec 0086 — Migration 0020 V2 Booking/Sync FKs & Idempotent V2 Seed", () => {
  // covers: AC-1
  it("exposes additive V2 FKs on applications and vendorSyncItems and chains Migration 0020 cleanly", () => {
    expect(schema.applications.flightGroupId.name).toBe("flight_group_id")
    expect(schema.applications.packageOptionId.name).toBe("package_option_id")
    expect(schema.vendorSyncItems.publishedFlightGroupId.name).toBe(
      "published_flight_group_id"
    )
    expect(schema.vendorSyncItems.publishedOptionId.name).toBe(
      "published_option_id"
    )

    const sqlText = fs.readFileSync(MIGRATION_0020_PATH, "utf8")
    expect(sqlText).not.toMatch(/\bDROP\s+(TABLE|COLUMN|TYPE|CONSTRAINT)\b/i)
    expect(sqlText).toContain(
      'ALTER TABLE "applications" ADD COLUMN "flight_group_id" uuid;'
    )
    expect(sqlText).toContain(
      'ALTER TABLE "applications" ADD COLUMN "package_option_id" uuid;'
    )
    expect(sqlText).toContain(
      'ALTER TABLE "vendor_sync_items" ADD COLUMN "published_flight_group_id" uuid;'
    )
    expect(sqlText).toContain(
      'ALTER TABLE "vendor_sync_items" ADD COLUMN "published_option_id" uuid;'
    )
    expect(sqlText).toContain(
      'REFERENCES "public"."umrah_flight_groups"("id") ON DELETE restrict'
    )
    expect(sqlText).toContain(
      'REFERENCES "public"."umrah_package_options"("id") ON DELETE restrict'
    )
    expect(sqlText).toContain(
      'REFERENCES "public"."umrah_flight_groups"("id") ON DELETE set null'
    )
    expect(sqlText).toContain(
      'REFERENCES "public"."umrah_package_options"("id") ON DELETE set null'
    )
    for (const idx of [
      "idx_app_flight_group",
      "idx_app_package_option",
      "idx_vsi_published_flight_group",
      "idx_vsi_published_option",
    ] as const) {
      expect(sqlText).toContain(`CREATE INDEX "${idx}"`)
    }

    const snap19 = JSON.parse(fs.readFileSync(SNAPSHOT_0019_PATH, "utf8")) as {
      id: string
    }
    const snap20 = JSON.parse(fs.readFileSync(SNAPSHOT_0020_PATH, "utf8")) as {
      id: string
      prevId: string
      tables: Record<string, unknown>
    }
    const journal = JSON.parse(fs.readFileSync(JOURNAL_PATH, "utf8")) as {
      entries: Array<{ idx: number; tag: string }>
    }

    expect(snap20.prevId).toBe(snap19.id)
    expect(Object.keys(snap20.tables)).toHaveLength(53)
    expect(journal.entries).toHaveLength(22)
    expect(journal.entries[20]?.idx).toBe(20)
    expect(journal.entries[20]?.tag).toBe("0020_v2_booking_and_sync_fks")
  })

  // covers: AC-1
  it("validates Migration 0021 drops the 5 legacy V1 tables, 2 obsolete enums, 4 legacy FKs, and 11 flat hotel tariff columns to reach 48 tables", () => {
    const sqlText = fs.readFileSync(MIGRATION_0021_PATH, "utf8")
    for (const tbl of DROPPED_LEGACY_V1_TABLES) {
      expect(sqlText).toContain(`DROP TABLE "${tbl}" CASCADE;`)
    }
    expect(sqlText).toContain('DROP TYPE "public"."package_tier";')
    expect(sqlText).toContain('DROP TYPE "public"."vendor_catalog_rate_kind";')
    for (const col of [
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
      expect(sqlText).toContain(`ALTER TABLE "hotels" DROP COLUMN "${col}";`)
    }
    expect(sqlText).toContain('ALTER TABLE "applications" DROP COLUMN "group_package_id";')
    expect(sqlText).toContain('ALTER TABLE "applications" DROP COLUMN "group_departure_id";')
    expect(sqlText).toContain('ALTER TABLE "vendor_sync_items" DROP COLUMN "published_package_id";')
    expect(sqlText).toContain('ALTER TABLE "vendor_sync_items" DROP COLUMN "published_departure_id";')

    const snap20 = JSON.parse(fs.readFileSync(SNAPSHOT_0020_PATH, "utf8")) as {
      id: string
    }
    const snap21 = JSON.parse(fs.readFileSync(SNAPSHOT_0021_PATH, "utf8")) as {
      id: string
      prevId: string
      tables: Record<string, unknown>
      enums: Record<string, unknown>
    }
    expect(snap21.prevId).toBe(snap20.id)
    expect(Object.keys(snap21.tables)).toHaveLength(48)
    for (const tbl of DROPPED_LEGACY_V1_TABLES) {
      expect(`public.${tbl}` in snap21.tables).toBe(false)
    }
    expect("public.package_tier" in snap21.enums).toBe(false)
    expect("public.vendor_catalog_rate_kind" in snap21.enums).toBe(false)
  })

  // covers: AC-4
  it("exports seedV2PlatformData and covers all 14 V2_VENDOR_POLICIES adapters", () => {
    expect(typeof seedV2PlatformData).toBe("function")
    expect(V2_SEED_SHARE_TOKEN_ACTIVE).toMatch(/^[0-9a-f]{48}$/)
    expect(V2_SEED_BANK_REF).toBe("IBFT-SEED-2026-0001")

    const rows = buildV2SupplierSeedRows()
    expect(rows).toHaveLength(14)

    const adapters = new Set(rows.map((r) => r.vendorAdapter))
    const slugs = new Set(rows.map((r) => r.slug))
    expect(adapters.size).toBe(14)
    expect(slugs.size).toBe(14)
    for (const adapter of ALL_V2_VENDOR_ADAPTERS) {
      expect(adapters.has(adapter), `Missing V2 seed adapter "${adapter}"`).toBe(
        true
      )
    }

    const manualRow = rows.find((r) => r.vendorAdapter === "manual")
    expect(manualRow?.slug).toBe("direct_adhoc")
    expect(manualRow?.isActive).toBe(true)
    for (const row of rows) {
      expect(row.supplyRoleByVerticalJson).toBeTruthy()
      expect(row.d17RatePolicyJson).toBeTruthy()
    }
  })
})
