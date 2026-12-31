import type {
  QuoteOptionImmutableSnapshot,
  RoomMixJson,
  ScheduleSnapshotJson,
} from "@/db/schema/jsonb-parsers"
import type {
  CustomerQuoteStatus,
  FulfillmentLineKind,
  SeatFulfillmentMode,
  SupplierPayableStatus,
} from "@/db/schema/shared-enums"
import { getCanonicalVendorNameScrubRegex } from "@/lib/domain/vendor-registry"
import { toWaMeUrl } from "@/lib/phone"
import { maskVendorCodePrefix } from "@/lib/v2-engine/vendor-policy"

// ==========================================
// CONSTANTS
// ==========================================

const MS_PER_DAY = 86_400_000
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
const V2_EXTRA_VENDOR_SCRUB_RE =
  /\b(?:al[\s-]*haider(?:travel\.pk)?|al[\s-]*saboor(?:portal\.com)?|mct(?:\s+travels?|\.com)?|amaar[\s-]*shoaib(?:toursportal\.com)?|travels?network[\s_-]*gds|(?:upsky|saer|tfc|tfctours|jinnah|rahimia|kpt|kpttravels|skypass|travelnetwork|alhaider|alsaboor|mct|amaarshoaib)_mcp)\b/gi

const WHOLESALE_KEY_RE =
  /^(?:net|totalNet|unitNet|childNet|cwbNet|infantNet|margin|minAllowed|commission|supplier|vendorExternal|vendorRate|vendorPayable|rawOption|upstreamSource|roe|fxVariance|paidToSupplier|quoteDrift|priceBasis)/i

export type AdminRole = "super_admin" | "staff" | string

// ==========================================
// INTERNAL DATE & RANDOM HELPERS (ISOMORPHIC)
// ==========================================

function parseUtcDateMs(isoDate: string | null | undefined): number | null {
  if (typeof isoDate !== "string") return null
  const match = ISO_DATE_RE.exec(isoDate.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return ms
}

function formatUtcIsoDate(ms: number): string {
  const date = new Date(ms)
  const y = String(date.getUTCFullYear()).padStart(4, "0")
  const m = String(date.getUTCMonth() + 1).padStart(2, "0")
  const d = String(date.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function formatCompactUtcDate(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0")
  const m = String(date.getUTCMonth() + 1).padStart(2, "0")
  const d = String(date.getUTCDate()).padStart(2, "0")
  return `${y}${m}${d}`
}

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length)
  globalThis.crypto.getRandomValues(out)
  return out
}

function randomCodeSuffix(length = 4): string {
  const bytes = randomBytes(length)
  let out = ""
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length]
  }
  return out
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value
}

/**
 * Scrubs B2B supplier names & internal MCP adapter tokens from free-form text
 * crossing the server -> `staff` boundary (`T-061`).
 */
export function scrubAdminTextForStaff(text: string): string {
  const canonicalRe = getCanonicalVendorNameScrubRegex()
  return text
    .replace(canonicalRe, "Supplier")
    .replace(V2_EXTRA_VENDOR_SCRUB_RE, "Supplier")
    .replace(/\s+/g, " ")
    .trim()
}

// ==========================================
// 1. PASSPORT 180-DAY RULE (`RT-14`, `SAER-WIN-07`)
// ==========================================

export type Passport180DayStatus =
  | "missing"
  | "expired"
  | "under_180_days"
  | "valid"

export interface Passport180DayEvaluation {
  readonly status: Passport180DayStatus
  readonly daysRemaining: number | null
  readonly anchorDateIso: string
  readonly requiresOverride: boolean
  readonly warningMessage: string | null
}

/**
 * Evaluates Saudi/MOFA 180-day passport validity rule against an anchor travel
 * date (fallback: today UTC `YYYY-MM-DD`).
 */
