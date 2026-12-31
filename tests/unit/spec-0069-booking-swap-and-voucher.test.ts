// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7
import "../setup/hermetic-env"
import { beforeEach, describe, expect, it, vi } from "vitest"
import * as schema from "@/db/schema"
import {
  multiHotelOptionSchema,
  parseInquirySnapshotJsonb,
  type InquirySnapshot,
} from "@/db/schema/jsonb-parsers"
import {
  CITY_SEQUENCES,
  formatCitySequence,
  getExpectedAirportsForSequence,
  inferCitySequenceFromStays,
} from "@/lib/domain/date-chaining"
import {
  buildHonestFlightSector,
  formatHotelDisplayName,
  resolveMatchedTicketOffer,
} from "@/lib/umrah/display-formatters"
import {
  evaluateAdminVoucherGate,
  PREPAID_ISSUANCE_HOLD_HEADING,
  PREPAID_ISSUANCE_HOLD_MESSAGE,
  requiresSupplierPnrVoucherGate,
} from "@/components/admin/applications/voucher-gate"
import {
  buildMatrixOptionCode,
  captureGroupPackageSnapshotTx,
  captureGroupTicketSnapshotTx,
  sanitizeInquirySnapshotForRole,
} from "@/lib/domain/inquiry-snapshot"
import {
  evaluateApplicationVendorDrift,
  evaluateApplicationVendorDriftPure,
  sanitizeInquirySnapshotForStaff,
} from "@/lib/domain/application-drift"
import { resolveGroupBookingItinerary } from "@/lib/domain/voucher-itinerary"
import { deduplicatePublicGroupTickets } from "@/lib/seo/public-queries"
import type { PublicGroupTicketDto } from "@/lib/seo/public-queries"
import { groupBookingSchema } from "@/lib/validations/application"

// ==========================================
// 1. PURE DOMAIN & DTO CONTRACT TESTS
// ==========================================

describe("Spec 0069: FLOW-01 & FLOW-02 — Adult-Only Ticket Policy & Family Backup Failover", () => {
  const baseAdultOnlyTicket: PublicGroupTicketDto = {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "khi-jed-sv701-adult-only",
    ticketCode: "ART-TKT-A1",
    category: "umrah",
    isRoundTrip: true,
    originCode: "KHI",
    destinationCode: "JED",
    sector: "KHI-JED-KHI",
    airlineNameSnapshot: "Saudia",
    airline: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      name: "Saudia",
      iataCode: "SV",
      logoUrl: null,
      isDirectAvailable: true,
      isConnectingAvailable: false,
    },
    departureCity: {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      cityName: "Karachi",
      name: "Karachi",
      airportCode: "KHI",
      airportName: "Jinnah International Airport",
    },
    outboundFlightNumber: "SV-701",
    outboundDate: "2027-02-10",
    outboundTime: "04:00",
    returnFlightNumber: "SV-702",
    returnDate: "2027-02-24",
    returnTime: "18:30",
    baggageAllowance: "30 KG + 7 KG",
    mealIncluded: null,
    allowsChildren: false,
    allowsInfants: false,
    isDirect: true,
    stopsCount: 0,
    viaAirportCode: null,
    segments: null,
    seatsPlus: false,
    totalSeats: 20,
    bookedSeats: 4,
    seatsRemaining: 16,
    status: "open",
    adultPricePkr: 145_000,
    childPricePkr: 0,
    infantPricePkr: 0,
    isFeatured: false,
    updatedAt: new Date("2027-01-01T00:00:00Z"),
    backupOffers: [],
    hasChildFriendlyBackup: false,
  }

  it("allows adults-only bookings on Adult-Only primary ticket", () => {
    const match = resolveMatchedTicketOffer(baseAdultOnlyTicket, 2, {
      children: 0,
      infants: 0,
    })
    expect(match.eligible).toBe(true)
    expect(match.isBackup).toBe(false)
    expect(match.ticketId).toBe(baseAdultOnlyTicket.id)
    expect(match.allowsChildren).toBe(false)
    expect(match.allowsInfants).toBe(false)
    expect(match.mealIncluded).toBeNull()
  })

  it("blocks children and infants when no family-friendly backup exists", () => {
    const childBlocked = resolveMatchedTicketOffer(baseAdultOnlyTicket, 3, {
      children: 1,
      infants: 0,
    })
    expect(childBlocked.eligible).toBe(false)
    expect(childBlocked.ineligibilityReason).toBe("adult_only_children")

    const infantBlocked = resolveMatchedTicketOffer(baseAdultOnlyTicket, 2, {
      children: 0,
      infants: 1,
    })
    expect(infantBlocked.eligible).toBe(false)
    expect(infantBlocked.ineligibilityReason).toBe("adult_only_infants")
  })

  it("fails over cleanly to a family-friendly backup offer when children or infants are added", () => {
    const withFamilyBackup: PublicGroupTicketDto = {
      ...baseAdultOnlyTicket,
      hasChildFriendlyBackup: true,
      backupOffers: [
        {
          ticketId: "22222222-2222-4222-8222-222222222222",
          ticketCode: "ART-TKT-B1",
          seatsRemaining: 10,
          totalSeats: 15,
          adultPricePkr: 152_000,
          childPricePkr: 130_000,
          infantPricePkr: 35_000,
          baggageAllowance: "30 KG + 7 KG",
          mealIncluded: true,
          allowsChildren: true,
          allowsInfants: true,
          isDirect: true,
          stopsCount: 0,
          viaAirportCode: null,
          segments: null,
          seatsPlus: true,
        },
      ],
    }

    const match = resolveMatchedTicketOffer(withFamilyBackup, 3, {
      children: 1,
      infants: 1,
    })
    expect(match.eligible).toBe(true)
    expect(match.isBackup).toBe(true)
    expect(match.ticketId).toBe("22222222-2222-4222-8222-222222222222")
    expect(match.adultPricePkr).toBe(152_000)
    expect(match.childPricePkr).toBe(130_000)
    expect(match.mealIncluded).toBe(true)
    expect(match.seatsPlus).toBe(true)
  })

  it("retains family-friendly backup in deduplicatePublicGroupTickets even with fewer seats", () => {
    const deduped = deduplicatePublicGroupTickets([
      { ...baseAdultOnlyTicket, seatsRemaining: 20 },
      {
        ...baseAdultOnlyTicket,
        id: "33333333-3333-4333-8333-333333333333",
        ticketCode: "ART-TKT-FAM",
        seatsRemaining: 8,
        adultPricePkr: 155_000,
        childPricePkr: 135_000,
        infantPricePkr: 40_000,
        allowsChildren: true,
        allowsInfants: true,
        mealIncluded: true,
      },
    ])

    expect(deduped).toHaveLength(1)
    expect(deduped[0]!.hasChildFriendlyBackup).toBe(true)
    expect(deduped[0]!.backupOffers).toHaveLength(1)
    expect(deduped[0]!.backupOffers![0]!.allowsChildren).toBe(true)
    expect(deduped[0]!.backupOffers![0]!.mealIncluded).toBe(true)
  })
})

