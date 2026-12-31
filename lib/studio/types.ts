import type { GeneratedDocTemplateKind } from "@/db/schema/shared-enums"

export type StudioTemplateKind = GeneratedDocTemplateKind

export type StudioRoomColumn =
  | "sharing"
  | "quint"
  | "quad"
  | "triple"
  | "double"
  | "cwb"
  | "infant"

export type StudioAspectRatio =
  | "1080x1520"
  | "1080x1350"
  | "1080x1920"
  | "a4"

export type StudioPosterAspectRatio = Exclude<StudioAspectRatio, "a4">

export type StudioMealPlan =
  | "room_only"
  | "breakfast"
  | "half_board"
  | "full_board"

export const STUDIO_ROOM_COLUMNS: readonly StudioRoomColumn[] = [
  "sharing",
  "quint",
  "quad",
  "triple",
  "double",
  "cwb",
  "infant",
] as const

export const DEFAULT_STUDIO_ROOM_COLUMNS: readonly StudioRoomColumn[] = [
  "sharing",
  "quad",
  "triple",
  "double",
] as const

export const STUDIO_ROOM_COLUMN_META: Readonly<
  Record<
    StudioRoomColumn,
    { readonly label: string; readonly sublabel: string; readonly short: string }
  >
> = {
  sharing: { label: "SHARING", sublabel: "Per Person", short: "SHARING" },
  quint: { label: "QUINT", sublabel: "5 Bed Room", short: "QUINT" },
  quad: { label: "QUAD", sublabel: "4 Bed Room", short: "QUAD" },
  triple: { label: "TRIPLE", sublabel: "3 Bed Room", short: "TRIPLE" },
  double: { label: "DOUBLE", sublabel: "2 Bed Room", short: "DOUBLE" },
  cwb: { label: "CHILD", sublabel: "No Bed", short: "CWB" },
  infant: { label: "INFANT", sublabel: "0-2 Yrs", short: "INFANT" },
}

export const STUDIO_ASPECT_DIMENSIONS: Readonly<
  Record<
    StudioPosterAspectRatio,
    { readonly width: number; readonly height: number }
  >
> = {
  "1080x1520": { width: 1080, height: 1520 },
  "1080x1350": { width: 1080, height: 1350 },
  "1080x1920": { width: 1080, height: 1920 },
}

export interface StudioBrandContact {
  readonly agencyName?: string
  readonly tagline?: string
  readonly phoneDisplay: string
  readonly email?: string | null
  readonly website: string
  readonly address: string
}

export interface StudioStayLeg {
  readonly legOrder: number
  readonly city: "makkah" | "madinah"
  readonly hotelName: string
  readonly nights: number
  readonly distanceLabel: string | null
  readonly isShuttle: boolean
  readonly orSimilar: boolean
  readonly stars: number | null
  readonly mealPlanLabel?: string | null
  readonly checkInDate?: string | null
  readonly checkOutDate?: string | null
}

export interface StudioFlightLeg {
  readonly flightNo: string
  readonly dateLabel: string
  readonly routeLabel: string
  readonly depTime: string
  readonly arrTime: string
  readonly isDirect?: boolean
  readonly arrivalAirport?: string | null
  readonly arrivesNextDay?: boolean
}

export interface StudioPackageCardInput {
  readonly optionId?: string
  readonly cardNum: string
  readonly refCode: string
  readonly daysTitle: string
  readonly airlineName: string
  readonly routePill: string
  readonly baggageLabel: string
  readonly outboundLeg: StudioFlightLeg | null
  readonly returnLeg: StudioFlightLeg | null
  readonly packageMode?: "with_flight" | "land_only"
  readonly stayLegs: readonly StudioStayLeg[]
  readonly includesVisa: boolean
  readonly includesTransport: boolean
  readonly includesZiyarat: boolean
  readonly giftedInclusions: readonly string[]
  readonly hotelMealPlan: StudioMealPlan
  readonly prices: Partial<Record<StudioRoomColumn, number | null>>
  readonly validUntilIso?: string | null
  readonly qrTargetUrl?: string | null
  readonly departureDateIso?: string | null
  readonly isFlashDeal?: boolean
  readonly promoEndsAtIso?: string | null
}

export interface StudioSingleSpotlightInput {
  readonly card: StudioPackageCardInput
  readonly selectedRoomColumns: readonly StudioRoomColumn[]
  readonly aspectRatio?: StudioPosterAspectRatio
  readonly customTitle?: string | null
  readonly validUntilIso?: string | null
  readonly qrTargetUrl?: string | null
}

export interface StudioMultiPackageSheetInput {
  readonly title?: string | null
  readonly daysTitle: string
  readonly routePill: string
  readonly airlineName: string
  readonly refCode: string
  readonly cards: readonly StudioPackageCardInput[]
  readonly selectedRoomColumns: readonly StudioRoomColumn[]
  readonly isDense?: boolean
  readonly aspectRatio?: StudioPosterAspectRatio
  readonly validUntilIso?: string | null
  readonly qrTargetUrl?: string | null
}

export interface StudioQuotationTransportLeg {
  readonly stepLabel: string
  readonly dateLabel?: string | null
  readonly routeLabel: string
  readonly description: string
  readonly vehicleLabel?: string | null
}

