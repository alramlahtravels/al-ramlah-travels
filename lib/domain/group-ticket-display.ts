import type {
  FlightSegmentJson,
  FlightSegmentsJson,
} from "@/db/schema/jsonb-parsers"
import { formatPkr } from "@/components/public/public-utils"
import {
  formatFlightStopSummary,
  type FlightStopSummaryDisplay,
} from "@/components/seo/umrah-pricing-helpers"
import {
  diffDaysIso,
  formatDisplayDate,
  formatShortDisplayDate,
} from "@/lib/domain/date-formatters"
import type {
  PublicGroupTicketCategory,
  PublicGroupTicketDto,
} from "@/lib/seo/public-queries"
import {
  buildValidCorridorRouteSlug,
  resolveAirportDirectoryEntry,
} from "@/lib/seo/slugs"
import {
  formatAirlineShortName,
  maskPublicVendorCode,
  resolveMatchedTicketOffer,
  type ResolvedTicketOfferMatch,
} from "@/lib/umrah/display-formatters"

export const SAUDI_CORRIDOR_CODES: ReadonlySet<string> = new Set([
  "JED",
  "MED",
  "RUH",
  "DMM",
  "ELQ",
  "TUU",
  "TIF",
  "YNB",
  "GIZ",
  "AHB",
  "HAS",
  "ABT",
])

export const STANDARD_ORIGIN_ORDER: ReadonlyArray<string> = [
  "LHE",
  "KHI",
  "ISB",
  "MUX",
  "SKT",
  "LYP",
  "PEW",
  "UET",
  "DGK",
  "RYK",
  "GWD",
  "SKZ",
  "BHV",
]

export const STANDARD_DEST_ORDER: ReadonlyArray<string> = [
  "JED",
  "MED",
  "RUH",
  "DMM",
  "ELQ",
  "TUU",
  "TIF",
  "YNB",
  "GIZ",
  "AHB",
  "HAS",
  "ABT",
  "DXB",
  "SHJ",
  "AUH",
  "RKT",
  "AAN",
  "FJR",
  "MCT",
  "SLL",
  "OHS",
  "BAH",
  "DOH",
  "KWI",
  "IST",
  "LHR",
  "MAN",
  "BHX",
  "EDI",
]

export type GroupTicketSectorPresetKey =
  | "umrah"
  | "ksa_one_way"
  | "uae_gulf"
  | "uk_other"
  | "all"

export type GroupTicketTripFilterKey = "all" | "return" | "oneway"
export type FlightSearchTripMode = "return" | "oneway" | "multicity"
export type FlightCabinClassKey =
  | "economy"
  | "premium_economy"
  | "business"
  | "first"

export interface FlightMultiCityLeg {
  readonly id: string
  readonly originCode: string | null
  readonly destinationCode: string | null
  readonly departureDate: string
}

export const FLIGHT_CABIN_CLASS_DEFINITIONS: ReadonlyArray<{
  readonly key: FlightCabinClassKey
  readonly label: string
  readonly shortLabel: string
  readonly isInstantGroupSupported: boolean
}> = [
  {
    key: "economy",
    label: "Economy",
    shortLabel: "Economy",
    isInstantGroupSupported: true,
  },
  {
    key: "premium_economy",
    label: "Premium Economy",
    shortLabel: "Premium Eco",
    isInstantGroupSupported: false,
  },
  {
    key: "business",
    label: "Business Class",
    shortLabel: "Business",
    isInstantGroupSupported: false,
  },
  {
    key: "first",
    label: "First Class",
    shortLabel: "First",
    isInstantGroupSupported: false,
  },
]

export function normalizeCabinClassParam(
  raw: string | null | undefined
): FlightCabinClassKey {
  const val = (raw ?? "").trim().toLowerCase()
  if (val === "premium_economy" || val === "premium") return "premium_economy"
  if (val === "business") return "business"
  if (val === "first") return "first"
  return "economy"
}

export function normalizeTripModeParam(
  rawTrip: string | null | undefined,
  rawLegacyCategory?: string | null
): FlightSearchTripMode | undefined {
  const trip = (rawTrip ?? "").trim().toLowerCase()
  if (trip === "return" || trip === "roundtrip") return "return"
  if (trip === "oneway" || trip === "one_way" || trip === "one-way") {
    return "oneway"
  }
  if (trip === "multicity" || trip === "multi_city" || trip === "multi-city") {
    return "multicity"
  }
  const cat = (rawLegacyCategory ?? "").trim().toLowerCase()
  if (
    cat === "ksa_one_way" ||
    cat === "uae_one_way" ||
    cat === "gulf_other" ||
    cat === "uae_gulf"
  ) {
    return "oneway"
  }
  if (cat === "umrah") return "return"
  return undefined
}

export function resolveDefaultTripMode(
  tickets: ReadonlyArray<{ readonly isRoundTrip: boolean }>,
  options?: {
    readonly initialTrip?: string | null
    readonly initialCategory?: string | null
  }
): FlightSearchTripMode {
  const explicit = normalizeTripModeParam(
    options?.initialTrip,
    options?.initialCategory
  )
  if (explicit) return explicit
  const hasReturn = tickets.some((t) => t.isRoundTrip)
  if (hasReturn) return "return"
  if (tickets.length > 0) return "oneway"
  return "return"
}

export function formatPassengersAndCabinSummary(
  party: GroupTicketPartyCounts,
  cabin: FlightCabinClassKey
): string {
  const total =
    Math.max(1, Math.floor(party.adults)) +
    Math.max(0, Math.floor(party.children)) +
    Math.max(0, Math.floor(party.infants))
  const paxLabel = `${total} ${total === 1 ? "Passenger" : "Passengers"}`
  const cabinDef = FLIGHT_CABIN_CLASS_DEFINITIONS.find((c) => c.key === cabin)
  return `${paxLabel}, ${cabinDef?.shortLabel ?? "Economy"}`
}
export type GroupTicketSortKey =
  | "best_value"
  | "lowest_fare"
  | "earliest"
  | "direct_first"
export type GroupTicketViewMode = "cards" | "table"
export type GroupTicketStopsFilterKey =
  | "any"
  | "direct"
  | "one_stop"
  | "two_plus"
export type DepartureTimeWindowKey =
  | "early_morning"
  | "morning"
  | "afternoon"
  | "evening"
export type StayDurationBucketKey =
  | "up_to_10"
  | "11_to_15"
  | "16_to_21"
  | "22_plus"

export interface GroupTicketPartyCounts {
  readonly adults: number
  readonly children: number
  readonly infants: number
}

export const SECTOR_PRESET_DEFINITIONS: ReadonlyArray<{
  readonly key: GroupTicketSectorPresetKey
  readonly label: string
}> = [
  { key: "umrah", label: "Umrah Return" },
  { key: "ksa_one_way", label: "KSA One-Way" },
  { key: "uae_gulf", label: "UAE & Gulf" },
  { key: "uk_other", label: "UK" },
  { key: "all", label: "All" },
]

export const TICKET_CATEGORY_BADGE_LABELS: Readonly<
  Record<PublicGroupTicketCategory, string>
> = {
  umrah: "Umrah Return",
  ksa_one_way: "KSA One-Way",
  uae_one_way: "UAE One-Way",
  gulf_other: "Gulf",
  uk_other: "UK",
}

export const DEPARTURE_TIME_WINDOW_DEFINITIONS: ReadonlyArray<{
  readonly key: DepartureTimeWindowKey
  readonly label: string
  readonly rangeLabel: string
}> = [
  { key: "early_morning", label: "Early Morning", rangeLabel: "00:00 - 06:00" },
  { key: "morning", label: "Morning", rangeLabel: "06:00 - 12:00" },
  { key: "afternoon", label: "Afternoon", rangeLabel: "12:00 - 18:00" },
  { key: "evening", label: "Evening", rangeLabel: "18:00 - 24:00" },
]

export const STAY_DURATION_BUCKET_DEFINITIONS: ReadonlyArray<{
  readonly key: StayDurationBucketKey
  readonly label: string
}> = [
  { key: "up_to_10", label: "Up to 10 Days" },
  { key: "11_to_15", label: "11 to 15 Days" },
  { key: "16_to_21", label: "16 to 21 Days" },
  { key: "22_plus", label: "22+ Days" },
]

export const MIN_SEATS_CHIP_OPTIONS: ReadonlyArray<number> = [1, 2, 4, 6, 10]

export function resolveDefaultSectorPreset(
  tickets: ReadonlyArray<{ readonly category: PublicGroupTicketCategory }>,
  options?: {
    readonly lockedOrigin?: string | null
    readonly lockedDestination?: string | null
  }
): GroupTicketSectorPresetKey {
  if (options?.lockedOrigin?.trim() || options?.lockedDestination?.trim()) {
    return "all"
  }
  const hasActiveUmrah = tickets.some((t) => t.category === "umrah")
  return hasActiveUmrah ? "umrah" : "all"
}

