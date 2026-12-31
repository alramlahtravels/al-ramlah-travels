import { cache } from "react"
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm"
import { db } from "@/db"
import * as schema from "@/db/schema"
import {
  parseFlightSegmentsJsonb,
  parseRoomOccupancyRulesJsonb,
  type FlightSegmentsJson,
} from "@/db/schema/jsonb-parsers"
import { createPublicCachedLoader } from "@/lib/cache/safe-unstable-cache"
import {
  buildFallbackGoogleMapsUrl,
  CANONICAL_VENDOR_NAME_SCRUB_RE,
  sanitizeGoogleMapsUrl,
} from "@/lib/domain/hotel-canonical"
import { loadSynthesizedVisaRates } from "@/lib/domain/v2-rate-helpers"
import { getCachedCompanyInfo } from "@/lib/seo/company-info-loader"
import { PUBLIC_CACHE_TAGS } from "@/lib/seo/cache-tags"
import {
  bucketUmrahDurationDays,
  getInactiveUmrahPackageRedirectBySlug,
  inferGatewayCitySlugFromPackage,
  isEphemeralDateHashPackageSlug,
  resolveEvergreenSpokeForExpiredPackage,
  resolveEvergreenSpokeWithMatrixCheck,
  selectCanonicalIndexablePackages,
  type CanonicalSitemapPackageEntry,
} from "@/lib/seo/package-redirects"
import {
  normalizeRouteSlug,
  resolveAnyPakistanGatewayCity,
  resolveUmrahGatewayCity,
} from "@/lib/seo/slugs"
import {
  formatHotelDisplayName,
  maskPublicVendorCode,
  resolveMatchedTicketOffer,
  type ResolvedTicketOfferMatch,
} from "@/lib/umrah/display-formatters"

export { resolveMatchedTicketOffer, type ResolvedTicketOfferMatch }
import {
  buildCanonicalTicketClusterMap,
  buildCanonicalTicketFlightKey,
  filterActiveStandbyMembers,
  getSupplierTierRank,
  type PublicFlightHotelStayLegDto,
  type RoomOccupancyRules,
} from "@/lib/umrah/vendor-winner-comparator"

export {
  bucketUmrahDurationDays,
  getCachedCompanyInfo,
  getInactiveUmrahPackageRedirectBySlug,
  isEphemeralDateHashPackageSlug,
  resolveEvergreenSpokeForExpiredPackage,
  resolveEvergreenSpokeWithMatrixCheck,
  selectCanonicalIndexablePackages,
  type CanonicalSitemapPackageEntry,
}

export function getTodayPktIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

function toHydratedDate(value: Date | string): Date {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? new Date(0) : value
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed
}

const SYNCED_VIA_PREFIX_RE = /^\s*synced\s+via\s+[^(]+(?:\(([^)]+)\))?.*$/i

/**
 * Strips legacy `"Synced via <Vendor>"` annotations and vendor brand words from public hotel location notes.
 */
export function sanitizePublicLocationNotes(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  const syncedMatch = SYNCED_VIA_PREFIX_RE.exec(trimmed)
  if (syncedMatch) {
    const road = syncedMatch[1]
      ?.replace(CANONICAL_VENDOR_NAME_SCRUB_RE, "")
      .replace(/\s{2,}/g, " ")
      .trim()
    return road ? road : null
  }

  if (/synced\s+via/i.test(trimmed)) {
    const parenMatch = /\(([^)]+)\)/.exec(trimmed)
    const road = parenMatch?.[1]
      ?.replace(CANONICAL_VENDOR_NAME_SCRUB_RE, "")
      .replace(/\s{2,}/g, " ")
      .trim()
    return road ? road : null
  }

  const cleaned = trimmed
    .replace(CANONICAL_VENDOR_NAME_SCRUB_RE, "")
    .replace(/\s{2,}/g, " ")
    .trim()
  return cleaned || null
}

const PUBLIC_HOTEL_SELECT = {
  id: schema.hotels.id,
  name: schema.hotels.name,
  city: schema.hotels.city,
  starRating: schema.hotels.starRating,
  distanceMeters: schema.hotels.distanceMeters,
  distanceLabel: schema.hotels.distanceLabel,
  accessType: schema.hotels.accessType,
  imageUrl: schema.hotels.imageUrl,
  galleryUrls: schema.hotels.galleryUrls,
  amenities: schema.hotels.amenities,
  allowsSharedRooms: schema.hotels.allowsSharedRooms,
  allowsPrivateRooms: schema.hotels.allowsPrivateRooms,
  availableRoomTypes: schema.hotels.availableRoomTypes,
  offersDining: schema.hotels.offersDining,
  availableMealPlans: schema.hotels.availableMealPlans,
  locationNotes: schema.hotels.locationNotes,
  isVerified: schema.hotels.isVerified,
  googleMapsUrl: schema.hotels.googleMapsUrl,
  latitude: schema.hotels.latitude,
  longitude: schema.hotels.longitude,
  isFeatured: schema.hotels.isFeatured,
  sortOrder: schema.hotels.sortOrder,
  updatedAt: schema.hotels.updatedAt,
}

const PUBLIC_AIRLINE_SELECT = {
  id: schema.airlines.id,
  name: schema.airlines.name,
  iataCode: schema.airlines.iataCode,
  logoUrl: schema.airlines.logoUrl,
  isDirectAvailable: schema.airlines.isDirectAvailable,
  isConnectingAvailable: schema.airlines.isConnectingAvailable,
}

const PUBLIC_DEPARTURE_CITY_SELECT = {
  id: schema.departureCities.id,
  cityName: schema.departureCities.cityName,
  airportCode: schema.departureCities.airportCode,
  airportName: schema.departureCities.airportName,
}

const PUBLIC_UMRAH_FLIGHT_GROUP_SELECT = {
  id: schema.umrahFlightGroups.id,
  batchCode: schema.umrahFlightGroups.batchCode,
  packageMode: schema.umrahFlightGroups.packageMode,
  departureCityId: schema.umrahFlightGroups.departureCityId,
  airlineId: schema.umrahFlightGroups.airlineId,
  departureDate: schema.umrahFlightGroups.departureDate,
  returnDate: schema.umrahFlightGroups.returnDate,
  durationDays: schema.umrahFlightGroups.durationDays,
  totalSeats: schema.umrahFlightGroups.totalSeats,
  bookedSeats: schema.umrahFlightGroups.bookedSeats,
  localUnconfirmedHolds: schema.umrahFlightGroups.localUnconfirmedHolds,
  status: schema.umrahFlightGroups.status,
  visibilityMode: schema.umrahFlightGroups.visibilityMode,
  outboundFlightNo: schema.umrahFlightGroups.outboundFlightNo,
  outboundDepTime: schema.umrahFlightGroups.outboundDepTime,
  outboundArrTime: schema.umrahFlightGroups.outboundArrTime,
  returnFlightNo: schema.umrahFlightGroups.returnFlightNo,
  returnDepTime: schema.umrahFlightGroups.returnDepTime,
  returnArrTime: schema.umrahFlightGroups.returnArrTime,
  baggageLabel: schema.umrahFlightGroups.baggageLabel,
  inFlightMealIncluded: schema.umrahFlightGroups.inFlightMealIncluded,
  arrivalAirportCode: schema.umrahFlightGroups.arrivalAirportCode,
  isDirect: schema.umrahFlightGroups.isDirect,
  stopsCount: schema.umrahFlightGroups.stopsCount,
  viaAirportCode: schema.umrahFlightGroups.viaAirportCode,
  segmentsJson: schema.umrahFlightGroups.segmentsJson,
  seatsPlus: schema.umrahFlightGroups.seatsPlus,
  updatedAt: schema.umrahFlightGroups.updatedAt,
}

const PUBLIC_UMRAH_OPTION_SELECT = {
  id: schema.umrahPackageOptions.id,
  flightGroupId: schema.umrahPackageOptions.flightGroupId,
  slug: schema.umrahPackageOptions.slug,
  optionCode: schema.umrahPackageOptions.optionCode,
  title: schema.umrahPackageOptions.title,
  tier: schema.umrahPackageOptions.tier,
  supplierId: schema.umrahPackageOptions.supplierId,
  totalMakkahNights: schema.umrahPackageOptions.totalMakkahNights,
  totalMadinahNights: schema.umrahPackageOptions.totalMadinahNights,
  hotelMealPlan: schema.umrahPackageOptions.hotelMealPlan,
  includesVisa: schema.umrahPackageOptions.includesVisa,
  includesTransport: schema.umrahPackageOptions.includesTransport,
  includesZiyarat: schema.umrahPackageOptions.includesZiyarat,
  giftedInclusions: schema.umrahPackageOptions.giftedInclusions,
  roomOccupancyRulesJson: schema.umrahPackageOptions.roomOccupancyRulesJson,
  isLeadOption: schema.umrahPackageOptions.isLeadOption,
  isFeatured: schema.umrahPackageOptions.isFeatured,
  isPublished: schema.umrahPackageOptions.isPublished,
  visibilityMode: schema.umrahPackageOptions.visibilityMode,
  sharingPkr: schema.umrahPackageOptions.sharingPkr,
  quintPkr: schema.umrahPackageOptions.quintPkr,
  quadPkr: schema.umrahPackageOptions.quadPkr,
  triplePkr: schema.umrahPackageOptions.triplePkr,
  doublePkr: schema.umrahPackageOptions.doublePkr,
  cwbPkr: schema.umrahPackageOptions.cwbPkr,
  infantPkr: schema.umrahPackageOptions.infantPkr,
  leadPricePkr: schema.umrahPackageOptions.leadPricePkr,
  updatedAt: schema.umrahPackageOptions.updatedAt,
}

const PUBLIC_UMRAH_STAY_LEG_SELECT = {
  packageOptionId: schema.umrahPackageStayLegs.packageOptionId,
  legOrder: schema.umrahPackageStayLegs.legOrder,
  city: schema.umrahPackageStayLegs.city,
  hotelId: schema.umrahPackageStayLegs.hotelId,
  hotelNameSnapshot: schema.umrahPackageStayLegs.hotelNameSnapshot,
  starsSnapshot: schema.umrahPackageStayLegs.starsSnapshot,
  distanceMetersSnapshot: schema.umrahPackageStayLegs.distanceMetersSnapshot,
  isShuttle: schema.umrahPackageStayLegs.isShuttle,
  propertyGuarantee: schema.umrahPackageStayLegs.propertyGuarantee,
  nights: schema.umrahPackageStayLegs.nights,
}

function mapUmrahOptionTierToPublicTier(
  tier: string
): PublicGroupPackageDto["tier"] {
  if (tier === "3_star" || tier === "bronze") return "bronze"
  if (tier === "4_star" || tier === "silver") return "silver"
  if (tier === "5_star" || tier === "gold") return "gold"
  if (tier === "vip_5star") return "vip_5star"
  return "economy"
}

function toSafeNonNegInt(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0
  }
  return Math.round(value)
}

function formatFlightScheduleSummary(fg: {
  outboundDepTime: string | null
  outboundArrTime: string | null
  returnDepTime: string | null
  returnArrTime: string | null
}): string | null {
  const outPart = [fg.outboundDepTime, fg.outboundArrTime]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join("–")
  const retPart = [fg.returnDepTime, fg.returnArrTime]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join("–")
  if (outPart && retPart) return `Out ${outPart} | Ret ${retPart}`
  if (outPart) return `Out ${outPart}`
  if (retPart) return `Ret ${retPart}`
  return null
}

function formatCompactHotelDistance(
  meters: number | null | undefined,
  isShuttle: boolean
): string {
  if (isShuttle) {
    return meters && meters > 0
      ? `${meters.toLocaleString()}m (Shuttle)`
      : "24/7 Shuttle"
  }
  if (typeof meters === "number" && Number.isFinite(meters) && meters > 0) {
    return `${meters.toLocaleString()} m`
  }
  return "Haram Access"
}

export interface PublicHotelDto {
  id: string
  name: string
  city: "makkah" | "madinah"
  starRating: number | null
  distanceMeters: number | null
  distanceLabel: string
  accessType: "walking" | "shuttle"
  imageUrl: string | null
  galleryUrls: string[]
  amenities: string[]
  allowsSharedRooms: boolean
  allowsPrivateRooms: boolean
  availableRoomTypes: Array<"double" | "triple" | "quad">
  offersDining: boolean
  availableMealPlans: Array<
    "room_only" | "breakfast" | "half_board" | "full_board"
  >
  mealsAvailable: boolean
  locationNotes: string | null
  isVerified: boolean
  googleMapsUrl: string
  latitude: number | null
  longitude: number | null
  isFeatured: boolean
  sortOrder: number
  updatedAt: Date
}

interface PublicHotelRow {
  id: string
  name: string
  city: "makkah" | "madinah"
  starRating: number | null
  distanceMeters: number | null
  distanceLabel: string
  accessType: "walking" | "shuttle"
  imageUrl: string | null
  galleryUrls: string[]
  amenities: string[]
  allowsSharedRooms: boolean
  allowsPrivateRooms: boolean
  availableRoomTypes: Array<"double" | "triple" | "quad">
  offersDining: boolean
  availableMealPlans: Array<
    "room_only" | "breakfast" | "half_board" | "full_board"
  >
  locationNotes: string | null
  isVerified: boolean
  googleMapsUrl: string | null
  latitude: number | null
  longitude: number | null
  isFeatured: boolean
  sortOrder: number
  updatedAt: Date | string
}

