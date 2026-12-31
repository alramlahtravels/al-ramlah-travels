// covers: AC-1, AC-2, AC-3, AC-4
import "next/dist/server/node-environment-baseline"
import crypto from "node:crypto"
import { eq, sql } from "drizzle-orm"
import { beforeAll, describe, expect, it } from "vitest"
import { db } from "../../db"
import * as schema from "../../db/schema"
import { parseInquirySnapshotJsonb } from "../../db/schema/jsonb-parsers"
import {
  captureGroupPackageSnapshotTx,
  sanitizeInquirySnapshotForRole,
} from "../../lib/domain/inquiry-snapshot"
import { extractPgErrorCode } from "../../lib/domain/pg-error-diagnostics"
import {
  ingestVendorSyncPayloadTx,
  recalculateSupplierInventoryTx,
} from "../../lib/domain/vendor-sync"
import { resolveGroupBookingItineraryWithSync } from "../../lib/domain/voucher-itinerary"
import type { AlRamlahVendorSyncPayloadV2 } from "../../lib/validations/vendor-sync"
import { assertAuditSafeEnvironment } from "../helpers/audit-guard"

class RollbackSentinel extends Error {
  constructor() {
    super("ROLLBACK_SENTINEL")
    this.name = "RollbackSentinel"
  }
}

async function runInRolledBackTx(
  fn: (
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0]
  ) => Promise<void>
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await fn(tx)
      throw new RollbackSentinel()
    })
  } catch (err) {
    if (err instanceof RollbackSentinel) {
      return
    }
    throw err
  }
}

