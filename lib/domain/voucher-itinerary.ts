import crypto from "node:crypto"
import { and, eq } from "drizzle-orm"
import {
  parseFlightSegmentsJsonb,
  parseInquirySnapshotJsonb,
  type FlightSegmentsJson,
  type InquirySnapshot,
  type InquirySnapshotFlight,
  type InquirySnapshotLandOnly,
} from "@/db/schema/jsonb-parsers"
import type { CitySequence } from "@/lib/domain/date-chaining"
import { expandVendorPayloadHotelOptions } from "@/lib/domain/vendor-sync-compact"
import {
  buildHonestFlightSector,
  maskPublicVendorCode,
} from "@/lib/umrah/display-formatters"

export type GroupRoomOccupancyTierKey =
  | "sharing"
  | "quint"
  | "double"
  | "triple"
  | "quad"

/**
 * Canonical minimum hotel-bed occupant counts (`adults + childrenWithBed`) per Umrah room tier (`AUD-40c`).
 * Kept local to avoid cross-track coupling while Track 1 concurrently updates `vendor-sync.ts`.
 */
export const ROOM_BED_MIN_BY_TYPE: Readonly<
  Record<GroupRoomOccupancyTierKey, number>
> = {
  sharing: 1,
  double: 2,
  triple: 3,
  quad: 4,
  quint: 5,
} as const

export function getMinHotelBedsForRoomType(
  roomType: string | null | undefined
): number {
  const normalized = typeof roomType === "string" ? roomType.trim().toLowerCase() : ""
  if (normalized in ROOM_BED_MIN_BY_TYPE) {
    return ROOM_BED_MIN_BY_TYPE[normalized as GroupRoomOccupancyTierKey]
  }
  return 1
}

export function normalizeGroupRoomTier(
  roomType: string | null | undefined
): GroupRoomOccupancyTierKey | null {
  const normalized = typeof roomType === "string" ? roomType.trim().toLowerCase() : ""
  if (
    normalized === "sharing" ||
    normalized === "quint" ||
    normalized === "double" ||
    normalized === "triple" ||
    normalized === "quad"
  ) {
    return normalized
  }
  return null
}

export function formatRoomTierLabel(
  roomType: string | null | undefined
): string | null {
  const tier = normalizeGroupRoomTier(roomType)
  if (!tier) return null
  switch (tier) {
    case "sharing":
      return "Sharing Bed"
    case "quint":
      return "Quint Bed (5-Bed)"
    case "quad":
      return "Quad Room (4-Bed)"
    case "triple":
      return "Triple Room (3-Bed)"
    case "double":
      return "Double Room (2-Bed)"
  }
}

export function formatItineraryDistanceLabel(
  distanceMeters: number | null | undefined,
  isShuttle: boolean | null | undefined,
  fallbackLabel?: string | null
): string | null {
  if (fallbackLabel && fallbackLabel.trim().length > 0) {
    return fallbackLabel.trim()
  }
  if (isShuttle) {
    return "Dedicated Shuttle Service"
  }
  if (
    typeof distanceMeters === "number" &&
    Number.isFinite(distanceMeters) &&
    distanceMeters >= 0
  ) {
    const rounded = Math.round(distanceMeters)
    if (rounded === 0) return "0m Haram Courtyard"
    if (rounded < 1000) return `${rounded}m walk`
    return `${(rounded / 1000).toFixed(1)} km`
  }
  return null
}

export interface GroupItineraryHotelInput {
  name: string
  starRating?: number | null
  distanceLabel?: string | null
  distanceMeters?: number | null
  accessType?: string | null
}

export interface GroupItineraryMultiHotelOptionInput {
  pkgCode: string
  label: string
  makkahHotelName: string
  makkahDistance?: string | null
  makkahShuttle?: boolean
  madinahHotelName: string
  madinahDistance?: string | null
  madinahShuttle?: boolean
}

export interface GroupItineraryStayLegInput {
  legOrder: number
  city: "makkah" | "madinah"
  hotelNameSnapshot: string
  starsSnapshot?: number | null
  distanceMetersSnapshot?: number | null
  isShuttle?: boolean | null
  propertyGuarantee?: "exact" | "or_similar_pool" | null
  nights: number
  checkInDate?: string | null
  checkOutDate?: string | null
}

export interface GroupItineraryPackageInput {
  id?: string | null
  title?: string | null
  packageMode?: "with_flight" | "land_only" | null
  makkahNights?: number | null
  madinahNights?: number | null
  stayLegs?: ReadonlyArray<GroupItineraryStayLegInput> | null
  makkahHotel?: GroupItineraryHotelInput | null
  madinahHotel?: GroupItineraryHotelInput | null
  makkahHotelNameSnapshot?: string | null
  madinahHotelNameSnapshot?: string | null
  makkahStars?: number | null
  madinahStars?: number | null
  makkahDistanceMeters?: number | null
  madinahDistanceMeters?: number | null
  makkahIsShuttle?: boolean | null
  madinahIsShuttle?: boolean | null
  multiHotelOptions?: ReadonlyArray<GroupItineraryMultiHotelOptionInput> | null
  airline?: { name?: string | null; iataCode?: string | null } | null
}

export interface GroupItineraryDepartureInput {
  batchCode?: string | null
  departureDate?: string | null
  returnDate?: string | null
  arrivalAirportCode?: string | null
  outboundFlightNumber?: string | null
  returnFlightNumber?: string | null
  flightScheduleSummary?: string | null
  routingNote?: string | null
  baggageAllowance?: string | null
  isDirect?: boolean | null
  stopsCount?: number | null
  viaAirportCode?: string | null
  segmentsJson?: unknown
  departureCity?: { cityName?: string | null; airportCode?: string | null } | null
}