function toPublicHotelDto(row: PublicHotelRow): PublicHotelDto {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    starRating: row.starRating ?? null,
    distanceMeters: row.distanceMeters ?? null,
    distanceLabel: row.distanceLabel,
    accessType: row.accessType,
    imageUrl: row.imageUrl,
    galleryUrls: Array.isArray(row.galleryUrls) ? row.galleryUrls : [],
    amenities: Array.isArray(row.amenities) ? row.amenities : [],
    allowsSharedRooms: row.allowsSharedRooms,
    allowsPrivateRooms: row.allowsPrivateRooms,
    availableRoomTypes: Array.isArray(row.availableRoomTypes)
      ? row.availableRoomTypes
      : ["double", "triple", "quad"],
    offersDining: row.offersDining,
    availableMealPlans: Array.isArray(row.availableMealPlans)
      ? row.availableMealPlans
      : ["room_only", "breakfast", "half_board", "full_board"],
    mealsAvailable: row.offersDining,
    locationNotes: sanitizePublicLocationNotes(row.locationNotes),
    isVerified: Boolean(row.isVerified),
    googleMapsUrl:
      sanitizeGoogleMapsUrl(row.googleMapsUrl) ??
      buildFallbackGoogleMapsUrl(row.name, row.city),
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    isFeatured: row.isFeatured,
    sortOrder: row.sortOrder,
    updatedAt: toHydratedDate(row.updatedAt),
  }
}

export interface PublicAirlineDto {
  id: string
  name: string
  iataCode: string
  logoUrl: string | null
  isDirectAvailable: boolean
  isConnectingAvailable: boolean
}

export interface PublicDepartureCityDto {
  id: string
  cityName: string
  name: string
  airportCode: string
  airportName: string
}

interface PublicDepartureCityRow {
  id: string
  cityName: string
  airportCode: string
  airportName: string
}

export interface PublicGroupDepartureDto {
  id: string
  packageId: string
  batchCode: string
  departureCityId: string
  departureCity: PublicDepartureCityDto | null
  departureDate: string
  returnDate: string
  totalSeats: number
  bookedSeats: number
  seatsRemaining: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  quintPriceOverridePkr: number | null
  quadPriceOverridePkr: number | null
  triplePriceOverridePkr: number | null
  doublePriceOverridePkr: number | null
  sharingPriceOverridePkr: number | null
  outboundFlightNumber: string | null
  returnFlightNumber: string | null
  flightScheduleSummary: string | null
  routingNote: string | null
  baggageAllowance: string | null
  arrivalAirportCode?: string | null
  isDirect?: boolean
  stopsCount?: number
  viaAirportCode?: string | null
  segments?: FlightSegmentsJson | null
  seatsPlus?: boolean
  updatedAt: Date
}

export interface PublicMultiHotelOptionDto {
  pkgCode: string
  label: string
  makkahHotelName: string
  makkahDistance: string
  makkahShuttle?: boolean
  makkahOrSimilar?: boolean
  makkahNights?: number
  madinahHotelName: string
  madinahDistance: string
  madinahShuttle?: boolean
  madinahOrSimilar?: boolean
  madinahNights?: number
  stays?: PublicFlightHotelStayLegDto[]
  sharingPricePkr: number
  quintPricePkr: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  childWithoutBedPricePkr?: number
  infantPricePkr?: number
}

export interface PublicGroupPackageDto {
  id: string
  slug: string
  title: string
  tier: "vip_5star" | "gold" | "silver" | "bronze" | "economy"
  packageMode: "with_flight" | "land_only"
  durationDays: number
  makkahNights: number
  madinahNights: number
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  sharingPricePkr: number
  quintPricePkr: number
  childWithoutBedPricePkr: number
  infantPricePkr: number
  makkahHotelNameSnapshot: string | null
  makkahDistanceMeters: number | null
  makkahStars: number | null
  makkahIsShuttle: boolean
  makkahOrSimilar: boolean
  madinahHotelNameSnapshot: string | null
  madinahDistanceMeters: number | null
  madinahStars: number | null
  madinahIsShuttle: boolean
  madinahOrSimilar: boolean
  stayLegsJson: PublicFlightHotelStayLegDto[]
  hotelMealPlan?: "room_only" | "breakfast" | "half_board" | "full_board"
  inFlightMealIncluded: boolean | null
  roomOccupancyRulesJson: RoomOccupancyRules
  giftedInclusions: string[]
  multiHotelOptions: PublicMultiHotelOptionDto[]
  highlights: string[]
  isFeatured: boolean
  isActive: boolean
  sortOrder: number
  updatedAt: Date
  airline: PublicAirlineDto | null
  makkahHotel: PublicHotelDto | null
  madinahHotel: PublicHotelDto | null
  departures: PublicGroupDepartureDto[]
}

interface PublicV2FlightGroupRow {
  id: string
  batchCode: string
  packageMode: "with_flight" | "land_only"
  departureCityId: string | null
  airlineId: string | null
  departureDate: string | null
  returnDate: string | null
  durationDays: number | null
  totalSeats: number
  bookedSeats: number
  localUnconfirmedHolds: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  visibilityMode: "live" | "backup_standby"
  outboundFlightNo: string | null
  outboundDepTime: string | null
  outboundArrTime: string | null
  returnFlightNo: string | null
  returnDepTime: string | null
  returnArrTime: string | null
  baggageLabel: string | null
  inFlightMealIncluded: boolean | null
  arrivalAirportCode: string | null
  isDirect: boolean
  stopsCount: number
  viaAirportCode: string | null
  segmentsJson: FlightSegmentsJson | null
  seatsPlus: boolean
  updatedAt: Date | string
}

interface PublicV2OptionRow {
  id: string
  flightGroupId: string
  slug: string
  optionCode: string
  title: string
  tier: string
  supplierId: string
  totalMakkahNights: number
  totalMadinahNights: number
  hotelMealPlan: "room_only" | "breakfast" | "half_board" | "full_board"
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  giftedInclusions: string[]
  roomOccupancyRulesJson: unknown
  isLeadOption: boolean
  isFeatured: boolean
  isPublished: boolean
  visibilityMode: "live" | "backup_standby"
  sharingPkr: number | null
  quintPkr: number | null
  quadPkr: number | null
  triplePkr: number | null
  doublePkr: number | null
  cwbPkr: number | null
  infantPkr: number | null
  leadPricePkr: number | null
  updatedAt: Date | string
}

interface PublicV2StayLegRow {
  packageOptionId: string
  legOrder: number
  city: "makkah" | "madinah"
  hotelId: string | null
  hotelNameSnapshot: string
  starsSnapshot: number | null
  distanceMetersSnapshot: number | null
  isShuttle: boolean
  propertyGuarantee: "exact" | "or_similar_pool"
  nights: number
}

interface RawGroupPackagesBundle {
  optionRows: PublicV2OptionRow[]
  fgRows: PublicV2FlightGroupRow[]
  stayLegRows: PublicV2StayLegRow[]
  airlineRows: PublicAirlineDto[]
  cityRows: PublicDepartureCityRow[]
  hotelRows: PublicHotelRow[]
}

const STAY_LEG_QUERY_CHUNK_SIZE = 400

async function fetchStayLegsChunked(
  optionIds: readonly string[]
): Promise<PublicV2StayLegRow[]> {
  if (optionIds.length === 0) return []
  const uniqueIds = Array.from(new Set(optionIds))
  const results: PublicV2StayLegRow[] = []
  for (let i = 0; i < uniqueIds.length; i += STAY_LEG_QUERY_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + STAY_LEG_QUERY_CHUNK_SIZE)
    const rows = await db
      .select(PUBLIC_UMRAH_STAY_LEG_SELECT)
      .from(schema.umrahPackageStayLegs)
      .where(inArray(schema.umrahPackageStayLegs.packageOptionId, chunk))
      .orderBy(asc(schema.umrahPackageStayLegs.legOrder))
    results.push(...rows)
  }
  return results
}

async function getInactiveSupplierIdSet(
  supplierIds: readonly (string | null | undefined)[]
): Promise<Set<string>> {
  const unique = Array.from(
    new Set(
      supplierIds.filter(
        (id): id is string => typeof id === "string" && id.length > 0
      )
    )
  )
  if (unique.length === 0) return new Set()
  const rows = await db
    .select({
      id: schema.suppliers.id,
      isActive: schema.suppliers.isActive,
    })
    .from(schema.suppliers)
    .where(inArray(schema.suppliers.id, unique))
  const inactive = new Set<string>()
  for (const row of rows) {
    if (row.isActive === false) {
      inactive.add(row.id)
    }
  }
  return inactive
}

async function fetchGroupPackagesRaw(): Promise<RawGroupPackagesBundle> {
  const todayPktIso = getTodayPktIso()

  const [fgRows, rawOptionRows, airlineRows, cityRows] = await Promise.all([
    db
      .select(PUBLIC_UMRAH_FLIGHT_GROUP_SELECT)
      .from(schema.umrahFlightGroups)
      .where(
        and(
          isNull(schema.umrahFlightGroups.archivedAt),
          ne(schema.umrahFlightGroups.status, "closed"),
          or(
            eq(schema.umrahFlightGroups.packageMode, "land_only"),
            gte(schema.umrahFlightGroups.departureDate, todayPktIso)
          )
        )
      )
      .orderBy(asc(schema.umrahFlightGroups.departureDate)),
    db
      .select(PUBLIC_UMRAH_OPTION_SELECT)
      .from(schema.umrahPackageOptions)
      .where(
        and(
          eq(schema.umrahPackageOptions.isPublished, true),
          isNull(schema.umrahPackageOptions.archivedAt)
        )
      )
      .orderBy(
        desc(schema.umrahPackageOptions.isFeatured),
        desc(schema.umrahPackageOptions.isLeadOption),
        asc(schema.umrahPackageOptions.leadPricePkr),
        asc(schema.umrahPackageOptions.slug)
      ),
    db.select(PUBLIC_AIRLINE_SELECT).from(schema.airlines),
    db.select(PUBLIC_DEPARTURE_CITY_SELECT).from(schema.departureCities),
  ])

  const fgIdSet = new Set(fgRows.map((fg) => fg.id))
  const inactiveSupplierIds = await getInactiveSupplierIdSet(
    rawOptionRows.map((p) => p.supplierId)
  )
  const optionRows = rawOptionRows.filter(
    (opt) =>
      fgIdSet.has(opt.flightGroupId) &&
      (!opt.supplierId || !inactiveSupplierIds.has(opt.supplierId))
  )

  if (optionRows.length === 0) {
    return {
      optionRows: [],
      fgRows: [],
      stayLegRows: [],
      airlineRows: [],
      cityRows: [],
      hotelRows: [],
    }
  }

  const stayLegRows = await fetchStayLegsChunked(
    optionRows.map((opt) => opt.id)
  )
  const hotelIds = Array.from(
    new Set(
      stayLegRows
        .map((leg) => leg.hotelId)
        .filter((id): id is string => Boolean(id))
    )
  )

  const hotelRows: PublicHotelRow[] = []
  for (let i = 0; i < hotelIds.length; i += STAY_LEG_QUERY_CHUNK_SIZE) {
    const chunk = hotelIds.slice(i, i + STAY_LEG_QUERY_CHUNK_SIZE)
    const rows = await db
      .select(PUBLIC_HOTEL_SELECT)
      .from(schema.hotels)
      .where(inArray(schema.hotels.id, chunk))
    hotelRows.push(...rows)
  }

  return { optionRows, fgRows, stayLegRows, airlineRows, cityRows, hotelRows }
}

function projectV2StayLegs(
  rows: readonly PublicV2StayLegRow[]
): PublicFlightHotelStayLegDto[] {
  if (rows.length === 0) return []
  return [...rows]
    .sort((a, b) => a.legOrder - b.legOrder)
    .map((leg, idx) => ({
      leg: idx + 1,
      city: leg.city,
      hotelName: leg.hotelNameSnapshot
        .replace(CANONICAL_VENDOR_NAME_SCRUB_RE, "")
        .trim(),
      stars: leg.starsSnapshot ?? null,
      distanceMeters: leg.distanceMetersSnapshot ?? null,
      isShuttle: leg.isShuttle === true,
      orSimilar: leg.propertyGuarantee === "or_similar_pool",
      nights: leg.nights,
    }))
    .filter((leg) => leg.hotelName.length > 0)
}

function buildMultiHotelOptionFromSibling(
  sibling: PublicV2OptionRow,
  siblingLegs: readonly PublicV2StayLegRow[]
): PublicMultiHotelOptionDto {
  const ordered = [...siblingLegs].sort((a, b) => a.legOrder - b.legOrder)
  const makkahLeg = ordered.find((l) => l.city === "makkah") ?? null
  const madinahLeg = ordered.find((l) => l.city === "madinah") ?? null
  const projectedLegs = projectV2StayLegs(ordered)
  return {
    pkgCode: maskPublicVendorCode(sibling.optionCode),
    label: sibling.title,
    makkahHotelName:
      makkahLeg?.hotelNameSnapshot
        .replace(CANONICAL_VENDOR_NAME_SCRUB_RE, "")
        .trim() ?? "",
    makkahDistance: makkahLeg
      ? formatCompactHotelDistance(
          makkahLeg.distanceMetersSnapshot,
          makkahLeg.isShuttle
        )
      : "",
    ...(makkahLeg ? { makkahShuttle: makkahLeg.isShuttle } : {}),
    ...(makkahLeg
      ? { makkahOrSimilar: makkahLeg.propertyGuarantee === "or_similar_pool" }
      : {}),
    makkahNights: sibling.totalMakkahNights,
    madinahHotelName:
      madinahLeg?.hotelNameSnapshot
        .replace(CANONICAL_VENDOR_NAME_SCRUB_RE, "")
        .trim() ?? "",
    madinahDistance: madinahLeg
      ? formatCompactHotelDistance(
          madinahLeg.distanceMetersSnapshot,
          madinahLeg.isShuttle
        )
      : "",
    ...(madinahLeg ? { madinahShuttle: madinahLeg.isShuttle } : {}),
    ...(madinahLeg
      ? {
          madinahOrSimilar:
            madinahLeg.propertyGuarantee === "or_similar_pool",
        }
      : {}),
    madinahNights: sibling.totalMadinahNights,
    ...(projectedLegs.length > 0 ? { stays: projectedLegs } : {}),
    sharingPricePkr: toSafeNonNegInt(sibling.sharingPkr),
    quintPricePkr: toSafeNonNegInt(sibling.quintPkr),
    quadPricePkr: toSafeNonNegInt(sibling.quadPkr),
    triplePricePkr: toSafeNonNegInt(sibling.triplePkr),
    doublePricePkr: toSafeNonNegInt(sibling.doublePkr),
    childWithoutBedPricePkr: toSafeNonNegInt(sibling.cwbPkr),
    infantPricePkr: toSafeNonNegInt(sibling.infantPkr),
  }
}