export function normalizeSectorPresetParam(
  raw: string | null | undefined
): GroupTicketSectorPresetKey | undefined {
  if (!raw) return undefined
  const val = raw.trim().toLowerCase()
  if (val === "umrah") return "umrah"
  if (val === "ksa_one_way") return "ksa_one_way"
  if (val === "uae_gulf" || val === "uae_one_way" || val === "gulf_other") {
    return "uae_gulf"
  }
  if (val === "uk_other" || val === "uk") return "uk_other"
  if (val === "all") return "all"
  return undefined
}

export function matchesSectorPreset(
  ticketCategory: PublicGroupTicketCategory,
  preset: GroupTicketSectorPresetKey | PublicGroupTicketCategory
): boolean {
  if (preset === "all") return true
  if (preset === "uae_gulf") {
    return ticketCategory === "uae_one_way" || ticketCategory === "gulf_other"
  }
  return ticketCategory === preset
}

export function computeCatalogSectorCounts(
  tickets: ReadonlyArray<{ readonly category: PublicGroupTicketCategory }>
): Record<GroupTicketSectorPresetKey, number> {
  const counts: Record<GroupTicketSectorPresetKey, number> = {
    umrah: 0,
    ksa_one_way: 0,
    uae_gulf: 0,
    uk_other: 0,
    all: tickets.length,
  }
  for (const ticket of tickets) {
    if (ticket.category === "umrah") counts.umrah += 1
    else if (ticket.category === "ksa_one_way") counts.ksa_one_way += 1
    else if (
      ticket.category === "uae_one_way" ||
      ticket.category === "gulf_other"
    ) {
      counts.uae_gulf += 1
    } else if (ticket.category === "uk_other") {
      counts.uk_other += 1
    }
  }
  return counts
}

export interface ResolvedAirportOptionDisplay {
  readonly code: string
  readonly cityName: string
  readonly airportName: string
  readonly country: string
  readonly label: string
  readonly searchText: string
}

/**
 * Resolves airport city and label strictly from `resolveAirportDirectoryEntry`
 * (`page.tsx` strips `ticket.departureCity` for RSC payload efficiency).
 */
export function resolveAirportOptionDisplay(
  rawCode: string | null | undefined
): ResolvedAirportOptionDisplay {
  const code = (rawCode ?? "").trim().toUpperCase()
  const entry = resolveAirportDirectoryEntry(code)
  if (!entry) {
    return {
      code,
      cityName: code,
      airportName: code,
      country: "",
      label: code,
      searchText: code.toLowerCase(),
    }
  }
  const label = `${entry.cityName} (${entry.code})`
  return {
    code: entry.code,
    cityName: entry.cityName,
    airportName: entry.airportName,
    country: entry.country,
    label,
    searchText:
      `${entry.cityName} ${entry.code} ${entry.airportName} ${entry.country}`.toLowerCase(),
  }
}

export function isSaudiCorridorTicket(
  originCode: string,
  destinationCode: string
): boolean {
  const origin = originCode.trim().toUpperCase()
  const dest = destinationCode.trim().toUpperCase()
  return SAUDI_CORRIDOR_CODES.has(origin) || SAUDI_CORRIDOR_CODES.has(dest)
}

export function formatFlightTime(rawTime: string | null | undefined): string {
  const trimmed = (rawTime ?? "").trim()
  if (!trimmed) return ""
  return trimmed.replace(/(\b\d{1,2}:\d{2}):00\b/g, "$1")
}

export function formatFlightDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "Schedule pending"
  const trimmed = isoDate.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return formatDisplayDate(trimmed, "Schedule pending")
  }
  const dmyMatch =
    /^(\d{1,2})-([A-Za-z]{3})-(\d{4})(?:\s+(\d{1,2}:\d{2})(?::00)?)?$/.exec(
      trimmed
    )
  if (dmyMatch) {
    const day = dmyMatch[1]!.padStart(2, "0")
    const month = dmyMatch[2]!
    const year = dmyMatch[3]!
    const time = dmyMatch[4]
    return time
      ? `${day} ${month} ${year} (${time})`
      : `${day} ${month} ${year}`
  }
  return trimmed.replace(/(\b\d{1,2}:\d{2}):00\b/g, "$1")
}

export function parseClockMinutes(
  rawTime: string | null | undefined
): number | null {
  const cleaned = formatFlightTime(rawTime)
  if (!cleaned) return null
  const amPmMatch = /^(\d{1,2}):(\d{2})\s*([AaPp][Mm])$/.exec(cleaned)
  if (amPmMatch) {
    let hour = Number(amPmMatch[1])
    const minute = Number(amPmMatch[2])
    const meridiem = amPmMatch[3]!.toUpperCase()
    if (
      !Number.isInteger(hour) ||
      !Number.isInteger(minute) ||
      hour < 1 ||
      hour > 12 ||
      minute < 0 ||
      minute > 59
    ) {
      return null
    }
    if (meridiem === "AM") {
      if (hour === 12) hour = 0
    } else if (hour !== 12) {
      hour += 12
    }
    return hour * 60 + minute
  }

  const h24Match = /^(\d{1,2}):(\d{2})$/.exec(cleaned)
  if (!h24Match) return null
  const hour = Number(h24Match[1])
  const minute = Number(h24Match[2])
  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null
  }
  return hour * 60 + minute
}

const STATIC_AIRPORT_UTC_OFFSET_MINUTES: Readonly<Record<string, number>> = {
  // Pakistan (PKT UTC+5)
  LHE: 300,
  KHI: 300,
  ISB: 300,
  MUX: 300,
  SKT: 300,
  LYP: 300,
  PEW: 300,
  UET: 300,
  DGK: 300,
  RYK: 300,
  GWD: 300,
  SKZ: 300,
  BHV: 300,
  // Saudi Arabia (AST UTC+3)
  JED: 180,
  MED: 180,
  RUH: 180,
  DMM: 180,
  ELQ: 180,
  TUU: 180,
  TIF: 180,
  YNB: 180,
  GIZ: 180,
  AHB: 180,
  HAS: 180,
  ABT: 180,
  // UAE & Oman (GST UTC+4)
  DXB: 240,
  SHJ: 240,
  AUH: 240,
  RKT: 240,
  AAN: 240,
  FJR: 240,
  MCT: 240,
  SLL: 240,
  OHS: 240,
  // Bahrain, Qatar, Kuwait (UTC+3)
  BAH: 180,
  DOH: 180,
  KWI: 180,
  // Turkey (TRT UTC+3 permanent)
  IST: 180,
  SAW: 180,
}

const UK_AIRPORT_CODES: ReadonlySet<string> = new Set([
  "LHR",
  "MAN",
  "BHX",
  "EDI",
  "LGW",
  "STN",
  "LTN",
])

let londonOffsetFormatter: Intl.DateTimeFormat | null = null

function getEuropeLondonOffsetMinutes(
  isoDate: string | null | undefined,
  clockMinutes: number | null | undefined
): number {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return 0
  }
  const [yStr, mStr, dStr] = isoDate.split("-")
  const year = Number(yStr)
  const month = Number(mStr)
  const day = Number(dStr)
  if (!year || !month || !day) return 0
  const mins = typeof clockMinutes === "number" ? clockMinutes : 720
  const hour = Math.floor(mins / 60)
  const minute = mins % 60
  const probeUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0))
  try {
    if (!londonOffsetFormatter) {
      londonOffsetFormatter = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/London",
        timeZoneName: "shortOffset",
      })
    }
    const tzPart = londonOffsetFormatter
      .formatToParts(probeUtc)
      .find((part) => part.type === "timeZoneName")?.value
    if (!tzPart || tzPart === "GMT" || tzPart === "UTC") return 0
    const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(tzPart)
    if (!match) return 0
    const sign = match[1] === "-" ? -1 : 1
    const hrs = Number(match[2])
    const mns = match[3] ? Number(match[3]) : 0
    return sign * (hrs * 60 + mns)
  } catch {
    return 0
  }
}

export function resolveAirportUtcOffsetMinutes(
  iataCode: string | null | undefined,
  isoDate?: string | null,
  clockMinutes?: number | null
): number | null {
  const code = (iataCode ?? "").trim().toUpperCase()
  if (!code) return null
  const staticOffset = STATIC_AIRPORT_UTC_OFFSET_MINUTES[code]
  if (typeof staticOffset === "number") return staticOffset
  if (UK_AIRPORT_CODES.has(code)) {
    return getEuropeLondonOffsetMinutes(isoDate, clockMinutes)
  }
  const directoryEntry = resolveAirportDirectoryEntry(code)
  if (!directoryEntry) return null
  if (directoryEntry.country === "Pakistan") return 300
  if (directoryEntry.country === "Saudi Arabia") return 180
  if (
    directoryEntry.country === "United Arab Emirates" ||
    directoryEntry.country === "Oman"
  ) {
    return 240
  }
  if (
    directoryEntry.country === "Bahrain" ||
    directoryEntry.country === "Qatar" ||
    directoryEntry.country === "Kuwait" ||
    directoryEntry.country === "Turkey"
  ) {
    return 180
  }
  if (directoryEntry.country === "United Kingdom") {
    return getEuropeLondonOffsetMinutes(isoDate, clockMinutes)
  }
  return null
}

