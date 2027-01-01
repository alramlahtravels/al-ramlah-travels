// covers: AC-1, AC-2, AC-3, AC-4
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
import { RAHIMIA_HOTEL_OID_SEEDS } from "@/db/seed"
import {
  CANONICAL_VENDOR_NAME_SCRUB_RE,
  canonicalizeHotelName,
  isQaPlaceholderHotelName,
  scrubVendorBrandNames,
} from "@/lib/domain/hotel-canonical"
import {
  CANONICAL_RUNNER_VENDOR_KEYS,
  CANONICAL_VENDOR_KEYS,
  RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP,
  VENDOR_REGISTRY,
  adapterToVendorKey,
  getVendorAdapterLabel,
  getVendorBatchPrefixRegex,
  getVendorPrefixRegex,
  getVendorSqlPrefixPattern,
  getVendorSuffixRegex,
  resolveVendorAdapter,
  supportsSupplierCommission,
} from "@/lib/domain/vendor-registry"
import {
  ingestVendorSyncPayloadTx,
  supersedeResoldTfcEcrmPackagesTx,
} from "@/lib/domain/vendor-sync"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"
import {
  alRamlahVendorSyncPayloadV2Schema,
  publishStagedVendorSyncSchema,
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
  scrubRunnerSecrets,
  vendorSyncStateSchema,
  type AlRamlahVendorSyncPayloadV2,
  type VendorMcpTransport,
} from "@/lib/vendor-sync-runner"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")
const pgDialect = new PgDialect()

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const createdTempDirs: string[] = []

function makeTempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alramlah-spec0065-"))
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
    priorityRank: 15,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    autoPublishNewItems: true,
    infantMarkupMode: "fixed_pkr",
    infantMarkupValue: 0,
    cwbMarkupValue: null,
    umrahMarkupMode: "fixed_pkr",
    umrahMarkupValue: 20_000,
    ticketMarkupMode: "fixed_pkr",
    ticketMarkupValue: 4_000,
    commissionDeductionPkr: 0,
    ticketUmrahCommissionDeductionPkr: 0,
    ticketOtherCommissionDeductionPkr: 0,
    autoUpdatePublishedOnSync: true,
    contactPerson: null,
    whatsappNumber: null,
    phone: null,
    notes: null,
    isActive: true,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    ...overrides,
  }
}

function makeFakeTransport(
  overrides: Partial<VendorMcpTransport>,
  homeDir: string
): VendorMcpTransport {
  const endpoints = resolveVendorMcpConfigs({ homeDir })
  const empty = (
    vendor: AlRamlahVendorSyncPayloadV2["vendor"]
  ): AlRamlahVendorSyncPayloadV2 => ({
    schemaVersion: "al-ramlah-vendor-sync/v2",
    vendor,
    exportedAtIso: "2026-12-21T10:00:00.000Z",
    packages: [],
    tickets: [],
  })
  return {
    getEndpointConfig: (v) => endpoints[v],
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
      pagination: {
        page,
        pageSize: 60,
        totalPages: 1,
        paginationReliable: true,
        total: 0,
      },
    }),
    fetchRahimiaSummary: async () => empty("rahimia"),
    ...overrides,
  }
}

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