function projectFlightGroupDepartureDto(
  optionId: string,
  fg: PublicV2FlightGroupRow,
  city: PublicDepartureCityRow | null
): PublicGroupDepartureDto | null {
  if (!fg.departureDate) {
    return null
  }
  const seatsRemaining =
    fg.status === "sold_out" || fg.status === "closed"
      ? 0
      : Math.max(0, fg.totalSeats - fg.bookedSeats - fg.localUnconfirmedHolds)
  return {
    id: fg.id,
    packageId: optionId,
    batchCode: maskPublicVendorCode(fg.batchCode),
    departureCityId: fg.departureCityId ?? "",
    departureCity: city
      ? {
          id: city.id,
          cityName: city.cityName,
          name: city.cityName,
          airportCode: city.airportCode,
          airportName: city.airportName,
        }
      : null,
    departureDate: fg.departureDate,
    returnDate: fg.returnDate ?? fg.departureDate,
    totalSeats: fg.totalSeats,
    bookedSeats: fg.bookedSeats,
    seatsRemaining,
    status: fg.status,
    quintPriceOverridePkr: null,
    quadPriceOverridePkr: null,
    triplePriceOverridePkr: null,
    doublePriceOverridePkr: null,
    sharingPriceOverridePkr: null,
    outboundFlightNumber: fg.outboundFlightNo,
    returnFlightNumber: fg.returnFlightNo,
    flightScheduleSummary: formatFlightScheduleSummary(fg),
    routingNote:
      fg.packageMode === "land_only" ? "Land-Only Ground" : null,
    baggageAllowance: fg.baggageLabel,
    arrivalAirportCode: fg.arrivalAirportCode?.trim().toUpperCase() || "JED",
    isDirect:
      typeof fg.isDirect === "boolean" ? fg.isDirect : (fg.stopsCount ?? 0) === 0,
    stopsCount:
      typeof fg.stopsCount === "number" && fg.stopsCount > 0
        ? Math.floor(fg.stopsCount)
        : 0,
    viaAirportCode: fg.viaAirportCode?.trim().toUpperCase() || null,
    segments: parseFlightSegmentsJsonb(fg.segmentsJson),
    seatsPlus: fg.seatsPlus === true,
    updatedAt: toHydratedDate(fg.updatedAt),
  }
}

function toPublicGroupPackageDto(
  opt: PublicV2OptionRow,
  fg: PublicV2FlightGroupRow,
  stayLegs: readonly PublicV2StayLegRow[],
  airline: PublicAirlineDto | null,
  city: PublicDepartureCityRow | null,
  hotelMap: ReadonlyMap<string, PublicHotelRow>,
  multiHotelOptions: PublicMultiHotelOptionDto[]
): PublicGroupPackageDto {
  const orderedLegs = [...stayLegs].sort((a, b) => a.legOrder - b.legOrder)
  const makkahLeg = orderedLegs.find((l) => l.city === "makkah") ?? null
  const madinahLeg = orderedLegs.find((l) => l.city === "madinah") ?? null
  const makkahHotelRow = makkahLeg?.hotelId
    ? (hotelMap.get(makkahLeg.hotelId) ?? null)
    : null
  const madinahHotelRow = madinahLeg?.hotelId
    ? (hotelMap.get(madinahLeg.hotelId) ?? null)
    : null
  const projectedDeparture = projectFlightGroupDepartureDto(opt.id, fg, city)
  const totalNights = opt.totalMakkahNights + opt.totalMadinahNights
  const durationDays =
    fg.durationDays && fg.durationDays > 0
      ? fg.durationDays
      : Math.max(1, totalNights > 0 ? totalNights + 1 : 1)
  const optUpdated = toHydratedDate(opt.updatedAt)
  const fgUpdated = toHydratedDate(fg.updatedAt)

  return {
    id: opt.id,
    slug: opt.slug,
    title: opt.title,
    tier: mapUmrahOptionTierToPublicTier(opt.tier),
    packageMode: fg.packageMode,
    durationDays,
    makkahNights: opt.totalMakkahNights,
    madinahNights: opt.totalMadinahNights,
    includesVisa: opt.includesVisa,
    includesTransport: opt.includesTransport,
    includesZiyarat: opt.includesZiyarat,
    quadPricePkr: toSafeNonNegInt(opt.quadPkr),
    triplePricePkr: toSafeNonNegInt(opt.triplePkr),
    doublePricePkr: toSafeNonNegInt(opt.doublePkr),
    sharingPricePkr: toSafeNonNegInt(opt.sharingPkr),
    quintPricePkr: toSafeNonNegInt(opt.quintPkr),
    childWithoutBedPricePkr: toSafeNonNegInt(opt.cwbPkr),
    infantPricePkr: toSafeNonNegInt(opt.infantPkr),
    makkahHotelNameSnapshot: makkahLeg?.hotelNameSnapshot ?? null,
    makkahDistanceMeters: makkahLeg?.distanceMetersSnapshot ?? null,
    makkahStars: makkahLeg?.starsSnapshot ?? null,
    makkahIsShuttle: makkahLeg?.isShuttle ?? false,
    makkahOrSimilar: makkahLeg?.propertyGuarantee === "or_similar_pool",
    madinahHotelNameSnapshot: madinahLeg?.hotelNameSnapshot ?? null,
    madinahDistanceMeters: madinahLeg?.distanceMetersSnapshot ?? null,
    madinahStars: madinahLeg?.starsSnapshot ?? null,
    madinahIsShuttle: madinahLeg?.isShuttle ?? false,
    madinahOrSimilar: madinahLeg?.propertyGuarantee === "or_similar_pool",
    stayLegsJson: projectV2StayLegs(orderedLegs),
    hotelMealPlan:
      opt.hotelMealPlan === "breakfast" ||
      opt.hotelMealPlan === "half_board" ||
      opt.hotelMealPlan === "full_board"
        ? opt.hotelMealPlan
        : "room_only",
    inFlightMealIncluded:
      typeof fg.inFlightMealIncluded === "boolean"
        ? fg.inFlightMealIncluded
        : null,
    roomOccupancyRulesJson: parseRoomOccupancyRulesJsonb(
      opt.roomOccupancyRulesJson
    ),
    giftedInclusions: Array.isArray(opt.giftedInclusions)
      ? opt.giftedInclusions
      : [],
    multiHotelOptions,
    highlights: [],
    isFeatured: opt.isFeatured,
    isActive: opt.isPublished,
    sortOrder: opt.isLeadOption ? 0 : 1,
    updatedAt: optUpdated.getTime() >= fgUpdated.getTime() ? optUpdated : fgUpdated,
    airline: airline
      ? {
          id: airline.id,
          name: airline.name,
          iataCode: airline.iataCode,
          logoUrl: airline.logoUrl,
          isDirectAvailable: airline.isDirectAvailable,
          isConnectingAvailable: airline.isConnectingAvailable,
        }
      : null,
    makkahHotel: makkahHotelRow ? toPublicHotelDto(makkahHotelRow) : null,
    madinahHotel: madinahHotelRow ? toPublicHotelDto(madinahHotelRow) : null,
    departures: projectedDeparture ? [projectedDeparture] : [],
  }
}

function assemblePublicGroupPackages(
  raw: RawGroupPackagesBundle,
  includeMultiHotelOptions: boolean
): PublicGroupPackageDto[] {
  if (raw.optionRows.length === 0) {
    return []
  }

  const fgMap = new Map(raw.fgRows.map((fg) => [fg.id, fg]))
  const airlineMap = new Map(raw.airlineRows.map((a) => [a.id, a]))
  const cityMap = new Map(raw.cityRows.map((c) => [c.id, c]))
  const hotelMap = new Map(raw.hotelRows.map((h) => [h.id, h]))

  const legsByOptId = new Map<string, PublicV2StayLegRow[]>()
  for (const leg of raw.stayLegRows) {
    const list = legsByOptId.get(leg.packageOptionId) ?? []
    list.push(leg)
    legsByOptId.set(leg.packageOptionId, list)
  }

  const optionsByFgId = new Map<string, PublicV2OptionRow[]>()
  if (includeMultiHotelOptions) {
    for (const opt of raw.optionRows) {
      const list = optionsByFgId.get(opt.flightGroupId) ?? []
      list.push(opt)
      optionsByFgId.set(opt.flightGroupId, list)
    }
  }

  const result: PublicGroupPackageDto[] = []
  for (const opt of raw.optionRows) {
    const fg = fgMap.get(opt.flightGroupId)
    if (!fg) continue
    const multiHotelOptions = includeMultiHotelOptions
      ? (optionsByFgId.get(opt.flightGroupId) ?? [])
          .filter((sib) => sib.id !== opt.id)
          .slice(0, 200)
          .map((sib) =>
            buildMultiHotelOptionFromSibling(
              sib,
              legsByOptId.get(sib.id) ?? []
            )
          )
      : []

    result.push(
      toPublicGroupPackageDto(
        opt,
        fg,
        legsByOptId.get(opt.id) ?? [],
        fg.airlineId ? (airlineMap.get(fg.airlineId) ?? null) : null,
        fg.departureCityId ? (cityMap.get(fg.departureCityId) ?? null) : null,
        hotelMap,
        multiHotelOptions
      )
    )
  }

  return result
}

/**
 * 1. Request-deduped loader for all active Umrah group packages (`with_flight` & `land_only`, wholesale net & SAR stripped).
 * Reads exclusively from normalized V2 `umrah_flight_groups`, `umrah_package_options`, and `umrah_package_stay_legs`.
 */
export const getPublicGroupPackages = cache(
  async (): Promise<PublicGroupPackageDto[]> => {
    try {
      const raw = await fetchGroupPackagesRaw()
      return assemblePublicGroupPackages(raw, true)
    } catch {
      return []
    }
  }
)

const loadPublicGroupPackagesSummaryCached = createPublicCachedLoader(
  async (): Promise<RawGroupPackagesBundle> => fetchGroupPackagesRaw(),
  ["public-group-packages-summary-v2"],
  {
    revalidate: 1800,
    tags: [PUBLIC_CACHE_TAGS.packages],
  }
)

/**
 * Cross-request cached summary loader for all active Umrah packages (`multiHotelOptions: []`),
 * keeping Next.js Data Cache entries well below 2 MB.
 */
export const getPublicGroupPackagesSummary = cache(
  async (): Promise<PublicGroupPackageDto[]> => {
    try {
      const raw = await loadPublicGroupPackagesSummaryCached()
      return assemblePublicGroupPackages(raw, false)
    } catch {
      try {
        const raw = await fetchGroupPackagesRaw()
        return assemblePublicGroupPackages(raw, false)
      } catch {
        return []
      }
    }
  }
)

const loadPublicGroupPackageSlugsCached = createPublicCachedLoader(
  async (safeLimit: number): Promise<Array<{ slug: string }>> => {
    const rows = await db
      .select({
        slug: schema.umrahPackageOptions.slug,
        supplierId: schema.umrahPackageOptions.supplierId,
      })
      .from(schema.umrahPackageOptions)
      .innerJoin(
        schema.umrahFlightGroups,
        eq(
          schema.umrahPackageOptions.flightGroupId,
          schema.umrahFlightGroups.id
        )
      )
      .where(
        and(
          eq(schema.umrahPackageOptions.isPublished, true),
          isNull(schema.umrahPackageOptions.archivedAt),
          isNull(schema.umrahFlightGroups.archivedAt)
        )
      )
      .orderBy(
        desc(schema.umrahPackageOptions.isFeatured),
        desc(schema.umrahPackageOptions.isLeadOption),
        asc(schema.umrahPackageOptions.leadPricePkr),
        asc(schema.umrahPackageOptions.slug)
      )
      .limit(safeLimit)
    const inactiveSupplierIds = await getInactiveSupplierIdSet(
      rows.map((r) => r.supplierId)
    )
    return rows
      .filter(
        (r) =>
          r.slug.trim().length > 0 &&
          (!r.supplierId || !inactiveSupplierIds.has(r.supplierId))
      )
      .map((r) => ({ slug: r.slug }))
  },
  ["public-group-package-slugs-v2"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.packages],
  }
)

/**
 * Lightweight cached loader returning active group package slugs for static params / pre-rendering.
 */
export const getPublicGroupPackageSlugs = cache(
  async (limit = 16): Promise<Array<{ slug: string }>> => {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)))
    try {
      return await loadPublicGroupPackageSlugsCached(safeLimit)
    } catch {
      return []
    }
  }
)