export function evaluatePassport180DayRule(
  passportExpiryDate: string | null | undefined,
  anchorTravelDate: string | null | undefined,
  nowMs: number = Date.now()
): Passport180DayEvaluation {
  const parsedAnchorMs = parseUtcDateMs(anchorTravelDate)
  const fallbackNow = new Date(nowMs)
  const todayUtcMs = Date.UTC(
    fallbackNow.getUTCFullYear(),
    fallbackNow.getUTCMonth(),
    fallbackNow.getUTCDate()
  )
  const anchorMs = parsedAnchorMs ?? todayUtcMs
  const anchorDateIso = formatUtcIsoDate(anchorMs)

  const trimmedExpiry = passportExpiryDate?.trim() ?? ""
  if (!trimmedExpiry) {
    return {
      status: "missing",
      daysRemaining: null,
      anchorDateIso,
      requiresOverride: false,
      warningMessage: null,
    }
  }

  const expiryMs = parseUtcDateMs(trimmedExpiry)
  if (expiryMs === null) {
    return {
      status: "missing",
      daysRemaining: null,
      anchorDateIso,
      requiresOverride: false,
      warningMessage: "Invalid passport expiry date format (expected YYYY-MM-DD).",
    }
  }

  const daysRemaining = normalizeZero(Math.round((expiryMs - anchorMs) / MS_PER_DAY))

  if (daysRemaining < 0) {
    return {
      status: "expired",
      daysRemaining,
      anchorDateIso,
      requiresOverride: true,
      warningMessage: `Passport expired ${Math.abs(daysRemaining)} day${Math.abs(daysRemaining) === 1 ? "" : "s"} before travel anchor date (${anchorDateIso}). Explicit override with reason is required.`,
    }
  }

  if (daysRemaining < 180) {
    return {
      status: "under_180_days",
      daysRemaining,
      anchorDateIso,
      requiresOverride: true,
      warningMessage: `Passport has only ${daysRemaining} day${daysRemaining === 1 ? "" : "s"} remaining on ${anchorDateIso} (Saudi Umrah rule requires >= 180 days). Explicit override with reason is required.`,
    }
  }

  return {
    status: "valid",
    daysRemaining,
    anchorDateIso,
    requiresOverride: false,
    warningMessage: null,
  }
}

// ==========================================
// 2. FULFILLMENT PAYABLE MATH (`D-05`, `RT-03`)
// ==========================================

export interface FulfillmentLinePayableInput {
  readonly netPayableAmount: number
  readonly roeAtBooking: number
  readonly paidToSupplierPkr: number
  readonly supplierCancellationFeePkr?: number
  readonly supplierRefundReceivedPkr?: number
  readonly fxVariancePkr?: number
  readonly isCancelled?: boolean
}

export interface FulfillmentLinePayableState {
  readonly netPayablePkr: number
  readonly paidToSupplierPkr: number
  readonly balanceDuePkr: number
  readonly refundDuePkr: number
  readonly refundPending: boolean
  readonly fxVariancePkr: number
  readonly payableStatus: SupplierPayableStatus
}

/**
 * Pure payable ledger computation aligned 1:1 with PostgreSQL
 * `supplier_payable_status` (`unpaid | partial_paid | settled | refunded | cancelled`).
 * Exposes `refundPending` & `refundDuePkr` for cancelled lines awaiting supplier refunds.
 */
export function computeFulfillmentLinePayableState(
  input: FulfillmentLinePayableInput
): FulfillmentLinePayableState {
  const safeNetAmount =
    Number.isFinite(input.netPayableAmount) && input.netPayableAmount > 0
      ? input.netPayableAmount
      : 0
  const safeRoe =
    Number.isFinite(input.roeAtBooking) && input.roeAtBooking > 0
      ? input.roeAtBooking
      : 1
  const netPayablePkr = Math.max(0, Math.round(safeNetAmount * safeRoe))
  const paidToSupplierPkr =
    Number.isFinite(input.paidToSupplierPkr) && input.paidToSupplierPkr > 0
      ? Math.round(input.paidToSupplierPkr)
      : 0
  const cancelFeePkr =
    typeof input.supplierCancellationFeePkr === "number" &&
    Number.isFinite(input.supplierCancellationFeePkr) &&
    input.supplierCancellationFeePkr > 0
      ? Math.round(input.supplierCancellationFeePkr)
      : 0
  const refundReceivedPkr =
    typeof input.supplierRefundReceivedPkr === "number" &&
    Number.isFinite(input.supplierRefundReceivedPkr) &&
    input.supplierRefundReceivedPkr > 0
      ? Math.round(input.supplierRefundReceivedPkr)
      : 0
  const fxVariancePkr =
    typeof input.fxVariancePkr === "number" &&
    Number.isFinite(input.fxVariancePkr)
      ? normalizeZero(Math.round(input.fxVariancePkr))
      : 0

  if (Boolean(input.isCancelled) || cancelFeePkr > 0) {
    const refundDuePkr = Math.max(0, paidToSupplierPkr - cancelFeePkr)
    const balanceDuePkr = Math.max(0, cancelFeePkr - paidToSupplierPkr)
    const isFullyRefunded =
      refundDuePkr > 0 && refundReceivedPkr >= refundDuePkr
    const refundPending = refundDuePkr > 0 && refundReceivedPkr < refundDuePkr
    const payableStatus: SupplierPayableStatus =
      isFullyRefunded || (refundReceivedPkr > 0 && refundDuePkr === 0)
        ? "refunded"
        : "cancelled"

    return {
      netPayablePkr,
      paidToSupplierPkr,
      balanceDuePkr,
      refundDuePkr,
      refundPending,
      fxVariancePkr,
      payableStatus,
    }
  }

  const balanceDuePkr = Math.max(0, netPayablePkr - paidToSupplierPkr)
  let payableStatus: SupplierPayableStatus
  if (paidToSupplierPkr <= 0) {
    payableStatus = "unpaid"
  } else if (netPayablePkr > 0 && paidToSupplierPkr >= netPayablePkr) {
    payableStatus = "settled"
  } else {
    payableStatus = "partial_paid"
  }

  return {
    netPayablePkr,
    paidToSupplierPkr,
    balanceDuePkr,
    refundDuePkr: 0,
    refundPending: false,
    fxVariancePkr,
    payableStatus,
  }
}

