import crypto from "node:crypto"
import { and, desc, eq, inArray, ne, or } from "drizzle-orm"
import type { DbOrTx } from "@/db"
import * as schema from "@/db/schema"
import {
  inquirySnapshotBackupVendorSchema,
  inquirySnapshotSchema,
  parseFlightSegmentsJsonb,
  parseInquirySnapshotJsonb,
  parseRoomOccupancyRulesJsonb,
  parseStayLegsJsonb,
  parseStringArrayJsonb,
  stayLegSchema,
  type InquirySnapshot,
  type InquirySnapshotBackupVendor,
  type InquirySnapshotFlight,
  type InquirySnapshotFulfillmentPolicy,
  type InquirySnapshotHotels,
  type InquirySnapshotLandOnly,
  type InquirySnapshotPricing,
  type InquirySnapshotPricingBreakdown,
  type InquirySnapshotSwapEvent,
  type InquirySnapshotVendor,
  type StayLeg,
} from "@/db/schema/jsonb-parsers"
import {
  inferCitySequenceFromStays,
  type CitySequence,
} from "@/lib/domain/date-chaining"
import {
  expandVendorPayloadHotelOptions,
  type ExpandedHotelOption,
} from "@/lib/domain/vendor-sync-compact"
import {
  getSupplierCommissionScope,
  isCommissionableUpstreamPackage,
  resolveTicketCommissionDeductionPkr,
  supportsSupplierTicketCommission,
} from "@/lib/domain/vendor-sync"
import {
  buildHonestFlightSector,
  maskPublicVendorCode,
} from "@/lib/umrah/display-formatters"
import { canonicalFlightKeysCompatible } from "@/lib/umrah/vendor-winner-comparator"

export const MAX_SNAPSHOT_BACKUP_VENDORS = 5

export interface VendorSyncRowLite {
  vendorExternalRef: string
  upstreamSource: string | null
  status?: string | null
  publishedPackageId?: string | null
  publishedDepartureId?: string | null
  publishedTicketId?: string | null
  lastSyncedAt?: Date | string | null
  payloadJson: unknown
}

export interface MatchedVendorSyncOption {
  vendorExternalRef: string
  upstreamSource: string | null
  rawOptionRef: string | null
  matchedOption: ExpandedHotelOption | null
  optionOrSimilar: boolean
  optionStayLegs: StayLeg[]
  giftedInclusions: string[]
  inFlightMealIncluded: boolean | null
  hotelMealPlan: "room_only" | "breakfast" | "half_board" | "full_board" | null
  roomOccupancyRule: number | null
  portalMeta: Record<string, unknown> | undefined
  upstreamRefs: Record<string, string> | undefined
}

const HASHED_OPTION_CODE_RE = /^OPT-[0-9A-F]{8}$/i

function isHashedMatrixOptionCode(value: string | null | undefined): boolean {
  return typeof value === "string" && HASHED_OPTION_CODE_RE.test(value.trim())
}

export function buildMatrixOptionCode(
  packageId: string,
  rawKey: string
): string {
  const hex = crypto
    .createHash("sha256")
    .update(`${packageId}:${rawKey}`)
    .digest("hex")
    .slice(0, 8)
    .toUpperCase()
  return `OPT-${hex}`
}

export function safeSlice(
  value: string | null | undefined,
  maxLength: number
): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return trimmed.slice(0, maxLength)
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val)
}

function normalizeMealPlan(
  raw: unknown
): "room_only" | "breakfast" | "half_board" | "full_board" | null {
  if (
    raw === "room_only" ||
    raw === "breakfast" ||
    raw === "half_board" ||
    raw === "full_board"
  ) {
    return raw
  }
  return null
}

function normalizeGiftedInclusions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const cleaned: string[] = []
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) {
      cleaned.push(item.trim().slice(0, 120))
    }
  }
  return cleaned
}

function extractStayLegsFromOptionPayload(
  payloadRecord: Record<string, unknown>,
  rawOptionRef: string | null
): StayLeg[] {
  if (rawOptionRef && Array.isArray(payloadRecord.hotelOptions)) {
    for (const rawOpt of payloadRecord.hotelOptions) {
      if (!isPlainObject(rawOpt)) continue
      const ref =
        typeof rawOpt.optionRef === "string" ? rawOpt.optionRef.trim() : ""
      if (ref && ref === rawOptionRef && Array.isArray(rawOpt.stays)) {
        const parsed = parseStayLegsJsonb(rawOpt.stays)
        if (parsed.length > 0) return parsed
      }
    }
  }
  if (Array.isArray(payloadRecord.stays)) {
    const parsed = parseStayLegsJsonb(payloadRecord.stays)
    if (parsed.length > 0) return parsed
  }
  if (Array.isArray(payloadRecord.stayLegs)) {
    return parseStayLegsJsonb(payloadRecord.stayLegs)
  }
  return []
}

function extractOptionOrSimilarFlag(
  option: ExpandedHotelOption | null,
  payloadRecord: Record<string, unknown>
): boolean {
  if (!option) return false
  if (option.makkahHotel.orSimilar === true) return true
  if (option.madinahHotel?.orSimilar === true) return true
  if (Array.isArray(payloadRecord.hotelOptions)) {
    for (const rawOpt of payloadRecord.hotelOptions) {
      if (!isPlainObject(rawOpt)) continue
      const ref =
        typeof rawOpt.optionRef === "string" ? rawOpt.optionRef.trim() : ""
      if (ref === option.optionRef) {
        if (rawOpt.orSimilar === true) return true
        if (isPlainObject(rawOpt.makkahHotel) && rawOpt.makkahHotel.orSimilar === true) {
          return true
        }
        if (isPlainObject(rawOpt.madinahHotel) && rawOpt.madinahHotel.orSimilar === true) {
          return true
        }
      }
    }
  }
  return false
}

function extractRoomOccupancyRule(
  payloadRecord: Record<string, unknown>,
  roomType: InquirySnapshotPricing["selectedRoomType"]
): number | null {
  if (!roomType) return null
  const rules = payloadRecord.roomOccupancyRules
  if (!isPlainObject(rules)) return null
  const key =
    roomType === "double"
      ? "doubleMultiple"
      : roomType === "triple"
        ? "tripleMultiple"
        : roomType === "quad"
          ? "quadMultiple"
          : roomType === "quint"
            ? "quintMultiple"
            : null
  if (!key) return null
  const raw = rules[key]
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1) {
    return raw
  }
  return null
}

const PORTAL_UPSTREAM_REF_KEYS = [
  "fixid",
  "fixId",
  "GroupOid",
  "groupOid",
  "PackageOid",
  "packageOid",
  "ticket_id",
  "ticketId",
  "portal_id",
  "portalId",
  "portalCode",
  "tour_id",
  "tourId",
  "group_price_detail_id",
  "groupPriceDetailId",
  "package_id",
  "packageId",
  "pkg_id",
  "pkgId",
  "route_id",
  "routeId",
  "sector_id",
  "sectorId",
  "comtype",
  "entry_no",
  "entryNo",
  "groupCode",
  "group_code",
  "flightId",
  "flight_id",
  "pkgCode",
  "upCode",
  "ugCode",
  "optionRef",
  "vendorExternalRef",
] as const

function recordUpstreamRef(
  target: Record<string, string>,
  key: string,
  val: unknown
): void {
  if (Object.keys(target).length >= 30) return
  const cleanKey = key.trim().slice(0, 64)
  if (!cleanKey) return
  if (typeof val === "string" && val.trim().length > 0) {
    target[cleanKey] = val.trim().slice(0, 160)
  } else if (typeof val === "number" && Number.isFinite(val)) {
    target[cleanKey] = String(val)
  }
}

/**
 * Extracts all upstream B2B portal booking identifiers (`FLOW-09`: `fixid`, `GroupOid`,
 * `PackageOid`, `UP-*`, `UG-*`, `ticket_id`, `portal_*`, `tour_id`, `group_price_detail_id`,
 * `package_id`, `entry_no`, `groupCode`, etc.) for `super_admin` instant portal booking.
 * Strictly stripped from `staff` and `public` projections (`T-061` / `CONST-SEO-03`).
 */
