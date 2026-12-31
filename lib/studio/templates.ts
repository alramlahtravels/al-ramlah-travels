import {
  parseQuoteOptionImmutableSnapshotJsonb,
  parseRoomMixJsonb,
  type StayLeg,
} from "@/db/schema/jsonb-parsers"
import { getCompanyInfo, type AgencySettingsInput } from "@/lib/company-info"
import {
  escapeHtml as baseEscapeHtml,
  sanitizeSafeUrl,
} from "@/lib/security/html-escape"
import {
  DEFAULT_STUDIO_ROOM_COLUMNS,
  STUDIO_ASPECT_DIMENSIONS,
  STUDIO_ROOM_COLUMN_META,
  type StudioBankDetails,
  type StudioBrandContact,
  type StudioFlightLeg,
  type StudioMealPlan,
  type StudioMultiPackageSheetInput,
  type StudioPackageCardInput,
  type StudioQuotationOption,
  type StudioQuotationPdfInput,
  type StudioQuotationTransportLeg,
  type StudioRetailOptionRow,
  type StudioRetailQuoteRow,
  type StudioRoomColumn,
  type StudioSingleSpotlightInput,
  type StudioStayLeg,
  type StudioTemplateKind,
} from "./types"

// ==========================================
// 1. SECURITY, ESCAPING & `T-061` WHOLESALE GUARD
// ==========================================

const STUDIO_FORBIDDEN_KEY_RE =
  /^(?:net|supplier|commission|margin|wholesale|vendorNet|vendorExternal|providerAdapter|providerTag|minAllowed|rawOption|upstreamSource|roePkrPerSar|roeAtBooking|fxVariance)/i

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

/**
 * Escapes untrusted text for safe interpolation into HTML and SVG text/attributes.
 */
export function escapeHtml(raw: string): string {
  return baseEscapeHtml(raw)
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false
  }
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/**
 * Deep-scans any Studio payload or persistence snapshot and throws immediately if
 * ANY wholesale, supplier, net cost, commission, or margin key is present (`T-061`).
 */
export function assertNoWholesaleFieldsInStudioSnapshot(
  obj: unknown,
  path = "snapshot",
  seen: WeakSet<object> = new WeakSet()
): void {
  if (obj === null || typeof obj !== "object") {
    return
  }
  if (seen.has(obj)) {
    return
  }
  seen.add(obj)

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i += 1) {
      assertNoWholesaleFieldsInStudioSnapshot(obj[i], `${path}[${i}]`, seen)
    }
    return
  }

  if (isPlainRecord(obj)) {
    for (const [key, value] of Object.entries(obj)) {
      if (STUDIO_FORBIDDEN_KEY_RE.test(key)) {
        throw new Error(
          `Forbidden wholesale/supplier field "${key}" detected in Studio payload at ${path}.${key}`
        )
      }
      assertNoWholesaleFieldsInStudioSnapshot(value, `${path}.${key}`, seen)
    }
  }
}

// ==========================================
// 2. BRAND, FORMATTING & `D-20` INCLUSIONS GUARD
// ==========================================

export function buildStudioBrandContact(
  settings?: AgencySettingsInput | null
): StudioBrandContact {
  const info = getCompanyInfo(settings)
  return {
    agencyName: info.agencyName,
    tagline: info.tagline,
    phoneDisplay: info.hotlineDisplay,
    email: info.supportEmail,
    website: "www.alramlahtravels.com",
    address: info.officeAddress,
  }
}

export function generateStudioDocCode(
  templateKind: StudioTemplateKind,
  now: Date = new Date()
): string {
  const prefix = templateKind === "luxury_quote_pdf" ? "ART-PDF" : "ART-POST"
  const y = String(now.getUTCFullYear()).padStart(4, "0")
  const m = String(now.getUTCMonth() + 1).padStart(2, "0")
  const d = String(now.getUTCDate()).padStart(2, "0")
  const bytes = new Uint8Array(4)
  globalThis.crypto.getRandomValues(bytes)
  let suffix = ""
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length]
  }
  return `${prefix}-${y}${m}${d}-${suffix}`
}

export function formatMealPlanLabel(mealPlan: StudioMealPlan): string | null {
  switch (mealPlan) {
    case "breakfast":
      return "Daily Breakfast Included"
    case "half_board":
      return "Half Board Meal Plan"
    case "full_board":
      return "Full Board Meal Plan"
    case "room_only":
    default:
      return null
  }
}

export interface StudioInclusionsInput {
  readonly includesVisa: boolean
  readonly includesTransport: boolean
  readonly includesZiyarat: boolean
  readonly giftedInclusions: readonly string[]
  readonly hotelMealPlan: StudioMealPlan
}

/**
 * `D-20` Fail-Closed Inclusions Guard:
 * NEVER invents or hallucinates `"Free Ziyarat"` / `"Gifted Ziyarat"` when
 * `includesZiyarat === false && giftedInclusions.length === 0`.
 */
export function buildStudioInclusionsD20(
  input: StudioInclusionsInput
): string[] {
  const pills: string[] = []
  const seen = new Set<string>()

  const pushUnique = (label: string) => {
    const trimmed = label.trim()
    if (!trimmed) return
    const key = trimmed.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    pills.push(trimmed)
  }

  if (input.includesVisa) {
    pushUnique("Official Umrah Visa & Insurance")
  }
  if (input.includesTransport) {
    pushUnique("Complete Ground Transport")
  }

  const mealLabel = formatMealPlanLabel(input.hotelMealPlan)
  if (mealLabel) {
    pushUnique(mealLabel)
  }

  const cleanedGifts = input.giftedInclusions
    .map((item) => item.trim())
    .filter((item) => item.length > 0)

  for (const gift of cleanedGifts) {
    pushUnique(gift)
  }

  const hasExplicitZiyaratGift = cleanedGifts.some((gift) =>
    /\bziyarat\b/i.test(gift)
  )
  if (input.includesZiyarat && !hasExplicitZiyaratGift) {
    pushUnique("Makkah & Madinah Ziyarat")
  }

  return pills
}

export function formatPkrNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—"
  }
  if (value === 0) {
    return "ON REQUEST"
  }
  return Math.round(value).toLocaleString("en-US")
}

export function formatDateShortLabel(iso: string | null | undefined): string {
  if (!iso) return "TBA"
  const parsed = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso)
  if (Number.isNaN(parsed.getTime())) return iso
  const months = [
    "JAN",
    "FEB",
    "MAR",
    "APR",
    "MAY",
    "JUN",
    "JUL",
    "AUG",
    "SEP",
    "OCT",
    "NOV",
    "DEC",
  ]
  const day = String(parsed.getUTCDate()).padStart(2, "0")
  const month = months[parsed.getUTCMonth()] ?? ""
  return `${day}-${month}`
}

export function formatValidUntilLabel(iso: string | null | undefined): string | null {
  if (!iso) return null
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Karachi",
  })
}

function truncateText(value: string, maxChars: number): string {
  const clean = value.replace(/\s+/g, " ").trim()
  if (clean.length <= maxChars) return clean
  return `${clean.slice(0, Math.max(1, maxChars - 1)).trim()}…`
}

function normalizeSelectedColumns(
  columns: readonly StudioRoomColumn[]
): StudioRoomColumn[] {
  const deduped: StudioRoomColumn[] = []
  for (const col of columns) {
    if (!deduped.includes(col)) {
      deduped.push(col)
    }
  }
  return deduped.length > 0 ? deduped : [...DEFAULT_STUDIO_ROOM_COLUMNS]
}

function formatDistanceLabel(
  distanceMeters: number | null | undefined,
  isShuttle: boolean
): string | null {
  if (typeof distanceMeters === "number" && Number.isFinite(distanceMeters) && distanceMeters > 0) {
    return isShuttle
      ? `${Math.round(distanceMeters)}M · SHUTTLE`
      : `${Math.round(distanceMeters)}M WALK`
  }
  return isShuttle ? "SHUTTLE SERVICE" : null
}

function adjustRetailPrice(
  base: number | null | undefined,
  markupDeltaPkr: number,
  promoDiscountPkr: number
): number | null {
  if (base === null || base === undefined) return null
  if (base === 0) return 0
  const next = Math.round(base - promoDiscountPkr + markupDeltaPkr)
  return Math.max(5_000, next)
}

function parseStayLegArrayFromSnapshot(raw: unknown): StudioStayLeg[] {
  if (!Array.isArray(raw)) return []
  const legs: StudioStayLeg[] = []
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const rec = item as Partial<StayLeg> & {
      legOrder?: number
      hotelName?: string
      distanceLabel?: string | null
    }
    const city = rec.city === "madinah" ? "madinah" : "makkah"
    const name =
      typeof rec.name === "string" && rec.name.trim()
        ? rec.name.trim()
        : typeof rec.hotelName === "string" && rec.hotelName.trim()
          ? rec.hotelName.trim()
          : ""
    if (!name) continue
    legs.push({
      legOrder:
        typeof rec.leg === "number"
          ? rec.leg
          : typeof rec.legOrder === "number"
            ? rec.legOrder
            : legs.length + 1,
      city,
      hotelName: name,
      nights: typeof rec.nights === "number" && rec.nights > 0 ? rec.nights : 1,
      distanceLabel:
        rec.distanceLabel ??
        formatDistanceLabel(rec.distanceMeters, Boolean(rec.isShuttle)),
      isShuttle: Boolean(rec.isShuttle),
      orSimilar: Boolean(rec.orSimilar),
      stars: typeof rec.stars === "number" ? rec.stars : null,
      mealPlanLabel: typeof rec.mealPlan === "string" ? rec.mealPlan : null,
      checkInDate: typeof rec.checkInDate === "string" ? rec.checkInDate : null,
      checkOutDate: typeof rec.checkOutDate === "string" ? rec.checkOutDate : null,
    })
  }
  return legs.sort((a, b) => a.legOrder - b.legOrder)
}

// ==========================================
// 3. PURE DB-ROW -> RETAIL STUDIO INPUT MAPPERS
// ==========================================

export function mapRetailOptionToCardInput(
  row: StudioRetailOptionRow,
  index: number,
  options?: {
    readonly markupDeltaPkr?: number
    readonly validUntilIso?: string | null
    readonly now?: Date
    readonly baseSiteUrl?: string
  }
): StudioPackageCardInput {
  const now = options?.now ?? new Date()
  const markupDeltaPkr = options?.markupDeltaPkr ?? 0
  const isPromoActive =
    typeof row.promoDiscountPkr === "number" &&
    row.promoDiscountPkr > 0 &&
    row.promoEndsAt !== null &&
    row.promoEndsAt.getTime() > now.getTime()
  const activeDiscount = isPromoActive ? row.promoDiscountPkr ?? 0 : 0

  const fg = row.flightGroup
  const totalNights =
    row.stayLegs.reduce((sum, l) => sum + l.nights, 0) ||
    row.totalMakkahNights + row.totalMadinahNights
  const durationDays =
    fg.durationDays && fg.durationDays > 0
      ? fg.durationDays
      : Math.max(1, totalNights + 1)
  const daysTitle =
    fg.packageMode === "land_only"
      ? `${Math.max(1, totalNights)} NIGHTS LAND`
      : `${durationDays} DAYS`

  const origin = fg.departureCityCode?.toUpperCase() || "LHE"
  const arrival = fg.arrivalAirportCode?.toUpperCase() || "JED"
  const routePill =
    fg.packageMode === "land_only"
      ? "LAND ONLY · MAK & MED"
      : `${origin} - ${arrival} | ${arrival} - ${origin}`

  const outboundLeg: StudioFlightLeg | null =
    fg.packageMode === "land_only"
      ? null
      : {
          flightNo: fg.outboundFlightNo || "TBA",
          dateLabel: formatDateShortLabel(fg.departureDate),
          routeLabel: `${origin} → ${arrival}`,
          depTime: fg.outboundDepTime || "TBA",
          arrTime: fg.outboundArrTime || "TBA",
          isDirect: fg.isDirect,
          arrivalAirport: arrival,
          arrivesNextDay: fg.outboundArrivesNextDay,
        }

  const returnLeg: StudioFlightLeg | null =
    fg.packageMode === "land_only"
      ? null
      : {
          flightNo: fg.returnFlightNo || "TBA",
          dateLabel: formatDateShortLabel(fg.returnDate),
          routeLabel: `${arrival} → ${origin}`,
          depTime: fg.returnDepTime || "TBA",
          arrTime: fg.returnArrTime || "TBA",
          isDirect: fg.isDirect,
          arrivalAirport: arrival,
          arrivesNextDay: fg.returnArrivesNextDay,
        }

  const stayLegs: StudioStayLeg[] = [...row.stayLegs]
    .sort((a, b) => a.legOrder - b.legOrder)
    .map((leg) => ({
      legOrder: leg.legOrder,
      city: leg.city,
      hotelName: leg.hotelNameSnapshot,
      nights: leg.nights,
      distanceLabel: formatDistanceLabel(
        leg.distanceMetersSnapshot,
        leg.isShuttle
      ),
      isShuttle: leg.isShuttle,
      orSimilar: leg.propertyGuarantee === "or_similar_pool",
      stars: leg.starsSnapshot,
      mealPlanLabel: formatMealPlanLabel(row.hotelMealPlan),
      checkInDate: leg.checkInDate,
      checkOutDate: leg.checkOutDate,
    }))

  const baseSiteUrl = (options?.baseSiteUrl ?? "https://alramlahtravels.com").replace(
    /\/+$/,
    ""
  )

  return {
    optionId: row.id,
    cardNum: String(index + 1).padStart(2, "0"),
    refCode: row.optionCode || fg.batchCode,
    daysTitle,
    airlineName:
      fg.packageMode === "land_only"
        ? "LAND ONLY"
        : fg.airlineName || "Airline",
    routePill,
    baggageLabel:
      fg.packageMode === "land_only"
        ? "WITHOUT FLIGHTS"
        : fg.baggageLabel || "Standard Checked & Hand Carry",
    outboundLeg,
    returnLeg,
    packageMode: fg.packageMode,
    stayLegs,
    includesVisa: row.includesVisa,
    includesTransport: row.includesTransport,
    includesZiyarat: row.includesZiyarat,
    giftedInclusions: [...row.giftedInclusions],
    hotelMealPlan: row.hotelMealPlan,
    prices: {
      sharing: adjustRetailPrice(row.sharingPkr, markupDeltaPkr, activeDiscount),
      quint: adjustRetailPrice(row.quintPkr, markupDeltaPkr, activeDiscount),
      quad: adjustRetailPrice(row.quadPkr, markupDeltaPkr, activeDiscount),
      triple: adjustRetailPrice(row.triplePkr, markupDeltaPkr, activeDiscount),
      double: adjustRetailPrice(row.doublePkr, markupDeltaPkr, activeDiscount),
      cwb: adjustRetailPrice(row.cwbPkr, markupDeltaPkr, activeDiscount),
      infant: adjustRetailPrice(row.infantPkr, markupDeltaPkr, activeDiscount),
    },
    validUntilIso: options?.validUntilIso ?? null,
    qrTargetUrl: `${baseSiteUrl}/umrah/${encodeURIComponent(row.slug)}`,
    departureDateIso: fg.departureDate,
    isFlashDeal: isPromoActive,
    promoEndsAtIso: isPromoActive && row.promoEndsAt ? row.promoEndsAt.toISOString() : null,
  }
}

export function sortStudioPackageCards(
  cards: readonly StudioPackageCardInput[]
): StudioPackageCardInput[] {
  return [...cards]
    .sort((a, b) => {
      const aDate = a.departureDateIso || "9999-12-31"
      const bDate = b.departureDateIso || "9999-12-31"
      if (aDate !== bDate) return aDate.localeCompare(bDate)
      return a.refCode.localeCompare(b.refCode)
    })
    .map((card, idx) => ({
      ...card,
      cardNum: String(idx + 1).padStart(2, "0"),
    }))
}