// ==========================================
// 3. LUMP-SUM PAYMENT ALLOCATION PLAN (`RT-03`)
// ==========================================

export interface PaymentAllocationItemInput {
  readonly fulfillmentLineId: string
  readonly allocatedPkr: number
}

export type PaymentAllocationPlanResult =
  | {
      readonly ok: true
      readonly totalAllocatedPkr: number
      readonly unallocatedPkr: number
    }
  | {
      readonly ok: false
      readonly error: string
    }

/**
 * Validates a lump-sum bank transfer split across fulfillment lines (`RT-03`).
 * Permits unallocated remainder to sit as supplier wallet credit (`unallocatedPkr`).
 */
export function computePaymentAllocationPlan(
  lumpSumAmountPkr: number,
  allocations: ReadonlyArray<PaymentAllocationItemInput>
): PaymentAllocationPlanResult {
  if (
    !Number.isSafeInteger(lumpSumAmountPkr) ||
    lumpSumAmountPkr <= 0
  ) {
    return {
      ok: false,
      error: "Payment amount must be a positive whole PKR value.",
    }
  }

  const seenLineIds = new Set<string>()
  let totalAllocatedPkr = 0

  for (const item of allocations) {
    const lineId = item.fulfillmentLineId.trim()
    if (!lineId) {
      return {
        ok: false,
        error: "Each allocation must reference a valid fulfillment line ID.",
      }
    }
    if (seenLineIds.has(lineId)) {
      return {
        ok: false,
        error: `Duplicate allocation entry for fulfillment line ${lineId}.`,
      }
    }
    if (
      !Number.isSafeInteger(item.allocatedPkr) ||
      item.allocatedPkr <= 0
    ) {
      return {
        ok: false,
        error: "Each line allocation must be a positive whole PKR value.",
      }
    }
    seenLineIds.add(lineId)
    totalAllocatedPkr += item.allocatedPkr
  }

  if (totalAllocatedPkr > lumpSumAmountPkr) {
    return {
      ok: false,
      error: `Allocated total (PKR ${totalAllocatedPkr.toLocaleString("en-US")}) exceeds lump-sum payment (PKR ${lumpSumAmountPkr.toLocaleString("en-US")}).`,
    }
  }

  return {
    ok: true,
    totalAllocatedPkr,
    unallocatedPkr: lumpSumAmountPkr - totalAllocatedPkr,
  }
}

// ==========================================
// 4. QUOTE MARGIN FLOOR EVALUATOR (`D-09`)
// ==========================================

export interface QuoteMarginFloorInput {
  readonly totalRetailPkr: number
  readonly totalNetCostPkr: number | null
  readonly minMarginPkr?: number | null
}

export interface QuoteMarginFloorResult {
  readonly marginPkr: number | null
  readonly minAllowedRetailPkr: number | null
  readonly belowMinMargin: boolean
}