export interface GroupItineraryTicketInput {
  ticketCode?: string | null
  sector?: string | null
  originCode?: string | null
  destinationCode?: string | null
  airlineNameSnapshot?: string | null
  airlineName?: string | null
  outboundFlightNumber?: string | null
  outboundDate?: string | null
  outboundTime?: string | null
  returnFlightNumber?: string | null
  returnDate?: string | null
  returnTime?: string | null
  pnrCode?: string | null
  baggageAllowance?: string | null
  mealIncluded?: boolean | null
  isRoundTrip?: boolean | null
  isDirect?: boolean | null
  stopsCount?: number | null
  viaAirportCode?: string | null
  segmentsJson?: unknown
  allowsChildren?: boolean | null
  allowsInfants?: boolean | null
}

export interface ResolveGroupBookingItineraryInput {
  inquirySnapshotJson?: unknown
  groupPackage?: GroupItineraryPackageInput | null
  selectedHotelOptionCode?: string | null
  selectedRoomType?: string | null
  groupDeparture?: GroupItineraryDepartureInput | null
  groupTicket?: GroupItineraryTicketInput | null
  customerPriceNotes?: string | null
  departureCity?: { cityName?: string | null; airportCode?: string | null } | null
  preferredAirline?: { name?: string | null; iataCode?: string | null } | null
  vendorSyncPayloads?: ReadonlyArray<unknown>
}

export interface ResolvedGroupHotelStay {
  leg?: number
  city: "makkah" | "madinah"
  hotelName: string
  starRating: number | null
  distanceLabel: string | null
  nights: number
  isShuttle: boolean
  orSimilar?: boolean
  checkInDate?: string | null
  checkOutDate?: string | null
}

export interface ResolvedGroupFlightItinerary {
  kind: "group_package" | "group_ticket"
  airlineLabel: string | null
  departureCityLabel: string | null
  gatewayCode?: string | null
  arrivalAirportCode?: string | null
  batchCode: string | null
  ticketCode: string | null
  pnrCode: string | null
  sector: string | null
  departureDate: string | null
  returnDate: string | null
  outboundFlightNumber: string | null
  outboundTime: string | null
  outboundArrivalTime?: string | null
  outboundArrivesNextDay?: boolean
  returnFlightNumber: string | null
  returnTime: string | null
  returnArrivalTime?: string | null
  returnArrivesNextDay?: boolean
  flightScheduleSummary: string | null
  routingNote: string | null
  baggageAllowance: string | null
  outboundBaggageKg?: number | null
  returnBaggageKg?: number | null
  mealIncluded: boolean | null
  isRoundTrip: boolean | null
  isDirect?: boolean
  stopsCount?: number
  viaAirportCode?: string | null
  segments?: FlightSegmentsJson | null
  allowsChildren?: boolean
  allowsInfants?: boolean
}

export type VoucherItineraryResolutionTier =
  | "snapshot"
  | "legacy_multi_hotel"
  | "legacy_vendor_sync"
  | "legacy_price_notes"
  | "legacy_package_master"
  | "unavailable"

export const SNAPSHOT_UNAVAILABLE_MESSAGE =
  "Itinerary snapshot unavailable — verify with operations desk"

export interface ResolvedGroupBookingItinerary {
  resolutionTier: VoucherItineraryResolutionTier
  snapshotUnavailable: boolean
  snapshotUnavailableMessage: string | null
  packageMode?: "with_flight" | "land_only" | null
  citySequence?: CitySequence | null
  landOnly?: InquirySnapshotLandOnly | null
  selectedOptionCode: string | null
  selectedOptionLabel: string | null
  selectedRoomType: GroupRoomOccupancyTierKey | null
  selectedRoomTierLabel: string | null
  makkahHotel: ResolvedGroupHotelStay | null
  madinahHotel: ResolvedGroupHotelStay | null
  hotelsSummaryText: string | null
  stays: ResolvedGroupHotelStay[]
  inclusions?: {
    visa: boolean
    transport: boolean
    ziyarat: boolean
    giftedInclusions: string[]
    hotelMealPlan: "room_only" | "breakfast" | "half_board" | "full_board"
  } | null
  flight: ResolvedGroupFlightItinerary | null
}

