import assert from "node:assert/strict"
import crypto from "node:crypto"
import { after, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"
import { closeDatabasePool, db } from "../../../db"
import * as schema from "../../../db/schema"
import { submitGroupBookingApplication } from "../../../app/actions/applications"
import { addDaysToDateString } from "../../../components/planner/planner-context"
import { getTodayPktIso } from "../../../components/public/public-utils"

describe("F-PUB T-019 (OD-09d): Group Booking Cross-Package Guard, Seat/Status Validation & Soft-Hold Seat Policy", () => {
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

  it("blocks cross-package departure injection, sold_out/past batches, and seat overflow while allowing infants (0 seats) without incrementing bookedSeats (OD-09d)", async () => {
    const uid = crypto.randomBytes(4).toString("hex")
    const todayPkt = getTodayPktIso()
    const futureDepDate = addDaysToDateString(todayPkt, 30)
    const futureRetDate = addDaysToDateString(futureDepDate, 14)
    const pastDepDate = addDaysToDateString(todayPkt, -5)
    const pastRetDate = addDaysToDateString(todayPkt, 9)

    const [city] = await db.select().from(schema.departureCities).limit(1)
    assert.ok(city, "Expected at least one seeded departure city")

    const [supplier] = await db
      .insert(schema.suppliers)
      .values({
        name: `FPUB T019 Supplier ${uid}`,
        slug: `fpub-t019-sup-${uid}`,
        codePrefix: `F19${uid.slice(0, 2).toUpperCase()}`,
        vendorAdapter: "manual",
        isActive: true,
      })
      .returning()
    assert.ok(supplier)
    createdSupplierIds.push(supplier.id)

    // Foreign flight group belonging to pkgPremium
    const [depPremium] = await db
      .insert(schema.umrahFlightGroups)
      .values({
        batchCode: `FPUB-PREM-${uid.toUpperCase()}`,
        supplierId: supplier.id,
        vendorExternalRef: `fpub-t019-fg-prem-${uid}`,
        packageMode: "with_flight",
        departureCityId: city.id,
        departureDate: futureDepDate,
        returnDate: futureRetDate,
        durationDays: 15,
        totalSeats: 40,
        bookedSeats: 10,
        status: "open",
      })
      .returning()

    // Economy open flight group with exactly 3 remaining seats (totalSeats=20, bookedSeats=17)
    const [depEconomyOpen] = await db
      .insert(schema.umrahFlightGroups)
      .values({
        batchCode: `FPUB-ECO-OPEN-${uid.toUpperCase()}`,
        supplierId: supplier.id,
        vendorExternalRef: `fpub-t019-fg-open-${uid}`,
        packageMode: "with_flight",
        departureCityId: city.id,
        departureDate: futureDepDate,
        returnDate: futureRetDate,
        durationDays: 15,
        totalSeats: 20,
        bookedSeats: 17,
        status: "filling_fast",
      })
      .returning()

    // Economy sold_out flight group
    const [depEconomySoldOut] = await db
      .insert(schema.umrahFlightGroups)
      .values({
        batchCode: `FPUB-ECO-SOLD-${uid.toUpperCase()}`,
        supplierId: supplier.id,
        vendorExternalRef: `fpub-t019-fg-sold-${uid}`,
        packageMode: "with_flight",
        departureCityId: city.id,
        departureDate: futureDepDate,
        returnDate: futureRetDate,
        durationDays: 15,
        totalSeats: 20,
        bookedSeats: 20,
        status: "sold_out",
      })
      .returning()

    // Economy past-dated flight group
    const [depEconomyPast] = await db
      .insert(schema.umrahFlightGroups)
      .values({
        batchCode: `FPUB-ECO-PAST-${uid.toUpperCase()}`,
        supplierId: supplier.id,
        vendorExternalRef: `fpub-t019-fg-past-${uid}`,
        packageMode: "with_flight",
        departureCityId: city.id,
        departureDate: pastDepDate,
        returnDate: pastRetDate,
        durationDays: 15,
        totalSeats: 20,
        bookedSeats: 2,
        status: "open",
      })
      .returning()

    assert.ok(depPremium && depEconomyOpen && depEconomySoldOut && depEconomyPast)
    createdDepartureIds.push(
      depPremium.id,
      depEconomyOpen.id,
      depEconomySoldOut.id,
      depEconomyPast.id
    )

    const [pkgPremium] = await db
      .insert(schema.umrahPackageOptions)
      .values({
        flightGroupId: depPremium.id,
        slug: `fpub-t019-premium-${uid}`,
        optionCode: `OPT-PREM-${uid.toUpperCase()}`,
        title: `FPUB T019 Premium 5-Star (${uid})`,
        tier: "vip_5star",
        supplierId: supplier.id,
        vendorExternalRef: `fpub-t019-opt-prem-${uid}`,
        totalMakkahNights: 7,
        totalMadinahNights: 7,
        quadPkr: 650000,
        triplePkr: 720000,
        doublePkr: 810000,
        infantPkr: 95000,
        leadPricePkr: 650000,
        isLeadOption: true,
        isPublished: true,
      })
      .returning()

    const [pkgEconomy] = await db
      .insert(schema.umrahPackageOptions)
      .values({
        flightGroupId: depEconomyOpen.id,
        slug: `fpub-t019-economy-${uid}`,
        optionCode: `OPT-ECO-${uid.toUpperCase()}`,
        title: `FPUB T019 Economy (${uid})`,
        tier: "economy",
        supplierId: supplier.id,
        vendorExternalRef: `fpub-t019-opt-eco-${uid}`,
        totalMakkahNights: 7,
        totalMadinahNights: 7,
        quadPkr: 280000,
        triplePkr: 310000,
        doublePkr: 350000,
        infantPkr: 80000,
        leadPricePkr: 280000,
        isLeadOption: true,
        isPublished: true,
      })
      .returning()

    const [pkgEconomySoldOut] = await db
      .insert(schema.umrahPackageOptions)
      .values({
        flightGroupId: depEconomySoldOut.id,
        slug: `fpub-t019-soldout-${uid}`,
        optionCode: `OPT-SOLD-${uid.toUpperCase()}`,
        title: `FPUB T019 Economy SoldOut (${uid})`,
        tier: "economy",
        supplierId: supplier.id,
        vendorExternalRef: `fpub-t019-opt-sold-${uid}`,
        totalMakkahNights: 7,
        totalMadinahNights: 7,
        quadPkr: 280000,
        triplePkr: 310000,
        doublePkr: 350000,
        infantPkr: 80000,
        leadPricePkr: 280000,
        isLeadOption: true,
        isPublished: true,
      })
      .returning()

    const [pkgEconomyPast] = await db
      .insert(schema.umrahPackageOptions)
      .values({
        flightGroupId: depEconomyPast.id,
        slug: `fpub-t019-past-${uid}`,
        optionCode: `OPT-PAST-${uid.toUpperCase()}`,
        title: `FPUB T019 Economy Past (${uid})`,
        tier: "economy",
        supplierId: supplier.id,
        vendorExternalRef: `fpub-t019-opt-past-${uid}`,
        totalMakkahNights: 7,
        totalMadinahNights: 7,
        quadPkr: 280000,
        triplePkr: 310000,
        doublePkr: 350000,
        infantPkr: 80000,
        leadPricePkr: 280000,
        isLeadOption: true,
        isPublished: true,
      })
      .returning()

    assert.ok(pkgPremium && pkgEconomy && pkgEconomySoldOut && pkgEconomyPast)
    createdPackageIds.push(
      pkgPremium.id,
      pkgEconomy.id,
      pkgEconomySoldOut.id,
      pkgEconomyPast.id
    )

    // 1. Cross-package mismatch (Economy option + Premium flight group) MUST be rejected
    const crossPkgRes = await submitGroupBookingApplication({
      clientSubmissionId: `fpub-t019-cross-${crypto.randomUUID()}`,
      packageOptionId: pkgEconomy.id,
      flightGroupId: depPremium.id,
      roomOccupancyTier: "quad",
      passengers: { adults: 2, children: 0, infants: 0 },
      contact: {
        customerName: "Cross Package Attacker",
        customerPhone: "03274029701",
        customerCity: "Lahore",
      },
      _testIp: "198.51.100.71",
    })
    assert.equal(crossPkgRes.success, false)
    assert.match(crossPkgRes.error ?? "", /does not belong to this flight group/i)

    // 2. Sold-out departure rejected
    const soldOutRes = await submitGroupBookingApplication({
      clientSubmissionId: `fpub-t019-soldout-${crypto.randomUUID()}`,
      packageOptionId: pkgEconomySoldOut.id,
      flightGroupId: depEconomySoldOut.id,
      roomOccupancyTier: "quad",
      passengers: { adults: 1, children: 0, infants: 0 },
      contact: {
        customerName: "Sold Out Pilgrim",
        customerPhone: "03274029701",
        customerCity: "Lahore",
      },
      _testIp: "198.51.100.72",
    })
    assert.equal(soldOutRes.success, false)
    assert.match(soldOutRes.error ?? "", /closed or sold out/i)

    // 3. Past departure rejected
    const pastRes = await submitGroupBookingApplication({
      clientSubmissionId: `fpub-t019-past-${crypto.randomUUID()}`,
      packageOptionId: pkgEconomyPast.id,
      flightGroupId: depEconomyPast.id,
      roomOccupancyTier: "quad",
      passengers: { adults: 1, children: 0, infants: 0 },
      contact: {
        customerName: "Past Batch Pilgrim",
        customerPhone: "03274029701",
        customerCity: "Lahore",
      },
      _testIp: "198.51.100.73",
    })
    assert.equal(pastRes.success, false)
    assert.match(pastRes.error ?? "", /already passed/i)

    // 4. Seat overflow rejected (4 seated pilgrims > 3 remaining seats)
    const seatOverflowRes = await submitGroupBookingApplication({
      clientSubmissionId: `fpub-t019-overflow-${crypto.randomUUID()}`,
      packageOptionId: pkgEconomy.id,
      flightGroupId: depEconomyOpen.id,
      roomOccupancyTier: "quad",
      passengers: { adults: 3, children: 1, infants: 0 },
      contact: {
        customerName: "Overflow Pilgrim",
        customerPhone: "03274029701",
        customerCity: "Lahore",
      },
      _testIp: "198.51.100.74",
    })
    assert.equal(seatOverflowRes.success, false)
    assert.match(seatOverflowRes.error ?? "", /3 seat\(s\) remain/i)

    // 5. Valid booking with 2 adults + 1 child (= 3 seats) + 2 infants (= 0 seats, 5 passports) SUCCEEDS!
    //    And per OD-09d, bookedSeats remains 17 (soft-held until admin confirmation)!
    const validRes = await submitGroupBookingApplication({
      clientSubmissionId: `fpub-t019-valid-${crypto.randomUUID()}`,
      packageOptionId: pkgEconomy.id,
      flightGroupId: depEconomyOpen.id,
      roomOccupancyTier: "triple",
      passengers: { adults: 2, children: 1, infants: 2 },
      contact: {
        customerName: "Valid Family Pilgrim",
        customerPhone: "03274029701",
        customerCity: "Lahore",
      },
      _testIp: "198.51.100.75",
    })
    assert.equal(validRes.success, true, validRes.error)
    assert.ok(validRes.applicationId)
    createdAppIds.push(validRes.applicationId)

    // 3 * 310,000 + 2 * 80,000 = 930,000 + 160,000 = 1,090,000 PKR
    assert.equal(validRes.estimatedTotalPkr, 1090000)

    const reloadedDep = await db.query.umrahFlightGroups.findFirst({
      where: eq(schema.umrahFlightGroups.id, depEconomyOpen.id),
    })
    assert.equal(
      reloadedDep?.bookedSeats,
      17,
      "OD-09d: public group inquiry must NOT hard-deduct bookedSeats prior to deposit verification"
    )
  })
})