export function evaluateQuoteMarginFloor(
  input: QuoteMarginFloorInput
): QuoteMarginFloorResult {
  if (input.totalNetCostPkr === null || !Number.isFinite(input.totalNetCostPkr)) {
    return {
      marginPkr: null,
      minAllowedRetailPkr: null,
      belowMinMargin: false,
    }
  }
  const safeRetail = Number.isFinite(input.totalRetailPkr)
    ? Math.round(input.totalRetailPkr)
    : 0
  const safeNet = Math.max(0, Math.round(input.totalNetCostPkr))
  const safeMin =
    typeof input.minMarginPkr === "number" &&
    Number.isFinite(input.minMarginPkr) &&
    input.minMarginPkr > 0
      ? Math.round(input.minMarginPkr)
      : 0
  const marginPkr = normalizeZero(safeRetail - safeNet)
  const minAllowedRetailPkr = safeNet + safeMin
  return {
    marginPkr,
    minAllowedRetailPkr,
    belowMinMargin: safeRetail < minAllowedRetailPkr,
  }
}

// ==========================================
// 5. DUPLICATE BANK REFERENCE ERROR GUARD (`SAER-WIN-07`)
// ==========================================

const BANK_REF_CONSTRAINTS = [
  "uq_app_payments_non_voided_bank_ref",
  "uq_supplier_payments_non_voided_bank_ref",
] as const

/**
 * Detects PostgreSQL unique-violation errors (`23505`) originating from active
 * customer or supplier bank TRN partial unique indexes, walking nested `.cause`
 * wrappers produced by Drizzle / `node-postgres` / Neon.
 */
export function isDuplicateBankReferenceError(error: unknown): boolean {
  const visited = new Set<unknown>()
  let current: unknown = error

  while (current !== null && current !== undefined && !visited.has(current)) {
    visited.add(current)
    if (typeof current !== "object") {
      break
    }
    const rec = current as Record<string, unknown>
    const code = typeof rec.code === "string" ? rec.code : ""
    const constraint = typeof rec.constraint === "string" ? rec.constraint : ""
    const message = typeof rec.message === "string" ? rec.message : ""
    const detail = typeof rec.detail === "string" ? rec.detail : ""

    if (
      constraint &&
      BANK_REF_CONSTRAINTS.some((name) => constraint.includes(name))
    ) {
      return true
    }
    if (
      BANK_REF_CONSTRAINTS.some(
        (name) => message.includes(name) || detail.includes(name)
      )
    ) {
      return true
    }
    if (code === "23505" && /bank[_-]?ref/i.test(`${constraint} ${message} ${detail}`)) {
      return true
    }
    if (code === "23505" && !constraint) {
      // Bare 23505 inside bank-ref-guarded insert calls also matches if message mentions unique key
      if (/upper\(btrim/i.test(`${message} ${detail}`)) {
        return true
      }
    }

    current = rec.cause
  }

  return false
}

// ==========================================
// 6. WHATSAPP SCHEDULE ALERT LINK (`SAER-WIN-01`)
// ==========================================

export interface ScheduleAlertWhatsAppParams {
  readonly customerPhone: string | null | undefined
  readonly customerName?: string | null
  readonly referenceNumber: string
  readonly oldSchedule: ScheduleSnapshotJson
  readonly newSchedule: ScheduleSnapshotJson
}

function formatScheduleLine(snap: ScheduleSnapshotJson): string {
  const parts: string[] = []
  if (snap.outboundFlightNumber) parts.push(snap.outboundFlightNumber)
  if (snap.departureDate) parts.push(snap.departureDate)
  if (snap.outboundTime) {
    parts.push(
      snap.outboundArrivalTime
        ? `${snap.outboundTime} → ${snap.outboundArrivalTime}`
        : snap.outboundTime
    )
  }
  return parts.length > 0 ? parts.join(" · ") : "Updated schedule"
}

/**
 * Builds a sanitized `https://wa.me/...` deep link informing a pilgrim about an
 * airline schedule change using their `ART-...` reference. Never discloses
 * supplier names, adapter identifiers, or wholesale pricing (`T-061`).
 */
export function buildCustomerWhatsAppScheduleAlertHref(
  params: ScheduleAlertWhatsAppParams
): string {
  const greetingName = params.customerName?.trim()
    ? ` ${params.customerName.trim()}`
    : ""
  const safeRef = maskVendorCodePrefix(params.referenceNumber.trim()) || "your booking"
  const oldLine = scrubAdminTextForStaff(formatScheduleLine(params.oldSchedule))
  const newLine = scrubAdminTextForStaff(formatScheduleLine(params.newSchedule))

  const message = [
    `Assalam-o-Alaikum${greetingName},`,
    `Important airline schedule update for Al Ramlah Travels booking ${safeRef}:`,
    `Previous: ${oldLine}`,
    `Updated: ${newLine}`,
    "Please reply to confirm you received this update or call our Lahore desk for assistance.",
  ].join("\n")

  return toWaMeUrl(params.customerPhone, message)
}

// ==========================================
// 7. DETERMINISTIC CODE & TOKEN GENERATORS
// ==========================================

export function generateCustomerCode(now: Date = new Date()): string {
  return `ART-CUS-${formatCompactUtcDate(now)}-${randomCodeSuffix(4)}`
}

export function generateCustomerQuoteCode(now: Date = new Date()): string {
  return `ART-QT-${formatCompactUtcDate(now)}-${randomCodeSuffix(4)}`
}

export function generatePublicShareToken(): string {
  const bytes = randomBytes(24)
  let hex = ""
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, "0")
  }
  return hex
}

