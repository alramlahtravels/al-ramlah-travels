import * as React from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { and, asc, desc, eq, inArray } from "drizzle-orm"
import { ArrowLeft } from "lucide-react"
import { z } from "zod"

import { getAdminApplicationDocumentPortalData } from "@/app/actions/pilgrim-documents"
import { getCompatibleInventoryTargetsForApplicationAction } from "@/app/actions/quotes"
import {
  ApplicationDossier,
  type InventoryReassignCandidate,
  type OperationalFulfillmentCue,
} from "@/components/admin/applications/application-dossier"
import { BookingPricingAndPaymentCard } from "@/components/admin/applications/booking-pricing-and-payment-card"
import { PostTripReviewCard } from "@/components/admin/applications/post-trip-review-card"
import {
  V2FulfillmentAndTravellersPanel,
  type DossierSupplierOption,
  type DossierTravellerRow,
} from "@/components/admin/applications/v2-fulfillment-and-travellers-panel"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { db } from "@/db"
import * as schema from "@/db/schema"
import {
  parseFlightSegmentsJsonb,
  parseInquirySnapshotJsonb,
  type InquirySnapshotFulfillmentPolicy,
  type StayLeg,
} from "@/db/schema/jsonb-parsers"
import { requireAdminPageSession } from "@/lib/auth-guard"
import { BRAND_GOOGLE_REVIEW_URL } from "@/lib/constants/brand"
import {
  evaluateApplicationVendorDrift,
  sanitizeInquirySnapshotForStaff,
} from "@/lib/domain/application-drift"
import { resolveAnchorReturnDateIso } from "@/lib/domain/pilgrim-documents"
import { calculateApplicationRateHints } from "@/lib/domain/quote-hints"
import {
  loadHotelTariffHintsFromV2,
  loadSynthesizedVisaRates,
  loadTransportRateMatrixFromV2,
  loadWholesaleRateBenchmarksFromV2,
} from "@/lib/domain/v2-rate-helpers"
import {
  computeFulfillmentLinePayableState,
  redactFulfillmentLinesForRole,
  type FulfillmentLineRecord,
} from "@/lib/domain/v2-admin-ops"
import {
  buildPostTripGoogleReviewWaMeHref,
  evaluatePostTripReviewEligibility,
  GOOGLE_REVIEW_AUDIT_ACTION,
} from "@/lib/seo/google-review-qr"
import { buildMediaProxyPath } from "@/lib/storage/r2"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"

export const metadata: Metadata = {
  title: "Pilgrim Booking Dossier & Payments | Al Ramlah Travels Admin",
  robots: { index: false, follow: false },
}

const uuidParamSchema = z.string().uuid()

function readServerNowMs(): number {
  return Date.now()
}

function mapV2OptionTier(
  tier: typeof schema.umrahPackageOptions.$inferSelect.tier
): string {
  if (tier === "5_star") return "vip_5star"
  if (tier === "4_star") return "gold"
  if (tier === "3_star") return "silver"
  return "economy"
}

function formatLegDistanceLabel(
  distanceMeters: number | null | undefined,
  isShuttle: boolean
): string | undefined {
  if (isShuttle) return "Shuttle"
  if (typeof distanceMeters === "number" && distanceMeters > 0) {
    return distanceMeters >= 1000
      ? `${(distanceMeters / 1000).toFixed(1)} km`
      : `${Math.round(distanceMeters)}m walk`
  }
  return undefined
}

interface ApplicationDetailPageProps {
  params: Promise<{
    id: string
  }>
}