describe("Spec 0062 Integration (.env.audit PG 16): Migration 0014, Pricing Cascade, Bulk Sync & Snapshot Round-Trip", () => {
  const runSuffix = crypto.randomBytes(4).toString("hex")

  beforeAll(() => {
    assertAuditSafeEnvironment()
  })

  // covers: AC-1
  it("verifies migration 0014 tables, enum values, columns, and chk_applications_cwb_bounds on live PostgreSQL", async () => {
    const tablesRes = await db.execute<{ table_name: string }>(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('vendor_sync_runs', 'vendor_sync_settings')
      ORDER BY table_name
    `)
    expect(tablesRes.rows.map((r) => r.table_name)).toEqual([
      "vendor_sync_runs",
      "vendor_sync_settings",
    ])

    const enumRes = await db.execute<{ typname: string; enumlabel: string }>(sql`
      SELECT t.typname, e.enumlabel
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE (t.typname = 'vendor_adapter' AND e.enumlabel = 'rahimia_mcp')
         OR (t.typname = 'vendor_sync_status' AND e.enumlabel = 'quarantined')
    `)
    expect(enumRes.rows).toHaveLength(2)

    const colRes = await db.execute<{ table_name: string; column_name: string }>(sql`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (
          (table_name = 'applications' AND column_name IN ('inquiry_snapshot_json', 'children_without_bed', 'vendor_external_ref_snapshot', 'raw_option_ref_snapshot', 'upstream_source_snapshot'))
          OR (table_name = 'umrah_package_options' AND column_name IN ('lock_retail_prices', 'lock_curated_hotels', 'upstream_source', 'price_basis'))
          OR (table_name = 'agency_settings' AND column_name = 'inventory_revision')
        )
    `)
    expect(colRes.rows.length).toBeGreaterThanOrEqual(10)

    let caughtErr: unknown = null
    try {
      await db.insert(schema.applications).values({
        referenceNumber: `AR-CWB-${runSuffix}`,
        source: "group_booking",
        presetMode: "group_package",
        status: "pending_quote",
        customerName: "CWB Constraint Probe",
        customerPhone: "+923001112233",
        customerWhatsapp: "+923001112233",
        customerCity: "Lahore",
        adults: 2,
        children: 1,
        childrenWithoutBed: 2,
        infants: 0,
        bedAndSeatCount: 3,
        totalPassportCount: 3,
      })
    } catch (err) {
      caughtErr = err
    }
    expect(caughtErr).not.toBeNull()
    expect(extractPgErrorCode(caughtErr)).toBe("23514")
  })

  // covers: AC-2
  it("executes recalculateSupplierInventoryTx SQL on live PG rows with commission gating, lockRetailPrices, manual CWB preservation, and inventoryRevision bump", async () => {
    await runInRolledBackTx(async (tx) => {
      const [sup] = await tx
        .insert(schema.suppliers)
        .values({
          name: `Spec62 Recalc ${runSuffix}`,
          slug: `spec62-recalc-${runSuffix}`,
          codePrefix: "UPK",
          vendorAdapter: "manual",
          supplierTier: "direct",
          defaultPriceBasis: "commission_gross",
          supportsCommissionDeduction: true,
          umrahMarkupMode: "fixed_pkr",
          umrahMarkupValue: 25_000,
          ticketMarkupMode: "fixed_pkr",
          ticketMarkupValue: 6_000,
          commissionDeductionPkr: 22_000,
        })
        .returning()

      const [commFg, nonCommFg, lockedFg] = await tx
        .insert(schema.umrahFlightGroups)
        .values([
          {
            batchCode: `S62C-${runSuffix.toUpperCase()}`,
            supplierId: sup!.id,
            vendorExternalRef: `spec62-comm-${runSuffix}`,
            upstreamSource: "commission",
            packageMode: "land_only",
            durationDays: 14,
            totalSeats: 0,
            bookedSeats: 0,
            status: "open",
          },
          {
            batchCode: `S62N-${runSuffix.toUpperCase()}`,
            supplierId: sup!.id,
            vendorExternalRef: `spec62-noncomm-${runSuffix}`,
            upstreamSource: "non_commission",
            packageMode: "land_only",
            durationDays: 14,
            totalSeats: 0,
            bookedSeats: 0,
            status: "open",
          },
          {
            batchCode: `S62L-${runSuffix.toUpperCase()}`,
            supplierId: sup!.id,
            vendorExternalRef: `spec62-locked-${runSuffix}`,
            upstreamSource: "commission",
            packageMode: "land_only",
            durationDays: 14,
            totalSeats: 0,
            bookedSeats: 0,
            status: "open",
          },
        ])
        .returning()

      const [commPkg] = await tx
        .insert(schema.umrahPackageOptions)
        .values({
          flightGroupId: commFg!.id,
          title: `Comm Pkg ${runSuffix}`,
          slug: `comm-pkg-${runSuffix}`,
          optionCode: `S62OC-${runSuffix.toUpperCase()}`,
          tier: "3_star",
          totalMakkahNights: 7,
          totalMadinahNights: 6,
          quadPkr: 280_000,
          triplePkr: 300_000,
          doublePkr: 330_000,
          sharingPkr: 260_000,
          quintPkr: 270_000,
          cwbPkr: 145_000,
          infantPkr: 60_000,
          leadPricePkr: 260_000,
          supplierId: sup!.id,
          vendorExternalRef: `spec62-comm-${runSuffix}`,
          upstreamSource: "commission",
          priceBasis: "commission_gross",
          netSharingPkr: 240_000,
          netQuintPkr: 250_000,
          netQuadPkr: 260_000,
          netTriplePkr: 280_000,
          netDoublePkr: 310_000,
          netCwbPkr: null,
          netInfantPkr: 60_000,
          lockRetailPrices: false,
          isLeadOption: true,
          isPublished: true,
        })
        .returning()

      const [nonCommPkg] = await tx
        .insert(schema.umrahPackageOptions)
        .values({
          flightGroupId: nonCommFg!.id,
          title: `NonComm Pkg ${runSuffix}`,
          slug: `noncomm-pkg-${runSuffix}`,
          optionCode: `S62ON-${runSuffix.toUpperCase()}`,
          tier: "economy",
          totalMakkahNights: 7,
          totalMadinahNights: 6,
          quadPkr: 270_000,
          triplePkr: 290_000,
          doublePkr: 320_000,
          sharingPkr: 250_000,
          quintPkr: 260_000,
          cwbPkr: 120_000,
          infantPkr: 55_000,
          leadPricePkr: 250_000,
          supplierId: sup!.id,
          vendorExternalRef: `spec62-noncomm-${runSuffix}`,
          upstreamSource: "non_commission",
          priceBasis: "b2b_net",
          netSharingPkr: 230_000,
          netQuintPkr: 240_000,
          netQuadPkr: 250_000,
          netTriplePkr: 270_000,
          netDoublePkr: 300_000,
          netCwbPkr: 100_000,
          netInfantPkr: 55_000,
          lockRetailPrices: false,
          isLeadOption: true,
          isPublished: true,
        })
        .returning()

      const [lockedPkg] = await tx
        .insert(schema.umrahPackageOptions)
        .values({
          flightGroupId: lockedFg!.id,
          title: `Locked Pkg ${runSuffix}`,
          slug: `locked-pkg-${runSuffix}`,
          optionCode: `S62OL-${runSuffix.toUpperCase()}`,
          tier: "4_star",
          totalMakkahNights: 7,
          totalMadinahNights: 6,
          quadPkr: 350_000,
          triplePkr: 370_000,
          doublePkr: 400_000,
          sharingPkr: 330_000,
          quintPkr: 340_000,
          cwbPkr: 150_000,
          infantPkr: 65_000,
          leadPricePkr: 330_000,
          supplierId: sup!.id,
          vendorExternalRef: `spec62-locked-${runSuffix}`,
          upstreamSource: "commission",
          priceBasis: "commission_gross",
          netSharingPkr: 240_000,
          netQuintPkr: 250_000,
          netQuadPkr: 260_000,
          netTriplePkr: 280_000,
          netDoublePkr: 310_000,
          lockRetailPrices: true,
          isLeadOption: true,
          isPublished: true,
        })
        .returning()

      const [ticket] = await tx
        .insert(schema.groupTickets)
        .values({
          slug: `spec62-tkt-${runSuffix}`,
          ticketCode: `ART-S62-${runSuffix.slice(0, 6).toUpperCase()}`,
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineNameSnapshot: "Saudia",
          outboundFlightNumber: "SV 735",
          outboundDate: "2027-03-10",
          returnFlightNumber: "SV 734",
          returnDate: "2027-03-24",
          totalSeats: 10,
          bookedSeats: 0,
          adultPricePkr: 144_000,
          childPricePkr: 124_000,
          infantPricePkr: 20_000,
          supplierId: sup!.id,
          vendorExternalRef: `spec62-tkt-${runSuffix}`,
          netAdultPkr: 140_000,
          netChildPkr: 120_000,
          netInfantPkr: 20_000,
          lockRetailPrices: false,
          hasCustomMarkup: false,
        })
        .returning()

      const [beforeSettings] = await tx
        .select({ inventoryRevision: schema.agencySettings.inventoryRevision })
        .from(schema.agencySettings)
        .where(eq(schema.agencySettings.id, "default"))
        .limit(1)

      const stats = await recalculateSupplierInventoryTx(tx, {
        supplierId: sup!.id,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 25_000,
        ticketMarkupMode: "fixed_pkr",
        ticketMarkupValue: 6_000,
        commissionDelta: 8_000,
        supportsCommissionDeduction: true,
        recalcPackages: true,
        recalcTickets: true,
        overwriteCustomMarkups: true,
        now: new Date("2026-12-21T13:00:00Z"),
      })

      expect(stats.updatedPackagesCount).toBe(2)
      expect(stats.skippedCustomPackagesCount).toBe(1)
      expect(stats.updatedTicketsCount).toBe(1)

      const [afterComm] = await tx
        .select()
        .from(schema.umrahPackageOptions)
        .where(eq(schema.umrahPackageOptions.id, commPkg!.id))
      expect(afterComm?.netSharingPkr).toBe(232_000)
      expect(afterComm?.sharingPkr).toBe(257_000)
      expect(afterComm?.cwbPkr).toBe(145_000)

      const [afterNonComm] = await tx
        .select()
        .from(schema.umrahPackageOptions)
        .where(eq(schema.umrahPackageOptions.id, nonCommPkg!.id))
      expect(afterNonComm?.netSharingPkr).toBe(230_000)
      expect(afterNonComm?.sharingPkr).toBe(255_000)
      expect(afterNonComm?.cwbPkr).toBe(125_000)

      const [afterLocked] = await tx
        .select()
        .from(schema.umrahPackageOptions)
        .where(eq(schema.umrahPackageOptions.id, lockedPkg!.id))
      expect(afterLocked?.sharingPkr).toBe(330_000)

      const [afterTicket] = await tx
        .select()
        .from(schema.groupTickets)
        .where(eq(schema.groupTickets.id, ticket!.id))
      expect(afterTicket?.adultPricePkr).toBe(146_000)

      if (beforeSettings) {
        const [afterSettings] = await tx
          .select({ inventoryRevision: schema.agencySettings.inventoryRevision })
          .from(schema.agencySettings)
          .where(eq(schema.agencySettings.id, "default"))
          .limit(1)
        expect(afterSettings!.inventoryRevision).toBeGreaterThan(
          beforeSettings.inventoryRevision
        )
      }
    })
  })

  // covers: AC-3
  it("executes applyAutoPublishPackageUpdatesTx bulk VALUES SQL (>5 rows) with lockCuratedHotels and lockRetailPrices preserved", async () => {
    await runInRolledBackTx(async (tx) => {
      let [upsky] = await tx
        .select()
        .from(schema.suppliers)
        .where(eq(schema.suppliers.vendorAdapter, "upsky_mcp"))
        .limit(1)

      if (!upsky) {
        ;[upsky] = await tx
          .insert(schema.suppliers)
          .values({
            name: "UpSky Group of Travels",
            slug: "upsky",
            codePrefix: "UPK",
            vendorAdapter: "upsky_mcp",
            supplierTier: "direct",
            defaultPriceBasis: "commission_gross",
            supportsCommissionDeduction: true,
            autoPublishNewItems: true,
            autoUpdatePublishedOnSync: true,
            umrahMarkupMode: "fixed_pkr",
            umrahMarkupValue: 20_000,
            ticketMarkupMode: "fixed_pkr",
            ticketMarkupValue: 4_000,
            commissionDeductionPkr: 22_000,
          })
          .returning()
      } else {
        ;[upsky] = await tx
          .update(schema.suppliers)
          .set({
            autoPublishNewItems: true,
            autoUpdatePublishedOnSync: true,
            umrahMarkupMode: "fixed_pkr",
            umrahMarkupValue: 20_000,
            commissionDeductionPkr: 22_000,
          })
          .where(eq(schema.suppliers.id, upsky.id))
          .returning()
      }

      const [existingLhe] = await tx
        .select()
        .from(schema.departureCities)
        .where(eq(schema.departureCities.airportCode, "LHE"))
        .limit(1)
      if (!existingLhe) {
        await tx.insert(schema.departureCities).values({
          cityName: "Lahore",
          airportCode: "LHE",
          airportName: "Allama Iqbal International Airport",
          isActive: true,
        })
      }

      const pkgIds: string[] = []
      const payloadPackages: AlRamlahVendorSyncPayloadV2["packages"] = []

      for (let i = 0; i < 6; i += 1) {
        const ref = `spec62-bulk-${runSuffix}-${i}`
        const flightKey = `SV-LHE-2027-04-${String(10 + i).padStart(2, "0")}-${runSuffix}`
        const isLockedRow = i === 0
        const [fg] = await tx
          .insert(schema.umrahFlightGroups)
          .values({
            batchCode: `S62B${i}-${runSuffix.toUpperCase()}`,
            supplierId: upsky!.id,
            vendorExternalRef: ref,
            upstreamSource: "commission",
            packageMode: "land_only",
            durationDays: 14,
            totalSeats: 0,
            bookedSeats: 0,
            status: "open",
          })
          .returning()

        const [opt] = await tx
          .insert(schema.umrahPackageOptions)
          .values({
            flightGroupId: fg!.id,
            title: isLockedRow
              ? `Locked VIP Title ${runSuffix}`
              : `Old Auto Title ${i} ${runSuffix}`,
            slug: `spec62-bulk-${runSuffix}-${i}`,
            optionCode: `S62BO${i}-${runSuffix.toUpperCase()}`,
            tier: isLockedRow ? "vip_5star" : "economy",
            totalMakkahNights: 7,
            totalMadinahNights: 6,
            quadPkr: 340_000 + i * 1_000,
            triplePkr: 360_000 + i * 1_000,
            doublePkr: 390_000 + i * 1_000,
            sharingPkr: 320_000 + i * 1_000,
            quintPkr: 330_000 + i * 1_000,
            cwbPkr: 150_000,
            infantPkr: 60_000,
            leadPricePkr: 320_000 + i * 1_000,
            supplierId: upsky!.id,
            vendorExternalRef: ref,
            upstreamSource: "commission",
            priceBasis: "commission_gross",
            lockRetailPrices: isLockedRow,
            lockCuratedHotels: isLockedRow,
            giftedInclusions: isLockedRow
              ? ["Locked VIP Highlight"]
              : ["Old Highlight"],
            isLeadOption: true,
            isPublished: true,
          })
          .returning()
        pkgIds.push(opt!.id)

        await tx.insert(schema.umrahPackageStayLegs).values([
          {
            packageOptionId: opt!.id,
            legOrder: 1,
            city: "makkah",
            hotelNameSnapshot: isLockedRow
              ? "Locked Makkah Swissotel"
              : "Old Makkah Hotel",
            starsSnapshot: isLockedRow ? 5 : 3,
            nights: 7,
          },
          {
            packageOptionId: opt!.id,
            legOrder: 2,
            city: "madinah",
            hotelNameSnapshot: isLockedRow
              ? "Locked Madinah Oberoi"
              : "Old Madinah Hotel",
            starsSnapshot: isLockedRow ? 5 : 3,
            nights: 6,
          },
        ])

        await tx.insert(schema.vendorSyncItems).values({
          supplierId: upsky!.id,
          itemKind: "umrah_package",
          vendorExternalRef: ref,
          flightGroupKey: flightKey,
          upstreamSource: "commission",
          payloadJson: {},
          status: "published",
          publishedFlightGroupId: fg!.id,
          publishedOptionId: opt!.id,
        })

        payloadPackages.push({
          vendorExternalRef: ref,
          flightGroupKey: flightKey,
          upstreamSource: "commission",
          packageMode: "land_only",
          title: `Incoming Bulk Title ${i}`,
          durationDays: 14,
          makkahNights: 7,
          madinahNights: 6,
          gatewayCode: "LHE",
          arrivalAirportCode: "JED",
          returnAirportCode: "JED",
          sectorSummary: "Land Only",
          seatsAvailable: 10,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          makkahHotel: {
            name: "Incoming 3-Star Shuttle Makkah",
            stars: 3,
            distanceMeters: 2800,
            isShuttle: true,
          },
          madinahHotel: {
            name: "Incoming 3-Star Shuttle Madinah",
            stars: 3,
            distanceMeters: 1900,
            isShuttle: true,
          },
          trueNetPkr: {
            sharing: 210_000 + i * 1_000,
            quint: 220_000 + i * 1_000,
            quad: 230_000 + i * 1_000,
            triple: 250_000 + i * 1_000,
            double: 280_000 + i * 1_000,
            childWithoutBed: 90_000,
            infant: 45_000,
          },
        })
      }

      const summary = await ingestVendorSyncPayloadTx(
        tx,
        {
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "upsky",
          exportedAtIso: "2026-12-21T13:15:00Z",
          portalMeta: {
            commissionAppliedPkr: 22_000,
            upskyCommissionAppliedPkr: 22_000,
          },
          packages: payloadPackages,
          tickets: [],
        },
        { autoPublish: true }
      )
      expect(summary.autoUpdatedPackages).toBe(6)

      const [lockedAfter] = await tx
        .select()
        .from(schema.umrahPackageOptions)
        .where(eq(schema.umrahPackageOptions.id, pkgIds[0]!))
      const lockedLegs = await tx
        .select()
        .from(schema.umrahPackageStayLegs)
        .where(eq(schema.umrahPackageStayLegs.packageOptionId, pkgIds[0]!))
      expect(lockedAfter?.title).toBe(`Locked VIP Title ${runSuffix}`)
      expect(lockedAfter?.tier).toBe("vip_5star")
      expect(lockedAfter?.giftedInclusions).toEqual(["Locked VIP Highlight"])
      expect(
        lockedLegs.find((l) => l.city === "makkah")?.hotelNameSnapshot
      ).toBe("Locked Makkah Swissotel")
      expect(lockedAfter?.sharingPkr).toBe(320_000)
      expect(lockedAfter?.netSharingPkr).toBe(210_000)

      const [unlockedAfter] = await tx
        .select()
        .from(schema.umrahPackageOptions)
        .where(eq(schema.umrahPackageOptions.id, pkgIds[1]!))
      const unlockedLegs = await tx
        .select()
        .from(schema.umrahPackageStayLegs)
        .where(eq(schema.umrahPackageStayLegs.packageOptionId, pkgIds[1]!))
      expect(
        unlockedLegs.find((l) => l.city === "makkah")?.hotelNameSnapshot
      ).toBe("Incoming 3-Star Shuttle Makkah")
      expect(unlockedAfter?.netSharingPkr).toBe(211_000)
      expect(unlockedAfter?.sharingPkr).toBe(231_000)
    })
  })

  // covers: AC-4
  it("persists and round-trips inquiry_snapshot_json + CWB counts through PostgreSQL and stays immutable after live hotel edits", async () => {
    await runInRolledBackTx(async (tx) => {
      const [sup] = await tx
        .insert(schema.suppliers)
        .values({
          name: `Spec62 Snap ${runSuffix}`,
          slug: `spec62-snap-${runSuffix}`,
          codePrefix: "RHM",
          vendorAdapter: "manual",
          supplierTier: "direct",
          defaultPriceBasis: "b2b_net",
        })
        .returning()

      const [fg] = await tx
        .insert(schema.umrahFlightGroups)
        .values({
          batchCode: `S62SNAP-${runSuffix.toUpperCase()}`,
          supplierId: sup!.id,
          vendorExternalRef: `RHM-SNAP-${runSuffix}`,
          upstreamSource: "direct_contract",
          packageMode: "land_only",
          durationDays: 14,
          totalSeats: 0,
          bookedSeats: 0,
          status: "open",
        })
        .returning()

      const [pkg] = await tx
        .insert(schema.umrahPackageOptions)
        .values({
          flightGroupId: fg!.id,
          title: `Snapshot Roundtrip ${runSuffix}`,
          slug: `snapshot-roundtrip-${runSuffix}`,
          optionCode: `raw-opt-${runSuffix}`,
          rawOptionRef: `raw-opt-${runSuffix}`,
          tier: "4_star",
          totalMakkahNights: 7,
          totalMadinahNights: 6,
          quadPkr: 280_000,
          triplePkr: 300_000,
          doublePkr: 330_000,
          sharingPkr: 260_000,
          quintPkr: 270_000,
          cwbPkr: 130_000,
          infantPkr: 60_000,
          leadPricePkr: 260_000,
          supplierId: sup!.id,
          vendorExternalRef: `RHM-SNAP-${runSuffix}`,
          upstreamSource: "direct_contract",
          priceBasis: "b2b_net",
          isLeadOption: true,
          isPublished: true,
        })
        .returning()

      const stayLegs = await tx
        .insert(schema.umrahPackageStayLegs)
        .values([
          {
            packageOptionId: pkg!.id,
            legOrder: 1,
            city: "makkah",
            hotelNameSnapshot: "Original Frozen Makkah",
            starsSnapshot: 5,
            distanceMetersSnapshot: 120,
            isShuttle: false,
            propertyGuarantee: "exact",
            nights: 7,
          },
          {
            packageOptionId: pkg!.id,
            legOrder: 2,
            city: "madinah",
            hotelNameSnapshot: "Original Frozen Madinah",
            starsSnapshot: 5,
            distanceMetersSnapshot: 150,
            isShuttle: false,
            propertyGuarantee: "exact",
            nights: 6,
          },
        ])
        .returning()

      await tx.insert(schema.vendorSyncItems).values({
        supplierId: sup!.id,
        itemKind: "umrah_package",
        vendorExternalRef: `RHM-SNAP-${runSuffix}`,
        flightGroupKey: `SV-SNAP-${runSuffix}`,
        upstreamSource: "direct_contract",
        payloadJson: {
          hotelOptions: [
            {
              optionRef: `raw-opt-${runSuffix}`,
              title: "Gold Frozen Option",
              makkahNights: 7,
              madinahNights: 6,
              makkahHotel: {
                name: "Original Frozen Makkah",
                stars: 5,
                distanceMeters: 120,
                isShuttle: false,
              },
              madinahHotel: {
                name: "Original Frozen Madinah",
                stars: 5,
                distanceMeters: 150,
                isShuttle: false,
              },
              trueNetPkr: {
                sharing: 235_000,
                quint: 245_000,
                quad: 255_000,
                triple: 275_000,
                double: 305_000,
                childWithoutBed: 110_000,
                infant: 50_000,
              },
            },
          ],
        },
        status: "published",
        publishedFlightGroupId: fg!.id,
        publishedOptionId: pkg!.id,
      })

      const bundle = await captureGroupPackageSnapshotTx(tx, {
        optionRow: pkg!,
        flightGroupRow: fg!,
        stayLegs,
        supplierId: sup!.id,
        airlineId: null,
        departureCityId: null,
        optionCode: `raw-opt-${runSuffix}`,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        roomType: "quad",
        pax: {
          adults: 2,
          childrenWithBed: 1,
          childrenWithoutBed: 1,
          infants: 1,
        },
        pricing: {
          unitRetailPkr: 280_000,
          unitNetPkr: 255_000,
          cwbRetailPkr: 130_000,
          cwbNetPkr: 110_000,
          infantRetailPkr: 60_000,
          infantNetPkr: 50_000,
          totalRetailPkr: 1_030_000,
          totalNetPkr: 925_000,
        },
        todayPktIso: "2026-12-21",
        now: new Date("2026-12-21T13:30:00Z"),
      })

      const [appRow] = await tx
        .insert(schema.applications)
        .values({
          referenceNumber: `AR-SNP-${runSuffix}`,
          source: "group_booking",
          presetMode: "group_package",
          status: "pending_quote",
          customerName: "Snapshot Pilgrim",
          customerPhone: "+923001234567",
          customerWhatsapp: "+923001234567",
          customerCity: "Lahore",
          adults: 2,
          children: 2,
          childrenWithoutBed: 1,
          infants: 1,
          bedAndSeatCount: 4,
          totalPassportCount: 5,
          packageOptionId: pkg!.id,
          flightGroupId: fg!.id,
          supplierId: sup!.id,
          inquirySnapshotJson: bundle.inquirySnapshotJson,
          vendorExternalRefSnapshot: bundle.vendorExternalRefSnapshot,
          rawOptionRefSnapshot: bundle.rawOptionRefSnapshot,
          upstreamSourceSnapshot: bundle.upstreamSourceSnapshot,
          agreedTotalPkr: 1_030_000,
          supplierNetCostPkr: 925_000,
        })
        .returning()

      // Mutate live stay legs AFTER booking
      await tx
        .update(schema.umrahPackageStayLegs)
        .set({ hotelNameSnapshot: "Tampered Post-Booking Makkah" })
        .where(
          eq(schema.umrahPackageStayLegs.packageOptionId, pkg!.id)
        )

      const [reloaded] = await tx
        .select()
        .from(schema.applications)
        .where(eq(schema.applications.id, appRow!.id))

      expect(reloaded?.childrenWithoutBed).toBe(1)
      expect(reloaded?.rawOptionRefSnapshot).toBe(`raw-opt-${runSuffix}`)

      const parsedSnapshot = parseInquirySnapshotJsonb(
        reloaded?.inquirySnapshotJson
      )
      expect(parsedSnapshot).not.toBeNull()
      expect(parsedSnapshot?.pricing.pax.childrenWithoutBed).toBe(1)

      const staffSnapshot = sanitizeInquirySnapshotForRole(
        reloaded?.inquirySnapshotJson,
        "staff"
      )
      expect(staffSnapshot?.vendor).toBeNull()
      expect(staffSnapshot?.pricing.totalNetPkr).toBeNull()

      const resolved = await resolveGroupBookingItineraryWithSync({
        inquirySnapshotJson: staffSnapshot,
        groupPackage: {
          id: pkg!.id,
          makkahHotelNameSnapshot: "Tampered Post-Booking Makkah",
          madinahHotelNameSnapshot: "Tampered Post-Booking Madinah",
          makkahNights: 7,
          madinahNights: 6,
        },
        vendorSyncPayloads: [],
      })
      expect(resolved.resolutionTier).toBe("snapshot")
      expect(resolved.makkahHotel?.hotelName).toBe("Original Frozen Makkah")
      expect(resolved.madinahHotel?.hotelName).toBe("Original Frozen Madinah")
    })
  })
})
