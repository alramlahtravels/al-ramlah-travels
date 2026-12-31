import type {
  AirlineValidationFlagsJson,
  D17RatePolicyJson,
  FlightSegmentJson,
  FlightSegmentsJson,
  RoomOccupancyRules,
  ScheduleSnapshotJson,
  SupplyRoleByVerticalJson,
  SupplyRoleLevel,
} from "@/db/schema/jsonb-parsers"
import type {
  DateScope,
  GroupDepartureStatus,
  HotelPricingBasis,
  HotelRoomKind,
  HotelTaxMode,
  HygieneStatus,
  InfantPolicy,
  InventoryClosedReason,
  InventoryVisibilityMode,
  MarkupMode,
  PropertyGuarantee,
  RateCurrency,
  RateLimitCooldownStatus,
  RateLimitOwner,
  SeatFulfillmentMode,
  TransportRateBookingMode,
  TransportServiceKind,
  UmrahOptionTier,
  UmrahPackageMode,
  VendorAdapter,
  VendorPriceBasis,
  VisaBundleType,
  VisaDurationBand,
} from "@/db/schema/shared-enums"

export type {
  AirlineValidationFlagsJson,
  D17RatePolicyJson,
  DateScope,
  FlightSegmentJson,
  FlightSegmentsJson,
  GroupDepartureStatus,
  HotelPricingBasis,
  HotelRoomKind,
  HotelTaxMode,
  HygieneStatus,
  InfantPolicy,
  InventoryClosedReason,
  InventoryVisibilityMode,
  MarkupMode,
  PropertyGuarantee,
  RateCurrency,
  RateLimitCooldownStatus,
  RateLimitOwner,
  RoomOccupancyRules,
  ScheduleSnapshotJson,
  SeatFulfillmentMode,
  SupplyRoleByVerticalJson,
  SupplyRoleLevel,
  TransportRateBookingMode,
  TransportServiceKind,
  UmrahOptionTier,
  UmrahPackageMode,
  VendorAdapter,
  VendorPriceBasis,
  VisaBundleType,
  VisaDurationBand,
}

export type V2Vertical =
  | "packages_with_flight"
  | "packages_land_only"
  | "group_tickets"
  | "hotel_rates"
  | "visa_rates"
  | "transport_rates"
  | "live_gds"

export type V2SupplyRole = SupplyRoleLevel

export type V2PackageCommissionScope =
  | "none"
  | "all_complete_packages"
  | "upsky_comtype_1_only"

export interface D17Policy extends D17RatePolicyJson {
  readonly rollingWindowMs: number
  readonly leaseDurationMs: number
  readonly gdsYieldLockMs: number
  readonly windowStartPkt: string
  readonly windowEndPkt: string
  readonly defaultCooldownMs: number
  readonly saerReloadCooldownMs: number
  readonly maxCallsPerDay: number | null
  readonly gdsMaxCallsPerHour: number | null
}

export interface V2CommissionSchedule {
  readonly umrahPackagePkr: number
  readonly umrahPackageScope: V2PackageCommissionScope
  readonly umrahCwbPkr: number
  readonly umrahInfantPkr: number
  readonly groupTicketUmrahPkr: number
  readonly groupTicketOtherPkr: number
  readonly liveGdsBaseCommissionPercent: number
  readonly liveGdsCommissionCarriers: readonly string[]
}

export interface V2VendorPolicy {
  readonly adapter: VendorAdapter
  readonly slug: string
  readonly displayName: string
  readonly codePrefix: string
  readonly defaultPort: number | null
  readonly priorityRank: number
  readonly defaultPriceBasis: VendorPriceBasis
  readonly seatFulfillmentMode: SeatFulfillmentMode
  readonly bankSettlementReady: boolean
  readonly holdPolicySummary: string | null
  readonly requiresPortal2fa: boolean
  readonly supplyRoleByVertical: Readonly<Record<V2Vertical, V2SupplyRole>>
  readonly d17: D17Policy
  readonly commission: V2CommissionSchedule
  readonly defaultUmrahMarkupMode: MarkupMode
  readonly defaultUmrahMarkupValue: number
  readonly defaultTicketMarkupMode: MarkupMode
  readonly defaultTicketMarkupValue: number
  readonly defaultInfantMarkupValue: number
  readonly defaultCwbMarkupValue: number
}