function cleanTextOrNull(val: string | null | undefined): string | null {
  if (typeof val !== "string") return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

function buildMatrixOptionCode(packageId: string, rawKey: string): string {
  const hex = crypto
    .createHash("sha256")
    .update(`${packageId}:${rawKey}`)
    .digest("hex")
    .slice(0, 8)
    .toUpperCase()
  return `OPT-${hex}`
}

function isRawOptionPlaceholder(text: string | null): boolean {
  if (!text) return true
  const trimmed = text.trim()
  return (
    trimmed.length === 0 ||
    /^Option\s+OPT-[A-Z0-9]+$/i.test(trimmed) ||
    /^OPT-[A-Z0-9]+$/i.test(trimmed)
  )
}

interface ParsedNotesHotels {
  optionCode: string | null
  optionLabel: string | null
  makkahHotelName: string | null
  madinahHotelName: string | null
}

/**
 * Extracts Makkah/Madinah hotel pairs snapshotted inside `applications.customerPriceNotes`:
 * - `[Option OPT-XXXX: Swissotel Makkah & Anwar Al Madinah]` (`public-booking.ts`)
 * - `[Royal Tier (Swissotel Makkah / Anwar Al Madinah)]` (legacy `applications.ts`)
 */
export function parseHotelsFromCustomerPriceNotes(
  notes: string | null | undefined
): ParsedNotesHotels | null {
  const cleanNotes = cleanTextOrNull(notes)
  if (!cleanNotes) return null

  const modernMatch = /\[Option\s+([^\]:\s]+)\s*:\s*([^\]]+)\]/i.exec(
    cleanNotes
  )
  if (modernMatch) {
    const code = cleanTextOrNull(modernMatch[1])
    const body = cleanTextOrNull(modernMatch[2])
    if (body) {
      const splitAmp = body.split(/\s+&\s+/)
      const splitSlash = splitAmp.length >= 2 ? splitAmp : body.split(/\s+\/\s+/)
      const makkahHotelName = cleanTextOrNull(splitSlash[0])
      const madinahHotelName = cleanTextOrNull(splitSlash[1])
      if (makkahHotelName && !isRawOptionPlaceholder(makkahHotelName)) {
        return {
          optionCode: code,
          optionLabel: body,
          makkahHotelName,
          madinahHotelName:
            madinahHotelName && !isRawOptionPlaceholder(madinahHotelName)
              ? madinahHotelName
              : null,
        }
      }
    }
  }

  const legacyMatch = /\[([^\]()]+?)\s*\(([^()]+?)\)\]/.exec(cleanNotes)
  if (legacyMatch) {
    const label = cleanTextOrNull(legacyMatch[1])
    const inner = cleanTextOrNull(legacyMatch[2])
    if (inner) {
      const parts = inner.split(/\s*(?:\/|&)\s*/)
      const makkahHotelName = cleanTextOrNull(parts[0])
      const madinahHotelName = cleanTextOrNull(parts[1])
      if (makkahHotelName && !isRawOptionPlaceholder(makkahHotelName)) {
        return {
          optionCode: null,
          optionLabel: label,
          makkahHotelName,
          madinahHotelName:
            madinahHotelName && !isRawOptionPlaceholder(madinahHotelName)
              ? madinahHotelName
              : null,
        }
      }
    }
  }

  return null
}