// ==========================================
// 8. STRICT `T-061` SERVER-SIDE REDACTORS
// ==========================================

export interface QuoteOptionRecord {
  readonly id: string
  readonly quoteId: string
  readonly optionOrder: number
  readonly label: string
  readonly sourceKind: string
  readonly sourcePackageOptionId: string | null
  readonly sourceGroupTicketId: string | null
  readonly sourceLiveGdsQuoteId: string | null
  readonly primaryRoomTier: string | null
  readonly roomMixJson: RoomMixJson
  readonly immutableSnapshotJson: QuoteOptionImmutableSnapshot
  readonly totalRetailPkr: number
  readonly totalNetCostPkr: number | null
  readonly marginPkr: number | null
  readonly minAllowedRetailPkr: number | null
  readonly belowMinMargin: boolean
  readonly isRecommended: boolean
  readonly isSelectedByCustomer: boolean
  readonly createdAtIso: string
  readonly updatedAtIso: string
}

export interface RedactedQuoteOption {
  readonly id: string
  readonly quoteId: string
  readonly optionOrder: number
  readonly label: string
  readonly sourceKind: string
  readonly sourcePackageOptionId: string | null
  readonly sourceGroupTicketId: string | null
  readonly sourceLiveGdsQuoteId: string | null
  readonly primaryRoomTier: string | null
  readonly roomMixJson: RoomMixJson
  readonly immutableSnapshotJson: QuoteOptionImmutableSnapshot
  readonly totalRetailPkr: number
  readonly belowMinMargin: boolean
  readonly isRecommended: boolean
  readonly isSelectedByCustomer: boolean
  readonly createdAtIso: string
  readonly updatedAtIso: string
  readonly totalNetCostPkr?: number | null
  readonly marginPkr?: number | null
  readonly minAllowedRetailPkr?: number | null
}

export interface CustomerQuoteRecord {
  readonly id: string
  readonly quoteCode: string
  readonly customerId: string
  readonly customerName?: string | null
  readonly customerWhatsapp?: string | null
  readonly title: string
  readonly status: CustomerQuoteStatus
  readonly publicShareToken: string
  readonly adults: number
  readonly children: number
  readonly childrenWithoutBed: number
  readonly infants: number
  readonly validUntilIso: string | null
  readonly customerNotes: string | null
  readonly internalNotes: string | null
  readonly approvedDiscountByUserId: string | null
  readonly approvedDiscountAtIso: string | null
  readonly version: number
  readonly createdAtIso: string
  readonly updatedAtIso: string
  readonly options: ReadonlyArray<QuoteOptionRecord>
}

export interface RedactedCustomerQuote {
  readonly id: string
  readonly quoteCode: string
  readonly customerId: string
  readonly customerName?: string | null
  readonly customerWhatsapp?: string | null
  readonly title: string
  readonly status: CustomerQuoteStatus
  readonly publicShareToken: string
  readonly adults: number
  readonly children: number
  readonly childrenWithoutBed: number
  readonly infants: number
  readonly validUntilIso: string | null
  readonly customerNotes: string | null
  readonly internalNotes: string | null
  readonly approvedDiscountByUserId: string | null
  readonly approvedDiscountAtIso: string | null
  readonly version: number
  readonly createdAtIso: string
  readonly updatedAtIso: string
  readonly options: ReadonlyArray<RedactedQuoteOption>
}

function scrubNestedObjectForStaff(
  input: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input)) {
    if (WHOLESALE_KEY_RE.test(key)) {
      continue
    }
    if (typeof value === "string") {
      out[key] = scrubAdminTextForStaff(value)
    } else if (Array.isArray(value)) {
      out[key] = value.map((item) => {
        if (typeof item === "string") return scrubAdminTextForStaff(item)
        if (isPlainObject(item)) return scrubNestedObjectForStaff(item)
        return item
      })
    } else if (isPlainObject(value)) {
      out[key] = scrubNestedObjectForStaff(value)
    } else {
      out[key] = value
    }
  }
  return out
}

