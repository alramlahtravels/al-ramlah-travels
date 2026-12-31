// covers: AC-1
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { getTableColumns } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import type { DbOrTx } from "@/db"
import * as schema from "@/db/schema"
import {
  AGENCY_SETTINGS_SINGLETON_ID,
  bumpInventoryRevisionTx,
  getCurrentInventoryRevision,
} from "@/lib/domain/inventory-revision"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

describe("Spec 0062 (AC-1): Schema Parity, Additive Migration 0014 & Inventory Revision Helper", () => {
  // covers: AC-1
  it("defines all Spec 0062 enums, tables, and columns in Drizzle schema", () => {
    expect(schema.vendorAdapterEnum.enumValues).toContain("rahimia_mcp")
    expect(schema.vendorSyncStatusEnum.enumValues).toContain("quarantined")
    expect(schema.supplierTierEnum.enumValues).toEqual([
      "direct",
      "consolidator",
      "reseller",
    ])
    expect(schema.vendorPriceBasisEnum.enumValues).toEqual([
      "b2b_net",
      "commission_gross",
      "public_retail",
    ])
    expect(schema.inventoryVisibilityModeEnum.enumValues).toEqual([
      "live",
      "backup_standby",
    ])

    const supplierCols = Object.keys(getTableColumns(schema.suppliers))
    expect(supplierCols).toEqual(
      expect.arrayContaining([
        "supplierTier",
        "priorityRank",
        "defaultPriceBasis",
        "supportsCommissionDeduction",
        "autoPublishNewItems",
        "infantMarkupMode",
        "infantMarkupValue",
        "cwbMarkupValue",
      ])
    )

    const optCols = Object.keys(getTableColumns(schema.umrahPackageOptions))
    expect(optCols).toEqual(
      expect.arrayContaining([
        "upstreamSource",
        "priceBasis",
        "visibilityMode",
        "lockRetailPrices",
        "lockCuratedHotels",
        "hotelMealPlan",
        "roomOccupancyRulesJson",
      ])
    )

    const stayLegCols = Object.keys(getTableColumns(schema.umrahPackageStayLegs))
    expect(stayLegCols).toEqual(
      expect.arrayContaining(["hotelId", "city", "propertyGuarantee", "nights"])
    )

    const fgCols = Object.keys(getTableColumns(schema.umrahFlightGroups))
    expect(fgCols).toEqual(
      expect.arrayContaining([
        "packageMode",
        "visibilityMode",
        "inFlightMealIncluded",
        "canonicalFlightKey",
        "arrivalAirportCode",
        "outboundDepTime",
        "outboundArrTime",
        "outboundArrivesNextDay",
        "returnDepTime",
        "returnArrTime",
        "returnArrivesNextDay",
        "outboundBaggageKg",
        "returnBaggageKg",
      ])
    )

    const tktCols = Object.keys(getTableColumns(schema.groupTickets))
    expect(tktCols).toEqual(
      expect.arrayContaining([
        "outboundArrivesNextDay",
        "returnArrivesNextDay",
        "outboundBaggageKg",
        "returnBaggageKg",
        "canonicalTicketKey",
        "visibilityMode",
        "lockRetailPrices",
      ])
    )

    const appCols = Object.keys(getTableColumns(schema.applications))
    expect(appCols).toEqual(
      expect.arrayContaining([
        "inquirySnapshotJson",
        "childrenWithoutBed",
        "vendorExternalRefSnapshot",
        "rawOptionRefSnapshot",
        "upstreamSourceSnapshot",
        "supplierPnr",
      ])
    )

    const settingsCols = Object.keys(getTableColumns(schema.agencySettings))
    expect(settingsCols).toContain("inventoryRevision")

    const syncRunsCols = Object.keys(getTableColumns(schema.vendorSyncRuns))
    expect(syncRunsCols).toEqual(
      expect.arrayContaining([
        "runId",
        "supplierId",
        "triggerKind",
        "phase",
        "status",
        "startedAt",
        "finishedAt",
        "httpStatus",
        "cooldownUntil",
        "itemsFetched",
        "itemsChanged",
        "itemsPublished",
        "itemsStaged",
        "itemsQuarantined",
        "itemsClosed",
        "dropRatioPrev",
        "dropRatioCurr",
        "errorSummary",
        "metricsJson",
      ])
    )

    const syncSettingsCols = Object.keys(
      getTableColumns(schema.vendorSyncSettings)
    )
    expect(syncSettingsCols).toEqual(
      expect.arrayContaining([
        "id",
        "globalEnabled",
        "windowStartPkt",
        "windowEndPkt",
        "cadenceMinutes",
        "dropBreakerRatio",
        "dropBreakerConfirmations",
        "updatedByUserId",
        "updatedAt",
      ])
    )
  })

  // covers: AC-1
  it("ships additive-only migration 0014 chained cleanly in drizzle/meta/_journal.json", () => {
    const migrationPath = path.join(
      WEB_ROOT,
      "drizzle/0014_sync_data_integrity_snapshots_and_pricing_safety.sql"
    )
    const journalPath = path.join(WEB_ROOT, "drizzle/meta/_journal.json")

    expect(fs.existsSync(migrationPath)).toBe(true)
    expect(fs.existsSync(journalPath)).toBe(true)

    const sqlText = fs.readFileSync(migrationPath, "utf8")
    expect(sqlText).not.toMatch(/\bDROP\s+TABLE\b/i)
    expect(sqlText).not.toMatch(/\bDROP\s+COLUMN\b/i)
    expect(sqlText).not.toMatch(/\bDROP\s+TYPE\b/i)

    expect(sqlText).toContain("CREATE TABLE \"vendor_sync_runs\"")
    expect(sqlText).toContain("CREATE TABLE \"vendor_sync_settings\"")
    expect(sqlText).toContain("ADD VALUE 'rahimia_mcp'")
    expect(sqlText).toContain("ADD VALUE 'quarantined'")
    expect(sqlText).toContain("ADD COLUMN \"inventory_revision\"")
    expect(sqlText).toContain("ADD COLUMN \"inquiry_snapshot_json\"")
    expect(sqlText).toContain("ADD COLUMN \"children_without_bed\"")
    expect(sqlText).toContain("ADD COLUMN \"lock_retail_prices\"")
    expect(sqlText).toContain("ADD COLUMN \"lock_curated_hotels\"")
    expect(sqlText).toContain("ADD COLUMN \"upstream_source\"")
    expect(sqlText).toContain("chk_applications_cwb_bounds")
    expect(sqlText).toContain("chk_vendor_sync_settings_singleton")
    expect(sqlText).toContain("chk_vendor_sync_settings_cadence_bounds")
    expect(sqlText).toContain("chk_vendor_sync_settings_drop_confirmations_bounds")

    const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string }>
    }
    const entry14 = journal.entries.find((e) => e.idx === 14)
    expect(entry14?.tag).toBe(
      "0014_sync_data_integrity_snapshots_and_pricing_safety"
    )
    expect(
      journal.entries[journal.entries.length - 1]?.idx
    ).toBeGreaterThanOrEqual(14)
  })

  // covers: AC-1
  it("bumpInventoryRevisionTx supports both real returning() handles and lightweight mock where() handles", async () => {
    const returningTx = {
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [{ inventoryRevision: 42 }],
          }),
        }),
      }),
    }
    const nextRev = await bumpInventoryRevisionTx(
      returningTx as unknown as DbOrTx
    )
    expect(nextRev).toBe(42)

    let awaitedWhere = false
    const mockTxNoReturning = {
      update: () => ({
        set: () => ({
          where: async () => {
            awaitedWhere = true
            return []
          },
        }),
      }),
    }
    const fallbackRev = await bumpInventoryRevisionTx(
      mockTxNoReturning as unknown as DbOrTx
    )
    expect(awaitedWhere).toBe(true)
    expect(fallbackRev).toBeNull()

    const selectTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ inventoryRevision: 19 }],
          }),
        }),
      }),
    }
    expect(AGENCY_SETTINGS_SINGLETON_ID).toBe("default")
    expect(await getCurrentInventoryRevision(selectTx as unknown as DbOrTx)).toBe(
      19
    )
  })
})