export function mapRetailQuoteToPdfInput(
  quote: StudioRetailQuoteRow,
  options?: {
    readonly bankDetails?: StudioBankDetails | null
    readonly showBankIban?: boolean
    readonly validUntilIso?: string | null
    readonly baseSiteUrl?: string
  }
): StudioQuotationPdfInput {
  const sortedOpts = [...quote.options].sort(
    (a, b) => a.optionOrder - b.optionOrder
  )
  const cheapest =
    sortedOpts.length > 0
      ? Math.min(...sortedOpts.map((o) => o.totalRetailPkr))
      : 0

  const mappedOptions: StudioQuotationOption[] = sortedOpts.map((opt) => {
    const snap = parseQuoteOptionImmutableSnapshotJsonb(opt.immutableSnapshotJson)
    const roomMix = parseRoomMixJsonb(opt.roomMixJson)
    const flight = snap?.flight ?? null

    const getStr = (key: string): string | null => {
      if (!flight) return null
      const v = flight[key]
      return typeof v === "string" && v.trim() ? v.trim() : null
    }
    const getBool = (key: string): boolean => {
      if (!flight) return false
      return flight[key] === true
    }

    const arrivalAirport = getStr("arrivalAirportCode") ?? getStr("arrivalAirport")
    const gatewayCode = getStr("gatewayCode") ?? getStr("originCode")
    const isDirect = getBool("isDirect")
    const isDirectMed = isDirect && arrivalAirport?.toUpperCase() === "MED"

    const outboundLeg: StudioFlightLeg | null =
      getStr("outboundFlightNumber") || getStr("outboundDate")
        ? {
            flightNo: getStr("outboundFlightNumber") ?? "TBA",
            dateLabel: formatDateShortLabel(getStr("outboundDate")),
            routeLabel: `${gatewayCode ?? "LHE"} → ${arrivalAirport ?? "JED"}`,
            depTime: getStr("outboundTime") ?? "TBA",
            arrTime: getStr("outboundArrivalTime") ?? "TBA",
            isDirect,
            arrivalAirport,
            arrivesNextDay: getBool("outboundArrivesNextDay"),
          }
        : null

    const returnLeg: StudioFlightLeg | null =
      getStr("returnFlightNumber") || getStr("returnDate")
        ? {
            flightNo: getStr("returnFlightNumber") ?? "TBA",
            dateLabel: formatDateShortLabel(getStr("returnDate")),
            routeLabel: `${arrivalAirport ?? "JED"} → ${gatewayCode ?? "LHE"}`,
            depTime: getStr("returnTime") ?? "TBA",
            arrTime: getStr("returnArrivalTime") ?? "TBA",
            isDirect,
            arrivalAirport,
            arrivesNextDay: getBool("returnArrivesNextDay"),
          }
        : null

    const stayLegs = parseStayLegArrayFromSnapshot(snap?.stays ?? [])
    const roomMixLabels = roomMix.map((rm) => {
      const rooms = rm.roomCount ? `${rm.roomCount}x ` : ""
      return `${rooms}${rm.roomTier.toUpperCase()} (${rm.paxCount} pax)`
    })

    const transportLegs: StudioQuotationTransportLeg[] = []
    if (snap?.inclusions?.transport) {
      if (stayLegs.length >= 2) {
        transportLegs.push({
          stepLabel: "Sector 01",
          dateLabel: stayLegs[0]?.checkInDate
            ? formatDateShortLabel(stayLegs[0].checkInDate)
            : null,
          routeLabel: `${arrivalAirport ?? "JED"} Airport to ${stayLegs[0]?.city === "madinah" ? "Madinah" : "Makkah"} Hotel`,
          description: `Arrival transfer to ${stayLegs[0]?.hotelName ?? "your hotel"}.`,
        })
        transportLegs.push({
          stepLabel: "Sector 02",
          dateLabel: stayLegs[1]?.checkInDate
            ? formatDateShortLabel(stayLegs[1].checkInDate)
            : null,
          routeLabel: `${stayLegs[0]?.city === "madinah" ? "Madinah" : "Makkah"} to ${stayLegs[1]?.city === "madinah" ? "Madinah" : "Makkah"}`,
          description: `Intercity transfer between ${stayLegs[0]?.hotelName ?? "first hotel"} and ${stayLegs[1]?.hotelName ?? "second hotel"}.`,
        })
        const lastLeg = stayLegs[stayLegs.length - 1]
        transportLegs.push({
          stepLabel: "Sector 03",
          dateLabel: lastLeg?.checkOutDate
            ? formatDateShortLabel(lastLeg.checkOutDate)
            : null,
          routeLabel: `${lastLeg?.city === "madinah" ? "Madinah" : "Makkah"} Hotel to Departure Airport`,
          description: `Departure transfer to ${arrivalAirport ?? "JED"} Airport for your return flight.`,
        })
      } else {
        transportLegs.push({
          stepLabel: "Transfers",
          routeLabel: "Airport & Intercity Ground Transfers",
          description: "Complete ground transportation included across itinerary sectors.",
        })
      }
    }

    const earlyArrivalNote =
      snap?.checkInNotes?.trim() ||
      (snap?.earlyCheckInIncluded ? "Early check-in arranged and included in this option." : null)

    return {
      optionOrder: opt.optionOrder,
      label: opt.label,
      sourceKind: opt.sourceKind,
      totalRetailPkr: opt.totalRetailPkr,
      deltaFromCheapestPkr: Math.max(0, opt.totalRetailPkr - cheapest),
      isRecommended: opt.isRecommended,
      airlineName: getStr("airlineName") ?? getStr("airlineIata"),
      routeSummary: getStr("sector") ?? (gatewayCode && arrivalAirport ? `${gatewayCode} - ${arrivalAirport}` : null),
      baggageLabel: getStr("baggageAllowance") ?? getStr("baggageLabel"),
      isDirectMed,
      outboundLeg,
      returnLeg,
      stayLegs,
      roomMixLabels,
      earlyArrivalNote,
      lateCheckOutIncluded: snap?.lateCheckOutIncluded === true,
      includesVisa: snap?.inclusions?.visa === true,
      includesTransport: snap?.inclusions?.transport === true,
      includesZiyarat: snap?.inclusions?.ziyarat === true,
      giftedInclusions: snap?.inclusions?.giftedInclusions ?? [],
      hotelMealPlan: snap?.inclusions?.hotelMealPlan ?? "room_only",
      transportLegs,
    }
  })

  const firstOption = mappedOptions[0]
  const totalNights = firstOption
    ? firstOption.stayLegs.reduce((sum, l) => sum + l.nights, 0)
    : 0
  const baseSiteUrl = (options?.baseSiteUrl ?? "https://alramlahtravels.com").replace(
    /\/+$/,
    ""
  )

  // `OD-03`: never expose unverified IBANs
  const verifiedBankDetails =
    options?.showBankIban !== false &&
    options?.bankDetails &&
    options.bankDetails.ibanVerified === true &&
    options.bankDetails.iban.trim().length > 0
      ? { ...options.bankDetails, ibanVerified: true }
      : null

  const firstDate = firstOption?.outboundLeg?.dateLabel ?? null
  const lastDate = firstOption?.returnLeg?.dateLabel ?? null

  return {
    quoteId: quote.id,
    quoteCode: quote.quoteCode,
    title: quote.title,
    customerName: quote.customerName,
    adults: quote.adults,
    children: quote.children,
    childrenWithoutBed: quote.childrenWithoutBed,
    infants: quote.infants,
    travelDatesLabel:
      firstDate && lastDate ? `${firstDate} to ${lastDate}` : null,
    durationLabel: totalNights > 0 ? `${totalNights} Nights` : null,
    customerNotes: quote.customerNotes,
    options: mappedOptions,
    bankDetails: verifiedBankDetails,
    validUntilIso:
      options?.validUntilIso ??
      (quote.validUntil ? quote.validUntil.toISOString() : null),
    shareUrl: `${baseSiteUrl}/quote/${encodeURIComponent(quote.publicShareToken)}`,
  }
}

// ==========================================
// 4. SHARED INLINE SVG HELPERS
// ==========================================

const SVG_FONT_SANS = "Arial, 'Helvetica Neue', 'Liberation Sans', sans-serif"
const SVG_FONT_SERIF = "Georgia, 'Noto Serif', 'Times New Roman', serif"

function embedQrSvg(
  qrSvg: string | undefined,
  x: number,
  y: number,
  size: number
): string {
  if (!qrSvg || !qrSvg.trim()) {
    return `<g transform="translate(${x}, ${y})">
      <rect width="${size}" height="${size}" rx="6" fill="#FFFFFF" stroke="#C9A25B" stroke-width="1.5"/>
      <text x="${size / 2}" y="${size / 2 + 4}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="10" font-weight="700" fill="#0C2633">QR</text>
    </g>`
  }
  const stripped = qrSvg.replace(/<\?xml[\s\S]*?\?>/gi, "").trim()
  const injected = stripped.replace(
    /<svg\b([^>]*)>/i,
    (_full, attrs: string) => {
      const cleaned = attrs
        .replace(/\b(?:width|height|x|y)\s*=\s*["'][^"']*["']/gi, "")
        .trim()
      return `<svg x="${x}" y="${y}" width="${size}" height="${size}" ${cleaned}>`
    }
  )
  return injected
}

function renderBrandEmblemSvg(x: number, y: number, size: number): string {
  const s = size / 60
  return `<g transform="translate(${x}, ${y}) scale(${s.toFixed(4)})">
    <rect x="2" y="2" width="56" height="56" rx="12" fill="#143446" stroke="#C9A25B" stroke-width="2.2"/>
    <polygon points="30,10 47,20 47,42 30,50 13,42 13,20" fill="#0C2633" stroke="#E2C58A" stroke-width="1.6"/>
    <rect x="21" y="23" width="18" height="17" fill="#0C2633" stroke="#C9A25B" stroke-width="1.6"/>
    <line x1="21" y1="28" x2="39" y2="28" stroke="#E2C58A" stroke-width="2.2"/>
    <path d="M26 17 A5 5 0 1 1 34 17 A3.5 3.5 0 1 0 26 17 Z" fill="#E2C58A"/>
  </g>`
}

function renderLatticeSvgDefs(patternId: string, bgFill: string, stroke: string): string {
  return `<defs>
    <pattern id="${patternId}" width="120" height="120" patternUnits="userSpaceOnUse">
      <polygon points="0,-18 18,0 0,18 -18,0" fill="none" stroke="${stroke}" stroke-width="1.8"/>
      <polygon points="120,-18 138,0 120,18 102,0" fill="none" stroke="${stroke}" stroke-width="1.8"/>
      <polygon points="0,102 18,120 0,138 -18,120" fill="none" stroke="${stroke}" stroke-width="1.8"/>
      <polygon points="120,102 138,120 120,138 102,120" fill="none" stroke="${stroke}" stroke-width="1.8"/>
      <polygon points="60,42 78,60 60,78 42,60" fill="none" stroke="${stroke}" stroke-width="1.8"/>
      <polygon points="60,52 68,60 60,68 52,60" fill="none" stroke="${stroke}" stroke-width="1"/>
      <polygon points="46,42 50,46 46,50 42,46" fill="none" stroke="${stroke}" stroke-width="1"/>
      <polygon points="74,42 78,46 74,50 70,46" fill="none" stroke="${stroke}" stroke-width="1"/>
      <polygon points="46,70 50,74 46,78 42,74" fill="none" stroke="${stroke}" stroke-width="1"/>
      <polygon points="74,70 78,74 74,78 70,74" fill="none" stroke="${stroke}" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="${bgFill}"/>
  <rect width="100%" height="100%" fill="url(#${patternId})"/>`
}

function renderPlaneIconSvg(x: number, y: number, scale: number, fill: string): string {
  return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(3)})">
    <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" fill="${fill}"/>
  </g>`
}

function renderBrandEmblemHtml(size = 56): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${renderBrandEmblemSvg(0, 0, 60)}</svg>`
}

function getInlineLatticeHtmlSvg(w: number, h: number): string {
  return `<svg class="bg-svg" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${renderLatticeSvgDefs("islamic-lattice", "#FDFBF6", "#F0E7D4")}
    <rect x="16" y="16" width="${w - 32}" height="${h - 32}" fill="none" stroke="#C9A25B" stroke-width="2.2"/>
    <rect x="22" y="22" width="${w - 44}" height="${h - 44}" fill="none" stroke="#E3D8BF" stroke-width="1"/>
    <polygon points="16,8 24,16 16,24 8,16" fill="#C9A25B"/>
    <polygon points="${w - 16},8 ${w - 8},16 ${w - 16},24 ${w - 24},16" fill="#C9A25B"/>
    <polygon points="16,${h - 24} 24,${h - 16} 16,${h - 8} 8,${h - 16}" fill="#C9A25B"/>
    <polygon points="${w - 16},${h - 24} ${w - 8},${h - 16} ${w - 16},${h - 8} ${w - 24},${h - 16}" fill="#C9A25B"/>
  </svg>`
}

function renderAirlineBadgeSvg(
  airlineName: string,
  x: number,
  y: number,
  w: number,
  h: number
): string {
  const label = truncateText(airlineName.toUpperCase() || "AIRLINE", 16)
  return `<g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#FDFBF6" stroke="#C9A25B" stroke-width="2"/>
    <text x="${x + w / 2}" y="${y + h / 2 + 6}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="${label.length > 11 ? 15 : 19}" font-weight="800" fill="#0C2633" letter-spacing="1">${escapeHtml(label)}</text>
  </g>`
}

function findStartingPrice(
  prices: Partial<Record<StudioRoomColumn, number | null>>,
  columns: readonly StudioRoomColumn[]
): string {
  const candidates = columns
    .map((c) => prices[c])
    .filter((v): v is number => typeof v === "number" && v > 0)
  if (candidates.length > 0) {
    return formatPkrNumber(Math.min(...candidates))
  }
  const hasZero = columns.some((c) => prices[c] === 0)
  return hasZero ? "ON REQUEST" : "—"
}

function formatRoutePillHtml(routePill: string): string {
  return escapeHtml(routePill).replace(
    /\s*\|\s*/g,
    ` <span class="sep">|</span> `
  )
}

function getEffectiveRoomColumnsForCard(
  prices: Partial<Record<StudioRoomColumn, number | null>>,
  selectedRoomColumns: readonly StudioRoomColumn[]
): StudioRoomColumn[] {
  const normalized = normalizeSelectedColumns(selectedRoomColumns)
  const present = normalized.filter(
    (col) => prices[col] !== null && prices[col] !== undefined
  )
  return present.length > 0 ? present : normalized
}

// ==========================================
// 5. TEMPLATE 1 — SINGLE-PACKAGE SPOTLIGHT (`single_spotlight_4k`)
// ==========================================