describe("Spec 0069: FLOW-03, FLOW-09, FLOW-10, FLOW-15, FLOW-21 — Snapshot Integrity, UpSky Breakdown & T-061 Redaction", () => {
  it("preserves Group Ticket unit child fare and 1-stop segments without conflating into childrenWithBed", async () => {
    const mockTx = {
      select: vi.fn().mockImplementation(() => ({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      })),
    } as unknown as Parameters<typeof captureGroupTicketSnapshotTx>[0]

    const bundle = await captureGroupTicketSnapshotTx(mockTx, {
      ticket: {
        id: "44444444-4444-4444-8444-444444444444",
        ticketCode: "ART-TKT-1STOP",
        category: "umrah",
        isRoundTrip: true,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED",
        airlineNameSnapshot: "SalamAir",
        outboundFlightNumber: "OV-512",
        outboundDate: "2027-03-01",
        outboundTime: "02:30",
        returnFlightNumber: "OV-513",
        returnDate: "2027-03-15",
        returnTime: "19:00",
        baggageAllowance: "20 KG + 7 KG",
        mealIncluded: null,
        allowsChildren: true,
        allowsInfants: true,
        isDirect: false,
        stopsCount: 1,
        viaAirportCode: "MCT",
        segmentsJson: {
          outbound: [
            {
              leg: 1,
              flightNumber: "OV-512",
              originCode: "LHE",
              destinationCode: "MCT",
              departureDate: "2027-03-01",
              departureTime: "02:30",
              arrivalTime: "04:40",
            },
            {
              leg: 2,
              flightNumber: "OV-281",
              originCode: "MCT",
              destinationCode: "JED",
              departureDate: "2027-03-01",
              departureTime: "07:00",
              arrivalTime: "09:15",
            },
          ],
          return: [],
        },
        totalSeats: 15,
        bookedSeats: 3,
        supplierId: null,
        airlineId: null,
        vendorExternalRef: "TFC-OV512",
        upstreamSource: "tfc",
        canonicalTicketKey: "LHE:JED:2027-03-01:2027-03-15:OV:OV512:OV513:1:MCT",
        adultPricePkr: 138_000,
        childPricePkr: 120_000,
        infantPricePkr: 32_000,
        netAdultPkr: 128_000,
        netChildPkr: 112_000,
        netInfantPkr: 28_000,
      },
      pax: { adults: 2, children: 1, infants: 0 },
      pricing: {
        unitRetailPkr: 138_000,
        unitNetPkr: 128_000,
        childRetailPkr: 120_000,
        childNetPkr: 112_000,
        infantRetailPkr: 32_000,
        infantNetPkr: 28_000,
        totalRetailPkr: 396_000,
        totalNetPkr: 368_000,
      },
      todayPktIso: "2027-01-01",
    })

    const snap = bundle.inquirySnapshotJson
    expect(snap.pricing.pax.children).toBe(1)
    expect(snap.pricing.pax.childrenWithBed).toBe(0)
    expect(snap.pricing.childRetailPkr).toBe(120_000)
    expect(snap.pricing.childNetPkr).toBe(112_000)
    expect(snap.flight?.isDirect).toBe(false)
    expect(snap.flight?.stopsCount).toBe(1)
    expect(snap.flight?.viaAirportCode).toBe("MCT")
    expect(snap.flight?.sector).toContain("MCT")
    expect(snap.flight?.mealIncluded).toBeNull()

    const staffSafe = sanitizeInquirySnapshotForRole(snap, "staff")!
    expect(staffSafe.pricing.childRetailPkr).toBe(120_000)
    expect(staffSafe.pricing.childNetPkr).toBeNull()
    expect(staffSafe.pricing.unitNetPkr).toBeNull()
    expect(staffSafe.pricing.pricingBreakdown).toBeNull()
    expect(staffSafe.vendor).toBeNull()

    const publicSafe = sanitizeInquirySnapshotForRole(snap, "public")!
    expect(publicSafe.pricing.childRetailPkr).toBe(120_000)
    expect(publicSafe.pricing.childNetPkr).toBeNull()
    expect(publicSafe.vendor).toBeNull()
  })

  it("captures UpSky comtype=1 gross/commission breakdown, upstreamRefs, and fulfillmentPolicy while strictly redacting for staff", async () => {
    const pkgId = "55555555-5555-4555-8555-555555555555"
    const supId = "66666666-6666-4666-8666-666666666666"
    const depId = "77777777-7777-4777-8777-777777777777"
    let callIdx = 0
    const mockTx = {
      select: vi.fn().mockImplementation(() => {
        callIdx += 1
        const currentCall = callIdx
        return {
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockImplementation(async () => {
                if (currentCall === 1) {
                  // vendor_sync_items lookup — includes stale removed_upstream row AND active published row (FLOW-10)
                  return [
                    {
                      vendorExternalRef: "UPSKY-STALE",
                      upstreamSource: "upsky_b2b",
                      status: "removed_upstream",
                      publishedPackageId: pkgId,
                      publishedDepartureId: depId,
                      lastSyncedAt: new Date("2027-01-02T00:00:00Z"),
                      payloadJson: {
                        portalMeta: { pkgId: "STALE-999" },
                      },
                    },
                    {
                      vendorExternalRef: "UPSKY-ACTIVE",
                      upstreamSource: "upsky_b2b",
                      status: "published",
                      publishedPackageId: pkgId,
                      publishedDepartureId: depId,
                      lastSyncedAt: new Date("2027-01-01T12:00:00Z"),
                      payloadJson: {
                        pricingModel: {
                          priceBasis: "commission_gross",
                          commissionAppliedPkr: 5_000,
                        },
                        portalMeta: {
                          pkgId: "UP-7788",
                          routeId: "RT-12",
                          comtype: "1",
                        },
                      },
                    },
                  ]
                }
                if (currentCall === 2) {
                  // supplier lookup
                  return [
                    {
                      id: supId,
                      slug: "upsky",
                      name: "UpSky Wholesale",
                      vendorAdapter: "upsky_mcp",
                      supplierTier: "direct",
                      defaultPriceBasis: "commission_gross",
                      seatFulfillmentMode: "prepaid_unheld",
                      bankSettlementReady: false,
                      holdPolicySummary: "Requires bank deposit before PNR",
                      requiresPortal2fa: true,
                      commissionDeductionPkr: 5_000,
                      supportsCommissionDeduction: true,
                    },
                  ]
                }
                return []
              }),
            }),
          }),
        }
      }),
    } as unknown as Parameters<typeof captureGroupPackageSnapshotTx>[0]

    const bundle = await captureGroupPackageSnapshotTx(mockTx, {
      optionRow: {
        id: pkgId,
        flightGroupId: "77777777-7777-4777-8777-777777777777",
        optionCode: "OPT-MED-01",
        title: "21 Days Madinah First Umrah",
        hotelMealPlan: "breakfast",
        roomOccupancyRulesJson: null,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: [],
        supplierId: supId,
        vendorExternalRef: "UPSKY-ACTIVE",
        rawOptionRef: null,
        upstreamSource: "upsky_b2b",
        priceBasis: "commission_gross",
      },
      flightGroupRow: {
        id: "77777777-7777-4777-8777-777777777777",
        supplierId: supId,
        batchCode: "ART-MED-01",
        packageMode: "with_flight",
        durationDays: 21,
        airlineId: null,
        airlineNameSnapshot: null,
        departureCityId: "88888888-8888-4888-8888-888888888888",
        arrivalAirportCode: "MED",
        departureDate: "2027-04-01",
        returnDate: "2027-04-21",
        totalSeats: 20,
        bookedSeats: 2,
        outboundFlightNo: "SV-739",
        outboundDepTime: "05:00",
        returnFlightNo: "SV-740",
        returnDepTime: "16:00",
        baggageLabel: "30 KG",
        inFlightMealIncluded: null,
        canonicalFlightKey: "LHE:MED:2027-04-01:2027-04-21:SV:SV739:SV740:0:DIRECT",
        vendorExternalRef: "UPSKY-ACTIVE",
        isDirect: true,
        stopsCount: 0,
        viaAirportCode: null,
      },
      stayLegs: [
        {
          legOrder: 1,
          city: "madinah",
          hotelId: null,
          hotelNameSnapshot: "Pullman Zamzam Madinah",
          nights: 5,
          starsSnapshot: 5,
          distanceMetersSnapshot: 200,
          isShuttle: false,
          propertyGuarantee: "exact",
        },
        {
          legOrder: 2,
          city: "makkah",
          hotelId: null,
          hotelNameSnapshot: "Swissotel Makkah",
          nights: 10,
          starsSnapshot: 5,
          distanceMetersSnapshot: 150,
          isShuttle: false,
          propertyGuarantee: "or_similar",
        },
        {
          legOrder: 3,
          city: "madinah",
          hotelId: null,
          hotelNameSnapshot: "Pullman Zamzam Madinah",
          nights: 5,
          starsSnapshot: 5,
          distanceMetersSnapshot: 200,
          isShuttle: false,
          propertyGuarantee: "exact",
        },
      ],
      supplierId: supId,
      roomType: "quad",
      pax: { adults: 2, childrenWithBed: 0, childrenWithoutBed: 0, infants: 0 },
      pricing: {
        unitRetailPkr: 265_000,
        unitNetPkr: 245_000,
        cwbRetailPkr: 0,
        cwbNetPkr: null,
        infantRetailPkr: 65_000,
        infantNetPkr: 60_000,
        totalRetailPkr: 530_000,
        totalNetPkr: 490_000,
      },
      todayPktIso: "2027-01-01",
    })

    const snap = bundle.inquirySnapshotJson
    // FLOW-10: ignored removed_upstream row and picked active published row
    expect(snap.vendor?.vendorExternalRef).toBe("UPSKY-ACTIVE")
    expect(snap.vendor?.upstreamRefs?.pkgId).toBe("UP-7788")
    expect(snap.vendor?.upstreamRefs?.routeId).toBe("RT-12")
    expect(snap.vendor?.fulfillmentPolicy?.seatFulfillmentMode).toBe(
      "prepaid_unheld"
    )
    expect(snap.vendor?.fulfillmentPolicy?.bankSettlementReady).toBe(false)
    // FLOW-15: UpSky commission_gross breakdown (net 245k + 5k commission = 250k gross payable)
    expect(snap.pricing.pricingBreakdown?.priceBasis).toBe("commission_gross")
    expect(snap.pricing.pricingBreakdown?.commissionDeductionPerPaxPkr).toBe(
      5_000
    )
    expect(snap.pricing.pricingBreakdown?.grossPayablePerPaxPkr).toBe(250_000)
    expect(snap.pricing.pricingBreakdown?.grossPayableTotalPkr).toBe(500_000)
    expect(snap.pricing.pricingBreakdown?.commissionDeductionTotalPkr).toBe(
      10_000
    )
    // FLOW-20: 3-leg MAD -> MAK -> MAD city sequence & stays
    expect(snap.citySequence).toBe("madinah_makkah_madinah")
    expect(snap.hotels?.stays.map((s) => s.city)).toEqual([
      "madinah",
      "makkah",
      "madinah",
    ])
    expect(snap.flight?.arrivalAirportCode).toBe("MED")
    expect(snap.flight?.mealIncluded).toBeNull()

    // T-061: Staff redaction hides vendor identity, upstreamRefs, pricingBreakdown & net costs
    // while keeping non-sensitive operational fulfillmentPolicy flags
    const staffSummary = sanitizeInquirySnapshotForStaff(snap)
    expect(staffSummary).not.toBeNull()
    expect(staffSummary?.citySequence).toBe("madinah_makkah_madinah")
    expect(staffSummary?.fulfillmentPolicy).toEqual({
      seatFulfillmentMode: "prepaid_unheld",
      bankSettlementReady: false,
      requiresPortal2fa: true,
    })
    const serializedStaff = JSON.stringify(staffSummary)
    expect(serializedStaff).not.toContain("UpSky")
    expect(serializedStaff).not.toContain("UP-7788")
    expect(serializedStaff).not.toContain("245000")
    expect(serializedStaff).not.toContain("250000")
  })

  it("captures Land-Only package snapshot with flight: null and honest landOnly metadata (FLOW-21)", async () => {
    const mockTx = {
      select: vi.fn().mockImplementation(() => ({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      })),
    } as unknown as Parameters<typeof captureGroupPackageSnapshotTx>[0]

    const bundle = await captureGroupPackageSnapshotTx(mockTx, {
      optionRow: {
        id: "99999999-9999-4999-8999-999999999999",
        flightGroupId: "99999999-9999-4999-8999-999999999990",
        optionCode: "OPT-LAND-01",
        title: "14 Nights Land-Only Haramain Package",
        hotelMealPlan: "room_only",
        roomOccupancyRulesJson: null,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        giftedInclusions: [],
        supplierId: null,
        vendorExternalRef: null,
        rawOptionRef: null,
        upstreamSource: null,
        priceBasis: "b2b_net",
      },
      flightGroupRow: {
        id: "99999999-9999-4999-8999-999999999990",
        packageMode: "land_only",
        durationDays: 15,
        inFlightMealIncluded: null,
      },
      stayLegs: [
        {
          legOrder: 1,
          city: "makkah",
          hotelId: null,
          hotelNameSnapshot: "Voco Makkah",
          nights: 7,
          starsSnapshot: 5,
          distanceMetersSnapshot: 1200,
          isShuttle: true,
          propertyGuarantee: "exact",
        },
        {
          legOrder: 2,
          city: "madinah",
          hotelId: null,
          hotelNameSnapshot: "Anwar Al Madinah",
          nights: 7,
          starsSnapshot: 5,
          distanceMetersSnapshot: 100,
          isShuttle: false,
          propertyGuarantee: "exact",
        },
      ],
      landOnly: {
        preferredArrivalDate: "2027-05-10",
        calculatedDepartureDate: "2027-05-24",
        ownFlightDetails: "EK-625 arriving JED 08:15",
      },
      roomType: "double",
      pax: { adults: 2, childrenWithBed: 0, childrenWithoutBed: 0, infants: 0 },
      pricing: {
        unitRetailPkr: 175_000,
        unitNetPkr: 155_000,
        cwbRetailPkr: 0,
        cwbNetPkr: null,
        infantRetailPkr: 25_000,
        infantNetPkr: 20_000,
        totalRetailPkr: 350_000,
        totalNetPkr: 310_000,
      },
      todayPktIso: "2027-01-01",
    })

    const snap = bundle.inquirySnapshotJson
    expect(snap.packageMode).toBe("land_only")
    expect(snap.flight).toBeNull()
    expect(snap.landOnly).toEqual({
      preferredArrivalDate: "2027-05-10",
      calculatedDepartureDate: "2027-05-24",
      ownFlightDetails: "EK-625 arriving JED 08:15",
    })

    const itinerary = resolveGroupBookingItinerary({
      inquirySnapshotJson: snap,
    })
    expect(itinerary.packageMode).toBe("land_only")
    expect(itinerary.flight).toBeNull()
    expect(itinerary.landOnly?.preferredArrivalDate).toBe("2027-05-10")
    expect(itinerary.landOnly?.calculatedDepartureDate).toBe("2027-05-24")
  })
})