export function computeFlightDurationMinutes(params: {
  readonly originCode: string
  readonly destinationCode: string
  readonly departureDate: string | null | undefined
  readonly departureTime: string | null | undefined
  readonly arrivalDate?: string | null
  readonly arrivalTime: string | null | undefined
  readonly arrivesNextDay?: boolean
}): number | null {
  const depDate = (params.departureDate ?? "").trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(depDate)) return null

  const depMins = parseClockMinutes(params.departureTime)
  const arrMins = parseClockMinutes(params.arrivalTime)
  if (depMins === null || arrMins === null) return null

  const arrDateRaw = (params.arrivalDate ?? "").trim()
  const hasValidArrDate = /^\d{4}-\d{2}-\d{2}$/.test(arrDateRaw)

  let dayDelta = 0
  if (hasValidArrDate) {
    dayDelta = diffDaysIso(depDate, arrDateRaw)
    if (dayDelta < 0) return null
  } else if (params.arrivesNextDay) {
    dayDelta = 1
  }

  const resolvedArrDate = hasValidArrDate ? arrDateRaw : depDate
  const originOffset = resolveAirportUtcOffsetMinutes(
    params.originCode,
    depDate,
    depMins
  )
  const destOffset = resolveAirportUtcOffsetMinutes(
    params.destinationCode,
    resolvedArrDate,
    arrMins
  )
  if (originOffset === null || destOffset === null) return null

  const depUtcMinutes = depMins - originOffset
  const arrUtcMinutes = dayDelta * 1440 + arrMins - destOffset
  const duration = arrUtcMinutes - depUtcMinutes

  if (!Number.isFinite(duration) || duration <= 0 || duration > 48 * 60) {
    return null
  }
  return duration
}

export function formatDurationMinutes(
  minutes: number | null | undefined
): string | null {
  if (
    typeof minutes !== "number" ||
    !Number.isFinite(minutes) ||
    minutes <= 0
  ) {
    return null
  }
  const rounded = Math.round(minutes)
  const hours = Math.floor(rounded / 60)
  const mins = rounded % 60
  if (hours <= 0) return `${mins}m`
  if (mins === 0) return `${hours}h`
  return `${hours}h ${mins}m`
}

export function classifyDepartureTimeWindow(
  rawTime: string | null | undefined
): DepartureTimeWindowKey | null {
  const mins = parseClockMinutes(rawTime)
  if (mins === null) return null
  if (mins < 360) return "early_morning"
  if (mins < 720) return "morning"
  if (mins < 1080) return "afternoon"
  return "evening"
}

export function computeTicketStayDays(ticket: {
  readonly isRoundTrip: boolean
  readonly outboundDate: string | null | undefined
  readonly returnDate: string | null | undefined
}): number | null {
  if (!ticket.isRoundTrip) return null
  const out = (ticket.outboundDate ?? "").trim()
  const ret = (ticket.returnDate ?? "").trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out) || !/^\d{4}-\d{2}-\d{2}$/.test(ret)) {
    return null
  }
  const delta = diffDaysIso(out, ret)
  return Number.isFinite(delta) && delta > 0 ? delta : null
}

export function classifyStayDurationBucket(
  stayDays: number | null | undefined
): StayDurationBucketKey | null {
  if (
    typeof stayDays !== "number" ||
    !Number.isFinite(stayDays) ||
    stayDays <= 0
  ) {
    return null
  }
  if (stayDays <= 10) return "up_to_10"
  if (stayDays <= 15) return "11_to_15"
  if (stayDays <= 21) return "16_to_21"
  return "22_plus"
}

function formatSingleLegBaggage(first: number, second: number): string {
  if (second <= 10) {
    return `${first} kg checked + ${second} kg cabin`
  }
  return `${first} + ${second} kg`
}

function extractCabinKgFromAllowance(
  allowance: string | null | undefined
): number | null {
  const trimmed = (allowance ?? "").trim()
  if (!trimmed) return null
  const singleMatch =
    /^\s*(\d+)\s*(?:k?g)?\s*\+\s*(\d+)\s*(?:k?g)?\s*$/i.exec(trimmed)
  if (singleMatch) {
    const second = Number(singleMatch[2])
    if (Number.isFinite(second) && second > 0 && second <= 12) {
      return second
    }
  }
  const cabinTextMatch = /(\d+)\s*k?g\s*(?:cabin|hand\s*carry)/i.exec(trimmed)
  if (cabinTextMatch) {
    const cabin = Number(cabinTextMatch[1])
    if (Number.isFinite(cabin) && cabin > 0 && cabin <= 15) {
      return cabin
    }
  }
  return null
}

export function hasCheckedBaggageIncluded(
  allowance: string | null | undefined,
  outboundBaggageKg?: number | null,
  returnBaggageKg?: number | null
): boolean {
  const hasOutKg =
    typeof outboundBaggageKg === "number" && Number.isFinite(outboundBaggageKg)
  const hasRetKg =
    typeof returnBaggageKg === "number" && Number.isFinite(returnBaggageKg)
  if (hasOutKg || hasRetKg) {
    return (outboundBaggageKg ?? 0) > 0 || (returnBaggageKg ?? 0) > 0
  }

  const text = (allowance ?? "").trim().toLowerCase()
  if (!text) return false
  if (
    text === "-" ||
    text.startsWith("-kg") ||
    text.startsWith("- kg") ||
    /^[-–—]+\s*kg\b/.test(text) ||
    text === "0 kg" ||
    text === "0kg" ||
    text === "no bag" ||
    text === "no baggage" ||
    text.includes("hand carry only") ||
    text.includes("cabin only") ||
    text.includes("no checked")
  ) {
    return false
  }
  const plusMatch = /^(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)/.exec(text)
  if (plusMatch) {
    const checkedKg = Number(plusMatch[1])
    return Number.isFinite(checkedKg) && checkedKg > 0
  }
  const leadingNumMatch = /^(\d+(?:\.\d+)?)\s*k?g\b/.exec(text)
  if (leadingNumMatch) {
    const kg = Number(leadingNumMatch[1])
    return Number.isFinite(kg) && kg > 0
  }
  const anyPositiveNum = /(\d+(?:\.\d+)?)/.exec(text)
  if (anyPositiveNum) {
    const kg = Number(anyPositiveNum[1])
    return Number.isFinite(kg) && kg > 0
  }
  return false
}

export function formatTicketBaggageLabel(
  allowance: string | null | undefined,
  options?: {
    readonly outboundBaggageKg?: number | null
    readonly returnBaggageKg?: number | null
    readonly isRoundTrip?: boolean
  }
): string {
  const hasOutKg =
    typeof options?.outboundBaggageKg === "number" &&
    Number.isFinite(options.outboundBaggageKg)
  const hasRetKg =
    options?.isRoundTrip !== false &&
    typeof options?.returnBaggageKg === "number" &&
    Number.isFinite(options.returnBaggageKg)
  const cabinKg = extractCabinKgFromAllowance(allowance)

  if (hasOutKg || hasRetKg) {
    const outKg = hasOutKg ? Math.max(0, options!.outboundBaggageKg!) : null
    const retKg = hasRetKg ? Math.max(0, options!.returnBaggageKg!) : null

    if (outKg !== null && retKg !== null && outKg !== retKg) {
      if (outKg === 0 && retKg === 0) {
        return cabinKg ? `${cabinKg} kg cabin only` : "Hand carry only"
      }
      if (cabinKg) {
        return `Out ${outKg}+${cabinKg} kg / Ret ${retKg}+${cabinKg} kg`
      }
      return `Out ${outKg} kg / Ret ${retKg} kg`
    }

    const effectiveKg = outKg ?? retKg ?? 0
    if (effectiveKg <= 0) {
      return cabinKg ? `${cabinKg} kg cabin only` : "Hand carry only"
    }
    if (cabinKg) {
      return formatSingleLegBaggage(effectiveKg, cabinKg)
    }
    return `${effectiveKg} kg checked`
  }

  const trimmed = (allowance ?? "").trim()
  if (!trimmed) return "Standard Baggage"
  const singleMatch =
    /^\s*(\d+)\s*(?:k?g)?\s*\+\s*(\d+)\s*(?:k?g)?\s*$/i.exec(trimmed)
  if (singleMatch) {
    const first = Number(singleMatch[1])
    const second = Number(singleMatch[2])
    if (Number.isFinite(first) && Number.isFinite(second)) {
      return formatSingleLegBaggage(first, second)
    }
  }
  const dualMatch =
    /^\s*(\d+)\s*(?:k?g)?\s*\+\s*(\d+)\s*(?:k?g)?[\s,/]+(\d+)\s*(?:k?g)?\s*\+\s*(\d+)\s*(?:k?g)?\s*$/i.exec(
      trimmed
    )
  if (dualMatch) {
    const a1 = Number(dualMatch[1])
    const a2 = Number(dualMatch[2])
    const b1 = Number(dualMatch[3])
    const b2 = Number(dualMatch[4])
    if (
      Number.isFinite(a1) &&
      Number.isFinite(a2) &&
      Number.isFinite(b1) &&
      Number.isFinite(b2)
    ) {
      if (a1 === b1 && a2 === b2) {
        return formatSingleLegBaggage(a1, a2)
      }
      return `Out ${a1}+${a2} kg / Ret ${b1}+${b2} kg`
    }
  }
  return trimmed
}