export function renderSingleSpotlightSvg(
  input: StudioSingleSpotlightInput,
  brand: StudioBrandContact,
  qrSvg?: string
): string {
  const aspect = input.aspectRatio ?? "1080x1520"
  const { width: W, height: H } = STUDIO_ASPECT_DIMENSIONS[aspect]
  const card = input.card
  const padX = 44
  const innerW = W - padX * 2
  const validLabel = formatValidUntilLabel(input.validUntilIso ?? card.validUntilIso)
  const selectedCols = getEffectiveRoomColumnsForCard(
    card.prices,
    input.selectedRoomColumns
  )
  const inclusions = buildStudioInclusionsD20({
    includesVisa: card.includesVisa,
    includesTransport: card.includesTransport,
    includesZiyarat: card.includesZiyarat,
    giftedInclusions: card.giftedInclusions,
    hotelMealPlan: card.hotelMealPlan,
  })
  const startingPrice = findStartingPrice(card.prices, selectedCols)
  const stayLegs = [...card.stayLegs].sort((a, b) => a.legOrder - b.legOrder).slice(0, 3)

  const compact = H < 1450
  const topBarH = compact ? 84 : 92
  const heroH = compact ? 168 : 196
  const bannerH = compact ? 96 : 112
  const flightH = card.packageMode === "land_only" ? 104 : compact ? 174 : 196
  const hotelH = compact ? 178 : 204
  const incRows = inclusions.length > 4 ? 2 : 1
  const incH = inclusions.length === 0 ? 0 : incRows === 2 ? 126 : 82
  const priceH = compact ? 116 : 132
  const footerH = 112
  const contentSum =
    topBarH + heroH + bannerH + flightH + hotelH + incH + priceH + footerH
  const slotCount = inclusions.length === 0 ? 6 : 7
  const gapY = Math.max(14, Math.min(34, Math.floor((H - 64 - contentSum) / slotCount)))

  let cursorY = 32
  const parts: string[] = []

  // Background + double gold frame
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    renderLatticeSvgDefs("islamic-lattice", "#FDFBF6", "#F0E7D4"),
    `<rect x="16" y="16" width="${W - 32}" height="${H - 32}" fill="none" stroke="#C9A25B" stroke-width="2.2"/>`,
    `<rect x="22" y="22" width="${W - 44}" height="${H - 44}" fill="none" stroke="#E3D8BF" stroke-width="1"/>`,
    `<polygon points="16,8 24,16 16,24 8,16" fill="#C9A25B"/>`,
    `<polygon points="${W - 16},8 ${W - 8},16 ${W - 16},24 ${W - 24},16" fill="#C9A25B"/>`,
    `<polygon points="16,${H - 24} 24,${H - 16} 16,${H - 8} 8,${H - 16}" fill="#C9A25B"/>`,
    `<polygon points="${W - 16},${H - 24} ${W - 8},${H - 16} ${W - 16},${H - 8} ${W - 24},${H - 16}" fill="#C9A25B"/>`
  )

  // Top Brand Bar
  parts.push(
    `<rect x="${padX}" y="${cursorY}" width="${innerW}" height="${topBarH}" rx="14" fill="#0C2633" stroke="#C9A25B" stroke-width="2"/>`,
    renderBrandEmblemSvg(padX + 20, cursorY + Math.floor((topBarH - 58) / 2), 58),
    `<text x="${padX + 92}" y="${cursorY + Math.floor(topBarH / 2) - 2}" font-family="${SVG_FONT_SERIF}" font-size="24" font-weight="700" fill="#F5EFE1" letter-spacing="2.5">AL RAMLAH</text>`,
    `<text x="${padX + 92}" y="${cursorY + Math.floor(topBarH / 2) + 18}" font-family="${SVG_FONT_SANS}" font-size="11" font-weight="600" fill="#C9A25B" letter-spacing="5">TRAVELS</text>`,
    `<text x="${W / 2 + 12}" y="${cursorY + Math.floor(topBarH / 2) - 4}" text-anchor="middle" font-family="${SVG_FONT_SERIF}" font-style="italic" font-size="15" fill="#E2C58A">${escapeHtml(truncateText(brand.tagline ?? "Where Purpose Meets Excellence", 36))}</text>`,
    `<text x="${W / 2 + 12}" y="${cursorY + Math.floor(topBarH / 2) + 16}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="10" font-weight="600" fill="#F5EFE1" letter-spacing="1.6">HAJJ · UMRAH · FLIGHTS · HOTELS · TOURS</text>`,
    renderAirlineBadgeSvg(card.airlineName, W - padX - 204, cursorY + Math.floor((topBarH - 54) / 2), 184, 54)
  )
  cursorY += topBarH + gapY

  // Hero Spotlight Block
  const headline = input.customTitle?.trim() || "UMRAH PACKAGE"
  const badgeY = cursorY + 26
  const refBadgeText = `POST REF: ${truncateText(card.refCode, 20)}`
  parts.push(
    `<text x="${W / 2 - 190}" y="${badgeY + 6}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="32" font-weight="900" fill="#9A7433" letter-spacing="2">${escapeHtml(card.daysTitle)}</text>`,
    `<rect x="${W / 2 - 10}" y="${badgeY - 20}" width="268" height="34" rx="17" fill="#F5EFE1" stroke="#C9A25B" stroke-width="1.5"/>`,
    `<text x="${W / 2 + 124}" y="${badgeY + 2}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="12.5" font-weight="800" fill="#0C2633" letter-spacing="1.4">${escapeHtml(refBadgeText)}</text>`
  )
  if (validLabel) {
    parts.push(
      `<rect x="${W / 2 + 272}" y="${badgeY - 18}" width="196" height="30" rx="15" fill="#0C2633" stroke="#C9A25B" stroke-width="1.2"/>`,
      `<text x="${W / 2 + 370}" y="${badgeY + 2}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="11" font-weight="700" fill="#E2C58A" letter-spacing="1">VALID UNTIL ${escapeHtml(validLabel.toUpperCase())}</text>`
    )
  }
  parts.push(
    `<text x="${W / 2}" y="${cursorY + (compact ? 94 : 108)}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="${headline.length > 16 ? 48 : 60}" font-weight="900" fill="#0C2633" letter-spacing="2">${escapeHtml(truncateText(headline.toUpperCase(), 24))}</text>`,
    `<rect x="${W / 2 - 235}" y="${cursorY + (compact ? 114 : 132)}" width="470" height="46" rx="23" fill="#0C2633" stroke="#C9A25B" stroke-width="2"/>`,
    `<text x="${W / 2}" y="${cursorY + (compact ? 144 : 163)}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="22" font-weight="800" fill="#F5EFE1" letter-spacing="2.5">${escapeHtml(truncateText(card.routePill, 30))}</text>`
  )
  cursorY += heroH + gapY

  // Starting Price Gold Banner
  parts.push(
    `<rect x="${padX}" y="${cursorY}" width="${innerW}" height="${bannerH}" rx="16" fill="#0C2633" stroke="#C9A25B" stroke-width="2.5"/>`,
    `<rect x="${padX + 28}" y="${cursorY + Math.floor((bannerH - 58) / 2)}" width="58" height="58" rx="14" fill="#FDFBF6" stroke="#C9A25B" stroke-width="2"/>`,
    `<text x="${padX + 57}" y="${cursorY + Math.floor(bannerH / 2) + 10}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="27" font-weight="900" fill="#0C2633">${escapeHtml(card.cardNum)}</text>`,
    `<text x="${padX + 104}" y="${cursorY + Math.floor(bannerH / 2) - 8}" font-family="${SVG_FONT_SANS}" font-size="12.5" font-weight="800" fill="#E2C58A" letter-spacing="2.2">${card.isFlashDeal ? "LIMITED FLASH OFFER" : "FEATURED SPOTLIGHT PACKAGE"}</text>`,
    `<text x="${padX + 104}" y="${cursorY + Math.floor(bannerH / 2) + 20}" font-family="${SVG_FONT_SERIF}" font-size="23" font-weight="700" fill="#FFFFFF">${card.packageMode === "land_only" ? "Curated Hotels &amp; Ground Package" : "Flights, Hotels &amp; Selected Services"}</text>`,
    `<text x="${W - padX - 28}" y="${cursorY + Math.floor(bannerH / 2) - 16}" text-anchor="end" font-family="${SVG_FONT_SANS}" font-size="11.5" font-weight="800" fill="#E2C58A" letter-spacing="1.8">STARTING FROM</text>`,
    `<text x="${W - padX - 28}" y="${cursorY + Math.floor(bannerH / 2) + 24}" text-anchor="end" font-family="${SVG_FONT_SANS}" font-size="${startingPrice === "ON REQUEST" ? 28 : 40}" font-weight="900" fill="#FFFFFF"><tspan font-size="19" fill="#C9A25B" dx="-4">PKR </tspan>${escapeHtml(startingPrice)}</text>`
  )
  cursorY += bannerH + gapY

  // Flight Schedule Card
  parts.push(
    `<rect x="${padX}" y="${cursorY}" width="${innerW}" height="${flightH}" rx="16" fill="#FFFFFF" stroke="#DFD2B5" stroke-width="2"/>`,
    `<rect x="${padX + 24}" y="${cursorY + 18}" width="36" height="36" rx="9" fill="#0C2633" stroke="#C9A25B" stroke-width="1.5"/>`,
    renderPlaneIconSvg(padX + 31, cursorY + 25, 0.92, "#E2C58A"),
    `<text x="${padX + 74}" y="${cursorY + 42}" font-family="${SVG_FONT_SANS}" font-size="17" font-weight="900" fill="#0C2633" letter-spacing="1.3">${card.packageMode === "land_only" ? "LAND-ONLY PACKAGE (NO FLIGHTS)" : "CONFIRMED RETURN FLIGHT SCHEDULE"}</text>`,
    `<rect x="${W - padX - 310}" y="${cursorY + 21}" width="286" height="30" rx="8" fill="#F5EFE1" stroke="#C9A25B" stroke-width="1.4"/>`,
    `<text x="${W - padX - 167}" y="${cursorY + 41}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="11" font-weight="800" fill="#0C2633" letter-spacing="0.8">${escapeHtml(truncateText(card.baggageLabel.toUpperCase(), 38))}</text>`,
    `<line x1="${padX + 24}" y1="${cursorY + 66}" x2="${W - padX - 24}" y2="${cursorY + 66}" stroke="#EAE0C8" stroke-width="1.5"/>`
  )

  if (card.packageMode !== "land_only") {
    const flightLegs: Array<{ tag: string; leg: StudioFlightLeg | null }> = [
      { tag: "OUTBOUND", leg: card.outboundLeg },
      { tag: "RETURN", leg: card.returnLeg },
    ]
    flightLegs.forEach(({ tag, leg }, idx) => {
      const ly = cursorY + 78 + idx * (compact ? 46 : 54)
      const lh = compact ? 40 : 46
      parts.push(
        `<rect x="${padX + 24}" y="${ly}" width="${innerW - 48}" height="${lh}" rx="10" fill="#FDFBF6" stroke="#EAE0C8" stroke-width="1.4"/>`,
        `<rect x="${padX + 36}" y="${ly + Math.floor((lh - 24) / 2)}" width="94" height="24" rx="5" fill="#0C2633"/>`,
        `<text x="${padX + 83}" y="${ly + Math.floor(lh / 2) + 4}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="11" font-weight="800" fill="#E2C58A" letter-spacing="1">${tag}</text>`,
        `<text x="${padX + 150}" y="${ly + Math.floor(lh / 2) + 6}" font-family="${SVG_FONT_SANS}" font-size="18" font-weight="900" fill="#0C2633">${escapeHtml(leg?.flightNo ?? "TBA")}</text>`,
        `<text x="${padX + 275}" y="${ly + Math.floor(lh / 2) + 6}" font-family="${SVG_FONT_SANS}" font-size="16" font-weight="800" fill="#9A7433">${escapeHtml(leg?.dateLabel ?? "TBA")}</text>`,
        `<text x="${padX + 410}" y="${ly + Math.floor(lh / 2) + 6}" font-family="${SVG_FONT_SANS}" font-size="18" font-weight="900" fill="#14232E">${escapeHtml(leg?.routeLabel ?? "TBA")}</text>`,
        `<text x="${W - padX - 180}" y="${ly + Math.floor(lh / 2) + 6}" text-anchor="end" font-family="${SVG_FONT_SANS}" font-size="16" font-weight="800" fill="#14232E">DEP ${escapeHtml(leg?.depTime ?? "TBA")}</text>`,
        `<text x="${W - padX - 42}" y="${ly + Math.floor(lh / 2) + 6}" text-anchor="end" font-family="${SVG_FONT_SANS}" font-size="16" font-weight="800" fill="#14232E">ARR ${escapeHtml(leg?.arrTime ?? "TBA")}${leg?.arrivesNextDay ? " +1" : ""}</text>`
      )
    })
  } else {
    parts.push(
      `<text x="${W / 2}" y="${cursorY + 89}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="15" font-weight="700" fill="#5E6B73">Pilgrims arrange own airfare — hotel stays &amp; selected ground services included.</text>`
    )
  }
  cursorY += flightH + gapY

  // 1, 2, or 3-Leg Hotels Grid (`MAK -> MED -> MAK` supported cleanly)
  const legCount = Math.max(1, stayLegs.length)
  const hotelGap = legCount === 3 ? 16 : 20
  const hotelCardW = Math.floor((innerW - hotelGap * (legCount - 1)) / legCount)
  if (stayLegs.length > 0) {
    stayLegs.forEach((leg, idx) => {
      const hx = padX + idx * (hotelCardW + hotelGap)
      const cityLabel = leg.city === "madinah" ? "MADINAH HOTEL" : "MAKKAH HOTEL"
      const distText =
        leg.distanceLabel ?? (leg.isShuttle ? "SHUTTLE SERVICE" : "CENTRAL ACCESS")
      const nameStr = `${leg.hotelName}${leg.orSimilar ? " OR SIMILAR" : ""}`
      const maxChars = legCount === 3 ? 20 : 28
      parts.push(
        `<rect x="${hx}" y="${cursorY}" width="${hotelCardW}" height="${hotelH}" rx="16" fill="#FFFFFF" stroke="#DFD2B5" stroke-width="2"/>`,
        `<path d="M ${hx + 16} ${cursorY} H ${hx + hotelCardW - 16} Q ${hx + hotelCardW} ${cursorY} ${hx + hotelCardW} ${cursorY + 16} V ${cursorY + 52} H ${hx} V ${cursorY + 16} Q ${hx} ${cursorY} ${hx + 16} ${cursorY} Z" fill="#0C2633"/>`,
        `<line x1="${hx}" y1="${cursorY + 52}" x2="${hx + hotelCardW}" y2="${cursorY + 52}" stroke="#C9A25B" stroke-width="2"/>`,
        `<text x="${hx + 20}" y="${cursorY + 32}" font-family="${SVG_FONT_SANS}" font-size="${legCount === 3 ? 14 : 16}" font-weight="900" fill="#E2C58A" letter-spacing="1.4">${cityLabel}</text>`,
        `<rect x="${hx + hotelCardW - (legCount === 3 ? 98 : 114)}" y="${cursorY + 12}" width="${legCount === 3 ? 82 : 98}" height="28" rx="14" fill="#C9A25B"/>`,
        `<text x="${hx + hotelCardW - (legCount === 3 ? 57 : 65)}" y="${cursorY + 31}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="${legCount === 3 ? 11.5 : 13}" font-weight="900" fill="#0C2633">${String(leg.nights).padStart(2, "0")} NTS</text>`,
        `<text x="${hx + 20}" y="${cursorY + 98}" font-family="${SVG_FONT_SANS}" font-size="${legCount === 3 ? 19 : 23}" font-weight="900" fill="#0C2633">${escapeHtml(truncateText(nameStr.toUpperCase(), maxChars))}</text>`,
        leg.stars
          ? `<text x="${hx + 20}" y="${cursorY + 122}" font-family="${SVG_FONT_SANS}" font-size="13" font-weight="800" fill="#9A7433">${leg.stars} STAR${leg.orSimilar ? " · OR SIMILAR POOL" : " · CONFIRMED"}</text>`
          : "",
        `<rect x="${hx + 20}" y="${cursorY + hotelH - 52}" width="${Math.min(hotelCardW - 40, Math.max(150, distText.length * 9 + 28))}" height="32" rx="8" fill="#F5EFE1" stroke="#DFD2B5" stroke-width="1.4"/>`,
        `<text x="${hx + 34}" y="${cursorY + hotelH - 31}" font-family="${SVG_FONT_SANS}" font-size="12.5" font-weight="800" fill="#9A7433">${escapeHtml(truncateText(distText.toUpperCase(), 26))}</text>`
      )
    })
  } else {
    parts.push(
      `<rect x="${padX}" y="${cursorY}" width="${innerW}" height="${hotelH}" rx="16" fill="#FFFFFF" stroke="#DFD2B5" stroke-width="2"/>`,
      `<text x="${W / 2}" y="${cursorY + hotelH / 2 + 6}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="20" font-weight="800" fill="#5E6B73">Accommodation details confirmed at booking</text>`
    )
  }
  cursorY += hotelH + gapY

  // `D-20` Inclusions Strip
  if (inclusions.length > 0) {
    parts.push(
      `<rect x="${padX}" y="${cursorY}" width="${innerW}" height="${incH}" rx="14" fill="#FFFFFF" stroke="#DFD2B5" stroke-width="2"/>`
    )
    const perRow = Math.min(4, inclusions.length)
    const cellGap = 12
    const cellW = Math.floor((innerW - 36 - cellGap * (perRow - 1)) / perRow)
    inclusions.slice(0, 8).forEach((inc, idx) => {
      const rowIdx = Math.floor(idx / 4)
      const colIdx = idx % 4
      const ix = padX + 18 + colIdx * (cellW + cellGap)
      const iy = cursorY + 18 + rowIdx * 48
      parts.push(
        `<rect x="${ix}" y="${iy}" width="${cellW}" height="44" rx="9" fill="#FDFBF6" stroke="#EAE0C8" stroke-width="1.4"/>`,
        `<polygon points="${ix + 16},${iy + 22} ${ix + 21},${iy + 17} ${ix + 26},${iy + 22} ${ix + 21},${iy + 27}" fill="#C9A25B"/>`,
        `<text x="${ix + 34}" y="${iy + 26}" font-family="${SVG_FONT_SANS}" font-size="${perRow >= 4 ? 11.5 : 13}" font-weight="800" fill="#0C2633">${escapeHtml(truncateText(inc, perRow >= 4 ? 26 : 34))}</text>`
      )
    })
    cursorY += incH + gapY
  }

  // Dynamic KPT Selective Room Price Matrix Bar
  parts.push(
    `<rect x="${padX}" y="${cursorY}" width="${innerW}" height="${priceH}" rx="16" fill="#0C2633" stroke="#C9A25B" stroke-width="2.5"/>`
  )
  const colW = innerW / selectedCols.length
  const valFontSize =
    selectedCols.length >= 6 ? 21 : selectedCols.length === 5 ? 25 : selectedCols.length === 4 ? 32 : 38
  selectedCols.forEach((col, idx) => {
    const cx = padX + idx * colW
    const meta = STUDIO_ROOM_COLUMN_META[col]
    const formatted = formatPkrNumber(card.prices[col])
    if (idx > 0) {
      parts.push(
        `<line x1="${cx}" y1="${cursorY + 20}" x2="${cx}" y2="${cursorY + priceH - 20}" stroke="#C9A25B" stroke-opacity="0.4" stroke-width="1.5"/>`
      )
    }
    parts.push(
      `<text x="${cx + colW / 2}" y="${cursorY + 34}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="${selectedCols.length >= 6 ? 12 : 14}" font-weight="800" fill="#E2C58A" letter-spacing="1.6">${meta.label}</text>`,
      `<text x="${cx + colW / 2}" y="${cursorY + 54}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="10.5" font-weight="600" fill="#C9A25B" letter-spacing="0.8">${meta.sublabel.toUpperCase()}</text>`,
      `<text x="${cx + colW / 2}" y="${cursorY + (compact ? 92 : 102)}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="${formatted === "ON REQUEST" ? Math.min(valFontSize, 16) : valFontSize}" font-weight="900" fill="#FFFFFF">${escapeHtml(formatted)}</text>`
    )
  })
  cursorY += priceH + gapY

  // Footer Bar with Inline QR Code & Lahore HQ Contact
  const qrSize = 78
  parts.push(
    `<rect x="${padX}" y="${cursorY}" width="${innerW}" height="${footerH}" rx="12" fill="#0C2633" stroke="#C9A25B" stroke-width="2"/>`,
    `<text x="${padX + 26}" y="${cursorY + 34}" font-family="${SVG_FONT_SANS}" font-size="10" font-weight="700" fill="#C9A25B" letter-spacing="1.5">CALL / WHATSAPP</text>`,
    `<text x="${padX + 26}" y="${cursorY + 56}" font-family="${SVG_FONT_SANS}" font-size="15" font-weight="800" fill="#FFFFFF">${escapeHtml(brand.phoneDisplay)}</text>`,
    `<text x="${padX + 26}" y="${cursorY + 78}" font-family="${SVG_FONT_SANS}" font-size="10" font-weight="700" fill="#C9A25B" letter-spacing="1.4">WEBSITE</text>`,
    `<text x="${padX + 26}" y="${cursorY + 96}" font-family="${SVG_FONT_SANS}" font-size="13.5" font-weight="700" fill="#E2C58A">${escapeHtml(brand.website)}</text>`,
    `<text x="${padX + 350}" y="${cursorY + 34}" font-family="${SVG_FONT_SANS}" font-size="10" font-weight="700" fill="#C9A25B" letter-spacing="1.5">LAHORE CANTT HQ</text>`,
    `<text x="${padX + 350}" y="${cursorY + 56}" font-family="${SVG_FONT_SANS}" font-size="13" font-weight="700" fill="#FFFFFF">${escapeHtml(truncateText(brand.address, 52))}</text>`,
    `<text x="${padX + 350}" y="${cursorY + 84}" font-family="${SVG_FONT_SANS}" font-size="11" font-weight="700" fill="#E2C58A">SCAN QR · ${escapeHtml(truncateText(card.refCode, 20))}</text>`,
    `<rect x="${W - padX - qrSize - 20}" y="${cursorY + 12}" width="${qrSize + 8}" height="${qrSize + 8}" rx="8" fill="#FFFFFF" stroke="#C9A25B" stroke-width="1.4"/>`,
    embedQrSvg(qrSvg, W - padX - qrSize - 16, cursorY + 16, qrSize),
    `</svg>`
  )

  return parts.join("\n")
}