describe("Spec 0069: FLOW-07 — Drift Evaluator 3 Blind Spots & Adult-Only Ticket Drift", () => {
  const pkgId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

  const makeSnapshot = (overrides?: Partial<InquirySnapshot>): InquirySnapshot =>
    parseInquirySnapshotJsonb({
      schemaVersion: 1,
      capturedAtIso: "2027-01-01T00:00:00Z",
      bookingKind: "group_package",
      vendor: {
        supplierId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        supplierName: "Saer.pk",
        vendorAdapter: "saer_mcp",
        supplierTier: "direct",
        vendorExternalRef: "SAER-100",
        rawOptionRef: buildMatrixOptionCode(pkgId, "opt-0"),
        upstreamSource: "saer_direct",
      },
      flight: {
        canonicalFlightKey: "LHE:JED:2027-06-01:2027-06-15:SV:SV739:SV740:0:DIRECT",
        batchCode: "ART-LHE-01",
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        airlineIata: "SV",
        airlineName: "Saudia",
        outboundFlightNumber: "SV-739",
        outboundDate: "2027-06-01",
        outboundTime: "05:00",
        returnFlightNumber: "SV-740",
        returnDate: "2027-06-15",
        returnTime: "18:00",
        baggageAllowance: "30 KG",
        mealIncluded: true,
        seatsRemainingAtInquiry: 10,
      },
      hotels: {
        stays: [],
        inclusions: {
          visa: true,
          transport: true,
          ziyarat: true,
          giftedInclusions: [],
          hotelMealPlan: "room_only",
        },
        roomOccupancyRule: null,
      },
      pricing: {
        selectedRoomType: "sharing",
        pax: {
          adults: 2,
          childrenWithBed: 0,
          childrenWithoutBed: 0,
          infants: 1,
        },
        unitRetailPkr: 215_000,
        unitNetPkr: 200_000,
        cwbRetailPkr: 0,
        cwbNetPkr: null,
        infantRetailPkr: 70_000,
        infantNetPkr: 65_000,
        totalRetailPkr: 500_000,
        totalNetPkr: 465_000,
      },
      backupVendors: [],
      swapHistory: [],
      ...overrides,
    })!

  it("blind spot #1: flags ROOM_TIER_REMOVED when target room tier drops to null/0 instead of falling back to lead package net", () => {
    const report = evaluateApplicationVendorDriftPure({
      bookingKind: "group_package",
      seatsRequired: 2,
      pax: {
        adults: 2,
        childrenWithBed: 0,
        childrenWithoutBed: 0,
        infants: 1,
      },
      selectedRoomType: "sharing",
      snapshotTotalNetPkr: 465_000,
      snapshotInfantNetPkr: 65_000,
      recordedSupplierNetCostPkr: 465_000,
      selectedOptionRef: buildMatrixOptionCode(pkgId, "opt-0"),
      packageState: {
        id: pkgId,
        isActive: true,
        liveOptionMatched: true,
        liveRoomTierDropped: true,
        liveUnitNetPkr: null,
        liveCwbNetPkr: null,
        liveInfantNetPkr: 65_000,
      },
      departureState: {
        id: "dep-1",
        status: "open",
        departureDate: "2027-06-01",
        totalSeats: 20,
        bookedSeats: 10,
      },
      backupVendors: [],
      todayPktIso: "2027-01-02",
      now: new Date("2027-01-02T00:00:00Z"),
    })

    expect(report.requiresConfirmation).toBe(true)
    expect(
      report.issues.some(
        (i) =>
          i.code === "OPTION_REMOVED_UPSTREAM" &&
          i.liveValue === "room_tier_unavailable"
      )
    ).toBe(true)
  })

  it("blind spot #2 & #3: hashes blank optionRef as opt-0 and avoids false NET_COST_DECREASED when live infant net is offline 0", async () => {
    const snap = makeSnapshot()
    let queryCount = 0
    const mockTx = {
      select: vi.fn().mockImplementation(() => {
        queryCount += 1
        const step = queryCount
        const resolveRows = async () => {
          if (step === 1) {
            return [
              {
                id: "app-2",
                source: "group_booking",
                adults: 2,
                children: 0,
                childrenWithoutBed: 0,
                infants: 1,
                bedAndSeatCount: 2,
                selectedRoomType: "sharing",
                selectedHotelOptionCode: buildMatrixOptionCode(pkgId, "opt-0"),
                supplierId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
                supplierNetCostPkr: 465_000,
                packageOptionId: pkgId,
                flightGroupId: "dep-1",
                groupTicketId: null,
                inquirySnapshotJson: snap,
              },
            ]
          }
          if (step === 2) {
            // umrah_flight_groups row
            return [
              {
                id: "dep-1",
                status: "open",
                totalSeats: 20,
                bookedSeats: 2,
                departureDate: "2027-06-01",
                returnDate: "2027-06-15",
                outboundFlightNo: "SV-739",
                returnFlightNo: "SV-740",
                canonicalFlightKey:
                  "LHE:JED:2027-06-01:2027-06-15:SV:SV739:SV740:0:DIRECT",
                vendorExternalRef: "SAER-100",
                archivedAt: null,
                lastSyncedAt: new Date("2027-01-01T12:00:00Z"),
              },
            ]
          }
          if (step === 3) {
            // umrah_package_options row (netSharingPkr: 200k, netInfantPkr: 0 offline)
            return [
              {
                id: pkgId,
                flightGroupId: "dep-1",
                isPublished: true,
                archivedAt: null,
                supplierId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
                vendorExternalRef: "SAER-100",
                rawOptionRef: "opt-0",
                optionCode: buildMatrixOptionCode(pkgId, "opt-0"),
                netSharingPkr: 200_000,
                netQuintPkr: null,
                netQuadPkr: 210_000,
                netTriplePkr: null,
                netDoublePkr: null,
                netCwbPkr: null,
                netInfantPkr: 0,
                lastSyncedAt: new Date("2027-01-01T12:00:00Z"),
              },
            ]
          }
          if (step === 4) {
            return [
              {
                vendorExternalRef: "SAER-100",
                status: "published",
                publishedOptionId: pkgId,
                publishedFlightGroupId: "dep-1",
                lastSyncedAt: new Date("2027-01-01T12:00:00Z"),
                payloadJson: {
                  hotelOptions: [
                    {
                      optionRef: "opt-0",
                      title: "Lead Hotel Option",
                      makkahNights: 7,
                      madinahNights: 7,
                      makkahHotel: { name: "Voco Makkah" },
                      madinahHotel: { name: "Anwar Madinah" },
                      trueNetPkr: {
                        sharing: 200_000,
                        quad: 210_000,
                        infant: 0,
                      },
                    },
                  ],
                },
              },
            ]
          }
          return []
        }
        return {
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockImplementation(resolveRows),
              orderBy: vi.fn().mockReturnValue({
                limit: vi.fn().mockImplementation(resolveRows),
              }),
            }),
          }),
        }
      }),
    } as unknown as Parameters<typeof evaluateApplicationVendorDrift>[0]

    const report = await evaluateApplicationVendorDrift(mockTx, "app-2", {
      now: new Date("2027-01-02T00:00:00Z"),
    })
    expect(report.requiresConfirmation).toBe(false)
    expect(
      report.issues.some((i) => i.code === "NET_COST_DECREASED")
    ).toBe(false)
    expect(report.liveTotalNetPkr).toBe(465_000)
  })

  it("flags TICKET_PASSENGER_POLICY_INCOMPATIBLE when live ticket restricts children/infants on family booking", () => {
    const report = evaluateApplicationVendorDriftPure({
      bookingKind: "group_ticket",
      seatsRequired: 3,
      pax: {
        adults: 2,
        childrenWithBed: 1,
        childrenWithoutBed: 0,
        infants: 0,
      },
      selectedRoomType: null,
      snapshotTotalNetPkr: 382_000,
      recordedSupplierNetCostPkr: 382_000,
      ticketState: {
        id: "tkt-1",
        isActive: true,
        status: "open",
        outboundDate: "2027-06-01",
        totalSeats: 20,
        bookedSeats: 10,
        allowsChildren: false,
        allowsInfants: true,
        liveAdultNetPkr: 135_000,
        liveChildNetPkr: 112_000,
        liveInfantNetPkr: 0,
      },
      backupVendors: [],
      todayPktIso: "2027-01-02",
      now: new Date("2027-01-02T00:00:00Z"),
    })

    expect(report.requiresConfirmation).toBe(true)
    expect(
      report.issues.some(
        (i) => i.code === "TICKET_PASSENGER_POLICY_INCOMPATIBLE"
      )
    ).toBe(true)
  })
})

