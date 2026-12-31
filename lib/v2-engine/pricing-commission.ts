import type { MarkupMode, VendorAdapter } from "./types"
import { getV2VendorPolicy } from "./vendor-policy"

function roundPkr(value: number): number {
  return Math.round(value)
}

function applyCommissionDeduction(
  rawPkr: number | null,
  deductionPkr: number
): number | null {
  if (rawPkr === null || rawPkr === undefined) return null
  if (!Number.isFinite(rawPkr)) return null
  if (rawPkr <= 0) return rawPkr === 0 ? 0 : null
  const rounded = roundPkr(rawPkr)
  return Math.max(0, rounded - Math.max(0, roundPkr(deductionPkr)))
}

function applyRetailMarkup(
  netPkr: number | null,
  mode: MarkupMode,
  value: number
): number | null {
  if (netPkr === null || netPkr === undefined) return null
  if (!Number.isFinite(netPkr)) return null
  if (netPkr <= 0) return netPkr === 0 ? 0 : null
  const safeVal = Math.max(0, value)
  if (mode === "percent") {
    return Math.max(0, roundPkr(netPkr * (1 + safeVal / 100)))
  }
  return Math.max(0, roundPkr(netPkr + safeVal))
}

function applyPromoDiscount(
  retailPkr: number | null,
  promoDiscountPkr: number
): number | null {
  if (retailPkr === null || retailPkr === undefined) return null
  if (retailPkr <= 0) return retailPkr
  if (promoDiscountPkr <= 0) return retailPkr
  return Math.max(0, roundPkr(retailPkr - promoDiscountPkr))
}

export function isPromoActive(
  promoDiscountPkr: number | null | undefined,
  promoEndsAt: Date | string | number | null | undefined,
  nowMs = Date.now()
): boolean {
  if (
    typeof promoDiscountPkr !== "number" ||
    !Number.isFinite(promoDiscountPkr) ||
    promoDiscountPkr <= 0
  ) {
    return false
  }
  if (promoEndsAt === null || promoEndsAt === undefined) return true
  const endsMs =
    promoEndsAt instanceof Date
      ? promoEndsAt.getTime()
      : typeof promoEndsAt === "number"
        ? promoEndsAt
        : Date.parse(promoEndsAt)
  if (!Number.isFinite(endsMs)) return false
  return endsMs > nowMs
}

/**
 * Resolves exact per-row Umrah package commission deduction (`P-07`, `P-34`).
 * - `upsky_mcp`: `-22,000 PKR` ONLY when `comTypeFlag === 1` (`0` otherwise!).
 * - `saer_mcp`: ALWAYS `0` (`-16,000` already pre-deducted server-side).
 * - `travelnetwork_mcp`: `-30,000 PKR`; `kpt_mcp` / `rahimia_mcp`: `-25,000 PKR`; `jinnah_mcp`: `-20,000 PKR`.
 */
export function resolvePackageCommissionDeduction(
  adapter: VendorAdapter,
  comTypeFlag: number | null | undefined,
  overrideCommissionPkr?: number | null
): number {
  const policy = getV2VendorPolicy(adapter)
  const scope = policy.commission.umrahPackageScope
  if (scope === "none") return 0
  const baseCommission =
    typeof overrideCommissionPkr === "number" &&
    Number.isFinite(overrideCommissionPkr) &&
    overrideCommissionPkr >= 0
      ? roundPkr(overrideCommissionPkr)
      : policy.commission.umrahPackagePkr
  if (scope === "upsky_comtype_1_only") {
    return comTypeFlag === 1 ? baseCommission : 0
  }
  return baseCommission
}

// ==========================================
// 1. UMRAH PACKAGE OPTION PRICING (`AC-3`)
// ==========================================

export interface PackageOptionPricingInput {
  readonly adapter: VendorAdapter
  readonly comTypeFlag?: number | null
  readonly commissionDeductionOverridePkr?: number | null
  readonly rawSharingPkr: number | null
  readonly rawQuintPkr: number | null
  readonly rawQuadPkr: number | null
  readonly rawTriplePkr: number | null
  readonly rawDoublePkr: number | null
  readonly rawCwbPkr: number | null
  readonly rawInfantPkr: number | null
  readonly markupMode?: MarkupMode | null
  readonly markupValue?: number | null
  readonly customMarkupMode?: MarkupMode | null
  readonly customMarkupValue?: number | null
  readonly cwbMarkupValue?: number | null
  readonly infantMarkupValue?: number | null
  readonly lockRetailPrices?: boolean
  readonly existingRetail?: {
    readonly sharingPkr: number | null
    readonly quintPkr: number | null
    readonly quadPkr: number | null
    readonly triplePkr: number | null
    readonly doublePkr: number | null
    readonly cwbPkr: number | null
    readonly infantPkr: number | null
  } | null
  readonly promoDiscountPkr?: number | null
  readonly promoEndsAt?: Date | string | number | null
  readonly minMarginPkr?: number | null
  readonly nowMs?: number
}

