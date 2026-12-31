import type {
  FlightSegmentsJson,
  GdsBaggageJson,
  GdsFareRulesJson,
} from "@/db/schema/jsonb-parsers"
import type {
  CabinClass,
  RateLimitCooldownStatus,
  RateLimitOwner,
  VendorAdapter,
} from "@/db/schema/shared-enums"
import type { D17SlotDecision } from "@/lib/v2-engine/types"

/**
 * All non-manual MCP daemon adapters (`:8788`–`:8799`).
 * Note: `travelsnetwork_gds` shares the `travelnetwork_mcp` `:8795` daemon.
 */
export type McpDaemonAdapter = Exclude<VendorAdapter, "manual">

export type McpRpcErrorKind =
  | "timeout"
  | "offline"
  | "cooldown"
  | "auth_required"
  | "http_error"
  | "invalid_host"
  | "invalid_response"

export interface McpDaemonEndpointConfig {
  readonly adapter: McpDaemonAdapter
  readonly host: string
  readonly port: number
  readonly mcpHomeDir: string
  readonly tokenFile: string
  readonly tokenHeader: string
  readonly healthName: string
  readonly timeoutMs: number
}

export type McpRpcResult<T = unknown> =
  | {
      readonly ok: true
      readonly data: T
      readonly latencyMs: number
    }
  | {
      readonly ok: false
      readonly errorKind: McpRpcErrorKind
      readonly statusCode?: number
      readonly retryAfterSeconds?: number
      readonly message: string
      readonly latencyMs: number
    }

/**
 * Strictly bounded 4-engine Live GDS/NDC triad (`D-03`, `SG-V2-06`).
 * `amaarshoaib_mcp` is permanently excluded from Live GDS search.
 */
export type LiveGdsEngineAdapter =
  | "travelsnetwork_gds"
  | "alsaboor_mcp"
  | "tfc_mcp"
  | "kpt_mcp"

export type LiveGdsTripType = "one_way" | "round_trip" | "multi_city"

export interface LiveGdsLegInput {
  readonly from: string
  readonly to: string
  readonly date: string
}

export interface LiveGdsSearchQuery {
  readonly tripType: LiveGdsTripType
  readonly origin?: string
  readonly destination?: string
  readonly departureDate?: string
  readonly returnDate?: string
  readonly legs?: readonly LiveGdsLegInput[]
  readonly adults: number
  readonly children?: number
  readonly infants?: number
  readonly cabin: CabinClass
  readonly directOnly?: boolean
  readonly maxStops?: number
  readonly airline?: string
  readonly limit?: number
  readonly includeKpt?: boolean
  readonly includeAltDates?: boolean
  readonly forceRefresh?: boolean
}

export interface NormalizedLiveGdsQuery {
  readonly tripType: LiveGdsTripType
  readonly origin: string
  readonly destination: string
  readonly departureDate: string
  readonly returnDate: string | null
  readonly legs: readonly LiveGdsLegInput[]
  readonly adults: number
  readonly children: number
  readonly infants: number
  readonly cabin: CabinClass
  readonly directOnly: boolean
  readonly maxStops: number | null
  readonly airline: string | null
  readonly limit: number
  readonly includeKpt: boolean
  readonly includeAltDates: boolean
}

export type LiveGdsEngineStatusCode =
  | "ok"
  | "cooldown"
  | "timeout"
  | "offline"
  | "skipped"
  | "error"

export interface LiveGdsEngineStatus {
  readonly adapter: LiveGdsEngineAdapter
  readonly label: string
  readonly status: LiveGdsEngineStatusCode
  readonly offerCount: number
  readonly latencyMs: number
  readonly reason?: string
  readonly retryAfterMs?: number
}

export interface StaffRedactedLiveGdsEngineStatus {
  readonly label: string
  readonly status: LiveGdsEngineStatusCode
  readonly offerCount: number
  readonly latencyMs: number
  readonly reason?: string
  readonly retryAfterMs?: number
}

export interface LiveGdsFareRulesLookup {
  readonly countId: number
  readonly bin: number
  readonly itIdx: number
  readonly fareId: number
}

export interface LiveGdsAlternativeOffer {
  readonly providerAdapter: LiveGdsEngineAdapter
  readonly providerLabel: string
  readonly providerTag: string | null
  readonly grossFarePkr: number
  readonly commissionPercent: number
  readonly commissionDeductionPkr: number
  readonly netPayablePkr: number
  readonly suggestedRetailPkr: number
  readonly marginPkr: number
  readonly holdTtlMinutes: number | null
  readonly fareRulesLookup: LiveGdsFareRulesLookup | null
}