function buildResolvedHotelsFromLegacyPackage(
  groupPackage: GroupItineraryPackageInput,
  selectedHotelOptionCode: string | null,
  customerPriceNotes: string | null | undefined,
  vendorSyncPayloads: ReadonlyArray<unknown> | undefined
): {
  makkahHotel: ResolvedGroupHotelStay | null
  madinahHotel: ResolvedGroupHotelStay | null
  selectedOptionLabel: string | null
  matchedOption: boolean
  resolutionTier: VoucherItineraryResolutionTier
  snapshotUnavailable: boolean
  snapshotUnavailableMessage: string | null
} {
  const packageId = cleanTextOrNull(groupPackage.id)
  const targetCode = cleanTextOrNull(selectedHotelOptionCode)
  const targetCodeLower = targetCode?.toLowerCase() ?? null
  const defaultMakkahNights = Math.max(
    0,
    Math.round(groupPackage.makkahNights ?? 0)
  )
  const defaultMadinahNights = Math.max(
    0,
    Math.round(groupPackage.madinahNights ?? 0)
  )

  // Tier 1 (Legacy pre-0014): Look up selectedHotelOptionCode inside groupPackage.multiHotelOptions
  const multiOpts = groupPackage.multiHotelOptions ?? []
  if (targetCodeLower && multiOpts.length > 0) {
    const matchedIdx = multiOpts.findIndex((opt, idx) => {
      const pkgCodeMatch = opt.pkgCode.trim().toLowerCase() === targetCodeLower
      const labelMatch = opt.label.trim().toLowerCase() === targetCodeLower
      const hashedPkgCodeMatch =
        Boolean(packageId) &&
        buildMatrixOptionCode(packageId!, opt.pkgCode.trim()).toLowerCase() ===
          targetCodeLower
      const hashedMultiIdxMatch =
        Boolean(packageId) &&
        buildMatrixOptionCode(packageId!, `multi-${idx}`).toLowerCase() ===
          targetCodeLower
      return (
        pkgCodeMatch ||
        labelMatch ||
        hashedPkgCodeMatch ||
        hashedMultiIdxMatch
      )
    })

    if (matchedIdx >= 0) {
      const opt = multiOpts[matchedIdx]!
      const makkahName = cleanTextOrNull(opt.makkahHotelName)
      const madinahName = cleanTextOrNull(opt.madinahHotelName)
      const makkahHotel: ResolvedGroupHotelStay | null = makkahName
        ? {
            city: "makkah",
            hotelName: makkahName,
            starRating:
              groupPackage.makkahHotel?.name.trim().toLowerCase() ===
              makkahName.toLowerCase()
                ? (groupPackage.makkahHotel.starRating ??
                  groupPackage.makkahStars ??
                  null)
                : null,
            distanceLabel: formatItineraryDistanceLabel(
              null,
              opt.makkahShuttle,
              opt.makkahDistance
            ),
            nights: defaultMakkahNights,
            isShuttle: Boolean(opt.makkahShuttle),
          }
        : null
      const madinahHotel: ResolvedGroupHotelStay | null = madinahName
        ? {
            city: "madinah",
            hotelName: madinahName,
            starRating:
              groupPackage.madinahHotel?.name.trim().toLowerCase() ===
              madinahName.toLowerCase()
                ? (groupPackage.madinahHotel.starRating ??
                  groupPackage.madinahStars ??
                  null)
                : null,
            distanceLabel: formatItineraryDistanceLabel(
              null,
              opt.madinahShuttle,
              opt.madinahDistance
            ),
            nights: defaultMadinahNights,
            isShuttle: Boolean(opt.madinahShuttle),
          }
        : null

      return {
        makkahHotel,
        madinahHotel,
        selectedOptionLabel: cleanTextOrNull(opt.label),
        matchedOption: true,
        resolutionTier: "legacy_multi_hotel",
        snapshotUnavailable: false,
        snapshotUnavailableMessage: null,
      }
    }
  }

  // Tier 2 (Legacy pre-0014): Look up selectedHotelOptionCode inside vendor_sync_items payloads (sanitized)
  if (targetCodeLower && vendorSyncPayloads && vendorSyncPayloads.length > 0) {
    for (const payload of vendorSyncPayloads) {
      const expanded = expandVendorPayloadHotelOptions(payload)
      for (let optIdx = 0; optIdx < expanded.length; optIdx++) {
        const opt = expanded[optIdx]!
        const refRaw = cleanTextOrNull(opt.optionRef) ?? `opt-${optIdx}`
        const hashedRef = packageId
          ? buildMatrixOptionCode(packageId, refRaw).toLowerCase()
          : null
        const matches =
          refRaw.toLowerCase() === targetCodeLower ||
          (hashedRef !== null && hashedRef === targetCodeLower) ||
          cleanTextOrNull(opt.title)?.toLowerCase() === targetCodeLower

        if (matches) {
          const makkahName = cleanTextOrNull(opt.makkahHotel.name)
          const madinahName = opt.madinahHotel
            ? cleanTextOrNull(opt.madinahHotel.name)
            : null
          const makkahNights =
            opt.makkahNights > 0 ? opt.makkahNights : defaultMakkahNights
          const madinahNights =
            opt.madinahNights > 0 ? opt.madinahNights : defaultMadinahNights

          return {
            makkahHotel: makkahName
              ? {
                  city: "makkah",
                  hotelName: makkahName,
                  starRating:
                    typeof opt.makkahHotel.stars === "number"
                      ? opt.makkahHotel.stars
                      : null,
                  distanceLabel: formatItineraryDistanceLabel(
                    opt.makkahHotel.distanceMeters,
                    opt.makkahHotel.isShuttle,
                    null
                  ),
                  nights: makkahNights,
                  isShuttle: Boolean(opt.makkahHotel.isShuttle),
                }
              : null,
            madinahHotel: madinahName
              ? {
                  city: "madinah",
                  hotelName: madinahName,
                  starRating:
                    typeof opt.madinahHotel?.stars === "number"
                      ? opt.madinahHotel.stars
                      : null,
                  distanceLabel: formatItineraryDistanceLabel(
                    opt.madinahHotel?.distanceMeters ?? null,
                    opt.madinahHotel?.isShuttle ?? false,
                    null
                  ),
                  nights: madinahNights,
                  isShuttle: Boolean(opt.madinahHotel?.isShuttle),
                }
              : null,
            selectedOptionLabel: cleanTextOrNull(opt.title),
            matchedOption: true,
            resolutionTier: "legacy_vendor_sync",
            snapshotUnavailable: false,
            snapshotUnavailableMessage: null,
          }
        }
      }
    }
  }

  // Tier 3 (Legacy pre-0014): Parse customerPriceNotes hotel snapshot
  const parsedNotes = parseHotelsFromCustomerPriceNotes(customerPriceNotes)
  if (parsedNotes?.makkahHotelName) {
    return {
      makkahHotel: {
        city: "makkah",
        hotelName: parsedNotes.makkahHotelName,
        starRating: null,
        distanceLabel: null,
        nights: defaultMakkahNights,
        isShuttle: false,
      },
      madinahHotel: parsedNotes.madinahHotelName
        ? {
            city: "madinah",
            hotelName: parsedNotes.madinahHotelName,
            starRating: null,
            distanceLabel: null,
            nights: defaultMadinahNights,
            isShuttle: false,
          }
        : null,
      selectedOptionLabel: parsedNotes.optionLabel,
      matchedOption: true,
      resolutionTier: "legacy_price_notes",
      snapshotUnavailable: false,
      snapshotUnavailableMessage: null,
    }
  }

  // Spec 0062 AC-4: Tier 4 silent lead master hotel substitution is HARD-DELETED.
  // When an explicit selectedHotelOptionCode cannot be resolved across Tiers 0-3, fail closed.
  if (targetCodeLower) {
    return {
      makkahHotel: null,
      madinahHotel: null,
      selectedOptionLabel: null,
      matchedOption: false,
      resolutionTier: "unavailable",
      snapshotUnavailable: true,
      snapshotUnavailableMessage: SNAPSHOT_UNAVAILABLE_MESSAGE,
    }
  }

  // Non-option single-hotel V2 stay legs (no selectedHotelOptionCode or direct V2 package option)
  const v2Legs = groupPackage.stayLegs ?? []
  if (v2Legs.length > 0) {
    const sorted = [...v2Legs].sort((a, b) => a.legOrder - b.legOrder)
    const makkahLeg = sorted.find((l) => l.city === "makkah")
    const madinahLeg = sorted.find((l) => l.city === "madinah")
    const mapLeg = (l: GroupItineraryStayLegInput): ResolvedGroupHotelStay => ({
      leg: l.legOrder,
      city: l.city,
      hotelName: l.hotelNameSnapshot,
      starRating:
        typeof l.starsSnapshot === "number" && l.starsSnapshot >= 1 && l.starsSnapshot <= 5
          ? Math.round(l.starsSnapshot)
          : null,
      distanceLabel: formatItineraryDistanceLabel(
        l.distanceMetersSnapshot ?? null,
        l.isShuttle ?? false,
        null
      ),
      nights: Math.max(0, Math.round(l.nights)),
      isShuttle: Boolean(l.isShuttle),
      orSimilar: l.propertyGuarantee === "or_similar_pool",
      checkInDate: l.checkInDate ?? null,
      checkOutDate: l.checkOutDate ?? null,
    })
    const makkahHotel = makkahLeg ? mapLeg(makkahLeg) : null
    const madinahHotel = madinahLeg ? mapLeg(madinahLeg) : null
    return {
      makkahHotel,
      madinahHotel,
      selectedOptionLabel:
        makkahHotel || madinahHotel
          ? sorted.map((l) => l.hotelNameSnapshot).join(" & ")
          : null,
      matchedOption: Boolean(makkahHotel || madinahHotel),
      resolutionTier:
        makkahHotel || madinahHotel ? "legacy_package_master" : "unavailable",
      snapshotUnavailable: false,
      snapshotUnavailableMessage: null,
    }
  }

  // Non-option single-hotel legacy package fixtures (no selectedHotelOptionCode recorded)
  const legacyMakkahName =
    cleanTextOrNull(groupPackage.makkahHotelNameSnapshot) ??
    cleanTextOrNull(groupPackage.makkahHotel?.name)
  const legacyMadinahName =
    cleanTextOrNull(groupPackage.madinahHotelNameSnapshot) ??
    cleanTextOrNull(groupPackage.madinahHotel?.name)

  const legacyMakkah: ResolvedGroupHotelStay | null = legacyMakkahName
    ? {
        city: "makkah",
        hotelName: legacyMakkahName,
        starRating:
          groupPackage.makkahHotel?.starRating ??
          groupPackage.makkahStars ??
          null,
        distanceLabel: formatItineraryDistanceLabel(
          groupPackage.makkahHotel?.distanceMeters ??
            groupPackage.makkahDistanceMeters,
          groupPackage.makkahHotel?.accessType === "shuttle" ||
            groupPackage.makkahIsShuttle,
          groupPackage.makkahHotel?.distanceLabel
        ),
        nights: defaultMakkahNights,
        isShuttle: Boolean(
          groupPackage.makkahHotel?.accessType === "shuttle" ||
            groupPackage.makkahIsShuttle
        ),
      }
    : null

  const legacyMadinah: ResolvedGroupHotelStay | null = legacyMadinahName
    ? {
        city: "madinah",
        hotelName: legacyMadinahName,
        starRating:
          groupPackage.madinahHotel?.starRating ??
          groupPackage.madinahStars ??
          null,
        distanceLabel: formatItineraryDistanceLabel(
          groupPackage.madinahHotel?.distanceMeters ??
            groupPackage.madinahDistanceMeters,
          groupPackage.madinahHotel?.accessType === "shuttle" ||
            groupPackage.madinahIsShuttle,
          groupPackage.madinahHotel?.distanceLabel
        ),
        nights: defaultMadinahNights,
        isShuttle: Boolean(
          groupPackage.madinahHotel?.accessType === "shuttle" ||
            groupPackage.madinahIsShuttle
        ),
      }
    : null

  return {
    makkahHotel: legacyMakkah,
    madinahHotel: legacyMadinah,
    selectedOptionLabel: null,
    matchedOption: false,
    resolutionTier:
      legacyMakkah || legacyMadinah ? "legacy_package_master" : "unavailable",
    snapshotUnavailable: false,
    snapshotUnavailableMessage: null,
  }
}