export interface PackageOptionPricingResult {
  readonly commissionDeductionPkr: number
  readonly effectiveMarkupMode: MarkupMode
  readonly effectiveMarkupValue: number
  readonly promoApplied: boolean
  readonly activePromoDiscountPkr: number
  readonly netSharingPkr: number | null
  readonly netQuintPkr: number | null
  readonly netQuadPkr: number | null
  readonly netTriplePkr: number | null
  readonly netDoublePkr: number | null
  readonly netCwbPkr: number | null
  readonly netInfantPkr: number | null
  readonly sharingPkr: number | null
  readonly quintPkr: number | null
  readonly quadPkr: number | null
  readonly triplePkr: number | null
  readonly doublePkr: number | null
  readonly cwbPkr: number | null
  readonly infantPkr: number | null
  readonly leadNetPkr: number | null
  readonly leadPricePkr: number | null
  readonly minMarginPkr: number | null
  readonly effectiveMarginPkr: number | null
  readonly belowMinMargin: boolean
}

function minPositiveOrZeroOrNull(
  values: ReadonlyArray<number | null>
): number | null {
  const positives = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
  )
  if (positives.length > 0) {
    return Math.min(...positives)
  }
  if (values.some((v) => v === 0)) {
    return 0
  }
  return null
}

/**
 * Single-source Umrah package commission + retail markup + promo + `D-09` min-margin engine.
 * Preserves `null` (`Not Offered`) and `0` (`On Request`) across every tier.
 */
