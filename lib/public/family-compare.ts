import { toWaMeUrl } from "@/lib/phone"
import { isPromoActive } from "@/lib/v2-engine/pricing-commission"

// ==========================================
// CONSTANTS (`D-16`, `RT-13`, `SAER-WIN-03`)
// ==========================================

export const MIN_COMPARE_FINALISTS = 2
export const MAX_COMPARE_FINALISTS = 3

export const DEFAULT_COMPARE_PAX: FamilyComparePax = Object.freeze({
  adults: 2,
  childrenWithBed: 0,
  childrenWithoutBed: 0,
  infants: 0,
})

const DEFAULT_AGENCY_WHATSAPP = "+923274029701"

const FORBIDDEN_WHOLESALE_KEY_RE =
  /^(?:net(?:[A-Z_]|$)|supplier|commission|margin|wholesale|vendorExternal|vendorNet|rawOption|upstreamSource|providerAdapter|providerTag|minAllowed|internalNotes|.*Sar$)/i

type CompareRoomTier = "sharing" | "quint" | "quad" | "triple" | "double"
type PrivateRoomTier = Exclude<CompareRoomTier, "sharing">

const PRIVATE_TIER_CAPACITY: Readonly<Record<PrivateRoomTier, number>> = {
  quint: 5,
  quad: 4,
  triple: 3,
  double: 2,
}

const ROOM_TIER_LABELS: Readonly<Record<CompareRoomTier, string>> = {
  sharing: "Sharing Bed",
  quint: "Quint Room",
  quad: "Quad Room",
  triple: "Triple Room",
  double: "Double Room",
}

// ==========================================
// STRICTLY RETAIL-ONLY PUBLIC TYPES (`CONST-SEO-03`)
// ==========================================

export interface FamilyComparePax {
  adults: number
  childrenWithBed: number
  childrenWithoutBed: number
  infants: number
}

export interface PublicCompareHotelSummary {
  name: string
  stars: number | null
  distanceMeters: number | null
  isShuttle: boolean
  nights: number
  orSimilar?: boolean
}

export interface PublicCompareStayLeg {
  legOrder: number
  city: "makkah" | "madinah"
  hotelName: string
  nights: number
  distanceMeters: number | null
  isShuttle: boolean
  stars: number | null
}

export interface PublicCompareCandidate {
  id: string
  slug: string
  code: string
  title: string
  tier: string
  packageMode: "with_flight" | "land_only"
  durationDays: number
  airlineName: string | null
  airlineIata: string | null
  gatewayCode: string | null
  gatewayCityName: string | null
  arrivalAirportCode: string | null
  isDirect: boolean
  stopsCount: number
  viaAirportCode: string | null
  departureDate: string | null
  returnDate: string | null
  baggageLabel: string | null
  seatsRemaining: number | null
  makkahHotel: PublicCompareHotelSummary | null
  madinahHotel: PublicCompareHotelSummary | null
  stayLegs: PublicCompareStayLeg[]
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  giftedInclusions: string[]
  hotelMealPlan: string
  sharingPkr: number | null
  quintPkr: number | null
  quadPkr: number | null
  triplePkr: number | null
  doublePkr: number | null
  cwbPkr: number | null
  infantPkr: number | null
  leadPricePkr: number | null
  promoDiscountPkr: number | null
  promoEndsAtIso: string | null
}

export interface FamilyCompareBreakdownLine {
  label: string
  quantity: number
  unitPkr: number
  subtotalPkr: number
}

export interface FamilyCompareTotalResult {
  totalFamilyPkr: number | null
  perBedEquivalentPkr: number | null
  isOnRequest: boolean
  onRequestReason: string | null
  roomMixSummary: string[]
  breakdownLines: FamilyCompareBreakdownLine[]
  activePromoSavingsPkr: number
}

export interface FamilyCompareMatrixEntry {
  candidate: PublicCompareCandidate
  pricing: FamilyCompareTotalResult
  isCheapest: boolean
  deltaFromCheapestPkr: number | null
  ziyaratSummary: string
  flightSummary: string
}