export function extractUpstreamRefs(
  payload: unknown,
  options?: {
    rawOptionRef?: string | null
    vendorExternalRef?: string | null
    upstreamSource?: string | null
  }
): Record<string, string> | undefined {
  const out: Record<string, string> = {}

  const collectFromObject = (obj: Record<string, unknown>) => {
    if (isPlainObject(obj.upstreamRefs)) {
      for (const [k, v] of Object.entries(obj.upstreamRefs)) {
        recordUpstreamRef(out, k, v)
      }
    }
    for (const key of PORTAL_UPSTREAM_REF_KEYS) {
      if (key in obj) {
        recordUpstreamRef(out, key, obj[key])
      }
    }
    if (isPlainObject(obj.portalMeta)) {
      for (const key of PORTAL_UPSTREAM_REF_KEYS) {
        if (key in obj.portalMeta) {
          recordUpstreamRef(out, key, obj.portalMeta[key])
        }
      }
    }
    if (isPlainObject(obj.meta)) {
      for (const key of PORTAL_UPSTREAM_REF_KEYS) {
        if (key in obj.meta) {
          recordUpstreamRef(out, key, obj.meta[key])
        }
      }
    }
  }

  if (isPlainObject(payload)) {
    collectFromObject(payload)
    if (options?.rawOptionRef && Array.isArray(payload.hotelOptions)) {
      for (const rawOpt of payload.hotelOptions) {
        if (!isPlainObject(rawOpt)) continue
        const ref =
          typeof rawOpt.optionRef === "string" ? rawOpt.optionRef.trim() : ""
        if (ref && ref === options.rawOptionRef) {
          collectFromObject(rawOpt)
          break
        }
      }
    }
  }

  if (options?.vendorExternalRef && !out.vendorExternalRef) {
    recordUpstreamRef(out, "vendorExternalRef", options.vendorExternalRef)
  }
  if (options?.rawOptionRef && !out.optionRef) {
    recordUpstreamRef(out, "optionRef", options.rawOptionRef)
  }
  if (
    options?.upstreamSource &&
    /^portal_[a-f0-9]+/i.test(options.upstreamSource.trim()) &&
    !out.portalId
  ) {
    recordUpstreamRef(out, "portalId", options.upstreamSource)
  }

  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * Computes gross-payable vs off-screen commission credit cashflow breakdown for
 * `super_admin` Dossier visibility (`FLOW-15`, `Spec 0074`), respecting supplier
 * `commissionScope` on Umrah packages (`upsky_commission_tab_only` vs `all_complete_packages`,
 * excluding `land_only`) and per-category ticket commissions (`umrah` vs other).
 * Strictly redacted from `staff` and `public` payloads (`T-061`).
 */
export function buildSnapshotPricingBreakdown(input: {
  priceBasis: "b2b_net" | "commission_gross" | "public_retail" | null
  supportsCommissionDeduction?: boolean
  commissionDeductionPkr?: number | null
  vendorAdapter?: string | null
  packageMode?: "with_flight" | "land_only" | null
  bookingKind?: "group_package" | "group_ticket"
  upstreamSource?: string | null
  unitNetPkr: number | null
  totalNetPkr: number | null
  bedPaxCount: number
}): InquirySnapshotPricingBreakdown | null {
  if (!input.priceBasis) return null
  const totalNet =
    typeof input.totalNetPkr === "number" &&
    Number.isFinite(input.totalNetPkr) &&
    input.totalNetPkr > 0
      ? Math.round(input.totalNetPkr)
      : null
  const perPaxCommission =
    typeof input.commissionDeductionPkr === "number" &&
    Number.isFinite(input.commissionDeductionPkr) &&
    input.commissionDeductionPkr > 0
      ? Math.round(input.commissionDeductionPkr)
      : 0

  const normalizedSource = input.upstreamSource?.trim().toLowerCase() ?? ""
  const isTicket = input.bookingKind === "group_ticket"
  const isCommissionApplicable =
    perPaxCommission > 0 &&
    (isTicket
      ? input.supportsCommissionDeduction !== false &&
        (!input.vendorAdapter ||
          supportsSupplierTicketCommission(input.vendorAdapter))
      : input.vendorAdapter
        ? input.supportsCommissionDeduction !== false &&
          (isCommissionableUpstreamPackage(
            input.upstreamSource,
            input.vendorAdapter,
            input.packageMode
          ) ||
            (input.priceBasis === "commission_gross" &&
              normalizedSource !== "non_commission" &&
              input.packageMode !== "land_only" &&
              getSupplierCommissionScope(input.vendorAdapter) !== "none"))
        : input.priceBasis === "commission_gross" &&
          normalizedSource !== "non_commission" &&
          input.packageMode !== "land_only" &&
          (input.supportsCommissionDeduction !== false ||
            normalizedSource === "commission"))

  if (isCommissionApplicable && input.bedPaxCount > 0) {
    const commissionTotal = perPaxCommission * Math.max(1, input.bedPaxCount)
    const grossPerPax =
      typeof input.unitNetPkr === "number" && input.unitNetPkr > 0
        ? Math.round(input.unitNetPkr) + perPaxCommission
        : null
    const grossTotal =
      totalNet !== null ? totalNet + commissionTotal : null
    return {
      priceBasis: input.priceBasis,
      grossPayablePerPaxPkr: grossPerPax,
      grossPayableTotalPkr: grossTotal,
      commissionDeductionPerPaxPkr: perPaxCommission,
      commissionDeductionTotalPkr: commissionTotal,
      effectiveNetTotalPkr: totalNet,
    }
  }

  if (totalNet === null) return null
  return {
    priceBasis: input.priceBasis,
    grossPayablePerPaxPkr:
      typeof input.unitNetPkr === "number" && input.unitNetPkr > 0
        ? Math.round(input.unitNetPkr)
        : null,
    grossPayableTotalPkr: totalNet,
    commissionDeductionPerPaxPkr: 0,
    commissionDeductionTotalPkr: 0,
    effectiveNetTotalPkr: totalNet,
  }
}

/**
 * Extracts a strictly non-secret, compact subset of portal metadata from
 * `vendor_sync_items.payload_json` for super-admin forensic auditing.
 */
export function extractSafePortalMeta(
  payload: unknown
): Record<string, unknown> | undefined {
  if (!isPlainObject(payload)) return undefined
  const out: Record<string, unknown> = {}
  const allowKeys = [
    "priceBasis",
    "sourcePortal",
    "upstreamSource",
    "comtype",
    "packageType",
    "hotelOptionsCount",
    "durationDays",
    "arrivalAirportCode",
    "inFlightMealIncluded",
    "mealIncluded",
  ] as const
  for (const key of allowKeys) {
    const val = payload[key]
    if (
      typeof val === "string" ||
      typeof val === "number" ||
      typeof val === "boolean"
    ) {
      out[key] = typeof val === "string" ? val.slice(0, 120) : val
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * Resolves the exact upstream `vendor_sync_items` row & hotel option matching a
 * selected `OPT-8hex` (or raw `optionRef`) before freezing the inquiry snapshot.
 */
export function matchVendorOptionFromSyncRows(input: {
  packageId: string
  optionCode?: string | null
  roomType?: InquirySnapshotPricing["selectedRoomType"]
  syncRows: ReadonlyArray<VendorSyncRowLite>
}): MatchedVendorSyncOption | null {
  const { packageId, syncRows } = input
  if (syncRows.length === 0) return null

  const targetLower = input.optionCode?.trim().toLowerCase() ?? null

  if (targetLower) {
    for (const row of syncRows) {
      const expanded = expandVendorPayloadHotelOptions(row.payloadJson)
      const payloadRecord = isPlainObject(row.payloadJson) ? row.payloadJson : {}
      for (let idx = 0; idx < expanded.length; idx++) {
        const opt = expanded[idx]!
        const rawRef = opt.optionRef.trim() || `opt-${idx}`
        const hashed = buildMatrixOptionCode(packageId, rawRef).toLowerCase()
        const isMatch =
          rawRef.toLowerCase() === targetLower ||
          hashed === targetLower ||
          opt.title.trim().toLowerCase() === targetLower
        if (isMatch) {
          return {
            vendorExternalRef: row.vendorExternalRef,
            upstreamSource: row.upstreamSource ?? null,
            rawOptionRef: safeSlice(rawRef, 200),
            matchedOption: opt,
            optionOrSimilar: extractOptionOrSimilarFlag(opt, payloadRecord),
            optionStayLegs: extractStayLegsFromOptionPayload(
              payloadRecord,
              rawRef
            ),
            giftedInclusions: normalizeGiftedInclusions(
              payloadRecord.giftedInclusions
            ),
            inFlightMealIncluded:
              typeof payloadRecord.inFlightMealIncluded === "boolean"
                ? payloadRecord.inFlightMealIncluded
                : typeof payloadRecord.mealIncluded === "boolean"
                  ? payloadRecord.mealIncluded
                  : null,
            hotelMealPlan: normalizeMealPlan(payloadRecord.hotelMealPlan),
            roomOccupancyRule: extractRoomOccupancyRule(
              payloadRecord,
              input.roomType ?? null
            ),
            portalMeta: extractSafePortalMeta(row.payloadJson),
            upstreamRefs: extractUpstreamRefs(row.payloadJson, {
              rawOptionRef: safeSlice(rawRef, 200),
              vendorExternalRef: row.vendorExternalRef,
              upstreamSource: row.upstreamSource ?? null,
            }),
          }
        }
      }
    }
  }

  // Fallback to the primary sync row metadata even when no option hash matched
  const first = syncRows[0]!
  const payloadRecord = isPlainObject(first.payloadJson) ? first.payloadJson : {}
  const expanded = expandVendorPayloadHotelOptions(first.payloadJson)
  const firstOpt = !targetLower && expanded.length > 0 ? expanded[0]! : null

  return {
    vendorExternalRef: first.vendorExternalRef,
    upstreamSource: first.upstreamSource ?? null,
    rawOptionRef: firstOpt ? safeSlice(firstOpt.optionRef, 200) : null,
    matchedOption: firstOpt,
    optionOrSimilar: extractOptionOrSimilarFlag(firstOpt, payloadRecord),
    optionStayLegs: firstOpt
      ? extractStayLegsFromOptionPayload(payloadRecord, firstOpt.optionRef)
      : !targetLower
        ? extractStayLegsFromOptionPayload(payloadRecord, null)
        : [],
    giftedInclusions: normalizeGiftedInclusions(payloadRecord.giftedInclusions),
    inFlightMealIncluded:
      typeof payloadRecord.inFlightMealIncluded === "boolean"
        ? payloadRecord.inFlightMealIncluded
        : typeof payloadRecord.mealIncluded === "boolean"
          ? payloadRecord.mealIncluded
          : null,
    hotelMealPlan: normalizeMealPlan(payloadRecord.hotelMealPlan),
    roomOccupancyRule: extractRoomOccupancyRule(
      payloadRecord,
      input.roomType ?? null
    ),
    portalMeta: extractSafePortalMeta(first.payloadJson),
    upstreamRefs: extractUpstreamRefs(first.payloadJson, {
      rawOptionRef: firstOpt ? safeSlice(firstOpt.optionRef, 200) : null,
      vendorExternalRef: first.vendorExternalRef,
      upstreamSource: first.upstreamSource ?? null,
    }),
  }
}

export interface BuildStayLegsInput {
  optionStayLegs?: ReadonlyArray<StayLeg> | null
  packageStayLegs?: unknown
  matchedOption?: ExpandedHotelOption | null
  optionOrSimilar?: boolean
  matchedMultiOption?: {
    makkahHotelName: string
    makkahShuttle?: boolean
    makkahOrSimilar?: boolean
    makkahNights?: number
    madinahHotelName: string
    madinahShuttle?: boolean
    madinahOrSimilar?: boolean
    madinahNights?: number
    stays?: ReadonlyArray<StayLeg>
  } | null
  preferredArrivalAirportCode?: string | null
  citySequence?: CitySequence | null
  fallbackMakkahName?: string | null
  fallbackMakkahHotelId?: string | null
  fallbackMakkahStars?: number | null
  fallbackMakkahDistanceMeters?: number | null
  fallbackMakkahShuttle?: boolean | null
  fallbackMakkahOrSimilar?: boolean | null
  fallbackMadinahName?: string | null
  fallbackMadinahHotelId?: string | null
  fallbackMadinahStars?: number | null
  fallbackMadinahDistanceMeters?: number | null
  fallbackMadinahShuttle?: boolean | null
  fallbackMadinahOrSimilar?: boolean | null
  defaultMakkahNights: number
  defaultMadinahNights: number
}

/**
 * Builds normalized `StayLeg[]` preserving 3-leg split stays (`MAK -> MAD -> MAK`)
 * whenever option-level or package-level structured legs are present.
 */
export function buildStayLegsFromGroupPackage(
  input: BuildStayLegsInput
): StayLeg[] {
  const orderPair = (pairLegs: StayLeg[]): StayLeg[] => {
    const madinahFirst =
      input.citySequence?.startsWith("madinah") === true ||
      input.preferredArrivalAirportCode?.trim().toUpperCase() === "MED"
    if (
      madinahFirst &&
      pairLegs.length === 2 &&
      pairLegs[0]?.city === "makkah" &&
      pairLegs[1]?.city === "madinah"
    ) {
      return [
        { ...pairLegs[1]!, leg: 1 },
        { ...pairLegs[0]!, leg: 2 },
      ]
    }
    return pairLegs.map((l, idx) => ({ ...l, leg: idx + 1 }))
  }

  if (input.optionStayLegs && input.optionStayLegs.length > 0) {
    return [...input.optionStayLegs]
      .sort((a, b) => a.leg - b.leg)
      .map((leg, idx) =>
        stayLegSchema.parse({
          ...leg,
          leg: idx + 1,
        })
      )
  }

  const parsedPackageLegs = parseStayLegsJsonb(input.packageStayLegs)

  const legs: StayLeg[] = []

  if (input.matchedOption) {
    const opt = input.matchedOption
    const makkahName = opt.makkahHotel.name.trim()
    const makkahLeg: StayLeg | null = makkahName
      ? stayLegSchema.parse({
          leg: 1,
          city: "makkah",
          hotelId: null,
          name: makkahName,
          stars:
            typeof opt.makkahHotel.stars === "number" &&
            opt.makkahHotel.stars >= 1 &&
            opt.makkahHotel.stars <= 5
              ? Math.round(opt.makkahHotel.stars)
              : null,
          distanceMeters:
            typeof opt.makkahHotel.distanceMeters === "number" &&
            opt.makkahHotel.distanceMeters >= 0
              ? Math.round(opt.makkahHotel.distanceMeters)
              : null,
          isShuttle: Boolean(opt.makkahHotel.isShuttle),
          orSimilar: Boolean(
            opt.makkahHotel.orSimilar ||
              input.optionOrSimilar ||
              input.fallbackMakkahOrSimilar
          ),
          nights: Math.max(
            0,
            Math.round(
              opt.makkahNights > 0 ? opt.makkahNights : input.defaultMakkahNights
            )
          ),
        })
      : null
    const madinahName = opt.madinahHotel?.name.trim() ?? ""
    const madinahLeg: StayLeg | null =
      opt.madinahHotel && madinahName
        ? stayLegSchema.parse({
            leg: 2,
            city: "madinah",
            hotelId: null,
            name: madinahName,
            stars:
              typeof opt.madinahHotel.stars === "number" &&
              opt.madinahHotel.stars >= 1 &&
              opt.madinahHotel.stars <= 5
                ? Math.round(opt.madinahHotel.stars)
                : null,
            distanceMeters:
              typeof opt.madinahHotel.distanceMeters === "number" &&
              opt.madinahHotel.distanceMeters >= 0
                ? Math.round(opt.madinahHotel.distanceMeters)
                : null,
            isShuttle: Boolean(opt.madinahHotel.isShuttle),
            orSimilar: Boolean(
              opt.madinahHotel.orSimilar ||
                input.optionOrSimilar ||
                input.fallbackMadinahOrSimilar
            ),
            nights: Math.max(
              0,
              Math.round(
                opt.madinahNights > 0
                  ? opt.madinahNights
                  : input.defaultMadinahNights
              )
            ),
          })
        : null

    // Preserve 3-leg / Madinah-first structure from lead packageStayLegs when option omits stays[]
    if (parsedPackageLegs.length >= 2 && (makkahLeg || madinahLeg)) {
      const remapped = [...parsedPackageLegs]
        .sort((a, b) => a.leg - b.leg)
        .map((leadLeg, idx) => {
          const tpl = leadLeg.city === "makkah" ? makkahLeg : madinahLeg
          return stayLegSchema.parse({
            ...(tpl ?? leadLeg),
            leg: idx + 1,
            city: leadLeg.city,
            nights: leadLeg.nights,
            checkInDate: leadLeg.checkInDate ?? null,
            checkOutDate: leadLeg.checkOutDate ?? null,
          })
        })
      if (remapped.length > 0) return remapped
    }

    if (makkahLeg) legs.push(makkahLeg)
    if (madinahLeg) legs.push(madinahLeg)
    if (legs.length > 0) return orderPair(legs)
  }

  if (input.matchedMultiOption) {
    const mo = input.matchedMultiOption
    if (mo.stays && mo.stays.length > 0) {
      return [...mo.stays]
        .sort((a, b) => a.leg - b.leg)
        .map((leg, idx) =>
          stayLegSchema.parse({
            ...leg,
            leg: idx + 1,
          })
        )
    }
    const moMakkahNights =
      typeof mo.makkahNights === "number" && mo.makkahNights > 0
        ? mo.makkahNights
        : input.defaultMakkahNights
    const moMadinahNights =
      typeof mo.madinahNights === "number" && mo.madinahNights > 0
        ? mo.madinahNights
        : input.defaultMadinahNights
    if (mo.makkahHotelName.trim()) {
      legs.push(
        stayLegSchema.parse({
          leg: legs.length + 1,
          city: "makkah",
          hotelId: null,
          name: mo.makkahHotelName.trim(),
          stars: null,
          distanceMeters: null,
          isShuttle: Boolean(mo.makkahShuttle),
          orSimilar: Boolean(mo.makkahOrSimilar ?? input.fallbackMakkahOrSimilar),
          nights: Math.max(0, Math.round(moMakkahNights)),
        })
      )
    }
    if (mo.madinahHotelName.trim()) {
      legs.push(
        stayLegSchema.parse({
          leg: legs.length + 1,
          city: "madinah",
          hotelId: null,
          name: mo.madinahHotelName.trim(),
          stars: null,
          distanceMeters: null,
          isShuttle: Boolean(mo.madinahShuttle),
          orSimilar: Boolean(
            mo.madinahOrSimilar ?? input.fallbackMadinahOrSimilar
          ),
          nights: Math.max(0, Math.round(moMadinahNights)),
        })
      )
    }
    if (legs.length > 0) return orderPair(legs)
  }

  if (parsedPackageLegs.length > 0) {
    return [...parsedPackageLegs]
      .sort((a, b) => a.leg - b.leg)
      .map((leg, idx) =>
        stayLegSchema.parse({
          ...leg,
          leg: idx + 1,
        })
      )
  }

  const fallbackMakkah = input.fallbackMakkahName?.trim() ?? ""
  if (fallbackMakkah) {
    legs.push(
      stayLegSchema.parse({
        leg: legs.length + 1,
        city: "makkah",
        hotelId: input.fallbackMakkahHotelId ?? null,
        name: fallbackMakkah,
        stars:
          typeof input.fallbackMakkahStars === "number" &&
          input.fallbackMakkahStars >= 1 &&
          input.fallbackMakkahStars <= 5
            ? Math.round(input.fallbackMakkahStars)
            : null,
        distanceMeters:
          typeof input.fallbackMakkahDistanceMeters === "number" &&
          input.fallbackMakkahDistanceMeters >= 0
            ? Math.round(input.fallbackMakkahDistanceMeters)
            : null,
        isShuttle: Boolean(input.fallbackMakkahShuttle),
        orSimilar: Boolean(input.fallbackMakkahOrSimilar),
        nights: Math.max(0, Math.round(input.defaultMakkahNights)),
      })
    )
  }
  const fallbackMadinah = input.fallbackMadinahName?.trim() ?? ""
  if (fallbackMadinah) {
    legs.push(
      stayLegSchema.parse({
        leg: legs.length + 1,
        city: "madinah",
        hotelId: input.fallbackMadinahHotelId ?? null,
        name: fallbackMadinah,
        stars:
          typeof input.fallbackMadinahStars === "number" &&
          input.fallbackMadinahStars >= 1 &&
          input.fallbackMadinahStars <= 5
            ? Math.round(input.fallbackMadinahStars)
            : null,
        distanceMeters:
          typeof input.fallbackMadinahDistanceMeters === "number" &&
          input.fallbackMadinahDistanceMeters >= 0
            ? Math.round(input.fallbackMadinahDistanceMeters)
            : null,
        isShuttle: Boolean(input.fallbackMadinahShuttle),
        orSimilar: Boolean(input.fallbackMadinahOrSimilar),
        nights: Math.max(0, Math.round(input.defaultMadinahNights)),
      })
    )
  }
  return orderPair(legs)
}

function tierRank(tier: InquirySnapshotBackupVendor["supplierTier"]): number {
  if (tier === "direct") return 1
  if (tier === "consolidator") return 2
  return 3
}

export function sortAndCapBackupVendors(
  candidates: ReadonlyArray<InquirySnapshotBackupVendor>,
  cap = MAX_SNAPSHOT_BACKUP_VENDORS
): InquirySnapshotBackupVendor[] {
  const valid: InquirySnapshotBackupVendor[] = []
  for (const item of candidates) {
    const parsed = inquirySnapshotBackupVendorSchema.safeParse(item)
    if (parsed.success) {
      valid.push(parsed.data)
    }
  }
  return valid
    .sort((a, b) => {
      const rankDiff = tierRank(a.supplierTier) - tierRank(b.supplierTier)
      if (rankDiff !== 0) return rankDiff
      const aNet =
        typeof a.unitNetPkr === "number" && a.unitNetPkr > 0
          ? a.unitNetPkr
          : Number.POSITIVE_INFINITY
      const bNet =
        typeof b.unitNetPkr === "number" && b.unitNetPkr > 0
          ? b.unitNetPkr
          : Number.POSITIVE_INFINITY
      if (aNet !== bNet) return aNet - bNet
      return b.seatsRemaining - a.seatsRemaining
    })
    .slice(0, Math.max(0, cap))
}

export function buildGroupPackageInquirySnapshot(input: {
  capturedAtIso?: string
  packageMode?: "with_flight" | "land_only" | null
  citySequence?: CitySequence | null
  vendor?: InquirySnapshotVendor | null
  flight?: InquirySnapshotFlight | null
  landOnly?: InquirySnapshotLandOnly | null
  hotels?: InquirySnapshotHotels | null
  pricing: InquirySnapshotPricing
  backupVendors?: ReadonlyArray<InquirySnapshotBackupVendor>
  swapHistory?: ReadonlyArray<InquirySnapshotSwapEvent>
}): InquirySnapshot {
  return inquirySnapshotSchema.parse({
    schemaVersion: 1,
    capturedAtIso: input.capturedAtIso ?? new Date().toISOString(),
    bookingKind: "group_package",
    packageMode: input.packageMode ?? null,
    citySequence: input.citySequence ?? null,
    vendor: input.vendor ?? null,
    flight: input.flight ?? null,
    landOnly: input.landOnly ?? null,
    hotels: input.hotels ?? null,
    pricing: input.pricing,
    backupVendors: sortAndCapBackupVendors(input.backupVendors ?? []),
    swapHistory: [...(input.swapHistory ?? [])],
    voucherOverride: null,
  })
}

export function buildGroupTicketInquirySnapshot(input: {
  capturedAtIso?: string
  vendor?: InquirySnapshotVendor | null
  flight?: InquirySnapshotFlight | null
  pricing: InquirySnapshotPricing
  backupVendors?: ReadonlyArray<InquirySnapshotBackupVendor>
  swapHistory?: ReadonlyArray<InquirySnapshotSwapEvent>
}): InquirySnapshot {
  return inquirySnapshotSchema.parse({
    schemaVersion: 1,
    capturedAtIso: input.capturedAtIso ?? new Date().toISOString(),
    bookingKind: "group_ticket",
    packageMode: null,
    citySequence: null,
    vendor: input.vendor ?? null,
    flight: input.flight ?? null,
    landOnly: null,
    hotels: null,
    pricing: {
      ...input.pricing,
      selectedRoomType: null,
    },
    backupVendors: sortAndCapBackupVendors(input.backupVendors ?? []),
    swapHistory: [...(input.swapHistory ?? [])],
    voucherOverride: null,
  })
}

export function buildCustomInquirySnapshot(input: {
  capturedAtIso?: string
  bookingKind?: "custom_builder" | "hajj_inquiry"
  flight?: InquirySnapshotFlight | null
  hotels?: InquirySnapshotHotels | null
  pricing: InquirySnapshotPricing
}): InquirySnapshot {
  return inquirySnapshotSchema.parse({
    schemaVersion: 1,
    capturedAtIso: input.capturedAtIso ?? new Date().toISOString(),
    bookingKind: input.bookingKind ?? "custom_builder",
    vendor: null,
    flight: input.flight ?? null,
    hotels: input.hotels ?? null,
    pricing: input.pricing,
    backupVendors: [],
    swapHistory: [],
  })
}

function sanitizeSwapEventForNonSuperAdmin(
  event: InquirySnapshotSwapEvent,
  role: "staff" | "public"
): InquirySnapshotSwapEvent {
  return {
    ...event,
    swappedByUserId: role === "public" ? null : (event.swappedByUserId ?? null),
    previousSupplierId: null,
    nextSupplierId: null,
    previousNetPkr: null,
    nextNetPkr: null,
  }
}

/**
 * Role-based redaction guard (`T-061` / `CONST-SEC-04` / `CONST-SEO-03`).
 * - `super_admin`: returns full validated snapshot intact.
 * - `staff` & `public`: strips `vendor` wholesale metadata, strips `backupVendors`,
 *   nulls all `*NetPkr` pricing fields, strips supplier/net fields from `swapHistory`,
 *   and masks `flight.batchCode` via `maskPublicVendorCode()`.
 */
export function sanitizeInquirySnapshotForRole(
  snapshot: InquirySnapshot | null | undefined,
  role: "super_admin" | "staff" | "public"
): InquirySnapshot | null {
  const validated = parseInquirySnapshotJsonb(snapshot)
  if (!validated) return null

  if (role === "super_admin") {
    return validated
  }

  const sanitizedFlight: InquirySnapshotFlight | null = validated.flight
    ? {
        ...validated.flight,
        batchCode: validated.flight.batchCode
          ? maskPublicVendorCode(validated.flight.batchCode) || null
          : null,
      }
    : null

  return {
    schemaVersion: validated.schemaVersion,
    capturedAtIso: validated.capturedAtIso,
    bookingKind: validated.bookingKind,
    packageMode: validated.packageMode ?? null,
    citySequence: validated.citySequence ?? null,
    vendor: null,
    flight: sanitizedFlight,
    landOnly: validated.landOnly ? { ...validated.landOnly } : null,
    hotels: validated.hotels ? { ...validated.hotels } : null,
    pricing: {
      selectedRoomType: validated.pricing.selectedRoomType ?? null,
      pax: { ...validated.pricing.pax },
      unitRetailPkr: validated.pricing.unitRetailPkr ?? null,
      unitNetPkr: null,
      childRetailPkr: validated.pricing.childRetailPkr ?? null,
      childNetPkr: null,
      cwbRetailPkr: validated.pricing.cwbRetailPkr ?? null,
      cwbNetPkr: null,
      infantRetailPkr: validated.pricing.infantRetailPkr ?? null,
      infantNetPkr: null,
      totalRetailPkr: validated.pricing.totalRetailPkr,
      totalNetPkr: null,
      pricingBreakdown: null,
    },
    backupVendors: [],
    swapHistory: validated.swapHistory.map((ev) =>
      sanitizeSwapEventForNonSuperAdmin(ev, role)
    ),
    voucherOverride: role === "public" ? null : (validated.voucherOverride ?? null),
  }
}

// ==========================================
// TRANSACTIONAL WRITE-ONCE SNAPSHOT CAPTURE HELPERS (`Spec 0062 AC-4`)
// ==========================================

export interface CapturedApplicationSnapshotBundle {
  inquirySnapshotJson: InquirySnapshot
  vendorExternalRefSnapshot: string | null
  rawOptionRefSnapshot: string | null
  upstreamSourceSnapshot: string | null
}

function getRoomMultipleFromRules(
  rulesRaw: unknown,
  roomType: "sharing" | "quint" | "quad" | "triple" | "double"
): number | null {
  const rules = parseRoomOccupancyRulesJsonb(rulesRaw)
  if (roomType === "double") return rules.doubleMultiple
  if (roomType === "triple") return rules.tripleMultiple
  if (roomType === "quad") return rules.quadMultiple
  if (roomType === "quint") return rules.quintMultiple
  return 1
}

export interface ResolvedV2BookingOption {
  option: typeof schema.umrahPackageOptions.$inferSelect
  flightGroup: typeof schema.umrahFlightGroups.$inferSelect
  stayLegs: Array<typeof schema.umrahPackageStayLegs.$inferSelect>
  departureCity: { id: string; cityName: string; airportCode: string } | null
  airline: { id: string; name: string; iataCode: string } | null
}

export function pickV2OptionRetailPrice(
  opt: Pick<
    typeof schema.umrahPackageOptions.$inferSelect,
    "sharingPkr" | "quintPkr" | "quadPkr" | "triplePkr" | "doublePkr"
  >,
  roomType: "sharing" | "quint" | "quad" | "triple" | "double"
): number {
  const val =
    roomType === "sharing"
      ? opt.sharingPkr
      : roomType === "quint"
        ? opt.quintPkr
        : roomType === "quad"
          ? opt.quadPkr
          : roomType === "triple"
            ? opt.triplePkr
            : opt.doublePkr
  return typeof val === "number" && Number.isFinite(val) && val > 0
    ? Math.round(val)
    : 0
}

export function pickV2OptionNetPrice(
  opt: Pick<
    typeof schema.umrahPackageOptions.$inferSelect,
    | "netSharingPkr"
    | "netQuintPkr"
    | "netQuadPkr"
    | "netTriplePkr"
    | "netDoublePkr"
  >,
  roomType: "sharing" | "quint" | "quad" | "triple" | "double"
): number | null {
  const val =
    roomType === "sharing"
      ? opt.netSharingPkr
      : roomType === "quint"
        ? opt.netQuintPkr
        : roomType === "quad"
          ? opt.netQuadPkr
          : roomType === "triple"
            ? opt.netTriplePkr
            : opt.netDoublePkr
  return typeof val === "number" && Number.isFinite(val) && val > 0
    ? Math.round(val)
    : null
}

export function mapV2StayLegsToStayLegs(
  legs: ReadonlyArray<Partial<typeof schema.umrahPackageStayLegs.$inferSelect>>
): StayLeg[] {
  return [...legs]
    .filter(
      (l) =>
        typeof l.hotelNameSnapshot === "string" &&
        l.hotelNameSnapshot.trim().length > 0 &&
        (l.city === "makkah" || l.city === "madinah")
    )
    .sort((a, b) => (a.legOrder ?? 1) - (b.legOrder ?? 1))
    .map((l, idx) =>
      stayLegSchema.parse({
        leg: idx + 1,
        city: l.city,
        hotelId: l.hotelId ?? null,
        name: l.hotelNameSnapshot!.trim(),
        stars:
          typeof l.starsSnapshot === "number" &&
          l.starsSnapshot >= 1 &&
          l.starsSnapshot <= 5
            ? Math.round(l.starsSnapshot)
            : null,
        distanceMeters:
          typeof l.distanceMetersSnapshot === "number" &&
          l.distanceMetersSnapshot >= 0
            ? Math.round(l.distanceMetersSnapshot)
            : null,
        isShuttle: Boolean(l.isShuttle),
        orSimilar: l.propertyGuarantee === "or_similar_pool",
        nights: Math.max(0, Math.round(l.nights ?? 0)),
        checkInDate: l.checkInDate ?? null,
        checkOutDate: l.checkOutDate ?? null,
      })
    )
}

function matchesV2OptionCode(
  candidate: typeof schema.umrahPackageOptions.$inferSelect,
  flightGroupId: string,
  targetLower: string
): boolean {
  if (candidate.id.toLowerCase() === targetLower) return true
  if (candidate.optionCode.trim().toLowerCase() === targetLower) return true
  if (candidate.slug.trim().toLowerCase() === targetLower) return true
  if (
    candidate.rawOptionRef &&
    candidate.rawOptionRef.trim().toLowerCase() === targetLower
  ) {
    return true
  }
  if (candidate.vendorExternalRef.trim().toLowerCase() === targetLower) {
    return true
  }
  if (candidate.title.trim().toLowerCase() === targetLower) return true
  if (
    buildMatrixOptionCode(flightGroupId, candidate.optionCode).toLowerCase() ===
    targetLower
  ) {
    return true
  }
  if (
    candidate.rawOptionRef &&
    buildMatrixOptionCode(
      flightGroupId,
      candidate.rawOptionRef
    ).toLowerCase() === targetLower
  ) {
    return true
  }
  if (
    buildMatrixOptionCode(
      flightGroupId,
      candidate.vendorExternalRef
    ).toLowerCase() === targetLower
  ) {
    return true
  }
  if (
    buildMatrixOptionCode(candidate.id, candidate.optionCode).toLowerCase() ===
    targetLower
  ) {
    return true
  }
  if (
    candidate.rawOptionRef &&
    buildMatrixOptionCode(
      candidate.id,
      candidate.rawOptionRef
    ).toLowerCase() === targetLower
  ) {
    return true
  }
  return false
}

export async function resolveV2PackageOptionTx(
  tx: DbOrTx,
  params: {
    packageOptionId?: string | null
    flightGroupId?: string | null
    optionCode?: string | null
    requirePublished?: boolean
    excludeArchived?: boolean
  }
): Promise<
  | { ok: true; data: ResolvedV2BookingOption }
  | { ok: false; code: "NOT_FOUND" | "MISMATCH" | "INACTIVE"; error: string }
> {
  const cleanOptId = (params.packageOptionId ?? "").trim() || null
  const cleanFgId = (params.flightGroupId ?? "").trim() || null
  const cleanOptCode = (params.optionCode ?? "").trim() || null
  const requirePublished = params.requirePublished === true
  const excludeArchived = params.excludeArchived !== false

  let matchedOpt: typeof schema.umrahPackageOptions.$inferSelect | null = null
  let matchedFg: typeof schema.umrahFlightGroups.$inferSelect | null = null

  if (cleanOptId) {
    const [opt] = await tx
      .select()
      .from(schema.umrahPackageOptions)
      .where(eq(schema.umrahPackageOptions.id, cleanOptId))
      .limit(1)
    if (opt) {
      if (cleanFgId && opt.flightGroupId !== cleanFgId) {
        return {
          ok: false,
          code: "MISMATCH",
          error:
            "Selected package option does not belong to this flight group.",
        }
      }
      matchedOpt = opt
    } else if (!cleanFgId) {
      // Compat fallback: if a caller passed a flightGroup UUID as packageId, locate its option
      const [fgFallback] = await tx
        .select()
        .from(schema.umrahFlightGroups)
        .where(eq(schema.umrahFlightGroups.id, cleanOptId))
        .limit(1)
      if (fgFallback) {
        matchedFg = fgFallback
      }
    }
  }

  if (!matchedFg && (matchedOpt?.flightGroupId || cleanFgId)) {
    const fgLookupId = matchedOpt?.flightGroupId ?? cleanFgId!
    const [fg] = await tx
      .select()
      .from(schema.umrahFlightGroups)
      .where(eq(schema.umrahFlightGroups.id, fgLookupId))
      .limit(1)
    matchedFg = fg ?? null
  }

  if (!matchedFg) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Selected Umrah flight group or package option was not found.",
    }
  }

  if (excludeArchived && matchedFg.archivedAt !== null) {
    return {
      ok: false,
      code: "INACTIVE",
      error: "Selected Umrah flight group has been archived.",
    }
  }

  // If caller passed an explicit optionCode or no option was matched directly,
  // check sibling options strictly within the SAME flight group.
  if (!matchedOpt || (cleanOptCode && !matchesV2OptionCode(matchedOpt, matchedFg.id, cleanOptCode.toLowerCase()))) {
    const siblings = await tx
      .select()
      .from(schema.umrahPackageOptions)
      .where(eq(schema.umrahPackageOptions.flightGroupId, matchedFg.id))

    const eligibleSiblings = siblings.filter(
      (s) =>
        (!excludeArchived || s.archivedAt === null) &&
        (!requirePublished || s.isPublished)
    )

    if (cleanOptCode) {
      const targetLower = cleanOptCode.toLowerCase()
      let siblingHit = eligibleSiblings.find((s) =>
        matchesV2OptionCode(s, matchedFg!.id, targetLower)
      )
      const currentCanonicalKey =
        typeof matchedFg.canonicalFlightKey === "string"
          ? matchedFg.canonicalFlightKey.trim()
          : ""
      if (!siblingHit && currentCanonicalKey.length > 0) {
        const clusterGroups = await tx
          .select({
            id: schema.umrahFlightGroups.id,
            canonicalFlightKey: schema.umrahFlightGroups.canonicalFlightKey,
            archivedAt: schema.umrahFlightGroups.archivedAt,
          })
          .from(schema.umrahFlightGroups)
          .where(
            and(
              eq(
                schema.umrahFlightGroups.canonicalFlightKey,
                currentCanonicalKey
              ),
              ne(schema.umrahFlightGroups.id, matchedFg.id)
            )
          )
          .limit(50)
        const eligibleClusterIds = clusterGroups
          .filter(
            (g) =>
              g.id !== matchedFg!.id &&
              g.canonicalFlightKey === currentCanonicalKey &&
              (!excludeArchived || g.archivedAt === null)
          )
          .map((g) => g.id)
        if (eligibleClusterIds.length > 0) {
          const crossOpts = await tx
            .select()
            .from(schema.umrahPackageOptions)
            .where(
              inArray(
                schema.umrahPackageOptions.flightGroupId,
                eligibleClusterIds
              )
            )
          const eligibleCross = crossOpts.filter(
            (s) =>
              (!excludeArchived || s.archivedAt === null) &&
              (!requirePublished || s.isPublished)
          )
          siblingHit = eligibleCross.find(
            (s) =>
              matchesV2OptionCode(s, s.flightGroupId, targetLower) ||
              matchesV2OptionCode(s, matchedFg!.id, targetLower)
          )
        }
      }
      if (!siblingHit) {
        return {
          ok: false,
          code: "NOT_FOUND",
          error:
            "Selected hotel package option is invalid or no longer available for this flight group.",
        }
      }
      if (siblingHit.flightGroupId !== matchedFg.id) {
        const [siblingFg] = await tx
          .select()
          .from(schema.umrahFlightGroups)
          .where(eq(schema.umrahFlightGroups.id, siblingHit.flightGroupId))
          .limit(1)
        if (!siblingFg) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error:
              "Selected Umrah flight group or package option was not found.",
          }
        }
        if (excludeArchived && siblingFg.archivedAt !== null) {
          return {
            ok: false,
            code: "INACTIVE",
            error: "Selected Umrah flight group has been archived.",
          }
        }
        const siblingCanonicalKey =
          typeof siblingFg.canonicalFlightKey === "string"
            ? siblingFg.canonicalFlightKey.trim()
            : ""
        if (
          currentCanonicalKey.length === 0 ||
          siblingCanonicalKey.length === 0 ||
          !canonicalFlightKeysCompatible(
            currentCanonicalKey,
            siblingCanonicalKey
          )
        ) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error:
              "Selected hotel package option is invalid or no longer available for this flight group.",
          }
        }
        matchedFg = siblingFg
      }
      matchedOpt = siblingHit
    } else if (!matchedOpt) {
      const lead =
        eligibleSiblings.find((s) => s.isLeadOption) ??
        [...eligibleSiblings].sort(
          (a, b) =>
            (a.leadPricePkr ?? Number.POSITIVE_INFINITY) -
            (b.leadPricePkr ?? Number.POSITIVE_INFINITY)
        )[0] ??
        null
      matchedOpt = lead
    }
  }

  if (!matchedOpt) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Selected Umrah package option is not available.",
    }
  }

  if (excludeArchived && matchedOpt.archivedAt !== null) {
    return {
      ok: false,
      code: "INACTIVE",
      error: "Selected Umrah package option has been archived.",
    }
  }

  if (requirePublished && !matchedOpt.isPublished) {
    return {
      ok: false,
      code: "INACTIVE",
      error: "Selected Umrah package option is not currently published.",
    }
  }

  const [stayLegs, depCityRows, airlineRows] = await Promise.all([
    tx
      .select()
      .from(schema.umrahPackageStayLegs)
      .where(eq(schema.umrahPackageStayLegs.packageOptionId, matchedOpt.id)),
    matchedFg.departureCityId
      ? tx
          .select({
            id: schema.departureCities.id,
            cityName: schema.departureCities.cityName,
            airportCode: schema.departureCities.airportCode,
          })
          .from(schema.departureCities)
          .where(eq(schema.departureCities.id, matchedFg.departureCityId))
          .limit(1)
      : Promise.resolve([]),
    matchedFg.airlineId
      ? tx
          .select({
            id: schema.airlines.id,
            name: schema.airlines.name,
            iataCode: schema.airlines.iataCode,
          })
          .from(schema.airlines)
          .where(eq(schema.airlines.id, matchedFg.airlineId))
          .limit(1)
      : Promise.resolve([]),
  ])

  stayLegs.sort((a, b) => a.legOrder - b.legOrder)

  return {
    ok: true,
    data: {
      option: matchedOpt,
      flightGroup: matchedFg,
      stayLegs,
      departureCity: depCityRows[0] ?? null,
      airline: airlineRows[0] ?? null,
    },
  }
}