export function computePackageOptionPricing(
  input: PackageOptionPricingInput
): PackageOptionPricingResult {
  const nowMs = input.nowMs ?? Date.now()
  const policy = getV2VendorPolicy(input.adapter)
  const commissionDeductionPkr = resolvePackageCommissionDeduction(
    input.adapter,
    input.comTypeFlag,
    input.commissionDeductionOverridePkr
  )

  const netSharingPkr = applyCommissionDeduction(
    input.rawSharingPkr,
    commissionDeductionPkr
  )
  const netQuintPkr = applyCommissionDeduction(
    input.rawQuintPkr,
    commissionDeductionPkr
  )
  const netQuadPkr = applyCommissionDeduction(
    input.rawQuadPkr,
    commissionDeductionPkr
  )
  const netTriplePkr = applyCommissionDeduction(
    input.rawTriplePkr,
    commissionDeductionPkr
  )
  const netDoublePkr = applyCommissionDeduction(
    input.rawDoublePkr,
    commissionDeductionPkr
  )
  // Travel Network CWB = 0 commission (`umrahCwbPkr`); Infant = 0 commission (`umrahInfantPkr`)
  const netCwbPkr = applyCommissionDeduction(
    input.rawCwbPkr,
    policy.commission.umrahCwbPkr
  )
  const netInfantPkr = applyCommissionDeduction(
    input.rawInfantPkr,
    policy.commission.umrahInfantPkr
  )

  const effectiveMarkupMode =
    input.customMarkupMode ??
    input.markupMode ??
    policy.defaultUmrahMarkupMode
  const effectiveMarkupValue =
    input.customMarkupValue ??
    input.markupValue ??
    policy.defaultUmrahMarkupValue
  const cwbMarkup =
    input.cwbMarkupValue ??
    (policy.defaultCwbMarkupValue > 0
      ? policy.defaultCwbMarkupValue
      : effectiveMarkupMode === "fixed_pkr"
        ? effectiveMarkupValue
        : 0)
  const infantMarkup =
    input.infantMarkupValue ?? policy.defaultInfantMarkupValue

  const promoApplied = isPromoActive(
    input.promoDiscountPkr,
    input.promoEndsAt,
    nowMs
  )
  const activePromoDiscountPkr = promoApplied
    ? roundPkr(input.promoDiscountPkr!)
    : 0

  let sharingPkr: number | null
  let quintPkr: number | null
  let quadPkr: number | null
  let triplePkr: number | null
  let doublePkr: number | null
  let cwbPkr: number | null
  let infantPkr: number | null

  if (input.lockRetailPrices && input.existingRetail) {
    sharingPkr = input.existingRetail.sharingPkr
    quintPkr = input.existingRetail.quintPkr
    quadPkr = input.existingRetail.quadPkr
    triplePkr = input.existingRetail.triplePkr
    doublePkr = input.existingRetail.doublePkr
    cwbPkr = input.existingRetail.cwbPkr
    infantPkr = input.existingRetail.infantPkr
  } else {
    sharingPkr = applyPromoDiscount(
      applyRetailMarkup(netSharingPkr, effectiveMarkupMode, effectiveMarkupValue),
      activePromoDiscountPkr
    )
    quintPkr = applyPromoDiscount(
      applyRetailMarkup(netQuintPkr, effectiveMarkupMode, effectiveMarkupValue),
      activePromoDiscountPkr
    )
    quadPkr = applyPromoDiscount(
      applyRetailMarkup(netQuadPkr, effectiveMarkupMode, effectiveMarkupValue),
      activePromoDiscountPkr
    )
    triplePkr = applyPromoDiscount(
      applyRetailMarkup(netTriplePkr, effectiveMarkupMode, effectiveMarkupValue),
      activePromoDiscountPkr
    )
    doublePkr = applyPromoDiscount(
      applyRetailMarkup(netDoublePkr, effectiveMarkupMode, effectiveMarkupValue),
      activePromoDiscountPkr
    )
    const computedCwbPkr = applyPromoDiscount(
      applyRetailMarkup(netCwbPkr, "fixed_pkr", cwbMarkup),
      0
    )
    cwbPkr =
      (netCwbPkr === null || netCwbPkr <= 0) &&
      input.existingRetail?.cwbPkr != null &&
      input.existingRetail.cwbPkr > 0
        ? input.existingRetail.cwbPkr
        : computedCwbPkr

    const computedInfantPkr = applyPromoDiscount(
      applyRetailMarkup(netInfantPkr, "fixed_pkr", infantMarkup),
      0
    )
    infantPkr =
      (netInfantPkr === null || netInfantPkr <= 0) &&
      input.existingRetail?.infantPkr != null &&
      input.existingRetail.infantPkr > 0
        ? input.existingRetail.infantPkr
        : computedInfantPkr
  }

  const leadNetPkr = minPositiveOrZeroOrNull([
    netSharingPkr,
    netQuintPkr,
    netQuadPkr,
    netTriplePkr,
    netDoublePkr,
  ])
  const leadPricePkr = minPositiveOrZeroOrNull([
    sharingPkr,
    quintPkr,
    quadPkr,
    triplePkr,
    doublePkr,
  ])

  const effectiveMarginPkr =
    leadPricePkr !== null && leadNetPkr !== null && leadPricePkr > 0 && leadNetPkr > 0
      ? leadPricePkr - leadNetPkr
      : null
  const minMarginPkr =
    typeof input.minMarginPkr === "number" && Number.isFinite(input.minMarginPkr)
      ? roundPkr(input.minMarginPkr)
      : null
  const belowMinMargin =
    minMarginPkr !== null &&
    effectiveMarginPkr !== null &&
    effectiveMarginPkr < minMarginPkr

  return {
    commissionDeductionPkr,
    effectiveMarkupMode,
    effectiveMarkupValue,
    promoApplied,
    activePromoDiscountPkr,
    netSharingPkr,
    netQuintPkr,
    netQuadPkr,
    netTriplePkr,
    netDoublePkr,
    netCwbPkr,
    netInfantPkr,
    sharingPkr,
    quintPkr,
    quadPkr,
    triplePkr,
    doublePkr,
    cwbPkr,
    infantPkr,
    leadNetPkr,
    leadPricePkr,
    minMarginPkr,
    effectiveMarginPkr,
    belowMinMargin,
  }
}

// ==========================================
// 2. GROUP TICKET PRICING (`AC-3`, `P-16`)
// ==========================================