export interface DetailedBaggageBreakdown {
  readonly summaryLabel: string
  readonly outboundCheckedLabel: string
  readonly returnCheckedLabel: string | null
  readonly cabinLabel: string
  readonly hasCheckedBaggage: boolean
  readonly isAsymmetric: boolean
}

export function deriveDetailedBaggageBreakdown(params: {
  readonly allowance: string | null | undefined
  readonly outboundBaggageKg?: number | null
  readonly returnBaggageKg?: number | null
  readonly isRoundTrip: boolean
}): DetailedBaggageBreakdown {
  const summaryLabel = formatTicketBaggageLabel(params.allowance, {
    outboundBaggageKg: params.outboundBaggageKg,
    returnBaggageKg: params.returnBaggageKg,
    isRoundTrip: params.isRoundTrip,
  })
  const hasCheckedBaggage = hasCheckedBaggageIncluded(
    params.allowance,
    params.outboundBaggageKg,
    params.isRoundTrip ? params.returnBaggageKg : null
  )
  const cabinKg = extractCabinKgFromAllowance(params.allowance)
  const cabinLabel = cabinKg
    ? `${cabinKg} kg hand carry`
    : "7 kg standard cabin policy (subject to carrier)"

  const hasOutKg =
    typeof params.outboundBaggageKg === "number" &&
    Number.isFinite(params.outboundBaggageKg)
  const hasRetKg =
    params.isRoundTrip &&
    typeof params.returnBaggageKg === "number" &&
    Number.isFinite(params.returnBaggageKg)

  if (hasOutKg || hasRetKg) {
    const outKg = hasOutKg ? Math.max(0, params.outboundBaggageKg!) : null
    const retKg = hasRetKg ? Math.max(0, params.returnBaggageKg!) : null
    const isAsymmetric = Boolean(
      params.isRoundTrip && outKg !== null && retKg !== null && outKg !== retKg
    )
    const outboundCheckedLabel =
      outKg !== null
        ? outKg > 0
          ? `${outKg} kg checked`
          : "Hand carry only"
        : retKg !== null && retKg > 0
          ? `${retKg} kg checked`
          : summaryLabel
    const returnCheckedLabel = params.isRoundTrip
      ? retKg !== null
        ? retKg > 0
          ? `${retKg} kg checked`
          : "Hand carry only"
        : outboundCheckedLabel
      : null
    return {
      summaryLabel,
      outboundCheckedLabel,
      returnCheckedLabel,
      cabinLabel,
      hasCheckedBaggage,
      isAsymmetric,
    }
  }

  const trimmed = (params.allowance ?? "").trim()
  const dualMatch =
    /^\s*(\d+)\s*(?:k?g)?\s*\+\s*(\d+)\s*(?:k?g)?[\s,/]+(\d+)\s*(?:k?g)?\s*\+\s*(\d+)\s*(?:k?g)?\s*$/i.exec(
      trimmed
    )
  if (dualMatch) {
    const outKg = Number(dualMatch[1])
    const retKg = Number(dualMatch[3])
    return {
      summaryLabel,
      outboundCheckedLabel: `${outKg} kg checked`,
      returnCheckedLabel: params.isRoundTrip ? `${retKg} kg checked` : null,
      cabinLabel: `${Number(dualMatch[2])} kg hand carry`,
      hasCheckedBaggage,
      isAsymmetric: params.isRoundTrip && outKg !== retKg,
    }
  }

  return {
    summaryLabel,
    outboundCheckedLabel: summaryLabel,
    returnCheckedLabel: params.isRoundTrip ? summaryLabel : null,
    cabinLabel,
    hasCheckedBaggage,
    isAsymmetric: false,
  }
}

export interface TimelineSegmentDisplay {
  readonly leg: number
  readonly flightNumber: string
  readonly originCode: string
  readonly originCityName: string
  readonly destinationCode: string
  readonly destinationCityName: string
  readonly departureDate: string
  readonly departureTime: string | null
  readonly arrivalDate: string | null
  readonly arrivalTime: string | null
  readonly arrivesNextDay: boolean
  readonly durationMinutes: number | null
  readonly durationLabel: string | null
  readonly layoverMinutesBefore: number | null
  readonly layoverLabelBefore: string | null
}

export interface DerivedFlightDirectionLeg {
  readonly flightNumber: string | null
  readonly originCode: string
  readonly originCityName: string
  readonly destinationCode: string
  readonly destinationCityName: string
  readonly departureDate: string | null
  readonly departureDateLabel: string
  readonly departureTime: string | null
  readonly arrivalTime: string | null
  readonly arrivesNextDay: boolean
  readonly durationMinutes: number | null
  readonly durationLabel: string | null
  readonly isDirect: boolean
  readonly stopsCount: number
  readonly stopBadgeLabel: string
  readonly viaCode: string | null
  readonly segments: ReadonlyArray<TimelineSegmentDisplay>
}