export interface LiveGdsOfferBase {
  readonly offerToken: string
  readonly dedupKey: string
  readonly source: "gds" | "ndc" | null
  readonly tripType: LiveGdsTripType
  readonly cabinClass: CabinClass
  readonly originCode: string
  readonly destinationCode: string
  readonly departureDate: string
  readonly returnDate: string | null
  readonly airlineIata: string
  readonly airlineName: string
  readonly allCarriers: readonly string[]
  readonly flightNumbers: readonly string[]
  readonly totalStops: number
  readonly totalLayoverMins: number | null
  readonly totalDurationMins: number | null
  readonly segmentsJson: FlightSegmentsJson
  readonly baggageJson: GdsBaggageJson
  readonly brand: string | null
  readonly refundable: boolean | null
  readonly mealIncluded: boolean | null
  readonly holdTtlMinutes: number | null
  readonly currency: "PKR"
  readonly suggestedRetailPkr: number
  readonly belowMinMargin: boolean
  readonly fareRulesLookup: LiveGdsFareRulesLookup | null
  readonly fareRulesJson: GdsFareRulesJson | null
  readonly capturedAtIso: string
  readonly expiresAtIso: string
  readonly portalLabelMismatched?: boolean
}

export interface LiveGdsOffer extends LiveGdsOfferBase {
  readonly providerAdapter: LiveGdsEngineAdapter
  readonly providerLabel: string
  readonly providerTag: string | null
  readonly grossFarePkr: number
  readonly commissionPercent: number
  readonly commissionDeductionPkr: number
  readonly netPayablePkr: number
  readonly marginPkr: number
  readonly cheapestEngineSavingsPkr: number | null
  readonly alternativeEngineOffers: readonly LiveGdsAlternativeOffer[]
}

export type StaffRedactedLiveGdsOffer = LiveGdsOfferBase

export interface StoredLiveGdsOfferSnapshot {
  readonly offer: LiveGdsOffer
  readonly storedAtMs: number
  readonly expiresAtMs: number
  readonly isRoundTrip: boolean
  readonly isMultiCity: boolean
}

export interface LiveGdsSearchResponse {
  readonly query: NormalizedLiveGdsQuery
  readonly cacheKey: string
  readonly fromCache: boolean
  readonly capturedAtIso: string
  readonly totalRawOffers: number
  readonly offers: readonly LiveGdsOffer[]
  readonly engineStatuses: readonly LiveGdsEngineStatus[]
  readonly altDates7d?: Readonly<Record<string, number>>
  readonly refundabilityNote?: string | null
}

export interface SuperAdminLiveGdsSearchResponse extends LiveGdsSearchResponse {
  readonly redacted: false
}

export type StaffRedactedLiveGdsQuery = Omit<
  NormalizedLiveGdsQuery,
  "includeKpt"
>

export interface StaffRedactedLiveGdsSearchResponse {
  readonly redacted: true
  readonly query: StaffRedactedLiveGdsQuery
  readonly cacheKey: string
  readonly fromCache: boolean
  readonly capturedAtIso: string
  readonly totalRawOffers: number
  readonly offers: readonly StaffRedactedLiveGdsOffer[]
  readonly engineStatuses: readonly StaffRedactedLiveGdsEngineStatus[]
  readonly altDates7d?: Readonly<Record<string, number>>
  readonly refundabilityNote?: string | null
}

export type RedactedLiveGdsSearchResponse =
  | SuperAdminLiveGdsSearchResponse
  | StaffRedactedLiveGdsSearchResponse

export interface LiveGdsCalendarInput {
  readonly origin: string
  readonly destination: string
  readonly tripType?: "one_way" | "oneway" | "round_trip"
  readonly stage?: "dep" | "ret"
  readonly month: string
  readonly depDateIso: string
  readonly stayDays?: number
  readonly cabin?: CabinClass
}

export interface LiveGdsCalendarResponse {
  readonly origin: string
  readonly destination: string
  readonly tripType: "oneway" | "round_trip"
  readonly stage: "dep" | "ret"
  readonly month: string
  readonly fares: Readonly<Record<string, number>>
  readonly minPricePkr: number | null
  readonly capturedAtIso: string
  readonly unavailableReason?: string
}

export interface LiveGdsFareRulesInput {
  readonly countId: number
  readonly bin: number
  readonly itIdx: number
  readonly fareId: number
  readonly forceLive?: boolean
}

export interface LiveGdsFareRulePenalty {
  readonly label: string
  readonly amountText: string
  readonly amountPkr: number | null
  readonly phase?: string
}

export interface LiveGdsFareRulesResponse {
  readonly fareRulesJson: GdsFareRulesJson
  readonly penalties: readonly LiveGdsFareRulePenalty[]
  readonly baggageText: readonly string[]
  readonly brands: readonly string[]
  readonly fareBasis: readonly string[]
  readonly rbds: readonly string[]
  readonly isNdc: boolean | null
  readonly capturedAtIso: string
  readonly unavailableReason?: string
}

export interface LiveGdsSlotGate {
  acquire(
    adapter: McpDaemonAdapter,
    callerKind: RateLimitOwner,
    nowMs: number
  ): Promise<D17SlotDecision>
  releaseOk(adapter: McpDaemonAdapter, nowMs: number): Promise<void>
  releaseError(
    adapter: McpDaemonAdapter,
    status: RateLimitCooldownStatus,
    info: {
      readonly retryAfterSeconds?: number | null
      readonly reason?: string | null
      readonly nowMs: number
    }
  ): Promise<void>
  releaseLease?(adapter: McpDaemonAdapter, nowMs: number): Promise<void>
}