export interface D17StateSnapshot {
  readonly rollingHourTimestamps: readonly number[]
  readonly dailyCallCount: number
  readonly dailyBucketPktDate: string | null
  readonly lastCallAtMs: number | null
  readonly cooldownUntilMs: number | null
  readonly cooldownStatus: RateLimitCooldownStatus | null
  readonly cooldownReason: string | null
  readonly inFlightOwner: RateLimitOwner | null
  readonly inFlightLeaseUntilMs: number | null
  readonly activeGdsLockUntilMs: number | null
}

export type D17BlockReason =
  | "cooldown"
  | "outside_pkt_window"
  | "reload_window"
  | "gds_lock_active"
  | "in_flight_lease"
  | "hourly_cap"
  | "daily_cap"

export type D17SlotDecision =
  | {
      readonly allowed: true
      readonly waitMs: number
      readonly leaseUntilMs: number
      readonly activeGdsLockUntilMs: number | null
      readonly rollingCount: number
      readonly remainingHourlyBudget: number
    }
  | {
      readonly allowed: false
      readonly reason: D17BlockReason
      readonly retryAfterMs: number
      readonly untilMs: number | null
    }

export type QuarantineCode =
  | "INVALID_MONGO_OBJECT_ID"
  | "MCT_GMS_RESOLD"
  | "PAST_DEPARTURE_DATE"
  | "TOO_SOON_DEPARTURE"
  | "INVERTED_DATES"
  | "PRICE_BELOW_MIN_5000"
  | "VISA_PRICE_TYPO_CAP"
  | "SYNTHETIC_HOTEL_NAME"
  | "CURRENCY_ANOMALY"
  | "CARRIER_PREFIX_MISMATCH"
  | "STAY_NIGHTS_SPAN_MISMATCH"
  | "MISSING_REQUIRED_FIELD"
  | "PRIVATE_OR_FORBIDDEN_ROW"
  | "ALL_TIERS_INVALID"

export type QuarantineResult<T> =
  | {
      readonly ok: true
      readonly value: T
      readonly warnings: readonly string[]
    }
  | {
      readonly ok: false
      readonly reason: string
      readonly code: QuarantineCode
      readonly warnings: readonly string[]
    }

// ==========================================
// RAW VENDOR DTOs
// ==========================================

export interface RawVendorFlightLeg {
  readonly leg?: number
  readonly carrierIata?: string | null
  readonly carrierName?: string | null
  readonly flightNumber?: string | null
  readonly originCode?: string | null
  readonly destinationCode?: string | null
  readonly departureDate?: string | null
  readonly departureTime?: string | null
  readonly arrivalDate?: string | null
  readonly arrivalTime?: string | null
  readonly arrivesNextDay?: boolean | null
  readonly equipment?: string | null
  readonly baggage?: string | null
}

export interface RawVendorFlightGroup {
  readonly adapter: VendorAdapter
  readonly vendorExternalRef: string
  readonly upstreamSource?: string | null
  readonly packageMode?: UmrahPackageMode
  readonly gmsId?: number | string | null
  readonly internalStatus?: string | null
  readonly mongoId?: string | null
  readonly airlineCode?: string | null
  readonly airlineName?: string | null
  readonly originCode?: string | null
  readonly arrivalAirportCode?: string | null
  readonly departureDate?: string | null
  readonly returnDate?: string | null
  readonly durationDays?: number | null
  readonly outboundFlightNo?: string | null
  readonly outboundDepTime?: string | null
  readonly outboundArrTime?: string | null
  readonly outboundArrivesNextDay?: boolean | null
  readonly returnFlightNo?: string | null
  readonly returnDepTime?: string | null
  readonly returnArrTime?: string | null
  readonly returnArrivesNextDay?: boolean | null
  readonly stopsCount?: number | null
  readonly viaAirportCode?: string | null
  readonly outboundLegs?: readonly RawVendorFlightLeg[] | null
  readonly returnLegs?: readonly RawVendorFlightLeg[] | null
  readonly baggageRaw?: string | null
  readonly outboundBaggageKg?: number | null
  readonly returnBaggageKg?: number | null
  readonly handCarryKg?: number | null
  readonly inFlightMealIncluded?: boolean | string | null
  readonly totalSeats?: number | null
  readonly vendorAvailableSeats?: number | null
  readonly seatsPlus?: boolean | null
  readonly videoUrl?: string | null
  readonly [extra: string]: unknown
}