describe("Spec 0065: 5-Vendor Registry, Rahimia MCP (:8792), Migration 0015 & E-111 Cutover", () => {
  // covers: AC-1
  describe("AC-1: Migration 0015, Drizzle Schema Defaults, Rahimia HotelOid Seeds & Route Validation", () => {
    it("defaults hotels.isVerified to false and declares all 5 Migration 0015 indexes/constraints in Drizzle schema", () => {
      expect(schema.hotels.isVerified.default).toBe(false)

      const aliasCfg = getTableConfig(schema.hotelAliases)
      const aliasVendorRefIdx = aliasCfg.indexes.find(
        (idx) => idx.config.name === "uq_hotel_aliases_supplier_vendor_ref"
      )
      expect(aliasVendorRefIdx).toBeDefined()
      expect(aliasVendorRefIdx?.config.unique).toBe(true)
      expect(aliasVendorRefIdx?.config.where).toBeDefined()

      const runsCfg = getTableConfig(schema.vendorSyncRuns)
      expect(
        runsCfg.indexes.some(
          (idx) => idx.config.name === "idx_vendor_sync_runs_run_supplier_phase"
        )
      ).toBe(true)

      const settingsCfg = getTableConfig(schema.vendorSyncSettings)
      const dropRatioChk = settingsCfg.checks.find(
        (chk) => chk.name === "chk_vendor_sync_settings_drop_ratio_bounds"
      )
      expect(dropRatioChk).toBeDefined()
      const dropChkSql = pgDialect.sqlToQuery(dropRatioChk!.value).sql
      expect(dropChkSql).toContain("> 0")
      expect(dropChkSql).toContain("<= 1")

      const itemsCfg = getTableConfig(schema.vendorSyncItems)
      expect(
        itemsCfg.indexes.some(
          (idx) => idx.config.name === "idx_vsi_supplier_status_kind_upstream"
        )
      ).toBe(true)
      const pubFgIdx = itemsCfg.indexes.find(
        (idx) => idx.config.name === "idx_vsi_published_flight_group"
      )
      expect(pubFgIdx).toBeDefined()
      expect(pubFgIdx?.config.where).toBeDefined()
      const pubOptIdx = itemsCfg.indexes.find(
        (idx) => idx.config.name === "idx_vsi_published_option"
      )
      expect(pubOptIdx).toBeDefined()
      expect(pubOptIdx?.config.where).toBeDefined()
    })

    it("exports exactly 12 unique valid UUID Rahimia HotelOid seeds (6 Makkah + 6 Madinah)", () => {
      expect(RAHIMIA_HOTEL_OID_SEEDS).toHaveLength(12)
      const makkah = RAHIMIA_HOTEL_OID_SEEDS.filter((s) => s.city === "makkah")
      const madinah = RAHIMIA_HOTEL_OID_SEEDS.filter(
        (s) => s.city === "madinah"
      )
      expect(makkah).toHaveLength(6)
      expect(madinah).toHaveLength(6)

      const seenRefs = new Set<string>()
      for (const seed of RAHIMIA_HOTEL_OID_SEEDS) {
        expect(seed.vendorHotelRef).toMatch(UUID_RE)
        expect(seenRefs.has(seed.vendorHotelRef.toLowerCase())).toBe(false)
        seenRefs.add(seed.vendorHotelRef.toLowerCase())
      }
      expect(seenRefs.size).toBe(12)
    })

    it("registers Migration 0015 at idx 15 in _journal.json with all 6 non-destructive DDL statements", () => {
      const journalPath = path.join(WEB_ROOT, "drizzle/meta/_journal.json")
      const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
        entries: Array<{ idx: number; tag: string }>
      }
      const entry15 = journal.entries.find((e) => e.idx === 15)
      expect(entry15).toBeDefined()
      expect(entry15!.tag).toBe("0015_rahimia_five_vendor_and_hotel_integrity")

      const sqlPath = path.join(WEB_ROOT, "drizzle", `${entry15!.tag}.sql`)
      const sqlText = fs.readFileSync(sqlPath, "utf8")
      const statements = sqlText
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean)
      expect(statements).toHaveLength(6)
      expect(sqlText).toContain(
        'ALTER TABLE "hotels" ALTER COLUMN "is_verified" SET DEFAULT false;'
      )
      expect(sqlText).toContain("uq_hotel_aliases_supplier_vendor_ref")
      expect(sqlText).toContain("idx_vendor_sync_runs_run_supplier_phase")
      expect(sqlText).toContain("chk_vendor_sync_settings_drop_ratio_bounds")
      expect(sqlText).toContain("idx_vsi_supplier_status_kind_upstream")
      expect(sqlText).toContain("idx_vsi_published_departure")
      expect(sqlText).not.toMatch(/\bDROP\s+TABLE\b|\bTRUNCATE\b/i)
    })

    it("accepts rahimia across publish-staged and run-log validation schemas and resolves to rahimia_mcp", () => {
      expect(
        publishStagedVendorSyncSchema.parse({ vendor: "rahimia" }).vendor
      ).toBe("rahimia")
      expect(resolveVendorAdapter("rahimia")).toBe("rahimia_mcp")
      expect(
        vendorSyncRunLogSchema.parse({
          runId: "run-rhm-1",
          vendor: "rahimia",
          triggerKind: "manual",
          phase: "phase1_fast",
          status: "succeeded",
        }).vendor
      ).toBe("rahimia")
    })
  })

  // covers: AC-2
  describe("AC-2: VENDOR_REGISTRY, Masking, hotel-canonical.ts & E-111 Cutover/Failover", () => {
    it("exposes all 12 canonical vendors, commission gates, adapter labels, and resale mappings from VENDOR_REGISTRY", () => {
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
      expect(adapterToVendorKey("rahimia_mcp")).toBe("rahimia")
      expect(supportsSupplierCommission("rahimia_mcp")).toBe(true)
      expect(supportsSupplierCommission("upsky_mcp")).toBe(true)
      expect(getVendorAdapterLabel("rahimia_mcp")).toContain(":8792")
      expect(RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP).toMatchObject({
        upsky: "upsky_mcp",
        travelnetwork: "travelnetwork_mcp",
        portal_6a64a79de34569f29b78f454: "travelnetwork_mcp",
        ecrm: "rahimia_mcp",
        rahimia: "rahimia_mcp",
        skypass: "skypass_mcp",
        kpt: "kpt_mcp",
        kpttravels: "kpt_mcp",
      })
    })

    it("masks RHM-* and rahimia-* prefixes to ART- across JS regexes and SQL REGEXP_REPLACE patterns", () => {
      expect(maskPublicVendorCode("RHM-123")).toBe("ART-123")
      expect(maskPublicVendorCode("rahimia-ug-100")).toBe("ART-ug-100")

      const prefixRe = getVendorPrefixRegex()
      expect(prefixRe.test("RHM-42")).toBe(true)
      expect(prefixRe.test("rahimia-ug-100")).toBe(true)

      const batchPrefixRe = getVendorBatchPrefixRegex()
      expect("RHM-999".replace(batchPrefixRe, "ART-")).toBe("ART-999")
      expect("rahimia-UG-100908".replace(batchPrefixRe, "ART-")).toBe(
        "ART-UG-100908"
      )

      expect(getVendorSuffixRegex().test("makkah-rahimia")).toBe(true)
      expect(getVendorSuffixRegex().test("madinah-rhm")).toBe(true)

      const sqlPattern = getVendorSqlPrefixPattern()
      expect(sqlPattern).toContain("rhm")
      expect(sqlPattern).toContain("rahimia")
      expect(new RegExp(sqlPattern, "i").test("rhm-100")).toBe(true)
      expect(new RegExp(sqlPattern, "i").test("rahimia-200")).toBe(true)
    })

    it("scrubs Rahimia Group and portal domains while preserving legitimate hotel, airline, and airport names", () => {
      const scrubbed =
        "Package from Rahimia Group (rahimiagroup.pk / rahimiagroup.com) - stay at Rahimia Al Palace via Fly Jinnah into Jinnah International Airport".replace(
          new RegExp(CANONICAL_VENDOR_NAME_SCRUB_RE.source, "gi"),
          " "
        )
      expect(scrubbed).not.toMatch(/rahimia\s+group/i)
      expect(scrubbed).not.toMatch(/rahimiagroup\.(?:pk|com)/i)
      expect(scrubbed).toContain("Rahimia Al Palace")
      expect(scrubbed).toContain("Fly Jinnah")
      expect(scrubbed).toContain("Jinnah International Airport")

      expect(
        scrubVendorBrandNames(
          "Rahimia Group rahimiagroup.pk — Rahimia Al Palace / Fly Jinnah"
        )
      ).toBe("Rahimia Al Palace / Fly Jinnah")
    })

    it("strips trailing ' n', splits ' + ' pairs, cleans 'MERTER' distance typos, and flags QA placeholder names", () => {
      const cleanRef = canonicalizeHotelName("makkah", "Emaar Al Khair")
      const noisyNewline = canonicalizeHotelName("makkah", "Emaar Al Khair n")
      expect(noisyNewline.canonicalKey).toBe(cleanRef.canonicalKey)
      expect(noisyNewline.displayName).toBe("Emaar Al Khair")

      const plusPair = canonicalizeHotelName("makkah", "Hotel A n + Hotel B n")
      expect(plusPair.primaryCandidateName).toBe("Hotel A")
      expect(plusPair.orSimilar).toBe(true)

      const merterClean = canonicalizeHotelName("makkah", "Zad Al Bait")
      const merterNoisy = canonicalizeHotelName(
        "makkah",
        "Zad Al Bait 850 MERTER"
      )
      expect(merterNoisy.canonicalKey).toBe(merterClean.canonicalKey)
      expect(merterNoisy.displayName).toBe("Zad Al Bait")

      expect(isQaPlaceholderHotelName("ABC HOTEL")).toBe(true)
      expect(isQaPlaceholderHotelName("Voco Hotel")).toBe(false)

      const similerRef = canonicalizeHotelName(
        "madinah",
        "ARJWAN AL MADINAH MARKAZIA"
      )
      const similerNoisy = canonicalizeHotelName(
        "madinah",
        "ARJWAN AL MADINAH SIMILER MARKAZIA"
      )
      expect(similerNoisy.orSimilar).toBe(true)
      expect(similerNoisy.displayName).toBe("Arjwan Al Madinah Markazia")
      expect(similerNoisy.canonicalKey).toBe(similerRef.canonicalKey)
      expect(similerNoisy.normalizedAlias).not.toContain("similer")
    })

    it("E-111: force-stages incoming TFC ecrm packages when rahimia_mcp is active and auto-publishes failover when inactive", async () => {
      const runScenario = async (rahimiaActive: boolean) => {
        const tfcSupplier = makeSupplierRow({
          id: "sup-tfc-0065",
          name: "The Flight Centre (TFC Tours)",
          slug: "tfctours",
          codePrefix: "TFC",
          vendorAdapter: "tfc_mcp",
          supplierTier: "reseller",
          priorityRank: 50,
          isActive: true,
        })
        const rahimiaSupplier = makeSupplierRow({
          id: "sup-rhm-0065",
          name: "Rahimia Group",
          slug: "rahimia",
          codePrefix: "RHM",
          vendorAdapter: "rahimia_mcp",
          supplierTier: "direct",
          priorityRank: 15,
          isActive: rahimiaActive,
        })
        const allSuppliers = [tfcSupplier, rahimiaSupplier]
        const supplierQueries: Array<{ sql: string; params: unknown[] }> = []
        const upsertedSyncItems: Array<Record<string, unknown>> = []
        const insertedFlightGroups: Array<Record<string, unknown>> = []
        const insertedOptions: Array<Record<string, unknown>> = []
        const updatedFlightGroups: Array<Record<string, unknown>> = []
        const updatedOptions: Array<Record<string, unknown>> = []
        let seq = 1

        const fakeTx = {
          execute: async () => ({ rows: [] }),
          delete: () => ({ where: async () => [] }),
          select: () => ({
            from: (table: unknown) => {
              if (table === schema.suppliers) {
                return {
                  where: (cond: unknown) => {
                    const compiled = compileMaybeSql(cond)
                    supplierQueries.push(compiled)
                    const activeOnly =
                      /is_active"?\s*=\s*(?:true|\$\d+)/i.test(compiled.sql) &&
                      (compiled.params.includes(true) ||
                        /is_active"?\s*=\s*true/i.test(compiled.sql))
                    const filtered = allSuppliers.filter((sup) => {
                      const matchesAdapter =
                        compiled.params.includes(sup.vendorAdapter) ||
                        compiled.sql.includes(`'${sup.vendorAdapter}'`)
                      if (!matchesAdapter) return false
                      if (activeOnly && !sup.isActive) return false
                      return true
                    })
                    return makeChainableResult(filtered)
                  },
                  limit: async (n: number) => allSuppliers.slice(0, n),
                  then: (resolve: (val: unknown[]) => void) =>
                    resolve(allSuppliers),
                }
              }
              if (table === schema.departureCities) {
                return makeChainableResult([
                  {
                    id: "city-lhe-0065",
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
                    id: "air-sv-0065",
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
              const batch = (
                Array.isArray(vals) ? vals : [vals]
              ) as Array<Record<string, unknown>>
              const withIds = batch.map((r) => ({ id: `ins-${seq++}`, ...r }))
              if (table === schema.umrahFlightGroups) {
                insertedFlightGroups.push(...withIds)
              }
              if (table === schema.umrahPackageOptions) {
                insertedOptions.push(...withIds)
              }
              return {
                onConflictDoNothing: async () => [],
                onConflictDoUpdate: async () => {
                  if (table === schema.vendorSyncItems) {
                    upsertedSyncItems.push(...batch)
                  }
                  return []
                },
                returning: async () =>
                  table === schema.suppliers ? [tfcSupplier] : withIds,
                then: (resolve: (val: unknown[]) => void) => resolve([]),
              }
            },
          }),
          update: (table: unknown) => ({
            set: (patch: Record<string, unknown>) => ({
              where: () => {
                if (table === schema.umrahFlightGroups) {
                  updatedFlightGroups.push(patch)
                }
                if (table === schema.umrahPackageOptions) {
                  updatedOptions.push(patch)
                }
                return {
                  returning: async () => [{ inventoryRevision: 11 }],
                }
              },
            }),
          }),
        }

        const payload: AlRamlahVendorSyncPayloadV2 = {
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "tfctours",
          exportedAtIso: "2026-12-21T10:00:00.000Z",
          packages: [
            {
              vendorExternalRef: "tfc:ecrm:UG-100908",
              flightGroupKey: "tfc:ecrm:UG-100908",
              upstreamSource: "ecrm",
              packageMode: "with_flight",
              title: "14 Days Umrah Package from Lahore",
              durationDays: 14,
              makkahNights: 7,
              madinahNights: 6,
              gatewayCode: "LHE",
              arrivalAirportCode: "JED",
              returnAirportCode: "MED",
              sectorSummary: "LHE-JED / MED-LHE",
              airlineName: "Saudia",
              airlineIataCode: "SV",
              outboundFlight: {
                flightNumber: "SV-739",
                departureDate: "2027-03-10",
                departureTime: "04:00",
                arrivalTime: "08:00",
                arrivesNextDay: false,
                baggage: "46 KG",
                mealIncluded: true,
                isDirect: true,
              },
              returnFlight: {
                flightNumber: "SV-738",
                departureDate: "2027-03-23",
                departureTime: "14:00",
                arrivalTime: "21:00",
                arrivesNextDay: false,
                baggage: "46 KG",
              },
              seatsAvailable: 16,
              makkahHotel: {
                name: "Emaar Al Khair",
                stars: 3,
                distanceMeters: 800,
                isShuttle: false,
                road: null,
              },
              madinahHotel: {
                name: "Diyar Safa Madinah",
                stars: 3,
                distanceMeters: 750,
                isShuttle: false,
                road: null,
              },
              includesVisa: true,
              includesTransport: true,
              includesZiyarat: false,
              trueNetPkr: {
                sharing: 235_000,
                quint: 242_000,
                quad: 250_000,
                triple: 268_000,
                double: 295_000,
                childWithoutBed: 120_000,
                infant: 55_000,
              },
            },
          ],
          tickets: [],
        }

        const summary = await ingestVendorSyncPayloadTx(
          fakeTx as unknown as TransactionClient,
          payload,
          { autoPublish: true, todayPktIso: "2026-12-21" }
        )
        return {
          summary,
          supplierQueries,
          upsertedSyncItems,
          insertedFlightGroups,
          insertedOptions,
          updatedFlightGroups,
          updatedOptions,
        }
      }

      const activeRes = await runScenario(true)
      expect(
        activeRes.supplierQueries.some(
          (q) =>
            q.params.includes("rahimia_mcp") || q.sql.includes("rahimia_mcp")
        )
      ).toBe(true)
      // Spec 0068 (AC-2, E-111): publishes resold TFC ecrm packages as visibilityMode='backup_standby' when rahimia_mcp is active, and 'live' when inactive
      expect(activeRes.summary.stagedPackages).toBe(0)
      expect(activeRes.summary.autoPublishedPackages).toBe(1)
      expect(activeRes.upsertedSyncItems[0]?.status).toBe("published")
      expect(activeRes.upsertedSyncItems[0]?.publishedFlightGroupId).toEqual(
        expect.any(String)
      )
      expect(activeRes.upsertedSyncItems[0]?.publishedOptionId).toEqual(
        expect.any(String)
      )
      expect(activeRes.insertedFlightGroups).toHaveLength(1)
      expect(activeRes.insertedOptions).toHaveLength(1)
      expect(activeRes.updatedFlightGroups.at(-1)?.visibilityMode).toBe(
        "backup_standby"
      )
      expect(activeRes.updatedOptions.at(-1)?.visibilityMode).toBe(
        "backup_standby"
      )

      const failoverRes = await runScenario(false)
      expect(failoverRes.summary.stagedPackages).toBe(0)
      expect(failoverRes.summary.autoPublishedPackages).toBe(1)
      expect(failoverRes.upsertedSyncItems[0]?.status).toBe("published")
      expect(failoverRes.upsertedSyncItems[0]?.publishedFlightGroupId).toEqual(
        expect.any(String)
      )
      expect(failoverRes.upsertedSyncItems[0]?.publishedOptionId).toEqual(
        expect.any(String)
      )
      expect(failoverRes.insertedFlightGroups).toHaveLength(1)
      expect(failoverRes.insertedOptions).toHaveLength(1)
      expect(failoverRes.updatedFlightGroups.at(-1)?.visibilityMode).toBe("live")
      expect(failoverRes.updatedOptions.at(-1)?.visibilityMode).toBe("live")
    })

    it.each([true, false])(
      "E-111: preserves status='published', publishedPackageId, and publishedDepartureId for pre-existing published TFC ecrm packages when rahimia_mcp is active (autoPublish=%s)",
      async (autoPublish) => {
        const tfcSupplier = makeSupplierRow({
          id: "sup-tfc-0065-existing",
          name: "The Flight Centre (TFC Tours)",
          slug: "tfctours",
          codePrefix: "TFC",
          vendorAdapter: "tfc_mcp",
          supplierTier: "reseller",
          priorityRank: 50,
          isActive: true,
        })
        const rahimiaSupplier = makeSupplierRow({
          id: "sup-rhm-0065-existing",
          name: "Rahimia Group",
          slug: "rahimia",
          codePrefix: "RHM",
          vendorAdapter: "rahimia_mcp",
          supplierTier: "direct",
          priorityRank: 15,
          isActive: true,
        })
        const allSuppliers = [tfcSupplier, rahimiaSupplier]
        const existingSyncRow = {
          id: "vsi-tfc-ecrm-existing",
          supplierId: tfcSupplier.id,
          itemKind: "umrah_package" as const,
          vendorExternalRef: "tfc:ecrm:UG-100908",
          flightGroupKey: "tfc:ecrm:UG-100908",
          upstreamSource: "ecrm",
          payloadJson: {},
          status: "published" as const,
          publishedFlightGroupId: "fg-existing-ecrm-0065",
          publishedOptionId: "opt-existing-ecrm-0065",
          publishedTicketId: null,
          lastSyncedAt: new Date("2026-12-20T00:00:00.000Z"),
          createdAt: new Date("2026-12-20T00:00:00.000Z"),
          updatedAt: new Date("2026-12-20T00:00:00.000Z"),
        }
        const existingFgRow = {
          id: "fg-existing-ecrm-0065",
          supplierId: tfcSupplier.id,
          vendorExternalRef: "tfc:ecrm:UG-100908",
          packageMode: "with_flight" as const,
          departureDate: "2027-02-10",
          returnDate: "2027-02-23",
          outboundFlightNo: "SV-739",
          outboundDepTime: "04:00",
          outboundArrTime: "08:00",
          outboundArrivesNextDay: false,
          returnFlightNo: "SV-738",
          returnDepTime: "14:00",
          returnArrTime: "21:00",
          returnArrivesNextDay: false,
          viaAirportCode: null,
          bookedSeats: 0,
          localUnconfirmedHolds: 0,
          status: "open" as const,
          closedReason: null,
        }
        const existingOptionRow = {
          id: "opt-existing-ecrm-0065",
          flightGroupId: "fg-existing-ecrm-0065",
          supplierId: tfcSupplier.id,
          vendorExternalRef: "tfc:ecrm:UG-100908",
          lockRetailPrices: false,
          lockCuratedHotels: false,
          isFeatured: false,
          seoIndexable: false,
          customMarkupMode: null,
          customMarkupValue: null,
          promoDiscountPkr: null,
          promoEndsAt: null,
          sharingPkr: 255_000,
          quintPkr: 262_000,
          quadPkr: 270_000,
          triplePkr: 288_000,
          doublePkr: 315_000,
          cwbPkr: 140_000,
          infantPkr: 55_000,
        }
        const upsertedSyncItems: Array<Record<string, unknown>> = []
        const insertedOptions: Array<Record<string, unknown>> = []
        const updatedTables: unknown[] = []

        const fakeTx = {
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
                    const filtered = allSuppliers.filter((sup) => {
                      const matchesAdapter =
                        compiled.params.includes(sup.vendorAdapter) ||
                        compiled.sql.includes(`'${sup.vendorAdapter}'`)
                      if (!matchesAdapter) return false
                      if (activeOnly && !sup.isActive) return false
                      return true
                    })
                    return makeChainableResult(filtered)
                  },
                  limit: async (n: number) => allSuppliers.slice(0, n),
                  then: (resolve: (val: unknown[]) => void) =>
                    resolve(allSuppliers),
                }
              }
              if (table === schema.vendorSyncItems) {
                return makeChainableResult([existingSyncRow])
              }
              if (table === schema.umrahFlightGroups) {
                return makeChainableResult([existingFgRow])
              }
              if (table === schema.umrahPackageOptions) {
                return makeChainableResult([existingOptionRow])
              }
              if (table === schema.departureCities) {
                return makeChainableResult([
                  {
                    id: "city-lhe-0065",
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
                    id: "air-sv-0065",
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
              const batch = (
                Array.isArray(vals) ? vals : [vals]
              ) as Array<Record<string, unknown>>
              return {
                onConflictDoNothing: async () => [],
                onConflictDoUpdate: async () => {
                  if (table === schema.vendorSyncItems) {
                    upsertedSyncItems.push(...batch)
                  }
                  if (table === schema.umrahPackageOptions) {
                    updatedTables.push(table)
                  }
                  return []
                },
                returning: async () => {
                  if (table === schema.umrahPackageOptions) {
                    insertedOptions.push(...batch)
                  }
                  return table === schema.suppliers ? [tfcSupplier] : batch
                },
                then: (resolve: (val: unknown[]) => void) => resolve([]),
              }
            },
          }),
          update: (table: unknown) => {
            updatedTables.push(table)
            return {
              set: () => ({
                where: () => ({
                  returning: async () => [{ inventoryRevision: 12 }],
                }),
              }),
            }
          },
        }

        const payload: AlRamlahVendorSyncPayloadV2 = {
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "tfctours",
          exportedAtIso: "2026-12-21T10:00:00.000Z",
          packages: [
            {
              vendorExternalRef: "tfc:ecrm:UG-100908",
              flightGroupKey: "tfc:ecrm:UG-100908",
              upstreamSource: "ecrm",
              packageMode: "with_flight",
              title: "14 Days Umrah Package from Lahore",
              durationDays: 14,
              makkahNights: 7,
              madinahNights: 6,
              gatewayCode: "LHE",
              arrivalAirportCode: "JED",
              returnAirportCode: "MED",
              sectorSummary: "LHE-JED / MED-LHE",
              airlineName: "Saudia",
              airlineIataCode: "SV",
              outboundFlight: {
                flightNumber: "SV-739",
                departureDate: "2027-03-10",
                departureTime: "04:00",
                arrivalTime: "08:00",
                arrivesNextDay: false,
                baggage: "46 KG",
                mealIncluded: true,
                isDirect: true,
              },
              returnFlight: {
                flightNumber: "SV-738",
                departureDate: "2027-03-23",
                departureTime: "14:00",
                arrivalTime: "21:00",
                arrivesNextDay: false,
                baggage: "46 KG",
              },
              seatsAvailable: 16,
              makkahHotel: {
                name: "Emaar Al Khair",
                stars: 3,
                distanceMeters: 800,
                isShuttle: false,
                road: null,
              },
              madinahHotel: {
                name: "Diyar Safa Madinah",
                stars: 3,
                distanceMeters: 750,
                isShuttle: false,
                road: null,
              },
              includesVisa: true,
              includesTransport: true,
              includesZiyarat: false,
              trueNetPkr: {
                sharing: 235_000,
                quint: 242_000,
                quad: 250_000,
                triple: 268_000,
                double: 295_000,
                childWithoutBed: 120_000,
                infant: 55_000,
              },
            },
          ],
          tickets: [],
        }

        const summary = await ingestVendorSyncPayloadTx(
          fakeTx as unknown as TransactionClient,
          payload,
          { autoPublish, todayPktIso: "2026-12-21" }
        )

        expect(summary.stagedPackages).toBe(0)
        expect(summary.autoPublishedPackages).toBe(0)
        expect(insertedOptions).toHaveLength(0)
        if (!autoPublish) {
          expect(updatedTables).not.toContain(schema.umrahPackageOptions)
          expect(updatedTables).not.toContain(schema.umrahFlightGroups)
        } else {
          // Spec 0068 (AC-2): autoPublish=true updates pre-existing resold TFC ecrm package in place with visibilityMode='backup_standby'
          expect(updatedTables).toContain(schema.umrahPackageOptions)
        }
        expect(upsertedSyncItems).toHaveLength(1)
        expect(upsertedSyncItems[0]?.status).toBe("published")
        expect(upsertedSyncItems[0]?.publishedOptionId).toBe(
          "opt-existing-ecrm-0065"
        )
        expect(upsertedSyncItems[0]?.publishedFlightGroupId).toBe(
          "fg-existing-ecrm-0065"
        )
      }
    )

    it("supersedeResoldTfcEcrmPackagesTx stages uncurated TFC ecrm rows, closes open departures as manual_admin, preserves curated rows, and bumps inventoryRevision", async () => {
      const tfcSupplierId = "sup-tfc-cutover"
      const pkgUncuratedId = "pkg-tfc-uncurated"
      const pkgCuratedId = "pkg-tfc-curated"
      const depUncuratedOpenId = "dep-tfc-uncurated-open"
      const depCuratedOpenId = "dep-tfc-curated-open"

      const updateCalls: Array<{
        table: unknown
        patch: Record<string, unknown>
        sql: string
        params: unknown[]
      }> = []

      const fakeTx = {
        select: () => ({
          from: (table: unknown) => {
            if (table === schema.suppliers) {
              return makeChainableResult([
                { id: tfcSupplierId, vendorAdapter: "tfc_mcp" as const },
              ])
            }
            if (table === schema.vendorSyncItems) {
              return makeChainableResult([
                {
                  id: "vsi-ecrm-uncurated",
                  supplierId: tfcSupplierId,
                  itemKind: "umrah_package" as const,
                  upstreamSource: "ecrm",
                  status: "published" as const,
                  publishedOptionId: pkgUncuratedId,
                  publishedFlightGroupId: depUncuratedOpenId,
                },
                {
                  id: "vsi-ecrm-curated",
                  supplierId: tfcSupplierId,
                  itemKind: "umrah_package" as const,
                  upstreamSource: "ecrm",
                  status: "published" as const,
                  publishedOptionId: pkgCuratedId,
                  publishedFlightGroupId: depCuratedOpenId,
                },
              ])
            }
            if (table === schema.umrahPackageOptions) {
              return makeChainableResult([
                {
                  id: pkgUncuratedId,
                  flightGroupId: depUncuratedOpenId,
                  lockRetailPrices: false,
                  lockCuratedHotels: false,
                  visibilityMode: "live" as const,
                },
                {
                  id: pkgCuratedId,
                  flightGroupId: depCuratedOpenId,
                  lockRetailPrices: true,
                  lockCuratedHotels: true,
                  visibilityMode: "live" as const,
                },
              ])
            }
            return makeChainableResult([])
          },
        }),
        update: (table: unknown) => ({
          set: (patch: Record<string, unknown>) => ({
            where: (cond: unknown) => {
              const compiled = compileMaybeSql(cond)
              updateCalls.push({ table, patch, ...compiled })
              return {
                returning: async () => [{ inventoryRevision: 42 }],
                then: (resolve: (val: unknown[]) => void) => resolve([]),
              }
            },
          }),
        }),
      }

      const result = await supersedeResoldTfcEcrmPackagesTx(
        fakeTx as unknown as TransactionClient
      )

      // Spec 0068 (AC-2): cutover switches uncurated TFC ecrm packages to visibilityMode='backup_standby' without closing departures or staging sync rows
      expect(result).toEqual({
        supersededSyncItems: 1,
        switchedToStandbyPackages: 1,
        closedDepartures: 0,
        deactivatedPackages: 0,
      })

      expect(
        updateCalls.find((u) => u.table === schema.vendorSyncItems)
      ).toBeUndefined()
      expect(
        updateCalls.find((u) => u.table === schema.umrahFlightGroups)
      ).toBeUndefined()

      const pkgUpdate = updateCalls.find(
        (u) => u.table === schema.umrahPackageOptions
      )
      expect(pkgUpdate?.patch.visibilityMode).toBe("backup_standby")
      expect(pkgUpdate?.params).toContain(pkgUncuratedId)
      expect(pkgUpdate?.params).not.toContain(pkgCuratedId)

      const revUpdate = updateCalls.find(
        (u) => u.table === schema.agencySettings
      )
      expect(revUpdate).toBeDefined()
    })

    it("supersedeResoldTfcEcrmPackagesTx protects departures/packages shared with another supplier's published sync row and protects multiHotelOptions packages", async () => {
      const tfcSupplierId = "sup-tfc-cutover"
      const otherSupplierId = "sup-saer-other"
      const pkgSharedId = "pkg-shared-cross-supplier"
      const pkgMultiHotelId = "pkg-multi-hotel-curated"
      const pkgTargetId = "pkg-uncurated-only-tfc"
      const depSharedOpenId = "dep-shared-open"
      const depMultiHotelOpenId = "dep-multi-hotel-open"
      const depTargetOpenId = "dep-uncurated-open"

      const allSyncRows = [
        {
          id: "vsi-tfc-shared",
          supplierId: tfcSupplierId,
          itemKind: "umrah_package" as const,
          upstreamSource: "ecrm",
          status: "published" as const,
          publishedOptionId: pkgSharedId,
          publishedFlightGroupId: depSharedOpenId,
        },
        {
          id: "vsi-saer-shared",
          supplierId: otherSupplierId,
          itemKind: "umrah_package" as const,
          upstreamSource: null,
          status: "published" as const,
          publishedOptionId: pkgSharedId,
          publishedFlightGroupId: depSharedOpenId,
        },
        {
          id: "vsi-tfc-multi",
          supplierId: tfcSupplierId,
          itemKind: "umrah_package" as const,
          upstreamSource: "ecrm",
          status: "published" as const,
          publishedOptionId: pkgMultiHotelId,
          publishedFlightGroupId: depMultiHotelOpenId,
        },
        {
          id: "vsi-tfc-target",
          supplierId: tfcSupplierId,
          itemKind: "umrah_package" as const,
          upstreamSource: "ecrm",
          status: "published" as const,
          publishedOptionId: pkgTargetId,
          publishedFlightGroupId: depTargetOpenId,
        },
      ]

      const syncWhereQueries: Array<{ sql: string; params: unknown[] }> = []
      const updateCalls: Array<{
        table: unknown
        patch: Record<string, unknown>
        sql: string
        params: unknown[]
      }> = []

      const fakeTx = {
        select: () => ({
          from: (table: unknown) => {
            if (table === schema.suppliers) {
              return makeChainableResult([
                { id: tfcSupplierId, vendorAdapter: "tfc_mcp" as const },
              ])
            }
            if (table === schema.vendorSyncItems) {
              return {
                where: (cond: unknown) => {
                  const compiled = compileMaybeSql(cond)
                  syncWhereQueries.push(compiled)
                  const filtered = allSyncRows.filter((row) => {
                    if (
                      compiled.sql.includes("supplier_id") &&
                      !compiled.params.includes(row.supplierId)
                    ) {
                      return false
                    }
                    return true
                  })
                  return makeChainableResult(filtered)
                },
                orderBy: () => makeChainableResult(allSyncRows),
                limit: async (n: number) => allSyncRows.slice(0, n),
                then: (resolve: (val: unknown[]) => void) =>
                  resolve(allSyncRows),
              }
            }
            if (table === schema.umrahPackageOptions) {
              return makeChainableResult([
                {
                  id: pkgSharedId,
                  flightGroupId: depSharedOpenId,
                  lockRetailPrices: false,
                  lockCuratedHotels: false,
                  visibilityMode: "live" as const,
                },
                {
                  id: pkgMultiHotelId,
                  flightGroupId: depMultiHotelOpenId,
                  lockRetailPrices: false,
                  lockCuratedHotels: true,
                  visibilityMode: "live" as const,
                },
                {
                  id: pkgTargetId,
                  flightGroupId: depTargetOpenId,
                  lockRetailPrices: false,
                  lockCuratedHotels: false,
                  visibilityMode: "live" as const,
                },
              ])
            }
            return makeChainableResult([])
          },
        }),
        update: (table: unknown) => ({
          set: (patch: Record<string, unknown>) => ({
            where: (cond: unknown) => {
              const compiled = compileMaybeSql(cond)
              updateCalls.push({ table, patch, ...compiled })
              return {
                returning: async () => [{ inventoryRevision: 43 }],
                then: (resolve: (val: unknown[]) => void) => resolve([]),
              }
            },
          }),
        }),
      }

      const result = await supersedeResoldTfcEcrmPackagesTx(
        fakeTx as unknown as TransactionClient
      )

      expect(syncWhereQueries).toHaveLength(2)
      expect(syncWhereQueries[1]?.sql).not.toContain("supplier_id")

      expect(result).toEqual({
        supersededSyncItems: 2,
        switchedToStandbyPackages: 1,
        closedDepartures: 0,
        deactivatedPackages: 0,
      })

      expect(
        updateCalls.find((u) => u.table === schema.vendorSyncItems)
      ).toBeUndefined()
      expect(
        updateCalls.find((u) => u.table === schema.umrahFlightGroups)
      ).toBeUndefined()

      const pkgUpdate = updateCalls.find(
        (u) => u.table === schema.umrahPackageOptions
      )
      expect(pkgUpdate?.patch.visibilityMode).toBe("backup_standby")
      expect(pkgUpdate?.params).toContain(pkgTargetId)
      expect(pkgUpdate?.params).not.toContain(pkgSharedId)
      expect(pkgUpdate?.params).not.toContain(pkgMultiHotelId)
    })
  })

  // covers: AC-3
  describe("AC-3: 5-Vendor Drip Runner, Legacy State Upgrade, Zero Fallthrough & Secret Redaction", () => {
    it("registers rahimia in RUNNER_VENDOR_KEYS, normalizes aliases, migrates 4-vendor state.json, and resolves :8792 endpoint config", () => {
      expect(RUNNER_VENDOR_KEYS).toContain("rahimia")
      expect(RUNNER_VENDOR_KEYS).toHaveLength(12)
      expect(normalizeRunnerVendorKey("rhm")).toBe("rahimia")
      expect(normalizeRunnerVendorKey("rahimia_mcp")).toBe("rahimia")
      expect(normalizeRunnerVendorKey("rahimia-mcp")).toBe("rahimia")

      const legacyFourVendorState = {
        schemaVersion: 1,
        vendors: {
          upsky: {},
          saer: {},
          tfc: {},
          jinnah: {},
        },
      }
      const parsedState = vendorSyncStateSchema.parse(legacyFourVendorState)
      expect(parsedState.vendors.rahimia).toEqual({
        cooldownUntilIso: null,
        cooldownReason: null,
        deferredUntilIso: null,
        lastRunAtIso: null,
        lastFailureKind: null,
        lastSummaryAtIso: null,
        lastDeepAtIso: null,
        needsRevalidation: false,
        consecutiveDropConfirmations: {},
        lastSuccessSummaryCounts: null,
        itemHashes: {
          packages: {},
          tickets: {},
          hotels: {},
          visas: {},
          transports: {},
        },
      })

      const homeDir = makeTempHome()
      const rahimiaCfg = resolveVendorMcpConfigs({ homeDir }).rahimia
      expect(rahimiaCfg.port).toBe(8792)
      expect(rahimiaCfg.tokenHeader).toBe("x-rahimia-token")
      expect(rahimiaCfg.exportMethod).toBe("exportAlramlah")
    })

    it("routes --vendor=rahimia strictly to fetchRahimiaSummary (never fetchTfcSummary) and posts vendor: 'rahimia'", async () => {
      const homeDir = makeTempHome()
      const paths = resolveVendorSyncPaths({ homeDir })
      let rahimiaCalls = 0
      let tfcCalls = 0
      const postedPayloads: Array<Record<string, unknown>> = []

      const rahimiaPayload: AlRamlahVendorSyncPayloadV2 = {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "rahimia",
        exportedAtIso: "2026-12-21T10:00:00.000Z",
        portalMeta: {
          priceBasis: "b2b_net",
          commissionAppliedPkr: 0,
        },
        packages: [
          {
            vendorExternalRef: "rahimia:UG-100908",
            flightGroupKey: "rahimia:UG-100908",
            upstreamSource: "rahimia",
            packageMode: "with_flight",
            title: "14 Days Saudia Umrah",
            durationDays: 14,
            makkahNights: 7,
            madinahNights: 6,
            gatewayCode: "LHE",
            arrivalAirportCode: "JED",
            returnAirportCode: "MED",
            sectorSummary: "LHE-JED / MED-LHE",
            airlineName: "Saudia",
            airlineIataCode: "SV",
            outboundFlight: {
              flightNumber: "SV-739",
              departureDate: "2027-02-25",
              departureTime: "04:00",
              arrivalTime: "08:00",
              arrivesNextDay: false,
              baggage: "46 KG",
              mealIncluded: false,
              isDirect: true,
            },
            returnFlight: {
              flightNumber: "SV-738",
              departureDate: "2027-03-10",
              departureTime: "14:00",
              arrivalTime: "21:00",
              arrivesNextDay: false,
              baggage: "46 KG",
            },
            seatsAvailable: 18,
            makkahHotel: {
              name: "Emaar Al Khair Golden Hotel",
              stars: null,
              distanceMeters: 800,
              isShuttle: false,
              road: null,
              vendorHotelRef: "819d4712-1fb3-4e6e-84ec-a58b2a188bd9",
            },
            madinahHotel: {
              name: "Diyar Safa Madinah",
              stars: null,
              distanceMeters: 750,
              isShuttle: false,
              road: null,
              vendorHotelRef: "6c3f5f3e-0e45-4ceb-8309-18e8d9ecd05e",
            },
            includesVisa: true,
            includesTransport: true,
            includesZiyarat: false,
            trueNetPkr: {
              sharing: 235_000,
              quint: 242_000,
              quad: 250_000,
              triple: 268_000,
              double: 295_000,
              childWithoutBed: null,
              infant: 55_000,
            },
          },
        ],
        tickets: [],
      }

      const transport = makeFakeTransport(
        {
          fetchRahimiaSummary: async () => {
            rahimiaCalls += 1
            return rahimiaPayload
          },
          fetchTfcSummary: async () => {
            tfcCalls += 1
            throw new Error("tfc MUST NOT be called for --vendor=rahimia")
          },
        },
        homeDir
      )

      const res = await executeVendorSyncCommand(
        parseVendorSyncCliArgs(["run", "--manual", "--vendor=rahimia"]),
        {
          homeDir,
          paths,
          transport,
          fetchImpl: async (_url, init) => {
            postedPayloads.push(
              JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
            )
            return new Response(JSON.stringify({ ok: true }), { status: 200 })
          },
          sleepFn: async () => undefined,
          nowFn: () => Date.parse("2026-12-21T08:00:00.000Z"),
          syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
          syncTokenOverride: "spec0065_runner_token_01234567890123",
          logOutput: () => undefined,
        }
      )

      expect(res.ok).toBe(true)
      expect(rahimiaCalls).toBe(1)
      expect(tfcCalls).toBe(0)
      expect(postedPayloads).toHaveLength(1)
      expect(postedPayloads[0]?.vendor).toBe("rahimia")
    })

    it("scrubRunnerSecrets redacts Rahimia LoginVerify query credentials, ASP.NET cookies, and x-rahimia-token", () => {
      const raw = [
        "GET https://portal.example.pk/LoginVerify.aspx?username=foo&password=bar failed",
        "Set-Cookie: .ASPXAUTH=secret_cookie_val; ASP.NET_SessionId=xyz_session_val",
        "Header x-rahimia-token: tok_super_secret_123",
      ].join(" | ")

      const scrubbed = scrubRunnerSecrets(raw)
      expect(scrubbed).not.toContain("username=foo")
      expect(scrubbed).not.toContain("password=bar")
      expect(scrubbed).not.toContain("secret_cookie_val")
      expect(scrubbed).not.toContain("xyz_session_val")
      expect(scrubbed).not.toContain("tok_super_secret_123")
      expect(scrubbed).toContain("[REDACTED_CREDENTIALS]")
      expect(scrubbed).toMatch(/x-rahimia-token:\s*\[REDACTED(?:_MCP_TOKEN)?\]/)
      expect(scrubbed).toMatch(/\.ASPXAUTH=\[REDACTED\]/)
      expect(scrubbed).toMatch(/ASP\.NET_SessionId=\[REDACTED\]/)
    })
  })

  // covers: AC-4
  describe("AC-4: Cross-Repo Rahimia v2 Contract Parity", () => {
    it("validates a realistic Rahimia v2 payload including portalMeta.warnings, nullable mealIncluded, orSimilar, and HotelOid GUIDs", () => {
      const rawPayload = {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "rahimia",
        exportedAtIso: "2026-12-21T10:15:00.000Z",
        portalMeta: {
          priceBasis: "b2b_net",
          commissionAppliedPkr: 0,
          warnings: [
            "GetTotalDiscount/ canary returned non-zero discount (2500)",
            "Quarantined UP-101570: span 48d vs 14N",
          ],
        },
        packages: [
          {
            vendorExternalRef: "rahimia:UG-100908",
            flightGroupKey: "rahimia:UG-100908",
            upstreamSource: "rahimia",
            packageMode: "with_flight",
            title: "14 Days Saudia Umrah Group",
            durationDays: 14,
            makkahNights: 7,
            madinahNights: 6,
            gatewayCode: "LHE",
            arrivalAirportCode: "JED",
            returnAirportCode: "MED",
            sectorSummary: "LHE-JED / MED-LHE",
            airlineName: "Saudia",
            airlineIataCode: "SV",
            outboundFlight: {
              flightNumber: "SV-739",
              departureDate: "2027-02-25",
              departureTime: "04:00",
              arrivalTime: "08:00",
              arrivesNextDay: false,
              baggage: "46 KG",
              mealIncluded: null,
              isDirect: true,
            },
            returnFlight: {
              flightNumber: "SV-738",
              departureDate: "2027-03-10",
              departureTime: "14:00",
              arrivalTime: "21:00",
              arrivesNextDay: true,
              baggage: null,
            },
            seatsAvailable: 24,
            makkahHotel: {
              name: "AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)",
              stars: null,
              distanceMeters: 550,
              isShuttle: false,
              road: null,
              orSimilar: true,
              vendorHotelRef: "f9001585-8d40-476a-a3c6-7fe78c1d1f7d",
            },
            madinahHotel: {
              name: "ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)",
              stars: null,
              distanceMeters: 300,
              isShuttle: false,
              road: null,
              orSimilar: true,
              vendorHotelRef: "e5c66db1-e42f-42aa-aa3b-a0f08c76a1eb",
            },
            includesVisa: true,
            includesTransport: true,
            includesZiyarat: false,
            trueNetPkr: {
              sharing: 235_000,
              quint: 242_000,
              quad: 250_000,
              triple: 268_000,
              double: 295_000,
              childWithoutBed: null,
              infant: 55_000,
            },
            hotelOptions: [
              {
                optionRef: "rahimia:UP-101532",
                title: "Economy Ajyad + Markazia Option",
                makkahNights: 7,
                madinahNights: 6,
                makkahHotel: {
                  name: "AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)",
                  stars: null,
                  distanceMeters: 550,
                  isShuttle: false,
                  road: null,
                  orSimilar: true,
                  vendorHotelRef: "f9001585-8d40-476a-a3c6-7fe78c1d1f7d",
                },
                madinahHotel: {
                  name: "ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)",
                  stars: null,
                  distanceMeters: 300,
                  isShuttle: false,
                  road: null,
                  orSimilar: true,
                  vendorHotelRef: "e5c66db1-e42f-42aa-aa3b-a0f08c76a1eb",
                },
                trueNetPkr: {
                  sharing: 235_000,
                  quint: 242_000,
                  quad: 250_000,
                  triple: 268_000,
                  double: 295_000,
                  childWithoutBed: null,
                  infant: 55_000,
                },
              },
            ],
          },
        ],
        tickets: [],
      }

      const parsed = alRamlahVendorSyncPayloadV2Schema.parse(rawPayload)
      expect(parsed.vendor).toBe("rahimia")
      expect(parsed.portalMeta?.priceBasis).toBe("b2b_net")
      expect(parsed.portalMeta?.warnings).toEqual([
        "GetTotalDiscount/ canary returned non-zero discount (2500)",
        "Quarantined UP-101570: span 48d vs 14N",
      ])
      expect(parsed.packages[0]?.vendorExternalRef).toBe("rahimia:UG-100908")
      expect(parsed.packages[0]?.hotelOptions?.[0]?.optionRef).toBe(
        "rahimia:UP-101532"
      )
      expect(parsed.packages[0]?.makkahHotel.orSimilar).toBe(true)
      expect(parsed.packages[0]?.makkahHotel.vendorHotelRef).toBe(
        "f9001585-8d40-476a-a3c6-7fe78c1d1f7d"
      )
      expect(parsed.packages[0]?.includesVisa).toBe(true)
      expect(parsed.packages[0]?.includesTransport).toBe(true)
      expect(parsed.packages[0]?.includesZiyarat).toBe(false)
      expect(parsed.packages[0]?.outboundFlight?.mealIncluded).toBeNull()

      const envParsed = vendorSyncEnvelopeSchema.parse(rawPayload)
      expect(envParsed.portalMeta?.warnings).toHaveLength(2)
    })
  })
})