describe("Spec 0069: FLOW-14 — Prepaid/Unheld QR Voucher Safety Gate", () => {
  it("keeps held_allotment and on_request voucher unlock behavior unchanged", () => {
    expect(
      requiresSupplierPnrVoucherGate({
        seatFulfillmentMode: "held_allotment",
        bankSettlementReady: true,
      })
    ).toBe(false)
    expect(
      requiresSupplierPnrVoucherGate({
        seatFulfillmentMode: "on_request",
        bankSettlementReady: true,
      })
    ).toBe(false)

    const heldGate = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      agreedTotalPkr: 250_000,
      depositRequiredPkr: 100_000,
      paymentStatus: "deposit_paid",
      verifiedPaymentsSumPkr: 100_000,
      seatFulfillmentMode: "held_allotment",
      bankSettlementReady: true,
      supplierPnr: null,
    })
    expect(heldGate.allowed).toBe(true)
  })

  it("holds prepaid_unheld or bankSettlementReady=false bookings behind awaiting_supplier_issuance until supplierPnr OR early-unlock override", () => {
    const blockedPrepaid = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      agreedTotalPkr: 250_000,
      depositRequiredPkr: 100_000,
      paymentStatus: "paid_in_full",
      verifiedPaymentsSumPkr: 250_000,
      seatFulfillmentMode: "prepaid_unheld",
      bankSettlementReady: true,
      supplierPnr: null,
      voucherEarlyUnlocked: false,
    })
    expect(blockedPrepaid.allowed).toBe(false)
    if (!blockedPrepaid.allowed) {
      expect(blockedPrepaid.reason).toBe("awaiting_supplier_issuance")
      expect(blockedPrepaid.message).toContain(PREPAID_ISSUANCE_HOLD_HEADING)
      expect(PREPAID_ISSUANCE_HOLD_MESSAGE).toContain("confirming supplier")
    }

    const blockedBank = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      agreedTotalPkr: 250_000,
      depositRequiredPkr: 100_000,
      paymentStatus: "deposit_paid",
      verifiedPaymentsSumPkr: 100_000,
      seatFulfillmentMode: "held_allotment",
      bankSettlementReady: false,
      supplierPnr: "   ",
      voucherEarlyUnlocked: false,
    })
    expect(blockedBank.allowed).toBe(false)
    if (!blockedBank.allowed) {
      expect(blockedBank.reason).toBe("awaiting_supplier_issuance")
    }

    const unlockedByPnr = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      agreedTotalPkr: 250_000,
      depositRequiredPkr: 100_000,
      paymentStatus: "paid_in_full",
      verifiedPaymentsSumPkr: 250_000,
      seatFulfillmentMode: "prepaid_unheld",
      bankSettlementReady: false,
      supplierPnr: "SVPNR89",
      voucherEarlyUnlocked: false,
    })
    expect(unlockedByPnr.allowed).toBe(true)

    const unlockedByOverride = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      agreedTotalPkr: 250_000,
      depositRequiredPkr: 100_000,
      paymentStatus: "paid_in_full",
      verifiedPaymentsSumPkr: 250_000,
      seatFulfillmentMode: "prepaid_unheld",
      bankSettlementReady: false,
      supplierPnr: null,
      voucherEarlyUnlocked: true,
    })
    expect(unlockedByOverride.allowed).toBe(true)
    if (unlockedByOverride.allowed) {
      expect(unlockedByOverride.earlyUnlockedOverride).toBe(true)
    }
  })
})