function buildDirectionLeg(params: {
  readonly rawSegments: ReadonlyArray<FlightSegmentJson> | null | undefined
  readonly fallbackOriginCode: string
  readonly fallbackDestinationCode: string
  readonly fallbackFlightNumber: string | null
  readonly fallbackDepartureDate: string | null
  readonly fallbackDepartureTime: string | null
  readonly fallbackArrivesNextDay: boolean
  readonly stopSummary: FlightStopSummaryDisplay
  readonly isReturnLeg: boolean
}): DerivedFlightDirectionLeg {
  const originDisplay = resolveAirportOptionDisplay(params.fallbackOriginCode)
  const destDisplay = resolveAirportOptionDisplay(
    params.fallbackDestinationCode
  )
  const depDate = params.fallbackDepartureDate?.trim() || null
  const depDateLabel = formatFlightDate(depDate)
  const rawSegs =
    Array.isArray(params.rawSegments) && params.rawSegments.length > 0
      ? params.rawSegments
      : null

  if (!rawSegs) {
    const depTime = formatFlightTime(params.fallbackDepartureTime) || null
    const stopCount = params.isReturnLeg
      ? params.stopSummary.returnLegs.length > 1
        ? params.stopSummary.returnLegs.length - 1
        : params.stopSummary.stopsCount
      : params.stopSummary.stopsCount
    const isDirect = stopCount === 0 && params.stopSummary.isDirect
    const stopBadgeLabel = isDirect
      ? "Non-stop"
      : params.stopSummary.badgeLabel

    const syntheticSegments: TimelineSegmentDisplay[] = depDate
      ? [
          {
            leg: 1,
            flightNumber: params.fallbackFlightNumber?.trim() || "TBA",
            originCode: originDisplay.code,
            originCityName: originDisplay.cityName,
            destinationCode: destDisplay.code,
            destinationCityName: destDisplay.cityName,
            departureDate: depDate,
            departureTime: depTime,
            arrivalDate: null,
            arrivalTime: null,
            arrivesNextDay: false,
            durationMinutes: null,
            durationLabel: null,
            layoverMinutesBefore: null,
            layoverLabelBefore: null,
          },
        ]
      : []

    return {
      flightNumber: params.fallbackFlightNumber?.trim() || null,
      originCode: originDisplay.code,
      originCityName: originDisplay.cityName,
      destinationCode: destDisplay.code,
      destinationCityName: destDisplay.cityName,
      departureDate: depDate,
      departureDateLabel: depDateLabel,
      departureTime: depTime,
      arrivalTime: null,
      arrivesNextDay: false,
      durationMinutes: null,
      durationLabel: null,
      isDirect,
      stopsCount: stopCount,
      stopBadgeLabel,
      viaCode: params.stopSummary.viaCode,
      segments: syntheticSegments,
    }
  }

  const firstSeg = rawSegs[0]! as FlightSegmentJson & {
    readonly from?: string
    readonly to?: string
  }
  const lastSeg = rawSegs[rawSegs.length - 1]! as FlightSegmentJson & {
    readonly from?: string
    readonly to?: string
  }
  const effectiveOrigin = resolveAirportOptionDisplay(
    firstSeg.originCode || firstSeg.from || params.fallbackOriginCode
  )
  const effectiveDest = resolveAirportOptionDisplay(
    lastSeg.destinationCode || lastSeg.to || params.fallbackDestinationCode
  )
  const firstDepDate = firstSeg.departureDate?.trim() || depDate
  const firstDepTime =
    formatFlightTime(firstSeg.departureTime ?? params.fallbackDepartureTime) ||
    null
  const lastArrTime = formatFlightTime(lastSeg.arrivalTime) || null
  const lastArrDate = lastSeg.arrivalDate?.trim() || null

  const rawNextDay = Boolean(
    lastSeg.arrivesNextDay ||
      params.fallbackArrivesNextDay ||
      (lastArrDate &&
        firstDepDate &&
        /^\d{4}-\d{2}-\d{2}$/.test(lastArrDate) &&
        /^\d{4}-\d{2}-\d{2}$/.test(firstDepDate) &&
        lastArrDate > firstDepDate)
  )
  // AC-4: next day +1 badge displayed ONLY when arrival time exists
  const arrivesNextDay = Boolean(lastArrTime && rawNextDay)

  const totalDurationMinutes = lastArrTime
    ? computeFlightDurationMinutes({
        originCode: effectiveOrigin.code,
        destinationCode: effectiveDest.code,
        departureDate: firstDepDate,
        departureTime: firstDepTime,
        arrivalDate: lastArrDate,
        arrivalTime: lastArrTime,
        arrivesNextDay: rawNextDay,
      })
    : null

  const timelineSegments: TimelineSegmentDisplay[] = rawSegs.map((rawSeg, idx) => {
    const seg = rawSeg as FlightSegmentJson & {
      readonly from?: string
      readonly to?: string
    }
    const segOrigin = resolveAirportOptionDisplay(
      seg.originCode || seg.from || params.fallbackOriginCode
    )
    const segDest = resolveAirportOptionDisplay(
      seg.destinationCode || seg.to || params.fallbackDestinationCode
    )
    const segDepTime = formatFlightTime(seg.departureTime) || null
    const segArrTime = formatFlightTime(seg.arrivalTime) || null
    const segDepDate = seg.departureDate?.trim() || firstDepDate || ""
    const segArrDate = seg.arrivalDate?.trim() || null
    const segRawNextDay = Boolean(
      seg.arrivesNextDay ||
        (segArrDate && segDepDate && segArrDate > segDepDate)
    )
    const segDuration = segArrTime
      ? computeFlightDurationMinutes({
          originCode: segOrigin.code,
          destinationCode: segDest.code,
          departureDate: segDepDate,
          departureTime: segDepTime,
          arrivalDate: segArrDate,
          arrivalTime: segArrTime,
          arrivesNextDay: segRawNextDay,
        })
      : null

    let layoverMinutesBefore: number | null = null
    if (idx > 0) {
      const prev = rawSegs[idx - 1]!
      const prevArrTime = formatFlightTime(prev.arrivalTime) || null
      const prevArrDate =
        prev.arrivalDate?.trim() || prev.departureDate?.trim() || firstDepDate
      if (prevArrTime && segDepTime && prevArrDate && segDepDate) {
        // Same transit airport -> compute wait time in local hub clock
        const wait = computeFlightDurationMinutes({
          originCode: segOrigin.code,
          destinationCode: segOrigin.code,
          departureDate: prevArrDate,
          departureTime: prevArrTime,
          arrivalDate: segDepDate,
          arrivalTime: segDepTime,
          arrivesNextDay: segDepDate > prevArrDate,
        })
        if (wait !== null && wait <= 24 * 60) {
          layoverMinutesBefore = wait
        }
      }
    }

    return {
      leg: idx + 1,
      flightNumber:
        seg.flightNumber?.trim() || params.fallbackFlightNumber?.trim() || "TBA",
      originCode: segOrigin.code,
      originCityName: segOrigin.cityName,
      destinationCode: segDest.code,
      destinationCityName: segDest.cityName,
      departureDate: segDepDate,
      departureTime: segDepTime,
      arrivalDate: segArrDate,
      arrivalTime: segArrTime,
      arrivesNextDay: Boolean(segArrTime && segRawNextDay),
      durationMinutes: segDuration,
      durationLabel: formatDurationMinutes(segDuration),
      layoverMinutesBefore,
      layoverLabelBefore: formatDurationMinutes(layoverMinutesBefore),
    }
  })

  const legStopsCount =
    rawSegs.length > 1
      ? rawSegs.length - 1
      : params.isReturnLeg
        ? 0
        : params.stopSummary.stopsCount
  const legViaCode =
    rawSegs.length > 1
      ? (
          firstSeg.destinationCode ||
          firstSeg.to ||
          params.stopSummary.viaCode ||
          ""
        )
          .trim()
          .toUpperCase() || null
      : params.isReturnLeg
        ? null
        : params.stopSummary.viaCode
  const legIsDirect = legStopsCount === 0
  const legStopBadgeLabel = legIsDirect
    ? "Non-stop"
    : legStopsCount === 1
      ? legViaCode
        ? `1-Stop via ${legViaCode}`
        : "1-Stop"
      : `${legStopsCount}-Stops`

  const combinedFlightNumbers = Array.from(
    new Set(
      rawSegs
        .map((s) => s.flightNumber?.trim())
        .filter((fn): fn is string => Boolean(fn))
    )
  ).join(" / ")

  return {
    flightNumber:
      combinedFlightNumbers || params.fallbackFlightNumber?.trim() || null,
    originCode: effectiveOrigin.code,
    originCityName: effectiveOrigin.cityName,
    destinationCode: effectiveDest.code,
    destinationCityName: effectiveDest.cityName,
    departureDate: firstDepDate,
    departureDateLabel: formatFlightDate(firstDepDate),
    departureTime: firstDepTime,
    arrivalTime: lastArrTime,
    arrivesNextDay,
    durationMinutes: totalDurationMinutes,
    durationLabel: formatDurationMinutes(totalDurationMinutes),
    isDirect: legIsDirect,
    stopsCount: legStopsCount,
    stopBadgeLabel: legStopBadgeLabel,
    viaCode: legViaCode,
    segments: timelineSegments,
  }
}

const LOCAL_AIRLINE_LOGO_IATA_CODES: ReadonlySet<string> = new Set([
  "9P",
  "EK",
  "ER",
  "F3",
  "FZ",
  "G9",
  "J9",
  "OV",
  "PA",
  "PF",
  "PK",
  "QR",
  "RX",
  "SV",
  "XY",
])

const KNOWN_CARRIER_NAME_PATTERNS: ReadonlyArray<{
  readonly pattern: RegExp
  readonly iataCode: string
}> = [
  { pattern: /\b(?:saudia|saudi\s+arabian)\b/i, iataCode: "SV" },
  { pattern: /\b(?:pakistan\s+international|pia)\b/i, iataCode: "PK" },
  { pattern: /\bair\s*blue\b/i, iataCode: "PA" },
  { pattern: /\bair\s+arabia\b/i, iataCode: "G9" },
  { pattern: /\bair\s*sial\b/i, iataCode: "PF" },
  { pattern: /\bserene\s*air\b/i, iataCode: "ER" },
  { pattern: /\bfly\s+jinnah\b/i, iataCode: "9P" },
  { pattern: /\bflynas\b/i, iataCode: "XY" },
  { pattern: /\bflyadeal\b/i, iataCode: "F3" },
  { pattern: /\bfly\s*dubai\b/i, iataCode: "FZ" },
  { pattern: /\bemirates\b/i, iataCode: "EK" },
  { pattern: /\bqatar\s+airways\b/i, iataCode: "QR" },
  { pattern: /\betihad\b/i, iataCode: "EY" },
  { pattern: /\bgulf\s+air\b/i, iataCode: "GF" },
  { pattern: /\boman\s+air\b/i, iataCode: "WY" },
  { pattern: /\bsalam\s*air\b/i, iataCode: "OV" },
  { pattern: /\bkuwait\s+airways\b/i, iataCode: "KU" },
  { pattern: /\bjazeera\b/i, iataCode: "J9" },
  { pattern: /\bturkish\s+airlines\b/i, iataCode: "TK" },
  { pattern: /\briyadh\s+air\b/i, iataCode: "RX" },
  { pattern: /\bbritish\s+airways\b/i, iataCode: "BA" },
]

