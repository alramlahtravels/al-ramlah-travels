// covers: AC-4
import "../setup/hermetic-env"
import { describe, expect, it } from "vitest"
import { parseInquirySnapshotJsonb } from "@/db/schema/jsonb-parsers"
import {
  buildCustomInquirySnapshot,
  buildGroupPackageInquirySnapshot,
  buildGroupTicketInquirySnapshot,
  buildStayLegsFromGroupPackage,
  matchVendorOptionFromSyncRows,
  MAX_SNAPSHOT_BACKUP_VENDORS,
  sanitizeInquirySnapshotForRole,
} from "@/lib/domain/inquiry-snapshot"
import {
  resolveGroupBookingItinerary,
  resolveGroupBookingItineraryWithSync,
  SNAPSHOT_UNAVAILABLE_MESSAGE,
} from "@/lib/domain/voucher-itinerary"

describe("Spec 0062 (AC-4): Immutable Inquiry Snapshot & Tier-0 Fail-Closed Voucher Resolution", () => {
  // covers: AC-4
  it("builds valid write-once group package, group ticket, and custom inquiry snapshots (incl. 3-leg split stays, orSimilar, CWB, and backupVendors cap=5)", () => {
    const pkgSnapshot = buildGroupPackageInquirySnapshot({
      capturedAtIso: "2026-12-21T12:00:00Z",
      vendor: {
        supplierId: "sup-upsky-01",
        vendorKey: "upsky",
        supplierTier: "direct",
        priceBasis: "commission_gross",
        upstreamSource: "commission",
        vendorExternalRef: "UPK-PKG-901",
        rawOptionRef: "raw-opt-3leg",
        portalMeta: { sourcePortal: "upsky" },
      },
      flight: {
        batchCode: "UPK-BATCH-77",
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        airlineIata: "SV",
        airlineName: "Saudia",
        outboundFlightNumber: "SV 735",
        outboundDate: "2027-02-10",
        outboundTime: "08:00",
        returnFlightNumber: "SV 734",
        returnDate: "2027-02-24",
        returnTime: "18:00",
        baggageAllowance: "30kg + 7kg",
        outboundBaggageKg: 30,
        returnBaggageKg: 30,
        mealIncluded: true,
        seatsRemainingAtInquiry: 9,
      },
      hotels: {
        stays: [
          {
            leg: 1,
            city: "makkah",
            hotelId: null,
            name: "Emaar Grand Makkah",
            stars: 4,
            distanceMeters: 450,
            isShuttle: false,
            orSimilar: true,
            nights: 4,
          },
          {
            leg: 2,
            city: "madinah",
            hotelId: null,
            name: "Anwar Al Madinah",
            stars: 5,
            distanceMeters: 120,
            isShuttle: false,
            orSimilar: false,
            nights: 5,
          },
          {
            leg: 3,
            city: "makkah",
            hotelId: null,
            name: "Swissotel Al Maqam",
            stars: 5,
            distanceMeters: 50,
            isShuttle: false,
            orSimilar: false,
            nights: 5,
          },
        ],
        inclusions: {
          visa: true,
          transport: true,
          ziyarat: true,
          giftedInclusions: ["Zamzam 5L"],
          hotelMealPlan: "breakfast",
        },
        roomOccupancyRule: 1,
      },
      pricing: {
        selectedRoomType: "quad",
        pax: {
          adults: 2,
          childrenWithBed: 1,
          childrenWithoutBed: 1,
          infants: 1,
        },
        unitRetailPkr: 280_000,
        unitNetPkr: 255_000,
        cwbRetailPkr: 135_000,
        cwbNetPkr: 115_000,
        infantRetailPkr: 65_000,
        infantNetPkr: 55_000,
        totalRetailPkr: 1_040_000,
        totalNetPkr: 935_000,
      },
      backupVendors: [
        {
          supplierId: "b7",
          vendorKey: "reseller-expensive",
          supplierTier: "reseller",
          unitNetPkr: 290_000,
          seatsRemaining: 5,
        },
        {
          supplierId: "b1",
          vendorKey: "direct-cheap",
          supplierTier: "direct",
          unitNetPkr: 250_000,
          seatsRemaining: 4,
        },
        {
          supplierId: "b2",
          vendorKey: "direct-mid",
          supplierTier: "direct",
          unitNetPkr: 260_000,
          seatsRemaining: 8,
        },
        {
          supplierId: "b3",
          vendorKey: "consol-1",
          supplierTier: "consolidator",
          unitNetPkr: 252_000,
          seatsRemaining: 10,
        },
        {
          supplierId: "b4",
          vendorKey: "consol-2",
          supplierTier: "consolidator",
          unitNetPkr: 254_000,
          seatsRemaining: 6,
        },
        {
          supplierId: "b5",
          vendorKey: "consol-3",
          supplierTier: "consolidator",
          unitNetPkr: 259_000,
          seatsRemaining: 12,
        },
        {
          supplierId: "b6",
          vendorKey: "reseller-cheap",
          supplierTier: "reseller",
          unitNetPkr: 245_000,
          seatsRemaining: 20,
        },
      ],
    })

    const parsed = parseInquirySnapshotJsonb(pkgSnapshot)
    expect(parsed).not.toBeNull()
    expect(parsed?.schemaVersion).toBe(1)
    expect(parsed?.hotels?.stays).toHaveLength(3)
    expect(parsed?.hotels?.stays[0]?.orSimilar).toBe(true)
    expect(parsed?.hotels?.stays.map((s) => s.city)).toEqual([
      "makkah",
      "madinah",
      "makkah",
    ])
    expect(parsed?.pricing.pax.childrenWithoutBed).toBe(1)
    expect(parsed?.backupVendors).toHaveLength(MAX_SNAPSHOT_BACKUP_VENDORS)
    expect(parsed?.backupVendors[0]?.vendorKey).toBe("direct-cheap")
    expect(parsed?.backupVendors[1]?.vendorKey).toBe("direct-mid")
    expect(parsed?.backupVendors[2]?.vendorKey).toBe("consol-1")

    const tktSnapshot = buildGroupTicketInquirySnapshot({
      capturedAtIso: "2026-12-21T12:00:00Z",
      vendor: {
        supplierId: "sup-jnh",
        vendorKey: "jinnah",
        supplierTier: "consolidator",
        priceBasis: "public_retail",
        vendorExternalRef: "JNH-TKT-01",
      },
      flight: {
        batchCode: "JNH-TKT-01",
        gatewayCode: "ISB",
        arrivalAirportCode: "JED",
        outboundFlightNumber: "PA 470",
        outboundDate: "2027-03-01",
      },
      pricing: {
        selectedRoomType: "quad", // must be forced to null for ticket snapshots
        pax: { adults: 1, childrenWithBed: 0, childrenWithoutBed: 0, infants: 0 },
        unitRetailPkr: 160_000,
        totalRetailPkr: 160_000,
      },
    })
    expect(tktSnapshot.bookingKind).toBe("group_ticket")
    expect(tktSnapshot.hotels).toBeNull()
    expect(tktSnapshot.pricing.selectedRoomType).toBeNull()

    const customSnapshot = buildCustomInquirySnapshot({
      capturedAtIso: "2026-12-21T12:00:00Z",
      pricing: {
        pax: { adults: 2, childrenWithBed: 0, childrenWithoutBed: 0, infants: 0 },
        totalRetailPkr: 540_000,
      },
    })
    expect(customSnapshot.bookingKind).toBe("custom_builder")
    expect(customSnapshot.vendor).toBeNull()
    expect(customSnapshot.backupVendors).toEqual([])

    // Invalid payload rejected by Zod parser
    expect(parseInquirySnapshotJsonb({ schemaVersion: 99 })).toBeNull()
    expect(parseInquirySnapshotJsonb(null)).toBeNull()
  })

  // covers: AC-4
  it("sanitizeInquirySnapshotForRole preserves full data for super_admin and strips vendor/net/backupVendors + masks batchCode for staff and public", () => {
    const raw = buildGroupPackageInquirySnapshot({
      capturedAtIso: "2026-12-21T12:00:00Z",
      vendor: {
        supplierId: "sup-rhm",
        vendorKey: "rahimia",
        supplierTier: "direct",
        priceBasis: "b2b_net",
        vendorExternalRef: "RHM-900",
      },
      flight: {
        batchCode: "RHM-BATCH-55",
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        outboundFlightNumber: "SV 735",
      },
      pricing: {
        selectedRoomType: "quad",
        pax: { adults: 2, childrenWithBed: 0, childrenWithoutBed: 0, infants: 0 },
        unitRetailPkr: 280_000,
        unitNetPkr: 255_000,
        cwbRetailPkr: 120_000,
        cwbNetPkr: 100_000,
        infantRetailPkr: 60_000,
        infantNetPkr: 50_000,
        totalRetailPkr: 560_000,
        totalNetPkr: 510_000,
      },
      backupVendors: [
        {
          supplierId: "b1",
          vendorKey: "upsky",
          supplierTier: "direct",
          unitNetPkr: 252_000,
          seatsRemaining: 6,
        },
      ],
    })

    const adminView = sanitizeInquirySnapshotForRole(raw, "super_admin")
    expect(adminView?.vendor?.vendorExternalRef).toBe("RHM-900")
    expect(adminView?.backupVendors).toHaveLength(1)
    expect(adminView?.pricing.totalNetPkr).toBe(510_000)
    expect(adminView?.flight?.batchCode).toBe("RHM-BATCH-55")

    for (const role of ["staff", "public"] as const) {
      const redacted = sanitizeInquirySnapshotForRole(raw, role)
      expect(redacted?.vendor).toBeNull()
      expect(redacted?.backupVendors).toEqual([])
      expect(redacted?.pricing.unitNetPkr).toBeNull()
      expect(redacted?.pricing.cwbNetPkr).toBeNull()
      expect(redacted?.pricing.infantNetPkr).toBeNull()
      expect(redacted?.pricing.totalNetPkr).toBeNull()
      expect(redacted?.pricing.totalRetailPkr).toBe(560_000)
      expect(redacted?.flight?.batchCode).toBe("ART-BATCH-55")
    }
  })

  // covers: AC-4
  it("resolves Tier 0 inquirySnapshotJson authoritatively and fails closed instead of substituting lead master hotels on missing option", async () => {
    const snapshot = buildGroupPackageInquirySnapshot({
      capturedAtIso: "2026-12-21T12:00:00Z",
      flight: {
        batchCode: "UPK-777",
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        airlineIata: "SV",
        airlineName: "Saudia",
        outboundFlightNumber: "SV 735",
        outboundDate: "2027-02-10",
      },
      hotels: {
        stays: [
          {
            leg: 1,
            city: "makkah",
            hotelId: null,
            name: "Frozen Snapshot Makkah Hotel",
            stars: 5,
            distanceMeters: 150,
            isShuttle: false,
            orSimilar: false,
            nights: 7,
          },
          {
            leg: 2,
            city: "madinah",
            hotelId: null,
            name: "Frozen Snapshot Madinah Hotel",
            stars: 5,
            distanceMeters: 100,
            isShuttle: false,
            orSimilar: false,
            nights: 6,
          },
        ],
        inclusions: {
          visa: true,
          transport: true,
          ziyarat: true,
          giftedInclusions: [],
          hotelMealPlan: "breakfast",
        },
      },
      pricing: {
        selectedRoomType: "quad",
        pax: { adults: 2, childrenWithBed: 0, childrenWithoutBed: 0, infants: 0 },
        totalRetailPkr: 560_000,
      },
    })

    // Even when customerPriceNotes is edited and vendorSyncPayloads is empty, Tier 0 wins!
    const tier0 = await resolveGroupBookingItineraryWithSync({
      inquirySnapshotJson: snapshot,
      selectedHotelOptionCode: "OPT-DEAD-999",
      customerPriceNotes: "[Option OPT-DEAD-999: Tampered Makkah & Tampered Madinah]",
      vendorSyncPayloads: [],
      groupPackage: {
        id: "pkg-01",
        makkahHotelNameSnapshot: "Wrong Live Master Makkah",
        madinahHotelNameSnapshot: "Wrong Live Master Madinah",
        makkahNights: 7,
        madinahNights: 6,
      },
    })
    expect(tier0.resolutionTier).toBe("snapshot")
    expect(tier0.snapshotUnavailable).toBe(false)
    expect(tier0.makkahHotel?.hotelName).toBe("Frozen Snapshot Makkah Hotel")
    expect(tier0.madinahHotel?.hotelName).toBe("Frozen Snapshot Madinah Hotel")
    expect(tier0.flight?.batchCode).toBe("ART-777")

    // Legacy row with explicit selectedHotelOptionCode missing in Tiers 0-3 MUST fail closed!
    const failedClosed = resolveGroupBookingItinerary({
      inquirySnapshotJson: null,
      selectedHotelOptionCode: "OPT-REMOVED-404",
      customerPriceNotes: "No bracketed hotel snapshot here",
      vendorSyncPayloads: [],
      groupPackage: {
        id: "pkg-01",
        makkahHotelNameSnapshot: "Forbidden Fallback Master Makkah",
        madinahHotelNameSnapshot: "Forbidden Fallback Master Madinah",
        makkahNights: 7,
        madinahNights: 6,
        multiHotelOptions: [],
      },
    })
    expect(failedClosed.resolutionTier).toBe("unavailable")
    expect(failedClosed.snapshotUnavailable).toBe(true)
    expect(failedClosed.snapshotUnavailableMessage).toBe(
      SNAPSHOT_UNAVAILABLE_MESSAGE
    )
    expect(failedClosed.makkahHotel).toBeNull()
    expect(failedClosed.madinahHotel).toBeNull()
  })

  // covers: AC-4
  it("matchVendorOptionFromSyncRows returns empty optionStayLegs when explicit optionCode misses so matchedMultiOption wins", () => {
    const syncRows = [
      {
        vendorExternalRef: "UPK-LEAD-01",
        upstreamSource: "commission",
        payloadJson: {
          stayLegs: [
            {
              leg: 1,
              city: "makkah",
              hotelId: null,
              name: "Wrong Lead Row Makkah Hotel",
              stars: 3,
              distanceMeters: 2000,
              isShuttle: true,
              orSimilar: false,
              nights: 7,
            },
            {
              leg: 2,
              city: "madinah",
              hotelId: null,
              name: "Wrong Lead Row Madinah Hotel",
              stars: 3,
              distanceMeters: 1500,
              isShuttle: true,
              orSimilar: false,
              nights: 6,
            },
          ],
          hotelOptions: [
            {
              optionRef: "raw-lead-opt",
              title: "Lead Option",
              makkahNights: 7,
              madinahNights: 6,
              makkahHotel: {
                name: "Wrong Lead Row Makkah Hotel",
                stars: 3,
                distanceMeters: 2000,
                isShuttle: true,
              },
              madinahHotel: {
                name: "Wrong Lead Row Madinah Hotel",
                stars: 3,
                distanceMeters: 1500,
                isShuttle: true,
              },
              trueNetPkr: {
                sharing: 210_000,
                quint: 220_000,
                quad: 230_000,
                triple: 250_000,
                double: 280_000,
              },
            },
          ],
        },
      },
    ]

    const miss = matchVendorOptionFromSyncRows({
      packageId: "pkg-miss-0062",
      optionCode: "OPT-MISS-999",
      roomType: "quad",
      syncRows,
    })
    expect(miss).not.toBeNull()
    expect(miss?.matchedOption).toBeNull()
    expect(miss?.optionStayLegs).toEqual([])

    const stays = buildStayLegsFromGroupPackage({
      optionStayLegs: miss?.optionStayLegs,
      matchedOption: miss?.matchedOption,
      matchedMultiOption: {
        makkahHotelName: "Booked Multi Option Makkah",
        makkahShuttle: false,
        madinahHotelName: "Booked Multi Option Madinah",
        madinahShuttle: false,
      },
      defaultMakkahNights: 7,
      defaultMadinahNights: 6,
    })
    expect(stays.map((s) => s.name)).toEqual([
      "Booked Multi Option Makkah",
      "Booked Multi Option Madinah",
    ])

    // When no explicit optionCode is provided, lead row stayLegs remain usable
    const leadFallback = matchVendorOptionFromSyncRows({
      packageId: "pkg-miss-0062",
      optionCode: null,
      roomType: "quad",
      syncRows,
    })
    expect(leadFallback?.matchedOption?.optionRef).toBe("raw-lead-opt")
    expect(leadFallback?.optionStayLegs).toHaveLength(2)
  })
})