describe("Spec 0069: FLOW-06, FLOW-19, FLOW-20, FLOW-23 & DEDUP-16 — Formatters, Date Chaining & Parsers", () => {
  it("preserves 1-Stop transit hub in buildHonestFlightSector and never strips viaAirportCode", () => {
    const sector = buildHonestFlightSector({
      originCode: "LHE",
      destinationCode: "JED",
      isRoundTrip: true,
      isDirect: false,
      stopsCount: 1,
      viaAirportCode: "MCT",
      fallbackSector: "LHE-JED",
    })
    expect(sector).toBe("LHE-MCT-JED-MCT-LHE")
  })

  it("supports madinah_makkah_madinah in date-chaining and infers city sequence from stays", () => {
    expect(CITY_SEQUENCES).toContain("madinah_makkah_madinah")
    expect(formatCitySequence("madinah_makkah_madinah")).toBe(
      "Madinah → Makkah → Madinah"
    )
    expect(getExpectedAirportsForSequence("madinah_makkah_madinah")).toEqual({
      entryAirport: "MED",
      exitAirport: "MED",
    })
    expect(
      inferCitySequenceFromStays(
        [
          { city: "madinah", nights: 4 },
          { city: "makkah", nights: 7 },
          { city: "madinah", nights: 3 },
        ],
        "MED"
      )
    ).toBe("madinah_makkah_madinah")
    expect(
      inferCitySequenceFromStays(
        [
          { city: "madinah", nights: 5 },
          { city: "makkah", nights: 9 },
        ],
        "MED"
      )
    ).toBe("madinah_makkah")
  })

  it("preserves DEDUP-16 regional & international IATA acronyms in display formatting", () => {
    expect(formatHotelDisplayName("elq has abt rkt aan fjr sll ohs")).toBe(
      "ELQ HAS ABT RKT AAN FJR SLL OHS"
    )
    expect(formatHotelDisplayName("gwd skz bhv dgk ryk ist bhx edi")).toBe(
      "GWD SKZ BHV DGK RYK IST BHX EDI"
    )
  })

  it("validates additive multiHotelOptionSchema fields & Land-Only fields on groupBookingSchema", () => {
    const parsedOpt = multiHotelOptionSchema.parse({
      pkgCode: "ART-OPT-01",
      label: "Makkah Towers / Pullman Madinah",
      makkahHotelName: "Makkah Towers",
      makkahDistance: "100m Walk",
      makkahOrSimilar: true,
      makkahNights: 7,
      madinahHotelName: "Pullman Zamzam",
      madinahDistance: "150m Walk",
      madinahOrSimilar: false,
      madinahNights: 7,
      sharingPricePkr: 240_000,
      quintPricePkr: 245_000,
      quadPricePkr: 255_000,
      triplePricePkr: 270_000,
      doublePricePkr: 295_000,
      childWithoutBedPricePkr: 150_000,
      infantPricePkr: 65_000,
      netChildWithoutBedPkr: 135_000,
      netInfantPkr: 58_000,
    })
    expect(parsedOpt.childWithoutBedPricePkr).toBe(150_000)
    expect(parsedOpt.infantPricePkr).toBe(65_000)
    expect(parsedOpt.makkahOrSimilar).toBe(true)

    const landOnlyInput = groupBookingSchema.safeParse({
      groupPackageId: "11111111-1111-4111-8111-111111111111",
      selectedRoomType: "double",
      preferredArrivalDate: "2027-07-01",
      ownFlightDetails: "QR-621 arriving JED",
      passengers: {
        adults: 2,
        children: 0,
        childrenWithoutBed: 1,
        infants: 0,
      },
      contact: {
        customerName: "Muhammad Bilal",
        customerPhone: "03001234567",
        customerWhatsapp: "03001234567",
        customerCity: "Lahore",
      },
    })
    expect(landOnlyInput.success).toBe(true)
  })
})