function buildFlightFromSnapshot(
  snapshot: InquirySnapshot,
  flight: InquirySnapshotFlight
): ResolvedGroupFlightItinerary {
  const airlineName = cleanTextOrNull(flight.airlineName)
  const airlineIata = cleanTextOrNull(flight.airlineIata)
  const airlineLabel = airlineName
    ? airlineIata
      ? `${airlineName} (${airlineIata})`
      : airlineName
    : airlineIata
  const maskedBatch = flight.batchCode
    ? maskPublicVendorCode(flight.batchCode) || null
    : null
  const isTicket = snapshot.bookingKind === "group_ticket"
  const gatewayCode = cleanTextOrNull(flight.gatewayCode)
  const arrivalAirportCode = cleanTextOrNull(flight.arrivalAirportCode)
  const stopsCount =
    typeof flight.stopsCount === "number" && flight.stopsCount > 0
      ? Math.floor(flight.stopsCount)
      : flight.segments && flight.segments.outbound.length > 1
        ? flight.segments.outbound.length - 1
        : 0
  const viaAirportCode =
    cleanTextOrNull(flight.viaAirportCode)?.toUpperCase() ??
    (stopsCount > 0 && flight.segments && flight.segments.outbound.length > 1
      ? flight.segments.outbound[0]!.destinationCode
      : null)
  const isDirect =
    typeof flight.isDirect === "boolean"
      ? flight.isDirect && stopsCount === 0
      : stopsCount === 0
  const isRoundTrip =
    typeof flight.isRoundTrip === "boolean"
      ? flight.isRoundTrip
      : Boolean(flight.returnDate || flight.returnFlightNumber)
  const sector = buildHonestFlightSector({
    explicitSector: flight.sector,
    gatewayCode,
    arrivalAirportCode,
    viaAirportCode,
    stopsCount,
    isRoundTrip,
    segments: flight.segments ?? null,
  })

  return {
    kind: isTicket ? "group_ticket" : "group_package",
    airlineLabel,
    departureCityLabel: gatewayCode,
    gatewayCode,
    arrivalAirportCode,
    batchCode: maskedBatch,
    ticketCode: isTicket ? maskedBatch : null,
    pnrCode: null,
    sector: isTicket || stopsCount > 0 ? sector : null,
    departureDate: cleanTextOrNull(flight.outboundDate),
    returnDate: cleanTextOrNull(flight.returnDate),
    outboundFlightNumber: cleanTextOrNull(flight.outboundFlightNumber),
    outboundTime: cleanTextOrNull(flight.outboundTime),
    outboundArrivalTime: cleanTextOrNull(flight.outboundArrivalTime),
    outboundArrivesNextDay: Boolean(flight.outboundArrivesNextDay),
    returnFlightNumber: cleanTextOrNull(flight.returnFlightNumber),
    returnTime: cleanTextOrNull(flight.returnTime),
    returnArrivalTime: cleanTextOrNull(flight.returnArrivalTime),
    returnArrivesNextDay: Boolean(flight.returnArrivesNextDay),
    flightScheduleSummary: null,
    routingNote:
      !isDirect && viaAirportCode ? `1-Stop via ${viaAirportCode}` : null,
    baggageAllowance: cleanTextOrNull(flight.baggageAllowance),
    outboundBaggageKg:
      typeof flight.outboundBaggageKg === "number"
        ? flight.outboundBaggageKg
        : null,
    returnBaggageKg:
      typeof flight.returnBaggageKg === "number" ? flight.returnBaggageKg : null,
    mealIncluded:
      typeof flight.mealIncluded === "boolean" ? flight.mealIncluded : null,
    isRoundTrip,
    isDirect,
    stopsCount,
    viaAirportCode,
    segments: flight.segments ?? null,
    ...(typeof flight.allowsChildren === "boolean"
      ? { allowsChildren: flight.allowsChildren }
      : {}),
    ...(typeof flight.allowsInfants === "boolean"
      ? { allowsInfants: flight.allowsInfants }
      : {}),
  }
}