export function redactQuoteSnapshotForRole(
  snapshot: QuoteOptionImmutableSnapshot,
  role: AdminRole
): QuoteOptionImmutableSnapshot {
  if (role === "super_admin") {
    return snapshot
  }

  const stays = snapshot.stays.map((stay) => ({
    leg: stay.leg,
    city: stay.city,
    hotelId: stay.hotelId ?? null,
    name: scrubAdminTextForStaff(stay.name),
    stars: stay.stars ?? null,
    distanceMeters: stay.distanceMeters ?? null,
    isShuttle: stay.isShuttle,
    orSimilar: stay.orSimilar,
    nights: stay.nights,
    checkInDate: stay.checkInDate ?? null,
    checkOutDate: stay.checkOutDate ?? null,
    mealPlan: stay.mealPlan ?? null,
  }))

  return {
    schemaVersion: snapshot.schemaVersion,
    capturedAtIso: snapshot.capturedAtIso,
    sourceKind: snapshot.sourceKind,
    ...(snapshot.title ? { title: scrubAdminTextForStaff(snapshot.title) } : {}),
    ...(snapshot.packageMode !== undefined
      ? { packageMode: snapshot.packageMode }
      : {}),
    ...(snapshot.optionCode
      ? { optionCode: maskVendorCodePrefix(snapshot.optionCode) }
      : {}),
    ...(snapshot.flight && isPlainObject(snapshot.flight)
      ? { flight: scrubNestedObjectForStaff(snapshot.flight) }
      : {}),
    stays,
    ...(snapshot.inclusions ? { inclusions: snapshot.inclusions } : {}),
    ...(snapshot.pricing && isPlainObject(snapshot.pricing)
      ? { pricing: scrubNestedObjectForStaff(snapshot.pricing) }
      : {}),
    ...(snapshot.earlyCheckInIncluded !== undefined
      ? { earlyCheckInIncluded: snapshot.earlyCheckInIncluded }
      : {}),
    ...(snapshot.lateCheckOutIncluded !== undefined
      ? { lateCheckOutIncluded: snapshot.lateCheckOutIncluded }
      : {}),
    ...(snapshot.checkInNotes
      ? { checkInNotes: scrubAdminTextForStaff(snapshot.checkInNotes) }
      : {}),
    ...(snapshot.validUntilIso !== undefined
      ? { validUntilIso: snapshot.validUntilIso }
      : {}),
  }
}

export function redactCustomerQuoteOptionForRole(
  option: QuoteOptionRecord,
  role: AdminRole
): RedactedQuoteOption {
  if (role === "super_admin") {
    return option
  }

  const redactedRoomMix: RoomMixJson = option.roomMixJson.map((item) => ({
    roomTier: item.roomTier,
    paxCount: item.paxCount,
    ...(item.roomCount !== undefined ? { roomCount: item.roomCount } : {}),
    unitRetailPkr: item.unitRetailPkr,
  }))

  return {
    id: option.id,
    quoteId: option.quoteId,
    optionOrder: option.optionOrder,
    label: scrubAdminTextForStaff(option.label),
    sourceKind: option.sourceKind,
    sourcePackageOptionId: option.sourcePackageOptionId,
    sourceGroupTicketId: option.sourceGroupTicketId,
    sourceLiveGdsQuoteId: option.sourceLiveGdsQuoteId,
    primaryRoomTier: option.primaryRoomTier,
    roomMixJson: redactedRoomMix,
    immutableSnapshotJson: redactQuoteSnapshotForRole(
      option.immutableSnapshotJson,
      role
    ),
    totalRetailPkr: option.totalRetailPkr,
    belowMinMargin: option.belowMinMargin,
    isRecommended: option.isRecommended,
    isSelectedByCustomer: option.isSelectedByCustomer,
    createdAtIso: option.createdAtIso,
    updatedAtIso: option.updatedAtIso,
  }
}