// ==========================================
// 2. SERVER ACTIONS UNIT TESTS (QUOTES.TS)
// ==========================================

const {
  mockRequireAdmin,
  mockRequireSuperAdmin,
  mockWithTransaction,
  mockRecordAuditLog,
  mockRevalidatePath,
  mockMailerSendLifecycle,
} = vi.hoisted(() => ({
  mockRequireAdmin: vi.fn(),
  mockRequireSuperAdmin: vi.fn(),
  mockWithTransaction: vi.fn(),
  mockRecordAuditLog: vi.fn().mockResolvedValue(undefined),
  mockRevalidatePath: vi.fn(),
  mockMailerSendLifecycle: vi.fn().mockResolvedValue({
    providerMessageId: "msg-1",
    dryRun: true,
  }),
}))

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
  revalidateTag: vi.fn(),
  unstable_cache: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
}))

vi.mock("@/lib/auth-guard", () => ({
  requireAdmin: mockRequireAdmin,
  requireSuperAdmin: mockRequireSuperAdmin,
}))

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: mockRecordAuditLog,
}))

vi.mock("@/lib/security/mailer", () => ({
  sendBookingLifecycleEmail: mockMailerSendLifecycle,
  sendQuotationEmail: vi.fn().mockResolvedValue({
    providerMessageId: "q-1",
    dryRun: true,
  }),
  sendPilgrimDocumentPortalEmail: vi.fn().mockResolvedValue({
    providerMessageId: "p-1",
    dryRun: true,
  }),
}))

vi.mock("@/app/actions/pilgrim-documents", () => ({
  ensureApplicationDocumentPortalUnlockedTx: vi.fn().mockResolvedValue({
    unlocked: false,
    newlyMinted: false,
    reason: "awaiting_deposit",
    portalPath: null,
    customerEmail: null,
    customerName: "",
    referenceNumber: "",
  }),
}))

vi.mock("@/db", () => ({
  db: {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue([]),
      }),
    }),
  },
  withTransaction: mockWithTransaction,
}))

import {
  setVoucherEarlyUnlockOverrideAction,
  swapApprovedApplicationInventoryAction,
  updateApplicationStatus,
} from "@/app/actions/quotes"