function pickV2TierRetailAndNet(
  opt: Partial<typeof schema.umrahPackageOptions.$inferSelect>,
  roomType: "sharing" | "quint" | "quad" | "triple" | "double"
): { retailPkr: number | null; netPkr: number | null } {
  if (roomType === "sharing") {
    return {
      retailPkr: typeof opt.sharingPkr === "number" ? opt.sharingPkr : null,
      netPkr: typeof opt.netSharingPkr === "number" ? opt.netSharingPkr : null,
    }
  }
  if (roomType === "quint") {
    return {
      retailPkr: typeof opt.quintPkr === "number" ? opt.quintPkr : null,
      netPkr: typeof opt.netQuintPkr === "number" ? opt.netQuintPkr : null,
    }
  }
  if (roomType === "quad") {
    return {
      retailPkr: typeof opt.quadPkr === "number" ? opt.quadPkr : null,
      netPkr: typeof opt.netQuadPkr === "number" ? opt.netQuadPkr : null,
    }
  }
  if (roomType === "triple") {
    return {
      retailPkr: typeof opt.triplePkr === "number" ? opt.triplePkr : null,
      netPkr: typeof opt.netTriplePkr === "number" ? opt.netTriplePkr : null,
    }
  }
  return {
    retailPkr: typeof opt.doublePkr === "number" ? opt.doublePkr : null,
    netPkr: typeof opt.netDoublePkr === "number" ? opt.netDoublePkr : null,
  }
}