export interface StudioQuotationOption {
  readonly optionOrder: number
  readonly label: string
  readonly sourceKind: string
  readonly totalRetailPkr: number
  readonly deltaFromCheapestPkr: number
  readonly isRecommended: boolean
  readonly airlineName?: string | null
  readonly routeSummary?: string | null
  readonly baggageLabel?: string | null
  readonly isDirectMed?: boolean
  readonly outboundLeg?: StudioFlightLeg | null
  readonly returnLeg?: StudioFlightLeg | null
  readonly stayLegs: readonly StudioStayLeg[]
  readonly roomMixLabels: readonly string[]
  readonly earlyArrivalNote?: string | null
  readonly lateCheckOutIncluded?: boolean
  readonly includesVisa: boolean
  readonly includesTransport: boolean
  readonly includesZiyarat: boolean
  readonly giftedInclusions: readonly string[]
  readonly hotelMealPlan: StudioMealPlan
  readonly transportLegs: readonly StudioQuotationTransportLeg[]
}

export interface StudioBankDetails {
  readonly bankName: string
  readonly accountTitle: string
  readonly iban: string
  readonly ibanVerified: boolean
}

export interface StudioQuotationPdfInput {
  readonly quoteId?: string
  readonly quoteCode: string
  readonly title: string
  readonly customerName: string
  readonly adults: number
  readonly children: number
  readonly childrenWithoutBed: number
  readonly infants: number
  readonly travelDatesLabel?: string | null
  readonly durationLabel?: string | null
  readonly customerNotes?: string | null
  readonly options: readonly StudioQuotationOption[]
  readonly bankDetails: StudioBankDetails | null
  readonly validUntilIso?: string | null
  readonly shareUrl?: string | null
}

export interface StudioRenderSnapshotBase {
  readonly schemaVersion: 1
  readonly aspectRatio: StudioAspectRatio
  readonly brand: StudioBrandContact
  readonly generatedAtIso: string
  readonly customTitle?: string | null
  readonly showBankIban?: boolean
}

export type StudioRenderSnapshot =
  | (StudioRenderSnapshotBase & {
      readonly templateKind: "single_spotlight_4k"
      readonly data: StudioSingleSpotlightInput
    })
  | (StudioRenderSnapshotBase & {
      readonly templateKind: "multi_package_sheet"
      readonly data: StudioMultiPackageSheetInput
    })
  | (StudioRenderSnapshotBase & {
      readonly templateKind: "luxury_quote_pdf"
      readonly data: StudioQuotationPdfInput
    })

export interface StudioDocumentRenderUrls {
  readonly png: string | null
  readonly png4k: string | null
  readonly svg: string | null
  readonly html: string
}

export interface GeneratedDocumentSummary {
  readonly id: string
  readonly docCode: string
  readonly templateKind: StudioTemplateKind
  readonly aspectRatio: StudioAspectRatio
  readonly customerId: string | null
  readonly customerQuoteId: string | null
  readonly selectedOptionCount: number
  readonly selectedRoomColumns: readonly StudioRoomColumn[]
  readonly validUntilIso: string | null
  readonly createdAtIso: string
  readonly renderUrls: StudioDocumentRenderUrls
}

export interface StudioRetailOptionRow {
  readonly id: string
  readonly slug: string
  readonly optionCode: string
  readonly title: string
  readonly totalMakkahNights: number
  readonly totalMadinahNights: number
  readonly hotelMealPlan: StudioMealPlan
  readonly includesVisa: boolean
  readonly includesTransport: boolean
  readonly includesZiyarat: boolean
  readonly giftedInclusions: readonly string[]
  readonly sharingPkr: number | null
  readonly quintPkr: number | null
  readonly quadPkr: number | null
  readonly triplePkr: number | null
  readonly doublePkr: number | null
  readonly cwbPkr: number | null
  readonly infantPkr: number | null
  readonly promoDiscountPkr: number | null
  readonly promoEndsAt: Date | null
  readonly flightGroup: {
    readonly batchCode: string
    readonly packageMode: "with_flight" | "land_only"
    readonly departureCityCode: string | null
    readonly arrivalAirportCode: string | null
    readonly airlineName: string | null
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
    readonly baggageLabel: string | null
  }
  readonly stayLegs: readonly {
    readonly legOrder: number
    readonly city: "makkah" | "madinah"
    readonly hotelNameSnapshot: string
    readonly starsSnapshot: number | null
    readonly distanceMetersSnapshot: number | null
    readonly isShuttle: boolean
    readonly propertyGuarantee: "exact" | "or_similar_pool"
    readonly nights: number
    readonly checkInDate: string | null
    readonly checkOutDate: string | null
  }[]
}

export interface StudioRetailQuoteOptionRow {
  readonly id: string
  readonly optionOrder: number
  readonly label: string
  readonly sourceKind: string
  readonly totalRetailPkr: number
  readonly isRecommended: boolean
  readonly belowMinMargin: boolean
  readonly roomMixJson: unknown
  readonly immutableSnapshotJson: unknown
}

export interface StudioRetailQuoteRow {
  readonly id: string
  readonly quoteCode: string
  readonly title: string
  readonly publicShareToken: string
  readonly adults: number
  readonly children: number
  readonly childrenWithoutBed: number
  readonly infants: number
  readonly validUntil: Date | null
  readonly customerNotes: string | null
  readonly approvedDiscountAt: Date | null
  readonly customerName: string
  readonly options: readonly StudioRetailQuoteOptionRow[]
}