function resolveHotelsSummaryText(
  stays: ReadonlyArray<ResolvedGroupHotelStay>
): string | null {
  if (stays.length === 0) return null
  return stays
    .map(
      (s) =>
        `${s.city === "makkah" ? "Makkah" : "Madinah"}: ${s.hotelName}${
          s.orSimilar ? " (or similar)" : ""
        }${s.nights > 0 ? ` (${s.nights}N)` : ""}`
    )
    .join(" · ")
}

function buildResolvedFlightItinerary(
  input: ResolveGroupBookingItineraryInput
): ResolvedGroupFlightItinerary | null {
  const { groupTicket, groupDeparture, groupPackage, departureCity, preferredAirline } =
    input

  if (groupTicket) {
    const airlineName =
      cleanTextOrNull(groupTicket.airlineNameSnapshot) ??
      cleanTextOrNull(groupTicket.airlineName) ??
      cleanTextOrNull(preferredAirline?.name)
    const depCityLabel = departureCity?.cityName
      ? `${departureCity.cityName}${departureCity.airportCode ? ` (${departureCity.airportCode})` : ""}`
      : null

    const maskedTicketCode = groupTicket.ticketCode
      ? maskPublicVendorCode(groupTicket.ticketCode) || null
      : null
    const parsedTicketSegments = parseFlightSegmentsJsonb(
      groupTicket.segmentsJson
    )
    const ticketStops =
      typeof groupTicket.stopsCount === "number" && groupTicket.stopsCount > 0
        ? Math.floor(groupTicket.stopsCount)
        : parsedTicketSegments && parsedTicketSegments.outbound.length > 1
          ? parsedTicketSegments.outbound.length - 1
          : 0
    const ticketVia =
      cleanTextOrNull(groupTicket.viaAirportCode)?.toUpperCase() ??
      (ticketStops > 0 &&
      parsedTicketSegments &&
      parsedTicketSegments.outbound.length > 1
        ? parsedTicketSegments.outbound[0]!.destinationCode
        : null)
    const ticketIsDirect =
      typeof groupTicket.isDirect === "boolean"
        ? groupTicket.isDirect && ticketStops === 0
        : ticketStops === 0
    return {
      kind: "group_ticket",
      airlineLabel: airlineName,
      departureCityLabel: depCityLabel,
      gatewayCode: cleanTextOrNull(groupTicket.originCode)?.toUpperCase() ?? null,
      arrivalAirportCode:
        cleanTextOrNull(groupTicket.destinationCode)?.toUpperCase() ?? null,
      batchCode: maskedTicketCode,
      ticketCode: maskedTicketCode,
      pnrCode: cleanTextOrNull(groupTicket.pnrCode),
      sector:
        cleanTextOrNull(groupTicket.sector) ??
        buildHonestFlightSector({
          gatewayCode: groupTicket.originCode,
          arrivalAirportCode: groupTicket.destinationCode,
          viaAirportCode: ticketVia,
          stopsCount: ticketStops,
          isRoundTrip: groupTicket.isRoundTrip,
          segments: parsedTicketSegments,
        }),
      departureDate: cleanTextOrNull(groupTicket.outboundDate),
      returnDate: cleanTextOrNull(groupTicket.returnDate),
      outboundFlightNumber: cleanTextOrNull(groupTicket.outboundFlightNumber),
      outboundTime: cleanTextOrNull(groupTicket.outboundTime),
      returnFlightNumber: cleanTextOrNull(groupTicket.returnFlightNumber),
      returnTime: cleanTextOrNull(groupTicket.returnTime),
      flightScheduleSummary: null,
      routingNote:
        !ticketIsDirect && ticketVia ? `1-Stop via ${ticketVia}` : null,
      baggageAllowance: cleanTextOrNull(groupTicket.baggageAllowance),
      mealIncluded:
        typeof groupTicket.mealIncluded === "boolean"
          ? groupTicket.mealIncluded
          : null,
      isRoundTrip:
        typeof groupTicket.isRoundTrip === "boolean"
          ? groupTicket.isRoundTrip
          : null,
      isDirect: ticketIsDirect,
      stopsCount: ticketStops,
      viaAirportCode: ticketVia,
      segments: parsedTicketSegments,
      ...(typeof groupTicket.allowsChildren === "boolean"
        ? { allowsChildren: groupTicket.allowsChildren }
        : {}),
      ...(typeof groupTicket.allowsInfants === "boolean"
        ? { allowsInfants: groupTicket.allowsInfants }
        : {}),
    }
  }

  if (groupPackage?.packageMode === "land_only" && !groupDeparture) {
    return null
  }

  if (groupDeparture || groupPackage) {
    const depCitySource = groupDeparture?.departureCity ?? departureCity ?? null
    const departureCityLabel = depCitySource?.cityName
      ? `${depCitySource.cityName}${depCitySource.airportCode ? ` (${depCitySource.airportCode})` : ""}`
      : null

    const airlineName =
      cleanTextOrNull(preferredAirline?.name) ??
      cleanTextOrNull(groupPackage?.airline?.name)
    const airlineIata =
      cleanTextOrNull(preferredAirline?.iataCode) ??
      cleanTextOrNull(groupPackage?.airline?.iataCode)
    const airlineLabel = airlineName
      ? airlineIata
        ? `${airlineName} (${airlineIata})`
        : airlineName
      : null

    const parsedDepSegments = parseFlightSegmentsJsonb(
      groupDeparture?.segmentsJson
    )
    const depStops =
      typeof groupDeparture?.stopsCount === "number" &&
      groupDeparture.stopsCount > 0
        ? Math.floor(groupDeparture.stopsCount)
        : parsedDepSegments && parsedDepSegments.outbound.length > 1
          ? parsedDepSegments.outbound.length - 1
          : 0
    const depVia =
      cleanTextOrNull(groupDeparture?.viaAirportCode)?.toUpperCase() ??
      (depStops > 0 && parsedDepSegments && parsedDepSegments.outbound.length > 1
        ? parsedDepSegments.outbound[0]!.destinationCode
        : null)
    const depIsDirect =
      typeof groupDeparture?.isDirect === "boolean"
        ? groupDeparture.isDirect && depStops === 0
        : depStops === 0

    return {
      kind: "group_package",
      airlineLabel,
      departureCityLabel,
      gatewayCode: depCitySource?.airportCode ?? null,
      arrivalAirportCode:
        cleanTextOrNull(groupDeparture?.arrivalAirportCode)?.toUpperCase() ??
        null,
      batchCode: groupDeparture?.batchCode
        ? maskPublicVendorCode(groupDeparture.batchCode) || null
        : null,
      ticketCode: null,
      pnrCode: null,
      sector:
        depStops > 0
          ? buildHonestFlightSector({
              gatewayCode: depCitySource?.airportCode,
              arrivalAirportCode: groupDeparture?.arrivalAirportCode,
              viaAirportCode: depVia,
              stopsCount: depStops,
              isRoundTrip: true,
              segments: parsedDepSegments,
            })
          : null,
      departureDate: cleanTextOrNull(groupDeparture?.departureDate),
      returnDate: cleanTextOrNull(groupDeparture?.returnDate),
      outboundFlightNumber: cleanTextOrNull(groupDeparture?.outboundFlightNumber),
      outboundTime: null,
      returnFlightNumber: cleanTextOrNull(groupDeparture?.returnFlightNumber),
      returnTime: null,
      flightScheduleSummary: cleanTextOrNull(
        groupDeparture?.flightScheduleSummary
      ),
      routingNote:
        cleanTextOrNull(groupDeparture?.routingNote) ??
        (!depIsDirect && depVia ? `1-Stop via ${depVia}` : null),
      baggageAllowance: cleanTextOrNull(groupDeparture?.baggageAllowance),
      mealIncluded: null,
      isRoundTrip: null,
      isDirect: depIsDirect,
      stopsCount: depStops,
      viaAirportCode: depVia,
      segments: parsedDepSegments,
    }
  }

  return null
}