async function fetchPublicGroupPackageBySlugRaw(cleanSlug: string): Promise<{
  opt: PublicV2OptionRow
  fg: PublicV2FlightGroupRow
  stayLegRows: PublicV2StayLegRow[]
  siblingOptions: PublicV2OptionRow[]
  siblingStayLegRows: PublicV2StayLegRow[]
  airline: PublicAirlineDto | null
  city: PublicDepartureCityRow | null
  hotelRows: PublicHotelRow[]
} | null> {
  const todayPktIso = getTodayPktIso()
  const [optRow] = await db
    .select(PUBLIC_UMRAH_OPTION_SELECT)
    .from(schema.umrahPackageOptions)
    .where(
      and(
        eq(schema.umrahPackageOptions.slug, cleanSlug),
        eq(schema.umrahPackageOptions.isPublished, true),
        isNull(schema.umrahPackageOptions.archivedAt)
      )
    )
    .limit(1)

  if (!optRow) {
    return null
  }

  if (optRow.supplierId) {
    const inactiveSupplierIds = await getInactiveSupplierIdSet([
      optRow.supplierId,
    ])
    if (inactiveSupplierIds.has(optRow.supplierId)) {
      return null
    }
  }

  const [fgRows, siblingOptions] = await Promise.all([
    db
      .select(PUBLIC_UMRAH_FLIGHT_GROUP_SELECT)
      .from(schema.umrahFlightGroups)
      .where(
        and(
          eq(schema.umrahFlightGroups.id, optRow.flightGroupId),
          isNull(schema.umrahFlightGroups.archivedAt)
        )
      )
      .limit(1),
    db
      .select(PUBLIC_UMRAH_OPTION_SELECT)
      .from(schema.umrahPackageOptions)
      .where(
        and(
          eq(schema.umrahPackageOptions.flightGroupId, optRow.flightGroupId),
          eq(schema.umrahPackageOptions.isPublished, true),
          isNull(schema.umrahPackageOptions.archivedAt),
          ne(schema.umrahPackageOptions.id, optRow.id)
        )
      )
      .orderBy(
        desc(schema.umrahPackageOptions.isLeadOption),
        asc(schema.umrahPackageOptions.leadPricePkr),
        asc(schema.umrahPackageOptions.slug)
      )
      .limit(200),
  ])

  const fg = fgRows[0]
  if (!fg) {
    return null
  }

  const allOptIds = [optRow.id, ...siblingOptions.map((s) => s.id)]
  const [allStayLegs, airlineRows, cityRows] = await Promise.all([
    fetchStayLegsChunked(allOptIds),
    fg.airlineId
      ? db
          .select(PUBLIC_AIRLINE_SELECT)
          .from(schema.airlines)
          .where(eq(schema.airlines.id, fg.airlineId))
          .limit(1)
      : Promise.resolve([]),
    fg.departureCityId
      ? db
          .select(PUBLIC_DEPARTURE_CITY_SELECT)
          .from(schema.departureCities)
          .where(eq(schema.departureCities.id, fg.departureCityId))
          .limit(1)
      : Promise.resolve([]),
  ])

  const stayLegRows = allStayLegs.filter(
    (leg) => leg.packageOptionId === optRow.id
  )
  const siblingStayLegRows = allStayLegs.filter(
    (leg) => leg.packageOptionId !== optRow.id
  )
  const hotelIds = Array.from(
    new Set(
      stayLegRows
        .map((leg) => leg.hotelId)
        .filter((id): id is string => Boolean(id))
    )
  )
  const hotelRows =
    hotelIds.length > 0
      ? await db
          .select(PUBLIC_HOTEL_SELECT)
          .from(schema.hotels)
          .where(inArray(schema.hotels.id, hotelIds))
      : []

  const fgIsExpiredOrClosed =
    fg.status === "closed" ||
    (fg.packageMode !== "land_only" &&
      fg.departureDate !== null &&
      fg.departureDate < todayPktIso)

  if (fgIsExpiredOrClosed) {
    return null
  }

  return {
    opt: optRow,
    fg,
    stayLegRows,
    siblingOptions,
    siblingStayLegRows,
    airline: airlineRows[0] ?? null,
    city: cityRows[0] ?? null,
    hotelRows,
  }
}

const loadPublicGroupPackageBySlugCached = createPublicCachedLoader(
  fetchPublicGroupPackageBySlugRaw,
  ["public-group-package-by-slug-v2"],
  {
    revalidate: 1800,
    tags: [PUBLIC_CACHE_TAGS.packages],
  }
)

/**
 * 2. Cached loader for a single active Umrah group package by URL `slug` (wholesale net & SAR stripped).
 * Includes upcoming non-closed flight group departure and sibling hotel options.
 */
export const getPublicGroupPackageBySlug = cache(
  async (slug: string): Promise<PublicGroupPackageDto | null> => {
    const cleanSlug = (slug || "").trim().toLowerCase()
    if (!cleanSlug) return null
    try {
      const raw = await loadPublicGroupPackageBySlugCached(cleanSlug)
      if (!raw) return null
      const hotelMap = new Map(raw.hotelRows.map((h) => [h.id, h]))
      const sibLegsByOptId = new Map<string, PublicV2StayLegRow[]>()
      for (const leg of raw.siblingStayLegRows) {
        const list = sibLegsByOptId.get(leg.packageOptionId) ?? []
        list.push(leg)
        sibLegsByOptId.set(leg.packageOptionId, list)
      }
      const multiHotelOptions = raw.siblingOptions.map((sib) =>
        buildMultiHotelOptionFromSibling(
          sib,
          sibLegsByOptId.get(sib.id) ?? []
        )
      )
      return toPublicGroupPackageDto(
        raw.opt,
        raw.fg,
        raw.stayLegRows,
        raw.airline,
        raw.city,
        hotelMap,
        multiHotelOptions
      )
    } catch {
      return null
    }
  }
)

/**
 * 3. Cached loader for active Umrah group packages filtered to a gateway city (`lahore`/`LHE`, `karachi`/`KHI`, `islamabad`/`ISB`).
 */
export const getPublicGroupPackagesByCity = cache(
  async (citySlugOrCode: string): Promise<PublicGroupPackageDto[]> => {
    const gateway =
      resolveAnyPakistanGatewayCity(citySlugOrCode) ??
      resolveUmrahGatewayCity(citySlugOrCode)
    const targetCode = (
      gateway?.airportCode ?? citySlugOrCode.trim().toUpperCase()
    ).trim()
    if (!targetCode) return []

    const allPackages = await getPublicGroupPackages()
    return allPackages
      .map((pkg) => ({
        ...pkg,
        departures: pkg.departures.filter(
          (dep) => dep.departureCity?.airportCode.toUpperCase() === targetCode
        ),
      }))
      .filter((pkg) => pkg.departures.length > 0)
  }
)

export interface PublicHajjPackageDto {
  id: string
  slug: string
  title: string
  seasonYear: number
  maktabTier: string
  durationDays: number
  makkahHotelName: string
  makkahDistanceLabel: string
  madinahHotelName: string
  madinahDistanceLabel: string
  aziziyahStayNotes: string | null
  indicativeSharingPkr: number
  indicativeQuadPkr: number | null
  indicativeTriplePkr: number | null
  indicativeDoublePkr: number | null
  isIndicative: boolean
  regulatoryDisclaimer: string
  highlights: string[]
  isFeatured: boolean
  sortOrder: number
  updatedAt: Date
}

const loadPublicHajjPackagesCached = createPublicCachedLoader(
  async (): Promise<PublicHajjPackageDto[]> => {
    const rows = await db
      .select({
        id: schema.hajjPackages.id,
        slug: schema.hajjPackages.slug,
        title: schema.hajjPackages.title,
        seasonYear: schema.hajjPackages.seasonYear,
        maktabTier: schema.hajjPackages.maktabTier,
        durationDays: schema.hajjPackages.durationDays,
        makkahHotelName: schema.hajjPackages.makkahHotelName,
        makkahDistanceLabel: schema.hajjPackages.makkahDistanceLabel,
        madinahHotelName: schema.hajjPackages.madinahHotelName,
        madinahDistanceLabel: schema.hajjPackages.madinahDistanceLabel,
        aziziyahStayNotes: schema.hajjPackages.aziziyahStayNotes,
        indicativeSharingPkr: schema.hajjPackages.indicativeSharingPkr,
        indicativeQuadPkr: schema.hajjPackages.indicativeQuadPkr,
        indicativeTriplePkr: schema.hajjPackages.indicativeTriplePkr,
        indicativeDoublePkr: schema.hajjPackages.indicativeDoublePkr,
        isIndicative: schema.hajjPackages.isIndicative,
        regulatoryDisclaimer: schema.hajjPackages.regulatoryDisclaimer,
        highlights: schema.hajjPackages.highlights,
        isFeatured: schema.hajjPackages.isFeatured,
        sortOrder: schema.hajjPackages.sortOrder,
        updatedAt: schema.hajjPackages.updatedAt,
      })
      .from(schema.hajjPackages)
      .where(eq(schema.hajjPackages.isActive, true))
      .orderBy(asc(schema.hajjPackages.sortOrder))
    return rows.map((row) => ({
      ...row,
      highlights: Array.isArray(row.highlights) ? row.highlights : [],
    }))
  },
  ["public-hajj-packages-v1"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.cms],
  }
)

/**
 * 4. Cached loader for active indicative Hajj 2027 pre-registration packages (`OD-09e`).
 */
export const getPublicHajjPackages = cache(
  async (): Promise<PublicHajjPackageDto[]> => {
    try {
      const rows = await loadPublicHajjPackagesCached()
      return rows.map((row) => ({
        ...row,
        highlights: Array.isArray(row.highlights) ? row.highlights : [],
        updatedAt: toHydratedDate(row.updatedAt),
      }))
    } catch {
      return []
    }
  }
)

export interface PublicVisaRateDto {
  id: string
  tier: "short_term" | "long_term"
  label: string
  maxDays: number
  pricePkr: number
  notes: string | null
  updatedAt: Date
}

const loadPublicVisaRatesCached = createPublicCachedLoader(
  async (): Promise<PublicVisaRateDto[]> => {
    const rows = await loadSynthesizedVisaRates(db)
    return rows.map((row) => ({
      id: row.id,
      tier: row.tier,
      label: row.label,
      maxDays: row.maxDays,
      pricePkr: row.pricePkr,
      notes: row.notes,
      updatedAt: row.updatedAt,
    }))
  },
  ["public-visa-rates-v2"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.cms],
  }
)

/**
 * 5. Cached loader for Umrah visa tiers (wholesale `*Sar` & `updatedByUserId` columns stripped).
 */
export const getPublicVisaRates = cache(
  async (): Promise<PublicVisaRateDto[]> => {
    try {
      const rows = await loadPublicVisaRatesCached()
      return rows.map((row) => ({
        ...row,
        updatedAt: toHydratedDate(row.updatedAt),
      }))
    } catch {
      return []
    }
  }
)

const loadAllPublicHotelsCached = createPublicCachedLoader(
  async (): Promise<PublicHotelDto[]> => {
    const rows = await db
      .select(PUBLIC_HOTEL_SELECT)
      .from(schema.hotels)
      .where(
        and(
          eq(schema.hotels.isActive, true),
          eq(schema.hotels.isVerified, true)
        )
      )
      .orderBy(
        desc(schema.hotels.isFeatured),
        sql`${schema.hotels.starRating} DESC NULLS LAST`,
        sql`${schema.hotels.distanceMeters} ASC NULLS LAST`,
        asc(schema.hotels.sortOrder)
      )
    return rows.map(toPublicHotelDto)
  },
  ["public-hotels-catalog-v3"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.hotels],
  }
)

/**
 * 6. Cached loader for Makkah & Madinah hotels (ALL wholesale `*PriceSar*` columns stripped & unverified properties excluded).
 */
export const getPublicHotelsCatalog = cache(
  async (city?: "makkah" | "madinah"): Promise<PublicHotelDto[]> => {
    try {
      const rows = await loadAllPublicHotelsCached()
      const seenByCityAndSlug = new Set<string>()
      const deduplicated: PublicHotelDto[] = []

      for (const h of rows) {
        if (h.isVerified !== true) continue
        if (city && h.city !== city) continue

        const slug =
          normalizeRouteSlug(formatHotelDisplayName(h.name), 100) ||
          normalizeRouteSlug(h.name, 100) ||
          h.id
        const dedupKey = `${h.city}:${slug}`
        if (seenByCityAndSlug.has(dedupKey)) continue
        seenByCityAndSlug.add(dedupKey)

        deduplicated.push({
          ...h,
          updatedAt: toHydratedDate(h.updatedAt),
        })
      }

      return deduplicated
    } catch {
      return []
    }
  }
)

const loadHomeTopHotelsCached = createPublicCachedLoader(
  async (safeLimit: number): Promise<PublicHotelDto[]> => {
    const rows = await db
      .select(PUBLIC_HOTEL_SELECT)
      .from(schema.hotels)
      .where(
        and(
          eq(schema.hotels.isActive, true),
          eq(schema.hotels.isVerified, true)
        )
      )
      .orderBy(
        desc(schema.hotels.isFeatured),
        sql`${schema.hotels.distanceMeters} ASC NULLS LAST`,
        asc(schema.hotels.sortOrder)
      )
      .limit(safeLimit)
    return rows.map(toPublicHotelDto)
  },
  ["public-home-top-hotels-v3"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.hotels],
  }
)

/**
 * Lightweight cached loader fetching only top `limit` active featured/closest Haramain hotels for `/`.
 */
export const getPublicHomeTopHotels = cache(
  async (limit = 4): Promise<PublicHotelDto[]> => {
    const safeLimit = Math.max(1, Math.min(24, Math.floor(limit)))
    try {
      const rows = await loadHomeTopHotelsCached(safeLimit)
      return rows.map((h) => ({
        ...h,
        updatedAt: toHydratedDate(h.updatedAt),
      }))
    } catch {
      return []
    }
  }
)

export interface PublicVehicleDto {
  id: string
  name: string
  category: "sedan" | "suv" | "van" | "minibus" | "bus" | "train"
  bookingMode: "private_only" | "shared_only" | "shared_and_private"
  seatCapacity: number
  luggageCapacity: number
  allowsCustomPickupTime: boolean
  imageUrl: string | null
  description: string | null
  sortOrder: number
  updatedAt: Date
}

const loadPublicVehiclesCatalogCached = createPublicCachedLoader(
  async (): Promise<PublicVehicleDto[]> => {
    return await db
      .select({
        id: schema.vehicles.id,
        name: schema.vehicles.name,
        category: schema.vehicles.category,
        bookingMode: schema.vehicles.bookingMode,
        seatCapacity: schema.vehicles.seatCapacity,
        luggageCapacity: schema.vehicles.luggageCapacity,
        allowsCustomPickupTime: schema.vehicles.allowsCustomPickupTime,
        imageUrl: schema.vehicles.imageUrl,
        description: schema.vehicles.description,
        sortOrder: schema.vehicles.sortOrder,
        updatedAt: schema.vehicles.updatedAt,
      })
      .from(schema.vehicles)
      .where(eq(schema.vehicles.isActive, true))
      .orderBy(asc(schema.vehicles.sortOrder))
  },
  ["public-vehicles-catalog-v1"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.cms],
  }
)