export function redactCustomerQuoteForRole(
  quote: CustomerQuoteRecord,
  role: AdminRole
): RedactedCustomerQuote {
  const safeOptions = quote.options.map((opt) =>
    redactCustomerQuoteOptionForRole(opt, role)
  )
  if (role === "super_admin") {
    return {
      ...quote,
      options: safeOptions,
    }
  }

  return {
    id: quote.id,
    quoteCode: quote.quoteCode,
    customerId: quote.customerId,
    ...(quote.customerName !== undefined
      ? { customerName: quote.customerName }
      : {}),
    ...(quote.customerWhatsapp !== undefined
      ? { customerWhatsapp: quote.customerWhatsapp }
      : {}),
    title: scrubAdminTextForStaff(quote.title),
    status: quote.status,
    publicShareToken: quote.publicShareToken,
    adults: quote.adults,
    children: quote.children,
    childrenWithoutBed: quote.childrenWithoutBed,
    infants: quote.infants,
    validUntilIso: quote.validUntilIso,
    customerNotes: quote.customerNotes
      ? scrubAdminTextForStaff(quote.customerNotes)
      : null,
    internalNotes: quote.internalNotes
      ? scrubAdminTextForStaff(quote.internalNotes)
      : null,
    approvedDiscountByUserId: quote.approvedDiscountByUserId,
    approvedDiscountAtIso: quote.approvedDiscountAtIso,
    version: quote.version,
    createdAtIso: quote.createdAtIso,
    updatedAtIso: quote.updatedAtIso,
    options: safeOptions,
  }
}

export interface FulfillmentLineRecord {
  readonly id: string
  readonly applicationId: string
  readonly supplierId: string
  readonly supplierName: string
  readonly lineKind: FulfillmentLineKind
  readonly description: string
  readonly supplierBookingRef: string | null
  readonly seatFulfillmentMode: SeatFulfillmentMode
  readonly holdExpiresAtIso: string | null
  readonly currency: "PKR" | "SAR"
  readonly netPayableAmount: number
  readonly roeAtBooking: number
  readonly netPayablePkr: number
  readonly paidToSupplierPkr: number
  readonly balanceDuePkr: number
  readonly payableStatus: SupplierPayableStatus
  readonly refundPending: boolean
  readonly refundDuePkr: number
  readonly quoteDriftPkr: number
  readonly supplierCancellationFeePkr: number
  readonly supplierRefundReceivedPkr: number
  readonly fxVariancePkr: number
  readonly version: number
  readonly notes: string | null
  readonly createdAtIso: string
  readonly updatedAtIso: string
}

export interface RedactedFulfillmentLine {
  readonly id: string
  readonly applicationId: string
  readonly lineKind: FulfillmentLineKind
  readonly description: string
  readonly seatFulfillmentMode: SeatFulfillmentMode
  readonly holdExpiresAtIso: string | null
  readonly payableStatus: SupplierPayableStatus
  readonly refundPending: boolean
  readonly version: number
  readonly notes: string | null
  readonly createdAtIso: string
  readonly updatedAtIso: string
  readonly supplierId?: string
  readonly supplierName?: string
  readonly supplierBookingRef?: string | null
  readonly currency?: "PKR" | "SAR"
  readonly netPayableAmount?: number
  readonly roeAtBooking?: number
  readonly netPayablePkr?: number
  readonly paidToSupplierPkr?: number
  readonly balanceDuePkr?: number
  readonly refundDuePkr?: number
  readonly quoteDriftPkr?: number
  readonly supplierCancellationFeePkr?: number
  readonly supplierRefundReceivedPkr?: number
  readonly fxVariancePkr?: number
}

export function redactFulfillmentLinesForRole(
  lines: ReadonlyArray<FulfillmentLineRecord>,
  role: AdminRole
): RedactedFulfillmentLine[] {
  if (role === "super_admin") {
    return lines.map((line) => ({ ...line }))
  }

  return lines.map((line) => ({
    id: line.id,
    applicationId: line.applicationId,
    lineKind: line.lineKind,
    description: scrubAdminTextForStaff(line.description),
    seatFulfillmentMode: line.seatFulfillmentMode,
    holdExpiresAtIso: line.holdExpiresAtIso,
    payableStatus: line.payableStatus,
    refundPending: line.refundPending,
    version: line.version,
    notes: line.notes ? scrubAdminTextForStaff(line.notes) : null,
    createdAtIso: line.createdAtIso,
    updatedAtIso: line.updatedAtIso,
  }))
}

// ==========================================
// 9. COMMAND RADAR TYPES & REDACTOR (`T-061`)
// ==========================================

export interface RadarAffectedApplication {
  readonly id: string
  readonly referenceNumber: string
  readonly customerName: string
  readonly customerWhatsapp: string
  readonly status: string
  readonly waMeHref: string
}