/**
 * Pure synchronous resolver turning `inquiry_snapshot_json` (`Tier 0` authoritative)
 * or legacy `group_booking` / `group_ticket` relations into customer-safe Makkah/Madinah
 * stays (preserving 3-leg split stays) and flight summaries (`CONST-SEO-03`, `Spec 0062 AC-4`).
 *
 * Tier 4 silent lead master hotel substitution is hard-deleted when an explicit
 * `selectedHotelOptionCode` fails to match Tiers 0-3 (failing closed with `snapshotUnavailable: true`).
 */
export function resolveGroupBookingItinerary(
  input: ResolveGroupBookingItineraryInput
): ResolvedGroupBookingItinerary {
  const selectedOptionCode = cleanTextOrNull(input.selectedHotelOptionCode)

  // Tier 0 (Authoritative): Immutable write-once inquiry_snapshot_json completely bypasses live tables & notes
  const snapshot = parseInquirySnapshotJsonb(input.inquirySnapshotJson)
  if (snapshot) {
    const selectedRoomType =
      normalizeGroupRoomTier(snapshot.pricing.selectedRoomType) ??
      normalizeGroupRoomTier(input.selectedRoomType)
    const selectedRoomTierLabel = formatRoomTierLabel(selectedRoomType)

    const stays: ResolvedGroupHotelStay[] = [...(snapshot.hotels?.stays ?? [])]
      .sort((a, b) => a.leg - b.leg)
      .map((leg) => ({
        leg: leg.leg,
        city: leg.city,
        hotelName: leg.name,
        starRating:
          typeof leg.stars === "number" && leg.stars >= 1 && leg.stars <= 5
            ? Math.round(leg.stars)
            : null,
        distanceLabel: formatItineraryDistanceLabel(
          leg.distanceMeters,
          leg.isShuttle,
          null
        ),
        nights: Math.max(0, Math.round(leg.nights)),
        isShuttle: Boolean(leg.isShuttle),
        orSimilar: Boolean(leg.orSimilar),
        checkInDate: leg.checkInDate ?? null,
        checkOutDate: leg.checkOutDate ?? null,
      }))

    const makkahHotel = stays.find((s) => s.city === "makkah") ?? null
    const madinahHotel = stays.find((s) => s.city === "madinah") ?? null
    const selectedOptionLabel =
      stays.length > 0 ? stays.map((s) => s.hotelName).join(" & ") : null

    return {
      resolutionTier: "snapshot",
      snapshotUnavailable: false,
      snapshotUnavailableMessage: null,
      packageMode: snapshot.packageMode ?? (snapshot.landOnly ? "land_only" : null),
      citySequence: snapshot.citySequence ?? null,
      landOnly: snapshot.landOnly ?? null,
      selectedOptionCode,
      selectedOptionLabel,
      selectedRoomType,
      selectedRoomTierLabel,
      makkahHotel,
      madinahHotel,
      hotelsSummaryText: resolveHotelsSummaryText(stays),
      stays,
      inclusions: snapshot.hotels?.inclusions ?? null,
      flight:
        snapshot.packageMode === "land_only"
          ? null
          : snapshot.flight
            ? buildFlightFromSnapshot(snapshot, snapshot.flight)
            : null,
    }
  }

  const selectedRoomType = normalizeGroupRoomTier(input.selectedRoomType)
  const selectedRoomTierLabel = formatRoomTierLabel(selectedRoomType)

  const hotelsResult = input.groupPackage
    ? buildResolvedHotelsFromLegacyPackage(
        input.groupPackage,
        selectedOptionCode,
        input.customerPriceNotes,
        input.vendorSyncPayloads
      )
    : selectedOptionCode
      ? {
          makkahHotel: null,
          madinahHotel: null,
          selectedOptionLabel: null,
          matchedOption: false,
          resolutionTier: "unavailable" as const,
          snapshotUnavailable: true,
          snapshotUnavailableMessage: SNAPSHOT_UNAVAILABLE_MESSAGE,
        }
      : {
          makkahHotel: null,
          madinahHotel: null,
          selectedOptionLabel: null,
          matchedOption: false,
          resolutionTier: "unavailable" as const,
          snapshotUnavailable: false,
          snapshotUnavailableMessage: null,
        }

  const stays: ResolvedGroupHotelStay[] = []
  const madinahFirstLegacy =
    cleanTextOrNull(input.groupDeparture?.arrivalAirportCode)?.toUpperCase() ===
    "MED"
  if (madinahFirstLegacy) {
    if (hotelsResult.madinahHotel) {
      stays.push(hotelsResult.madinahHotel)
    }
    if (hotelsResult.makkahHotel) {
      stays.push(hotelsResult.makkahHotel)
    }
  } else {
    if (hotelsResult.makkahHotel) {
      stays.push(hotelsResult.makkahHotel)
    }
    if (hotelsResult.madinahHotel) {
      stays.push(hotelsResult.madinahHotel)
    }
  }

  return {
    resolutionTier: hotelsResult.resolutionTier,
    snapshotUnavailable: hotelsResult.snapshotUnavailable,
    snapshotUnavailableMessage: hotelsResult.snapshotUnavailableMessage,
    packageMode: input.groupPackage?.packageMode ?? null,
    citySequence: madinahFirstLegacy ? "madinah_makkah" : null,
    landOnly: null,
    selectedOptionCode,
    selectedOptionLabel: hotelsResult.selectedOptionLabel,
    selectedRoomType,
    selectedRoomTierLabel,
    makkahHotel: hotelsResult.makkahHotel,
    madinahHotel: hotelsResult.madinahHotel,
    hotelsSummaryText: resolveHotelsSummaryText(stays),
    stays,
    inclusions: null,
    flight: buildResolvedFlightItinerary(input),
  }
}