/**
 * 7. Cached loader for KSA ground transport & Haramain Train fleet (`defaultRateSar` & `ziyaratRateSar` stripped).
 */
export const getPublicVehiclesCatalog = cache(
  async (): Promise<PublicVehicleDto[]> => {
    try {
      const rows = await loadPublicVehiclesCatalogCached()
      return rows.map((row) => ({
        ...row,
        updatedAt: toHydratedDate(row.updatedAt),
      }))
    } catch {
      return []
    }
  }
)

export interface PublicZiyaratDto {
  id: string
  city: "makkah" | "madinah"
  name: string
  arabicName: string
  description: string
  imageUrl: string | null
  sortOrder: number
  updatedAt: Date
}

const loadAllPublicZiyaratCached = createPublicCachedLoader(
  async (): Promise<PublicZiyaratDto[]> => {
    return await db
      .select({
        id: schema.ziyaratPlaces.id,
        city: schema.ziyaratPlaces.city,
        name: schema.ziyaratPlaces.name,
        arabicName: schema.ziyaratPlaces.arabicName,
        description: schema.ziyaratPlaces.description,
        imageUrl: schema.ziyaratPlaces.imageUrl,
        sortOrder: schema.ziyaratPlaces.sortOrder,
        updatedAt: schema.ziyaratPlaces.updatedAt,
      })
      .from(schema.ziyaratPlaces)
      .where(eq(schema.ziyaratPlaces.isActive, true))
      .orderBy(asc(schema.ziyaratPlaces.sortOrder))
  },
  ["public-ziyarat-catalog-v1"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.cms],
  }
)

/**
 * 8. Cached loader for sacred Makkah & Madinah Ziyarat landmarks.
 */
export const getPublicZiyaratCatalog = cache(
  async (city?: "makkah" | "madinah"): Promise<PublicZiyaratDto[]> => {
    try {
      const rows = await loadAllPublicZiyaratCached()
      const filtered = city ? rows.filter((z) => z.city === city) : rows
      return filtered.map((row) => ({
        ...row,
        updatedAt: toHydratedDate(row.updatedAt),
      }))
    } catch {
      return []
    }
  }
)

export type PublicFaqCategory =
  "general" | "visa" | "hotels" | "transport" | "packages" | "hajj"

export interface PublicFaqDto {
  id: string
  category: PublicFaqCategory
  question: string
  answer: string
  sortOrder: number
  updatedAt: Date
}

const loadAllPublicFaqsCached = createPublicCachedLoader(
  async (): Promise<PublicFaqDto[]> => {
    return await db
      .select({
        id: schema.faqs.id,
        category: schema.faqs.category,
        question: schema.faqs.question,
        answer: schema.faqs.answer,
        sortOrder: schema.faqs.sortOrder,
        updatedAt: schema.faqs.updatedAt,
      })
      .from(schema.faqs)
      .where(eq(schema.faqs.isActive, true))
      .orderBy(asc(schema.faqs.sortOrder))
  },
  ["public-faqs-v1"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.cms],
  }
)

/**
 * 9. Cached loader for active FAQs (optionally filtered by category).
 */
export const getPublicFaqs = cache(
  async (category?: PublicFaqCategory): Promise<PublicFaqDto[]> => {
    try {
      const rows = await loadAllPublicFaqsCached()
      const filtered = category
        ? rows.filter((f) => f.category === category)
        : rows
      return filtered.map((row) => ({
        ...row,
        updatedAt: toHydratedDate(row.updatedAt),
      }))
    } catch {
      return []
    }
  }
)

export interface PublicHeroSlideDto {
  id: string
  badge: string | null
  title: string
  subtitle: string
  imageUrl: string
  videoUrl: string | null
  primaryCtaLabel: string
  primaryCtaUrl: string
  secondaryCtaLabel: string | null
  secondaryCtaUrl: string | null
  sortOrder: number
  updatedAt: Date
}

const loadPublicHeroSlidesCached = createPublicCachedLoader(
  async (): Promise<PublicHeroSlideDto[]> => {
    return await db
      .select({
        id: schema.heroSlides.id,
        badge: schema.heroSlides.badge,
        title: schema.heroSlides.title,
        subtitle: schema.heroSlides.subtitle,
        imageUrl: schema.heroSlides.imageUrl,
        videoUrl: schema.heroSlides.videoUrl,
        primaryCtaLabel: schema.heroSlides.primaryCtaLabel,
        primaryCtaUrl: schema.heroSlides.primaryCtaUrl,
        secondaryCtaLabel: schema.heroSlides.secondaryCtaLabel,
        secondaryCtaUrl: schema.heroSlides.secondaryCtaUrl,
        sortOrder: schema.heroSlides.sortOrder,
        updatedAt: schema.heroSlides.updatedAt,
      })
      .from(schema.heroSlides)
      .where(eq(schema.heroSlides.isActive, true))
      .orderBy(asc(schema.heroSlides.sortOrder))
  },
  ["public-hero-slides-v1"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.cms],
  }
)

/**
 * 10. Cached loader for active homepage hero slides.
 */
export const getPublicHeroSlides = cache(
  async (): Promise<PublicHeroSlideDto[]> => {
    try {
      const rows = await loadPublicHeroSlidesCached()
      return rows.map((row) => ({
        ...row,
        updatedAt: toHydratedDate(row.updatedAt),
      }))
    } catch {
      return []
    }
  }
)

export const getPublicHeroSlidesCached = getPublicHeroSlides

const loadPublicActiveAirlinesCached = createPublicCachedLoader(
  async (): Promise<PublicAirlineDto[]> => {
    return await db
      .select(PUBLIC_AIRLINE_SELECT)
      .from(schema.airlines)
      .where(eq(schema.airlines.isActive, true))
      .orderBy(asc(schema.airlines.sortOrder))
  },
  ["public-active-airlines-v1"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.cms],
  }
)

/**
 * Lightweight cached loader for active partner airlines displayed on `/`.
 */
export const getPublicActiveAirlinesCached = cache(
  async (): Promise<PublicAirlineDto[]> => {
    try {
      return await loadPublicActiveAirlinesCached()
    } catch {
      return []
    }
  }
)

export interface PublicTestimonialDto {
  id: string
  pilgrimName: string
  city: string
  packageOrJourneyType: string
  rating: number
  quote: string
  avatarUrl: string | null
  isFeatured: boolean
  sortOrder: number
  updatedAt: Date
}

const loadPublicTestimonialsCached = createPublicCachedLoader(
  async (): Promise<PublicTestimonialDto[]> => {
    return await db
      .select({
        id: schema.testimonials.id,
        pilgrimName: schema.testimonials.pilgrimName,
        city: schema.testimonials.city,
        packageOrJourneyType: schema.testimonials.packageOrJourneyType,
        rating: schema.testimonials.rating,
        quote: schema.testimonials.quote,
        avatarUrl: schema.testimonials.avatarUrl,
        isFeatured: schema.testimonials.isFeatured,
        sortOrder: schema.testimonials.sortOrder,
        updatedAt: schema.testimonials.updatedAt,
      })
      .from(schema.testimonials)
      .where(eq(schema.testimonials.isActive, true))
      .orderBy(
        desc(schema.testimonials.isFeatured),
        asc(schema.testimonials.sortOrder)
      )
  },
  ["public-testimonials-v1"],
  {
    revalidate: 3600,
    tags: [PUBLIC_CACHE_TAGS.cms],
  }
)

/**
 * 11. Cached loader for active public testimonials.
 */
export const getPublicTestimonials = cache(
  async (): Promise<PublicTestimonialDto[]> => {
    try {
      const rows = await loadPublicTestimonialsCached()
      return rows.map((row) => ({
        ...row,
        updatedAt: toHydratedDate(row.updatedAt),
      }))
    } catch {
      return []
    }
  }
)

export type PublicGroupTicketCategory =
  "umrah" | "ksa_one_way" | "uae_one_way" | "gulf_other" | "uk_other"

export interface PublicGroupTicketBackupOfferDto {
  ticketId: string
  ticketCode: string | null
  seatsRemaining: number
  totalSeats: number
  adultPricePkr: number
  childPricePkr: number
  infantPricePkr: number
  baggageAllowance: string | null
  outboundBaggageKg?: number | null
  returnBaggageKg?: number | null
  mealIncluded: boolean | null
  allowsChildren?: boolean
  allowsInfants?: boolean
  isDirect?: boolean
  stopsCount?: number
  viaAirportCode?: string | null
  segments?: FlightSegmentsJson | null
  seatsPlus?: boolean
}

export interface PublicGroupTicketDto {
  id: string
  slug: string
  ticketCode: string
  category: PublicGroupTicketCategory
  isRoundTrip: boolean
  originCode: string
  destinationCode: string
  sector: string
  airlineNameSnapshot: string
  airline: PublicAirlineDto | null
  departureCity: PublicDepartureCityDto | null
  outboundFlightNumber: string
  outboundDate: string
  outboundTime: string | null
  outboundArrivesNextDay?: boolean
  returnFlightNumber: string | null
  returnDate: string | null
  returnTime: string | null
  returnArrivesNextDay?: boolean
  baggageAllowance: string | null
  outboundBaggageKg?: number | null
  returnBaggageKg?: number | null
  mealIncluded: boolean | null
  allowsChildren?: boolean
  allowsInfants?: boolean
  isDirect?: boolean
  stopsCount?: number
  viaAirportCode?: string | null
  segments?: FlightSegmentsJson | null
  seatsPlus?: boolean
  totalSeats: number
  bookedSeats: number
  seatsRemaining: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  adultPricePkr: number
  childPricePkr: number
  infantPricePkr: number
  isFeatured: boolean
  updatedAt: Date
  hasChildFriendlyBackup?: boolean
  backupOffers?: PublicGroupTicketBackupOfferDto[]
}

interface InternalGroupTicketSupplierRow {
  id: string
  supplierTier: "direct" | "consolidator" | "reseller"
  priorityRank: number
  isActive?: boolean
}

interface InternalGroupTicketRankMeta {
  visibilityMode: "live" | "backup_standby"
  supplierTier: "direct" | "consolidator" | "reseller" | null
  priorityRank: number
  netAdultPkr: number | null
  stopsCount: number
  viaAirportCode: string | null
  canonicalTicketKey: string | null
}

const internalGroupTicketMeta = new WeakMap<
  PublicGroupTicketDto,
  InternalGroupTicketRankMeta
>()

interface PublicGroupTicketRow {
  id: string
  slug: string
  ticketCode: string
  category: PublicGroupTicketCategory
  isRoundTrip: boolean
  departureCityId: string | null
  originCode: string
  destinationCode: string
  sector: string
  airlineId: string | null
  airlineNameSnapshot: string
  outboundFlightNumber: string
  outboundDate: string
  outboundTime: string | null
  outboundArrivesNextDay?: boolean | null
  returnFlightNumber: string | null
  returnDate: string | null
  returnTime: string | null
  returnArrivesNextDay?: boolean | null
  baggageAllowance: string | null
  outboundBaggageKg?: number | null
  returnBaggageKg?: number | null
  mealIncluded: boolean | null
  allowsChildren?: boolean | null
  allowsInfants?: boolean | null
  isDirect?: boolean | null
  segmentsJson?: FlightSegmentsJson | null
  seatsPlus?: boolean | null
  totalSeats: number
  bookedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  adultPricePkr: number
  childPricePkr: number
  infantPricePkr: number
  isFeatured: boolean
  updatedAt: Date | string
  supplierId?: string | null
  visibilityMode?: "live" | "backup_standby" | null
  netAdultPkr?: number | null
  stopsCount?: number | null
  viaAirportCode?: string | null
  canonicalTicketKey?: string | null
}

interface RawGroupTicketsBundle {
  rows: PublicGroupTicketRow[]
  airlineRows: PublicAirlineDto[]
  cityRows: PublicDepartureCityRow[]
  supplierRows?: InternalGroupTicketSupplierRow[]
}

const PUBLIC_GROUP_TICKET_SELECT = {
  id: schema.groupTickets.id,
  slug: schema.groupTickets.slug,
  ticketCode: schema.groupTickets.ticketCode,
  category: schema.groupTickets.category,
  isRoundTrip: schema.groupTickets.isRoundTrip,
  departureCityId: schema.groupTickets.departureCityId,
  originCode: schema.groupTickets.originCode,
  destinationCode: schema.groupTickets.destinationCode,
  sector: schema.groupTickets.sector,
  airlineId: schema.groupTickets.airlineId,
  airlineNameSnapshot: schema.groupTickets.airlineNameSnapshot,
  outboundFlightNumber: schema.groupTickets.outboundFlightNumber,
  outboundDate: schema.groupTickets.outboundDate,
  outboundTime: schema.groupTickets.outboundTime,
  outboundArrivesNextDay: schema.groupTickets.outboundArrivesNextDay,
  returnFlightNumber: schema.groupTickets.returnFlightNumber,
  returnDate: schema.groupTickets.returnDate,
  returnTime: schema.groupTickets.returnTime,
  returnArrivesNextDay: schema.groupTickets.returnArrivesNextDay,
  baggageAllowance: schema.groupTickets.baggageAllowance,
  outboundBaggageKg: schema.groupTickets.outboundBaggageKg,
  returnBaggageKg: schema.groupTickets.returnBaggageKg,
  mealIncluded: schema.groupTickets.mealIncluded,
  allowsChildren: schema.groupTickets.allowsChildren,
  allowsInfants: schema.groupTickets.allowsInfants,
  isDirect: schema.groupTickets.isDirect,
  segmentsJson: schema.groupTickets.segmentsJson,
  seatsPlus: schema.groupTickets.seatsPlus,
  totalSeats: schema.groupTickets.totalSeats,
  bookedSeats: schema.groupTickets.bookedSeats,
  status: schema.groupTickets.status,
  adultPricePkr: schema.groupTickets.adultPricePkr,
  childPricePkr: schema.groupTickets.childPricePkr,
  infantPricePkr: schema.groupTickets.infantPricePkr,
  isFeatured: schema.groupTickets.isFeatured,
  updatedAt: schema.groupTickets.updatedAt,
  supplierId: schema.groupTickets.supplierId,
  visibilityMode: schema.groupTickets.visibilityMode,
  netAdultPkr: schema.groupTickets.netAdultPkr,
  stopsCount: schema.groupTickets.stopsCount,
  viaAirportCode: schema.groupTickets.viaAirportCode,
  canonicalTicketKey: schema.groupTickets.canonicalTicketKey,
}