/**
 * Pure V2 transactional snapshot builder for `group_booking` inserts (`Spec 0087`).
 * Freezes vendor attribution, upstream/raw option refs, flight schedule from
 * `umrah_flight_groups`, normalized `umrah_package_stay_legs`, inclusions,
 * CWB/CNB pax split, unit/total retail & net PKR, and up to 5 competing backup
 * offers sharing the same `canonicalFlightKey`.
 */
export async function captureGroupPackageSnapshotTx(
  tx: DbOrTx,
  input: {
    optionRow: Partial<typeof schema.umrahPackageOptions.$inferSelect> & {
      id: string
    }
    flightGroupRow?: Partial<typeof schema.umrahFlightGroups.$inferSelect> | null
    stayLegs?: ReadonlyArray<
      Partial<typeof schema.umrahPackageStayLegs.$inferSelect>
    > | null
    supplierId: string | null
    airlineId: string | null
    departureCityId: string | null
    optionCode: string | null
    fallbackMakkahHotelName?: string | null
    fallbackMadinahHotelName?: string | null
    fallbackMakkahNights?: number | null
    fallbackMadinahNights?: number | null
    fallbackBatchCode?: string | null
    fallbackOutboundFlightNumber?: string | null
    fallbackReturnFlightNumber?: string | null
    fallbackDepartureDate?: string | null
    fallbackReturnDate?: string | null
    includesVisa?: boolean
    includesTransport?: boolean
    includesZiyarat?: boolean
    roomType: "sharing" | "quint" | "quad" | "triple" | "double"
    pax: {
      adults: number
      childrenWithBed: number
      childrenWithoutBed: number
      infants: number
    }
    pricing: {
      unitRetailPkr: number | null
      unitNetPkr: number | null
      cwbRetailPkr: number | null
      cwbNetPkr: number | null
      infantRetailPkr: number | null
      infantNetPkr: number | null
      totalRetailPkr: number
      totalNetPkr: number | null
    }
    landOnly?: InquirySnapshotLandOnly | null
    preferredCitySequence?: CitySequence | null
    existingSwapHistory?: ReadonlyArray<InquirySnapshotSwapEvent>
    todayPktIso: string
    now?: Date
  }
): Promise<CapturedApplicationSnapshotBundle> {
  const { optionRow, flightGroupRow } = input
  const optionId = optionRow.id
  const supplierId =
    input.supplierId ?? optionRow.supplierId ?? flightGroupRow?.supplierId ?? null
  const flightGroupId = flightGroupRow?.id ?? optionRow.flightGroupId ?? null
  const isLandOnly =
    !flightGroupRow || flightGroupRow.packageMode === "land_only"

  const vendorRefCandidate = safeSlice(
    optionRow.vendorExternalRef ?? flightGroupRow?.vendorExternalRef ?? null,
    160
  )
  const pkgSyncWhere =
    supplierId && vendorRefCandidate
      ? and(
          inArray(schema.vendorSyncItems.status, ["published", "staged"]),
          or(
            eq(schema.vendorSyncItems.publishedOptionId, optionId),
            and(
              eq(schema.vendorSyncItems.supplierId, supplierId),
              eq(schema.vendorSyncItems.vendorExternalRef, vendorRefCandidate)
            )
          )
        )
      : and(
          eq(schema.vendorSyncItems.publishedOptionId, optionId),
          inArray(schema.vendorSyncItems.status, ["published", "staged"])
        )
  const pkgSyncSelect = tx
    .select({
      vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
      upstreamSource: schema.vendorSyncItems.upstreamSource,
      status: schema.vendorSyncItems.status,
      publishedOptionId: schema.vendorSyncItems.publishedOptionId,
      publishedFlightGroupId: schema.vendorSyncItems.publishedFlightGroupId,
      supplierId: schema.vendorSyncItems.supplierId,
      lastSyncedAt: schema.vendorSyncItems.lastSyncedAt,
      payloadJson: schema.vendorSyncItems.payloadJson,
    })
    .from(schema.vendorSyncItems)
    .where(pkgSyncWhere)
  const rawPkgSyncRows = await (typeof (
    pkgSyncSelect as { orderBy?: unknown }
  ).orderBy === "function"
    ? pkgSyncSelect
        .orderBy(
          desc(schema.vendorSyncItems.lastSyncedAt),
          desc(schema.vendorSyncItems.updatedAt)
        )
        .limit(5)
    : pkgSyncSelect.limit(5))

  const pkgSyncRows = Array.isArray(rawPkgSyncRows)
    ? rawPkgSyncRows
        .filter((r) => {
          if (!r || typeof r.vendorExternalRef !== "string") return false
          const statusOk =
            r.status === undefined ||
            r.status === null ||
            r.status === "published" ||
            r.status === "staged"
          if (!statusOk) return false
          const legacyPkgId = (r as { publishedPackageId?: unknown })
            .publishedPackageId
          const matchesOption =
            r.publishedOptionId === optionId || legacyPkgId === optionId
          const matchesSupplierRef = Boolean(
            supplierId &&
              vendorRefCandidate &&
              r.vendorExternalRef === vendorRefCandidate &&
              (r.supplierId === undefined ||
                r.supplierId === null ||
                r.supplierId === supplierId)
          )
          return matchesOption || matchesSupplierRef
        })
        .sort((a, b) => {
          const aPub = a.status === "published" ? 0 : 1
          const bPub = b.status === "published" ? 0 : 1
          if (aPub !== bPub) return aPub - bPub
          const aTs = a.lastSyncedAt ? new Date(a.lastSyncedAt).getTime() : 0
          const bTs = b.lastSyncedAt ? new Date(b.lastSyncedAt).getTime() : 0
          return bTs - aTs
        })
    : []
  const pkgSyncRow = pkgSyncRows[0] ?? null

  const loadedStayLegs =
    input.stayLegs && input.stayLegs.length > 0
      ? input.stayLegs
      : await tx
          .select()
          .from(schema.umrahPackageStayLegs)
          .where(eq(schema.umrahPackageStayLegs.packageOptionId, optionId))

  const supplierRow = supplierId
    ? (
        await tx
          .select({
            id: schema.suppliers.id,
            slug: schema.suppliers.slug,
            vendorAdapter: schema.suppliers.vendorAdapter,
            supplierTier: schema.suppliers.supplierTier,
            defaultPriceBasis: schema.suppliers.defaultPriceBasis,
            supportsCommissionDeduction:
              schema.suppliers.supportsCommissionDeduction,
            commissionDeductionPkr: schema.suppliers.commissionDeductionPkr,
            umrahMarkupMode: schema.suppliers.umrahMarkupMode,
            umrahMarkupValue: schema.suppliers.umrahMarkupValue,
            seatFulfillmentMode: schema.suppliers.seatFulfillmentMode,
            bankSettlementReady: schema.suppliers.bankSettlementReady,
            holdPolicySummary: schema.suppliers.holdPolicySummary,
            requiresPortal2fa: schema.suppliers.requiresPortal2fa,
          })
          .from(schema.suppliers)
          .where(eq(schema.suppliers.id, supplierId))
          .limit(1)
      ).find((s) => s?.id === supplierId && typeof s.slug === "string") ?? null
    : null

  const airlineId = input.airlineId ?? flightGroupRow?.airlineId ?? null
  const airlineRow = airlineId
    ? (
        await tx
          .select({
            id: schema.airlines.id,
            iataCode: schema.airlines.iataCode,
            name: schema.airlines.name,
          })
          .from(schema.airlines)
          .where(eq(schema.airlines.id, airlineId))
          .limit(1)
      ).find((a) => a?.id === airlineId && typeof a.iataCode === "string") ??
      null
    : null

  const depCityId =
    input.departureCityId ?? flightGroupRow?.departureCityId ?? null
  const depCityRow = depCityId
    ? (
        await tx
          .select({
            id: schema.departureCities.id,
            airportCode: schema.departureCities.airportCode,
          })
          .from(schema.departureCities)
          .where(eq(schema.departureCities.id, depCityId))
          .limit(1)
      ).find(
        (c) => c?.id === depCityId && typeof c.airportCode === "string"
      ) ?? null
    : null

  // Capture up to 5 competing active vendor offers sharing the same canonicalFlightKey
  const backupVendors: InquirySnapshotBackupVendor[] = []
  const canonicalFlightKey =
    typeof flightGroupRow?.canonicalFlightKey === "string" &&
    flightGroupRow.canonicalFlightKey.trim().length > 0
      ? flightGroupRow.canonicalFlightKey.trim()
      : null

  if (canonicalFlightKey) {
    const competingGroups = (
      await tx
        .select({
          id: schema.umrahFlightGroups.id,
          canonicalFlightKey: schema.umrahFlightGroups.canonicalFlightKey,
          status: schema.umrahFlightGroups.status,
          departureDate: schema.umrahFlightGroups.departureDate,
          totalSeats: schema.umrahFlightGroups.totalSeats,
          bookedSeats: schema.umrahFlightGroups.bookedSeats,
          vendorExternalRef: schema.umrahFlightGroups.vendorExternalRef,
          archivedAt: schema.umrahFlightGroups.archivedAt,
        })
        .from(schema.umrahFlightGroups)
        .where(
          and(
            eq(schema.umrahFlightGroups.canonicalFlightKey, canonicalFlightKey),
            flightGroupId
              ? ne(schema.umrahFlightGroups.id, flightGroupId)
              : undefined
          )
        )
        .limit(20)
    ).filter(
      (g) =>
        g &&
        g.canonicalFlightKey === canonicalFlightKey &&
        g.id !== flightGroupId &&
        g.archivedAt === null &&
        (g.status === "open" || g.status === "filling_fast") &&
        typeof g.departureDate === "string" &&
        g.departureDate >= input.todayPktIso &&
        typeof g.totalSeats === "number" &&
        typeof g.bookedSeats === "number" &&
        g.totalSeats - g.bookedSeats > 0
    )

    const competingGroupIds = competingGroups.map((g) => g.id)
    if (competingGroupIds.length > 0) {
      const competingOpts = (
        await tx
          .select({
            id: schema.umrahPackageOptions.id,
            flightGroupId: schema.umrahPackageOptions.flightGroupId,
            supplierId: schema.umrahPackageOptions.supplierId,
            vendorExternalRef: schema.umrahPackageOptions.vendorExternalRef,
            rawOptionRef: schema.umrahPackageOptions.rawOptionRef,
            isPublished: schema.umrahPackageOptions.isPublished,
            archivedAt: schema.umrahPackageOptions.archivedAt,
            sharingPkr: schema.umrahPackageOptions.sharingPkr,
            quintPkr: schema.umrahPackageOptions.quintPkr,
            quadPkr: schema.umrahPackageOptions.quadPkr,
            triplePkr: schema.umrahPackageOptions.triplePkr,
            doublePkr: schema.umrahPackageOptions.doublePkr,
            netSharingPkr: schema.umrahPackageOptions.netSharingPkr,
            netQuintPkr: schema.umrahPackageOptions.netQuintPkr,
            netQuadPkr: schema.umrahPackageOptions.netQuadPkr,
            netTriplePkr: schema.umrahPackageOptions.netTriplePkr,
            netDoublePkr: schema.umrahPackageOptions.netDoublePkr,
          })
          .from(schema.umrahPackageOptions)
          .where(inArray(schema.umrahPackageOptions.flightGroupId, competingGroupIds))
      ).filter(
        (o) =>
          o &&
          o.id !== optionId &&
          o.isPublished === true &&
          o.archivedAt === null &&
          typeof o.supplierId === "string"
      )

      const competingSupplierIds = Array.from(
        new Set(competingOpts.map((o) => o.supplierId))
      )
      const competingSuppliers =
        competingSupplierIds.length > 0
          ? (
              await tx
                .select({
                  id: schema.suppliers.id,
                  slug: schema.suppliers.slug,
                  supplierTier: schema.suppliers.supplierTier,
                  isActive: schema.suppliers.isActive,
                })
                .from(schema.suppliers)
                .where(inArray(schema.suppliers.id, competingSupplierIds))
            ).filter(
              (s) => s && typeof s.slug === "string" && s.isActive !== false
            )
          : []

      const groupById = new Map(competingGroups.map((g) => [g.id, g]))
      const supById = new Map(competingSuppliers.map((s) => [s.id, s]))

      for (const compOpt of competingOpts) {
        const compGroup = groupById.get(compOpt.flightGroupId)
        if (!compGroup) continue
        const compSup = supById.get(compOpt.supplierId)
        if (!compSup) continue
        const tierPrices = pickV2TierRetailAndNet(compOpt, input.roomType)
        backupVendors.push({
          supplierId: compSup.id,
          vendorKey: compSup.slug,
          supplierTier: compSup.supplierTier ?? "direct",
          vendorExternalRef: safeSlice(
            compOpt.vendorExternalRef ?? compGroup.vendorExternalRef,
            160
          ),
          rawOptionRef: safeSlice(compOpt.rawOptionRef, 200),
          unitNetPkr:
            typeof tierPrices.netPkr === "number" && tierPrices.netPkr >= 0
              ? Math.round(tierPrices.netPkr)
              : null,
          unitRetailPkr:
            typeof tierPrices.retailPkr === "number" &&
            tierPrices.retailPkr >= 0
              ? Math.round(tierPrices.retailPkr)
              : null,
          seatsRemaining: Math.max(0, compGroup.totalSeats - compGroup.bookedSeats),
        })
      }
    }
  }

  const vendorExternalRefSnapshot = safeSlice(
    optionRow.vendorExternalRef ??
      flightGroupRow?.vendorExternalRef ??
      pkgSyncRow?.vendorExternalRef ??
      null,
    160
  )
  const rawOptionRefSnapshot = safeSlice(
    optionRow.rawOptionRef && !isHashedMatrixOptionCode(optionRow.rawOptionRef)
      ? optionRow.rawOptionRef
      : optionRow.optionCode && !isHashedMatrixOptionCode(optionRow.optionCode)
        ? optionRow.optionCode
        : null,
    200
  )
  const upstreamSourceSnapshot = safeSlice(
    optionRow.upstreamSource ??
      flightGroupRow?.upstreamSource ??
      pkgSyncRow?.upstreamSource ??
      null,
    64
  )

  const explicitDepArrival =
    safeSlice(flightGroupRow?.arrivalAirportCode, 8)?.toUpperCase() ?? null

  const normalizedLegs = mapV2StayLegsToStayLegs(loadedStayLegs)
  const stays =
    normalizedLegs.length > 0
      ? normalizedLegs
      : buildStayLegsFromGroupPackage({
          preferredArrivalAirportCode: explicitDepArrival,
          citySequence: input.preferredCitySequence ?? null,
          fallbackMakkahName: input.fallbackMakkahHotelName ?? null,
          fallbackMadinahName: input.fallbackMadinahHotelName ?? null,
          defaultMakkahNights: Math.max(
            0,
            Math.round(
              input.fallbackMakkahNights ?? optionRow.totalMakkahNights ?? 0
            )
          ),
          defaultMadinahNights: Math.max(
            0,
            Math.round(
              input.fallbackMadinahNights ?? optionRow.totalMadinahNights ?? 0
            )
          ),
        })

  const hotelMealPlan =
    normalizeMealPlan(optionRow.hotelMealPlan) ?? "room_only"
  const giftedInclusions = parseStringArrayJsonb(optionRow.giftedInclusions)

  const roomOccupancyRule = getRoomMultipleFromRules(
    optionRow.roomOccupancyRulesJson,
    input.roomType
  )

  const resolvedPriceBasis =
    optionRow.priceBasis ?? supplierRow?.defaultPriceBasis ?? null

  const fulfillmentPolicy: InquirySnapshotFulfillmentPolicy | null = supplierRow
    ? {
        seatFulfillmentMode:
          supplierRow.seatFulfillmentMode ?? "held_allotment",
        bankSettlementReady: supplierRow.bankSettlementReady !== false,
        holdPolicySummary: safeSlice(supplierRow.holdPolicySummary, 500),
        requiresPortal2fa: supplierRow.requiresPortal2fa === true,
      }
    : null

  const resolvedUpstreamRefs = extractUpstreamRefs(
    pkgSyncRow?.payloadJson ?? null,
    {
      vendorExternalRef: vendorExternalRefSnapshot,
      rawOptionRef: rawOptionRefSnapshot,
      upstreamSource: upstreamSourceSnapshot,
    }
  )

  const vendor: InquirySnapshotVendor | null =
    supplierRow ||
    vendorExternalRefSnapshot ||
    rawOptionRefSnapshot ||
    upstreamSourceSnapshot
      ? {
          supplierId: supplierId ?? null,
          vendorKey: supplierRow?.slug ?? null,
          adapter: supplierRow?.vendorAdapter ?? null,
          supplierTier: supplierRow?.supplierTier ?? null,
          vendorExternalRef: vendorExternalRefSnapshot,
          rawOptionRef: rawOptionRefSnapshot,
          optionCode: safeSlice(
            input.optionCode ?? optionRow.optionCode ?? null,
            160
          ),
          upstreamSource: upstreamSourceSnapshot,
          priceBasis: resolvedPriceBasis,
          commissionDeductionPkr:
            typeof optionRow.commissionDeductionPkr === "number" &&
            optionRow.commissionDeductionPkr > 0
              ? optionRow.commissionDeductionPkr
              : typeof supplierRow?.commissionDeductionPkr === "number"
                ? supplierRow.commissionDeductionPkr
                : null,
          markupMode:
            optionRow.customMarkupMode ?? supplierRow?.umrahMarkupMode ?? null,
          markupValue:
            typeof optionRow.customMarkupValue === "number"
              ? optionRow.customMarkupValue
              : typeof supplierRow?.umrahMarkupValue === "number"
                ? supplierRow.umrahMarkupValue
                : null,
          upstreamRefs: resolvedUpstreamRefs,
          fulfillmentPolicy,
        }
      : null

  const seatsRemainingAtInquiry =
    flightGroupRow?.status === "sold_out" || flightGroupRow?.status === "closed"
      ? 0
      : typeof flightGroupRow?.totalSeats === "number" &&
          typeof flightGroupRow?.bookedSeats === "number"
        ? Math.max(0, flightGroupRow.totalSeats - flightGroupRow.bookedSeats)
        : null

  const derivedCitySequence =
    input.preferredCitySequence ??
    inferCitySequenceFromStays(stays, explicitDepArrival)

  const resolvedArrivalAirportCode =
    explicitDepArrival ??
    (derivedCitySequence?.startsWith("madinah") ? "MED" : "JED")

  const parsedDepSegments = parseFlightSegmentsJsonb(flightGroupRow?.segmentsJson)
  const depStopsCount =
    typeof flightGroupRow?.stopsCount === "number" &&
    flightGroupRow.stopsCount > 0
      ? Math.floor(flightGroupRow.stopsCount)
      : parsedDepSegments && parsedDepSegments.outbound.length > 1
        ? parsedDepSegments.outbound.length - 1
        : 0
  const depViaAirportCode =
    safeSlice(flightGroupRow?.viaAirportCode, 8)?.toUpperCase() ??
    (depStopsCount > 0 &&
    parsedDepSegments &&
    parsedDepSegments.outbound.length > 1
      ? parsedDepSegments.outbound[0]!.destinationCode
      : null)
  const depIsDirect =
    typeof flightGroupRow?.isDirect === "boolean"
      ? flightGroupRow.isDirect && depStopsCount === 0
      : depStopsCount === 0

  const flight: InquirySnapshotFlight | null = isLandOnly
    ? null
    : {
        canonicalFlightKey,
        batchCode: safeSlice(
          flightGroupRow?.batchCode ?? input.fallbackBatchCode ?? null,
          64
        ),
        gatewayCode: depCityRow?.airportCode ?? null,
        arrivalAirportCode: resolvedArrivalAirportCode,
        sector: buildHonestFlightSector({
          gatewayCode: depCityRow?.airportCode ?? null,
          arrivalAirportCode: resolvedArrivalAirportCode,
          viaAirportCode: depViaAirportCode,
          stopsCount: depStopsCount,
          isRoundTrip: true,
          segments: parsedDepSegments,
        }),
        isRoundTrip: true,
        isDirect: depIsDirect,
        stopsCount: depStopsCount,
        viaAirportCode: depViaAirportCode,
        segments: parsedDepSegments,
        airlineIata: airlineRow?.iataCode ?? null,
        airlineName:
          airlineRow?.name ??
          safeSlice(flightGroupRow?.airlineNameSnapshot, 120),
        outboundFlightNumber: safeSlice(
          flightGroupRow?.outboundFlightNo ??
            input.fallbackOutboundFlightNumber ??
            null,
          64
        ),
        outboundDate: safeSlice(
          flightGroupRow?.departureDate ?? input.fallbackDepartureDate ?? null,
          32
        ),
        outboundTime: safeSlice(flightGroupRow?.outboundDepTime, 16),
        outboundArrivalTime: safeSlice(flightGroupRow?.outboundArrTime, 16),
        outboundArrivesNextDay: Boolean(flightGroupRow?.outboundArrivesNextDay),
        returnFlightNumber: safeSlice(
          flightGroupRow?.returnFlightNo ??
            input.fallbackReturnFlightNumber ??
            null,
          64
        ),
        returnDate: safeSlice(
          flightGroupRow?.returnDate ?? input.fallbackReturnDate ?? null,
          32
        ),
        returnTime: safeSlice(flightGroupRow?.returnDepTime, 16),
        returnArrivalTime: safeSlice(flightGroupRow?.returnArrTime, 16),
        returnArrivesNextDay: Boolean(flightGroupRow?.returnArrivesNextDay),
        baggageAllowance: safeSlice(flightGroupRow?.baggageLabel, 200),
        outboundBaggageKg:
          typeof flightGroupRow?.outboundBaggageKg === "number"
            ? flightGroupRow.outboundBaggageKg
            : null,
        returnBaggageKg:
          typeof flightGroupRow?.returnBaggageKg === "number"
            ? flightGroupRow.returnBaggageKg
            : null,
        mealIncluded:
          typeof flightGroupRow?.inFlightMealIncluded === "boolean"
            ? flightGroupRow.inFlightMealIncluded
            : null,
        seatsRemainingAtInquiry,
      }

  const landOnlyInfo: InquirySnapshotLandOnly | null = isLandOnly
    ? {
        preferredArrivalDate:
          input.landOnly?.preferredArrivalDate ??
          safeSlice(input.fallbackDepartureDate, 32),
        calculatedDepartureDate:
          input.landOnly?.calculatedDepartureDate ??
          safeSlice(input.fallbackReturnDate, 32),
        ownFlightDetails: safeSlice(input.landOnly?.ownFlightDetails, 300),
      }
    : null

  const normalizedTotalNetPkr =
    typeof input.pricing.totalNetPkr === "number" &&
    input.pricing.totalNetPkr >= 0
      ? Math.round(input.pricing.totalNetPkr)
      : null

  const effectiveCommissionPerPax =
    typeof optionRow.commissionDeductionPkr === "number" &&
    optionRow.commissionDeductionPkr > 0
      ? optionRow.commissionDeductionPkr
      : (supplierRow?.commissionDeductionPkr ?? 0)

  const pricingBreakdown = buildSnapshotPricingBreakdown({
    priceBasis: resolvedPriceBasis,
    bookingKind: "group_package",
    vendorAdapter: supplierRow?.vendorAdapter ?? null,
    packageMode: isLandOnly ? "land_only" : "with_flight",
    supportsCommissionDeduction:
      effectiveCommissionPerPax > 0 &&
      (supplierRow?.supportsCommissionDeduction ?? false),
    commissionDeductionPkr: effectiveCommissionPerPax,
    upstreamSource: upstreamSourceSnapshot,
    unitNetPkr: input.pricing.unitNetPkr,
    totalNetPkr: normalizedTotalNetPkr,
    bedPaxCount:
      Math.max(1, Math.round(input.pax.adults)) +
      Math.max(0, Math.round(input.pax.childrenWithBed)),
  })

  const snapshot = buildGroupPackageInquirySnapshot({
    capturedAtIso: (input.now ?? new Date()).toISOString(),
    packageMode: isLandOnly ? "land_only" : "with_flight",
    citySequence: derivedCitySequence,
    vendor,
    flight,
    landOnly: landOnlyInfo,
    hotels: {
      stays,
      inclusions: {
        visa: Boolean(input.includesVisa ?? optionRow.includesVisa ?? true),
        transport: Boolean(
          input.includesTransport ?? optionRow.includesTransport ?? true
        ),
        ziyarat: Boolean(
          input.includesZiyarat ?? optionRow.includesZiyarat ?? false
        ),
        giftedInclusions,
        hotelMealPlan,
      },
      roomOccupancyRule,
    },
    pricing: {
      selectedRoomType: input.roomType,
      pax: {
        adults: Math.max(1, Math.round(input.pax.adults)),
        childrenWithBed: Math.max(0, Math.round(input.pax.childrenWithBed)),
        childrenWithoutBed: Math.max(
          0,
          Math.round(input.pax.childrenWithoutBed)
        ),
        infants: Math.max(0, Math.round(input.pax.infants)),
      },
      unitRetailPkr: input.pricing.unitRetailPkr,
      unitNetPkr: input.pricing.unitNetPkr,
      cwbRetailPkr: input.pricing.cwbRetailPkr,
      cwbNetPkr: input.pricing.cwbNetPkr,
      infantRetailPkr: input.pricing.infantRetailPkr,
      infantNetPkr: input.pricing.infantNetPkr,
      totalRetailPkr: Math.max(0, Math.round(input.pricing.totalRetailPkr)),
      totalNetPkr: normalizedTotalNetPkr,
      pricingBreakdown,
    },
    backupVendors,
    swapHistory: input.existingSwapHistory,
  })

  return {
    inquirySnapshotJson: snapshot,
    vendorExternalRefSnapshot,
    rawOptionRefSnapshot,
    upstreamSourceSnapshot,
  }
}