/**
 * Async companion that returns `Tier 0` (`inquiry_snapshot_json`) immediately without
 * querying live `vendor_sync_items`, and only falls back to querying published
 * `vendor_sync_items` for legacy pre-`0014` rows lacking both a snapshot and a Tier 1 match.
 */
export async function resolveGroupBookingItineraryWithSync(
  input: ResolveGroupBookingItineraryInput
): Promise<ResolvedGroupBookingItinerary> {
  // Tier 0 short-circuit: never touch live vendor_sync_items when an immutable snapshot exists
  if (parseInquirySnapshotJsonb(input.inquirySnapshotJson) !== null) {
    return resolveGroupBookingItinerary(input)
  }

  const initial = resolveGroupBookingItinerary(input)
  const packageId = cleanTextOrNull(input.groupPackage?.id)
  const optionCode = cleanTextOrNull(input.selectedHotelOptionCode)

  // Check if Tier 1 matched in multiHotelOptions or sync payloads were already passed
  const hasPreloadedSync =
    Array.isArray(input.vendorSyncPayloads) &&
    input.vendorSyncPayloads.length > 0
  const hasTier1Match =
    Boolean(packageId && optionCode) &&
    Boolean(
      input.groupPackage?.multiHotelOptions?.some((opt, idx) => {
        const lower = optionCode!.toLowerCase()
        return (
          opt.pkgCode.trim().toLowerCase() === lower ||
          opt.label.trim().toLowerCase() === lower ||
          buildMatrixOptionCode(packageId!, opt.pkgCode.trim()).toLowerCase() ===
            lower ||
          buildMatrixOptionCode(packageId!, `multi-${idx}`).toLowerCase() ===
            lower
        )
      })
    )

  if (!packageId || !optionCode || hasPreloadedSync || hasTier1Match) {
    return initial
  }

  try {
    const [{ db }, schema] = await Promise.all([
      import("@/db"),
      import("@/db/schema"),
    ])
    const syncRows = await db
      .select({ payloadJson: schema.vendorSyncItems.payloadJson })
      .from(schema.vendorSyncItems)
      .where(
        and(
          eq(schema.vendorSyncItems.publishedOptionId, packageId),
          eq(schema.vendorSyncItems.itemKind, "umrah_package"),
          eq(schema.vendorSyncItems.status, "published")
        )
      )

    if (syncRows.length === 0) {
      return initial
    }

    return resolveGroupBookingItinerary({
      ...input,
      vendorSyncPayloads: syncRows.map((row) => row.payloadJson),
    })
  } catch {
    return initial
  }
}
