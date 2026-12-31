// covers: AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11
import "../setup/hermetic-env"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import type { SQL } from "drizzle-orm"
import { PgDialect, getTableConfig } from "drizzle-orm/pg-core"
import { afterEach, describe, expect, it } from "vitest"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"
import { scrubVendorBrandNames } from "@/lib/domain/hotel-canonical"
import {
  buildSnapshotPricingBreakdown,
  captureGroupTicketSnapshotTx,
  sanitizeInquirySnapshotForRole,
} from "@/lib/domain/inquiry-snapshot"
import {
  CANONICAL_RUNNER_VENDOR_KEYS,
  CANONICAL_SYNC_VENDOR_ADAPTERS,
  CANONICAL_VENDOR_KEYS,
  RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP,
  VENDOR_BY_KEY,
  VENDOR_REGISTRY,
  getSupplierCommissionScope,
  getVendorAdapterLabel,
  getVendorBatchPrefixRegex,
  getVendorPrefixRegex,
  getVendorSqlPrefixPattern,
  getVendorSuffixRegex,
  supportsSupplierCommission,
  supportsSupplierTicketCommission,
} from "@/lib/domain/vendor-registry"
import {
  deriveVendorPriceBasis,
  ingestVendorSyncPayloadTx,
  isCommissionableUpstreamPackage,
  recalculateSupplierInventoryTx,
  resolveAppliedPortalTicketCommissionPkr,
  resolveTicketCommissionDeductionPkr,
  sanitizePackageCorruptCwb,
} from "@/lib/domain/vendor-sync"
import { computeMatrixOptionCommissionDeltaPkr } from "@/lib/umrah/flight-matrix-engine"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"
import {
  alRamlahVendorSyncPayloadV2Schema,
  vendorSyncEnvelopeSchema,
  vendorSyncRunLogSchema,
} from "@/lib/validations/vendor-sync"
import {
  RUNNER_VENDOR_KEYS,
  executeVendorSyncCommand,
  normalizeRunnerVendorKey,
  parseVendorSyncCliArgs,
  resolveVendorMcpConfigs,
  resolveVendorSyncPaths,
  vendorSyncStateSchema,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
  type AlRamlahVendorSyncTicketV2,
  type VendorMcpTransport,
} from "@/lib/vendor-sync-runner"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")
const pgDialect = new PgDialect()

const createdTempDirs: string[] = []

function makeTempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alramlah-spec0074-"))
  createdTempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop()
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
})

function compileMaybeSql(condition: unknown): {
  sql: string
  params: unknown[]
} {
  if (!condition || typeof condition !== "object") {
    return { sql: "", params: [] }
  }
  try {
    return pgDialect.sqlToQuery(condition as SQL)
  } catch {
    return { sql: "", params: [] }
  }
}

function makeChainableResult<T>(rows: T[]) {
  const chain = {
    where: () => chain,
    orderBy: () => chain,
    limit: async (n: number) => rows.slice(0, n),
    then: (
      onFulfilled: (val: T[]) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) => Promise.resolve(rows).then(onFulfilled, onRejected),
  }
  return chain
}

function makeSupplierRow(
  overrides: Partial<typeof schema.suppliers.$inferSelect> & {
    id: string
    name: string
    slug: string
    codePrefix: string
    vendorAdapter: typeof schema.suppliers.$inferSelect.vendorAdapter
  }
): typeof schema.suppliers.$inferSelect {
  return {
    supplierTier: "direct",
    priorityRank: 12,
    defaultPriceBasis: "commission_gross",
    supportsCommissionDeduction: true,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: null,
    requiresPortal2fa: false,
    autoPublishPackages: true,
    autoPublishTickets: true,
    autoPublishNewItems: true,
    infantMarkupMode: "fixed_pkr",
    infantMarkupValue: 0,
    cwbMarkupValue: null,
    umrahMarkupMode: "fixed_pkr",
    umrahMarkupValue: 20_000,
    ticketMarkupMode: "fixed_pkr",
    ticketMarkupValue: 4_000,
    commissionDeductionPkr: 30_000,
    ticketUmrahCommissionDeductionPkr: 3_000,
    ticketOtherCommissionDeductionPkr: 2_000,
    autoUpdatePublishedOnSync: true,
    contactPerson: null,
    whatsappNumber: null,
    phone: null,
    notes: null,
    isActive: true,
    createdAt: new Date("2026-12-24T00:00:00.000Z"),
    updatedAt: new Date("2026-12-24T00:00:00.000Z"),
    ...overrides,
  }
}

function makeTvnPackage(
  overrides: Partial<AlRamlahVendorSyncPackageV2> = {}
): AlRamlahVendorSyncPackageV2 {
  return {
    vendorExternalRef: "tvn-umr-12634",
    flightGroupKey: "tvn-umr-12634",
    upstreamSource: "travelnetwork-umrah",
    packageMode: "with_flight",
    title: "14 Days Umrah Package from Lahore",
    durationDays: 14,
    makkahNights: 7,
    madinahNights: 6,
    gatewayCode: "LHE",
    arrivalAirportCode: "JED",
    returnAirportCode: "JED",
    sectorSummary: "LHE-JED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    outboundFlight: {
      flightNumber: "SV-739",
      departureDate: "2027-01-15",
      departureTime: "04:00",
      arrivalTime: "08:00",
      baggage: "46 KG",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV-734",
      departureDate: "2027-01-29",
      departureTime: "14:00",
      arrivalTime: "21:00",
      baggage: "46 KG",
    },
    seatsAvailable: 18,
    makkahHotel: {
      name: "Emaar Grand Hotel",
      stars: 3,
      distanceMeters: 750,
      isShuttle: false,
      road: "Ibrahim Al Khalil",
      orSimilar: true,
    },
    madinahHotel: {
      name: "Diyar Al Nakheel",
      stars: 3,
      distanceMeters: 500,
      isShuttle: false,
      road: null,
      orSimilar: true,
    },
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: false,
    trueNetPkr: {
      sharing: 300_000,
      quint: 305_000,
      quad: 310_000,
      triple: 330_000,
      double: 370_000,
      childWithoutBed: 220_000,
      infant: 70_000,
    },
    ...overrides,
  }
}

function makeTvnTicket(
  overrides: Partial<AlRamlahVendorSyncTicketV2> = {}
): AlRamlahVendorSyncTicketV2 {
  return {
    vendorExternalRef: "tvn-tix-12634",
    upstreamSource: "travelnetwork-direct",
    category: "umrah",
    isRoundTrip: true,
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-JED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    outboundFlightNumber: "SV-739",
    outboundDate: "2027-01-15",
    outboundTime: "04:00",
    returnFlightNumber: "SV-734",
    returnDate: "2027-01-29",
    returnTime: "14:00",
    baggage: "46 KG",
    mealIncluded: true,
    seatsAvailable: 14,
    trueNetPkr: {
      adult: 184_000,
      child: null,
      infant: null,
    },
    ...overrides,
  }
}