async function fetchPublicGroupTicketsRaw(): Promise<RawGroupTicketsBundle> {
  const todayPktIso = getTodayPktIso()
  const rows = await db
    .select(PUBLIC_GROUP_TICKET_SELECT)
    .from(schema.groupTickets)
    .where(
      and(
        eq(schema.groupTickets.isActive, true),
        gte(schema.groupTickets.outboundDate, todayPktIso),
        ne(schema.groupTickets.status, "closed")
      )
    )
    .orderBy(
      desc(schema.groupTickets.isFeatured),
      asc(schema.groupTickets.outboundDate),
      asc(schema.groupTickets.sortOrder)
    )

  if (rows.length === 0) {
    return { rows: [], airlineRows: [], cityRows: [], supplierRows: [] }
  }

  const airlineIds = Array.from(
    new Set(
      rows.map((r) => r.airlineId).filter((id): id is string => Boolean(id))
    )
  )
  const cityIds = Array.from(
    new Set(
      rows
        .map((r) => r.departureCityId)
        .filter((id): id is string => Boolean(id))
    )
  )
  const supplierIds = Array.from(
    new Set(
      rows.map((r) => r.supplierId).filter((id): id is string => Boolean(id))
    )
  )

  const [airlineRows, cityRows, supplierRows] = await Promise.all([
    airlineIds.length > 0
      ? db
          .select(PUBLIC_AIRLINE_SELECT)
          .from(schema.airlines)
          .where(inArray(schema.airlines.id, airlineIds))
      : Promise.resolve([]),
    cityIds.length > 0
      ? db
          .select(PUBLIC_DEPARTURE_CITY_SELECT)
          .from(schema.departureCities)
          .where(inArray(schema.departureCities.id, cityIds))
      : Promise.resolve([]),
    supplierIds.length > 0
      ? db
          .select({
            id: schema.suppliers.id,
            supplierTier: schema.suppliers.supplierTier,
            priorityRank: schema.suppliers.priorityRank,
            isActive: schema.suppliers.isActive,
          })
          .from(schema.suppliers)
          .where(inArray(schema.suppliers.id, supplierIds))
      : Promise.resolve([]),
  ])

  return { rows, airlineRows, cityRows, supplierRows }
}

function isGroupTicketOpenWithSeats(t: PublicGroupTicketDto): boolean {
  return (
    (t.status === "open" || t.status === "filling_fast") &&
    t.seatsRemaining > 0
  )
}

function resolveCanonicalTicketClusterInputKey(
  t: PublicGroupTicketDto
): string | null {
  const meta = internalGroupTicketMeta.get(t)
  const key = buildCanonicalTicketFlightKey({
    originCode: t.originCode,
    destinationCode: t.destinationCode,
    outboundDate: t.outboundDate,
    returnDate: t.returnDate,
    isRoundTrip: t.isRoundTrip,
    airlineIataCode: t.airline?.iataCode ?? null,
    outboundFlightNumber: t.outboundFlightNumber,
    returnFlightNumber: t.returnFlightNumber,
    stopsCount: meta?.stopsCount ?? 0,
    viaAirportCode: meta?.viaAirportCode ?? null,
  })
  return key || meta?.canonicalTicketKey || null
}

/**
 * Deduplicates active public `group_tickets` sharing the exact same 8-field canonical physical flight
 * (`origin:dest:outboundDate:returnDateOrOW:airline:normOutbound:normReturnOrOWOrANY:stopToken`)
 * with `:ANY:` return-flight cluster folding and `filterActiveStandbyMembers` (`Spec 0068`, `AC-2`).
 *
 * Comparator order:
 * 1. Open (`open`/`filling_fast` with `seatsRemaining > 0`) before sold-out.
 * 2. `live` before `backup_standby`.
 * 3. `supplierTier` rank (`direct=1 [incl. null] < consolidator=2 < reseller=3`).
 * 4. Lowest positive private `netAdultPkr` (when both are positive, stored strictly in WeakMap).
 * 5. Lowest positive `adultPricePkr` retail price.
 * 6. `priorityRank` ASC (tie-breaker only).
 * 7. Higher `seatsRemaining` DESC, `isFeatured`, stable `id`.
 */
export function deduplicatePublicGroupTickets(
  tickets: readonly PublicGroupTicketDto[]
): PublicGroupTicketDto[] {
  if (tickets.length <= 1) {
    return [...tickets]
  }

  const rawKeyByTicket = new Map<PublicGroupTicketDto, string | null>()
  const allRawKeys: Array<string | null> = []
  for (const ticket of tickets) {
    const rawKey = resolveCanonicalTicketClusterInputKey(ticket)
    rawKeyByTicket.set(ticket, rawKey)
    allRawKeys.push(rawKey)
  }

  const clusterMap = buildCanonicalTicketClusterMap(allRawKeys)

  const groupByKey = new Map<string, PublicGroupTicketDto[]>()
  const orderedSlots: Array<
    | { kind: "single"; ticket: PublicGroupTicketDto }
    | { kind: "group"; key: string }
  > = []

  for (const ticket of tickets) {
    const rawKey = rawKeyByTicket.get(ticket) ?? null
    if (!rawKey) {
      orderedSlots.push({ kind: "single", ticket })
      continue
    }
    const key = clusterMap.get(rawKey) ?? rawKey
    const existing = groupByKey.get(key)
    if (!existing) {
      groupByKey.set(key, [ticket])
      orderedSlots.push({ kind: "group", key })
    } else {
      existing.push(ticket)
    }
  }

  const result: PublicGroupTicketDto[] = []
  for (const slot of orderedSlots) {
    if (slot.kind === "single") {
      result.push(slot.ticket)
      continue
    }

    const fullGroup = groupByKey.get(slot.key)!
    if (fullGroup.length === 1) {
      result.push(fullGroup[0]!)
      continue
    }

    const group = filterActiveStandbyMembers(
      fullGroup.map((ticket) => ({
        ticket,
        visibilityMode:
          internalGroupTicketMeta.get(ticket)?.visibilityMode ?? "live",
        seatsRemaining:
          ticket.status === "sold_out" || ticket.status === "closed"
            ? 0
            : Math.max(0, ticket.seatsRemaining),
        departureStatus: ticket.status,
      }))
    ).map((wrapped) => wrapped.ticket)

    const sorted = [...group].sort((a, b) => {
      const aOpen = isGroupTicketOpenWithSeats(a)
      const bOpen = isGroupTicketOpenWithSeats(b)
      if (aOpen !== bOpen) return aOpen ? -1 : 1

      const aMeta = internalGroupTicketMeta.get(a)
      const bMeta = internalGroupTicketMeta.get(b)
      const aVis = (aMeta?.visibilityMode ?? "live") === "live" ? 0 : 1
      const bVis = (bMeta?.visibilityMode ?? "live") === "live" ? 0 : 1
      if (aVis !== bVis) return aVis - bVis

      const aTier = getSupplierTierRank(aMeta?.supplierTier)
      const bTier = getSupplierTierRank(bMeta?.supplierTier)
      if (aTier !== bTier) return aTier - bTier

      const aNet =
        typeof aMeta?.netAdultPkr === "number" &&
        Number.isFinite(aMeta.netAdultPkr) &&
        aMeta.netAdultPkr > 0
          ? aMeta.netAdultPkr
          : null
      const bNet =
        typeof bMeta?.netAdultPkr === "number" &&
        Number.isFinite(bMeta.netAdultPkr) &&
        bMeta.netAdultPkr > 0
          ? bMeta.netAdultPkr
          : null
      if (aNet !== null && bNet !== null && aNet !== bNet) {
        return aNet - bNet
      }

      const pa =
        a.adultPricePkr > 0 ? a.adultPricePkr : Number.MAX_SAFE_INTEGER
      const pb =
        b.adultPricePkr > 0 ? b.adultPricePkr : Number.MAX_SAFE_INTEGER
      if (pa !== pb) return pa - pb

      const aPriority = aMeta?.priorityRank ?? 100
      const bPriority = bMeta?.priorityRank ?? 100
      if (aPriority !== bPriority) return aPriority - bPriority

      const sa =
        a.status === "sold_out" || a.status === "closed"
          ? 0
          : Math.max(0, a.seatsRemaining)
      const sb =
        b.status === "sold_out" || b.status === "closed"
          ? 0
          : Math.max(0, b.seatsRemaining)
      if (sa !== sb) return sb - sa

      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1
      return a.id.localeCompare(b.id)
    })

    const primary = sorted[0]!
    const primarySeatsRemaining =
      primary.status === "sold_out" || primary.status === "closed"
        ? 0
        : Math.max(0, primary.seatsRemaining)

    const firstWithOutboundTime = group.find((t) => Boolean(t.outboundTime))
    const firstWithReturnFlight = group.find((t) =>
      Boolean(t.returnFlightNumber)
    )
    const firstWithReturnTime = group.find((t) => Boolean(t.returnTime))
    const latestUpdatedAt = maxHydratedDate(group.map((t) => t.updatedAt))

    const backupOffers: PublicGroupTicketBackupOfferDto[] = sorted
      .slice(1)
      .filter((candidate) => {
        if (!isGroupTicketOpenWithSeats(candidate)) {
          return false
        }
        const candidateSeats = Math.max(0, candidate.seatsRemaining)
        const hasMoreSeats = candidateSeats > primarySeatsRemaining
        const differsInPricing =
          candidate.adultPricePkr !== primary.adultPricePkr ||
          candidate.childPricePkr !== primary.childPricePkr ||
          candidate.infantPricePkr !== primary.infantPricePkr
        const differsInAvailability =
          candidateSeats !== primarySeatsRemaining ||
          candidate.status !== primary.status ||
          candidate.mealIncluded !== primary.mealIncluded ||
          candidate.baggageAllowance !== primary.baggageAllowance ||
          candidate.outboundBaggageKg !== primary.outboundBaggageKg ||
          candidate.returnBaggageKg !== primary.returnBaggageKg ||
          candidate.allowsChildren !== primary.allowsChildren ||
          candidate.allowsInfants !== primary.allowsInfants
        return hasMoreSeats || differsInPricing || differsInAvailability
      })
      .slice(0, 5)
      .map((candidate) => ({
        ticketId: candidate.id,
        ticketCode: candidate.ticketCode
          ? maskPublicVendorCode(candidate.ticketCode) || null
          : null,
        seatsRemaining: Math.max(0, candidate.seatsRemaining),
        totalSeats: Math.max(0, candidate.totalSeats),
        adultPricePkr: candidate.adultPricePkr,
        childPricePkr: candidate.childPricePkr,
        infantPricePkr: candidate.infantPricePkr,
        baggageAllowance: candidate.baggageAllowance,
        ...(candidate.outboundBaggageKg !== undefined
          ? { outboundBaggageKg: candidate.outboundBaggageKg }
          : {}),
        ...(candidate.returnBaggageKg !== undefined
          ? { returnBaggageKg: candidate.returnBaggageKg }
          : {}),
        mealIncluded:
          typeof candidate.mealIncluded === "boolean"
            ? candidate.mealIncluded
            : null,
        ...(candidate.allowsChildren !== undefined
          ? { allowsChildren: candidate.allowsChildren }
          : {}),
        ...(candidate.allowsInfants !== undefined
          ? { allowsInfants: candidate.allowsInfants }
          : {}),
        ...(candidate.isDirect !== undefined
          ? { isDirect: candidate.isDirect }
          : {}),
        ...(candidate.stopsCount !== undefined
          ? { stopsCount: candidate.stopsCount }
          : {}),
        ...(candidate.viaAirportCode !== undefined
          ? { viaAirportCode: candidate.viaAirportCode }
          : {}),
        ...(candidate.segments !== undefined
          ? { segments: candidate.segments }
          : {}),
        ...(candidate.seatsPlus !== undefined
          ? { seatsPlus: candidate.seatsPlus }
          : {}),
      }))

    const primaryRestrictsFamily =
      primary.allowsChildren === false || primary.allowsInfants === false
    const hasChildFriendlyBackup =
      primaryRestrictsFamily &&
      backupOffers.some(
        (b) =>
          b.seatsRemaining > 0 &&
          (b.allowsChildren !== false || b.allowsInfants !== false)
      )

    result.push({
      ...primary,
      outboundTime:
        primary.outboundTime ?? firstWithOutboundTime?.outboundTime ?? null,
      outboundArrivesNextDay: primary.outboundTime
        ? (primary.outboundArrivesNextDay ?? false)
        : (firstWithOutboundTime?.outboundArrivesNextDay ??
          primary.outboundArrivesNextDay ??
          false),
      returnFlightNumber:
        primary.returnFlightNumber ??
        firstWithReturnFlight?.returnFlightNumber ??
        null,
      returnTime: primary.returnTime ?? firstWithReturnTime?.returnTime ?? null,
      returnArrivesNextDay: primary.returnTime
        ? (primary.returnArrivesNextDay ?? false)
        : (firstWithReturnTime?.returnArrivesNextDay ??
          primary.returnArrivesNextDay ??
          false),
      baggageAllowance: primary.baggageAllowance,
      outboundBaggageKg: primary.outboundBaggageKg ?? null,
      returnBaggageKg: primary.returnBaggageKg ?? null,
      mealIncluded:
        typeof primary.mealIncluded === "boolean" ? primary.mealIncluded : null,
      totalSeats: primary.totalSeats,
      bookedSeats: primary.bookedSeats,
      seatsRemaining: primarySeatsRemaining,
      status: primary.status,
      isFeatured: group.some((t) => t.isFeatured),
      updatedAt:
        latestUpdatedAt.getTime() > 0 ? latestUpdatedAt : primary.updatedAt,
      ...(hasChildFriendlyBackup ? { hasChildFriendlyBackup: true } : {}),
      ...(backupOffers.length > 0 ? { backupOffers } : {}),
    })
  }

  return result
}