export function renderSingleSpotlightHtml(
  input: StudioSingleSpotlightInput,
  brand: StudioBrandContact,
  qrSvg?: string
): string {
  const aspect = input.aspectRatio ?? "1080x1520"
  const { width: W, height: H } = STUDIO_ASPECT_DIMENSIONS[aspect]
  const card = input.card
  const validLabel = formatValidUntilLabel(input.validUntilIso ?? card.validUntilIso)
  const selectedCols = getEffectiveRoomColumnsForCard(
    card.prices,
    input.selectedRoomColumns
  )
  const inclusions = buildStudioInclusionsD20({
    includesVisa: card.includesVisa,
    includesTransport: card.includesTransport,
    includesZiyarat: card.includesZiyarat,
    giftedInclusions: card.giftedInclusions,
    hotelMealPlan: card.hotelMealPlan,
  })
  const startingPrice = findStartingPrice(card.prices, selectedCols)
  const stayLegs = [...card.stayLegs].sort((a, b) => a.legOrder - b.legOrder).slice(0, 3)
  const headline = input.customTitle?.trim() || "UMRAH PACKAGE"

  const hotelsGridCols =
    stayLegs.length === 3 ? "repeat(3, 1fr)" : stayLegs.length === 1 ? "1fr" : "1fr 1fr"
  const hotelsHtml = stayLegs
    .map((leg) => {
      const cityLabel = leg.city === "madinah" ? "Madinah Hotel" : "Makkah Hotel"
      const distText = leg.distanceLabel ?? (leg.isShuttle ? "SHUTTLE SERVICE" : "CENTRAL ACCESS")
      const starsHtml = leg.stars
        ? `<div class="hc-stars">${escapeHtml(`${leg.stars} Star${leg.orSimilar ? " · Or Similar" : " · Confirmed"}`)}</div>`
        : ""
      return `<div class="hotel-card">
        <div class="hc-top">
          <span class="hc-city">${escapeHtml(cityLabel)}</span>
          <span class="hc-nights">${escapeHtml(String(leg.nights).padStart(2, "0"))} NIGHTS</span>
        </div>
        <div class="hc-body">
          <div class="hc-name">${escapeHtml(leg.hotelName)}${leg.orSimilar ? " <small>OR SIMILAR</small>" : ""}</div>
          ${starsHtml}
          <div class="hc-dist">${escapeHtml(distText)}</div>
        </div>
      </div>`
    })
    .join("")

  const inclusionsHtml =
    inclusions.length > 0
      ? `<div class="inc-card"><div class="inc-grid" style="grid-template-columns: repeat(${Math.min(4, inclusions.length)}, 1fr);">${inclusions
          .map(
            (inc) =>
              `<div class="inc-pill"><span class="inc-check">◆</span><span>${escapeHtml(inc)}</span></div>`
          )
          .join("")}</div></div>`
      : ""

  const priceColsHtml = selectedCols
    .map((col) => {
      const meta = STUDIO_ROOM_COLUMN_META[col]
      const formatted = formatPkrNumber(card.prices[col])
      return `<div class="pm-col">
        <div class="pm-lbl">${escapeHtml(meta.label)}</div>
        <div class="pm-sub">${escapeHtml(meta.sublabel)}</div>
        <div class="pm-val${formatted === "ON REQUEST" ? " pm-val-sm" : ""}">${escapeHtml(formatted)}</div>
      </div>`
    })
    .join("")

  const flightRowsHtml =
    card.packageMode === "land_only"
      ? `<div class="flight-empty">Land-only arrangement — airfare excluded; hotel stays and selected ground services included.</div>`
      : [
          { tag: "Outbound", leg: card.outboundLeg },
          { tag: "Return", leg: card.returnLeg },
        ]
          .map(
            ({ tag, leg }) => `<div class="flight-leg">
              <span class="leg-tag">${tag}</span>
              <span class="leg-fl">${escapeHtml(leg?.flightNo ?? "TBA")}</span>
              <span class="leg-dt">${escapeHtml(leg?.dateLabel ?? "TBA")}</span>
              <span class="leg-rt">${escapeHtml(leg?.routeLabel ?? "TBA")}</span>
              <div class="leg-tm"><span>Departure</span>${escapeHtml(leg?.depTime ?? "TBA")}</div>
              <div class="leg-tm"><span>Arrival</span>${escapeHtml(leg?.arrTime ?? "TBA")}${leg?.arrivesNextDay ? " +1" : ""}</div>
            </div>`
          )
          .join("")

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Al Ramlah Travels — ${escapeHtml(card.refCode)}</title>
  <style>
    @page { size: ${W}px ${H}px; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
    html, body { width: ${W}px; height: ${H}px; overflow: hidden; font-family: Arial, 'Helvetica Neue', sans-serif; background: #FDFBF6; color: #14232E; }
    .poster { position: relative; width: ${W}px; height: ${H}px; padding: 36px 44px; display: flex; flex-direction: column; justify-content: space-between; background: #FDFBF6; }
    .bg-svg { position: absolute; inset: 0; width: ${W}px; height: ${H}px; z-index: 0; pointer-events: none; }
    .poster > :not(.bg-svg) { position: relative; z-index: 1; }
    .top-bar { display: flex; justify-content: space-between; align-items: center; background: #0C2633; border: 2px solid #C9A25B; border-radius: 14px; padding: 14px 24px; }
    .brand-left { display: flex; align-items: center; gap: 14px; }
    .brand-name { font-family: Georgia, serif; font-size: 24px; font-weight: 700; letter-spacing: 2.5px; color: #F5EFE1; line-height: 1.1; }
    .brand-sub { font-size: 10.5px; letter-spacing: 5.5px; color: #C9A25B; margin-top: 3px; font-weight: 600; }
    .brand-center { text-align: center; }
    .tagline-main { font-family: Georgia, serif; font-style: italic; font-size: 15px; color: #E2C58A; }
    .tagline-services { font-size: 10px; letter-spacing: 1.8px; color: #F5EFE1; text-transform: uppercase; margin-top: 4px; }
    .airline-badge { background: #FDFBF6; border: 2px solid #C9A25B; border-radius: 10px; padding: 8px 18px; min-width: 175px; text-align: center; font-size: 18px; font-weight: 800; color: #0C2633; letter-spacing: 1px; }
    .hero-block { text-align: center; }
    .meta-row { display: flex; justify-content: center; align-items: center; gap: 12px; margin-bottom: 6px; flex-wrap: wrap; }
    .days-title { font-size: 34px; font-weight: 900; color: #9A7433; letter-spacing: 3px; }
    .ref-badge { background: #F5EFE1; border: 1.5px solid #C9A25B; color: #0C2633; font-size: 12.5px; font-weight: 800; letter-spacing: 1.6px; padding: 5px 15px; border-radius: 999px; }
    .valid-badge { background: #0C2633; border: 1.5px solid #C9A25B; color: #E2C58A; font-size: 11px; font-weight: 700; letter-spacing: 1.2px; padding: 5px 14px; border-radius: 999px; text-transform: uppercase; }
    .main-title { font-size: 60px; font-weight: 900; color: #0C2633; letter-spacing: 2.5px; line-height: 1.04; margin: 4px 0 12px; }
    .route-pill { display: inline-block; background: #0C2633; color: #F5EFE1; border: 2px solid #C9A25B; padding: 8px 34px; border-radius: 999px; font-size: 22px; font-weight: 800; letter-spacing: 2.8px; }
    .route-pill .sep { color: #C9A25B; margin: 0 8px; }
    .starting-banner { background: #0C2633; border: 2.5px solid #C9A25B; border-radius: 16px; padding: 16px 30px; display: flex; justify-content: space-between; align-items: center; }
    .sb-left { display: flex; align-items: center; gap: 16px; }
    .pkg-num-circle { width: 58px; height: 58px; border-radius: 14px; background: #FDFBF6; border: 2px solid #C9A25B; color: #0C2633; font-size: 26px; font-weight: 900; display: flex; align-items: center; justify-content: center; }
    .sb-eyebrow { font-size: 12px; font-weight: 800; letter-spacing: 2.2px; color: #E2C58A; text-transform: uppercase; display: block; }
    .sb-headline { font-family: Georgia, serif; font-size: 24px; font-weight: 700; color: #FFFFFF; margin-top: 2px; display: block; }
    .sb-right { text-align: right; }
    .sb-price-lbl { font-size: 11px; font-weight: 800; letter-spacing: 1.8px; color: #E2C58A; text-transform: uppercase; }
    .sb-price-val { font-size: 42px; font-weight: 900; color: #FFFFFF; font-variant-numeric: tabular-nums; line-height: 1.06; }
    .sb-price-val small { font-size: 19px; color: #C9A25B; font-weight: 800; margin-right: 6px; }
    .section-card { background: #FFFFFF; border: 2px solid #DFD2B5; border-radius: 16px; padding: 18px 24px; }
    .sec-header { display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; border-bottom: 1.5px solid #EAE0C8; margin-bottom: 12px; }
    .sec-title { font-size: 17px; font-weight: 900; color: #0C2633; letter-spacing: 1.4px; text-transform: uppercase; }
    .baggage-pill { background: #F5EFE1; border: 1.5px solid #C9A25B; color: #0C2633; font-size: 11.5px; font-weight: 800; padding: 5px 14px; border-radius: 8px; }
    .flight-rows { display: flex; flex-direction: column; gap: 10px; }
    .flight-leg { display: grid; grid-template-columns: 120px 115px 120px 1fr 120px 120px; align-items: center; background: #FDFBF6; border: 1.5px solid #EAE0C8; border-radius: 12px; padding: 11px 16px; font-variant-numeric: tabular-nums; }
    .leg-tag { background: #0C2633; color: #E2C58A; font-size: 11px; font-weight: 800; padding: 5px 10px; border-radius: 6px; width: fit-content; text-transform: uppercase; }
    .leg-fl { font-size: 19px; font-weight: 900; color: #0C2633; }
    .leg-dt { font-size: 16.5px; font-weight: 800; color: #9A7433; }
    .leg-rt { font-size: 18px; font-weight: 900; color: #14232E; }
    .leg-tm { font-size: 16px; font-weight: 800; color: #14232E; text-align: right; }
    .leg-tm span { display: block; font-size: 9.5px; font-weight: 700; color: #5E6B73; text-transform: uppercase; }
    .flight-empty { padding: 18px; text-align: center; font-size: 15px; font-weight: 700; color: #5E6B73; background: #FDFBF6; border-radius: 10px; }
    .hotels-grid { display: grid; grid-template-columns: ${hotelsGridCols}; gap: 18px; }
    .hotel-card { background: #FFFFFF; border: 2px solid #DFD2B5; border-radius: 16px; overflow: hidden; }
    .hc-top { background: #0C2633; border-bottom: 2px solid #C9A25B; padding: 12px 18px; display: flex; justify-content: space-between; align-items: center; }
    .hc-city { font-size: 15.5px; font-weight: 900; color: #E2C58A; letter-spacing: 1.6px; text-transform: uppercase; }
    .hc-nights { background: #C9A25B; color: #0C2633; font-size: 13px; font-weight: 900; padding: 4px 12px; border-radius: 999px; }
    .hc-body { padding: 18px; display: flex; flex-direction: column; gap: 10px; }
    .hc-name { font-size: ${stayLegs.length === 3 ? "19px" : "23px"}; font-weight: 900; color: #0C2633; line-height: 1.2; text-transform: uppercase; }
    .hc-name small { font-size: 12px; font-weight: 700; color: #5E6B73; }
    .hc-stars { font-size: 12.5px; font-weight: 800; color: #9A7433; text-transform: uppercase; }
    .hc-dist { display: inline-flex; background: #F5EFE1; border: 1.5px solid #DFD2B5; color: #9A7433; font-size: 12.5px; font-weight: 800; padding: 6px 12px; border-radius: 8px; width: fit-content; text-transform: uppercase; }
    .inc-card { background: #FFFFFF; border: 2px solid #DFD2B5; border-radius: 14px; padding: 14px 20px; }
    .inc-grid { display: grid; gap: 12px; }
    .inc-pill { background: #FDFBF6; border: 1.5px solid #EAE0C8; border-radius: 10px; padding: 10px 12px; display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 800; color: #0C2633; }
    .inc-check { color: #C9A25B; font-size: 14px; }
    .price-matrix { background: #0C2633; border: 2.5px solid #C9A25B; border-radius: 16px; padding: 16px 14px; display: grid; grid-template-columns: repeat(${selectedCols.length}, 1fr); }
    .pm-col { text-align: center; border-right: 1.5px solid rgba(201, 162, 91, 0.4); padding: 4px 8px; }
    .pm-col:last-child { border-right: none; }
    .pm-lbl { font-size: 13px; font-weight: 800; color: #E2C58A; letter-spacing: 1.8px; text-transform: uppercase; }
    .pm-sub { font-size: 10px; font-weight: 600; color: #C9A25B; margin: 3px 0 5px; text-transform: uppercase; }
    .pm-val { font-size: ${selectedCols.length >= 6 ? "21px" : selectedCols.length === 5 ? "25px" : "32px"}; font-weight: 900; color: #FFFFFF; font-variant-numeric: tabular-nums; }
    .pm-val-sm { font-size: 15px; }
    .footer-bar { background: #0C2633; border: 2px solid #C9A25B; border-radius: 12px; padding: 14px 22px; display: flex; justify-content: space-between; align-items: center; gap: 16px; color: #F5EFE1; }
    .f-item { display: flex; flex-direction: column; gap: 2px; }
    .f-label { font-size: 9.5px; font-weight: 700; letter-spacing: 1.4px; text-transform: uppercase; color: #C9A25B; }
    .f-val { font-size: 13px; font-weight: 700; color: #FFFFFF; }
    .qr-wrap { background: #FFFFFF; border: 1.5px solid #C9A25B; border-radius: 8px; padding: 4px; width: 80px; height: 80px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .qr-wrap svg { width: 70px; height: 70px; display: block; }
  </style>
</head>
<body>
  <div class="poster">
    ${getInlineLatticeHtmlSvg(W, H)}
    <div class="top-bar">
      <div class="brand-left">
        ${renderBrandEmblemHtml(58)}
        <div>
          <div class="brand-name">AL RAMLAH</div>
          <div class="brand-sub">TRAVELS</div>
        </div>
      </div>
      <div class="brand-center">
        <div class="tagline-main">${escapeHtml(brand.tagline ?? "Where Purpose Meets Excellence")}</div>
        <div class="tagline-services">Hajj · Umrah · Flights · Hotels · Tours</div>
      </div>
      <div class="airline-badge">${escapeHtml(card.airlineName.toUpperCase())}</div>
    </div>

    <div class="hero-block">
      <div class="meta-row">
        <span class="days-title">${escapeHtml(card.daysTitle)}</span>
        <span class="ref-badge">POST REF: ${escapeHtml(card.refCode)}</span>
        ${validLabel ? `<span class="valid-badge">Valid Until ${escapeHtml(validLabel)}</span>` : ""}
      </div>
      <div class="main-title">${escapeHtml(headline)}</div>
      <div class="route-pill">${formatRoutePillHtml(card.routePill)}</div>
    </div>

    <div class="starting-banner">
      <div class="sb-left">
        <div class="pkg-num-circle">${escapeHtml(card.cardNum)}</div>
        <div>
          <span class="sb-eyebrow">${card.isFlashDeal ? "Limited Flash Offer" : "Featured Spotlight Package"}</span>
          <span class="sb-headline">${card.packageMode === "land_only" ? "Curated Hotels &amp; Selected Services" : "Confirmed Flights, Hotels &amp; Selected Services"}</span>
        </div>
      </div>
      <div class="sb-right">
        <div class="sb-price-lbl">Starting From</div>
        <div class="sb-price-val"><small>PKR</small>${escapeHtml(startingPrice)}</div>
      </div>
    </div>

    <div class="section-card">
      <div class="sec-header">
        <div class="sec-title">${card.packageMode === "land_only" ? "Land-Only Arrangement" : "Confirmed Return Flight Schedule"}</div>
        <div class="baggage-pill">${escapeHtml(card.baggageLabel)}</div>
      </div>
      <div class="flight-rows">${flightRowsHtml}</div>
    </div>

    <div class="hotels-grid">${hotelsHtml}</div>

    ${inclusionsHtml}

    <div class="price-matrix">${priceColsHtml}</div>

    <div class="footer-bar">
      <div class="f-item">
        <span class="f-label">Call / WhatsApp</span>
        <span class="f-val">${escapeHtml(brand.phoneDisplay)}</span>
        <span class="f-label" style="margin-top:4px;">Website</span>
        <span class="f-val">${escapeHtml(brand.website)}</span>
      </div>
      <div class="f-item" style="flex:1;padding:0 12px;">
        <span class="f-label">Office Address</span>
        <span class="f-val">${escapeHtml(brand.address)}</span>
        <span class="f-label" style="margin-top:4px;">Scan QR · Ref ${escapeHtml(card.refCode)}</span>
      </div>
      <div class="qr-wrap">${qrSvg ?? ""}</div>
    </div>
  </div>
</body>
</html>`
}

// ==========================================
// 6. TEMPLATE 2 — MULTI-PACKAGE RATE SHEET (`multi_package_sheet`)
// ==========================================

export function renderMultiPackageSheetSvg(
  input: StudioMultiPackageSheetInput,
  brand: StudioBrandContact,
  qrSvg?: string
): string {
  const aspect = input.aspectRatio ?? "1080x1520"
  const { width: W, height: H } = STUDIO_ASPECT_DIMENSIONS[aspect]
  const sortedCards = sortStudioPackageCards(input.cards).slice(0, 10)
  const dense = input.isDense ?? sortedCards.length >= 7
  const selectedCols = normalizeSelectedColumns(input.selectedRoomColumns)
  const validLabel = formatValidUntilLabel(input.validUntilIso)
  const padX = dense ? 36 : 42
  const innerW = W - padX * 2
  const topBarH = dense ? 74 : 84
  const heroH = dense ? 118 : 148
  const footerH = dense ? 84 : 96
  const topY = dense ? 26 : 32
  const footerY = H - topY - footerH
  const gridStartY = topY + topBarH + heroH + (dense ? 12 : 18)
  const gridAvailH = footerY - gridStartY - (dense ? 14 : 20)

  const rows = Math.max(1, Math.ceil(sortedCards.length / 2))
  const gapX = 16
  const gapY = dense ? 12 : 18
  const cardW = Math.floor((innerW - gapX) / 2)
  const cardH = Math.min(
    dense ? 210 : 285,
    Math.floor((gridAvailH - gapY * (rows - 1)) / rows)
  )
  const headline = input.title?.trim() || "UMRAH PACKAGES"

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    renderLatticeSvgDefs("islamic-lattice-sheet", "#FDFBF6", "#F0E7D4"),
    `<rect x="16" y="16" width="${W - 32}" height="${H - 32}" fill="none" stroke="#C9A25B" stroke-width="2.2"/>`,
    `<rect x="22" y="22" width="${W - 44}" height="${H - 44}" fill="none" stroke="#E3D8BF" stroke-width="1"/>`,
    `<polygon points="16,8 24,16 16,24 8,16" fill="#C9A25B"/>`,
    `<polygon points="${W - 16},8 ${W - 8},16 ${W - 16},24 ${W - 24},16" fill="#C9A25B"/>`,
    `<polygon points="16,${H - 24} 24,${H - 16} 16,${H - 8} 8,${H - 16}" fill="#C9A25B"/>`,
    `<polygon points="${W - 16},${H - 24} ${W - 8},${H - 16} ${W - 16},${H - 8} ${W - 24},${H - 16}" fill="#C9A25B"/>`,
  ]

  // Top Bar
  parts.push(
    `<rect x="${padX}" y="${topY}" width="${innerW}" height="${topBarH}" rx="12" fill="#0C2633" stroke="#C9A25B" stroke-width="2"/>`,
    renderBrandEmblemSvg(padX + 16, topY + Math.floor((topBarH - 50) / 2), 50),
    `<text x="${padX + 78}" y="${topY + Math.floor(topBarH / 2) - 2}" font-family="${SVG_FONT_SERIF}" font-size="${dense ? 19 : 22}" font-weight="700" fill="#F5EFE1" letter-spacing="2.2">AL RAMLAH</text>`,
    `<text x="${padX + 78}" y="${topY + Math.floor(topBarH / 2) + 16}" font-family="${SVG_FONT_SANS}" font-size="10" font-weight="600" fill="#C9A25B" letter-spacing="4.8">TRAVELS</text>`,
    `<text x="${W / 2 + 8}" y="${topY + Math.floor(topBarH / 2) - 3}" text-anchor="middle" font-family="${SVG_FONT_SERIF}" font-style="italic" font-size="13.5" fill="#E2C58A">${escapeHtml(truncateText(brand.tagline ?? "Where Purpose Meets Excellence", 34))}</text>`,
    `<text x="${W / 2 + 8}" y="${topY + Math.floor(topBarH / 2) + 15}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="9.5" font-weight="600" fill="#F5EFE1" letter-spacing="1.4">HAJJ · UMRAH · FLIGHTS · HOTELS</text>`,
    renderAirlineBadgeSvg(input.airlineName, W - padX - 186, topY + Math.floor((topBarH - 46) / 2), 168, 46)
  )

  // Hero Block + POST REF + Valid Until + QR
  const heroTop = topY + topBarH + 10
  parts.push(
    `<text x="${W / 2 - 140}" y="${heroTop + 26}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="${dense ? 24 : 30}" font-weight="900" fill="#9A7433" letter-spacing="2">${escapeHtml(input.daysTitle)}</text>`,
    `<rect x="${W / 2 - 12}" y="${heroTop + 4}" width="222" height="28" rx="14" fill="#F5EFE1" stroke="#C9A25B" stroke-width="1.4"/>`,
    `<text x="${W / 2 + 99}" y="${heroTop + 22}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="10.5" font-weight="800" fill="#0C2633" letter-spacing="1.1">REF: ${escapeHtml(truncateText(input.refCode, 18))}</text>`,
    validLabel
      ? `<rect x="${W / 2 + 220}" y="${heroTop + 4}" width="178" height="28" rx="14" fill="#0C2633" stroke="#C9A25B" stroke-width="1.2"/>
         <text x="${W / 2 + 309}" y="${heroTop + 22}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="9.5" font-weight="700" fill="#E2C58A">VALID ${escapeHtml(validLabel.toUpperCase())}</text>`
      : "",
    `<text x="${W / 2}" y="${heroTop + (dense ? 72 : 84)}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="${dense ? 46 : 56}" font-weight="900" fill="#0C2633" letter-spacing="2.2">${escapeHtml(truncateText(headline.toUpperCase(), 24))}</text>`,
    `<rect x="${W / 2 - 205}" y="${heroTop + (dense ? 82 : 98)}" width="410" height="${dense ? 34 : 40}" rx="20" fill="#0C2633" stroke="#C9A25B" stroke-width="1.8"/>`,
    `<text x="${W / 2}" y="${heroTop + (dense ? 105 : 124)}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="${dense ? 17 : 20}" font-weight="800" fill="#F5EFE1" letter-spacing="2.4">${escapeHtml(truncateText(input.routePill, 30))}</text>`
  )

  // Cards Grid (center odd final card)
  const totalGridH = rows * cardH + (rows - 1) * gapY
  const actualStartY = gridStartY + Math.max(0, Math.floor((gridAvailH - totalGridH) / 2))

  sortedCards.forEach((card, idx) => {
    const rowIdx = Math.floor(idx / 2)
    const isOddLast = idx === sortedCards.length - 1 && sortedCards.length % 2 === 1
    const colIdx = idx % 2
    const cx = isOddLast ? Math.floor((W - cardW) / 2) : padX + colIdx * (cardW + gapX)
    const cy = actualStartY + rowIdx * (cardH + gapY)

    const topSectionH = dense ? 46 : 54
    const botPriceH = dense ? 48 : 58
    const midSectionH = cardH - topSectionH - botPriceH - 18

    parts.push(
      `<rect x="${cx}" y="${cy}" width="${cardW}" height="${cardH}" rx="12" fill="#FFFFFF" stroke="#DFD2B5" stroke-width="1.6"/>`,
      `<rect x="${cx + 12}" y="${cy + 10}" width="32" height="32" rx="7" fill="#0C2633" stroke="#C9A25B" stroke-width="1.4"/>`,
      `<text x="${cx + 28}" y="${cy + 31}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="14" font-weight="900" fill="#E2C58A">${escapeHtml(card.cardNum)}</text>`,
      renderPlaneIconSvg(cx + 52, cy + 16, 0.72, "#9A7433"),
      card.outboundLeg
        ? `<text x="${cx + 76}" y="${cy + 23}" font-family="${SVG_FONT_SANS}" font-size="${dense ? 10 : 11}" font-weight="800" fill="#14232E">${escapeHtml(`${card.outboundLeg.flightNo}  ${card.outboundLeg.dateLabel}  ${card.outboundLeg.routeLabel}  ${card.outboundLeg.depTime}-${card.outboundLeg.arrTime}`)}</text>`
        : `<text x="${cx + 76}" y="${cy + 30}" font-family="${SVG_FONT_SANS}" font-size="11" font-weight="800" fill="#9A7433">LAND ONLY · NO FLIGHTS</text>`,
      card.returnLeg
        ? `<text x="${cx + 76}" y="${cy + 40}" font-family="${SVG_FONT_SANS}" font-size="${dense ? 10 : 11}" font-weight="800" fill="#14232E">${escapeHtml(`${card.returnLeg.flightNo}  ${card.returnLeg.dateLabel}  ${card.returnLeg.routeLabel}  ${card.returnLeg.depTime}-${card.returnLeg.arrTime}`)}</text>`
        : "",
      `<line x1="${cx + 12}" y1="${cy + topSectionH}" x2="${cx + cardW - 12}" y2="${cy + topSectionH}" stroke="#EAE0C8" stroke-width="1.4"/>`
    )

    // 1, 2, or 3 stay leg columns
    const legs = [...card.stayLegs].sort((a, b) => a.legOrder - b.legOrder).slice(0, 3)
    const legCols = Math.max(1, legs.length)
    const legW = (cardW - 24) / legCols
    legs.forEach((leg, lIdx) => {
      const lx = cx + 12 + lIdx * legW
      const ly = cy + topSectionH + 10
      if (lIdx > 0) {
        parts.push(
          `<line x1="${lx}" y1="${ly}" x2="${lx}" y2="${ly + midSectionH - 6}" stroke="#DFD2B5" stroke-width="1.2"/>`
        )
      }
      const padL = lIdx > 0 ? 8 : 2
      parts.push(
        `<text x="${lx + padL}" y="${ly + 12}" font-family="${SVG_FONT_SANS}" font-size="${dense ? 8.5 : 9.5}" font-weight="800" fill="#9A7433">${leg.city === "madinah" ? "MADINAH" : "MAKKAH"} (${String(leg.nights).padStart(2, "0")} NTS)</text>`,
        `<text x="${lx + padL}" y="${ly + (dense ? 30 : 34)}" font-family="${SVG_FONT_SANS}" font-size="${legCols === 3 ? 10 : dense ? 11.5 : 13}" font-weight="800" fill="#0C2633">${escapeHtml(truncateText(leg.hotelName.toUpperCase(), legCols === 3 ? 16 : 22))}</text>`,
        `<text x="${lx + padL}" y="${ly + (dense ? 46 : 52)}" font-family="${SVG_FONT_SANS}" font-size="${dense ? 8.5 : 9.5}" font-weight="700" fill="#5E6B73">${escapeHtml(truncateText(`${leg.orSimilar ? "OR SIMILAR · " : ""}${leg.distanceLabel ?? (leg.isShuttle ? "SHUTTLE" : "")}`, legCols === 3 ? 18 : 25))}</text>`
      )
    })

    // Dynamic KPT room prices bar
    const py = cy + cardH - botPriceH - 8
    const pBarW = cardW - 20
    parts.push(
      `<rect x="${cx + 10}" y="${py}" width="${pBarW}" height="${botPriceH}" rx="8" fill="#0C2633"/>`,
      `<line x1="${cx + 10}" y1="${py}" x2="${cx + 10 + pBarW}" y2="${py}" stroke="#C9A25B" stroke-width="2"/>`
    )
    const pColW = pBarW / selectedCols.length
    const pValSize =
      selectedCols.length >= 6 ? 11 : selectedCols.length === 5 ? 13 : dense ? 15.5 : 17.5
    selectedCols.forEach((col, pIdx) => {
      const px = cx + 10 + pIdx * pColW
      const meta = STUDIO_ROOM_COLUMN_META[col]
      const formatted = formatPkrNumber(card.prices[col])
      if (pIdx > 0) {
        parts.push(
          `<line x1="${px}" y1="${py + 8}" x2="${px}" y2="${py + botPriceH - 8}" stroke="#C9A25B" stroke-opacity="0.38" stroke-width="1"/>`
        )
      }
      parts.push(
        `<text x="${px + pColW / 2}" y="${py + 17}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="${selectedCols.length >= 6 ? 7.5 : 8.5}" font-weight="700" fill="#E2C58A">${meta.short}</text>`,
        `<text x="${px + pColW / 2}" y="${py + (dense ? 36 : 42)}" text-anchor="middle" font-family="${SVG_FONT_SANS}" font-size="${formatted === "ON REQUEST" ? 9 : pValSize}" font-weight="800" fill="#FFFFFF">${escapeHtml(formatted)}</text>`
      )
    })
  })

  // Footer with QR
  const qrSize = dense ? 58 : 68
  parts.push(
    `<rect x="${padX}" y="${footerY}" width="${innerW}" height="${footerH}" rx="12" fill="#0C2633" stroke="#C9A25B" stroke-width="2"/>`,
    `<text x="${padX + 22}" y="${footerY + 28}" font-family="${SVG_FONT_SANS}" font-size="9" font-weight="700" fill="#C9A25B" letter-spacing="1.4">CALL / WHATSAPP</text>`,
    `<text x="${padX + 22}" y="${footerY + 48}" font-family="${SVG_FONT_SANS}" font-size="13.5" font-weight="800" fill="#FFFFFF">${escapeHtml(brand.phoneDisplay)}</text>`,
    `<text x="${padX + 22}" y="${footerY + 68}" font-family="${SVG_FONT_SANS}" font-size="11.5" font-weight="700" fill="#E2C58A">${escapeHtml(brand.website)}</text>`,
    `<text x="${padX + 340}" y="${footerY + 28}" font-family="${SVG_FONT_SANS}" font-size="9" font-weight="700" fill="#C9A25B" letter-spacing="1.4">LAHORE CANTT HQ</text>`,
    `<text x="${padX + 340}" y="${footerY + 48}" font-family="${SVG_FONT_SANS}" font-size="12" font-weight="700" fill="#FFFFFF">${escapeHtml(truncateText(brand.address, 56))}</text>`,
    `<text x="${padX + 340}" y="${footerY + 68}" font-family="${SVG_FONT_SANS}" font-size="10" font-weight="700" fill="#E2C58A">SCAN QR · ${escapeHtml(truncateText(input.refCode, 20))}</text>`,
    `<rect x="${W - padX - qrSize - 18}" y="${footerY + Math.floor((footerH - qrSize - 8) / 2)}" width="${qrSize + 8}" height="${qrSize + 8}" rx="6" fill="#FFFFFF" stroke="#C9A25B" stroke-width="1.2"/>`,
    embedQrSvg(qrSvg, W - padX - qrSize - 14, footerY + Math.floor((footerH - qrSize) / 2), qrSize),
    `</svg>`
  )

  return parts.join("\n")
}

export function renderMultiPackageSheetHtml(
  input: StudioMultiPackageSheetInput,
  brand: StudioBrandContact,
  qrSvg?: string
): string {
  const aspect = input.aspectRatio ?? "1080x1520"
  const { width: W, height: H } = STUDIO_ASPECT_DIMENSIONS[aspect]
  const sortedCards = sortStudioPackageCards(input.cards).slice(0, 10)
  const dense = input.isDense ?? sortedCards.length >= 7
  const selectedCols = normalizeSelectedColumns(input.selectedRoomColumns)
  const validLabel = formatValidUntilLabel(input.validUntilIso)
  const headline = input.title?.trim() || "UMRAH PACKAGES"

  const cardsHtml = sortedCards
    .map((card, idx) => {
      const isOddLast = idx === sortedCards.length - 1 && sortedCards.length % 2 === 1
      const legs = [...card.stayLegs].sort((a, b) => a.legOrder - b.legOrder).slice(0, 3)
      const hotelsHtml = legs
        .map(
          (leg, lIdx) => `${lIdx > 0 ? `<div class="hotel-divider"></div>` : ""}
            <div class="hotel-col">
              <div class="hotel-label">${leg.city === "madinah" ? "MADINAH" : "MAKKAH"} <span class="nights-sub">(${String(leg.nights).padStart(2, "0")} NTS)</span></div>
              <div class="hotel-name">${escapeHtml(leg.hotelName)}${leg.orSimilar ? " <span class=\"or-sim\">OR SIMILAR</span>" : ""}</div>
              ${leg.distanceLabel ? `<div class="hotel-dist">${escapeHtml(leg.distanceLabel)}</div>` : ""}
            </div>`
        )
        .join("")

      const pricesHtml = selectedCols
        .map((col) => {
          const meta = STUDIO_ROOM_COLUMN_META[col]
          const formatted = formatPkrNumber(card.prices[col])
          return `<div class="price-col">
            <div class="price-lbl">${escapeHtml(meta.short)}</div>
            <div class="price-val${formatted === "ON REQUEST" ? " price-val-sm" : ""}">${escapeHtml(formatted)}</div>
          </div>`
        })
        .join("")

      return `<div class="pkg-card${isOddLast ? " odd-last" : ""}">
        <div class="card-top">
          <div class="num-badge">${escapeHtml(card.cardNum)}</div>
          <div class="flight-table">
            ${
              card.outboundLeg
                ? `<div class="flight-row"><span>${escapeHtml(card.outboundLeg.flightNo)}</span><span>${escapeHtml(card.outboundLeg.dateLabel)}</span><span>${escapeHtml(card.outboundLeg.routeLabel)}</span><span>${escapeHtml(card.outboundLeg.depTime)}</span><span>${escapeHtml(card.outboundLeg.arrTime)}</span></div>`
                : `<div class="flight-land">LAND ONLY · NO FLIGHTS</div>`
            }
            ${
              card.returnLeg
                ? `<div class="flight-row"><span>${escapeHtml(card.returnLeg.flightNo)}</span><span>${escapeHtml(card.returnLeg.dateLabel)}</span><span>${escapeHtml(card.returnLeg.routeLabel)}</span><span>${escapeHtml(card.returnLeg.depTime)}</span><span>${escapeHtml(card.returnLeg.arrTime)}</span></div>`
                : ""
            }
          </div>
        </div>
        <div class="card-mid">${hotelsHtml}</div>
        <div class="card-bot" style="grid-template-columns: repeat(${selectedCols.length}, 1fr);">${pricesHtml}</div>
      </div>`
    })
    .join("")

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Al Ramlah Travels — ${escapeHtml(input.refCode)}</title>
  <style>
    @page { size: ${W}px ${H}px; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
    html, body { width: ${W}px; height: ${H}px; overflow: hidden; font-family: Arial, 'Helvetica Neue', sans-serif; background: #FDFBF6; color: #14232E; }
    .poster { position: relative; width: ${W}px; height: ${H}px; padding: ${dense ? "26px 36px" : "36px 42px"}; display: flex; flex-direction: column; justify-content: space-between; background: #FDFBF6; }
    .bg-svg { position: absolute; inset: 0; width: ${W}px; height: ${H}px; z-index: 0; pointer-events: none; }
    .poster > :not(.bg-svg) { position: relative; z-index: 1; }
    .top-bar { display: flex; justify-content: space-between; align-items: center; background: #0C2633; border: 2px solid #C9A25B; border-radius: 12px; padding: ${dense ? "10px 18px" : "12px 22px"}; }
    .brand-left { display: flex; align-items: center; gap: 12px; }
    .brand-name { font-family: Georgia, serif; font-size: ${dense ? "20px" : "23px"}; font-weight: 700; letter-spacing: 2.2px; color: #F5EFE1; line-height: 1.1; }
    .brand-sub { font-size: 10px; letter-spacing: 5px; color: #C9A25B; margin-top: 2px; font-weight: 600; }
    .brand-center { text-align: center; }
    .tagline-main { font-family: Georgia, serif; font-style: italic; font-size: 14px; color: #E2C58A; }
    .tagline-services { font-size: 9.5px; letter-spacing: 1.5px; color: #F5EFE1; text-transform: uppercase; margin-top: 3px; }
    .airline-badge { background: #FDFBF6; border: 2px solid #C9A25B; border-radius: 10px; padding: 6px 16px; min-width: 165px; text-align: center; font-size: 16px; font-weight: 800; color: #0C2633; }
    .hero-block { text-align: center; margin: ${dense ? "8px 0 6px" : "14px 0 10px"}; }
    .meta-row { display: flex; justify-content: center; align-items: center; gap: 10px; flex-wrap: wrap; }
    .days-title { font-size: ${dense ? "26px" : "34px"}; font-weight: 800; color: #9A7433; letter-spacing: 2px; }
    .ref-badge { background: #F5EFE1; border: 1.5px solid #C9A25B; color: #0C2633; font-size: 11px; font-weight: 800; padding: 4px 12px; border-radius: 999px; letter-spacing: 1.2px; }
    .valid-badge { background: #0C2633; border: 1.5px solid #C9A25B; color: #E2C58A; font-size: 10px; font-weight: 700; padding: 4px 12px; border-radius: 999px; text-transform: uppercase; }
    .main-title { font-size: ${dense ? "48px" : "60px"}; font-weight: 900; color: #0C2633; letter-spacing: 2.2px; line-height: 1.03; margin: 4px 0 8px; }
    .route-pill { display: inline-block; background: #0C2633; color: #F5EFE1; border: 2px solid #C9A25B; padding: ${dense ? "5px 28px" : "8px 34px"}; border-radius: 999px; font-size: ${dense ? "18px" : "22px"}; font-weight: 800; letter-spacing: 2.6px; }
    .route-pill .sep { color: #C9A25B; margin: 0 8px; }
    .cards-grid { display: flex; flex-wrap: wrap; justify-content: center; gap: ${dense ? "12px 16px" : "20px 16px"}; margin: 4px 0; }
    .pkg-card { width: calc(50% - 8px); background: #FFFFFF; border: 1.5px solid #DFD2B5; border-radius: 12px; padding: ${dense ? "9px 12px" : "13px 15px"}; display: flex; flex-direction: column; justify-content: space-between; }
    .pkg-card.odd-last { margin: 0 auto; }
    .card-top { display: flex; align-items: center; gap: 10px; padding-bottom: ${dense ? "6px" : "9px"}; border-bottom: 1.5px solid #EAE0C8; }
    .num-badge { background: #0C2633; color: #E2C58A; border: 1.5px solid #C9A25B; border-radius: 7px; min-width: ${dense ? "30px" : "36px"}; height: ${dense ? "30px" : "36px"}; display: flex; align-items: center; justify-content: center; font-size: ${dense ? "14px" : "17px"}; font-weight: 800; }
    .flight-table { flex: 1; display: flex; flex-direction: column; gap: 2px; }
    .flight-row { display: grid; grid-template-columns: 1.1fr 1.1fr 1.4fr 0.85fr 0.85fr; font-size: ${dense ? "9.8px" : "11px"}; font-weight: 800; color: #14232E; font-variant-numeric: tabular-nums; }
    .flight-land { font-size: 10.5px; font-weight: 800; color: #9A7433; }
    .card-mid { display: flex; align-items: stretch; padding: ${dense ? "8px 2px" : "12px 2px"}; min-height: ${dense ? "56px" : "78px"}; }
    .hotel-col { flex: 1; display: flex; flex-direction: column; gap: 2px; }
    .hotel-divider { width: 1.5px; background: #DFD2B5; margin: 0 8px; }
    .hotel-label { font-size: ${dense ? "8.5px" : "9.5px"}; font-weight: 800; color: #9A7433; }
    .nights-sub { color: #5E6B73; font-weight: 700; }
    .hotel-name { font-size: ${dense ? "11.5px" : "13px"}; font-weight: 800; color: #0C2633; line-height: 1.18; text-transform: uppercase; }
    .or-sim { font-size: 9px; color: #5E6B73; }
    .hotel-dist { font-size: ${dense ? "8.5px" : "9.5px"}; font-weight: 700; color: #5E6B73; text-transform: uppercase; }
    .card-bot { background: #0C2633; border-top: 2px solid #C9A25B; border-radius: 8px; padding: ${dense ? "7px 4px" : "9px 6px"}; display: grid; }
    .price-col { text-align: center; border-right: 1px solid rgba(201, 162, 91, 0.38); padding: 0 2px; }
    .price-col:last-child { border-right: none; }
    .price-lbl { font-size: ${selectedCols.length >= 6 ? "7.5px" : "8.5px"}; font-weight: 700; color: #E2C58A; margin-bottom: 2px; }
    .price-val { font-size: ${selectedCols.length >= 6 ? "11px" : selectedCols.length === 5 ? "13.5px" : dense ? "16px" : "18px"}; font-weight: 800; color: #FFFFFF; font-variant-numeric: tabular-nums; }
    .price-val-sm { font-size: 9px; }
    .footer-bar { background: #0C2633; border: 2px solid #C9A25B; border-radius: 12px; padding: ${dense ? "9px 18px" : "12px 22px"}; display: flex; justify-content: space-between; align-items: center; gap: 14px; color: #F5EFE1; }
    .f-item { display: flex; flex-direction: column; gap: 2px; }
    .f-label { font-size: 8.5px; font-weight: 700; letter-spacing: 1.4px; text-transform: uppercase; color: #C9A25B; }
    .f-val { font-size: 12px; font-weight: 700; color: #FFFFFF; }
    .qr-wrap { background: #FFFFFF; border: 1.2px solid #C9A25B; border-radius: 6px; padding: 3px; width: 64px; height: 64px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .qr-wrap svg { width: 56px; height: 56px; display: block; }
  </style>
</head>
<body>
  <div class="poster">
    ${getInlineLatticeHtmlSvg(W, H)}
    <div>
      <div class="top-bar">
        <div class="brand-left">
          ${renderBrandEmblemHtml(dense ? 48 : 56)}
          <div>
            <div class="brand-name">AL RAMLAH</div>
            <div class="brand-sub">TRAVELS</div>
          </div>
        </div>
        <div class="brand-center">
          <div class="tagline-main">${escapeHtml(brand.tagline ?? "Where Purpose Meets Excellence")}</div>
          <div class="tagline-services">Hajj · Umrah · Flights · Hotels · Tours</div>
        </div>
        <div class="airline-badge">${escapeHtml(input.airlineName.toUpperCase())}</div>
      </div>
      <div class="hero-block">
        <div class="meta-row">
          <span class="days-title">${escapeHtml(input.daysTitle)}</span>
          <span class="ref-badge">POST REF: ${escapeHtml(input.refCode)}</span>
          ${validLabel ? `<span class="valid-badge">Valid Until ${escapeHtml(validLabel)}</span>` : ""}
        </div>
        <div class="main-title">${escapeHtml(headline)}</div>
        <div class="route-pill">${formatRoutePillHtml(input.routePill)}</div>
      </div>
    </div>

    <div class="cards-grid">${cardsHtml}</div>

    <div class="footer-bar">
      <div class="f-item">
        <span class="f-label">Call / WhatsApp</span>
        <span class="f-val">${escapeHtml(brand.phoneDisplay)}</span>
        <span class="f-val" style="color:#E2C58A;font-size:11px;">${escapeHtml(brand.website)}</span>
      </div>
      <div class="f-item" style="flex:1;padding:0 10px;">
        <span class="f-label">Lahore Cantt HQ</span>
        <span class="f-val">${escapeHtml(brand.address)}</span>
      </div>
      <div class="qr-wrap">${qrSvg ?? ""}</div>
    </div>
  </div>
</body>
</html>`
}

// ==========================================
// 7. TEMPLATE 3 — LUXURY 3-PAGE A4 QUOTATION PDF (`luxury_quote_pdf`)
// ==========================================

export function renderQuotationPdfHtml(
  input: StudioQuotationPdfInput,
  brand: StudioBrandContact,
  qrSvg?: string
): string {
  const validLabel = formatValidUntilLabel(input.validUntilIso)
  const totalTravellers =
    input.adults + input.children + input.infants
  const paxSummaryParts = [
    `${input.adults} ${input.adults === 1 ? "Adult" : "Adults"}`,
  ]
  if (input.children > 0) {
    paxSummaryParts.push(
      `${input.children} ${input.children === 1 ? "Child" : "Children"}`
    )
  }
  if (input.childrenWithoutBed > 0) {
    paxSummaryParts.push(`${input.childrenWithoutBed} CWB`)
  }
  if (input.infants > 0) {
    paxSummaryParts.push(
      `${input.infants} ${input.infants === 1 ? "Infant" : "Infants"}`
    )
  }
  const paxSummary = paxSummaryParts.join(" · ")
  const safeShareUrl = sanitizeSafeUrl(input.shareUrl)

  const sortedOpts = [...input.options].sort(
    (a, b) => a.optionOrder - b.optionOrder
  )
  const minTotal =
    sortedOpts.length > 0
      ? Math.min(...sortedOpts.map((o) => o.totalRetailPkr))
      : 0

  // Side-by-side Option A/B/C Summary Table with +PKR delta vs cheapest
  const coverTableRows = sortedOpts
    .map((opt) => {
      const delta = Math.max(0, opt.totalRetailPkr - minTotal)
      const deltaText =
        delta === 0 ? "Lowest Option" : `+PKR ${formatPkrNumber(delta)}`
      return `<tr>
        <td>${escapeHtml(opt.label)}${opt.isRecommended ? " ★" : ""}</td>
        <td>${escapeHtml(opt.airlineName ?? "TBA")}</td>
        <td>${escapeHtml(opt.stayLegs.map((l) => `${l.city === "madinah" ? "MED" : "MAK"} ${l.nights}N`).join(" · ") || "Custom")}</td>
        <td>PKR ${escapeHtml(formatPkrNumber(opt.totalRetailPkr))}</td>
        <td>${escapeHtml(deltaText)}</td>
      </tr>`
    })
    .join("")

  const comparisonBodyRows = sortedOpts
    .map((opt) => {
      const delta = Math.max(0, opt.totalRetailPkr - minTotal)
      const deltaBadge =
        delta === 0
          ? `<span class="delta-best">Base Option</span>`
          : `<span class="delta-pill">+PKR ${escapeHtml(formatPkrNumber(delta))}</span>`
      return `<tr>
        <td>
          <strong>${escapeHtml(opt.label)}</strong>
          ${opt.isRecommended ? `<span class="rec-pill">Recommended</span>` : ""}
          ${opt.isDirectMed ? `<span class="med-pill">Direct MED</span>` : ""}
        </td>
        <td>${escapeHtml(opt.airlineName ?? "TBA")}</td>
        <td>${escapeHtml(opt.stayLegs.map((l) => `${l.hotelName} (${l.nights}N)`).join(" / ") || "Custom Stay")}</td>
        <td style="text-align:right;font-variant-numeric:tabular-nums;"><strong>PKR ${escapeHtml(formatPkrNumber(opt.totalRetailPkr))}</strong></td>
        <td style="text-align:right;font-variant-numeric:tabular-nums;">${deltaBadge}</td>
      </tr>`
    })
    .join("")

  // Split Feature Cards per Option
  const optionSectionsHtml = sortedOpts
    .map((opt, idx) => {
      const inclusions = buildStudioInclusionsD20({
        includesVisa: opt.includesVisa,
        includesTransport: opt.includesTransport,
        includesZiyarat: opt.includesZiyarat,
        giftedInclusions: opt.giftedInclusions,
        hotelMealPlan: opt.hotelMealPlan,
      })

      const flightBlock =
        opt.outboundLeg || opt.returnLeg || opt.airlineName
          ? `<div class="feature-card">
              <div class="feature-left">
                <div class="badge-circle">${String(idx + 1).padStart(2, "0")}</div>
                <div class="feature-left-cat">FLIGHTS</div>
                <div class="feature-left-big">${escapeHtml(opt.airlineName ?? "AIR")}</div>
                <div class="feature-left-unit">${escapeHtml(opt.isDirectMed ? "DIRECT MED" : `${totalTravellers} PAX`)}</div>
              </div>
              <div class="feature-body">
                <div class="feature-grid-2">
                  <div>
                    <div class="field-label">Outbound · ${escapeHtml(opt.outboundLeg?.dateLabel ?? "TBA")}</div>
                    <div class="field-title">${escapeHtml(opt.outboundLeg?.routeLabel ?? opt.routeSummary ?? "Confirmed Route")}</div>
                    <div class="field-desc">${escapeHtml(opt.outboundLeg ? `${opt.outboundLeg.flightNo} · Dep ${opt.outboundLeg.depTime} · Arr ${opt.outboundLeg.arrTime}` : "Flight schedule confirmed upon booking.")}</div>
                  </div>
                  <div class="col-divider">
                    <div class="field-label">Return · ${escapeHtml(opt.returnLeg?.dateLabel ?? "TBA")}</div>
                    <div class="field-title">${escapeHtml(opt.returnLeg?.routeLabel ?? "Return Sector")}</div>
                    <div class="field-desc">${escapeHtml(opt.returnLeg ? `${opt.returnLeg.flightNo} · Dep ${opt.returnLeg.depTime} · Arr ${opt.returnLeg.arrTime}` : "Return schedule confirmed upon booking.")}</div>
                  </div>
                </div>
                ${opt.baggageLabel ? `<div class="meal-tag">Baggage: ${escapeHtml(opt.baggageLabel)}</div>` : ""}
              </div>
            </div>`
          : ""

      const stayCards = opt.stayLegs
        .map(
          (leg, sIdx) => `<div class="feature-card">
            <div class="feature-left">
              <div class="badge-circle">${String(sIdx + 1).padStart(2, "0")}</div>
              <div class="feature-left-cat">${leg.city === "madinah" ? "MADINAH" : "MAKKAH"}</div>
              <div class="feature-left-big">${escapeHtml(String(leg.nights))}</div>
              <div class="feature-left-unit">NIGHTS</div>
            </div>
            <div class="feature-body">
              <div class="feature-grid-2">
                <div>
                  <div class="field-label">${leg.city === "madinah" ? "Madinah Hotel Property" : "Makkah Hotel Property"}</div>
                  <div class="field-title">${escapeHtml(leg.hotelName)}${leg.orSimilar ? " (Or Similar)" : ""}</div>
                  <div class="field-desc">${escapeHtml([leg.stars ? `${leg.stars} Star` : null, leg.distanceLabel].filter(Boolean).join(" · ") || "Confirmed Haramain hospitality")}</div>
                  ${leg.mealPlanLabel ? `<div class="meal-tag">${escapeHtml(leg.mealPlanLabel)}</div>` : ""}
                </div>
                <div class="col-divider">
                  <div class="field-label">Stay Schedule &amp; Room Allocation</div>
                  <div class="field-title">${escapeHtml(leg.checkInDate && leg.checkOutDate ? `${leg.checkInDate} to ${leg.checkOutDate}` : `${leg.nights} Nights Stay`)}</div>
                  ${opt.roomMixLabels.length > 0 ? `<div class="field-desc">${opt.roomMixLabels.map((rm) => escapeHtml(rm)).join("<br>")}</div>` : ""}
                  ${opt.earlyArrivalNote ? `<div class="early-note">${escapeHtml(opt.earlyArrivalNote)}</div>` : ""}
                </div>
              </div>
            </div>
          </div>`
        )
        .join("")

      const transportHtml =
        opt.transportLegs.length > 0
          ? `<div class="transport-grid">${opt.transportLegs
              .map(
                (t) => `<div class="transport-card">
                  <div class="transport-top">
                    <span class="step-pill">${escapeHtml(t.stepLabel)}</span>
                    ${t.dateLabel ? `<span class="transport-date">${escapeHtml(t.dateLabel)}</span>` : ""}
                  </div>
                  <div class="transport-route">${escapeHtml(t.routeLabel)}</div>
                  <div class="transport-sub">${escapeHtml(t.description)}</div>
                  ${t.vehicleLabel ? `<div class="meal-tag">${escapeHtml(t.vehicleLabel)}</div>` : ""}
                </div>`
              )
              .join("")}</div>`
          : ""

      const inclusionsHtml =
        inclusions.length > 0
          ? `<div class="included-card">
              <div class="field-label">Included in ${escapeHtml(opt.label)}</div>
              <div class="included-grid">${inclusions
                .map(
                  (inc) =>
                    `<div class="included-item"><span class="check-mark">✓</span><span>${escapeHtml(inc)}</span></div>`
                )
                .join("")}</div>
            </div>`
          : ""

      const delta = Math.max(0, opt.totalRetailPkr - minTotal)

      return `<section class="option-block">
        <div class="section-label">Option ${String(opt.optionOrder).padStart(2, "0")} · ${escapeHtml(opt.label)}${opt.isRecommended ? " (Recommended)" : ""}</div>
        ${flightBlock}
        ${stayCards}
        ${transportHtml}
        ${inclusionsHtml}
        <div class="total-price-banner">
          <div>
            <div class="total-banner-label">${escapeHtml(opt.label)} · Total Package Price</div>
            <div class="total-banner-title">${escapeHtml(input.customerName)}</div>
            <div class="total-banner-sub">${escapeHtml(paxSummary)}${delta > 0 ? ` · +PKR ${escapeHtml(formatPkrNumber(delta))} vs lowest option` : " · Lowest quoted option"}</div>
          </div>
          <div class="total-banner-amount">PKR ${escapeHtml(formatPkrNumber(opt.totalRetailPkr))}</div>
        </div>
      </section>`
    })
    .join("")

  // `OD-03`: Bank IBAN Box ONLY rendered when `ibanVerified === true`
  const bankBoxHtml =
    input.bankDetails &&
    input.bankDetails.ibanVerified === true &&
    input.bankDetails.iban.trim().length > 0
      ? `<div class="bank-card">
          <div class="bank-badge">Verified Official Bank Account</div>
          <div class="bank-grid">
            <div><div class="c-label">Bank Name</div><div class="b-val">${escapeHtml(input.bankDetails.bankName)}</div></div>
            <div><div class="c-label">Account Title</div><div class="b-val">${escapeHtml(input.bankDetails.accountTitle)}</div></div>
            <div style="grid-column: span 2;"><div class="c-label">Official IBAN</div><div class="b-iban">${escapeHtml(input.bankDetails.iban)}</div></div>
          </div>
        </div>`
      : ""

  const coverBgSvg = `<svg class="img-page-bg" viewBox="0 0 1240 1754" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    ${renderLatticeSvgDefs("cover-lattice", "#0C2633", "#163748")}
    <rect x="56" y="56" width="1128" height="1642" fill="none" stroke="#C9A25B" stroke-width="3"/>
    <rect x="68" y="68" width="1104" height="1618" fill="none" stroke="#C9A25B" stroke-width="1"/>
    <polygon points="56,45 67,56 56,67 45,56" fill="#C9A25B"/>
    <polygon points="1184,45 1195,56 1184,67 1173,56" fill="#C9A25B"/>
    <polygon points="56,1687 67,1698 56,1709 45,1698" fill="#C9A25B"/>
    <polygon points="1184,1687 1195,1698 1184,1709 1173,1698" fill="#C9A25B"/>
  </svg>`

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Al Ramlah Travels — Quotation ${escapeHtml(input.quoteCode)}</title>
  <style>
    :root { --primary: #0C2633; --accent: #9A7433; --gold-light: #E2C58A; --gold-mid: #C9A25B; --sand-bg: #F5EFE1; --sand-border: #E3D8BF; --text: #14232E; --muted: #5E6B73; --bg: #FDFBF6; --card-bg: #FFFFFF; }
    @page { size: A4; margin: 12mm 15mm; background: var(--bg); @bottom-right { content: counter(page) " / " counter(pages); font-family: Arial, sans-serif; font-size: 8.5pt; color: var(--muted); } @bottom-left { content: "${escapeHtml(brand.phoneDisplay)}    ${escapeHtml(brand.website)}"; font-family: Arial, sans-serif; font-size: 8.5pt; color: var(--muted); } }
    @page :first { margin: 0; background: #0C2633; @bottom-right { content: none; } @bottom-left { content: none; } }
    *, *::before, *::after { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: var(--bg); font-family: Arial, 'Helvetica Neue', sans-serif; font-size: 9.6pt; line-height: 1.5; color: var(--text); }
    @media screen { body { max-width: 900px; margin: 0 auto; padding: 24px 32px; } }
    .cover-page { position: relative; width: 100%; min-height: 297mm; padding: 22mm 22mm 18mm; display: flex; flex-direction: column; justify-content: space-between; align-items: center; text-align: center; color: #F5EFE1; page-break-after: always; break-after: page; overflow: hidden; background: #0C2633; }
    .cover-page .img-page-bg { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 0; }
    .cover-page > :not(.img-page-bg) { position: relative; z-index: 1; width: 100%; }
    .cover-brand { font-family: Georgia, serif; font-size: 28pt; font-weight: 700; letter-spacing: 3px; color: #F5EFE1; margin: 14px 0 4px; }
    .cover-subbrand { font-size: 11pt; letter-spacing: 7px; color: var(--gold-mid); margin: 0 0 10px; font-weight: 600; }
    .cover-tagline { font-family: Georgia, serif; font-style: italic; font-size: 11.5pt; color: var(--gold-light); margin: 0 0 18px; }
    .cover-title { font-family: Georgia, serif; font-size: 30pt; font-weight: 700; letter-spacing: 2px; color: var(--gold-light); margin: 10px 0 6px; }
    .cover-subtitle { font-size: 10.5pt; letter-spacing: 4px; color: #F5EFE1; text-transform: uppercase; margin: 0 0 18px; }
    .cover-ref-pill { display: inline-block; border: 1.5px solid var(--gold-mid); background: rgba(201,162,91,0.14); color: var(--gold-light); padding: 6px 18px; border-radius: 999px; font-size: 9pt; font-weight: 700; letter-spacing: 1.5px; margin-bottom: 12px; }
    .cover-client-label { font-size: 8.5pt; letter-spacing: 3px; text-transform: uppercase; color: var(--gold-mid); margin: 14px 0 5px; }
    .cover-client-name { font-family: Georgia, serif; font-size: 20pt; font-weight: 700; color: #FFFFFF; margin: 0 0 6px; }
    .cover-client-meta { font-size: 10pt; color: var(--gold-light); margin: 0 0 14px; }
    .cover-summary-table { width: 92%; margin: 10px auto 0; border-collapse: collapse; }
    .cover-summary-table th { font-size: 8pt; letter-spacing: 1.3px; text-transform: uppercase; color: var(--gold-mid); border-bottom: 1px solid rgba(201,162,91,0.45); padding: 8px 8px; text-align: center; }
    .cover-summary-table td { font-size: 9.5pt; font-weight: 600; color: #F5EFE1; border-bottom: 1px solid rgba(201,162,91,0.22); padding: 9px 8px; text-align: center; font-variant-numeric: tabular-nums; }
    .cover-footer { font-size: 9pt; color: #F5EFE1; letter-spacing: 1px; }
    .cover-footer-url { font-size: 9pt; color: var(--gold-mid); margin-top: 6px; }
    .full-bleed-header { background: var(--primary); color: #F5EFE1; padding: 12px 18px; margin-bottom: 12px; border-bottom: 3px solid var(--gold-mid); border-radius: 8px; display: flex; justify-content: space-between; align-items: center; }
    .header-left { display: flex; align-items: center; gap: 12px; }
    .header-brand-title { font-family: Georgia, serif; font-size: 13pt; font-weight: 700; letter-spacing: 1.5px; color: #F5EFE1; }
    .header-brand-sub { font-size: 7pt; letter-spacing: 3.5px; color: var(--gold-mid); margin-top: 2px; }
    .header-right { text-align: right; }
    .header-doc-title { font-family: Georgia, serif; font-size: 12pt; color: var(--gold-light); letter-spacing: 1px; }
    .header-doc-sub { font-size: 7.5pt; letter-spacing: 1.8px; color: #F5EFE1; text-transform: uppercase; margin-top: 2px; }
    .valid-banner { background: var(--sand-bg); border: 1.5px solid var(--gold-mid); border-radius: 8px; padding: 8px 14px; font-size: 9pt; font-weight: 700; color: var(--primary); margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; }
    h1 { font-family: Georgia, serif; font-size: 17pt; line-height: 1.22; margin: 0 0 6px; color: var(--primary); }
    .intro-lead { font-size: 9.5pt; color: var(--text); margin: 0 0 12px; }
    .section-label { font-size: 8.2pt; font-weight: 700; letter-spacing: 1.8px; text-transform: uppercase; color: var(--accent); margin: 14px 0 8px; break-after: avoid; page-break-after: avoid; }
    .overview-grid { display: grid; grid-template-columns: 1.3fr 1fr 1.15fr; gap: 12px; margin-bottom: 12px; }
    .info-card { background: var(--card-bg); border: 1px solid var(--sand-border); border-radius: 10px; padding: 10px 14px; }
    .info-card-label { font-size: 7pt; font-weight: 700; letter-spacing: 1.3px; text-transform: uppercase; color: var(--accent); margin-bottom: 3px; }
    .info-card-value { font-family: Georgia, serif; font-size: 11.5pt; font-weight: 700; color: var(--primary); }
    .info-card-sub { font-size: 8.3pt; color: var(--muted); }
    .compare-table { width: 100%; border-collapse: collapse; background: var(--card-bg); border: 1px solid var(--sand-border); border-radius: 10px; overflow: hidden; margin-bottom: 14px; }
    .compare-table th { background: var(--primary); color: var(--gold-light); font-size: 7.5pt; text-transform: uppercase; letter-spacing: 1px; padding: 9px 10px; text-align: left; }
    .compare-table td { font-size: 8.8pt; padding: 9px 10px; border-bottom: 1px solid var(--sand-border); vertical-align: top; }
    .compare-table tr:last-child td { border-bottom: none; }
    .rec-pill, .med-pill, .delta-best, .delta-pill { display: inline-block; font-size: 7pt; font-weight: 700; padding: 2px 7px; border-radius: 999px; margin-left: 5px; }
    .rec-pill { background: var(--sand-bg); border: 1px solid var(--gold-mid); color: var(--primary); }
    .med-pill { background: #E6F4EC; border: 1px solid #1E7A46; color: #1E7A46; }
    .delta-best { background: #E6F4EC; color: #1E7A46; }
    .delta-pill { background: var(--sand-bg); color: var(--accent); }
    .option-block { break-inside: avoid; page-break-inside: avoid; margin-bottom: 16px; }
    .feature-card { display: flex; background: var(--card-bg); border: 1px solid var(--sand-border); border-radius: 12px; overflow: hidden; margin-bottom: 11px; break-inside: avoid; page-break-inside: avoid; }
    .feature-left { width: 22%; background: var(--primary); color: #F5EFE1; padding: 13px 10px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; border-right: 3px solid var(--gold-mid); }
    .badge-circle { width: 24px; height: 24px; border-radius: 50%; background: var(--gold-mid); color: var(--primary); font-size: 8pt; font-weight: 700; display: flex; align-items: center; justify-content: center; margin-bottom: 5px; }
    .feature-left-cat { font-size: 7.4pt; letter-spacing: 1.8px; text-transform: uppercase; color: #F5EFE1; }
    .feature-left-big { font-family: Georgia, serif; font-size: 16pt; font-weight: 700; color: var(--gold-light); margin: 2px 0; }
    .feature-left-unit { font-size: 7pt; letter-spacing: 1.8px; text-transform: uppercase; color: var(--gold-mid); }
    .feature-body { width: 78%; padding: 13px 16px; display: flex; flex-direction: column; justify-content: center; }
    .feature-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .col-divider { border-left: 1px solid var(--sand-border); padding-left: 12px; }
    .field-label { font-size: 7pt; font-weight: 700; letter-spacing: 1.2px; text-transform: uppercase; color: var(--accent); margin-bottom: 2px; }
    .field-title { font-size: 10pt; font-weight: 700; color: var(--primary); margin-bottom: 2px; }
    .field-desc { font-size: 8.5pt; color: var(--muted); line-height: 1.4; }
    .meal-tag { display: inline-block; margin-top: 6px; padding: 3px 8px; background: var(--sand-bg); border: 1px solid var(--sand-border); border-radius: 6px; font-size: 7.4pt; font-weight: 700; color: var(--primary); width: fit-content; }
    .early-note { margin-top: 5px; font-size: 7.8pt; font-weight: 700; color: #8A6420; background: #FFF8E6; border: 1px solid #E3D8BF; border-radius: 5px; padding: 4px 8px; }
    .transport-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 11px; break-inside: avoid; }
    .transport-card { background: var(--card-bg); border: 1px solid var(--sand-border); border-radius: 10px; padding: 11px 12px; }
    .transport-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
    .step-pill { background: var(--primary); color: var(--gold-light); font-size: 7pt; font-weight: 700; padding: 2px 8px; border-radius: 10px; text-transform: uppercase; }
    .transport-date { font-size: 7.5pt; font-weight: 700; color: var(--accent); }
    .transport-route { font-size: 9.2pt; font-weight: 700; color: var(--primary); margin-bottom: 3px; }
    .transport-sub { font-size: 8pt; color: var(--muted); }
    .included-card { background: var(--card-bg); border: 1px solid var(--sand-border); border-radius: 10px; padding: 12px 16px; margin-bottom: 11px; break-inside: avoid; }
    .included-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 16px; margin-top: 6px; }
    .included-item { display: flex; align-items: flex-start; gap: 7px; font-size: 8.8pt; }
    .check-mark { color: var(--accent); font-weight: 700; }
    .total-price-banner { background: var(--primary); border: 2px solid var(--gold-mid); border-radius: 12px; padding: 14px 20px; color: #F5EFE1; display: flex; justify-content: space-between; align-items: center; break-inside: avoid; }
    .total-banner-label { font-size: 7.6pt; letter-spacing: 1.8px; text-transform: uppercase; color: var(--gold-mid); margin-bottom: 2px; }
    .total-banner-title { font-family: Georgia, serif; font-size: 13.5pt; font-weight: 700; color: #FFFFFF; }
    .total-banner-sub { font-size: 8.2pt; color: var(--gold-light); }
    .total-banner-amount { font-family: Georgia, serif; font-size: 20pt; font-weight: 700; color: var(--gold-light); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .bank-card { background: var(--sand-bg); border: 1.5px solid var(--gold-mid); border-radius: 12px; padding: 14px 18px; margin-bottom: 14px; break-inside: avoid; }
    .bank-badge { font-size: 7.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 1.6px; color: var(--primary); margin-bottom: 8px; }
    .bank-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; }
    .b-val { font-size: 9.8pt; font-weight: 700; color: var(--primary); }
    .b-iban { font-size: 11.5pt; font-weight: 800; color: var(--primary); letter-spacing: 1px; font-variant-numeric: tabular-nums; }
    .contact-card { background: var(--primary); border: 2px solid var(--gold-mid); border-radius: 12px; padding: 16px 20px; color: #F5EFE1; display: flex; align-items: center; justify-content: space-between; gap: 16px; break-inside: avoid; }
    .contact-left { width: 28%; text-align: center; border-right: 1px solid rgba(201,162,91,0.35); padding-right: 14px; }
    .contact-brand { font-family: Georgia, serif; font-size: 12pt; font-weight: 700; letter-spacing: 2px; color: #F5EFE1; margin-top: 6px; }
    .contact-subbrand { font-size: 7pt; letter-spacing: 3.5px; color: var(--gold-mid); }
    .contact-right { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 10px 16px; }
    .c-label { font-size: 6.8pt; letter-spacing: 1.5px; text-transform: uppercase; color: var(--gold-mid); margin-bottom: 2px; }
    .c-val { font-size: 9pt; font-weight: 600; color: #FFFFFF; line-height: 1.35; }
    .contact-qr { background: #FFFFFF; border: 1.5px solid var(--gold-mid); border-radius: 8px; padding: 4px; width: 82px; height: 82px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .contact-qr svg { width: 72px; height: 72px; display: block; }
  </style>
</head>
<body>
  <div class="cover-page">
    ${coverBgSvg}
    <div style="margin-top: 12mm;">
      ${renderBrandEmblemHtml(96)}
      <div class="cover-brand">AL RAMLAH</div>
      <div class="cover-subbrand">TRAVELS</div>
      <div class="cover-tagline">${escapeHtml(brand.tagline ?? "Where Purpose Meets Excellence")}</div>
    </div>
    <div>
      <div class="cover-ref-pill">QUOTE REF: ${escapeHtml(input.quoteCode)}${validLabel ? ` · VALID UNTIL ${escapeHtml(validLabel.toUpperCase())}` : ""}</div>
      <div class="cover-title">${escapeHtml(input.title)}</div>
      <div class="cover-subtitle">Bespoke Family Quotation &amp; Travel Plan</div>
      <div class="cover-client-label">Prepared Exclusively For</div>
      <div class="cover-client-name">${escapeHtml(input.customerName)}</div>
      <div class="cover-client-meta">${escapeHtml(`${totalTravellers} ${totalTravellers === 1 ? "Traveler" : "Travelers"} (${paxSummary})`)}${input.travelDatesLabel ? ` | ${escapeHtml(input.travelDatesLabel)}` : ""}${input.durationLabel ? ` (${escapeHtml(input.durationLabel)})` : ""}</div>
      ${
        sortedOpts.length > 0
          ? `<table class="cover-summary-table">
              <thead><tr><th>Option</th><th>Airline</th><th>Stay Split</th><th>Total Package</th><th>Difference</th></tr></thead>
              <tbody>${coverTableRows}</tbody>
            </table>`
          : ""
      }
    </div>
    <div style="margin-bottom: 6mm;">
      <div class="cover-footer">Hajj · Umrah · Flights · Hotels · Tours</div>
      <div class="cover-footer-url">${escapeHtml(brand.website)} | ${escapeHtml(brand.phoneDisplay)}</div>
    </div>
  </div>

  <main class="document-flow">
    <div class="full-bleed-header">
      <div class="header-left">
        ${renderBrandEmblemHtml(40)}
        <div>
          <div class="header-brand-title">AL RAMLAH</div>
          <div class="header-brand-sub">TRAVELS</div>
        </div>
      </div>
      <div class="header-right">
        <div class="header-doc-title">${escapeHtml(input.quoteCode)}</div>
        <div class="header-doc-sub">Bespoke Quotation &amp; Comparison</div>
      </div>
    </div>

    ${validLabel ? `<div class="valid-banner"><span>Rate Validity &amp; Seat Hold Notice</span><span>Valid Until ${escapeHtml(validLabel)} (PKT)</span></div>` : ""}

    <h1>${escapeHtml(input.title)}</h1>
    <p class="intro-lead">${escapeHtml(input.customerNotes?.trim() || `Prepared exclusively for ${input.customerName} (${paxSummary}). All totals below are shown in PKR with side-by-side option comparisons.`)}</p>

    <div class="section-label">Client &amp; Traveler Summary</div>
    <div class="overview-grid">
      <div class="info-card">
        <div class="info-card-label">Client / Family Name</div>
        <div class="info-card-value">${escapeHtml(input.customerName)}</div>
        <div class="info-card-sub">Quote Ref: ${escapeHtml(input.quoteCode)}</div>
      </div>
      <div class="info-card">
        <div class="info-card-label">Duration &amp; Dates</div>
        <div class="info-card-value">${escapeHtml(input.durationLabel ?? "Custom")}</div>
        <div class="info-card-sub">${escapeHtml(input.travelDatesLabel ?? "Dates as specified")}</div>
      </div>
      <div class="info-card">
        <div class="info-card-label">Travelers</div>
        <div class="info-card-value">${escapeHtml(`${totalTravellers} ${totalTravellers === 1 ? "Traveler" : "Travelers"}`)}</div>
        <div class="info-card-sub">${escapeHtml(paxSummary)}</div>
      </div>
    </div>

    ${
      sortedOpts.length > 0
        ? `<div class="section-label">Side-by-Side Option Comparison</div>
           <table class="compare-table">
             <thead><tr><th>Option</th><th>Airline</th><th>Hotels &amp; Nights</th><th style="text-align:right;">Total (PKR)</th><th style="text-align:right;">Delta vs Lowest</th></tr></thead>
             <tbody>${comparisonBodyRows}</tbody>
           </table>`
        : ""
    }

    ${optionSectionsHtml}

    ${bankBoxHtml}

    <div class="contact-card">
      <div class="contact-left">
        ${renderBrandEmblemHtml(54)}
        <div class="contact-brand">AL RAMLAH</div>
        <div class="contact-subbrand">TRAVELS</div>
      </div>
      <div class="contact-right">
        <div><div class="c-label">Call / WhatsApp</div><div class="c-val">${escapeHtml(brand.phoneDisplay)}</div></div>
        <div><div class="c-label">Email &amp; Website</div><div class="c-val">${escapeHtml(brand.email ?? "alramlahtravels@gmail.com")}<br>${escapeHtml(brand.website)}</div></div>
        <div style="grid-column: span 2;"><div class="c-label">Lahore Cantt HQ Address</div><div class="c-val">${escapeHtml(brand.address)}</div></div>
        ${safeShareUrl ? `<div style="grid-column: span 2;"><div class="c-label">Online Quote Link</div><div class="c-val"><a href="${safeShareUrl}" style="color:#E2C58A;text-decoration:none;">${escapeHtml(input.shareUrl ?? "")}</a></div></div>` : ""}
      </div>
      ${qrSvg ? `<div class="contact-qr">${qrSvg}</div>` : ""}
    </div>
  </main>
</body>
</html>`
}