export default async function ApplicationDetailPage({
  params,
}: ApplicationDetailPageProps) {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  const { id } = await params

  const parsedId = uuidParamSchema.safeParse(id)
  if (!parsedId.success) {
    notFound()
  }

  const application = await db.query.applications.findFirst({
    where: eq(schema.applications.id, parsedId.data),
    columns: {
      documentPortalTokenHash: false,
      documentPortalTokenEncrypted: false,
    },
    with: {
      hotelStays: {
        with: {
          hotel: true,
        },
        orderBy: [asc(schema.applicationHotelStays.stayOrder)],
      },
      transportSegments: {
        with: {
          sector: true,
          vehicle: true,
        },
        orderBy: [asc(schema.applicationTransportSegments.segmentOrder)],
      },
      departureCity: true,
      preferredAirline: true,
      ziyaratVehicle: true,
      packageOption: {
        with: {
          stayLegs: {
            orderBy: [asc(schema.umrahPackageStayLegs.legOrder)],
          },
          supplier: true,
        },
      },
      flightGroup: {
        with: {
          departureCity: true,
          airline: true,
        },
      },
      groupTicket: true,
      supplier: true,
      assignedStaff: true,
    },
  })

  if (!application) {
    notFound()
  }

  const isSuperAdmin = session.user.role === "super_admin"
  const canReassignOrSwap =
    (application.source === "group_booking" ||
      application.source === "group_ticket") &&
    ["pending_quote", "quoted", "revision_requested", "approved"].includes(
      application.status
    )

  const staffInquirySnapshot = sanitizeInquirySnapshotForStaff(
    application.inquirySnapshotJson
  )
  const superAdminInquirySnapshot = isSuperAdmin
    ? parseInquirySnapshotJsonb(application.inquirySnapshotJson)
    : null

  // T-061 (`CONST-SEC-04`): Operational fulfillment cues (mode/settlement/2FA) are safe for both roles;
  // raw `holdPolicySummary` (which may mention supplier names) and `upstreamRefs` remain `super_admin`-only.
  const operationalFulfillment: OperationalFulfillmentCue | null =
    staffInquirySnapshot?.fulfillmentPolicy
      ? {
          seatFulfillmentMode:
            staffInquirySnapshot.fulfillmentPolicy.seatFulfillmentMode,
          bankSettlementReady:
            staffInquirySnapshot.fulfillmentPolicy.bankSettlementReady,
          requiresPortal2fa:
            staffInquirySnapshot.fulfillmentPolicy.requiresPortal2fa,
        }
      : application.supplier
        ? {
            seatFulfillmentMode: application.supplier.seatFulfillmentMode,
            bankSettlementReady: application.supplier.bankSettlementReady,
            requiresPortal2fa: application.supplier.requiresPortal2fa,
          }
        : null

  const superAdminFulfillmentPolicy: InquirySnapshotFulfillmentPolicy | null =
    isSuperAdmin
      ? (superAdminInquirySnapshot?.vendor?.fulfillmentPolicy ??
        (application.supplier
          ? {
              seatFulfillmentMode: application.supplier.seatFulfillmentMode,
              bankSettlementReady: application.supplier.bankSettlementReady,
              holdPolicySummary: application.supplier.holdPolicySummary ?? null,
              requiresPortal2fa: application.supplier.requiresPortal2fa,
            }
          : null))
      : null

  const hasActiveSupplierPnr = Boolean(application.supplierPnr?.trim())
  const voucherEarlyUnlocked = Boolean(
    staffInquirySnapshot?.voucherEarlyUnlocked ??
      (isSuperAdmin
        ? superAdminInquirySnapshot?.voucherOverride?.earlyUnlocked
        : false)
  )

  const stayHotelIds = Array.from(
    new Set(
      application.hotelStays
        .map((s) => s.hotelId)
        .filter((hid): hid is string => Boolean(hid))
    )
  )
  const stayCities = Array.from(
    new Set(
      application.hotelStays
        .map((s) => s.city)
        .filter(
          (c): c is "makkah" | "madinah" => c === "makkah" || c === "madinah"
        )
    )
  )
  const settings = isSuperAdmin
    ? await db.query.agencySettings.findFirst()
    : null
  const sarToPkrRate = isSuperAdmin ? Number(settings?.sarToPkrRate) || 75 : 0

  const [
    ziyaratPlacesResult,
    hotels,
    hotelTariffHints,
    vehicles,
    transportSectors,
    transportRateCards,
    visaRateCards,
    rateCardBenchmarks,
    suppliers,
    paymentsHistory,
    documentPortalData,
    latestReviewOutreachRow,
    driftReport,
    compatibleTargetsResult,
    fulfillmentLinesRows,
    travellerRows,
  ] = await Promise.all([
    application.selectedZiyaratPlaceIds &&
    application.selectedZiyaratPlaceIds.length > 0
      ? db.query.ziyaratPlaces
          .findMany({
            where: inArray(
              schema.ziyaratPlaces.id,
              application.selectedZiyaratPlaceIds
            ),
          })
          .catch(() => [])
      : Promise.resolve([]),
    isSuperAdmin
      ? db
          .select({
            id: schema.hotels.id,
            name: schema.hotels.name,
            city: schema.hotels.city,
          })
          .from(schema.hotels)
          .where(eq(schema.hotels.isActive, true))
      : Promise.resolve([]),
    isSuperAdmin && stayHotelIds.length > 0
      ? loadHotelTariffHintsFromV2(db, stayHotelIds, sarToPkrRate).catch(
          (err) => {
            console.error(
              "[application-detail] hotel rate card hints query failed:",
              err
            )
            return {}
          }
        )
      : Promise.resolve({}),
    isSuperAdmin
      ? db.query.vehicles.findMany({
          where: eq(schema.vehicles.isActive, true),
        })
      : Promise.resolve([]),
    isSuperAdmin
      ? db.query.transportSectors.findMany({
          where: eq(schema.transportSectors.isActive, true),
        })
      : Promise.resolve([]),
    isSuperAdmin
      ? loadTransportRateMatrixFromV2(db, sarToPkrRate).catch(() => [])
      : Promise.resolve([]),
    isSuperAdmin
      ? loadSynthesizedVisaRates(db).catch(() => [])
      : Promise.resolve([]),
    isSuperAdmin &&
    (application.includeVisa ||
      application.includeTransport ||
      (application.includeHotels &&
        (stayHotelIds.length > 0 || stayCities.length > 0)))
      ? loadWholesaleRateBenchmarksFromV2(db, {
          includeVisa: application.includeVisa,
          includeHotels: application.includeHotels,
          includeTransport: application.includeTransport,
          stayHotelIds,
          stayCities,
          sarToPkrRate,
        }).catch((err) => {
          console.error(
            "[application-detail] v2 rate card benchmarks query failed:",
            err
          )
          return []
        })
      : Promise.resolve([]),
    isSuperAdmin
      ? db.query.suppliers
          .findMany({
            where: eq(schema.suppliers.isActive, true),
            orderBy: [asc(schema.suppliers.name)],
          })
          .catch(() => [])
      : Promise.resolve([]),
    db
      .select({
        id: schema.applicationPayments.id,
        entryType: schema.applicationPayments.entryType,
        amountPkr: schema.applicationPayments.amountPkr,
        paymentMethod: schema.applicationPayments.paymentMethod,
        bankReference: schema.applicationPayments.bankReference,
        receiptR2Key: schema.applicationPayments.receiptR2Key,
        notes: schema.applicationPayments.notes,
        verifiedAt: schema.applicationPayments.verifiedAt,
        voidedAt: schema.applicationPayments.voidedAt,
        voidReason: schema.applicationPayments.voidReason,
        createdAt: schema.applicationPayments.createdAt,
      })
      .from(schema.applicationPayments)
      .where(eq(schema.applicationPayments.applicationId, parsedId.data))
      .orderBy(desc(schema.applicationPayments.createdAt)),
    getAdminApplicationDocumentPortalData(application.id),
    application.status === "approved"
      ? db
          .select({
            createdAt: schema.auditLogs.createdAt,
            afterJson: schema.auditLogs.afterJson,
          })
          .from(schema.auditLogs)
          .where(
            and(
              eq(schema.auditLogs.entityType, "application"),
              eq(schema.auditLogs.entityId, application.id),
              eq(schema.auditLogs.action, GOOGLE_REVIEW_AUDIT_ACTION)
            )
          )
          .orderBy(desc(schema.auditLogs.createdAt))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
    isSuperAdmin
      ? evaluateApplicationVendorDrift(db, application.id).catch((err) => {
          console.error("[application-detail] drift evaluation failed:", err)
          return null
        })
      : Promise.resolve(null),
    canReassignOrSwap
      ? getCompatibleInventoryTargetsForApplicationAction(application.id).catch(
          (err) => {
            console.error(
              "[application-detail] compatible inventory targets failed:",
              err
            )
            return { success: false as const, candidates: [] as const }
          }
        )
      : Promise.resolve({ success: true as const, candidates: [] as const }),
    db.query.bookingFulfillmentLines
      .findMany({
        where: eq(schema.bookingFulfillmentLines.applicationId, parsedId.data),
        with: {
          supplier: {
            columns: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: [asc(schema.bookingFulfillmentLines.createdAt)],
      })
      .catch(() => []),
    db.query.applicationTravellers
      .findMany({
        where: eq(schema.applicationTravellers.applicationId, parsedId.data),
        orderBy: [asc(schema.applicationTravellers.slotIndex)],
      })
      .catch(() => []),
  ])

  const inventoryCandidates: InventoryReassignCandidate[] =
    compatibleTargetsResult.success
      ? compatibleTargetsResult.candidates.map((candidate) => {
          const displayCode = isSuperAdmin
            ? candidate.code
            : maskPublicVendorCode(candidate.code)
          const availableSeats = candidate.seatsRemaining ?? 0
          const pricedRoomTypesSet = new Set<string>()
          let minPricePkr: number | null = null
          const mappedOptions = candidate.options.map((opt) => {
            const optRoomTypes: string[] = []
            const tierPrices: Array<[string, number]> = [
              ["sharing", opt.sharingPricePkr],
              ["quint", opt.quintPricePkr],
              ["quad", opt.quadPricePkr],
              ["triple", opt.triplePricePkr],
              ["double", opt.doublePricePkr],
            ]
            for (const [tier, price] of tierPrices) {
              if (price > 0) {
                optRoomTypes.push(tier)
                pricedRoomTypesSet.add(tier)
                if (minPricePkr === null || price < minPricePkr) {
                  minPricePkr = price
                }
              }
            }
            return {
              code: isSuperAdmin
                ? opt.optionCode
                : maskPublicVendorCode(opt.optionCode),
              label: opt.label,
              makkahHotelName: opt.makkahHotelName,
              madinahHotelName: opt.madinahHotelName ?? undefined,
              makkahOrSimilar: opt.makkahOrSimilar,
              madinahOrSimilar: opt.madinahOrSimilar,
              availableRoomTypes: optRoomTypes,
            }
          })

          const labelSuffix =
            candidate.kind === "land_only_package"
              ? "Land-Only"
              : `${candidate.departureDate ?? "Flexible"} (${availableSeats} left)`
          const labelPrefix =
            candidate.kind === "ticket" &&
            candidate.airlineName &&
            candidate.sector
              ? `${candidate.airlineName} · ${candidate.sector}`
              : candidate.title

          return {
            id: candidate.targetId,
            kind: candidate.kind,
            label: `${labelPrefix} · ${labelSuffix}`,
            code: displayCode,
            packageId: candidate.packageId,
            packageTitle: candidate.title,
            packageMode: candidate.packageMode,
            sector: candidate.sector,
            airlineName: candidate.airlineName,
            departureDate: candidate.departureDate ?? "",
            returnDate: candidate.returnDate,
            availableSeats,
            departureCityLabel: candidate.sector,
            arrivalAirportCode: null,
            isDirect: candidate.isDirect,
            stopsCount: candidate.stopsCount,
            viaAirportCode: candidate.viaAirportCode,
            allowsChildren: candidate.allowsChildren,
            allowsInfants: candidate.allowsInfants,
            roomOccupancyRules: candidate.roomOccupancyRules,
            availableRoomTypes: Array.from(pricedRoomTypesSet),
            compatible: candidate.compatible,
            compatibilityWarnings: candidate.compatibilityWarnings,
            priceSummary:
              minPricePkr !== null && minPricePkr > 0
                ? `From PKR ${Math.round(minPricePkr).toLocaleString("en-PK")}`
                : null,
            supplierId: isSuperAdmin ? candidate.supplierId : null,
            supplierName: isSuperAdmin ? candidate.supplierName : null,
            options: mappedOptions,
          }
        })
      : []

  const anchorReturnDateIso = resolveAnchorReturnDateIso({
    ksaDepartureDate: application.ksaDepartureDate,
    groupReturnDate:
      application.flightGroup?.returnDate ??
      application.groupTicket?.returnDate ??
      null,
    ksaArrivalDate:
      application.ksaArrivalDate ??
      application.groupTicket?.outboundDate ??
      null,
    totalKsaDays: application.totalKsaDays,
  })
  const reviewEligibility =
    application.status === "approved"
      ? evaluatePostTripReviewEligibility(anchorReturnDateIso)
      : null
  const reviewWaMeHref =
    application.status === "approved"
      ? buildPostTripGoogleReviewWaMeHref({
          customerWhatsappOrPhone:
            application.customerWhatsapp || application.customerPhone,
          customerName: application.customerName,
          referenceNumber: application.referenceNumber,
        })
      : null
  const lastRequestedAtIso = latestReviewOutreachRow?.createdAt
    ? latestReviewOutreachRow.createdAt.toISOString()
    : null
  const lastRequestedChannel =
    latestReviewOutreachRow?.afterJson &&
    typeof latestReviewOutreachRow.afterJson === "object" &&
    "channel" in latestReviewOutreachRow.afterJson &&
    typeof latestReviewOutreachRow.afterJson.channel === "string"
      ? latestReviewOutreachRow.afterJson.channel
      : null

  type RateHintStayInput = NonNullable<
    Parameters<typeof calculateApplicationRateHints>[0]["hotelStays"]
  >[number]

  const rateHints = isSuperAdmin
    ? (() => {
        const rateHintInput = {
          includeVisa: application.includeVisa,
          includeHotels: application.includeHotels,
          includeTransport: application.includeTransport,
          includeZiyarat: application.includeZiyarat,
          totalKsaDays: application.totalKsaDays,
          ksaArrivalDate: application.ksaArrivalDate,
          ksaDepartureDate: application.ksaDepartureDate,
          totalPassportCount: application.totalPassportCount,
          bedAndSeatCount: application.bedAndSeatCount,
          lockedVisaRatePerPersonPkr: application.lockedVisaRatePerPersonPkr,
          ziyaratScope: application.ziyaratScope,
          ziyaratVehicleId: application.ziyaratVehicleId,
          hotelStays: application.hotelStays.map((s) => ({
            city: s.city,
            hotelId: s.hotelId,
            nights: s.nights,
            roomCategory: s.roomCategory,
            sharedRoomType:
              s.sharedRoomType as RateHintStayInput["sharedRoomType"],
            privateRoomAllocation: s.privateRoomAllocation,
            mealPlan: s.mealPlan,
            includeBreakfast: s.includeBreakfast,
            includeLunch: s.includeLunch,
            includeDinner: s.includeDinner,
          })),
          transportSegments: application.transportSegments.map((s) => ({
            sectorId: s.sectorId,
            vehicleId: s.vehicleId,
            serviceType: s.serviceType,
            vehicleQuantity: s.vehicleQuantity,
          })),
        }

        return calculateApplicationRateHints(
          rateHintInput,
          {
            hotels,
            hotelTariffHints,
            vehicles,
            transportSectors,
            transportRateCards,
            visaRateCards,
            rateCardBenchmarks,
          },
          sarToPkrRate
        )
      })()
    : null

  const normalizeDossierStayHotel = (
    hotel: (typeof application.hotelStays)[number]["hotel"]
  ) => ({
    ...hotel,
    starRating: hotel.starRating ?? 0,
    distanceMeters: hotel.distanceMeters ?? 0,
  })

  const {
    packageOption: rawPackageOption,
    flightGroup: rawFlightGroup,
    ...applicationRest
  } = application

  const parsedDepartureSegments = rawFlightGroup
    ? parseFlightSegmentsJsonb(rawFlightGroup.segmentsJson)
    : null
  const parsedTicketSegments = application.groupTicket
    ? parseFlightSegmentsJsonb(application.groupTicket.segmentsJson)
    : null

  const projectedGroupPackage = rawPackageOption
    ? (() => {
        const legs = rawPackageOption.stayLegs ?? []
        const makkahLeg = legs.find((l) => l.city === "makkah") ?? null
        const madinahLeg = legs.find((l) => l.city === "madinah") ?? null
        const stayLegsJson: StayLeg[] = legs.map((leg) => ({
          leg: leg.legOrder,
          city: leg.city,
          hotelId: leg.hotelId,
          name: leg.hotelNameSnapshot,
          stars: leg.starsSnapshot,
          distanceMeters: leg.distanceMetersSnapshot,
          isShuttle: leg.isShuttle,
          orSimilar: leg.propertyGuarantee === "or_similar_pool",
          nights: leg.nights,
          checkInDate: leg.checkInDate,
          checkOutDate: leg.checkOutDate,
          mealPlan: rawPackageOption.hotelMealPlan,
        }))
        return {
          id: rawPackageOption.id,
          title: rawPackageOption.title,
          tier: mapV2OptionTier(rawPackageOption.tier),
          packageMode: rawFlightGroup?.packageMode ?? undefined,
          durationDays:
            rawFlightGroup?.durationDays ??
            Math.max(
              1,
              rawPackageOption.totalMakkahNights +
                rawPackageOption.totalMadinahNights +
                1
            ),
          makkahNights: rawPackageOption.totalMakkahNights,
          madinahNights: rawPackageOption.totalMadinahNights,
          makkahOrSimilar: makkahLeg
            ? makkahLeg.propertyGuarantee === "or_similar_pool"
            : undefined,
          madinahOrSimilar: madinahLeg
            ? madinahLeg.propertyGuarantee === "or_similar_pool"
            : undefined,
          stayLegsJson,
          hotelMealPlan: rawPackageOption.hotelMealPlan,
          inFlightMealIncluded: rawFlightGroup?.inFlightMealIncluded ?? null,
          roomOccupancyRulesJson: rawPackageOption.roomOccupancyRulesJson,
          priceBasis: isSuperAdmin
            ? rawPackageOption.priceBasis
            : ("b2b_net" as const),
          quintPricePkr: rawPackageOption.quintPkr ?? 0,
          quadPricePkr: rawPackageOption.quadPkr ?? 0,
          triplePricePkr: rawPackageOption.triplePkr ?? 0,
          doublePricePkr: rawPackageOption.doublePkr ?? 0,
          sharingPricePkr: rawPackageOption.sharingPkr ?? 0,
          infantPricePkr: rawPackageOption.infantPkr ?? 0,
          makkahHotel: makkahLeg
            ? {
                name: makkahLeg.hotelNameSnapshot,
                starRating: makkahLeg.starsSnapshot ?? undefined,
                distanceLabel: formatLegDistanceLabel(
                  makkahLeg.distanceMetersSnapshot,
                  makkahLeg.isShuttle
                ),
              }
            : null,
          madinahHotel: madinahLeg
            ? {
                name: madinahLeg.hotelNameSnapshot,
                starRating: madinahLeg.starsSnapshot ?? undefined,
                distanceLabel: formatLegDistanceLabel(
                  madinahLeg.distanceMetersSnapshot,
                  madinahLeg.isShuttle
                ),
              }
            : null,
          airline: rawFlightGroup?.airline
            ? {
                name: rawFlightGroup.airline.name,
                iataCode: rawFlightGroup.airline.iataCode,
              }
            : rawFlightGroup?.airlineNameSnapshot
              ? { name: rawFlightGroup.airlineNameSnapshot }
              : null,
        }
      })()
    : null

  const projectedGroupDeparture =
    rawFlightGroup && rawFlightGroup.departureDate && rawFlightGroup.returnDate
      ? {
          id: rawFlightGroup.id,
          batchCode: isSuperAdmin
            ? rawFlightGroup.batchCode
            : maskPublicVendorCode(rawFlightGroup.batchCode),
          departureDate: rawFlightGroup.departureDate,
          returnDate: rawFlightGroup.returnDate,
          totalSeats: rawFlightGroup.totalSeats,
          bookedSeats: rawFlightGroup.bookedSeats,
          status: rawFlightGroup.status,
          arrivalAirportCode: rawFlightGroup.arrivalAirportCode,
          isDirect: rawFlightGroup.isDirect,
          stopsCount: rawFlightGroup.stopsCount,
          viaAirportCode: rawFlightGroup.viaAirportCode,
          segmentsJson: parsedDepartureSegments,
          outboundFlightNumber: rawFlightGroup.outboundFlightNo,
          outboundTime: rawFlightGroup.outboundDepTime,
          outboundArrivalTime: rawFlightGroup.outboundArrTime,
          outboundArrivesNextDay: rawFlightGroup.outboundArrivesNextDay,
          returnFlightNumber: rawFlightGroup.returnFlightNo,
          returnTime: rawFlightGroup.returnDepTime,
          returnArrivalTime: rawFlightGroup.returnArrTime,
          returnArrivesNextDay: rawFlightGroup.returnArrivesNextDay,
          flightScheduleSummary:
            [rawFlightGroup.outboundFlightNo, rawFlightGroup.returnFlightNo]
              .filter(Boolean)
              .join(" / ") || null,
          routingNote: rawFlightGroup.viaAirportCode
            ? `Via ${rawFlightGroup.viaAirportCode}`
            : null,
          baggageAllowance: rawFlightGroup.baggageLabel,
          quintPriceOverridePkr: null,
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
        }
      : null

  // T-061: Deep-redact wholesale net cost, commission, supplier attribution, SAR tariffs, snapshots & internal notes for non-super_admin
  const safeDossierApplication = isSuperAdmin
    ? {
        ...applicationRest,
        inquirySnapshotJson: null,
        vendorExternalRefSnapshot: application.vendorExternalRefSnapshot,
        rawOptionRefSnapshot: application.rawOptionRefSnapshot,
        upstreamSourceSnapshot: application.upstreamSourceSnapshot,
        supplierPnr: application.supplierPnr,
        groupPackage: projectedGroupPackage,
        groupDeparture: projectedGroupDeparture,
        groupTicket: application.groupTicket
          ? {
              ...application.groupTicket,
              segmentsJson: parsedTicketSegments,
            }
          : null,
        hotelStays: application.hotelStays.map((stay) => ({
          ...stay,
          hotel: normalizeDossierStayHotel(stay.hotel),
        })),
      }
    : {
        ...applicationRest,
        supplierId: null,
        supplier: null,
        supplierNetCostPkr: 0,
        commissionPkr: 0,
        internalAdminNotes: null,
        inquirySnapshotJson: null,
        vendorExternalRefSnapshot: null,
        rawOptionRefSnapshot: null,
        upstreamSourceSnapshot: null,
        supplierPnr: null,
        selectedHotelOptionCode: application.selectedHotelOptionCode
          ? maskPublicVendorCode(application.selectedHotelOptionCode)
          : null,
        ziyaratVehicle: application.ziyaratVehicle
          ? {
              ...application.ziyaratVehicle,
              defaultRateSar: 0,
              ziyaratRateSar: 0,
            }
          : null,
        groupPackage: projectedGroupPackage,
        groupDeparture: projectedGroupDeparture,
        groupTicket: application.groupTicket
          ? {
              ...application.groupTicket,
              ticketCode: maskPublicVendorCode(
                application.groupTicket.ticketCode
              ),
              supplierId: null,
              vendorExternalRef: null,
              upstreamSource: null,
              netAdultPkr: null,
              netChildPkr: null,
              netInfantPkr: null,
              markupMode: null,
              markupValue: null,
              hasCustomMarkup: false,
              lastSyncedAt: null,
              segmentsJson: parsedTicketSegments,
            }
          : null,
        hotelStays: application.hotelStays.map((stay) => ({
          ...stay,
          hotel: normalizeDossierStayHotel(stay.hotel),
        })),
        transportSegments: application.transportSegments.map((seg) => ({
          ...seg,
          sector: {
            ...seg.sector,
            sharedBusRateSarPerPax: 0,
            terminalParkingFeeSar: 0,
          },
          vehicle: {
            ...seg.vehicle,
            defaultRateSar: 0,
            ziyaratRateSar: 0,
          },
        })),
      }

  const safeSuppliers = isSuperAdmin
    ? suppliers.map((s) => ({
        id: s.id,
        name: s.name,
        codePrefix: s.codePrefix,
      }))
    : []

  const dossierSuppliers: DossierSupplierOption[] = isSuperAdmin
    ? suppliers.map((s) => ({
        id: s.id,
        name: s.name,
        seatFulfillmentMode: s.seatFulfillmentMode,
      }))
    : []

  const rawFulfillmentLines: FulfillmentLineRecord[] = fulfillmentLinesRows.map(
    (line) => {
      const payable = computeFulfillmentLinePayableState({
        netPayableAmount: Number(line.netPayableAmount),
        roeAtBooking: Number(line.roeAtBooking),
        paidToSupplierPkr: line.paidToSupplierPkr,
        supplierCancellationFeePkr: line.supplierCancellationFeePkr,
        supplierRefundReceivedPkr: line.supplierRefundReceivedPkr,
        fxVariancePkr: line.fxVariancePkr,
        isCancelled: line.payableStatus === "cancelled",
      })
      return {
        id: line.id,
        applicationId: line.applicationId,
        supplierId: line.supplierId,
        supplierName: line.supplier?.name ?? "Supplier",
        lineKind: line.lineKind,
        description: line.description,
        supplierBookingRef: line.supplierBookingRef,
        seatFulfillmentMode: line.seatFulfillmentMode,
        holdExpiresAtIso: line.holdExpiresAt?.toISOString() ?? null,
        currency: line.currency,
        netPayableAmount: Number(line.netPayableAmount),
        roeAtBooking: Number(line.roeAtBooking),
        netPayablePkr: line.netPayablePkr,
        paidToSupplierPkr: line.paidToSupplierPkr,
        balanceDuePkr: payable.balanceDuePkr,
        payableStatus: line.payableStatus,
        refundPending: payable.refundPending,
        refundDuePkr: payable.refundDuePkr,
        quoteDriftPkr: line.quoteDriftPkr,
        supplierCancellationFeePkr: line.supplierCancellationFeePkr,
        supplierRefundReceivedPkr: line.supplierRefundReceivedPkr,
        fxVariancePkr: line.fxVariancePkr,
        version: line.version,
        notes: line.notes,
        createdAtIso: line.createdAt.toISOString(),
        updatedAtIso: line.updatedAt.toISOString(),
      }
    }
  )

  const safeFulfillmentLines = redactFulfillmentLinesForRole(
    rawFulfillmentLines,
    isSuperAdmin ? "super_admin" : "staff"
  )

  const dossierTravellers: DossierTravellerRow[] = travellerRows.map((t) => ({
    id: t.id,
    slotIndex: t.slotIndex,
    category: t.category,
    categoryOrdinal: t.categoryOrdinal,
    fullName: t.fullName,
    passportNumber: t.passportNumber,
    passportExpiryDate: t.passportExpiryDate,
    expiryOverrideByStaff: t.expiryOverrideByStaff,
    expiryOverrideReason: t.expiryOverrideReason,
    travellerStatus: t.travellerStatus,
    visaStatus: t.visaStatus,
    eVisaNumber: t.eVisaNumber,
    eTicketNumber: t.eTicketNumber,
    roomGroupLabel: t.roomGroupLabel,
  }))

  const serverNowMs = readServerNowMs()
  const anchorTravelDate =
    application.ksaDepartureDate ?? application.ksaArrivalDate ?? null

  const ledgerApplication = {
    id: application.id,
    referenceNumber: application.referenceNumber,
    source: application.source,
    status: application.status,
    customerName: application.customerName,
    customerPhone: application.customerPhone,
    customerWhatsapp: application.customerWhatsapp,
    customerEmail: application.customerEmail,
    ksaArrivalDate: application.ksaArrivalDate,
    ksaDepartureDate: application.ksaDepartureDate,
    totalPassportCount: application.totalPassportCount,
    totalKsaDays: application.totalKsaDays,
    agreedTotalPkr: application.agreedTotalPkr,
    depositRequiredPkr: application.depositRequiredPkr,
    amountPaidPkr: application.amountPaidPkr,
    paymentStatus: application.paymentStatus,
    supplierId: isSuperAdmin ? application.supplierId : null,
    supplierNetCostPkr: isSuperAdmin ? application.supplierNetCostPkr : 0,
    commissionPkr: isSuperAdmin ? application.commissionPkr : 0,
    customerPriceNotes: application.customerPriceNotes,
    internalAdminNotes: isSuperAdmin ? application.internalAdminNotes : null,
    voucherToken: application.voucherToken,
    hasActiveSupplierPnr,
    supplierPnr: isSuperAdmin ? application.supplierPnr : null,
    seatFulfillmentMode: operationalFulfillment?.seatFulfillmentMode ?? null,
    bankSettlementReady: operationalFulfillment?.bankSettlementReady ?? null,
    voucherEarlyUnlocked,
    voucherOverride: isSuperAdmin
      ? (superAdminInquirySnapshot?.voucherOverride ?? null)
      : null,
    pricingBreakdown: isSuperAdmin
      ? (superAdminInquirySnapshot?.pricing?.pricingBreakdown ?? null)
      : null,
  }

  const mappedPaymentsHistory = paymentsHistory.map((p) => {
    let receiptProxyUrl: string | null = null
    if (p.receiptR2Key) {
      try {
        receiptProxyUrl = buildMediaProxyPath(p.receiptR2Key)
      } catch {
        receiptProxyUrl = null
      }
    }
    return {
      id: p.id,
      entryType: p.entryType,
      amountPkr: p.amountPkr,
      paymentMethod: p.paymentMethod,
      bankReference: p.bankReference,
      receiptR2Key: p.receiptR2Key,
      receiptProxyUrl,
      notes: p.notes,
      verifiedAt: p.verifiedAt,
      voidedAt: p.voidedAt,
      voidReason: p.voidReason,
      createdAt: p.createdAt,
    }
  })

  return (
    <div className="flex flex-col gap-6">
      {/* Breadcrumb & Navigation */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Breadcrumb>
          <BreadcrumbList className="text-xs">
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link href="/admin" />}>
                Overview
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink
                render={<Link href="/admin/applications" />}
                className="inline-flex items-center gap-1"
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                <span>Applications</span>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {application.referenceNumber}
              </span>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage className="font-medium text-primary">
                Booking &amp; Payments
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      {/* Main 2-Column Responsive Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ApplicationDossier
            application={safeDossierApplication}
            ziyaratPlaces={ziyaratPlacesResult}
            documentPortal={documentPortalData}
            isSuperAdmin={isSuperAdmin}
            staffInquirySnapshot={staffInquirySnapshot}
            superAdminInquirySnapshot={
              isSuperAdmin ? superAdminInquirySnapshot : null
            }
            driftReport={isSuperAdmin ? driftReport : null}
            inventoryCandidates={inventoryCandidates}
            operationalFulfillment={operationalFulfillment}
            superAdminFulfillmentPolicy={
              isSuperAdmin ? superAdminFulfillmentPolicy : null
            }
            hasActiveSupplierPnr={hasActiveSupplierPnr}
            voucherEarlyUnlocked={voucherEarlyUnlocked}
          />
        </div>

        <div className="flex flex-col gap-6 lg:col-span-5">
          <BookingPricingAndPaymentCard
            application={ledgerApplication}
            paymentsHistory={mappedPaymentsHistory}
            currentUserRole={session.user.role}
            rateHints={rateHints}
            sarToPkrRate={sarToPkrRate}
            suppliers={safeSuppliers}
            portalPath={
              documentPortalData?.unlocked ? documentPortalData.portalPath : null
            }
            driftReport={isSuperAdmin ? driftReport : null}
          />

          {application.status === "approved" && reviewEligibility && (
            <PostTripReviewCard
              applicationId={application.id}
              referenceNumber={application.referenceNumber}
              customerName={application.customerName}
              customerEmail={application.customerEmail}
              waMeHref={reviewWaMeHref}
              reviewUrl={BRAND_GOOGLE_REVIEW_URL}
              eligibility={reviewEligibility}
              lastRequestedAtIso={lastRequestedAtIso}
              lastRequestedChannel={lastRequestedChannel}
            />
          )}
        </div>
      </div>

      {/* V2 Multi-Vendor Fulfillment Lines & Per-Traveller Ops Panel */}
      <V2FulfillmentAndTravellersPanel
        applicationId={application.id}
        anchorTravelDate={anchorTravelDate}
        initialNowMs={serverNowMs}
        isSuperAdmin={isSuperAdmin}
        fulfillmentLines={safeFulfillmentLines}
        travellers={dossierTravellers}
        suppliers={dossierSuppliers}
      />
    </div>
  )
}