export interface RadarScheduleAlertItem {
  readonly id: string
  readonly flightGroupId: string | null
  readonly groupTicketId: string | null
  readonly oldSchedule: ScheduleSnapshotJson
  readonly newSchedule: ScheduleSnapshotJson
  readonly createdAtIso: string
  readonly customersNotifiedAtIso: string | null
  readonly affectedApplications: ReadonlyArray<RadarAffectedApplication>
}

export interface RadarExpiringHoldItem {
  readonly id: string
  readonly applicationId: string
  readonly referenceNumber: string
  readonly customerName: string
  readonly lineKind: FulfillmentLineKind
  readonly description: string
  readonly seatFulfillmentMode: SeatFulfillmentMode
  readonly holdExpiresAtIso: string
  readonly payableStatus: SupplierPayableStatus
  readonly hoursRemaining: number
  readonly isExpired: boolean
  readonly supplierId?: string
  readonly supplierName?: string
  readonly balanceDuePkr?: number
}

export interface RadarOverdueBalanceItem {
  readonly applicationId: string
  readonly referenceNumber: string
  readonly customerName: string
  readonly customerWhatsapp: string
  readonly status: string
  readonly agreedTotalPkr: number
  readonly amountPaidPkr: number
  readonly balanceDuePkr: number
  readonly nextPaymentDueDate: string | null
  readonly ksaArrivalDate: string | null
  readonly isPastDue: boolean
  readonly waMeHref: string
}

export interface RadarPassportExpiryItem {
  readonly travellerId: string
  readonly applicationId: string
  readonly referenceNumber: string
  readonly fullName: string | null
  readonly passportExpiryDate: string
  readonly anchorDateIso: string
  readonly status: Passport180DayStatus
  readonly daysRemaining: number | null
  readonly expiryOverrideByStaff: boolean
  readonly warningMessage: string | null
}

export interface RadarPendingDiscountItem {
  readonly quoteId: string
  readonly quoteCode: string
  readonly title: string
  readonly customerName: string
  readonly flaggedOptionCount: number
  readonly maxShortfallPkr: number
  readonly createdAtIso: string
}

export interface RadarSupplierSummary {
  readonly totalPayableDuePkr: number
  readonly unpaidLineCount: number
  readonly unallocatedWalletCreditPkr: number
  readonly activeWalletTransferCount: number
}

export interface CommandRadarData {
  readonly generatedAtIso: string
  readonly scheduleAlerts: ReadonlyArray<RadarScheduleAlertItem>
  readonly expiringHolds: ReadonlyArray<RadarExpiringHoldItem>
  readonly overdueBalances: ReadonlyArray<RadarOverdueBalanceItem>
  readonly passportAlerts: ReadonlyArray<RadarPassportExpiryItem>
  readonly unverifiedPaymentCount: number
  readonly pendingDiscounts?: ReadonlyArray<RadarPendingDiscountItem>
  readonly supplierSummary?: RadarSupplierSummary
}

export function redactCommandRadarForRole(
  radar: CommandRadarData,
  role: AdminRole
): CommandRadarData {
  if (role === "super_admin") {
    return radar
  }

  return {
    generatedAtIso: radar.generatedAtIso,
    scheduleAlerts: radar.scheduleAlerts.map((alert) => ({
      id: alert.id,
      flightGroupId: alert.flightGroupId,
      groupTicketId: alert.groupTicketId,
      oldSchedule: alert.oldSchedule,
      newSchedule: alert.newSchedule,
      createdAtIso: alert.createdAtIso,
      customersNotifiedAtIso: alert.customersNotifiedAtIso,
      affectedApplications: alert.affectedApplications,
    })),
    expiringHolds: radar.expiringHolds.map((hold) => ({
      id: hold.id,
      applicationId: hold.applicationId,
      referenceNumber: hold.referenceNumber,
      customerName: hold.customerName,
      lineKind: hold.lineKind,
      description: scrubAdminTextForStaff(hold.description),
      seatFulfillmentMode: hold.seatFulfillmentMode,
      holdExpiresAtIso: hold.holdExpiresAtIso,
      payableStatus: hold.payableStatus,
      hoursRemaining: hold.hoursRemaining,
      isExpired: hold.isExpired,
    })),
    overdueBalances: radar.overdueBalances,
    passportAlerts: radar.passportAlerts,
    unverifiedPaymentCount: radar.unverifiedPaymentCount,
  }
}