export function inferCarrierIataCode(
  ticket: Pick<PublicGroupTicketDto, "airline" | "airlineNameSnapshot"> & {
    readonly outboundFlightNumber?: string | null
  }
): string | null {
  const explicitIata = ticket.airline?.iataCode?.trim().toUpperCase()
  if (explicitIata && /^[A-Z0-9]{2,3}$/.test(explicitIata)) {
    return explicitIata
  }

  const rawName = (
    ticket.airline?.name ??
    ticket.airlineNameSnapshot ??
    ""
  ).trim()
  for (const entry of KNOWN_CARRIER_NAME_PATTERNS) {
    if (entry.pattern.test(rawName)) {
      return entry.iataCode
    }
  }

  const flightNo = (ticket.outboundFlightNumber ?? "").trim().toUpperCase()
  const flightPrefixMatch =
    flightNo.match(/^([A-Z0-9]{2})\s*[- ]\s*\d{1,4}\b/) ??
    flightNo.match(/^([A-Z]{2})\d{2,4}\b/)
  if (flightPrefixMatch?.[1] && /[A-Z]/.test(flightPrefixMatch[1])) {
    return flightPrefixMatch[1]
  }

  return null
}

export function resolveCanonicalCarrierKey(
  ticket: Pick<PublicGroupTicketDto, "airline" | "airlineNameSnapshot"> & {
    readonly outboundFlightNumber?: string | null
  }
): string {
  const iata = inferCarrierIataCode(ticket)
  if (iata) {
    return iata
  }
  const rawName = (ticket.airline?.name ?? ticket.airlineNameSnapshot).trim()
  return formatAirlineShortName(rawName, null).toUpperCase()
}

export function isTicketFamilyEligible(ticket: PublicGroupTicketDto): boolean {
  if (ticket.allowsChildren !== false && ticket.allowsInfants !== false) {
    return true
  }
  if (ticket.hasChildFriendlyBackup) return true
  return (ticket.backupOffers ?? []).some(
    (b) => b.allowsChildren !== false && b.allowsInfants !== false
  )
}

export interface DerivedGroupTicketItem {
  readonly ticket: PublicGroupTicketDto
  readonly carrierKey: string
  readonly carrierFullName: string
  readonly carrierShortName: string
  readonly carrierIataCode: string | null
  readonly carrierLogoUrl: string | null
  readonly originCode: string
  readonly originCityName: string
  readonly destinationCode: string
  readonly destinationCityName: string
  readonly effectiveOffer: ResolvedTicketOfferMatch
  readonly maskedTicketCode: string
  readonly outboundBaggageKg: number | null
  readonly returnBaggageKg: number | null
  readonly baggage: DetailedBaggageBreakdown
  readonly outboundLeg: DerivedFlightDirectionLeg
  readonly returnLeg: DerivedFlightDirectionLeg | null
  readonly stayDays: number | null
  readonly stayBucket: StayDurationBucketKey | null
  readonly outboundTimeWindow: DepartureTimeWindowKey | null
  readonly childUnitRatePkr: number
  readonly infantUnitRatePkr: number
  readonly estimatedPartyTotalPkr: number
  readonly hasUnpricedInfant: boolean
  readonly showPartyTotal: boolean
  readonly isSoldOut: boolean
  readonly isScarcityWarning: boolean
  readonly eligible: boolean
  readonly unavailableReasonLabel: string | null
  readonly isSaudiCorridor: boolean
  readonly searchHaystack: string
}

export function deriveGroupTicketDisplay(
  ticket: PublicGroupTicketDto,
  party: GroupTicketPartyCounts,
  options?: {
    readonly hasPassengerOverride?: boolean
    readonly minSeatsFilter?: number
  }
): DerivedGroupTicketItem {
  const adults = Math.max(1, Math.floor(party.adults))
  const children = Math.max(0, Math.floor(party.children))
  const infants = Math.max(0, Math.min(adults, Math.floor(party.infants)))
  const partySeats = adults + children
  const neededSeats = Math.max(
    1,
    partySeats,
    Math.floor(options?.minSeatsFilter ?? 1)
  )

  const effectiveOffer = resolveMatchedTicketOffer(ticket, neededSeats, {
    children,
    infants,
  })

  const matchedBackup = effectiveOffer.isBackup
    ? (ticket.backupOffers ?? []).find(
        (b) => b.ticketId === effectiveOffer.ticketId
      )
    : undefined

  const outboundBaggageKg = effectiveOffer.isBackup
    ? (matchedBackup?.outboundBaggageKg ?? ticket.outboundBaggageKg ?? null)
    : (ticket.outboundBaggageKg ?? null)
  const returnBaggageKg = effectiveOffer.isBackup
    ? (matchedBackup?.returnBaggageKg ?? ticket.returnBaggageKg ?? null)
    : (ticket.returnBaggageKg ?? null)

  const baggage = deriveDetailedBaggageBreakdown({
    allowance: effectiveOffer.baggageAllowance,
    outboundBaggageKg,
    returnBaggageKg,
    isRoundTrip: ticket.isRoundTrip,
  })

  const effectiveSegments: FlightSegmentsJson | null =
    effectiveOffer.segments ?? ticket.segments ?? null

  const stopSummary = formatFlightStopSummary({
    isDirect: effectiveOffer.isDirect,
    stopsCount: effectiveOffer.stopsCount,
    viaAirportCode: effectiveOffer.viaAirportCode,
    segments: effectiveSegments,
  })

  const outboundLeg = buildDirectionLeg({
    rawSegments: effectiveSegments?.outbound,
    fallbackOriginCode: ticket.originCode,
    fallbackDestinationCode: ticket.destinationCode,
    fallbackFlightNumber: ticket.outboundFlightNumber,
    fallbackDepartureDate: ticket.outboundDate,
    fallbackDepartureTime: ticket.outboundTime,
    fallbackArrivesNextDay: ticket.outboundArrivesNextDay === true,
    stopSummary,
    isReturnLeg: false,
  })

  const returnLeg = ticket.isRoundTrip
    ? buildDirectionLeg({
        rawSegments: effectiveSegments?.return,
        fallbackOriginCode: ticket.destinationCode,
        fallbackDestinationCode: ticket.originCode,
        fallbackFlightNumber: ticket.returnFlightNumber,
        fallbackDepartureDate: ticket.returnDate,
        fallbackDepartureTime: ticket.returnTime,
        fallbackArrivesNextDay: ticket.returnArrivesNextDay === true,
        stopSummary,
        isReturnLeg: true,
      })
    : null

  const stayDays = computeTicketStayDays(ticket)
  const stayBucket = classifyStayDurationBucket(stayDays)
  const outboundTimeWindow = classifyDepartureTimeWindow(
    outboundLeg.departureTime ?? ticket.outboundTime
  )

  const childUnitRatePkr =
    effectiveOffer.allowsChildren === false
      ? 0
      : effectiveOffer.childPricePkr > 0
        ? effectiveOffer.childPricePkr
        : effectiveOffer.adultPricePkr

  const infantUnitRatePkr =
    effectiveOffer.allowsInfants === false
      ? 0
      : effectiveOffer.infantPricePkr > 0
        ? effectiveOffer.infantPricePkr
        : 0

  const hasUnpricedInfant =
    infants > 0 &&
    effectiveOffer.allowsInfants !== false &&
    effectiveOffer.infantPricePkr <= 0

  const estimatedPartyTotalPkr =
    effectiveOffer.adultPricePkr > 0
      ? adults * effectiveOffer.adultPricePkr +
        children * childUnitRatePkr +
        infants * infantUnitRatePkr
      : 0

  const totalTravelers = adults + children + infants
  const showPartyTotal = Boolean(
    effectiveOffer.eligible &&
      estimatedPartyTotalPkr > 0 &&
      (totalTravelers > 1 || options?.hasPassengerOverride)
  )

  const maxSeatPool = Math.max(
    ticket.status === "sold_out" ? 0 : Math.max(0, ticket.seatsRemaining),
    ...(ticket.backupOffers ?? []).map((b) => Math.max(0, b.seatsRemaining))
  )
  const isSoldOut = ticket.status === "sold_out" || maxSeatPool <= 0
  const eligible = !isSoldOut && effectiveOffer.eligible

  let unavailableReasonLabel: string | null = null
  if (isSoldOut) {
    unavailableReasonLabel = "Sold Out"
  } else if (!effectiveOffer.eligible) {
    if (
      effectiveOffer.ineligibilityReason === "adult_only_children" ||
      effectiveOffer.ineligibilityReason === "adult_only_infants"
    ) {
      unavailableReasonLabel = "Adults Only (12+)"
    } else {
      unavailableReasonLabel = `Requires ${neededSeats} seats · ${effectiveOffer.seatsRemaining} left`
    }
  }

  // AC-9: amber scarcity strictly when 1 <= seatsRemaining <= 3
  const isScarcityWarning =
    !isSoldOut &&
    effectiveOffer.seatsRemaining >= 1 &&
    effectiveOffer.seatsRemaining <= 3

  const carrierFullName = (
    ticket.airline?.name ?? ticket.airlineNameSnapshot
  ).trim()
  const carrierIataCode = inferCarrierIataCode(ticket)
  const carrierShortName = formatAirlineShortName(
    carrierFullName,
    carrierIataCode
  )
  const carrierKey = resolveCanonicalCarrierKey(ticket)
  const carrierLogoUrl =
    ticket.airline?.logoUrl ??
    (carrierIataCode && LOCAL_AIRLINE_LOGO_IATA_CODES.has(carrierIataCode)
      ? `/airlines/${carrierIataCode.toLowerCase()}.png`
      : null)
  const maskedTicketCode =
    maskPublicVendorCode(effectiveOffer.ticketCode) ||
    maskPublicVendorCode(ticket.ticketCode) ||
    "ART-TICKET"

  const originDisplay = resolveAirportOptionDisplay(ticket.originCode)
  const destDisplay = resolveAirportOptionDisplay(ticket.destinationCode)

  const searchHaystack = [
    carrierFullName,
    carrierShortName,
    carrierIataCode ?? "",
    maskedTicketCode,
    ticket.sector,
    originDisplay.code,
    originDisplay.cityName,
    destDisplay.code,
    destDisplay.cityName,
    ticket.outboundFlightNumber,
    ticket.returnFlightNumber ?? "",
  ]
    .join(" ")
    .toLowerCase()

  return {
    ticket,
    carrierKey,
    carrierFullName,
    carrierShortName,
    carrierIataCode,
    carrierLogoUrl,
    originCode: originDisplay.code,
    originCityName: originDisplay.cityName,
    destinationCode: destDisplay.code,
    destinationCityName: destDisplay.cityName,
    effectiveOffer,
    maskedTicketCode,
    outboundBaggageKg,
    returnBaggageKg,
    baggage,
    outboundLeg,
    returnLeg,
    stayDays,
    stayBucket,
    outboundTimeWindow,
    childUnitRatePkr,
    infantUnitRatePkr,
    estimatedPartyTotalPkr,
    hasUnpricedInfant,
    showPartyTotal,
    isSoldOut,
    isScarcityWarning,
    eligible,
    unavailableReasonLabel,
    isSaudiCorridor: isSaudiCorridorTicket(
      originDisplay.code,
      destDisplay.code
    ),
    searchHaystack,
  }
}