export interface RawVendorStayLeg {
  readonly legOrder?: number
  readonly city: "makkah" | "madinah"
  readonly hotelName: string
  readonly vendorHotelRef?: string | null
  readonly stars?: number | null
  readonly distanceMeters?: number | null
  readonly isVerifiedHaramFront?: boolean | null
  readonly isShuttle?: boolean | null
  readonly orSimilar?: boolean | null
  readonly nights: number
  readonly checkInDate?: string | null
  readonly checkOutDate?: string | null
}

export interface RawVendorPackageOption {
  readonly adapter: VendorAdapter
  readonly vendorExternalRef: string
  readonly rawOptionRef?: string | null
  readonly optionCode?: string | null
  readonly title: string
  readonly tier?: UmrahOptionTier | null
  readonly upstreamSource?: string | null
  readonly packageMode?: UmrahPackageMode
  readonly gmsId?: number | string | null
  readonly internalStatus?: string | null
  readonly mongoId?: string | null
  readonly departureDate?: string | null
  readonly returnDate?: string | null
  readonly durationDays?: number | null
  readonly comTypeFlag?: number | null
  readonly ziarat?: boolean | null
  readonly giftedInclusions?: readonly string[] | null
  readonly inclusions?: readonly string[] | null
  readonly freeGifts?: readonly string[] | null
  readonly hotelMealPlan?: string | null
  readonly includesVisa?: boolean | null
  readonly includesTransport?: boolean | null
  readonly visaType?: string | null
  readonly visaRoute?: string | null
  readonly inFlightMealIncluded?: boolean | string | null
  readonly sharingPkr?: number | null
  readonly quintPkr?: number | null
  readonly quadPkr?: number | null
  readonly triplePkr?: number | null
  readonly doublePkr?: number | null
  readonly cwbPkr?: number | null
  readonly infantPkr?: number | null
  readonly stayLegs: readonly RawVendorStayLeg[]
  readonly roomOccupancyRules?: Partial<RoomOccupancyRules> | null
  readonly videoUrl?: string | null
  readonly [extra: string]: unknown
}

export interface RawVendorGroupTicket {
  readonly adapter: VendorAdapter
  readonly vendorExternalRef: string
  readonly ticketCode?: string | null
  readonly category?:
    | "umrah"
    | "ksa_one_way"
    | "uae_one_way"
    | "gulf_other"
    | "uk_other"
  readonly upstreamSource?: string | null
  readonly gmsId?: number | string | null
  readonly internalStatus?: string | null
  readonly isRoundTrip?: boolean | null
  readonly airlineCode?: string | null
  readonly airlineName?: string | null
  readonly originCode?: string | null
  readonly destinationCode?: string | null
  readonly sector?: string | null
  readonly outboundFlightNo?: string | null
  readonly outboundDate?: string | null
  readonly outboundDepTime?: string | null
  readonly outboundArrTime?: string | null
  readonly outboundArrivesNextDay?: boolean | null
  readonly returnFlightNo?: string | null
  readonly returnDate?: string | null
  readonly returnDepTime?: string | null
  readonly returnArrTime?: string | null
  readonly returnArrivesNextDay?: boolean | null
  readonly outboundLegs?: readonly RawVendorFlightLeg[] | null
  readonly returnLegs?: readonly RawVendorFlightLeg[] | null
  readonly baggageRaw?: string | null
  readonly outboundBaggageKg?: number | null
  readonly returnBaggageKg?: number | null
  readonly handCarryKg?: number | null
  readonly mealIncluded?: boolean | string | null
  readonly allowsChildren?: boolean | null
  readonly allowsInfants?: boolean | null
  readonly adultPricePkr?: number | null
  readonly childPricePkr?: number | null
  readonly infantPricePkr?: number | null
  readonly totalSeats?: number | null
  readonly vendorAvailableSeats?: number | null
  readonly seatsPlus?: boolean | null
  readonly airlineValidationFlags?: AirlineValidationFlagsJson | null
  readonly [extra: string]: unknown
}

