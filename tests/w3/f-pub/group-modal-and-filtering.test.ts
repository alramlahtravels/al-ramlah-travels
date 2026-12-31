import assert from "node:assert/strict"
import crypto from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import React from "react"
import { after, describe, it } from "node:test"
import { renderToStaticMarkup } from "react-dom/server"
import { inArray } from "drizzle-orm"
import { closeDatabasePool, db } from "../../../db"
import * as schema from "../../../db/schema"
import { submitGroupBookingApplication } from "../../../app/actions/applications"
import { GroupPackagesSection } from "../../../components/public/group-packages-section"
import { addDaysToDateString } from "../../../components/planner/planner-context"
import { getTodayPktIso } from "../../../components/public/public-utils"

describe("F-PUB T-054: GroupBookingModal Error Alert, Expired/Sold-Out Filtering & multiHotelOptions Pricing", () => {
  const createdAppIds: string[] = []
  const createdDepartureIds: string[] = []
  const createdPackageIds: string[] = []
  const createdSupplierIds: string[] = []

  after(async () => {
    if (createdAppIds.length > 0) {
      await db
        .delete(schema.applications)
        .where(inArray(schema.applications.id, createdAppIds))
    }
    if (createdPackageIds.length > 0) {
      await db
        .delete(schema.umrahPackageOptions)
        .where(inArray(schema.umrahPackageOptions.id, createdPackageIds))
    }
    if (createdDepartureIds.length > 0) {
      await db
        .delete(schema.umrahFlightGroups)
        .where(inArray(schema.umrahFlightGroups.id, createdDepartureIds))
    }
    if (createdSupplierIds.length > 0) {
      await db
        .delete(schema.suppliers)
        .where(inArray(schema.suppliers.id, createdSupplierIds))
    }
    await closeDatabasePool()
  })

  it("filters out expired/sold_out/closed departures in GroupPackagesSection and hides packages with zero bookable batches", () => {
    const today = getTodayPktIso()
    const futureDate = addDaysToDateString(today, 20)
    const pastDate = addDaysToDateString(today, -3)

    const html = renderToStaticMarkup(
      React.createElement(GroupPackagesSection, {
        agencyWhatsapp: "03274029701",
        packages: [
          {
            id: "pkg-expired-only",
            slug: "expired-ramadan-special",
            title: "EXPIRED_PACKAGE_SHOULD_HIDE",
            tier: "economy",
            durationDays: 15,
            makkahHotelName: "Old Hotel",
            makkahNights: 7,
            madinahHotelName: "Old Madinah",
            madinahNights: 7,
            quadPricePkr: 250000,
            triplePricePkr: 270000,
            doublePricePkr: 300000,
            departures: [
              {
                id: "dep-past",
                batchCode: "PAST-BATCH-01",
                departureDate: pastDate,
                returnDate: today,
                totalSeats: 30,
                bookedSeats: 5,
                status: "open",
              },
              {
                id: "dep-soldout",
                batchCode: "SOLDOUT-BATCH-02",
                departureDate: futureDate,
                returnDate: addDaysToDateString(futureDate, 14),
                totalSeats: 30,
                bookedSeats: 30,
                status: "sold_out",
              },
            ],
          },
          {
            id: "pkg-live-open",
            slug: "live-shaban-package",
            title: "LIVE_BOOKABLE_PACKAGE_VISIBLE",
            tier: "five_star",
            durationDays: 15,
            makkahHotelName: "Fairmont Makkah",
            makkahNights: 7,
            madinahHotelName: "Pullman Zamzam",
            madinahNights: 7,
            quadPricePkr: 540000,
            triplePricePkr: 590000,
            doublePricePkr: 660000,
            departures: [
              {
                id: "dep-live-open",
                batchCode: "OPEN-BATCH-99",
                departureDate: futureDate,
                returnDate: addDaysToDateString(futureDate, 14),
                totalSeats: 40,
                bookedSeats: 12,
                status: "open",
              },
            ],
          },
        ],
      })
    )

    assert.ok(!html.includes("EXPIRED_PACKAGE_SHOULD_HIDE"))
    assert.ok(html.includes("LIVE_BOOKABLE_PACKAGE_VISIBLE"))
  })

  it("wires role='alert' error banner and multiHotelOptions radio selection in GroupBookingModal + prices selected hotel tier on server", async () => {
    const modalSource = await fs.readFile(
      path.join(process.cwd(), "components/public/group-booking-modal.tsx"),
      "utf8"
    )
    assert.match(modalSource, /role="alert"/)
    assert.match(modalSource, /selectedHotelOptionCode/)
    assert.match(modalSource, /multiHotelOptions/)

    const uid = crypto.randomBytes(4).toString("hex")
    const futureDep = addDaysToDateString(getTodayPktIso(), 35)
    const futureRet = addDaysToDateString(futureDep, 14)

    const [supplier] = await db
      .insert(schema.suppliers)
      .values({
        name: `FPUB T054 Supplier ${uid}`,
        slug: `fpub-t054-sup-${uid}`,
        codePrefix: `F54${uid.slice(0, 2).toUpperCase()}`,
        vendorAdapter: "manual",
        isActive: true,
      })
      .returning()
    assert.ok(supplier)
    createdSupplierIds.push(supplier.id)

    const [city] = await db.select().from(schema.departureCities).limit(1)
    assert.ok(city)

    const [dep] = await db
      .insert(schema.umrahFlightGroups)
      .values({
        batchCode: `FPUB-MH-${uid.toUpperCase()}`,
        supplierId: supplier.id,
        vendorExternalRef: `fpub-t054-fg-${uid}`,
        packageMode: "with_flight",
        departureCityId: city.id,
        departureDate: futureDep,
        returnDate: futureRet,
        durationDays: 15,
        totalSeats: 30,
        bookedSeats: 4,
        status: "open",
      })
      .returning()
    assert.ok(dep)
    createdDepartureIds.push(dep.id)

    const [pkgSilver, pkgRoyal] = await db
      .insert(schema.umrahPackageOptions)
      .values([
        {
          flightGroupId: dep.id,
          slug: `fpub-t054-silver-${uid}`,
          optionCode: "PKG-SILVER",
          title: `FPUB Multi-Hotel Silver (${uid})`,
          tier: "4_star",
          supplierId: supplier.id,
          vendorExternalRef: `fpub-t054-opt-silver-${uid}`,
          totalMakkahNights: 7,
          totalMadinahNights: 7,
          sharingPkr: 290000,
          quadPkr: 310000,
          triplePkr: 340000,
          doublePkr: 380000,
          infantPkr: 70000,
          leadPricePkr: 290000,
          isLeadOption: true,
          isPublished: true,
        },
        {
          flightGroupId: dep.id,
          slug: `fpub-t054-royal-${uid}`,
          optionCode: "PKG-ROYAL",
          title: `FPUB Multi-Hotel Royal (${uid})`,
          tier: "vip_5star",
          supplierId: supplier.id,
          vendorExternalRef: `fpub-t054-opt-royal-${uid}`,
          totalMakkahNights: 7,
          totalMadinahNights: 7,
          sharingPkr: 465000,
          quadPkr: 495000,
          triplePkr: 545000,
          doublePkr: 615000,
          infantPkr: 70000,
          leadPricePkr: 465000,
          isLeadOption: false,
          isPublished: true,
        },
      ])
      .returning()
    assert.ok(pkgSilver && pkgRoyal)
    createdPackageIds.push(pkgSilver.id, pkgRoyal.id)

    // Invalid option code rejected cleanly
    const badOpt = await submitGroupBookingApplication({
      clientSubmissionId: `fpub-t054-badopt-${crypto.randomUUID()}`,
      packageOptionId: pkgSilver.id,
      flightGroupId: dep.id,
      roomOccupancyTier: "double",
      selectedHotelOptionCode: "NON_EXISTENT_TIER",
      passengers: { adults: 2, children: 0, infants: 0 },
      contact: {
        customerName: "Invalid Tier Pilgrim",
        customerPhone: "03274029701",
        customerCity: "Lahore",
      },
      _testIp: "198.51.100.101",
    })
    assert.equal(badOpt.success, false)
    assert.match(badOpt.error ?? "", /hotel package option is invalid/i)

    // Selecting PKG-ROYAL + double prices at 2 * 615,000 = 1,230,000 PKR (not 2 * 380,000!)
    const royalRes = await submitGroupBookingApplication({
      clientSubmissionId: `fpub-t054-royal-${crypto.randomUUID()}`,
      packageOptionId: pkgSilver.id,
      flightGroupId: dep.id,
      roomOccupancyTier: "double",
      selectedHotelOptionCode: "PKG-ROYAL",
      passengers: { adults: 2, children: 0, infants: 0 },
      contact: {
        customerName: "Royal Tier Pilgrim",
        customerPhone: "03274029701",
        customerCity: "Lahore",
      },
      _testIp: "198.51.100.102",
    })
    assert.equal(royalRes.success, true, royalRes.error)
    if (royalRes.applicationId) createdAppIds.push(royalRes.applicationId)
    assert.equal(royalRes.estimatedTotalPkr, 1230000)
  })
})