export interface GroupTicketPricingInput {
  readonly adapter: VendorAdapter
  readonly category:
    | "umrah"
    | "ksa_one_way"
    | "uae_one_way"
    | "gulf_other"
    | "uk_other"
  readonly rawAdultPricePkr: number
  readonly rawChildPricePkr: number | null
  readonly rawInfantPricePkr: number | null
  readonly commissionDeductionOverridePkr?: number | null
  readonly markupMode?: MarkupMode | null
  readonly markupValue?: number | null
  readonly customMarkupMode?: MarkupMode | null
  readonly customMarkupValue?: number | null
  readonly infantMarkupValue?: number | null
  readonly lockRetailPrices?: boolean
  readonly existingRetail?: {
    readonly adultPricePkr: number
    readonly childPricePkr: number | null
    readonly infantPricePkr: number | null
  } | null
  readonly promoDiscountPkr?: number | null
  readonly promoEndsAt?: Date | string | number | null
  readonly minMarginPkr?: number | null
  readonly nowMs?: number
}

export interface GroupTicketPricingResult {
  readonly commissionDeductionPkr: number
  readonly effectiveMarkupMode: MarkupMode
  readonly effectiveMarkupValue: number
  readonly promoApplied: boolean
  readonly activePromoDiscountPkr: number
  readonly netAdultPkr: number
  readonly netChildPkr: number | null
  readonly netInfantPkr: number | null
  readonly adultPricePkr: number
  readonly childPricePkr: number | null
  readonly infantPricePkr: number | null
  readonly effectiveMarginPkr: number
  readonly minMarginPkr: number | null
  readonly belowMinMargin: boolean
}

/**
 * Group ticket commission & retail pricing:
 * - Travel Network: `-3,000 PKR` (Umrah) / `-2,000 PKR` (other sectors).
 * - All others: `0` fixed deduction (`b2b_net`).
 * - Enforces `child <= adult` invariant (`P-16`) on both net & retail.
 */
export function computeGroupTicketPricing(
  input: GroupTicketPricingInput
): GroupTicketPricingResult {
  const nowMs = input.nowMs ?? Date.now()
  const policy = getV2VendorPolicy(input.adapter)
  const defaultComm =
    input.category === "umrah"
      ? policy.commission.groupTicketUmrahPkr
      : policy.commission.groupTicketOtherPkr
  const commissionDeductionPkr =
    typeof input.commissionDeductionOverridePkr === "number" &&
    Number.isFinite(input.commissionDeductionOverridePkr) &&
    input.commissionDeductionOverridePkr >= 0
      ? roundPkr(input.commissionDeductionOverridePkr)
      : defaultComm

  const netAdultPkr =
    applyCommissionDeduction(input.rawAdultPricePkr, commissionDeductionPkr) ?? 0
  const rawNetChild = applyCommissionDeduction(
    input.rawChildPricePkr,
    commissionDeductionPkr
  )
  const netChildPkr =
    rawNetChild !== null && rawNetChild > netAdultPkr
      ? netAdultPkr
      : rawNetChild
  const netInfantPkr = applyCommissionDeduction(input.rawInfantPricePkr, 0)

  const effectiveMarkupMode =
    input.customMarkupMode ??
    input.markupMode ??
    policy.defaultTicketMarkupMode
  const effectiveMarkupValue =
    input.customMarkupValue ??
    input.markupValue ??
    policy.defaultTicketMarkupValue
  const infantMarkup =
    input.infantMarkupValue ?? policy.defaultInfantMarkupValue

  const promoApplied = isPromoActive(
    input.promoDiscountPkr,
    input.promoEndsAt,
    nowMs
  )
  const activePromoDiscountPkr = promoApplied
    ? roundPkr(input.promoDiscountPkr!)
    : 0

  let adultPricePkr: number
  let childPricePkr: number | null
  let infantPricePkr: number | null

  if (input.lockRetailPrices && input.existingRetail) {
    adultPricePkr = roundPkr(input.existingRetail.adultPricePkr)
    childPricePkr =
      input.existingRetail.childPricePkr !== null
        ? Math.min(adultPricePkr, roundPkr(input.existingRetail.childPricePkr))
        : null
    infantPricePkr = input.existingRetail.infantPricePkr
  } else {
    adultPricePkr =
      applyPromoDiscount(
        applyRetailMarkup(netAdultPkr, effectiveMarkupMode, effectiveMarkupValue),
        activePromoDiscountPkr
      ) ?? 0
    const rawRetailChild = applyPromoDiscount(
      applyRetailMarkup(netChildPkr, effectiveMarkupMode, effectiveMarkupValue),
      activePromoDiscountPkr
    )
    childPricePkr =
      rawRetailChild !== null && rawRetailChild > adultPricePkr
        ? adultPricePkr
        : rawRetailChild
    infantPricePkr = applyRetailMarkup(netInfantPkr, "fixed_pkr", infantMarkup)
  }

  const effectiveMarginPkr = adultPricePkr - netAdultPkr
  const minMarginPkr =
    typeof input.minMarginPkr === "number" && Number.isFinite(input.minMarginPkr)
      ? roundPkr(input.minMarginPkr)
      : null
  const belowMinMargin =
    minMarginPkr !== null && effectiveMarginPkr < minMarginPkr

  return {
    commissionDeductionPkr,
    effectiveMarkupMode,
    effectiveMarkupValue,
    promoApplied,
    activePromoDiscountPkr,
    netAdultPkr,
    netChildPkr,
    netInfantPkr,
    adultPricePkr,
    childPricePkr,
    infantPricePkr,
    effectiveMarginPkr,
    minMarginPkr,
    belowMinMargin,
  }
}