describe("Spec 0069: Admin Desk Actions — Active-PNR Cancel Guard, Early Unlock Override & Hardened Swap", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("blocks cancellation when active supplierPnr is present without confirmation, redacting PNR for staff", async () => {
    const appId = "11111111-1111-4111-8111-111111111111"
    mockRequireAdmin.mockResolvedValue({
      user: { id: "staff-1", role: "staff" },
    })

    const mockTx = {
      execute: vi.fn().mockResolvedValue({
        rows: [
          {
            id: appId,
            reference_number: "ART-20270101-ABCDE12345",
            customer_name: "Ahmed Ali",
            customer_email: null,
            status: "approved",
            adults: 2,
            children: 0,
            infants: 0,
            agreed_total_pkr: 450_000,
            deposit_required_pkr: 100_000,
            amount_paid_pkr: 0,
            payment_status: "unpaid",
            supplier_id: "22222222-2222-4222-8222-222222222222",
            supplier_pnr: "UPSKY-PNR-999",
            inquiry_snapshot_json: null,
            group_package_id: null,
            group_departure_id: null,
            group_ticket_id: null,
            quote_sent_at: null,
            approved_at: new Date(),
            voucher_token: null,
          },
        ],
      }),
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    }
    mockWithTransaction.mockImplementation(async (fn) => fn(mockTx))

    const staffRes = await updateApplicationStatus({
      applicationId: appId,
      status: "cancelled",
    })
    expect(staffRes.success).toBe(false)
    if (!staffRes.success) {
      expect(staffRes.code).toBe(
        "ACTIVE_SUPPLIER_PNR_CANCELLATION_CONFIRMATION_REQUIRED"
      )
      expect("hasActiveSupplierPnr" in staffRes && staffRes.hasActiveSupplierPnr).toBe(true)
      expect("activeSupplierPnr" in staffRes).toBe(false)
    }

    // Super admin sees activeSupplierPnr in the warning payload
    mockRequireAdmin.mockResolvedValue({
      user: { id: "super-1", role: "super_admin" },
    })
    const superRes = await updateApplicationStatus({
      applicationId: appId,
      status: "cancelled",
    })
    expect(superRes.success).toBe(false)
    if (!superRes.success && "activeSupplierPnr" in superRes) {
      expect(superRes.activeSupplierPnr).toBe("UPSKY-PNR-999")
    }
  })

  it("persists voucherOverride on setVoucherEarlyUnlockOverrideAction and dispatches voucher_unlocked email", async () => {
    const appId = "11111111-1111-4111-8111-111111111111"
    mockRequireSuperAdmin.mockResolvedValue({
      user: { id: "super-1", role: "super_admin" },
    })

    let persistedSnapshot: unknown = null
    const mockTx = {
      execute: vi.fn().mockResolvedValue({
        rows: [
          {
            id: appId,
            reference_number: "ART-20270101-OVR1234567",
            customer_name: "Fatima Noor",
            customer_email: "fatima@example.com",
            source: "group_booking",
            status: "approved",
            adults: 2,
            children: 0,
            children_without_bed: 0,
            infants: 0,
            selected_room_type: "quad",
            agreed_total_pkr: 440_000,
            amount_paid_pkr: 200_000,
            payment_status: "deposit_paid",
            supplier_id: "22222222-2222-4222-8222-222222222222",
            supplier_net_cost_pkr: 400_000,
            supplier_pnr: null,
            voucher_token: "tok_early_123",
            inquiry_snapshot_json: null,
          },
        ],
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockImplementation((vals: { inquirySnapshotJson?: unknown }) => {
          persistedSnapshot = vals.inquirySnapshotJson
          return { where: vi.fn().mockResolvedValue(undefined) }
        }),
      }),
    }
    mockWithTransaction.mockImplementation(async (fn) => fn(mockTx))

    const res = await setVoucherEarlyUnlockOverrideAction({
      applicationId: appId,
      earlyUnlocked: true,
      reason: "Confirmed over phone with UpSky director",
    })

    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.voucherOverride.earlyUnlocked).toBe(true)
      expect(res.voucherOverride.reason).toBe(
        "Confirmed over phone with UpSky director"
      )
    }
    const parsedPersisted = parseInquirySnapshotJsonb(persistedSnapshot)
    expect(parsedPersisted?.voucherOverride?.earlyUnlocked).toBe(true)
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "application.voucher_override.updated",
      }),
      mockTx
    )
    expect(mockMailerSendLifecycle).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "voucher_unlocked",
        referenceNumber: "ART-20270101-OVR1234567",
      })
    )
  })

  it("rejects swapping a booking with children onto an Adult-Only ticket with TICKET_ADULT_ONLY_CHILDREN_FORBIDDEN", async () => {
    const appId = "11111111-1111-4111-8111-111111111111"
    const oldTicketId = "22222222-2222-4222-8222-222222222222"
    const adultOnlyTargetId = "33333333-3333-4333-8333-333333333333"
    mockRequireAdmin.mockResolvedValue({
      user: { id: "super-1", role: "super_admin" },
    })

    let execCount = 0
    const mockTx = {
      execute: vi.fn().mockImplementation(async () => {
        execCount += 1
        if (execCount === 1) {
          return {
            rows: [
              {
                id: appId,
                source: "group_ticket",
                status: "approved",
                bed_and_seat_count: 3,
                adults: 2,
                children: 1,
                children_without_bed: 0,
                infants: 0,
                agreed_total_pkr: 410_000,
                deposit_required_pkr: 100_000,
                amount_paid_pkr: 200_000,
                payment_status: "deposit_paid",
                supplier_id: null,
                supplier_net_cost_pkr: 380_000,
                supplier_pnr: "OLD-PNR",
                departure_city_id: null,
                group_package_id: null,
                group_departure_id: null,
                group_ticket_id: oldTicketId,
                selected_room_type: null,
                selected_hotel_option_code: null,
                vendor_external_ref_snapshot: null,
                raw_option_ref_snapshot: null,
                upstream_source_snapshot: null,
                inquiry_snapshot_json: null,
                ksa_arrival_date: "2027-08-01",
                ksa_departure_date: "2027-08-15",
                voucher_token: "tok-1",
              },
            ],
          }
        }
        if (execCount === 2) {
          return {
            rows: [
              {
                id: oldTicketId,
                is_active: true,
                outbound_date: "2027-08-01",
                total_seats: 20,
                booked_seats: 5,
                status: "open",
                allows_children: true,
                allows_infants: true,
                supplier_id: null,
              },
            ],
          }
        }
        return {
          rows: [
            {
              id: adultOnlyTargetId,
              is_active: true,
              outbound_date: "2027-08-05",
              total_seats: 20,
              booked_seats: 2,
              status: "open",
              allows_children: false,
              allows_infants: false,
              supplier_id: null,
            },
          ],
        }
      }),
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    }
    mockWithTransaction.mockImplementation(async (fn) => fn(mockTx))

    const res = await swapApprovedApplicationInventoryAction({
      applicationId: appId,
      targetTicketId: adultOnlyTargetId,
    })

    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe("TICKET_ADULT_ONLY_CHILDREN_FORBIDDEN")
    }
  })

  it("supports approved with_flight -> land_only swap, releasing old departure seats, clearing stale supplierPnr, and refreshing snapshot", async () => {
    const appId = "11111111-1111-4111-8111-111111111111"
    const oldDepId = "22222222-2222-4222-8222-222222222222"
    const oldPkgId = "33333333-3333-4333-8333-333333333333"
    const landOnlyPkgId = "44444444-4444-4444-8444-444444444444"
    mockRequireAdmin.mockResolvedValue({
      user: { id: "super-1", role: "super_admin" },
    })

    let execCount = 0
    let releasedDepUpdate: Record<string, unknown> | null = null
    let updatedAppValues: Record<string, unknown> | null = null
    let selectCount = 0

    const mockTx = {
      execute: vi.fn().mockImplementation(async () => {
        execCount += 1
        if (execCount === 1) {
          return {
            rows: [
              {
                id: appId,
                source: "group_booking",
                status: "approved",
                bed_and_seat_count: 2,
                adults: 2,
                children: 0,
                children_without_bed: 0,
                infants: 0,
                agreed_total_pkr: 440_000,
                deposit_required_pkr: 100_000,
                amount_paid_pkr: 150_000,
                payment_status: "deposit_paid",
                supplier_id: "55555555-5555-4555-8555-555555555555",
                supplier_net_cost_pkr: 400_000,
                supplier_pnr: "OLD-FLIGHT-PNR",
                departure_city_id: "66666666-6666-4666-8666-666666666666",
                preferred_airline_id: "77777777-7777-4777-8777-777777777777",
                include_flights: true,
                total_ksa_days: 15,
                city_sequence: "makkah_madinah",
                entry_airport: "JED",
                exit_airport: "JED",
                flight_route_type: "direct",
                customer_price_notes: "Old flight booking",
                package_option_id: oldPkgId,
                flight_group_id: oldDepId,
                group_ticket_id: null,
                selected_room_type: "double",
                selected_hotel_option_code: null,
                vendor_external_ref_snapshot: "OLD-REF",
                raw_option_ref_snapshot: null,
                upstream_source_snapshot: "saer",
                inquiry_snapshot_json: null,
                ksa_arrival_date: "2027-08-01",
                ksa_departure_date: "2027-08-15",
                voucher_token: "tok-swap",
              },
            ],
          }
        }
        // Lock oldDepId in umrah_flight_groups
        return {
          rows: [
            {
              id: oldDepId,
              departure_date: "2027-08-01",
              total_seats: 20,
              booked_seats: 6,
              status: "open",
              archived_at: null,
            },
          ],
        }
      }),
      select: vi.fn().mockImplementation(() => ({
        from: vi.fn().mockImplementation((table: unknown) => {
          const resolveRows = async () => {
            if (table === schema.applicationPayments) {
              return [
                {
                  amountPkr: 150_000,
                  entryType: "payment",
                  verifiedAt: new Date(),
                  voidedAt: null,
                },
              ]
            }
            if (table === schema.umrahPackageOptions) {
              return [
                {
                  id: landOnlyPkgId,
                  flightGroupId: "44444444-4444-4444-8444-444444444440",
                  optionCode: "OPT-LAND-GOLD",
                  title: "14N Land-Only Gold",
                  slug: "14n-land-only-gold",
                  tier: "gold",
                  totalMakkahNights: 7,
                  totalMadinahNights: 7,
                  hotelMealPlan: "room_only",
                  roomOccupancyRulesJson: {
                    doubleMultiple: 2,
                    tripleMultiple: 1,
                    quadMultiple: 1,
                    quintMultiple: 1,
                  },
                  includesVisa: true,
                  includesTransport: true,
                  includesZiyarat: true,
                  giftedInclusions: [],
                  supplierId: null,
                  vendorExternalRef: null,
                  rawOptionRef: null,
                  upstreamSource: null,
                  priceBasis: "b2b_net",
                  quadPkr: 140_000,
                  triplePkr: 155_000,
                  doublePkr: 175_000,
                  sharingPkr: null,
                  quintPkr: null,
                  cwbPkr: null,
                  infantPkr: 25_000,
                  netSharingPkr: null,
                  netQuintPkr: null,
                  netQuadPkr: 120_000,
                  netTriplePkr: 135_000,
                  netDoublePkr: 155_000,
                  netCwbPkr: null,
                  netInfantPkr: 20_000,
                  customMarkupMode: null,
                  customMarkupValue: null,
                  isPublished: true,
                  archivedAt: null,
                },
              ]
            }
            if (table === schema.umrahFlightGroups) {
              return [
                {
                  id: "44444444-4444-4444-8444-444444444440",
                  packageMode: "land_only",
                  durationDays: 15,
                  inFlightMealIncluded: null,
                  archivedAt: null,
                },
              ]
            }
            if (table === schema.umrahPackageStayLegs) {
              return [
                {
                  legOrder: 1,
                  city: "makkah",
                  hotelId: null,
                  hotelNameSnapshot: "Voco Makkah",
                  nights: 7,
                  starsSnapshot: 5,
                  distanceMetersSnapshot: 1200,
                  isShuttle: true,
                  propertyGuarantee: "exact",
                },
                {
                  legOrder: 2,
                  city: "madinah",
                  hotelId: null,
                  hotelNameSnapshot: "Anwar Madinah",
                  nights: 7,
                  starsSnapshot: 5,
                  distanceMetersSnapshot: 100,
                  isShuttle: false,
                  propertyGuarantee: "exact",
                },
              ]
            }
            selectCount += 1
            return []
          }
          const chain = {
            where: vi.fn().mockImplementation(() => {
              const res = resolveRows()
              return Object.assign(res, {
                limit: vi.fn().mockImplementation(() => res),
                orderBy: vi.fn().mockImplementation(() =>
                  Object.assign(res, {
                    limit: vi.fn().mockImplementation(() => res),
                  })
                ),
              })
            }),
            limit: vi.fn().mockImplementation(() => resolveRows()),
          }
          return chain
        }),
      })),
      update: vi.fn().mockImplementation((table: unknown) => ({
        set: vi.fn().mockImplementation((vals: Record<string, unknown>) => {
          if (table === schema.umrahFlightGroups && "bookedSeats" in vals) {
            releasedDepUpdate = vals
          } else if (table === schema.applications && "packageOptionId" in vals) {
            updatedAppValues = vals
          }
          return { where: vi.fn().mockResolvedValue(undefined) }
        }),
      })),
    }
    void selectCount
    mockWithTransaction.mockImplementation(async (fn) => fn(mockTx))

    const res = await swapApprovedApplicationInventoryAction({
      applicationId: appId,
      targetPackageId: landOnlyPkgId,
      preferredArrivalDate: "2027-08-10",
      ownFlightDetails: "PK-759 arriving JED",
      updatedAgreedTotalPkr: 350_000,
      reason: "Pilgrim booked own flights",
    })

    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.packageMode).toBe("land_only")
      expect(res.flightGroupId).toBeNull()
      expect(res.packageOptionId).toBe(landOnlyPkgId)
      expect(res.supplierPnrCleared).toBe(true)
    }
    // Released 2 seats from old departure (6 -> 4)
    expect(releasedDepUpdate).toMatchObject({ bookedSeats: 4 })
    // Cleared stale supplierPnr, flight fields & refreshed snapshot
    expect(updatedAppValues).toMatchObject({
      flightGroupId: null,
      packageOptionId: landOnlyPkgId,
      includeFlights: false,
      entryAirport: null,
      exitAirport: null,
      flightRouteType: null,
      supplierPnr: null,
      ksaArrivalDate: "2027-08-10",
      ksaDepartureDate: "2027-08-24",
    })
    const refreshedSnap = parseInquirySnapshotJsonb(
      updatedAppValues?.["inquirySnapshotJson"]
    )
    expect(refreshedSnap?.packageMode).toBe("land_only")
    expect(refreshedSnap?.flight).toBeNull()
    expect(refreshedSnap?.landOnly?.ownFlightDetails).toBe("PK-759 arriving JED")
    expect(refreshedSnap?.swapHistory).toHaveLength(1)
    expect(refreshedSnap?.voucherOverride ?? null).toBeNull()
  })
})