function hydratePublicGroupTickets(
  raw: RawGroupTicketsBundle
): PublicGroupTicketDto[] {
  if (raw.rows.length === 0) {
    return []
  }

  const airlineMap = new Map(raw.airlineRows.map((a) => [a.id, a]))
  const cityMap = new Map(raw.cityRows.map((c) => [c.id, c]))
  const supplierMap = new Map((raw.supplierRows ?? []).map((s) => [s.id, s]))

  const mapped: PublicGroupTicketDto[] = []
  for (const row of raw.rows) {
    const supplier = row.supplierId
      ? (supplierMap.get(row.supplierId) ?? null)
      : null
    if (row.supplierId && supplier?.isActive === false) {
      continue
    }

    const airline = row.airlineId
      ? (airlineMap.get(row.airlineId) ?? null)
      : null
    const city = row.departureCityId
      ? (cityMap.get(row.departureCityId) ?? null)
      : null

    const dto: PublicGroupTicketDto = {
      id: row.id,
      slug: row.slug,
      ticketCode: maskPublicVendorCode(row.ticketCode),
      category: row.category,
      isRoundTrip: row.isRoundTrip,
      originCode: row.originCode,
      destinationCode: row.destinationCode,
      sector: row.sector,
      airlineNameSnapshot: row.airlineNameSnapshot,
      airline: airline
        ? {
            id: airline.id,
            name: airline.name,
            iataCode: airline.iataCode,
            logoUrl: airline.logoUrl,
            isDirectAvailable: airline.isDirectAvailable,
            isConnectingAvailable: airline.isConnectingAvailable,
          }
        : null,
      departureCity: city
        ? {
            id: city.id,
            cityName: city.cityName,
            name: city.cityName,
            airportCode: city.airportCode,
            airportName: city.airportName,
          }
        : null,
      outboundFlightNumber: row.outboundFlightNumber,
      outboundDate: row.outboundDate,
      outboundTime: row.outboundTime,
      outboundArrivesNextDay: row.outboundArrivesNextDay === true,
      returnFlightNumber: row.returnFlightNumber,
      returnDate: row.returnDate,
      returnTime: row.returnTime,
      returnArrivesNextDay: row.returnArrivesNextDay === true,
      baggageAllowance: row.baggageAllowance,
      outboundBaggageKg:
        typeof row.outboundBaggageKg === "number" &&
        Number.isFinite(row.outboundBaggageKg)
          ? row.outboundBaggageKg
          : null,
      returnBaggageKg:
        typeof row.returnBaggageKg === "number" &&
        Number.isFinite(row.returnBaggageKg)
          ? row.returnBaggageKg
          : null,
      mealIncluded:
        typeof row.mealIncluded === "boolean" ? row.mealIncluded : null,
      allowsChildren: row.allowsChildren !== false,
      allowsInfants: row.allowsInfants !== false,
      isDirect:
        typeof row.isDirect === "boolean"
          ? row.isDirect
          : (row.stopsCount ?? 0) === 0,
      stopsCount:
        typeof row.stopsCount === "number" &&
        Number.isFinite(row.stopsCount) &&
        row.stopsCount > 0
          ? Math.floor(row.stopsCount)
          : 0,
      viaAirportCode:
        typeof row.viaAirportCode === "string" && row.viaAirportCode.trim()
          ? row.viaAirportCode.trim().toUpperCase()
          : null,
      segments: parseFlightSegmentsJsonb(row.segmentsJson),
      seatsPlus: row.seatsPlus === true,
      totalSeats: row.totalSeats,
      bookedSeats: row.bookedSeats,
      seatsRemaining:
        row.status === "sold_out" || row.status === "closed"
          ? 0
          : Math.max(0, row.totalSeats - row.bookedSeats),
      status: row.status,
      adultPricePkr: row.adultPricePkr,
      childPricePkr: row.childPricePkr,
      infantPricePkr: row.infantPricePkr,
      isFeatured: row.isFeatured,
      updatedAt: toHydratedDate(row.updatedAt),
    }

    internalGroupTicketMeta.set(dto, {
      visibilityMode:
        row.visibilityMode === "backup_standby" ? "backup_standby" : "live",
      supplierTier: row.supplierId
        ? (supplier?.supplierTier ?? null)
        : "direct",
      priorityRank:
        row.supplierId &&
        typeof supplier?.priorityRank === "number" &&
        Number.isFinite(supplier.priorityRank)
          ? supplier.priorityRank
          : 100,
      netAdultPkr:
        typeof row.netAdultPkr === "number" &&
        Number.isFinite(row.netAdultPkr) &&
        row.netAdultPkr > 0
          ? row.netAdultPkr
          : null,
      stopsCount:
        typeof row.stopsCount === "number" &&
        Number.isFinite(row.stopsCount) &&
        row.stopsCount > 0
          ? Math.floor(row.stopsCount)
          : 0,
      viaAirportCode:
        typeof row.viaAirportCode === "string" && row.viaAirportCode.trim()
          ? row.viaAirportCode.trim().toUpperCase()
          : null,
      canonicalTicketKey:
        typeof row.canonicalTicketKey === "string" &&
        row.canonicalTicketKey.trim()
          ? row.canonicalTicketKey.trim()
          : null,
    })

    mapped.push(dto)
  }

  return deduplicatePublicGroupTickets(mapped)
}

const loadPublicGroupTicketsCached = createPublicCachedLoader(
  async (): Promise<PublicGroupTicketDto[]> =>
    hydratePublicGroupTickets(await fetchPublicGroupTicketsRaw()),
  ["public-group-tickets-v4"],
  {
    revalidate: 1800,
    tags: [PUBLIC_CACHE_TAGS.tickets],
  }
)

/**
 * 12. Cached loader for active standalone group air tickets (`CONST-SEO-02`: wholesale net & vendor refs stripped).
 */
export const getPublicGroupTickets = cache(
  async (): Promise<PublicGroupTicketDto[]> => {
    try {
      const tickets = await loadPublicGroupTicketsCached()
      return tickets.map((t) => ({
        ...t,
        updatedAt: toHydratedDate(t.updatedAt),
      }))
    } catch {
      try {
        const raw = await fetchPublicGroupTicketsRaw()
        return hydratePublicGroupTickets(raw)
      } catch {
        return []
      }
    }
  }
)

export interface CanonicalPackageCandidateInput {
  id: string
  slug: string
  packageMode: "with_flight" | "land_only"
  durationDays: number
  airlineId: string | null
  supplierId?: string | null
  makkahHotelId: string | null
  makkahHotelNameSnapshot: string | null
  makkahHotelName?: string | null
  madinahHotelId: string | null
  madinahHotelNameSnapshot: string | null
  madinahHotelName?: string | null
  sharingPricePkr: number
  quintPricePkr: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  isFeatured?: boolean
  sortOrder?: number
  updatedAt: Date | string
}

export interface CanonicalDepartureCandidateInput {
  packageId: string
  departureDate: string
  status: "open" | "filling_fast" | "sold_out" | "closed"
  airportCode: string | null
  sharingPriceOverridePkr?: number | null
  quintPriceOverridePkr?: number | null
  quadPriceOverridePkr?: number | null
  triplePriceOverridePkr?: number | null
  doublePriceOverridePkr?: number | null
  updatedAt: Date | string
}

export interface CanonicalIndexablePackageEntry {
  slug: string
  lastModified: Date
  canonicalSlug: string
  isCanonicalRepresentative: boolean
  hasUpcomingDepartures: boolean
  primaryGatewayCitySlug: string | null
  itinerarySignature: string | null
  lowestPricePkr: number | null
  earliestUpcomingDepartureDate: string | null
}

export interface UmrahPackageSeoIndexingResolution {
  slug: string
  canonicalPath: string
  canonicalSlug: string
  isCanonicalRepresentative: boolean
  hasUpcomingDepartures: boolean
  noIndex: boolean
  followLinks: boolean
  primaryGatewayCitySlug: string | null
  evergreenHubPath: string | null
  expiredRedirectPath: string | null
}

function computeLowestPackageOrDeparturePricePkr(
  pkg: Pick<
    CanonicalPackageCandidateInput,
    | "sharingPricePkr"
    | "quintPricePkr"
    | "quadPricePkr"
    | "triplePricePkr"
    | "doublePricePkr"
  >,
  upcomingDepartures: ReadonlyArray<
    Pick<
      CanonicalDepartureCandidateInput,
      | "sharingPriceOverridePkr"
      | "quintPriceOverridePkr"
      | "quadPriceOverridePkr"
      | "triplePriceOverridePkr"
      | "doublePriceOverridePkr"
    >
  >
): number | null {
  const collectPositive = (vals: ReadonlyArray<number | null | undefined>) =>
    vals.filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
    )

  if (upcomingDepartures.length > 0) {
    const effectivePrices: number[] = []
    for (const dep of upcomingDepartures) {
      effectivePrices.push(
        ...collectPositive([
          dep.sharingPriceOverridePkr && dep.sharingPriceOverridePkr > 0
            ? dep.sharingPriceOverridePkr
            : pkg.sharingPricePkr,
          dep.quintPriceOverridePkr && dep.quintPriceOverridePkr > 0
            ? dep.quintPriceOverridePkr
            : pkg.quintPricePkr,
          dep.quadPriceOverridePkr && dep.quadPriceOverridePkr > 0
            ? dep.quadPriceOverridePkr
            : pkg.quadPricePkr,
          dep.triplePriceOverridePkr && dep.triplePriceOverridePkr > 0
            ? dep.triplePriceOverridePkr
            : pkg.triplePricePkr,
          dep.doublePriceOverridePkr && dep.doublePriceOverridePkr > 0
            ? dep.doublePriceOverridePkr
            : pkg.doublePricePkr,
        ])
      )
    }
    return effectivePrices.length > 0 ? Math.min(...effectivePrices) : null
  }

  const basePrices = collectPositive([
    pkg.sharingPricePkr,
    pkg.quintPricePkr,
    pkg.quadPricePkr,
    pkg.triplePricePkr,
    pkg.doublePricePkr,
  ])
  return basePrices.length > 0 ? Math.min(...basePrices) : null
}

function maxHydratedDate(dates: ReadonlyArray<Date | string>): Date {
  let latest = new Date(0)
  for (const raw of dates) {
    const parsed = toHydratedDate(raw)
    if (parsed.getTime() > latest.getTime()) {
      latest = parsed
    }
  }
  return latest
}

/**
 * Pure deterministic canonical package selector & ephemeral flight de-cannibalization engine (`Spec 0050` `AC-1`).
 * - Curated/manual non-ephemeral packages remain `index, follow`, self-canonical, and in `indexable`.
 * - Expired ephemeral date-hash packages resolve `expiredRedirectPath` for `308 permanentRedirect` to `/umrah-packages/from-<city>/<duration>`.
 * - Active upcoming priced ephemeral date-hash packages resolve `noIndex: true, followLinks: true` with self-canonical URL
 *   so Google concentrates commercial ranking power onto evergreen `/umrah-packages/from-<city>/<duration>` hubs while links stay `200 OK`.
 * - Active upcoming unpriced ephemeral drafts resolve `noIndex: true, followLinks: false` with self-canonical URL.
 */
export function buildCanonicalPackageIndexResolution(input: {
  packages: readonly CanonicalPackageCandidateInput[]
  departures: readonly CanonicalDepartureCandidateInput[]
  todayPktIso?: string
}): {
  indexable: CanonicalIndexablePackageEntry[]
  bySlug: Map<string, UmrahPackageSeoIndexingResolution>
} {
  const todayPkt = input.todayPktIso ?? getTodayPktIso()
  const depsByPkg = new Map<string, CanonicalDepartureCandidateInput[]>()
  for (const dep of input.departures) {
    const list = depsByPkg.get(dep.packageId) ?? []
    list.push(dep)
    depsByPkg.set(dep.packageId, list)
  }

  const curatedEntries: CanonicalIndexablePackageEntry[] = []
  const bySlug = new Map<string, UmrahPackageSeoIndexingResolution>()

  for (const pkg of input.packages) {
    const cleanSlug = pkg.slug.trim()
    if (!cleanSlug) continue

    const allDeps = (depsByPkg.get(pkg.id) ?? [])
      .slice()
      .sort((a, b) => a.departureDate.localeCompare(b.departureDate))
    const upcomingOpenDeps = allDeps.filter(
      (d) => d.departureDate >= todayPkt && d.status !== "closed"
    )

    const primaryAirportCode =
      (upcomingOpenDeps[0]?.airportCode ?? allDeps[0]?.airportCode ?? "")
        .trim()
        .toUpperCase() || null
    const primaryGatewayCitySlug = inferGatewayCitySlugFromPackage(
      primaryAirportCode,
      cleanSlug
    )
    const lowestPricePkr = computeLowestPackageOrDeparturePricePkr(
      pkg,
      upcomingOpenDeps
    )
    const lastModified = maxHydratedDate([
      pkg.updatedAt,
      ...allDeps.map((d) => d.updatedAt),
    ])
    const earliestUpcomingDepartureDate =
      upcomingOpenDeps[0]?.departureDate ?? null
    const hasUpcomingDepartures =
      pkg.packageMode === "land_only"
        ? allDeps.length === 0 || upcomingOpenDeps.length > 0
        : upcomingOpenDeps.length > 0
    const evergreenHubPath = resolveEvergreenSpokeForExpiredPackage(
      primaryGatewayCitySlug,
      pkg.durationDays
    )

    if (!isEphemeralDateHashPackageSlug(cleanSlug)) {
      const curated: CanonicalIndexablePackageEntry = {
        slug: cleanSlug,
        lastModified,
        canonicalSlug: cleanSlug,
        isCanonicalRepresentative: true,
        hasUpcomingDepartures,
        primaryGatewayCitySlug,
        itinerarySignature: null,
        lowestPricePkr,
        earliestUpcomingDepartureDate,
      }
      curatedEntries.push(curated)
      bySlug.set(cleanSlug.toLowerCase(), {
        slug: cleanSlug,
        canonicalPath: `/umrah-packages/${cleanSlug}`,
        canonicalSlug: cleanSlug,
        isCanonicalRepresentative: true,
        hasUpcomingDepartures,
        noIndex: false,
        followLinks: true,
        primaryGatewayCitySlug,
        evergreenHubPath,
        expiredRedirectPath: null,
      })
      continue
    }

    // Past-departure ephemeral date-hash package -> consolidate 308 into evergreen spoke (`Spec 0043` AC-3)
    if (!hasUpcomingDepartures) {
      bySlug.set(cleanSlug.toLowerCase(), {
        slug: cleanSlug,
        canonicalPath: evergreenHubPath,
        canonicalSlug: cleanSlug,
        isCanonicalRepresentative: false,
        hasUpcomingDepartures: false,
        noIndex: false,
        followLinks: true,
        primaryGatewayCitySlug,
        evergreenHubPath,
        expiredRedirectPath: evergreenHubPath,
      })
      continue
    }

    // Upcoming ephemeral date-hash package without positive retail price -> self-canonical noindex, nofollow (`Spec 0043` AC-3)
    if (lowestPricePkr === null || lowestPricePkr <= 0) {
      bySlug.set(cleanSlug.toLowerCase(), {
        slug: cleanSlug,
        canonicalPath: `/umrah-packages/${cleanSlug}`,
        canonicalSlug: cleanSlug,
        isCanonicalRepresentative: false,
        hasUpcomingDepartures: true,
        noIndex: true,
        followLinks: false,
        primaryGatewayCitySlug,
        evergreenHubPath,
        expiredRedirectPath: null,
      })
      continue
    }

    // Active upcoming priced ephemeral date-hash flight -> self-canonical `noindex, follow` (`Spec 0050` AC-1)
    bySlug.set(cleanSlug.toLowerCase(), {
      slug: cleanSlug,
      canonicalPath: `/umrah-packages/${cleanSlug}`,
      canonicalSlug: cleanSlug,
      isCanonicalRepresentative: false,
      hasUpcomingDepartures: true,
      noIndex: true,
      followLinks: true,
      primaryGatewayCitySlug,
      evergreenHubPath,
      expiredRedirectPath: null,
    })
  }

  return {
    indexable: curatedEntries,
    bySlug,
  }
}