export interface RawVendorHotelRateCard {
  readonly adapter: VendorAdapter
  readonly vendorRateRef: string
  readonly city: "makkah" | "madinah"
  readonly hotelName: string
  readonly poolLabel?: string | null
  readonly zoneDistanceMaxMeters?: number | null
  readonly isVerifiedHaramFront?: boolean | null
  readonly isShuttle?: boolean | null
  readonly orSimilar?: boolean | null
  readonly vendorRoomLabel?: string | null
  readonly roomKind: HotelRoomKind
  readonly minOccupancy?: number | null
  readonly maxOccupancy?: number | null
  readonly pricingBasis: HotelPricingBasis
  readonly mealPlan?: "room_only" | "breakfast" | "half_board" | "full_board"
  readonly currency: RateCurrency
  readonly vendorPayableAmount: number
  readonly taxMode?: HotelTaxMode
  readonly taxMultiplier?: number | null
  readonly vendorRoePkrPerSar?: number | null
  readonly dateScope?: DateScope | null
  readonly validFrom?: string | null
  readonly validUntil?: string | null
  readonly weekdayMask?: number | null
  readonly isPeakOverride?: boolean | null
  readonly [extra: string]: unknown
}

export interface RawVendorVisaRateCard {
  readonly adapter: VendorAdapter
  readonly vendorRateRef: string
  readonly visaBundleType?: VisaBundleType
  readonly durationBand: VisaDurationBand
  readonly currency: RateCurrency
  readonly adultPayable: number
  readonly childPayable?: number | null
  readonly infantPayable?: number | null
  readonly vendorRoePkrPerSar?: number | null
  readonly retailStandalonePkr?: number | null
  readonly dateScope?: DateScope
  readonly validFrom?: string | null
  readonly validUntil?: string | null
  readonly isPeakOverride?: boolean
  readonly label?: string | null
  readonly [extra: string]: unknown
}

export interface RawVendorTransportRateCard {
  readonly adapter: VendorAdapter
  readonly vendorRateRef: string
  readonly serviceKind?: TransportServiceKind
  readonly routeCode?: string | null
  readonly routeLabel: string
  readonly originCity?: string | null
  readonly destinationCity?: string | null
  readonly isDirected?: boolean
  readonly vehicleLabel: string
  readonly bookingMode?: TransportRateBookingMode
  readonly currency: RateCurrency
  readonly vendorPayableAmount: number
  readonly vendorRoePkrPerSar?: number | null
  readonly dateScope?: DateScope
  readonly validFrom?: string | null
  readonly validUntil?: string | null
  readonly isPeakOverride?: boolean
  readonly [extra: string]: unknown
}

// ==========================================
// NORMALIZED DOMAIN DTOs
// ==========================================