function makeIngestHarness(suppliers: Array<typeof schema.suppliers.$inferSelect>) {
  const insertedOptions: Array<Record<string, unknown>> = []
  const insertedTickets: Array<Record<string, unknown>> = []
  const upsertedSyncItems: Array<Record<string, unknown>> = []
  let seq = 1

  const tx = {
    execute: async () => ({ rows: [] }),
    delete: () => ({ where: async () => [] }),
    select: () => ({
      from: (table: unknown) => {
        if (table === schema.suppliers) {
          return {
            where: (cond: unknown) => {
              const compiled = compileMaybeSql(cond)
              const activeOnly =
                /is_active"?\s*=\s*(?:true|\$\d+)/i.test(compiled.sql) &&
                (compiled.params.includes(true) ||
                  /is_active"?\s*=\s*true/i.test(compiled.sql))
              const filtered = suppliers.filter((sup) => {
                const matchesAdapter =
                  compiled.params.includes(sup.vendorAdapter) ||
                  compiled.params.includes(sup.slug) ||
                  compiled.sql.includes(`'${sup.vendorAdapter}'`)
                if (!matchesAdapter) return false
                if (activeOnly && !sup.isActive) return false
                return true
              })
              return makeChainableResult(filtered)
            },
            limit: async (n: number) => suppliers.slice(0, n),
            then: (resolve: (val: unknown[]) => void) => resolve(suppliers),
          }
        }
        if (table === schema.departureCities) {
          return makeChainableResult([
            {
              id: "city-lhe-74",
              cityName: "Lahore",
              airportCode: "LHE",
              airportName: "Allama Iqbal International Airport",
              isActive: true,
              sortOrder: 1,
            },
          ])
        }
        if (table === schema.airlines) {
          return makeChainableResult([
            {
              id: "air-sv-74",
              name: "Saudia",
              iataCode: "SV",
              logoUrl: null,
              isDirectAvailable: true,
              isConnectingAvailable: false,
              isActive: true,
              sortOrder: 1,
            },
          ])
        }
        return makeChainableResult([])
      },
    }),
    insert: (table: unknown) => ({
      values: (vals: unknown) => {
        const batch = (Array.isArray(vals) ? vals : [vals]) as Array<
          Record<string, unknown>
        >
        const withIds = batch.map((r) => ({ id: `v2-ins-${seq++}`, ...r }))
        if (table === schema.umrahPackageOptions) insertedOptions.push(...withIds)
        if (table === schema.groupTickets) insertedTickets.push(...withIds)
        return {
          onConflictDoNothing: () => ({
            returning: async () => withIds,
            then: (resolve: (val: unknown[]) => void) => resolve([]),
          }),
          onConflictDoUpdate: async () => {
            if (table === schema.vendorSyncItems) {
              upsertedSyncItems.push(...batch)
            }
            return []
          },
          returning: async () => withIds,
          then: (resolve: (val: unknown[]) => void) => resolve([]),
        }
      },
    }),
    update: () => ({
      set: () => ({
        where: () => ({
          returning: async () => [{ inventoryRevision: 42 }],
        }),
      }),
    }),
  }

  return {
    tx: tx as unknown as TransactionClient,
    insertedOptions,
    insertedTickets,
    upsertedSyncItems,
  }
}

describe("Spec 0074: 8-Vendor Registry, Travel Network (:8795), Commission Engine & CWB Guard", () => {
  // covers: AC-5, AC-6
  describe("AC-5 & AC-6: Schema Migration 0017, 8-Vendor VENDOR_REGISTRY & Travel Network Masking", () => {
    it("declares travelnetwork_mcp, ticket commission columns, and extended non-negative CHECK in Drizzle schema & Migration 0017", () => {
      expect(schema.vendorAdapterEnum.enumValues).toContain("travelnetwork_mcp")

      const cfg = getTableConfig(schema.suppliers)
      const colNames = cfg.columns.map((c) => c.name)
      expect(colNames).toContain("ticket_umrah_commission_deduction_pkr")
      expect(colNames).toContain("ticket_other_commission_deduction_pkr")

      const markupCheck = cfg.checks.find(
        (c) => c.name === "chk_suppliers_markups_non_negative"
      )
      expect(markupCheck).toBeDefined()
      const checkSql = pgDialect.sqlToQuery(markupCheck!.value).sql
      expect(checkSql).toContain("ticket_umrah_commission_deduction_pkr")
      expect(checkSql).toContain("ticket_other_commission_deduction_pkr")

      const journal = JSON.parse(
        fs.readFileSync(
          path.join(WEB_ROOT, "drizzle/meta/_journal.json"),
          "utf8"
        )
      ) as { entries: Array<{ idx: number; tag: string }> }
      const entry17 = journal.entries.find((e) => e.idx === 17)
      expect(entry17).toBeDefined()
      expect(entry17!.tag).toBe("0017_travelnetwork_and_ticket_commissions")

      const sql17 = fs.readFileSync(
        path.join(WEB_ROOT, "drizzle", `${entry17!.tag}.sql`),
        "utf8"
      )
      expect(sql17).toContain(
        "ALTER TYPE \"public\".\"vendor_adapter\" ADD VALUE IF NOT EXISTS 'travelnetwork_mcp';"
      )
      expect(sql17).toContain("ticket_umrah_commission_deduction_pkr")
      expect(sql17).toContain("ticket_other_commission_deduction_pkr")
      const nonAlterType17 = sql17
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !/^ALTER\s+TYPE\b/i.test(s))
      for (const stmt of nonAlterType17) {
        expect(stmt).not.toMatch(/'travelnetwork_mcp'/i)
      }
    })

    it("locks all 12 canonical vendors with exact Q1/Q2 defaults, commissionScope, E-111 portal hash, and TVN scrubbing", () => {
      expect(VENDOR_REGISTRY).toHaveLength(12)
      expect(CANONICAL_VENDOR_KEYS).toEqual([
        "upsky",
        "travelnetwork",
        "rahimia",
        "skypass",
        "kpttravels",
        "jinnah",
        "alsaboor",
        "mct",
        "amaarshoaib",
        "alhaider",
        "saer",
        "tfctours",
      ])
      expect(CANONICAL_RUNNER_VENDOR_KEYS).toEqual([
        "upsky",
        "travelnetwork",
        "rahimia",
        "skypass",
        "kpt",
        "jinnah",
        "alsaboor",
        "mct",
        "amaarshoaib",
        "alhaider",
        "saer",
        "tfc",
      ])
      expect(CANONICAL_SYNC_VENDOR_ADAPTERS).toEqual([
        "upsky_mcp",
        "travelnetwork_mcp",
        "rahimia_mcp",
        "skypass_mcp",
        "kpt_mcp",
        "jinnah_mcp",
        "alsaboor_mcp",
        "mct_mcp",
        "amaarshoaib_mcp",
        "alhaider_mcp",
        "saer_mcp",
        "tfc_mcp",
      ])

      // Uniform +20,000 PKR Umrah & +4,000 PKR ticket markups across all 8 vendors (Q1)
      for (const entry of VENDOR_REGISTRY) {
        expect(entry.defaultUmrahMarkupPkr).toBe(20_000)
        expect(entry.defaultTicketMarkupPkr).toBe(4_000)
      }

      // Exact 8-vendor commission matrix
      expect(VENDOR_BY_KEY.upsky).toMatchObject({
        priorityRank: 10,
        defaultPriceBasis: "commission_gross",
        supportsCommissionDeduction: true,
        commissionScope: "upsky_commission_tab_only",
        defaultCommissionDeductionPkr: 22_000,
        defaultTicketUmrahCommissionDeductionPkr: 0,
        defaultTicketOtherCommissionDeductionPkr: 0,
      })
      expect(VENDOR_BY_KEY.travelnetwork).toMatchObject({
        runnerKey: "travelnetwork",
        adapter: "travelnetwork_mcp",
        codePrefix: "TVN",
        defaultPort: 8795,
        tokenHeader: "x-travelnetwork-token",
        healthName: "travelnetwork-mcp",
        supplierTier: "direct",
        priorityRank: 12,
        defaultPriceBasis: "commission_gross",
        supportsCommissionDeduction: true,
        commissionScope: "all_complete_packages",
        defaultCommissionDeductionPkr: 30_000,
        defaultTicketUmrahCommissionDeductionPkr: 3_000,
        defaultTicketOtherCommissionDeductionPkr: 2_000,
        seatFulfillmentMode: "held_allotment",
        bankSettlementReady: true,
        requiresPortal2fa: false,
        defaultAutoPublishPackages: true,
        defaultAutoPublishTickets: true,
        defaultSeedIsActive: false,
      })
      expect(VENDOR_BY_KEY.rahimia).toMatchObject({
        defaultPriceBasis: "commission_gross",
        supportsCommissionDeduction: true,
        commissionScope: "all_complete_packages",
        defaultCommissionDeductionPkr: 25_000,
      })
      expect(VENDOR_BY_KEY.skypass).toMatchObject({
        defaultPriceBasis: "b2b_net",
        supportsCommissionDeduction: false,
        commissionScope: "none",
        defaultCommissionDeductionPkr: 0,
      })
      expect(VENDOR_BY_KEY.kpttravels).toMatchObject({
        defaultPriceBasis: "commission_gross",
        supportsCommissionDeduction: true,
        commissionScope: "all_complete_packages",
        defaultCommissionDeductionPkr: 25_000,
      })
      expect(VENDOR_BY_KEY.jinnah).toMatchObject({
        defaultPriceBasis: "public_retail",
        supportsCommissionDeduction: true,
        commissionScope: "all_complete_packages",
        defaultCommissionDeductionPkr: 20_000,
        defaultUmrahMarkupPkr: 20_000,
        defaultTicketMarkupPkr: 4_000,
      })
      expect(VENDOR_BY_KEY.saer).toMatchObject({
        defaultPriceBasis: "b2b_net",
        supportsCommissionDeduction: false,
        commissionScope: "none",
        defaultCommissionDeductionPkr: 0,
      })
      expect(VENDOR_BY_KEY.tfctours).toMatchObject({
        defaultPriceBasis: "commission_gross",
        supportsCommissionDeduction: true,
        commissionScope: "all_complete_packages",
        defaultCommissionDeductionPkr: 15_000,
      })

      // E-111 SAER Portal #1 mapping -> travelnetwork_mcp
      expect(RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP).toMatchObject({
        travelnetwork: "travelnetwork_mcp",
        "travel-network": "travelnetwork_mcp",
        portal_6a64a79de34569f29b78f454: "travelnetwork_mcp",
      })

      // Commission helper predicates & labels
      expect(supportsSupplierTicketCommission("travelnetwork_mcp")).toBe(true)
      expect(supportsSupplierTicketCommission("TVN")).toBe(true)
      expect(supportsSupplierTicketCommission("upsky_mcp")).toBe(false)
      expect(supportsSupplierTicketCommission("saer_mcp")).toBe(false)
      expect(getSupplierCommissionScope("upsky_mcp")).toBe(
        "upsky_commission_tab_only"
      )
      expect(getSupplierCommissionScope("travelnetwork_mcp")).toBe(
        "all_complete_packages"
      )
      expect(getSupplierCommissionScope("saer_mcp")).toBe("none")
      expect(getVendorAdapterLabel("travelnetwork_mcp")).toContain(":8795")

      // TVN / travelnetwork / tn masking and brand scrubbing
      expect(maskPublicVendorCode("TVN-12634")).toBe("ART-12634")
      expect(maskPublicVendorCode("travelnetwork-umr-1")).toBe("ART-umr-1")
      expect(maskPublicVendorCode("tn-99")).toBe("ART-99")
      expect(getVendorPrefixRegex().test("tvn-12634")).toBe(true)
      expect(getVendorBatchPrefixRegex().test("TN-12634")).toBe(true)
      expect(getVendorSuffixRegex().test("makkah-travelnetwork")).toBe(true)
      expect(
        new RegExp(getVendorSqlPrefixPattern(), "i").test("tvn-12634")
      ).toBe(true)
      expect(
        scrubVendorBrandNames(
          "Travel Network & Tours (travelnetwork.pk / travelsnetwork.pk) via Al Ramlah Travels"
        )
      ).toContain("Al Ramlah Travels")
      expect(
        scrubVendorBrandNames(
          "Travel Network & Tours travelnetwork.pk travelsnetwork.pk"
        )
      ).not.toMatch(/travel\s*network|travels?network/i)
    })
  })

  // covers: AC-7, AC-9
  describe("AC-7 & AC-9: Generalized Commission Scope, Bed-Tiers-Only Rule, Zero Double-Deduction & Corrupt CWB Guard", () => {
    it("evaluates isCommissionableUpstreamPackage and computeMatrixOptionCommissionDeltaPkr across all 8 adapters", () => {
      // Backward-compatible default when vendorAdapter omitted
      expect(isCommissionableUpstreamPackage("commission")).toBe(true)
      expect(isCommissionableUpstreamPackage("non_commission")).toBe(false)
      expect(isCommissionableUpstreamPackage(null)).toBe(false)

      // UpSky strictly commission tab only
      expect(isCommissionableUpstreamPackage("commission", "upsky_mcp")).toBe(
        true
      )
      expect(
        isCommissionableUpstreamPackage("non_commission", "upsky_mcp")
      ).toBe(false)
      expect(isCommissionableUpstreamPackage(null, "upsky_mcp")).toBe(false)

      // All complete-package vendors (Travel Network, Rahimia, KPT, Jinnah, TFC)
      for (const adapter of [
        "travelnetwork_mcp",
        "rahimia_mcp",
        "kpt_mcp",
        "jinnah_mcp",
        "tfc_mcp",
      ] as const) {
        expect(supportsSupplierCommission(adapter)).toBe(true)
        expect(
          isCommissionableUpstreamPackage("direct", adapter, "with_flight")
        ).toBe(true)
        expect(
          isCommissionableUpstreamPackage(null, adapter, "with_flight")
        ).toBe(true)
        expect(
          isCommissionableUpstreamPackage("direct", adapter, "land_only")
        ).toBe(false)
        expect(
          isCommissionableUpstreamPackage(
            "non_commission",
            adapter,
            "with_flight"
          )
        ).toBe(false)
      }

      // SAER, SkyPass, manual strictly false
      for (const adapter of ["saer_mcp", "skypass_mcp", "manual"] as const) {
        expect(
          isCommissionableUpstreamPackage("commission", adapter, "with_flight")
        ).toBe(false)
      }

      // Price basis derivation
      expect(
        deriveVendorPriceBasis("travelnetwork_mcp", "travelnetwork-umrah")
      ).toBe("commission_gross")
      expect(
        deriveVendorPriceBasis("travelnetwork_mcp", null, "land_only")
      ).toBe("b2b_net")
      expect(deriveVendorPriceBasis("jinnah_mcp", null, "with_flight")).toBe(
        "public_retail"
      )

      // Matrix dynamic commission delta: 0 double-deduction vs +5k Studio bump vs 0 on land_only / SAER
      expect(
        computeMatrixOptionCommissionDeltaPkr(
          {
            vendorAdapter: "travelnetwork_mcp",
            slug: "travelnetwork",
            commissionDeductionPkr: 30_000,
          },
          {
            upstreamSource: "travelnetwork-umrah",
            commissionNormalizedPkr: 30_000,
          },
          "with_flight"
        )
      ).toBe(0)
      expect(
        computeMatrixOptionCommissionDeltaPkr(
          {
            vendorAdapter: "travelnetwork_mcp",
            slug: "travelnetwork",
            commissionDeductionPkr: 35_000,
          },
          {
            upstreamSource: "travelnetwork-umrah",
            commissionNormalizedPkr: 30_000,
          },
          "with_flight"
        )
      ).toBe(5_000)
      expect(
        computeMatrixOptionCommissionDeltaPkr(
          {
            vendorAdapter: "travelnetwork_mcp",
            slug: "travelnetwork",
            commissionDeductionPkr: 30_000,
          },
          {
            upstreamSource: "travelnetwork-umrah",
            commissionNormalizedPkr: 0,
          },
          "land_only"
        )
      ).toBe(0)
      expect(
        computeMatrixOptionCommissionDeltaPkr(
          {
            vendorAdapter: "saer_mcp",
            slug: "saer",
            commissionDeductionPkr: 16_000,
          },
          { upstreamSource: "saer", commissionNormalizedPkr: 0 },
          "with_flight"
        )
      ).toBe(0)
    })

    it("deducts 30k on gross bed tiers ONLY (0 on CWB/infant) and avoids double-deduction when MCP stamps commissionAppliedPkr=30000", async () => {
      const tvnSupplier = makeSupplierRow({
        id: "sup-tvn-74",
        name: "Travel Network & Tours",
        slug: "travelnetwork",
        codePrefix: "TVN",
        vendorAdapter: "travelnetwork_mcp",
      })

      // Case A: Gross MCP payload (commissionAppliedPkr: 0)
      const grossHarness = makeIngestHarness([tvnSupplier])
      const grossPayload: AlRamlahVendorSyncPayloadV2 = {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "travelnetwork",
        exportedAtIso: "2026-12-24T10:00:00.000Z",
        pricingModel: {
          priceBasis: "commission_gross",
          supportsCommissionDeduction: true,
          commissionAppliedPkr: 0,
        },
        packages: [makeTvnPackage()],
        tickets: [],
      }
      await ingestVendorSyncPayloadTx(grossHarness.tx, grossPayload, {
        autoPublish: true,
        todayPktIso: "2026-12-24",
      })

      expect(grossHarness.insertedOptions).toHaveLength(1)
      const grossPkg = grossHarness.insertedOptions[0]!
      // Bed tiers deducted by 30k (300k -> 270k net, +20k markup -> 290k retail)
      expect(grossPkg.netSharingPkr).toBe(270_000)
      expect(grossPkg.netQuintPkr).toBe(275_000)
      expect(grossPkg.netQuadPkr).toBe(280_000)
      expect(grossPkg.netTriplePkr).toBe(300_000)
      expect(grossPkg.netDoublePkr).toBe(340_000)
      expect(grossPkg.sharingPkr).toBe(290_000)
      // Q2: CWB & Infant strictly 0 commission deducted!
      expect(grossPkg.netCwbPkr).toBe(220_000)
      expect(grossPkg.netInfantPkr).toBe(70_000)
      expect(grossPkg.cwbPkr).toBe(240_000) // 220k + 20k markup
      expect(
        (grossHarness.upsertedSyncItems[0]?.payloadJson as Record<string, unknown>)
          ?.commissionNormalizedPkr
      ).toBe(30_000)

      // Case B: Already pre-netted MCP payload (commissionAppliedPkr: 30000 -> delta 0, ZERO double-deduction!)
      const preNetHarness = makeIngestHarness([tvnSupplier])
      const preNetPayload: AlRamlahVendorSyncPayloadV2 = {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "travelnetwork",
        exportedAtIso: "2026-12-24T10:05:00.000Z",
        pricingModel: {
          priceBasis: "commission_gross",
          supportsCommissionDeduction: true,
          commissionAppliedPkr: 30_000,
        },
        packages: [
          makeTvnPackage({
            trueNetPkr: {
              sharing: 270_000,
              quint: 275_000,
              quad: 280_000,
              triple: 300_000,
              double: 340_000,
              childWithoutBed: 220_000,
              infant: 70_000,
            },
          }),
        ],
        tickets: [],
      }
      await ingestVendorSyncPayloadTx(preNetHarness.tx, preNetPayload, {
        autoPublish: true,
        todayPktIso: "2026-12-24",
      })

      const preNetPkg = preNetHarness.insertedOptions[0]!
      expect(preNetPkg.netSharingPkr).toBe(270_000)
      expect(preNetPkg.netQuadPkr).toBe(280_000)
      expect(preNetPkg.netCwbPkr).toBe(220_000)
      expect(preNetPkg.netInfantPkr).toBe(70_000)
      expect(preNetPkg.sharingPkr).toBe(290_000)
    })

    it("Q2 corrupt CWB guard coerces 2,050,000 PKR (groupId 10919) and cwb > sharing to null with warnings without quarantining the flight group", async () => {
      const corruptPkg = makeTvnPackage({
        vendorExternalRef: "tvn-umr-10919",
        flightGroupKey: "tvn-umr-10919",
        trueNetPkr: {
          sharing: 270_000,
          quint: null,
          quad: 280_000,
          triple: 300_000,
          double: 340_000,
          childWithoutBed: 2_050_000, // 10x data-entry typo
          infant: 70_000,
        },
        hotelOptions: [
          {
            optionRef: "tvn-pkg-1688",
            title: "Option 1688",
            makkahNights: 7,
            madinahNights: 6,
            makkahHotel: {
              name: "Emaar Grand",
              stars: 3,
              distanceMeters: 750,
              isShuttle: false,
              road: null,
            },
            madinahHotel: {
              name: "Diyar Al Nakheel",
              stars: 3,
              distanceMeters: 500,
              isShuttle: false,
              road: null,
            },
            trueNetPkr: {
              sharing: 270_000,
              quint: null,
              quad: 280_000,
              triple: 300_000,
              double: 340_000,
              childWithoutBed: 290_000, // > sharing (270k)
              infant: 70_000,
            },
          },
        ],
      })

      const sanitized = sanitizePackageCorruptCwb(corruptPkg)
      expect(sanitized.coercedCount).toBe(2)
      expect(sanitized.pkg.trueNetPkr.childWithoutBed).toBeNull()
      expect(sanitized.pkg.hotelOptions?.[0]?.trueNetPkr.childWithoutBed).toBeNull()
      expect(sanitized.warnings).toHaveLength(2)
      expect(sanitized.warnings[0]).toContain("2050000")

      const tvnSupplier = makeSupplierRow({
        id: "sup-tvn-cwb",
        name: "Travel Network & Tours",
        slug: "travelnetwork",
        codePrefix: "TVN",
        vendorAdapter: "travelnetwork_mcp",
      })
      const harness = makeIngestHarness([tvnSupplier])
      const summary = await ingestVendorSyncPayloadTx(
        harness.tx,
        {
          schemaVersion: "al-ramlah-vendor-sync/v2.1",
          vendor: "travelnetwork",
          exportedAtIso: "2026-12-24T10:00:00.000Z",
          pricingModel: {
            priceBasis: "commission_gross",
            supportsCommissionDeduction: true,
            commissionAppliedPkr: 30_000,
          },
          packages: [corruptPkg],
          tickets: [],
        },
        { autoPublish: true, todayPktIso: "2026-12-24", validateItemsWithZod: true }
      )

      // Flight group stays published and healthy (NOT quarantined!)
      expect(summary.quarantinedCount).toBe(0)
      expect(summary.autoPublishedPackages).toBe(1)
      expect(summary.warnings?.length).toBe(2)
      expect(harness.insertedOptions).toHaveLength(1)
      expect(harness.insertedOptions[0]?.netSharingPkr).toBe(270_000)
      expect(harness.insertedOptions[0]?.netCwbPkr).toBeNull()
      expect(harness.insertedOptions[0]?.cwbPkr).toBeNull()
      expect(harness.insertedOptions[0]?.netInfantPkr).toBe(70_000)
    })
  })

  // covers: AC-8
  describe("AC-8: Per-Category Group Ticket Commission & Recalculation", () => {
    it("deducts 3,000 PKR on Umrah tickets and 2,000 PKR on non-Umrah tickets with zero double-deduction on combined or split payloads", async () => {
      const tvnSupplier = makeSupplierRow({
        id: "sup-tvn-tkt",
        name: "Travel Network & Tours",
        slug: "travelnetwork",
        codePrefix: "TVN",
        vendorAdapter: "travelnetwork_mcp",
      })

      expect(resolveTicketCommissionDeductionPkr(tvnSupplier, "umrah")).toBe(
        3_000
      )
      expect(
        resolveTicketCommissionDeductionPkr(tvnSupplier, "ksa_one_way")
      ).toBe(2_000)
      expect(
        resolveTicketCommissionDeductionPkr(tvnSupplier, "uae_one_way")
      ).toBe(2_000)

      // 1. Gross tickets (commissionAppliedPkr: 0) -> web/ deducts 3k (umrah) & 2k (ksa_one_way)
      const grossHarness = makeIngestHarness([tvnSupplier])
      await ingestVendorSyncPayloadTx(
        grossHarness.tx,
        {
          schemaVersion: "al-ramlah-vendor-sync/v2.1",
          vendor: "travelnetwork",
          exportedAtIso: "2026-12-24T10:00:00.000Z",
          pricingModel: {
            priceBasis: "commission_gross",
            supportsCommissionDeduction: true,
            commissionAppliedPkr: 0,
          },
          packages: [],
          tickets: [
            makeTvnTicket({
              vendorExternalRef: "tvn-tix-umrah-1",
              category: "umrah",
              trueNetPkr: { adult: 184_000, child: null, infant: null },
            }),
            makeTvnTicket({
              vendorExternalRef: "tvn-tix-ksa-1",
              category: "ksa_one_way",
              isRoundTrip: false,
              returnDate: null,
              returnFlightNumber: null,
              trueNetPkr: { adult: 98_000, child: 0, infant: 0 },
            }),
          ],
        },
        { autoPublish: true, todayPktIso: "2026-12-24" }
      )

      const umrahTkt = grossHarness.insertedTickets.find(
        (t) => t.vendorExternalRef === "tvn-tix-umrah-1"
      )
      const ksaTkt = grossHarness.insertedTickets.find(
        (t) => t.vendorExternalRef === "tvn-tix-ksa-1"
      )
      expect(umrahTkt?.netAdultPkr).toBe(181_000) // 184k - 3k
      expect(umrahTkt?.adultPricePkr).toBe(185_000) // 181k + 4k markup
      expect(umrahTkt?.netChildPkr).toBeNull()
      expect(umrahTkt?.netInfantPkr).toBeNull()

      expect(ksaTkt?.netAdultPkr).toBe(96_000) // 98k - 2k
      expect(ksaTkt?.adultPricePkr).toBe(100_000) // 96k + 4k markup
      expect(ksaTkt?.netChildPkr).toBeNull() // 0 never turns negative!
      expect(ksaTkt?.netInfantPkr).toBeNull()

      const umrahSyncJson = grossHarness.upsertedSyncItems.find(
        (i) => i.vendorExternalRef === "tvn-tix-umrah-1"
      )?.payloadJson as Record<string, unknown>
      expect(umrahSyncJson?.ticketCommissionNormalizedPkr).toBe(3_000)

      // 2. Pre-netted split ticket chunk carrying combined envelope's 30k package commission + 3k/2k ticket commission
      const preNetHarness = makeIngestHarness([tvnSupplier])
      await ingestVendorSyncPayloadTx(
        preNetHarness.tx,
        {
          schemaVersion: "al-ramlah-vendor-sync/v2.1",
          vendor: "travelnetwork",
          exportedAtIso: "2026-12-24T10:05:00.000Z",
          pricingModel: {
            priceBasis: "commission_gross",
            supportsCommissionDeduction: true,
            commissionAppliedPkr: 30_000,
            ticketUmrahCommissionAppliedPkr: 3_000,
            ticketOtherCommissionAppliedPkr: 2_000,
          },
          packages: [],
          tickets: [
            makeTvnTicket({
              vendorExternalRef: "tvn-tix-umrah-pre",
              category: "umrah",
              trueNetPkr: { adult: 181_000, child: null, infant: null },
            }),
            makeTvnTicket({
              vendorExternalRef: "tvn-tix-ksa-pre",
              category: "ksa_one_way",
              isRoundTrip: false,
              returnDate: null,
              returnFlightNumber: null,
              trueNetPkr: { adult: 96_000, child: null, infant: null },
            }),
          ],
        },
        { autoPublish: true, todayPktIso: "2026-12-24" }
      )

      const preUmrah = preNetHarness.insertedTickets.find(
        (t) => t.vendorExternalRef === "tvn-tix-umrah-pre"
      )
      const preKsa = preNetHarness.insertedTickets.find(
        (t) => t.vendorExternalRef === "tvn-tix-ksa-pre"
      )
      // Zero double-deduction and zero 30k package-commission leakage into tickets!
      expect(preUmrah?.netAdultPkr).toBe(181_000)
      expect(preKsa?.netAdultPkr).toBe(96_000)

      // Guard: even if ticket* fields omitted, 30k package commission on split ticket chunk does NOT corrupt ticket price
      expect(
        resolveAppliedPortalTicketCommissionPkr(
          { category: "umrah" },
          {
            packages: [],
            pricingModel: {
              priceBasis: "commission_gross",
              supportsCommissionDeduction: true,
              commissionAppliedPkr: 30_000,
              portalMarkupDetectedPkr: null,
              portalMarkupStrippedPkr: null,
              preDeductedDiscountPkr: null,
            },
          },
          30_000
        )
      ).toBe(0)
    })

    it("recalculateSupplierInventoryTx adjusts per-category ticket nets and all_complete_packages bed nets while skipping land_only & CWB/infant", async () => {
      const executedSql: Array<{ sql: string; params: unknown[] }> = []

      const optionUpdatePatches: Array<Record<string, unknown>> = []
      const v2OptionRows = [
        {
          option: {
            id: "11111111-1111-4111-8111-000000000074",
            optionCode: "TVN-OPT-1",
            supplierId: "sup-tvn-recalc",
            upstreamSource: "travelnetwork-umrah",
            lockRetailPrices: false,
            customMarkupMode: null,
            netSharingPkr: 270_000,
            netQuintPkr: null,
            netQuadPkr: 280_000,
            netTriplePkr: 300_000,
            netDoublePkr: 340_000,
            netCwbPkr: 220_000,
            netInfantPkr: 70_000,
            sharingPkr: 290_000,
            quintPkr: null,
            quadPkr: 300_000,
            triplePkr: 320_000,
            doublePkr: 360_000,
            cwbPkr: 240_000,
            infantPkr: 75_000,
          },
          packageMode: "with_flight",
        },
        {
          option: {
            id: "22222222-2222-4222-8222-000000000074",
            optionCode: "TVN-OPT-2",
            supplierId: "sup-tvn-recalc",
            upstreamSource: "travelnetwork-land",
            lockRetailPrices: false,
            customMarkupMode: null,
            netSharingPkr: 100_000,
            netQuintPkr: null,
            netQuadPkr: 110_000,
            netTriplePkr: 120_000,
            netDoublePkr: 130_000,
            netCwbPkr: null,
            netInfantPkr: null,
            sharingPkr: 120_000,
            quintPkr: null,
            quadPkr: 130_000,
            triplePkr: 140_000,
            doublePkr: 150_000,
            cwbPkr: null,
            infantPkr: null,
          },
          packageMode: "land_only",
        },
      ]

      const ticketRows = [
        {
          id: "33333333-3333-4333-8333-000000000074",
          supplierId: "sup-tvn-recalc",
          category: "umrah",
          lockRetailPrices: false,
          hasCustomMarkup: false,
          netAdultPkr: 181_000,
          netChildPkr: null,
          netInfantPkr: null,
          adultPricePkr: 185_000,
          childPricePkr: 0,
          infantPricePkr: 0,
        },
        {
          id: "44444444-4444-4444-8444-000000000074",
          supplierId: "sup-tvn-recalc",
          category: "ksa_one_way",
          lockRetailPrices: false,
          hasCustomMarkup: false,
          netAdultPkr: 96_000,
          netChildPkr: null,
          netInfantPkr: null,
          adultPricePkr: 100_000,
          childPricePkr: 0,
          infantPricePkr: 0,
        },
      ]

      const fakeTx = {
        select: () => ({
          from: (table: unknown) => {
            if (table === schema.umrahPackageOptions) {
              return {
                innerJoin: () => makeChainableResult(v2OptionRows),
              }
            }
            if (table === schema.groupTickets) return makeChainableResult(ticketRows)
            return makeChainableResult([])
          },
        }),
        execute: async (query: SQL) => {
          executedSql.push(pgDialect.sqlToQuery(query))
          return { rows: [] }
        },
        update: (table: unknown) => ({
          set: (vals: Record<string, unknown>) => ({
            where: () => {
              if (table === schema.umrahPackageOptions) {
                optionUpdatePatches.push(vals)
              }
              return {
                returning: async () => [{ inventoryRevision: 43 }],
              }
            },
          }),
        }),
      }

      const res = await recalculateSupplierInventoryTx(
        fakeTx as unknown as TransactionClient,
        {
          supplierId: "sup-tvn-recalc",
          vendorAdapter: "travelnetwork_mcp",
          umrahMarkupMode: "fixed_pkr",
          umrahMarkupValue: 20_000,
          ticketMarkupMode: "fixed_pkr",
          ticketMarkupValue: 4_000,
          commissionDelta: 5_000, // +5k package commission bump
          ticketUmrahCommissionDelta: 1_000, // +1k umrah ticket commission bump
          ticketOtherCommissionDelta: 500, // +500 other ticket commission bump
          supportsCommissionDeduction: true,
          supportsTicketCommissionDeduction: true,
          recalcPackages: true,
          recalcTickets: true,
          now: new Date("2026-12-24T12:00:00.000Z"),
        }
      )

      expect(res.updatedPackagesCount).toBe(2)
      expect(res.updatedTicketsCount).toBe(2)

      expect(optionUpdatePatches).toHaveLength(2)
      expect(optionUpdatePatches[0]?.netSharingPkr).toBe(265_000) // with_flight netSharing 270k - 5k
      expect(optionUpdatePatches[0]?.sharingPkr).toBe(285_000) // with_flight retail 265k + 20k
      expect(optionUpdatePatches[1]?.netSharingPkr).toBe(100_000) // land_only netSharing untouched!

      const tktUpdateQuery = executedSql.find((q) =>
        q.sql.includes("UPDATE group_tickets")
      )
      expect(tktUpdateQuery?.sql).toContain("net_adult_pkr = v.net_adult_pkr")
      expect(tktUpdateQuery?.params).toContain(180_000) // umrah netAdult 181k - 1k
      expect(tktUpdateQuery?.params).toContain(184_000) // umrah retail 180k + 4k
      expect(tktUpdateQuery?.params).toContain(95_500) // ksa netAdult 96k - 500
      expect(tktUpdateQuery?.params).toContain(99_500) // ksa retail 95.5k + 4k
    })
  })

  // covers: AC-4
  describe("AC-4: SAER Portal #1 (portal_6a64a79de34569f29b78f454) E-111 Cutover & Failover", () => {
    it("stages SAER portal_6a64a79de34569f29b78f454 tickets as backup_standby when travelnetwork_mcp is active and fails over to live when inactive", async () => {
      const runCase = async (tvnActive: boolean) => {
        const saerSupplier = makeSupplierRow({
          id: "sup-saer-e111",
          name: "SAER.PK",
          slug: "saer",
          codePrefix: "SAR",
          vendorAdapter: "saer_mcp",
          supplierTier: "consolidator",
          priorityRank: 35,
          defaultPriceBasis: "b2b_net",
          supportsCommissionDeduction: false,
          commissionDeductionPkr: 0,
          ticketUmrahCommissionDeductionPkr: 0,
          ticketOtherCommissionDeductionPkr: 0,
          isActive: true,
        })
        const tvnSupplier = makeSupplierRow({
          id: "sup-tvn-e111",
          name: "Travel Network & Tours",
          slug: "travelnetwork",
          codePrefix: "TVN",
          vendorAdapter: "travelnetwork_mcp",
          isActive: tvnActive,
        })
        const harness = makeIngestHarness([saerSupplier, tvnSupplier])
        await ingestVendorSyncPayloadTx(
          harness.tx,
          {
            schemaVersion: "al-ramlah-vendor-sync/v2.1",
            vendor: "saer",
            exportedAtIso: "2026-12-24T10:00:00.000Z",
            packages: [],
            tickets: [
              makeTvnTicket({
                vendorExternalRef: "saer-tix-portal-12634",
                upstreamSource: "portal_6a64a79de34569f29b78f454",
              }),
            ],
          },
          { autoPublish: true, todayPktIso: "2026-12-24" }
        )
        return harness.insertedTickets[0]
      }

      const activeTicket = await runCase(true)
      expect(activeTicket?.visibilityMode).toBe("backup_standby")

      const failoverTicket = await runCase(false)
      expect(failoverTicket?.visibilityMode).toBe("live")
    })
  })

  // covers: AC-10
  describe("AC-10: Inquiry Snapshot Commission Breakdown & T-061 Staff Redaction", () => {
    it("respects commissionScope on packages and per-category ticket commissions on group_tickets, stripping them for staff/public", async () => {
      // Package breakdown across commission scopes
      const tvnBreakdown = buildSnapshotPricingBreakdown({
        priceBasis: "commission_gross",
        bookingKind: "group_package",
        vendorAdapter: "travelnetwork_mcp",
        packageMode: "with_flight",
        supportsCommissionDeduction: true,
        commissionDeductionPkr: 30_000,
        upstreamSource: "travelnetwork-umrah",
        unitNetPkr: 270_000,
        totalNetPkr: 540_000,
        bedPaxCount: 2,
      })
      expect(tvnBreakdown).toEqual({
        priceBasis: "commission_gross",
        grossPayablePerPaxPkr: 300_000,
        grossPayableTotalPkr: 600_000,
        commissionDeductionPerPaxPkr: 30_000,
        commissionDeductionTotalPkr: 60_000,
        effectiveNetTotalPkr: 540_000,
      })

      const jinnahBreakdown = buildSnapshotPricingBreakdown({
        priceBasis: "public_retail",
        bookingKind: "group_package",
        vendorAdapter: "jinnah_mcp",
        packageMode: "with_flight",
        supportsCommissionDeduction: true,
        commissionDeductionPkr: 20_000,
        upstreamSource: "jinnah",
        unitNetPkr: 250_000,
        totalNetPkr: 250_000,
        bedPaxCount: 1,
      })
      expect(jinnahBreakdown?.commissionDeductionPerPaxPkr).toBe(20_000)
      expect(jinnahBreakdown?.grossPayablePerPaxPkr).toBe(270_000)

      const upskyNonComm = buildSnapshotPricingBreakdown({
        priceBasis: "commission_gross",
        bookingKind: "group_package",
        vendorAdapter: "upsky_mcp",
        packageMode: "with_flight",
        supportsCommissionDeduction: true,
        commissionDeductionPkr: 22_000,
        upstreamSource: "non_commission",
        unitNetPkr: 240_000,
        totalNetPkr: 240_000,
        bedPaxCount: 1,
      })
      expect(upskyNonComm?.commissionDeductionPerPaxPkr).toBe(0)

      // Legacy UpSky commission_gross alias ("upsky_b2b") still resolves commission, while land_only & none-scope stay 0
      const upskyLegacyGross = buildSnapshotPricingBreakdown({
        priceBasis: "commission_gross",
        bookingKind: "group_package",
        vendorAdapter: "upsky_mcp",
        packageMode: "with_flight",
        supportsCommissionDeduction: true,
        commissionDeductionPkr: 5_000,
        upstreamSource: "upsky_b2b",
        unitNetPkr: 245_000,
        totalNetPkr: 490_000,
        bedPaxCount: 2,
      })
      expect(upskyLegacyGross?.commissionDeductionPerPaxPkr).toBe(5_000)
      expect(upskyLegacyGross?.grossPayableTotalPkr).toBe(500_000)

      const saerLandOnlyOrNone = buildSnapshotPricingBreakdown({
        priceBasis: "commission_gross",
        bookingKind: "group_package",
        vendorAdapter: "saer_mcp",
        packageMode: "with_flight",
        supportsCommissionDeduction: true,
        commissionDeductionPkr: 25_000,
        upstreamSource: "saer",
        unitNetPkr: 240_000,
        totalNetPkr: 240_000,
        bedPaxCount: 1,
      })
      expect(saerLandOnlyOrNone?.commissionDeductionPerPaxPkr).toBe(0)

      const tvnLandOnly = buildSnapshotPricingBreakdown({
        priceBasis: "commission_gross",
        bookingKind: "group_package",
        vendorAdapter: "travelnetwork_mcp",
        packageMode: "land_only",
        supportsCommissionDeduction: true,
        commissionDeductionPkr: 30_000,
        upstreamSource: "travelnetwork-umrah",
        unitNetPkr: 140_000,
        totalNetPkr: 140_000,
        bedPaxCount: 1,
      })
      expect(tvnLandOnly?.commissionDeductionPerPaxPkr).toBe(0)

      // Guard: non-ticket-commission vendors strictly resolve 0 even if DB columns carry stale non-zero ints
      for (const nonTicketAdapter of [
        "upsky_mcp",
        "rahimia_mcp",
        "kpt_mcp",
        "jinnah_mcp",
        "tfc_mcp",
        "saer_mcp",
        "skypass_mcp",
      ] as const) {
        expect(
          resolveTicketCommissionDeductionPkr(
            {
              vendorAdapter: nonTicketAdapter,
              supportsCommissionDeduction: true,
              ticketUmrahCommissionDeductionPkr: 3_000,
              ticketOtherCommissionDeductionPkr: 2_000,
            },
            "umrah"
          )
        ).toBe(0)
        expect(
          resolveTicketCommissionDeductionPkr(
            {
              vendorAdapter: nonTicketAdapter,
              supportsCommissionDeduction: true,
              ticketUmrahCommissionDeductionPkr: 3_000,
              ticketOtherCommissionDeductionPkr: 2_000,
            },
            "ksa_one_way"
          )
        ).toBe(0)
      }

      // Ticket snapshot breakdown (Travel Network Umrah 3k vs KSA 2k)
      const tvnSupplier = makeSupplierRow({
        id: "sup-tvn-snap",
        name: "Travel Network & Tours",
        slug: "travelnetwork",
        codePrefix: "TVN",
        vendorAdapter: "travelnetwork_mcp",
      })
      const fakeSnapTx = {
        select: () => ({
          from: (table: unknown) => {
            if (table === schema.suppliers) return makeChainableResult([tvnSupplier])
            if (table === schema.airlines) {
              return makeChainableResult([
                { id: "air-sv", iataCode: "SV", name: "Saudia" },
              ])
            }
            return makeChainableResult([])
          },
        }),
      }

      const umrahSnap = await captureGroupTicketSnapshotTx(
        fakeSnapTx as unknown as TransactionClient,
        {
          ticket: {
            id: "tkt-tvn-umr-1",
            supplierId: tvnSupplier.id,
            airlineId: "air-sv",
            ticketCode: "TVN-12634",
            category: "umrah",
            originCode: "LHE",
            destinationCode: "JED",
            sector: "LHE-JED-LHE",
            isRoundTrip: true,
            outboundFlightNumber: "SV-739",
            outboundDate: "2027-01-15",
            returnFlightNumber: "SV-734",
            returnDate: "2027-01-29",
            totalSeats: 14,
            bookedSeats: 0,
            adultPricePkr: 185_000,
            netAdultPkr: 181_000,
          },
          pax: { adults: 2, children: 0, infants: 0 },
          pricing: {
            unitRetailPkr: 185_000,
            unitNetPkr: 181_000,
            infantRetailPkr: 0,
            infantNetPkr: null,
            totalRetailPkr: 370_000,
            totalNetPkr: 362_000,
          },
          todayPktIso: "2026-12-24",
        }
      )

      expect(umrahSnap.inquirySnapshotJson.vendor?.commissionDeductionPkr).toBe(
        3_000
      )
      expect(umrahSnap.inquirySnapshotJson.pricing.pricingBreakdown).toEqual({
        priceBasis: "commission_gross",
        grossPayablePerPaxPkr: 184_000,
        grossPayableTotalPkr: 368_000,
        commissionDeductionPerPaxPkr: 3_000,
        commissionDeductionTotalPkr: 6_000,
        effectiveNetTotalPkr: 362_000,
      })

      // T-061 redaction for staff & public
      const staffView = sanitizeInquirySnapshotForRole(
        umrahSnap.inquirySnapshotJson,
        "staff"
      )
      expect(staffView?.vendor).toBeNull()
      expect(staffView?.pricing.pricingBreakdown).toBeNull()
      expect(staffView?.pricing.unitNetPkr).toBeNull()
      expect(staffView?.flight?.batchCode).toBe("ART-12634")
    })
  })

  // covers: AC-11
  describe("AC-11: 8-Vendor Runner Transport, State Upgrade & Travel Network Cycle", () => {
    it("registers travelnetwork (:8795, pure HTTP) across RUNNER_VENDOR_KEYS, CLI args, state schema, and executes 2-GET delta sync", async () => {
      expect(RUNNER_VENDOR_KEYS).toHaveLength(12)
      expect(RUNNER_VENDOR_KEYS).toContain("travelnetwork")
      expect(normalizeRunnerVendorKey("tvn")).toBe("travelnetwork")
      expect(normalizeRunnerVendorKey("travel-network")).toBe("travelnetwork")
      expect(normalizeRunnerVendorKey("travelnetwork_mcp")).toBe("travelnetwork")

      const parsedCli = parseVendorSyncCliArgs([
        "run",
        "--vendor",
        "tvn",
        "--manual",
      ])
      expect(parsedCli.vendor).toBe("travelnetwork")

      // Validation schemas accept travelnetwork
      expect(
        vendorSyncRunLogSchema.parse({
          runId: "run-tvn-1",
          vendor: "travelnetwork",
          triggerKind: "manual",
          phase: "phase1_fast",
          status: "succeeded",
        }).vendor
      ).toBe("travelnetwork")
      expect(
        alRamlahVendorSyncPayloadV2Schema.safeParse({
          schemaVersion: "al-ramlah-vendor-sync/v2.1",
          vendor: "travelnetwork",
          exportedAtIso: "2026-12-24T10:00:00.000Z",
          pricingModel: {
            priceBasis: "commission_gross",
            supportsCommissionDeduction: true,
            commissionAppliedPkr: 30_000,
            ticketUmrahCommissionAppliedPkr: 3_000,
            ticketOtherCommissionAppliedPkr: 2_000,
          },
          packages: [makeTvnPackage()],
          tickets: [makeTvnTicket()],
        }).success
      ).toBe(true)
      expect(
        vendorSyncEnvelopeSchema.safeParse({
          schemaVersion: "al-ramlah-vendor-sync/v2.1",
          vendor: "travelnetwork",
          exportedAtIso: "2026-12-24T10:00:00.000Z",
          packages: [],
          tickets: [],
        }).success
      ).toBe(true)

      // Legacy 7-vendor state upgrades cleanly with travelnetwork slot
      const upgradedState = vendorSyncStateSchema.parse({
        schemaVersion: 1,
        vendors: {
          upsky: {},
          rahimia: {},
          skypass: {},
          kpt: {},
          jinnah: {},
          saer: {},
          tfc: {},
        },
      })
      expect(upgradedState.vendors.travelnetwork.cooldownUntilIso).toBeNull()

      const homeDir = makeTempHome()
      const cfg = resolveVendorMcpConfigs({ homeDir }).travelnetwork
      expect(cfg.port).toBe(8795)
      expect(cfg.tokenHeader).toBe("x-travelnetwork-token")
      expect(cfg.healthName).toBe("travelnetwork-mcp")
      expect(cfg.exportMethod).toBe("exportAlramlah")
      expect(cfg.usesCdp).toBe(false)

      // Full orchestrator cycle for --vendor=travelnetwork
      const paths = resolveVendorSyncPaths({ homeDir })
      let tvnCalls = 0
      let capturedTvnSummaryOpts: Record<string, unknown> | undefined
      const postedChunks: Array<Record<string, unknown>> = []
      const empty = (
        vendor: AlRamlahVendorSyncPayloadV2["vendor"]
      ): AlRamlahVendorSyncPayloadV2 => ({
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor,
        exportedAtIso: "2026-12-24T10:00:00.000Z",
        packages: [],
        tickets: [],
      })
      const fakeTransport: VendorMcpTransport = {
        getEndpointConfig: (v) => resolveVendorMcpConfigs({ homeDir })[v],
        readCooldown: () => ({
          active: false,
          cooldownUntilIso: null,
          reason: null,
          source: null,
        }),
        fetchSaerSummary: async () => ({ ...empty("saer"), ticketsComplete: true }),
        fetchSaerDeepFlights: async () => ({
          ...empty("saer"),
          failedFlightIds: [],
          ticketsComplete: true,
        }),
        fetchUpskySummary: async () => empty("upsky"),
        fetchUpskyCategoryTickets: async () => empty("upsky"),
        fetchUpskyHotelRates: async () => empty("upsky"),
        fetchTfcSummary: async () => empty("tfctours"),
        fetchTfcCalculatorCatalog: async () => empty("tfctours"),
        fetchJinnahGroupsSnapshot: async () => empty("jinnah"),
        fetchJinnahPackagesPage: async (page) => ({
          payload: empty("jinnah"),
          pagination: { page, pageSize: 60, totalPages: 1, total: 0 },
        }),
        fetchRahimiaSummary: async () => empty("rahimia"),
        fetchTravelNetworkSummary: async (_todayPkt, _callOpts, summaryOpts) => {
          tvnCalls += 1
          capturedTvnSummaryOpts = summaryOpts as
            | Record<string, unknown>
            | undefined
          return {
            schemaVersion: "al-ramlah-vendor-sync/v2.1",
            vendor: "travelnetwork",
            exportedAtIso: "2026-12-24T10:00:00.000Z",
            pricingModel: {
              priceBasis: "commission_gross",
              supportsCommissionDeduction: true,
              commissionAppliedPkr: 30_000,
              ticketUmrahCommissionAppliedPkr: 3_000,
              ticketOtherCommissionAppliedPkr: 2_000,
            },
            packages: [makeTvnPackage()],
            tickets: [makeTvnTicket()],
          }
        },
      }

      const execRes = await executeVendorSyncCommand(
        parseVendorSyncCliArgs([
          "run",
          "--vendor=travelnetwork",
          "--manual",
          "--force-hours",
        ]),
        {
          homeDir,
          paths,
          transport: fakeTransport,
          syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
          syncTokenOverride: "test-token-123456789012345678901234",
          fetchLiveConfig: true,
          reportRunTelemetry: false,
          sleepFn: async () => undefined,
          logOutput: () => undefined,
          fetchImpl: async (url, init) => {
            const urlStr = String(url)
            if (urlStr.endsWith("/api/admin/vendor-sync/config")) {
              return new Response(
                JSON.stringify({
                  success: true,
                  vendors: [
                    {
                      vendor: "travelnetwork",
                      isActive: true,
                      autoPublishPackages: true,
                      autoPublishTickets: true,
                      commissionDeductionPkr: 28_000,
                      ticketUmrahCommissionDeductionPkr: 3_500,
                      ticketOtherCommissionDeductionPkr: 2_500,
                    },
                  ],
                  syncSettings: {
                    globalEnabled: true,
                    windowStartPkt: "09:00",
                    windowEndPkt: "23:00",
                    cadenceMinutes: 45,
                  },
                }),
                { status: 200 }
              )
            }
            if (urlStr.endsWith("/api/admin/vendor-sync")) {
              postedChunks.push(
                JSON.parse(String(init?.body ?? "{}")) as Record<
                  string,
                  unknown
                >
              )
              return new Response(
                JSON.stringify({
                  success: true,
                  summary: {
                    autoPublishedPackages: 1,
                    autoPublishedTickets: 1,
                    quarantinedCount: 0,
                  },
                }),
                { status: 200 }
              )
            }
            return new Response(JSON.stringify({ ok: true }), { status: 200 })
          },
        }
      )

      expect(execRes.ok).toBe(true)
      expect(tvnCalls).toBe(1)
      expect(capturedTvnSummaryOpts).toEqual({
        includeCalculatorCatalog: true,
        packageCommissionPkr: 28_000,
        ticketUmrahCommissionPkr: 3_500,
        ticketOtherCommissionPkr: 2_500,
      })
      expect(execRes.outcomes.travelnetwork?.status).toBe("synced")
      expect(postedChunks.length).toBeGreaterThanOrEqual(2)
      expect(postedChunks.every((c) => c.vendor === "travelnetwork")).toBe(true)
      const tktChunk = postedChunks.find(
        (c) => Array.isArray(c.tickets) && c.tickets.length > 0
      )
      expect(
        (tktChunk?.pricingModel as Record<string, unknown>)
          ?.ticketUmrahCommissionAppliedPkr
      ).toBe(3_000)
      expect(
        (tktChunk?.pricingModel as Record<string, unknown>)
          ?.ticketOtherCommissionAppliedPkr
      ).toBe(2_000)
    })
  })
})