/**
 * Single-table transactional snapshot builder for standalone `group_ticket` inserts.
 */
export async function captureGroupTicketSnapshotTx(
  tx: DbOrTx,
  input: {
    ticket: Partial<typeof schema.groupTickets.$inferSelect> & {
      id: string
      ticketCode: string
      outboundDate: string
      outboundFlightNumber: string
      totalSeats: number
      bookedSeats: number
      adultPricePkr: number
    }
    pax: { adults: number; children: number; infants: number }
    pricing: {
      unitRetailPkr: number
      unitNetPkr: number | null
      childRetailPkr?: number | null
      childNetPkr?: number | null
      infantRetailPkr: number
      infantNetPkr: number | null
      totalRetailPkr: number
      totalNetPkr: number | null
    }
    existingSwapHistory?: ReadonlyArray<InquirySnapshotSwapEvent>
    todayPktIso: string
    now?: Date
  }
): Promise<CapturedApplicationSnapshotBundle> {
  const { ticket } = input
  const supplierId = ticket.supplierId ?? null

  const ticketSyncSelect = tx
    .select({
      vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
      upstreamSource: schema.vendorSyncItems.upstreamSource,
      status: schema.vendorSyncItems.status,
      publishedTicketId: schema.vendorSyncItems.publishedTicketId,
      lastSyncedAt: schema.vendorSyncItems.lastSyncedAt,
      payloadJson: schema.vendorSyncItems.payloadJson,
    })
    .from(schema.vendorSyncItems)
    .where(
      and(
        eq(schema.vendorSyncItems.publishedTicketId, ticket.id),
        eq(schema.vendorSyncItems.itemKind, "group_ticket"),
        inArray(schema.vendorSyncItems.status, ["published", "staged"])
      )
    )
  const rawTicketSyncRows = await (typeof (
    ticketSyncSelect as { orderBy?: unknown }
  ).orderBy === "function"
    ? ticketSyncSelect
        .orderBy(
          desc(schema.vendorSyncItems.lastSyncedAt),
          desc(schema.vendorSyncItems.updatedAt)
        )
        .limit(5)
    : ticketSyncSelect.limit(5))

  const syncRows = rawTicketSyncRows
    .filter(
      (r) =>
        r &&
        typeof r.vendorExternalRef === "string" &&
        r.publishedTicketId === ticket.id &&
        (r.status === undefined ||
          r.status === null ||
          r.status === "published" ||
          r.status === "staged")
    )
    .sort((a, b) => {
      const aPub = a.status === "published" ? 0 : 1
      const bPub = b.status === "published" ? 0 : 1
      if (aPub !== bPub) return aPub - bPub
      const aTs = a.lastSyncedAt ? new Date(a.lastSyncedAt).getTime() : 0
      const bTs = b.lastSyncedAt ? new Date(b.lastSyncedAt).getTime() : 0
      return bTs - aTs
    })
  const syncRow = syncRows[0] ?? null

  const supplierRow = supplierId
    ? (
        await tx
          .select({
            id: schema.suppliers.id,
            slug: schema.suppliers.slug,
            vendorAdapter: schema.suppliers.vendorAdapter,
            supplierTier: schema.suppliers.supplierTier,
            defaultPriceBasis: schema.suppliers.defaultPriceBasis,
            supportsCommissionDeduction:
              schema.suppliers.supportsCommissionDeduction,
            commissionDeductionPkr: schema.suppliers.commissionDeductionPkr,
            ticketUmrahCommissionDeductionPkr:
              schema.suppliers.ticketUmrahCommissionDeductionPkr,
            ticketOtherCommissionDeductionPkr:
              schema.suppliers.ticketOtherCommissionDeductionPkr,
            ticketMarkupMode: schema.suppliers.ticketMarkupMode,
            ticketMarkupValue: schema.suppliers.ticketMarkupValue,
            seatFulfillmentMode: schema.suppliers.seatFulfillmentMode,
            bankSettlementReady: schema.suppliers.bankSettlementReady,
            holdPolicySummary: schema.suppliers.holdPolicySummary,
            requiresPortal2fa: schema.suppliers.requiresPortal2fa,
          })
          .from(schema.suppliers)
          .where(eq(schema.suppliers.id, supplierId))
          .limit(1)
      ).find((s) => s?.id === supplierId && typeof s.slug === "string") ?? null
    : null

  const airlineRow = ticket.airlineId
    ? (
        await tx
          .select({
            id: schema.airlines.id,
            iataCode: schema.airlines.iataCode,
            name: schema.airlines.name,
          })
          .from(schema.airlines)
          .where(eq(schema.airlines.id, ticket.airlineId))
          .limit(1)
      ).find(
        (a) => a?.id === ticket.airlineId && typeof a.iataCode === "string"
      ) ?? null
    : null

  const backupVendors: InquirySnapshotBackupVendor[] = []
  const canonicalTicketKey =
    typeof ticket.canonicalTicketKey === "string" &&
    ticket.canonicalTicketKey.trim().length > 0
      ? ticket.canonicalTicketKey.trim()
      : null

  if (canonicalTicketKey) {
    const competingTickets = (
      await tx
        .select({
          id: schema.groupTickets.id,
          supplierId: schema.groupTickets.supplierId,
          vendorExternalRef: schema.groupTickets.vendorExternalRef,
          ticketCode: schema.groupTickets.ticketCode,
          canonicalTicketKey: schema.groupTickets.canonicalTicketKey,
          isActive: schema.groupTickets.isActive,
          status: schema.groupTickets.status,
          outboundDate: schema.groupTickets.outboundDate,
          totalSeats: schema.groupTickets.totalSeats,
          bookedSeats: schema.groupTickets.bookedSeats,
          adultPricePkr: schema.groupTickets.adultPricePkr,
          netAdultPkr: schema.groupTickets.netAdultPkr,
        })
        .from(schema.groupTickets)
        .where(
          and(
            eq(schema.groupTickets.canonicalTicketKey, canonicalTicketKey),
            ne(schema.groupTickets.id, ticket.id)
          )
        )
        .limit(15)
    ).filter(
      (t) =>
        t &&
        t.id !== ticket.id &&
        t.canonicalTicketKey === canonicalTicketKey &&
        t.isActive === true &&
        (t.status === "open" || t.status === "filling_fast") &&
        t.outboundDate >= input.todayPktIso &&
        t.totalSeats - t.bookedSeats > 0 &&
        typeof t.supplierId === "string"
    )

    const compSupIds = Array.from(
      new Set(
        competingTickets
          .map((t) => t.supplierId)
          .filter((id): id is string => typeof id === "string" && id.length > 0)
      )
    )
    if (compSupIds.length > 0) {
      const compSups = (
        await tx
          .select({
            id: schema.suppliers.id,
            slug: schema.suppliers.slug,
            supplierTier: schema.suppliers.supplierTier,
            isActive: schema.suppliers.isActive,
          })
          .from(schema.suppliers)
          .where(inArray(schema.suppliers.id, compSupIds))
      ).filter((s) => s && typeof s.slug === "string" && s.isActive !== false)
      const supById = new Map(compSups.map((s) => [s.id, s]))

      for (const ct of competingTickets) {
        if (!ct.supplierId) continue
        const cs = supById.get(ct.supplierId)
        if (!cs) continue
        backupVendors.push({
          supplierId: cs.id,
          vendorKey: cs.slug,
          supplierTier: cs.supplierTier ?? "direct",
          vendorExternalRef: safeSlice(ct.vendorExternalRef, 160),
          rawOptionRef: safeSlice(ct.ticketCode, 200),
          unitNetPkr:
            typeof ct.netAdultPkr === "number" && ct.netAdultPkr >= 0
              ? Math.round(ct.netAdultPkr)
              : null,
          unitRetailPkr:
            typeof ct.adultPricePkr === "number" && ct.adultPricePkr >= 0
              ? Math.round(ct.adultPricePkr)
              : null,
          seatsRemaining: Math.max(0, ct.totalSeats - ct.bookedSeats),
        })
      }
    }
  }

  const vendorExternalRefSnapshot = safeSlice(
    ticket.vendorExternalRef ?? syncRow?.vendorExternalRef ?? null,
    160
  )
  const rawOptionRefSnapshot = safeSlice(ticket.ticketCode, 200)
  const upstreamSourceSnapshot = safeSlice(
    ticket.upstreamSource ?? syncRow?.upstreamSource ?? null,
    64
  )

  const ticketFulfillmentPolicy: InquirySnapshotFulfillmentPolicy | null =
    supplierRow
      ? {
          seatFulfillmentMode:
            supplierRow.seatFulfillmentMode ?? "held_allotment",
          bankSettlementReady: supplierRow.bankSettlementReady !== false,
          holdPolicySummary: safeSlice(supplierRow.holdPolicySummary, 500),
          requiresPortal2fa: supplierRow.requiresPortal2fa === true,
        }
      : null

  const resolvedTicketCommissionPkr = supplierRow
    ? resolveTicketCommissionDeductionPkr(supplierRow, ticket.category)
    : 0

  const vendor: InquirySnapshotVendor | null =
    supplierRow ||
    vendorExternalRefSnapshot ||
    upstreamSourceSnapshot
      ? {
          supplierId,
          vendorKey: supplierRow?.slug ?? null,
          adapter: supplierRow?.vendorAdapter ?? null,
          supplierTier: supplierRow?.supplierTier ?? null,
          vendorExternalRef: vendorExternalRefSnapshot,
          rawOptionRef: rawOptionRefSnapshot,
          optionCode: safeSlice(ticket.ticketCode, 160),
          upstreamSource: upstreamSourceSnapshot,
          priceBasis: supplierRow?.defaultPriceBasis ?? null,
          commissionDeductionPkr: supplierRow
            ? resolvedTicketCommissionPkr
            : null,
          markupMode:
            ticket.markupMode ?? supplierRow?.ticketMarkupMode ?? null,
          markupValue:
            typeof ticket.markupValue === "number"
              ? ticket.markupValue
              : typeof supplierRow?.ticketMarkupValue === "number"
                ? supplierRow.ticketMarkupValue
                : null,
          portalMeta: syncRow
            ? extractSafePortalMeta(syncRow.payloadJson)
            : undefined,
          upstreamRefs: extractUpstreamRefs(syncRow?.payloadJson, {
            vendorExternalRef: vendorExternalRefSnapshot,
            rawOptionRef: rawOptionRefSnapshot,
            upstreamSource: upstreamSourceSnapshot,
          }),
          fulfillmentPolicy: ticketFulfillmentPolicy,
        }
      : null

  const parsedTicketSegments = parseFlightSegmentsJsonb(ticket.segmentsJson)
  const ticketStopsCount =
    typeof ticket.stopsCount === "number" && ticket.stopsCount > 0
      ? Math.floor(ticket.stopsCount)
      : parsedTicketSegments && parsedTicketSegments.outbound.length > 1
        ? parsedTicketSegments.outbound.length - 1
        : 0
  const ticketViaCode =
    safeSlice(ticket.viaAirportCode, 8)?.toUpperCase() ??
    (ticketStopsCount > 0 &&
    parsedTicketSegments &&
    parsedTicketSegments.outbound.length > 1
      ? parsedTicketSegments.outbound[0]!.destinationCode
      : null)
  const ticketIsDirect =
    typeof ticket.isDirect === "boolean"
      ? ticket.isDirect && ticketStopsCount === 0
      : ticketStopsCount === 0
  const ticketIsRoundTrip =
    typeof ticket.isRoundTrip === "boolean"
      ? ticket.isRoundTrip
      : Boolean(ticket.returnDate || ticket.returnFlightNumber)

  const flight: InquirySnapshotFlight = {
    canonicalFlightKey: canonicalTicketKey,
    batchCode: safeSlice(ticket.ticketCode, 64),
    gatewayCode: safeSlice(ticket.originCode, 8),
    arrivalAirportCode: safeSlice(ticket.destinationCode, 8),
    sector: buildHonestFlightSector({
      explicitSector: ticket.sector,
      gatewayCode: ticket.originCode,
      arrivalAirportCode: ticket.destinationCode,
      viaAirportCode: ticketViaCode,
      stopsCount: ticketStopsCount,
      isRoundTrip: ticketIsRoundTrip,
      segments: parsedTicketSegments,
    }),
    isRoundTrip: ticketIsRoundTrip,
    isDirect: ticketIsDirect,
    stopsCount: ticketStopsCount,
    viaAirportCode: ticketViaCode,
    segments: parsedTicketSegments,
    allowsChildren: ticket.allowsChildren !== false,
    allowsInfants: ticket.allowsInfants !== false,
    airlineIata: airlineRow?.iataCode ?? null,
    airlineName:
      airlineRow?.name ?? safeSlice(ticket.airlineNameSnapshot, 120),
    outboundFlightNumber: safeSlice(ticket.outboundFlightNumber, 64),
    outboundDate: safeSlice(ticket.outboundDate, 32),
    outboundTime: safeSlice(ticket.outboundTime, 16),
    outboundArrivesNextDay: Boolean(ticket.outboundArrivesNextDay),
    returnFlightNumber: safeSlice(ticket.returnFlightNumber, 64),
    returnDate: safeSlice(ticket.returnDate, 32),
    returnTime: safeSlice(ticket.returnTime, 16),
    returnArrivesNextDay: Boolean(ticket.returnArrivesNextDay),
    baggageAllowance: safeSlice(ticket.baggageAllowance, 200),
    outboundBaggageKg:
      typeof ticket.outboundBaggageKg === "number"
        ? ticket.outboundBaggageKg
        : null,
    returnBaggageKg:
      typeof ticket.returnBaggageKg === "number" ? ticket.returnBaggageKg : null,
    mealIncluded:
      typeof ticket.mealIncluded === "boolean" ? ticket.mealIncluded : null,
    seatsRemainingAtInquiry:
      ticket.status === "sold_out" || ticket.status === "closed"
        ? 0
        : Math.max(0, ticket.totalSeats - ticket.bookedSeats),
  }

  const resolvedChildRetailPkr =
    typeof input.pricing.childRetailPkr === "number" &&
    input.pricing.childRetailPkr > 0
      ? Math.round(input.pricing.childRetailPkr)
      : typeof ticket.childPricePkr === "number" && ticket.childPricePkr > 0
        ? Math.round(ticket.childPricePkr)
        : input.pricing.unitRetailPkr
  const resolvedChildNetPkr =
    typeof input.pricing.childNetPkr === "number" &&
    input.pricing.childNetPkr > 0
      ? Math.round(input.pricing.childNetPkr)
      : typeof ticket.netChildPkr === "number" && ticket.netChildPkr > 0
        ? Math.round(ticket.netChildPkr)
        : input.pricing.unitNetPkr

  const normalizedTicketTotalNet =
    typeof input.pricing.totalNetPkr === "number" &&
    input.pricing.totalNetPkr >= 0
      ? Math.round(input.pricing.totalNetPkr)
      : null

  const snapshot = buildGroupTicketInquirySnapshot({
    capturedAtIso: (input.now ?? new Date()).toISOString(),
    vendor,
    flight,
    pricing: {
      selectedRoomType: null,
      pax: {
        adults: Math.max(1, Math.round(input.pax.adults)),
        children: Math.max(0, Math.round(input.pax.children)),
        childrenWithBed: 0,
        childrenWithoutBed: 0,
        infants: Math.max(0, Math.round(input.pax.infants)),
      },
      unitRetailPkr: input.pricing.unitRetailPkr,
      unitNetPkr: input.pricing.unitNetPkr,
      childRetailPkr: resolvedChildRetailPkr,
      childNetPkr: resolvedChildNetPkr,
      cwbRetailPkr: null,
      cwbNetPkr: null,
      infantRetailPkr: input.pricing.infantRetailPkr,
      infantNetPkr: input.pricing.infantNetPkr,
      totalRetailPkr: Math.max(0, Math.round(input.pricing.totalRetailPkr)),
      totalNetPkr: normalizedTicketTotalNet,
      pricingBreakdown: buildSnapshotPricingBreakdown({
        priceBasis: supplierRow?.defaultPriceBasis ?? null,
        bookingKind: "group_ticket",
        vendorAdapter: supplierRow?.vendorAdapter ?? null,
        supportsCommissionDeduction: resolvedTicketCommissionPkr > 0,
        commissionDeductionPkr: resolvedTicketCommissionPkr,
        upstreamSource: upstreamSourceSnapshot,
        unitNetPkr: input.pricing.unitNetPkr,
        totalNetPkr: normalizedTicketTotalNet,
        bedPaxCount:
          Math.max(1, Math.round(input.pax.adults)) +
          Math.max(0, Math.round(input.pax.children)),
      }),
    },
    backupVendors,
    swapHistory: input.existingSwapHistory,
  })

  return {
    inquirySnapshotJson: snapshot,
    vendorExternalRefSnapshot,
    rawOptionRefSnapshot,
    upstreamSourceSnapshot,
  }
}