export interface NormalizedFlightGroup {
  readonly adapter: VendorAdapter
  readonly vendorExternalRef: string
  readonly upstreamSource: string | null
  readonly canonicalFlightKey: string | null
  readonly packageMode: UmrahPackageMode
  readonly airlineCode: string | null
  readonly airlineNameSnapshot: string | null
  readonly originCode: string | null
  readonly arrivalAirportCode: string | null
  readonly departureDate: string | null
  readonly returnDate: string | null
  readonly durationDays: number | null
  readonly outboundFlightNo: string | null
  readonly outboundDepTime: string | null
  readonly outboundArrTime: string | null
  readonly outboundArrivesNextDay: boolean
  readonly returnFlightNo: string | null
  readonly returnDepTime: string | null
  readonly returnArrTime: string | null
  readonly returnArrivesNextDay: boolean
  readonly isDirect: boolean
  readonly stopsCount: number
  readonly viaAirportCode: string | null
  readonly segmentsJson: FlightSegmentsJson | null
  readonly outboundBaggageKg: number | null
  readonly returnBaggageKg: number | null
  readonly handCarryKg: number | null
  readonly baggageLabel: string | null
  readonly inFlightMealIncluded: boolean | null
  readonly totalSeats: number
  readonly vendorAvailableSeats: number | null
  readonly seatsPlus: boolean
}

export interface NormalizedStayLeg {
  readonly legOrder: number
  readonly city: "makkah" | "madinah"
  readonly hotelNameSnapshot: string
  readonly canonicalHotelKey: string
  readonly vendorHotelRef: string | null
  readonly starsSnapshot: number | null
  readonly distanceMetersSnapshot: number | null
  readonly isShuttle: boolean
  readonly propertyGuarantee: PropertyGuarantee
  readonly nights: number
  readonly checkInDate: string | null
  readonly checkOutDate: string | null
}

export interface NormalizedPackageOption {
  readonly adapter: VendorAdapter
  readonly vendorExternalRef: string
  readonly rawOptionRef: string | null
  readonly optionCode: string | null
  readonly title: string
  readonly tier: UmrahOptionTier
  readonly upstreamSource: string | null
  readonly packageMode: UmrahPackageMode
  readonly comTypeFlag: number | null
  readonly totalMakkahNights: number
  readonly totalMadinahNights: number
  readonly hotelMealPlan: "room_only" | "breakfast" | "half_board" | "full_board"
  readonly includesVisa: boolean
  readonly includesTransport: boolean
  readonly includesZiyarat: boolean
  readonly includesZamzam: false
  readonly giftedInclusions: readonly string[]
  readonly inFlightMealIncluded: boolean | null
  readonly rawSharingPkr: number | null
  readonly rawQuintPkr: number | null
  readonly rawQuadPkr: number | null
  readonly rawTriplePkr: number | null
  readonly rawDoublePkr: number | null
  readonly rawCwbPkr: number | null
  readonly rawInfantPkr: number | null
  readonly stayLegs: readonly NormalizedStayLeg[]
  readonly roomOccupancyRules: RoomOccupancyRules
}

export interface NormalizedGroupTicket {
  readonly adapter: VendorAdapter
  readonly vendorExternalRef: string
  readonly ticketCode: string | null
  readonly category:
    | "umrah"
    | "ksa_one_way"
    | "uae_one_way"
    | "gulf_other"
    | "uk_other"
  readonly upstreamSource: string | null
  readonly canonicalTicketKey: string
  readonly isRoundTrip: boolean
  readonly airlineCode: string
  readonly airlineNameSnapshot: string
  readonly originCode: string
  readonly destinationCode: string
  readonly sector: string
  readonly outboundFlightNo: string
  readonly outboundDate: string
  readonly outboundDepTime: string | null
  readonly outboundArrTime: string | null
  readonly outboundArrivesNextDay: boolean
  readonly returnFlightNo: string | null
  readonly returnDate: string | null
  readonly returnDepTime: string | null
  readonly returnArrTime: string | null
  readonly returnArrivesNextDay: boolean
  readonly isDirect: boolean
  readonly stopsCount: number
  readonly viaAirportCode: string | null
  readonly segmentsJson: FlightSegmentsJson | null
  readonly baggageAllowance: string | null
  readonly outboundBaggageKg: number | null
  readonly returnBaggageKg: number | null
  readonly handCarryKg: number | null
  readonly mealIncluded: boolean | null
  readonly allowsChildren: boolean
  readonly allowsInfants: boolean
  readonly infantPolicy: InfantPolicy
  readonly rawAdultPricePkr: number
  readonly rawChildPricePkr: number | null
  readonly rawInfantPricePkr: number | null
  readonly totalSeats: number
  readonly vendorAvailableSeats: number | null
  readonly seatsPlus: boolean
  readonly airlineValidationFlags: AirlineValidationFlagsJson | null
}