// ==========================================
// 3. LIVE GDS OFFER PRICING (`D-03`, `-3%` SV/PK)
// ==========================================

export interface LiveGdsOfferPricingInput {
  readonly adapter: VendorAdapter
  readonly carrierCode: string
  readonly baseFarePkr: number
  readonly taxesAndFeesPkr: number
  readonly serviceFeePkr?: number | null
  readonly supplementPkr?: number | null
  readonly alreadyNetted?: boolean
  readonly markupMode?: MarkupMode | null
  readonly markupValue?: number | null
  readonly minMarginPkr?: number | null
}

export interface LiveGdsOfferPricingResult {
  readonly carrierCode: string
  readonly commissionPercent: number
  readonly commissionPkr: number
  readonly grossFarePkr: number
  readonly netPayablePkr: number
  readonly suggestedRetailPkr: number
  readonly effectiveMarginPkr: number
  readonly minMarginPkr: number | null
  readonly belowMinMargin: boolean
}

/**
 * Live GDS/NDC offer pricing — applies TravelsNetwork `-3.00%` base commission on
 * `SV`/`PK` (`D-03`) unless `alreadyNetted === true` (prevents double-deduction!).
 */
export function computeLiveGdsOfferPricing(
  input: LiveGdsOfferPricingInput
): LiveGdsOfferPricingResult {
  const policy = getV2VendorPolicy(input.adapter)
  const carrierCode = input.carrierCode.trim().toUpperCase()
  const baseFare = Math.max(0, roundPkr(input.baseFarePkr))
  const taxes = Math.max(0, roundPkr(input.taxesAndFeesPkr))
  const serviceFee = Math.max(0, roundPkr(input.serviceFeePkr ?? 0))
  const supplement = Math.max(0, roundPkr(input.supplementPkr ?? 0))

  const eligible =
    policy.commission.liveGdsBaseCommissionPercent > 0 &&
    policy.commission.liveGdsCommissionCarriers.includes(carrierCode)
  const commissionPercent = eligible
    ? policy.commission.liveGdsBaseCommissionPercent
    : 0
  const commissionPkr =
    eligible && !input.alreadyNetted
      ? roundPkr(baseFare * (commissionPercent / 100))
      : 0

  const grossFarePkr = baseFare + taxes + serviceFee + supplement
  const netPayablePkr = Math.max(0, grossFarePkr - commissionPkr)

  const markupMode = input.markupMode ?? policy.defaultTicketMarkupMode
  const markupValue = input.markupValue ?? policy.defaultTicketMarkupValue
  const suggestedRetailPkr =
    applyRetailMarkup(netPayablePkr, markupMode, markupValue) ?? netPayablePkr
  const effectiveMarginPkr = suggestedRetailPkr - netPayablePkr
  const minMarginPkr =
    typeof input.minMarginPkr === "number" && Number.isFinite(input.minMarginPkr)
      ? roundPkr(input.minMarginPkr)
      : null
  const belowMinMargin =
    minMarginPkr !== null && effectiveMarginPkr < minMarginPkr

  return {
    carrierCode,
    commissionPercent,
    commissionPkr,
    grossFarePkr,
    netPayablePkr,
    suggestedRetailPkr,
    effectiveMarginPkr,
    minMarginPkr,
    belowMinMargin,
  }
}