export function shouldDisplayDatePrices(params: {
  readonly preset?: GroupTicketSectorPresetKey
  readonly tripMode?: FlightSearchTripMode
  readonly selectedOrigin?: string | null
  readonly selectedDestination?: string | null
  readonly lockedOrigin?: string | null
  readonly lockedDestination?: string | null
}): boolean {
  const origin = (params.lockedOrigin ?? params.selectedOrigin ?? "").trim()
  const dest = (
    params.lockedDestination ??
    params.selectedDestination ??
    ""
  ).trim()
  const hasFullCorridor =
    Boolean(origin && origin !== "ALL") && Boolean(dest && dest !== "ALL")
  if (hasFullCorridor) return true
  if (params.preset && params.preset !== "all") return true
  if (params.tripMode === "return") return true
  return false
}

export interface ClientPopularCorridorQuickItem {
  readonly routeSlug: string
  readonly originCode: string
  readonly destCode: string
  readonly originCityName: string
  readonly destCityName: string
  readonly isRoundTrip: boolean
  readonly lowestAdultPkr: number | null
  readonly flightBlocksCount: number
  readonly totalOpenSeats: number
}

export function buildClientPopularCorridors(
  items: ReadonlyArray<DerivedGroupTicketItem>,
  limit = 6
): ClientPopularCorridorQuickItem[] {
  const grouped = new Map<
    string,
    {
      routeSlug: string
      originCode: string
      destCode: string
      originCityName: string
      destCityName: string
      isRoundTrip: boolean
      minPrice: number
      flightBlocksCount: number
      totalOpenSeats: number
    }
  >()

  for (const item of items) {
    const originCode = item.originCode
    const destCode = item.outboundLeg.destinationCode || item.destinationCode
    const validSlug = buildValidCorridorRouteSlug(originCode, destCode)
    if (!validSlug) continue

    const originDisplay = resolveAirportOptionDisplay(originCode)
    const destDisplay = resolveAirportOptionDisplay(destCode)
    const openSeats = item.isSoldOut
      ? 0
      : Math.max(0, item.effectiveOffer.seatsRemaining)
    const price =
      item.effectiveOffer.adultPricePkr > 0
        ? item.effectiveOffer.adultPricePkr
        : Number.MAX_SAFE_INTEGER

    const existing = grouped.get(validSlug)
    if (existing) {
      existing.flightBlocksCount += 1
      existing.totalOpenSeats += openSeats
      if (item.ticket.isRoundTrip) existing.isRoundTrip = true
      if (price < existing.minPrice) existing.minPrice = price
    } else {
      grouped.set(validSlug, {
        routeSlug: validSlug,
        originCode: originDisplay.code,
        destCode: destDisplay.code,
        originCityName: originDisplay.cityName,
        destCityName: destDisplay.cityName,
        isRoundTrip: item.ticket.isRoundTrip,
        minPrice: price,
        flightBlocksCount: 1,
        totalOpenSeats: openSeats,
      })
    }
  }

  return Array.from(grouped.values())
    .sort(
      (a, b) =>
        b.flightBlocksCount - a.flightBlocksCount ||
        b.totalOpenSeats - a.totalOpenSeats ||
        a.minPrice - b.minPrice ||
        a.routeSlug.localeCompare(b.routeSlug)
    )
    .slice(0, Math.max(1, limit))
    .map((entry) => ({
      routeSlug: entry.routeSlug,
      originCode: entry.originCode,
      destCode: entry.destCode,
      originCityName: entry.originCityName,
      destCityName: entry.destCityName,
      isRoundTrip: entry.isRoundTrip,
      lowestAdultPkr:
        entry.minPrice < Number.MAX_SAFE_INTEGER ? entry.minPrice : null,
      flightBlocksCount: entry.flightBlocksCount,
      totalOpenSeats: entry.totalOpenSeats,
    }))
}

export interface AirlineInsightItem {
  readonly carrierKey: string
  readonly iataCode: string | null
  readonly shortName: string
  readonly fullName: string
  readonly logoUrl: string | null
  readonly lowestAdultPkr: number | null
  readonly flightCount: number
  readonly hasDirect: boolean
}

export function buildAirlineInsights(
  items: ReadonlyArray<DerivedGroupTicketItem>
): AirlineInsightItem[] {
  const map = new Map<
    string,
    {
      carrierKey: string
      iataCode: string | null
      shortName: string
      fullName: string
      logoUrl: string | null
      minPrice: number
      flightCount: number
      hasDirect: boolean
    }
  >()

  for (const item of items) {
    if (!item.eligible || item.isSoldOut) continue
    if (item.effectiveOffer.seatsRemaining <= 0) continue

    const price =
      item.effectiveOffer.adultPricePkr > 0
        ? item.effectiveOffer.adultPricePkr
        : Number.MAX_SAFE_INTEGER

    const existing = map.get(item.carrierKey)
    if (existing) {
      existing.flightCount += 1
      if (price < existing.minPrice) {
        existing.minPrice = price
      }
      if (item.effectiveOffer.isDirect) {
        existing.hasDirect = true
      }
      if (!existing.logoUrl && item.carrierLogoUrl) {
        existing.logoUrl = item.carrierLogoUrl
      }
    } else {
      map.set(item.carrierKey, {
        carrierKey: item.carrierKey,
        iataCode: item.carrierIataCode,
        shortName: item.carrierShortName,
        fullName: item.carrierFullName,
        logoUrl: item.carrierLogoUrl,
        minPrice: price,
        flightCount: 1,
        hasDirect: item.effectiveOffer.isDirect,
      })
    }
  }

  return Array.from(map.values())
    .sort(
      (a, b) =>
        a.minPrice - b.minPrice ||
        b.flightCount - a.flightCount ||
        a.shortName.localeCompare(b.shortName)
    )
    .map((entry) => ({
      carrierKey: entry.carrierKey,
      iataCode: entry.iataCode,
      shortName: entry.shortName,
      fullName: entry.fullName,
      logoUrl: entry.logoUrl,
      lowestAdultPkr:
        entry.minPrice < Number.MAX_SAFE_INTEGER ? entry.minPrice : null,
      flightCount: entry.flightCount,
      hasDirect: entry.hasDirect,
    }))
}