export interface NormalizedHotelRateCard {
  readonly adapter: VendorAdapter
  readonly vendorRateRef: string
  readonly city: "makkah" | "madinah"
  readonly hotelName: string
  readonly canonicalHotelKey: string
  readonly poolLabel: string | null
  readonly zoneDistanceMaxMeters: number | null
  readonly isShuttle: boolean
  readonly vendorRoomLabel: string | null
  readonly roomKind: HotelRoomKind
  readonly minOccupancy: number
  readonly maxOccupancy: number
  readonly pricingBasis: HotelPricingBasis
  readonly mealPlan: "room_only" | "breakfast" | "half_board" | "full_board"
  readonly propertyGuarantee: PropertyGuarantee
  readonly currency: RateCurrency
  readonly vendorPayableAmount: number
  readonly taxMode: HotelTaxMode
  readonly taxMultiplier: number
  readonly vendorRoePkrPerSar: number | null
  readonly dateScope: DateScope
  readonly validFrom: string | null
  readonly validUntil: string | null
  readonly weekdayMask: number
  readonly isPeakOverride: boolean
}

export interface NormalizedVisaRateCard {
  readonly adapter: VendorAdapter
  readonly vendorRateRef: string
  readonly visaBundleType: VisaBundleType
  readonly durationBand: VisaDurationBand
  readonly currency: RateCurrency
  readonly adultPayable: number
  readonly childPayable: number | null
  readonly infantPayable: number | null
  readonly vendorRoePkrPerSar: number | null
  readonly retailStandalonePkr: number | null
  readonly dateScope: DateScope
  readonly validFrom: string | null
  readonly validUntil: string | null
  readonly isPeakOverride: boolean
}

export interface NormalizedTransportRateCard {
  readonly adapter: VendorAdapter
  readonly vendorRateRef: string
  readonly serviceKind: TransportServiceKind
  readonly routeCode: string | null
  readonly routeLabel: string
  readonly originCity: string | null
  readonly destinationCity: string | null
  readonly isDirected: boolean
  readonly vehicleLabel: string
  readonly normalizedVehicleLabel: string
  readonly bookingMode: TransportRateBookingMode
  readonly currency: RateCurrency
  readonly vendorPayableAmount: number
  readonly vendorRoePkrPerSar: number | null
  readonly dateScope: DateScope
  readonly validFrom: string | null
  readonly validUntil: string | null
  readonly isPeakOverride: boolean
}

// ==========================================
// SCHEDULE DIFF (`SAER-WIN-01`)
// ==========================================

export interface ScheduleSnapshot {
  readonly outboundFlightNo?: string | null
  readonly departureDate?: string | null
  readonly outboundDepTime?: string | null
  readonly outboundArrTime?: string | null
  readonly outboundArrivesNextDay?: boolean | null
  readonly returnFlightNo?: string | null
  readonly returnDate?: string | null
  readonly returnDepTime?: string | null
  readonly returnArrTime?: string | null
  readonly returnArrivesNextDay?: boolean | null
  readonly viaAirportCode?: string | null
  readonly segments?: FlightSegmentsJson | null
}

export type ScheduleDiffField =
  | "outboundFlightNo"
  | "departureDate"
  | "outboundDepTime"
  | "returnFlightNo"
  | "returnDate"
  | "returnDepTime"

export interface ScheduleDiffResult {
  readonly changed: boolean
  readonly changedFields: readonly ScheduleDiffField[]
  readonly oldSchedule: ScheduleSnapshotJson
  readonly newSchedule: ScheduleSnapshotJson
}