export interface FamilyCompareMatrixResult {
  pax: FamilyComparePax
  entries: FamilyCompareMatrixEntry[]
  cheapestTotalPkr: number | null
  hasPricedComparison: boolean
  compareSharePath: string
  familyWhatsAppHref: string
  agencyWhatsAppHref: string
}

export interface BuildFamilyCompareMatrixOptions {
  agencyWhatsapp?: string
  originUrl?: string
  nowMs?: number
}

// ==========================================
// INTERNAL HELPERS
// ==========================================

function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim().length > 0
        ? Number(value)
        : Number.NaN
  if (!Number.isFinite(numeric)) return fallback
  return Math.max(min, Math.min(max, Math.trunc(numeric)))
}

function positivePrice(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null
}

function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString("en-US")}`
}

function formatHotelShort(hotel: PublicCompareHotelSummary | null): string {
  if (!hotel) return "TBD"
  const dist = hotel.isShuttle
    ? "Shuttle"
    : hotel.distanceMeters !== null
      ? `${hotel.distanceMeters}m`
      : "Distance TBC"
  return `${hotel.name} (${dist}, ${hotel.nights}N)`
}

function formatFlightSummary(candidate: PublicCompareCandidate): string {
  if (candidate.packageMode === "land_only") {
    return "Land Only (Own Ticket)"
  }
  const dest = candidate.arrivalAirportCode || "JED"
  if (candidate.isDirect || candidate.stopsCount <= 0) {
    return `Direct · ${dest}`
  }
  const stopLabel = candidate.stopsCount === 1 ? "1 Stop" : `${candidate.stopsCount} Stops`
  const via = candidate.viaAirportCode ? ` via ${candidate.viaAirportCode}` : ""
  return `${stopLabel}${via} · ${dest}`
}

interface RoomAllocationLine {
  roomTier: CompareRoomTier
  roomCount: number
  paxCount: number
  unitRetailPkr: number
}

interface RoomMixPlan {
  lines: RoomAllocationLine[]
  totalRetailPkr: number
  totalRooms: number
  totalBeds: number
  unoccupiedBeds: number
  usesSharing: boolean
}

function compareRoomMixPlans(a: RoomMixPlan, b: RoomMixPlan): number {
  if (a.totalRetailPkr !== b.totalRetailPkr) {
    return a.totalRetailPkr - b.totalRetailPkr
  }
  if (a.unoccupiedBeds !== b.unoccupiedBeds) {
    return a.unoccupiedBeds - b.unoccupiedBeds
  }
  if (a.totalRooms !== b.totalRooms) {
    return a.totalRooms - b.totalRooms
  }
  if (a.usesSharing !== b.usesSharing) {
    return a.usesSharing ? 1 : -1
  }
  return 0
}

/**
 * Pure isomorphic mirror of `buildSmartFamilyRoomMix` (`SAER-WIN-03`, `D-16`, `RT-13`)
 * so `"use client"` components never pull `@/db` / `pg` via `@/lib/rates/resolver`.
 * - Enforces `>= 1` adult per room when `childrenWithBed > 0` (`maxRooms = adults`).
 * - Disables stranger-shared `sharing` beds whenever `childrenWithBed > 0`.
 * - Gracefully splits `quint` into available `triple + double` (or other private mixes)
 *   when `quintPkr` is `null` or `0`.
 */
function solveClientSafeFamilyRoomMix(
  adults: number,
  childrenWithBed: number,
  tierPrices: Readonly<Record<CompareRoomTier, number | null>>
): RoomMixPlan | null {
  const bedPax = adults + childrenWithBed
  if (bedPax === 0) {
    return {
      lines: [],
      totalRetailPkr: 0,
      totalRooms: 0,
      totalBeds: 0,
      unoccupiedBeds: 0,
      usesSharing: false,
    }
  }
  if (childrenWithBed > 0 && adults === 0) {
    return null
  }

  const allowSharing = childrenWithBed === 0 && tierPrices.sharing !== null
  const privateTiers: PrivateRoomTier[] = (
    ["quint", "quad", "triple", "double"] as const
  ).filter((tier) => tierPrices[tier] !== null)

  if (privateTiers.length === 0 && !allowSharing) {
    return null
  }

  const maxRooms = childrenWithBed > 0 ? adults : Number.POSITIVE_INFINITY
  const plans: RoomMixPlan[] = []
  const seen = new Set<string>()

  const pushPlan = (plan: RoomMixPlan): void => {
    const key = plan.lines
      .map((line) => `${line.roomTier}:${line.roomCount}:${line.paxCount}`)
      .join("|")
    if (seen.has(key)) return
    seen.add(key)
    plans.push(plan)
  }

  if (allowSharing && tierPrices.sharing !== null) {
    pushPlan({
      lines: [
        {
          roomTier: "sharing",
          roomCount: bedPax,
          paxCount: bedPax,
          unitRetailPkr: tierPrices.sharing,
        },
      ],
      totalRetailPkr: bedPax * tierPrices.sharing,
      totalRooms: bedPax,
      totalBeds: bedPax,
      unoccupiedBeds: 0,
      usesSharing: true,
    })
  }

  if (privateTiers.length > 0) {
    const meta = privateTiers.map((tier) => ({
      tier,
      cap: PRIVATE_TIER_CAPACITY[tier],
      price: tierPrices[tier]!,
    }))
    const maxCap = Math.max(...meta.map((item) => item.cap))

    const runSearch = (maxExtraBeds: number): void => {
      const counts = new Array<number>(meta.length).fill(0)

      const dfs = (index: number, bedsSoFar: number, roomsSoFar: number): void => {
        if (roomsSoFar > maxRooms) return
        if (bedsSoFar > bedPax + maxExtraBeds) return

        if (index === meta.length) {
          if (bedsSoFar < bedPax) return
          const lines: RoomAllocationLine[] = []
          let totalRetailPkr = 0
          for (let i = 0; i < meta.length; i++) {
            const roomCount = counts[i]!
            if (roomCount <= 0) continue
            const item = meta[i]!
            const paxCount = roomCount * item.cap
            totalRetailPkr += paxCount * item.price
            lines.push({
              roomTier: item.tier,
              roomCount,
              paxCount,
              unitRetailPkr: item.price,
            })
          }
          pushPlan({
            lines,
            totalRetailPkr,
            totalRooms: roomsSoFar,
            totalBeds: bedsSoFar,
            unoccupiedBeds: bedsSoFar - bedPax,
            usesSharing: false,
          })
          return
        }

        const item = meta[index]!
        const maxRoomsForTier = Math.floor(
          (bedPax + maxExtraBeds - bedsSoFar) / item.cap
        )
        for (let r = 0; r <= maxRoomsForTier; r++) {
          counts[index] = r
          dfs(index + 1, bedsSoFar + r * item.cap, roomsSoFar + r)
        }
        counts[index] = 0
      }

      dfs(0, 0, 0)
    }

    runSearch(Math.max(4, maxCap - 1))
    if (!plans.some((plan) => !plan.usesSharing)) {
      runSearch(maxCap * 2)
    }
  }

  if (plans.length === 0) return null
  plans.sort(compareRoomMixPlans)
  return plans[0]!
}

// ==========================================
// EXPORTED PUBLIC API
// ==========================================

/**
 * Clamps family pax counts to safe Umrah bounds:
 * - `adults`: `1..12`
 * - `childrenWithBed`: `0..10`
 * - `childrenWithoutBed`: `0..10`
 * - `infants`: `0..adults` (infants never exceed adults)
 */
export function clampFamilyComparePax(
  raw: Partial<FamilyComparePax> | null | undefined
): FamilyComparePax {
  const adults = clampInt(raw?.adults, 1, 12, DEFAULT_COMPARE_PAX.adults)
  const childrenWithBed = clampInt(
    raw?.childrenWithBed,
    0,
    10,
    DEFAULT_COMPARE_PAX.childrenWithBed
  )
  const childrenWithoutBed = clampInt(
    raw?.childrenWithoutBed,
    0,
    10,
    DEFAULT_COMPARE_PAX.childrenWithoutBed
  )
  const infants = clampInt(raw?.infants, 0, adults, DEFAULT_COMPARE_PAX.infants)
  return { adults, childrenWithBed, childrenWithoutBed, infants }
}

/**
 * Computes exact total family PKR cost for a candidate (`D-16`, `RT-13`, `SAER-WIN-03`).
 * Exposes active promo savings per bed as an informational badge without double-discounting
 * retail prices already persisted on `umrah_package_options`.
 */
export function computeFamilyCompareTotal(
  candidate: PublicCompareCandidate,
  rawPax: Partial<FamilyComparePax> | null | undefined,
  nowMs: number = Date.now()
): FamilyCompareTotalResult {
  const pax = clampFamilyComparePax(rawPax)
  const bedSeekers = pax.adults + pax.childrenWithBed

  const promoApplied = isPromoActive(
    candidate.promoDiscountPkr,
    candidate.promoEndsAtIso,
    nowMs
  )
  const activePromoSavingsPkr = promoApplied
    ? Math.round(candidate.promoDiscountPkr!)
    : 0

  const tierPrices: Record<CompareRoomTier, number | null> = {
    sharing: positivePrice(candidate.sharingPkr),
    quint: positivePrice(candidate.quintPkr),
    quad: positivePrice(candidate.quadPkr),
    triple: positivePrice(candidate.triplePkr),
    double: positivePrice(candidate.doublePkr),
  }

  const roomPlan = solveClientSafeFamilyRoomMix(
    pax.adults,
    pax.childrenWithBed,
    tierPrices
  )

  if (!roomPlan) {
    return {
      totalFamilyPkr: null,
      perBedEquivalentPkr: null,
      isOnRequest: true,
      onRequestReason:
        "Pricing for the required room configuration is on request.",
      roomMixSummary: [],
      breakdownLines: [],
      activePromoSavingsPkr,
    }
  }

  const roomMixSummary = roomPlan.lines.map((line) => {
    const label = ROOM_TIER_LABELS[line.roomTier]
    if (line.roomTier === "sharing") {
      return `${line.paxCount} × ${label}${line.paxCount === 1 ? "" : "s"}`
    }
    return `${line.roomCount} × ${label}${line.roomCount === 1 ? "" : "s"} (${line.paxCount} beds)`
  })

  const breakdownLines: FamilyCompareBreakdownLine[] = roomPlan.lines.map(
    (line) => ({
      label:
        line.roomTier === "sharing"
          ? "Sharing Bed"
          : `${ROOM_TIER_LABELS[line.roomTier]} (${line.roomCount} room${line.roomCount === 1 ? "" : "s"})`,
      quantity: line.paxCount,
      unitPkr: line.unitRetailPkr,
      subtotalPkr: line.paxCount * line.unitRetailPkr,
    })
  )

  if (pax.childrenWithoutBed > 0) {
    const cwbUnit = positivePrice(candidate.cwbPkr)
    if (cwbUnit === null) {
      return {
        totalFamilyPkr: null,
        perBedEquivalentPkr: null,
        isOnRequest: true,
        onRequestReason: "Child without bed (CWB) pricing is on request.",
        roomMixSummary,
        breakdownLines,
        activePromoSavingsPkr,
      }
    }
    breakdownLines.push({
      label: "Child Without Bed (CWB)",
      quantity: pax.childrenWithoutBed,
      unitPkr: cwbUnit,
      subtotalPkr: pax.childrenWithoutBed * cwbUnit,
    })
  }

  if (pax.infants > 0) {
    const infantUnit = positivePrice(candidate.infantPkr)
    if (infantUnit === null) {
      return {
        totalFamilyPkr: null,
        perBedEquivalentPkr: null,
        isOnRequest: true,
        onRequestReason: "Infant pricing is on request.",
        roomMixSummary,
        breakdownLines,
        activePromoSavingsPkr,
      }
    }
    breakdownLines.push({
      label: "Infant",
      quantity: pax.infants,
      unitPkr: infantUnit,
      subtotalPkr: pax.infants * infantUnit,
    })
  }

  const totalFamilyPkr = breakdownLines.reduce(
    (sum, line) => sum + line.subtotalPkr,
    0
  )
  const perBedEquivalentPkr =
    bedSeekers > 0 ? Math.round(totalFamilyPkr / bedSeekers) : null

  return {
    totalFamilyPkr,
    perBedEquivalentPkr,
    isOnRequest: false,
    onRequestReason: null,
    roomMixSummary,
    breakdownLines,
    activePromoSavingsPkr,
  }
}

/**
 * Returns the honest `D-20` Ziyarat / gifted inclusions label without hallucinating Ziyarat.
 */
export function resolveHonestZiyaratSummary(
  candidate: Pick<PublicCompareCandidate, "includesZiyarat" | "giftedInclusions">
): string {
  const cleanedGifted = candidate.giftedInclusions
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
  if (cleanedGifted.length > 0) {
    return cleanedGifted.join(", ")
  }
  return candidate.includesZiyarat
    ? "Makkah & Madinah Ziyarat Included"
    : "Not Included"
}

/**
 * Builds the side-by-side comparison matrix for up to 3 Umrah finalists (`D-16`, `D-20`).
 */
export function buildFamilyCompareMatrix(
  candidates: ReadonlyArray<PublicCompareCandidate>,
  rawPax: Partial<FamilyComparePax> | null | undefined,
  options: BuildFamilyCompareMatrixOptions = {}
): FamilyCompareMatrixResult {
  const pax = clampFamilyComparePax(rawPax)
  const finalists = candidates.slice(0, MAX_COMPARE_FINALISTS)
  const pricedTotals: number[] = []

  const evaluated = finalists.map((candidate) => {
    const pricing = computeFamilyCompareTotal(
      candidate,
      pax,
      options.nowMs ?? Date.now()
    )
    if (pricing.totalFamilyPkr !== null) {
      pricedTotals.push(pricing.totalFamilyPkr)
    }
    return { candidate, pricing }
  })

  const cheapestTotalPkr =
    pricedTotals.length > 0 ? Math.min(...pricedTotals) : null

  const entries: FamilyCompareMatrixEntry[] = evaluated.map(
    ({ candidate, pricing }) => {
      const deltaFromCheapestPkr =
        pricing.totalFamilyPkr !== null && cheapestTotalPkr !== null
          ? pricing.totalFamilyPkr - cheapestTotalPkr
          : null
      const isCheapest =
        pricing.totalFamilyPkr !== null &&
        cheapestTotalPkr !== null &&
        pricing.totalFamilyPkr === cheapestTotalPkr

      return {
        candidate,
        pricing,
        isCheapest,
        deltaFromCheapestPkr,
        ziyaratSummary: resolveHonestZiyaratSummary(candidate),
        flightSummary: formatFlightSummary(candidate),
      }
    }
  )

  const idParam = finalists
    .map((item) => encodeURIComponent(item.slug || item.id))
    .join(",")
  const compareSharePath = `/compare?ids=${idParam}&a=${pax.adults}&c=${pax.childrenWithBed}&cwb=${pax.childrenWithoutBed}&i=${pax.infants}`

  const shareUrl = options.originUrl
    ? `${options.originUrl.replace(/\/+$/, "")}${compareSharePath}`
    : compareSharePath

  const paxLabelParts = [`${pax.adults} Adult${pax.adults === 1 ? "" : "s"}`]
  if (pax.childrenWithBed > 0) {
    paxLabelParts.push(
      `${pax.childrenWithBed} Child${pax.childrenWithBed === 1 ? "" : "ren"} w/ Bed`
    )
  }
  if (pax.childrenWithoutBed > 0) {
    paxLabelParts.push(`${pax.childrenWithoutBed} CWB`)
  }
  if (pax.infants > 0) {
    paxLabelParts.push(`${pax.infants} Infant${pax.infants === 1 ? "" : "s"}`)
  }
  const paxSummary = paxLabelParts.join(", ")

  const familyLines: string[] = [
    `Al Ramlah Travels — Umrah Family Comparison (${paxSummary})`,
    "",
  ]
  entries.forEach((entry, idx) => {
    const priceText = entry.pricing.isOnRequest
      ? "On Request"
      : `${formatPkr(entry.pricing.totalFamilyPkr!)}${
          entry.isCheapest
            ? " (Lowest)"
            : entry.deltaFromCheapestPkr !== null
              ? ` (+${formatPkr(entry.deltaFromCheapestPkr)})`
              : ""
        }`
    familyLines.push(
      `${idx + 1}. ${entry.candidate.title} [${entry.candidate.code}]`,
      `   Total Family: ${priceText}`,
      `   Flight: ${entry.flightSummary}`,
      `   Makkah: ${formatHotelShort(entry.candidate.makkahHotel)}`,
      `   Madinah: ${formatHotelShort(entry.candidate.madinahHotel)}`,
      `   Ziyarat: ${entry.ziyaratSummary}`,
      ""
    )
  })
  familyLines.push(`View comparison: ${shareUrl}`)

  const familyWhatsAppHref = `https://wa.me/?text=${encodeURIComponent(
    familyLines.join("\n")
  )}`

  const codeList = finalists.map((item) => item.code).join(", ")
  const agencyMessage = [
    "Assalam-o-Alaikum, I compared these Umrah packages on Al Ramlah Travels:",
    codeList ? `Packages: ${codeList}` : "",
    `Travelers: ${paxSummary}`,
    `Comparison Link: ${shareUrl}`,
    "Please confirm live availability and final booking steps.",
  ]
    .filter(Boolean)
    .join("\n")

  const agencyWhatsAppHref = toWaMeUrl(
    options.agencyWhatsapp ?? DEFAULT_AGENCY_WHATSAPP,
    agencyMessage
  )

  return {
    pax,
    entries,
    cheapestTotalPkr,
    hasPricedComparison: cheapestTotalPkr !== null,
    compareSharePath,
    familyWhatsAppHref,
    agencyWhatsAppHref,
  }
}

/**
 * Runtime `CONST-SEO-03` guard: deep-scans any public DTO and throws immediately
 * if ANY wholesale cost, supplier identity, commission, margin, SAR figure,
 * vendor ref, or internal note key is present.
 */
export function assertZeroWholesaleLeakInPublicDto(dto: unknown): void {
  const seen = new WeakSet<object>()

  const walk = (value: unknown, path: string): void => {
    if (value === null || typeof value !== "object") {
      return
    }
    if (seen.has(value)) {
      return
    }
    seen.add(value)

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        walk(value[i], `${path}[${i}]`)
      }
      return
    }

    for (const [key, entryValue] of Object.entries(
      value as Record<string, unknown>
    )) {
      const nextPath = path ? `${path}.${key}` : key
      if (FORBIDDEN_WHOLESALE_KEY_RE.test(key)) {
        throw new Error(
          `[CONST-SEO-03] Forbidden wholesale key "${nextPath}" detected in public DTO.`
        )
      }
      walk(entryValue, nextPath)
    }
  }

  walk(dto, "")
}

/**
 * Deep-strips any keys matching `FORBIDDEN_WHOLESALE_KEY_RE` from plain objects/arrays
 * before handing snapshots to public routes.
 */
export function stripWholesaleKeysFromPublicObject(
  value: unknown
): Record<string, unknown> {
  const clean = (input: unknown): unknown => {
    if (input === null || typeof input !== "object") {
      return input
    }
    if (Array.isArray(input)) {
      return input.map((item) => clean(item))
    }
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(
      input as Record<string, unknown>
    )) {
      if (FORBIDDEN_WHOLESALE_KEY_RE.test(key)) {
        continue
      }
      out[key] = clean(entry)
    }
    return out
  }

  const result = clean(value)
  return result !== null && typeof result === "object" && !Array.isArray(result)
    ? (result as Record<string, unknown>)
    : {}
}