interface RawCanonicalIndexSnapshot {
  packages: CanonicalPackageCandidateInput[]
  departures: CanonicalDepartureCandidateInput[]
}

async function fetchCanonicalIndexSnapshotRaw(): Promise<RawCanonicalIndexSnapshot> {
  const rawRows = await db
    .select({
      id: schema.umrahPackageOptions.id,
      slug: schema.umrahPackageOptions.slug,
      supplierId: schema.umrahPackageOptions.supplierId,
      totalMakkahNights: schema.umrahPackageOptions.totalMakkahNights,
      totalMadinahNights: schema.umrahPackageOptions.totalMadinahNights,
      sharingPkr: schema.umrahPackageOptions.sharingPkr,
      quintPkr: schema.umrahPackageOptions.quintPkr,
      quadPkr: schema.umrahPackageOptions.quadPkr,
      triplePkr: schema.umrahPackageOptions.triplePkr,
      doublePkr: schema.umrahPackageOptions.doublePkr,
      isLeadOption: schema.umrahPackageOptions.isLeadOption,
      isFeatured: schema.umrahPackageOptions.isFeatured,
      updatedAt: schema.umrahPackageOptions.updatedAt,
      flightGroupId: schema.umrahFlightGroups.id,
      packageMode: schema.umrahFlightGroups.packageMode,
      durationDays: schema.umrahFlightGroups.durationDays,
      airlineId: schema.umrahFlightGroups.airlineId,
      departureCityId: schema.umrahFlightGroups.departureCityId,
      departureDate: schema.umrahFlightGroups.departureDate,
      status: schema.umrahFlightGroups.status,
      fgUpdatedAt: schema.umrahFlightGroups.updatedAt,
    })
    .from(schema.umrahPackageOptions)
    .innerJoin(
      schema.umrahFlightGroups,
      eq(
        schema.umrahPackageOptions.flightGroupId,
        schema.umrahFlightGroups.id
      )
    )
    .where(
      and(
        eq(schema.umrahPackageOptions.isPublished, true),
        isNull(schema.umrahPackageOptions.archivedAt),
        isNull(schema.umrahFlightGroups.archivedAt)
      )
    )
    .orderBy(
      desc(schema.umrahPackageOptions.isFeatured),
      desc(schema.umrahPackageOptions.isLeadOption),
      asc(schema.umrahPackageOptions.leadPricePkr),
      asc(schema.umrahPackageOptions.slug)
    )

  const inactiveSupplierIds = await getInactiveSupplierIdSet(
    rawRows.map((p) => p.supplierId)
  )
  const rows =
    inactiveSupplierIds.size > 0
      ? rawRows.filter(
          (p) => !p.supplierId || !inactiveSupplierIds.has(p.supplierId)
        )
      : rawRows

  if (rows.length === 0) {
    return { packages: [], departures: [] }
  }

  const [stayLegRows, cityRows] = await Promise.all([
    fetchStayLegsChunked(rows.map((p) => p.id)),
    db
      .select({
        id: schema.departureCities.id,
        airportCode: schema.departureCities.airportCode,
      })
      .from(schema.departureCities),
  ])

  const hotelIds = Array.from(
    new Set(
      stayLegRows
        .map((leg) => leg.hotelId)
        .filter((id): id is string => Boolean(id))
    )
  )
  const hotelRows: Array<{ id: string; name: string }> = []
  for (let i = 0; i < hotelIds.length; i += STAY_LEG_QUERY_CHUNK_SIZE) {
    const chunk = hotelIds.slice(i, i + STAY_LEG_QUERY_CHUNK_SIZE)
    const batch = await db
      .select({
        id: schema.hotels.id,
        name: schema.hotels.name,
      })
      .from(schema.hotels)
      .where(inArray(schema.hotels.id, chunk))
    hotelRows.push(...batch)
  }

  const cityCodeById = new Map(cityRows.map((c) => [c.id, c.airportCode]))
  const hotelNameById = new Map(hotelRows.map((h) => [h.id, h.name]))
  const legsByOptId = new Map<string, PublicV2StayLegRow[]>()
  for (const leg of stayLegRows) {
    const list = legsByOptId.get(leg.packageOptionId) ?? []
    list.push(leg)
    legsByOptId.set(leg.packageOptionId, list)
  }

  const packages: CanonicalPackageCandidateInput[] = []
  const departures: CanonicalDepartureCandidateInput[] = []

  for (const p of rows) {
    const legs = legsByOptId.get(p.id) ?? []
    const makkahLeg = legs.find((l) => l.city === "makkah") ?? null
    const madinahLeg = legs.find((l) => l.city === "madinah") ?? null
    const totalNights = p.totalMakkahNights + p.totalMadinahNights
    const durationDays =
      p.durationDays && p.durationDays > 0
        ? p.durationDays
        : Math.max(1, totalNights > 0 ? totalNights + 1 : 1)

    packages.push({
      id: p.id,
      slug: p.slug,
      packageMode: p.packageMode,
      durationDays,
      airlineId: p.airlineId,
      makkahHotelId: makkahLeg?.hotelId ?? null,
      makkahHotelNameSnapshot: makkahLeg?.hotelNameSnapshot ?? null,
      makkahHotelName: makkahLeg?.hotelId
        ? (hotelNameById.get(makkahLeg.hotelId) ?? null)
        : null,
      madinahHotelId: madinahLeg?.hotelId ?? null,
      madinahHotelNameSnapshot: madinahLeg?.hotelNameSnapshot ?? null,
      madinahHotelName: madinahLeg?.hotelId
        ? (hotelNameById.get(madinahLeg.hotelId) ?? null)
        : null,
      sharingPricePkr: toSafeNonNegInt(p.sharingPkr),
      quintPricePkr: toSafeNonNegInt(p.quintPkr),
      quadPricePkr: toSafeNonNegInt(p.quadPkr),
      triplePricePkr: toSafeNonNegInt(p.triplePkr),
      doublePricePkr: toSafeNonNegInt(p.doublePkr),
      isFeatured: p.isFeatured,
      sortOrder: p.isLeadOption ? 0 : 1,
      updatedAt: p.updatedAt,
    })

    if (p.departureDate) {
      departures.push({
        packageId: p.id,
        departureDate: p.departureDate,
        status: p.status,
        airportCode: p.departureCityId
          ? (cityCodeById.get(p.departureCityId) ?? null)
          : null,
        sharingPriceOverridePkr: null,
        quintPriceOverridePkr: null,
        quadPriceOverridePkr: null,
        triplePriceOverridePkr: null,
        doublePriceOverridePkr: null,
        updatedAt: p.fgUpdatedAt,
      })
    }
  }

  return { packages, departures }
}

const loadCanonicalIndexSnapshotCached = createPublicCachedLoader(
  fetchCanonicalIndexSnapshotRaw,
  ["public-canonical-indexable-packages-v2"],
  {
    revalidate: 1800,
    tags: [PUBLIC_CACHE_TAGS.packages],
  }
)

const getCanonicalIndexResolutionCached = cache(
  async (): Promise<{
    indexable: CanonicalIndexablePackageEntry[]
    bySlug: Map<string, UmrahPackageSeoIndexingResolution>
  }> => {
    const raw = await loadCanonicalIndexSnapshotCached()
    return buildCanonicalPackageIndexResolution({
      packages: raw.packages,
      departures: raw.departures,
    })
  }
)

function parseDurationDaysFromFacetRedirect(
  redirectPath: string
): number | null {
  const match = /\/(\d+)-days$/i.exec(redirectPath.trim())
  if (!match?.[1]) return null
  const parsed = Number.parseInt(match[1], 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

/**
 * 13. Resolves canonical URL & indexability for any active `/umrah-packages/[slug]` (`Spec 0038` `AC-3`, `E-063`).
 * - Curated packages and canonical ephemeral representatives self-canonicalize with `noIndex: false`.
 * - Alternate-date ephemeral siblings point `canonicalPath` to their representative slug (`noIndex: false`).
 * - Past-departure or unpriced ephemeral packages point to `/umrah-packages/from-[city]` with `noIndex: true`.
 */
export const resolveUmrahPackageSeoIndexing = cache(
  async (
    slug: string,
    fallbackPkg?: PublicGroupPackageDto | null
  ): Promise<UmrahPackageSeoIndexingResolution> => {
    const cleanSlug = (slug || "").trim().toLowerCase()
    try {
      const resolved = await getCanonicalIndexResolutionCached()
      const hit = resolved.bySlug.get(cleanSlug)
      if (hit) {
        if (hit.expiredRedirectPath) {
          const checkedTarget = await resolveEvergreenSpokeWithMatrixCheck(
            hit.primaryGatewayCitySlug,
            fallbackPkg?.durationDays ??
              parseDurationDaysFromFacetRedirect(hit.expiredRedirectPath)
          )
          return {
            ...hit,
            canonicalPath: checkedTarget,
            expiredRedirectPath: checkedTarget,
          }
        }
        return hit
      }
    } catch {
      // Fall through to deterministic fallback below
    }

    if (!isEphemeralDateHashPackageSlug(cleanSlug)) {
      return {
        slug: cleanSlug,
        canonicalPath: `/umrah-packages/${cleanSlug}`,
        canonicalSlug: cleanSlug,
        isCanonicalRepresentative: true,
        hasUpcomingDepartures: true,
        noIndex: false,
        followLinks: true,
        primaryGatewayCitySlug: null,
        evergreenHubPath: null,
        expiredRedirectPath: null,
      }
    }

    if (fallbackPkg) {
      const todayPkt = getTodayPktIso()
      const hasUpcomingDepartures =
        fallbackPkg.packageMode === "land_only"
          ? fallbackPkg.departures.length === 0 ||
            fallbackPkg.departures.some(
              (d) => d.departureDate >= todayPkt && d.status !== "closed"
            )
          : fallbackPkg.departures.some(
              (d) => d.departureDate >= todayPkt && d.status !== "closed"
            )
      const primaryAirportCode =
        fallbackPkg.departures[0]?.departureCity?.airportCode ?? null
      const primaryGatewayCitySlug = inferGatewayCitySlugFromPackage(
        primaryAirportCode,
        cleanSlug
      )
      const evergreenTarget = await resolveEvergreenSpokeWithMatrixCheck(
        primaryGatewayCitySlug,
        fallbackPkg.durationDays
      )
      if (!hasUpcomingDepartures) {
        return {
          slug: cleanSlug,
          canonicalPath: evergreenTarget,
          canonicalSlug: cleanSlug,
          isCanonicalRepresentative: false,
          hasUpcomingDepartures: false,
          noIndex: false,
          followLinks: true,
          primaryGatewayCitySlug,
          evergreenHubPath: evergreenTarget,
          expiredRedirectPath: evergreenTarget,
        }
      }
      return {
        slug: cleanSlug,
        canonicalPath: `/umrah-packages/${cleanSlug}`,
        canonicalSlug: cleanSlug,
        isCanonicalRepresentative: false,
        hasUpcomingDepartures: true,
        noIndex: true,
        followLinks: true,
        primaryGatewayCitySlug,
        evergreenHubPath: evergreenTarget,
        expiredRedirectPath: null,
      }
    }

    const fallbackCitySlug = inferGatewayCitySlugFromPackage(null, cleanSlug)
    return {
      slug: cleanSlug,
      canonicalPath: `/umrah-packages/${cleanSlug}`,
      canonicalSlug: cleanSlug,
      isCanonicalRepresentative: false,
      hasUpcomingDepartures: true,
      noIndex: true,
      followLinks: true,
      primaryGatewayCitySlug: fallbackCitySlug,
      evergreenHubPath: resolveEvergreenSpokeForExpiredPackage(fallbackCitySlug),
      expiredRedirectPath: null,
    }
  }
)
