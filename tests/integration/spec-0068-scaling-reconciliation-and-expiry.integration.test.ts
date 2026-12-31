// covers: AC-4
import crypto from "node:crypto"
import { and, eq, inArray, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withTransaction } from "../../db"
import * as schema from "../../db/schema"
import { autoPublishStagedSyncItemsTx } from "../../lib/domain/vendor-sync"
import {
  runNightlyExpiredInventorySweep,
  runPiiAndMediaRetentionPurge,
} from "../../trigger/schedules.task"
import { assertAuditSafeEnvironment } from "../helpers/audit-guard"

describe("Spec 0068 AC-4 Integration: Retention, Expiry Sweep, Keyset Publish, Per-Supplier Hotel Aliases & DISTINCT ON Alerts", () => {
  const suffix = crypto.randomBytes(4).toString("hex")
  const createdSupplierIds: string[] = []
  const createdHotelIds: string[] = []
  const createdOptionIds: string[] = []
  const createdFlightGroupIds: string[] = []
  const createdSyncItemIds: string[] = []
  const createdSyncRunIds: string[] = []
  const createdVisaRateCardIds: string[] = []
  let departureCityId = ""
  let airlineId = ""

  beforeAll(async () => {
    assertAuditSafeEnvironment()
    const [city] = await db
      .select({ id: schema.departureCities.id })
      .from(schema.departureCities)
      .where(eq(schema.departureCities.airportCode, "LHE"))
      .limit(1)
    departureCityId = city?.id ?? ""

    const [airline] = await db
      .select({ id: schema.airlines.id })
      .from(schema.airlines)
      .where(eq(schema.airlines.iataCode, "SV"))
      .limit(1)
    airlineId = airline?.id ?? ""
  }, 30_000)

  afterAll(async () => {
    if (createdSyncRunIds.length > 0) {
      await db
        .delete(schema.vendorSyncRuns)
        .where(inArray(schema.vendorSyncRuns.id, createdSyncRunIds))
    }
    if (createdVisaRateCardIds.length > 0) {
      await db
        .delete(schema.visaRateCards)
        .where(inArray(schema.visaRateCards.id, createdVisaRateCardIds))
    }
    if (createdSyncItemIds.length > 0) {
      await db
        .delete(schema.vendorSyncItems)
        .where(inArray(schema.vendorSyncItems.id, createdSyncItemIds))
    }
    if (createdOptionIds.length > 0) {
      await db
        .delete(schema.umrahPackageOptions)
        .where(inArray(schema.umrahPackageOptions.id, createdOptionIds))
    }
    if (createdFlightGroupIds.length > 0) {
      await db
        .delete(schema.umrahFlightGroups)
        .where(inArray(schema.umrahFlightGroups.id, createdFlightGroupIds))
    }
    if (createdSupplierIds.length > 0) {
      await db
        .delete(schema.hotelAliases)
        .where(inArray(schema.hotelAliases.supplierId, createdSupplierIds))
      await db
        .delete(schema.vendorSyncItems)
        .where(inArray(schema.vendorSyncItems.supplierId, createdSupplierIds))
      await db
        .delete(schema.umrahPackageOptions)
        .where(inArray(schema.umrahPackageOptions.supplierId, createdSupplierIds))
      await db
        .delete(schema.umrahFlightGroups)
        .where(inArray(schema.umrahFlightGroups.supplierId, createdSupplierIds))
      await db
        .delete(schema.groupTickets)
        .where(inArray(schema.groupTickets.supplierId, createdSupplierIds))
      await db
        .delete(schema.visaRateCards)
        .where(inArray(schema.visaRateCards.supplierId, createdSupplierIds))
      await db
        .delete(schema.suppliers)
        .where(inArray(schema.suppliers.id, createdSupplierIds))
    }
    if (createdHotelIds.length > 0) {
      await db
        .delete(schema.hotelAliases)
        .where(inArray(schema.hotelAliases.hotelId, createdHotelIds))
      await db
        .delete(schema.hotels)
        .where(inArray(schema.hotels.id, createdHotelIds))
    }
  }, 30_000)

  it(
    "preserves active staged/standby sync items, nulls 30d removed_upstream payload_json, protects land_only vs with_flight deactivation, and soft-expires visa_rate_cards",
    async () => {
      const [sup] = await db
        .insert(schema.suppliers)
        .values({
          name: `Spec68 Retention Sup ${suffix}`,
          slug: `spec68-ret-${suffix}`,
          codePrefix: "S68",
          vendorAdapter: "manual",
          isActive: true,
        })
        .returning({ id: schema.suppliers.id })
      const supId = sup!.id
      createdSupplierIds.push(supId)

      const now = new Date("2027-01-15T06:00:00.000Z")
      const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000)

      // 1. vendor_sync_items retention fixtures
      const insertedItems = await db
        .insert(schema.vendorSyncItems)
        .values([
          {
            supplierId: supId,
            itemKind: "umrah_package",
            vendorExternalRef: `s68:staged-20d:${suffix}`,
            status: "staged",
            payloadJson: { title: "Still active staged item" },
            lastSyncedAt: daysAgo(20),
          },
          {
            supplierId: supId,
            itemKind: "umrah_package",
            vendorExternalRef: `s68:removed-35d:${suffix}`,
            status: "removed_upstream",
            payloadJson: { title: "Old removed upstream payload" },
            lastSyncedAt: daysAgo(35),
          },
          {
            supplierId: supId,
            itemKind: "umrah_package",
            vendorExternalRef: `s68:quarantined-35d:${suffix}`,
            status: "quarantined",
            payloadJson: { quarantineReason: "Old corrupt row" },
            lastSyncedAt: daysAgo(35),
          },
        ])
        .returning({
          id: schema.vendorSyncItems.id,
          vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
        })
      createdSyncItemIds.push(...insertedItems.map((r) => r.id))

      const stagedId = insertedItems.find((r) =>
        r.vendorExternalRef.includes("staged-20d")
      )!.id
      const removedId = insertedItems.find((r) =>
        r.vendorExternalRef.includes("removed-35d")
      )!.id
      const quarantinedId = insertedItems.find((r) =>
        r.vendorExternalRef.includes("quarantined-35d")
      )!.id

      // Old (>90d) vs recent vendor_sync_runs
      const insertedRuns = await db
        .insert(schema.vendorSyncRuns)
        .values([
          {
            runId: `s68-old-run-${suffix}`,
            supplierId: supId,
            triggerKind: "scheduled",
            phase: "phase1_fast",
            status: "succeeded",
            startedAt: daysAgo(95),
          },
          {
            runId: `s68-new-run-${suffix}`,
            supplierId: supId,
            triggerKind: "scheduled",
            phase: "phase1_fast",
            status: "succeeded",
            startedAt: daysAgo(2),
          },
        ])
        .returning({ id: schema.vendorSyncRuns.id, runId: schema.vendorSyncRuns.runId })
      createdSyncRunIds.push(...insertedRuns.map((r) => r.id))

      await runPiiAndMediaRetentionPurge({ now })

      const [stagedAfter] = await db
        .select()
        .from(schema.vendorSyncItems)
        .where(eq(schema.vendorSyncItems.id, stagedId))
      expect(stagedAfter).toBeDefined()
      expect(stagedAfter?.payloadJson).not.toBeNull()

      const [removedAfter] = await db
        .select()
        .from(schema.vendorSyncItems)
        .where(eq(schema.vendorSyncItems.id, removedId))
      expect(removedAfter).toBeDefined()
      expect(removedAfter?.payloadJson).toBeNull()

      const [quarantinedAfter] = await db
        .select()
        .from(schema.vendorSyncItems)
        .where(eq(schema.vendorSyncItems.id, quarantinedId))
      expect(quarantinedAfter).toBeUndefined()

      // 2. Nightly expiry sweep: land_only preserved, past with_flight flight group closed & option unpublished, dated_slab visa_rate_cards soft-expired
      const [landFg, flightFg] = await db
        .insert(schema.umrahFlightGroups)
        .values([
          {
            batchCode: `S68-LAND-${suffix.toUpperCase()}`,
            supplierId: supId,
            vendorExternalRef: `s68-land-fg-${suffix}`,
            packageMode: "land_only",
            durationDays: 10,
            totalSeats: 0,
            bookedSeats: 0,
            status: "open",
          },
          {
            batchCode: `S68-PAST-${suffix.toUpperCase()}`,
            supplierId: supId,
            vendorExternalRef: `s68-past-fg-${suffix}`,
            packageMode: "with_flight",
            departureCityId: departureCityId || null,
            arrivalAirportCode: "JED",
            airlineId: airlineId || null,
            departureDate: "2027-01-10",
            returnDate: "2027-01-24",
            durationDays: 14,
            totalSeats: 20,
            bookedSeats: 20,
            status: "sold_out",
          },
        ])
        .returning({ id: schema.umrahFlightGroups.id })
      createdFlightGroupIds.push(landFg!.id, flightFg!.id)

      const [landOpt, flightOpt] = await db
        .insert(schema.umrahPackageOptions)
        .values([
          {
            flightGroupId: landFg!.id,
            title: `Spec68 Land Only ${suffix}`,
            slug: `s68-land-only-${suffix}`,
            optionCode: `S68L-${suffix.toUpperCase()}`,
            tier: "4_star",
            supplierId: supId,
            vendorExternalRef: `s68-land-opt-${suffix}`,
            totalMakkahNights: 5,
            totalMadinahNights: 5,
            quadPkr: 150_000,
            triplePkr: 170_000,
            doublePkr: 195_000,
            leadPricePkr: 150_000,
            isLeadOption: true,
            isPublished: true,
          },
          {
            flightGroupId: flightFg!.id,
            title: `Spec68 With Flight Past ${suffix}`,
            slug: `s68-with-flight-${suffix}`,
            optionCode: `S68F-${suffix.toUpperCase()}`,
            tier: "4_star",
            supplierId: supId,
            vendorExternalRef: `s68-past-opt-${suffix}`,
            totalMakkahNights: 7,
            totalMadinahNights: 6,
            quadPkr: 250_000,
            triplePkr: 270_000,
            doublePkr: 300_000,
            leadPricePkr: 250_000,
            isLeadOption: true,
            isPublished: true,
          },
        ])
        .returning({ id: schema.umrahPackageOptions.id })
      createdOptionIds.push(landOpt!.id, flightOpt!.id)

      const [expiredRate, activeRate] = await db
        .insert(schema.visaRateCards)
        .values([
          {
            supplierId: supId,
            vendorRateRef: `s68-visa-exp-${suffix}`,
            visaBundleType: "visa_only",
            durationBand: "short_term_30d",
            currency: "SAR",
            adultPayable: 500,
            vendorRoePkrPerSar: 75.5,
            dateScope: "dated_slab",
            validFrom: "2026-12-01",
            validUntil: "2027-01-10",
            hygieneStatus: "active",
          },
          {
            supplierId: supId,
            vendorRateRef: `s68-visa-ok-${suffix}`,
            visaBundleType: "visa_only",
            durationBand: "short_term_30d",
            currency: "SAR",
            adultPayable: 515,
            vendorRoePkrPerSar: 75.5,
            dateScope: "dated_slab",
            validFrom: "2027-01-01",
            validUntil: "2027-03-01",
            hygieneStatus: "active",
          },
        ])
        .returning({ id: schema.visaRateCards.id })
      createdVisaRateCardIds.push(expiredRate!.id, activeRate!.id)

      const sweep = await runNightlyExpiredInventorySweep(db, now)
      expect(sweep.bumpedRevision).not.toBeNull()

      const [landAfter] = await db
        .select({ isPublished: schema.umrahPackageOptions.isPublished })
        .from(schema.umrahPackageOptions)
        .where(eq(schema.umrahPackageOptions.id, landOpt!.id))
      expect(landAfter?.isPublished).toBe(true)

      const [flightFgAfter] = await db
        .select({
          status: schema.umrahFlightGroups.status,
          closedReason: schema.umrahFlightGroups.closedReason,
        })
        .from(schema.umrahFlightGroups)
        .where(eq(schema.umrahFlightGroups.id, flightFg!.id))
      expect(flightFgAfter?.status).toBe("closed")
      expect(flightFgAfter?.closedReason).toBe("expired")

      const [flightAfter] = await db
        .select({ isPublished: schema.umrahPackageOptions.isPublished })
        .from(schema.umrahPackageOptions)
        .where(eq(schema.umrahPackageOptions.id, flightOpt!.id))
      expect(flightAfter?.isPublished).toBe(false)

      const [expRateAfter] = await db
        .select({ hygieneStatus: schema.visaRateCards.hygieneStatus })
        .from(schema.visaRateCards)
        .where(eq(schema.visaRateCards.id, expiredRate!.id))
      const [okRateAfter] = await db
        .select({ hygieneStatus: schema.visaRateCards.hygieneStatus })
        .from(schema.visaRateCards)
        .where(eq(schema.visaRateCards.id, activeRate!.id))
      expect(expRateAfter?.hygieneStatus).toBe("ignored")
      expect(okRateAfter?.hygieneStatus).toBe("active")
    },
    60_000
  )

  it(
    "supports UUID keyset batching on publish-staged, per-supplier hotel_aliases without starvation, and DISTINCT ON anti-eviction across 30+ runs",
    async () => {
      const [supA, supB] = await db
        .insert(schema.suppliers)
        .values([
          {
            name: `Spec68 Sup A ${suffix}`,
            slug: `spec68-sup-a-${suffix}`,
            codePrefix: "S6A",
            vendorAdapter: "manual",
            isActive: true,
          },
          {
            name: `Spec68 Sup B ${suffix}`,
            slug: `spec68-sup-b-${suffix}`,
            codePrefix: "S6B",
            vendorAdapter: "manual",
            isActive: true,
          },
        ])
        .returning({ id: schema.suppliers.id })
      createdSupplierIds.push(supA!.id, supB!.id)

      // 1. Per-supplier hotel_aliases Tier-0 vendor_hotel_ref persistence without cross-supplier starvation
      const [sharedHotel] = await db
        .insert(schema.hotels)
        .values({
          name: `Spec68 Shared Tower ${suffix}`,
          city: "makkah",
          canonicalKey: `spec68-shared-tower-${suffix}`,
          distanceMeters: 600,
          distanceLabel: "600m Walking",
          accessType: "walking",
          imageUrl: "/images/hotels/makkah-placeholder.jpg",
          isVerified: true,
          isActive: true,
        })
        .returning({ id: schema.hotels.id })
      createdHotelIds.push(sharedHotel!.id)

      const sharedAliasText = `spec68 shared tower ${suffix}`
      await db.insert(schema.hotelAliases).values([
        {
          hotelId: sharedHotel!.id,
          city: "makkah",
          aliasName: `Spec68 Shared Tower ${suffix}`,
          supplierId: supA!.id,
          vendorHotelRef: `REF-A-${suffix}`,
          normalizedAlias: sharedAliasText,
        },
        {
          hotelId: sharedHotel!.id,
          city: "makkah",
          aliasName: `Spec68 Shared Tower ${suffix}`,
          supplierId: supB!.id,
          vendorHotelRef: `REF-B-${suffix}`,
          normalizedAlias: sharedAliasText,
        },
      ])

      const persistedAliases = await db
        .select()
        .from(schema.hotelAliases)
        .where(
          and(
            eq(schema.hotelAliases.hotelId, sharedHotel!.id),
            eq(schema.hotelAliases.normalizedAlias, sharedAliasText)
          )
        )
      expect(persistedAliases).toHaveLength(2)

      // 2. publish-staged UUID keyset pagination across 3 staged tickets (maxItems=2 -> page1 hasMore=true, page2 hasMore=false)
      const stagedTickets = await db
        .insert(schema.vendorSyncItems)
        .values(
          [1, 2, 3].map((n) => ({
            supplierId: supA!.id,
            itemKind: "group_ticket" as const,
            vendorExternalRef: `s68:tkt:${suffix}:${n}`,
            status: "staged" as const,
            payloadJson: {
              vendorExternalRef: `s68:tkt:${suffix}:${n}`,
              upstreamSource: null,
              category: "umrah",
              isRoundTrip: true,
              originCode: "LHE",
              destinationCode: "JED",
              sector: "LHE-JED-LHE",
              airlineName: "Saudia",
              airlineIataCode: "SV",
              outboundFlightNumber: `SV73${n}`,
              outboundDate: "2027-07-10",
              outboundTime: "04:00",
              returnFlightNumber: `SV74${n}`,
              returnDate: "2027-07-24",
              returnTime: "15:00",
              baggage: "46 KG",
              mealIncluded: null,
              seatsAvailable: 12,
              trueNetPkr: { adult: 160_000, child: 145_000, infant: 42_000 },
            },
          }))
        )
        .returning({ id: schema.vendorSyncItems.id })
      createdSyncItemIds.push(...stagedTickets.map((r) => r.id))

      const page1 = await withTransaction((tx) =>
        autoPublishStagedSyncItemsTx(tx, {
          supplierId: supA!.id,
          itemKind: "group_ticket",
          maxItems: 2,
          normalizeExistingPrefixes: false,
        })
      )
      expect(page1.publishedTickets).toBe(2)
      expect(page1.hasMore).toBe(true)
      expect(page1.nextCursor).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      )

      const page2 = await withTransaction((tx) =>
        autoPublishStagedSyncItemsTx(tx, {
          supplierId: supA!.id,
          itemKind: "group_ticket",
          maxItems: 2,
          cursor: page1.nextCursor!,
          normalizeExistingPrefixes: false,
        })
      )
      expect(page2.publishedTickets).toBe(1)
      expect(page2.hasMore).toBe(false)
      expect(page2.nextCursor).toBeNull()

      // 3. DISTINCT ON (supplier_id) non-eviction across 30+ newer runs of Supplier B
      const baseMs = Date.now()
      const alertRuns = await db
        .insert(schema.vendorSyncRuns)
        .values([
          {
            runId: `s68-alert-a-${suffix}`,
            supplierId: supA!.id,
            triggerKind: "scheduled",
            phase: "phase1_fast",
            status: "cooldown",
            failureKind: "totp_required",
            startedAt: new Date(baseMs - 7_200_000),
            cooldownUntil: new Date(baseMs + 3_600_000),
            errorSummary: "KPT 2FA required",
          },
          ...Array.from({ length: 30 }, (_, idx) => ({
            runId: `s68-ok-b-${suffix}-${idx}`,
            supplierId: supB!.id,
            triggerKind: "scheduled" as const,
            phase: "phase1_fast" as const,
            status: "succeeded" as const,
            startedAt: new Date(baseMs - (30 - idx) * 60_000),
          })),
        ])
        .returning({ id: schema.vendorSyncRuns.id })
      createdSyncRunIds.push(...alertRuns.map((r) => r.id))

      const distinctRes = await db.execute(sql`
        SELECT DISTINCT ON (r.supplier_id)
          r.supplier_id AS "supplierId",
          r.status,
          r.failure_kind AS "failureKind"
        FROM vendor_sync_runs r
        WHERE r.supplier_id IN (${supA!.id}, ${supB!.id})
        ORDER BY r.supplier_id, r.started_at DESC, r.id DESC
      `)
      const distinctRows = (
        distinctRes as unknown as {
          rows: Array<{
            supplierId: string
            status: string
            failureKind: string | null
          }>
        }
      ).rows
      const supARow = distinctRows.find((r) => r.supplierId === supA!.id)
      const supBRow = distinctRows.find((r) => r.supplierId === supB!.id)
      expect(supARow).toMatchObject({
        status: "cooldown",
        failureKind: "totp_required",
      })
      expect(supBRow).toMatchObject({
        status: "succeeded",
        failureKind: null,
      })
    },
    60_000
  )
})