function compareAsciiAsc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function compareOutboundScheduleAsc(
  a: DerivedGroupTicketItem,
  b: DerivedGroupTicketItem
): number {
  const dateDiff = compareAsciiAsc(
    a.ticket.outboundDate,
    b.ticket.outboundDate
  )
  if (dateDiff !== 0) return dateDiff
  const aMins = parseClockMinutes(a.outboundLeg.departureTime) ?? 9999
  const bMins = parseClockMinutes(b.outboundLeg.departureTime) ?? 9999
  return aMins - bMins
}

export function sortGroupTickets(
  items: ReadonlyArray<DerivedGroupTicketItem>,
  sortKey: GroupTicketSortKey
): DerivedGroupTicketItem[] {
  return [...items].sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1

    const aPriced = a.effectiveOffer.adultPricePkr > 0
    const bPriced = b.effectiveOffer.adultPricePkr > 0
    if (aPriced !== bPriced) return aPriced ? -1 : 1

    const aPrice = aPriced
      ? a.effectiveOffer.adultPricePkr
      : Number.MAX_SAFE_INTEGER
    const bPrice = bPriced
      ? b.effectiveOffer.adultPricePkr
      : Number.MAX_SAFE_INTEGER

    const aStops = a.effectiveOffer.isDirect
      ? 0
      : Math.max(1, a.effectiveOffer.stopsCount)
    const bStops = b.effectiveOffer.isDirect
      ? 0
      : Math.max(1, b.effectiveOffer.stopsCount)

    if (sortKey === "best_value") {
      if (aStops !== bStops) return aStops - bStops
      if (aPrice !== bPrice) return aPrice - bPrice
      const sched = compareOutboundScheduleAsc(a, b)
      if (sched !== 0) return sched
      if (a.ticket.isFeatured !== b.ticket.isFeatured) {
        return a.ticket.isFeatured ? -1 : 1
      }
      return compareAsciiAsc(a.ticket.id, b.ticket.id)
    }

    if (sortKey === "lowest_fare") {
      if (aPrice !== bPrice) return aPrice - bPrice
      if (aStops !== bStops) return aStops - bStops
      const sched = compareOutboundScheduleAsc(a, b)
      if (sched !== 0) return sched
      return compareAsciiAsc(a.ticket.id, b.ticket.id)
    }

    if (sortKey === "earliest") {
      const sched = compareOutboundScheduleAsc(a, b)
      if (sched !== 0) return sched
      if (aPrice !== bPrice) return aPrice - bPrice
      if (aStops !== bStops) return aStops - bStops
      return compareAsciiAsc(a.ticket.id, b.ticket.id)
    }

    // direct_first
    if (aStops !== bStops) return aStops - bStops
    if (aPrice !== bPrice) return aPrice - bPrice
    const sched = compareOutboundScheduleAsc(a, b)
    if (sched !== 0) return sched
    return compareAsciiAsc(a.ticket.id, b.ticket.id)
  })
}

export function buildSortTabSummaries(
  items: ReadonlyArray<DerivedGroupTicketItem>
): Record<GroupTicketSortKey, string> {
  const eligibleItems = items.filter((item) => item.eligible)
  const pool = eligibleItems.length > 0 ? eligibleItems : items
  if (pool.length === 0) {
    return {
      best_value: "No flights",
      lowest_fare: "No flights",
      earliest: "Any date",
      direct_first: "No direct",
    }
  }

  const bestTop = sortGroupTickets(pool, "best_value")[0]!
  const lowestTop = sortGroupTickets(pool, "lowest_fare")[0]!
  const earliestTop = sortGroupTickets(pool, "earliest")[0]!
  const directItems = pool.filter((item) => item.effectiveOffer.isDirect)
  const directTop =
    directItems.length > 0
      ? sortGroupTickets(directItems, "direct_first")[0]!
      : null

  const earliestDatePart = formatShortDisplayDate(
    earliestTop.ticket.outboundDate,
    "Any date"
  )
  const earliestFarePart =
    earliestTop.effectiveOffer.adultPricePkr > 0
      ? formatPkr(earliestTop.effectiveOffer.adultPricePkr)
      : "On Request"

  return {
    best_value:
      bestTop.effectiveOffer.adultPricePkr > 0
        ? formatPkr(bestTop.effectiveOffer.adultPricePkr)
        : "On Request",
    lowest_fare:
      lowestTop.effectiveOffer.adultPricePkr > 0
        ? formatPkr(lowestTop.effectiveOffer.adultPricePkr)
        : "On Request",
    earliest: `${earliestDatePart} · ${earliestFarePart}`,
    direct_first: directTop
      ? directTop.effectiveOffer.adultPricePkr > 0
        ? formatPkr(directTop.effectiveOffer.adultPricePkr)
        : "Direct"
      : "No direct",
  }
}

export interface ScheduleTableGroup {
  readonly groupKey: string
  readonly carrierKey: string
  readonly carrierShortName: string
  readonly carrierIataCode: string | null
  readonly carrierLogoUrl: string | null
  readonly originCode: string
  readonly originCityName: string
  readonly destinationCode: string
  readonly destinationCityName: string
  readonly isRoundTrip: boolean
  readonly lowestAdultPkr: number | null
  readonly totalGroupCount: number
  readonly rows: ReadonlyArray<DerivedGroupTicketItem>
}

export function buildGroupedScheduleTableSlices(
  sortedItems: ReadonlyArray<DerivedGroupTicketItem>,
  visibleLimit: number
): {
  readonly groups: ReadonlyArray<ScheduleTableGroup>
  readonly totalRows: number
  readonly visibleRows: number
} {
  const limit = Math.max(1, Math.floor(visibleLimit))
  const groupOrder: string[] = []
  const groupBuckets = new Map<
    string,
    {
      carrierKey: string
      carrierShortName: string
      carrierIataCode: string | null
      carrierLogoUrl: string | null
      originCode: string
      originCityName: string
      destinationCode: string
      destinationCityName: string
      isRoundTrip: boolean
      minPrice: number
      items: DerivedGroupTicketItem[]
    }
  >()

  for (const item of sortedItems) {
    const groupKey = `${item.carrierKey}::${item.originCode}::${item.destinationCode}::${item.ticket.isRoundTrip ? "RT" : "OW"}`
    const price =
      item.effectiveOffer.adultPricePkr > 0
        ? item.effectiveOffer.adultPricePkr
        : Number.MAX_SAFE_INTEGER
    const existing = groupBuckets.get(groupKey)
    if (existing) {
      existing.items.push(item)
      if (price < existing.minPrice) existing.minPrice = price
    } else {
      groupOrder.push(groupKey)
      groupBuckets.set(groupKey, {
        carrierKey: item.carrierKey,
        carrierShortName: item.carrierShortName,
        carrierIataCode: item.carrierIataCode,
        carrierLogoUrl: item.carrierLogoUrl,
        originCode: item.originCode,
        originCityName: item.originCityName,
        destinationCode: item.destinationCode,
        destinationCityName: item.destinationCityName,
        isRoundTrip: item.ticket.isRoundTrip,
        minPrice: price,
        items: [item],
      })
    }
  }

  let remainingBudget = limit
  let visibleRows = 0
  const groups: ScheduleTableGroup[] = []

  for (const key of groupOrder) {
    if (remainingBudget <= 0) break
    const bucket = groupBuckets.get(key)!
    const rowsSortedByFare = [...bucket.items].sort((a, b) => {
      const aP =
        a.effectiveOffer.adultPricePkr > 0
          ? a.effectiveOffer.adultPricePkr
          : Number.MAX_SAFE_INTEGER
      const bP =
        b.effectiveOffer.adultPricePkr > 0
          ? b.effectiveOffer.adultPricePkr
          : Number.MAX_SAFE_INTEGER
      if (aP !== bP) return aP - bP
      return (
        compareOutboundScheduleAsc(a, b) ||
        compareAsciiAsc(a.ticket.id, b.ticket.id)
      )
    })
    const sliced = rowsSortedByFare.slice(0, remainingBudget)
    remainingBudget -= sliced.length
    visibleRows += sliced.length
    groups.push({
      groupKey: key,
      carrierKey: bucket.carrierKey,
      carrierShortName: bucket.carrierShortName,
      carrierIataCode: bucket.carrierIataCode,
      carrierLogoUrl: bucket.carrierLogoUrl,
      originCode: bucket.originCode,
      originCityName: bucket.originCityName,
      destinationCode: bucket.destinationCode,
      destinationCityName: bucket.destinationCityName,
      isRoundTrip: bucket.isRoundTrip,
      lowestAdultPkr:
        bucket.minPrice < Number.MAX_SAFE_INTEGER ? bucket.minPrice : null,
      totalGroupCount: bucket.items.length,
      rows: sliced,
    })
  }

  return {
    groups,
    totalRows: sortedItems.length,
    visibleRows,
  }
}
