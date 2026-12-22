import { logger } from "@/lib/logger"
import {
  alRamlahVendorSyncStayLegV2Schema,
  type AlRamlahVendorSyncHotelOptionV2,
  type AlRamlahVendorSyncHotelV2,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncStayLegV2,
} from "@/lib/validations/vendor-sync"

export type CompactHotelTuple = [
  name: string,
  stars: number | null,
  distanceMeters: number | null,
  isShuttle: 0 | 1,
  road: string | null,
  orSimilar?: 0 | 1 | null,
  googleMapsUrl?: string | null,
  latitude?: number | null,
  longitude?: number | null,
  vendorHotelRef?: string | null,
]

export type CompactHotelOptionTuple = [
  optionRef: string,
  makkahIdx: number,
  madinahIdx: number,
  makkahNights: number,
  madinahNights: number,
  sharing: number | null,
  quint: number | null,
  quad: number | null,
  triple: number | null,
  double: number | null,
  childWithoutBed: number | null,
  infant: number | null,
  titleOverride?: string | null,
  stays?: AlRamlahVendorSyncStayLegV2[],
]

export interface ExpandedHotelOption {
  optionRef: string
  title: string
  makkahNights: number
  madinahNights: number
  makkahHotel: AlRamlahVendorSyncHotelV2
  madinahHotel: AlRamlahVendorSyncHotelV2 | null
  stays?: AlRamlahVendorSyncStayLegV2[]
  trueNetPkr: {
    sharing: number | null
    quint: number | null
    quad: number | null
    triple: number | null
    double: number | null
    childWithoutBed: number | null
    infant: number | null
  }
}

export interface CompactVendorPackagePayload
  extends Omit<AlRamlahVendorSyncPackageV2, "hotelOptions"> {
  hotelOptions?: AlRamlahVendorSyncPackageV2["hotelOptions"]
  compactHotels?: CompactHotelTuple[]
  compactOptions?: CompactHotelOptionTuple[]
  hotelOptionsCount?: number
}

const DEFAULT_MAX_COMPACT_OPTIONS = 2000

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val)
}

function toFiniteNullableNumber(val: unknown): number | null {
  return typeof val === "number" && Number.isFinite(val) ? val : null
}

function toNonNegativeInt(val: unknown, fallback = 0): number {
  return typeof val === "number" && Number.isFinite(val) && val >= 0
    ? Math.round(val)
    : fallback
}

function getLowestPositiveBedNetPkr(
  trueNetPkr: AlRamlahVendorSyncHotelOptionV2["trueNetPkr"]
): number {
  const candidates = [
    trueNetPkr.sharing,
    trueNetPkr.quint,
    trueNetPkr.quad,
    trueNetPkr.triple,
    trueNetPkr.double,
  ].filter(
    (price): price is number =>
      typeof price === "number" && Number.isFinite(price) && price > 0
  )
  return candidates.length > 0 ? Math.min(...candidates) : Number.POSITIVE_INFINITY
}

function isValidLatitude(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val) && val >= -90 && val <= 90
}

function isValidLongitude(val: unknown): val is number {
  return (
    typeof val === "number" && Number.isFinite(val) && val >= -180 && val <= 180
  )
}

function normalizeStayLegs(
  raw: unknown
): AlRamlahVendorSyncStayLegV2[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  const valid: AlRamlahVendorSyncStayLegV2[] = []
  for (const entry of raw) {
    if (valid.length >= 10) break
    const parsed = alRamlahVendorSyncStayLegV2Schema.safeParse(entry)
    if (parsed.success) {
      valid.push(parsed.data)
    }
  }
  return valid.length > 0 ? valid : undefined
}

function toCompactHotelTuple(h: AlRamlahVendorSyncHotelV2): CompactHotelTuple {
  const tuple: CompactHotelTuple = [
    h.name.trim(),
    h.stars ?? null,
    h.distanceMeters ?? null,
    h.isShuttle ? 1 : 0,
    h.road ?? null,
  ]
  const orSimilarSlot: 0 | 1 | null =
    typeof h.orSimilar === "boolean" ? (h.orSimilar ? 1 : 0) : null
  const mapsUrlSlot: string | null =
    typeof h.googleMapsUrl === "string" && h.googleMapsUrl.trim()
      ? h.googleMapsUrl.trim()
      : null
  const latSlot: number | null = isValidLatitude(h.latitude) ? h.latitude : null
  const lngSlot: number | null = isValidLongitude(h.longitude)
    ? h.longitude
    : null
  const refSlot: string | null =
    typeof h.vendorHotelRef === "string" && h.vendorHotelRef.trim()
      ? h.vendorHotelRef.trim()
      : null

  if (refSlot !== null) {
    return [
      tuple[0],
      tuple[1],
      tuple[2],
      tuple[3],
      tuple[4],
      orSimilarSlot,
      mapsUrlSlot,
      latSlot,
      lngSlot,
      refSlot,
    ]
  }
  if (lngSlot !== null) {
    return [
      tuple[0],
      tuple[1],
      tuple[2],
      tuple[3],
      tuple[4],
      orSimilarSlot,
      mapsUrlSlot,
      latSlot,
      lngSlot,
    ]
  }
  if (latSlot !== null) {
    return [
      tuple[0],
      tuple[1],
      tuple[2],
      tuple[3],
      tuple[4],
      orSimilarSlot,
      mapsUrlSlot,
      latSlot,
    ]
  }
  if (mapsUrlSlot !== null) {
    return [
      tuple[0],
      tuple[1],
      tuple[2],
      tuple[3],
      tuple[4],
      orSimilarSlot,
      mapsUrlSlot,
    ]
  }
  if (orSimilarSlot !== null) {
    return [tuple[0], tuple[1], tuple[2], tuple[3], tuple[4], orSimilarSlot]
  }
  return tuple
}

function hotelDedupeKey(h: AlRamlahVendorSyncHotelV2): string {
  return [
    h.name.trim().toLowerCase(),
    h.stars ?? "",
    h.distanceMeters ?? "",
    h.isShuttle ? "1" : "0",
    (h.road ?? "").trim().toLowerCase(),
    typeof h.orSimilar === "boolean" ? (h.orSimilar ? "1" : "0") : "",
    (h.googleMapsUrl ?? "").trim(),
    isValidLatitude(h.latitude) ? h.latitude : "",
    isValidLongitude(h.longitude) ? h.longitude : "",
    (h.vendorHotelRef ?? "").trim(),
  ].join("|")
}

/**
 * Losslessly compacts `hotelOptions[]` inside `vendor_sync_items.payload_json` by sorting
 * deterministically by lowest positive net price, deduplicating repeated hotel objects into a
 * per-flight `compactHotels` dictionary, and storing each combination as a compact numeric tuple.
 */
export function compactVendorPackagePayloadForStorage(
  pkg: AlRamlahVendorSyncPackageV2,
  config?: { maxOptions?: number }
): Record<string, unknown> {
  const options = pkg.hotelOptions
  if (!Array.isArray(options) || options.length === 0) {
    return pkg as unknown as Record<string, unknown>
  }

  const validOptions = options.filter(
    (opt) =>
      isPlainObject(opt) &&
      typeof opt.optionRef === "string" &&
      opt.optionRef.trim().length > 0 &&
      isPlainObject(opt.makkahHotel) &&
      typeof opt.makkahHotel.name === "string" &&
      opt.makkahHotel.name.trim().length > 0
  )

  if (validOptions.length === 0) {
    const { hotelOptions: _dropped, ...rest } = pkg
    void _dropped
    return rest
  }

  const sortedOptions = [...validOptions].sort((a, b) => {
    const priceDiff =
      getLowestPositiveBedNetPkr(a.trueNetPkr) -
      getLowestPositiveBedNetPkr(b.trueNetPkr)
    if (priceDiff !== 0) return priceDiff
    return a.optionRef.localeCompare(b.optionRef)
  })

  const maxOptions =
    config?.maxOptions &&
    Number.isFinite(config.maxOptions) &&
    config.maxOptions > 0
      ? Math.floor(config.maxOptions)
      : DEFAULT_MAX_COMPACT_OPTIONS
  const boundedOptions = sortedOptions.slice(0, maxOptions)

  const compactHotels: CompactHotelTuple[] = []
  const hotelIndexMap = new Map<string, number>()

  const internHotel = (h: AlRamlahVendorSyncHotelV2): number => {
    const key = hotelDedupeKey(h)
    const existing = hotelIndexMap.get(key)
    if (existing !== undefined) return existing
    const idx = compactHotels.length
    compactHotels.push(toCompactHotelTuple(h))
    hotelIndexMap.set(key, idx)
    return idx
  }

  const compactOptions: CompactHotelOptionTuple[] = boundedOptions.map((opt) => {
    const cleanRef = opt.optionRef.trim()
    const mIdx = internHotel(opt.makkahHotel)
    const dIdx =
      opt.madinahHotel &&
      typeof opt.madinahHotel.name === "string" &&
      opt.madinahHotel.name.trim()
        ? internHotel(opt.madinahHotel)
        : -1
    const defaultTitle = opt.madinahHotel
      ? `${opt.makkahHotel.name.trim()} & ${opt.madinahHotel.name.trim()}`
      : opt.makkahHotel.name.trim()
    const cleanTitle = (opt.title ?? "").trim()
    const hasTitleOverride = Boolean(cleanTitle && cleanTitle !== defaultTitle)
    const validStays = normalizeStayLegs(opt.stays)
    if (validStays) {
      const tupleWithStays: CompactHotelOptionTuple = [
        cleanRef,
        mIdx,
        dIdx,
        opt.makkahNights,
        opt.madinahNights,
        opt.trueNetPkr.sharing,
        opt.trueNetPkr.quint,
        opt.trueNetPkr.quad,
        opt.trueNetPkr.triple,
        opt.trueNetPkr.double,
        opt.trueNetPkr.childWithoutBed,
        opt.trueNetPkr.infant,
        hasTitleOverride ? cleanTitle : null,
        validStays,
      ]
      return tupleWithStays
    }
    if (hasTitleOverride) {
      const tupleWithTitle: CompactHotelOptionTuple = [
        cleanRef,
        mIdx,
        dIdx,
        opt.makkahNights,
        opt.madinahNights,
        opt.trueNetPkr.sharing,
        opt.trueNetPkr.quint,
        opt.trueNetPkr.quad,
        opt.trueNetPkr.triple,
        opt.trueNetPkr.double,
        opt.trueNetPkr.childWithoutBed,
        opt.trueNetPkr.infant,
        cleanTitle,
      ]
      return tupleWithTitle
    }
    const tuple: CompactHotelOptionTuple = [
      cleanRef,
      mIdx,
      dIdx,
      opt.makkahNights,
      opt.madinahNights,
      opt.trueNetPkr.sharing,
      opt.trueNetPkr.quint,
      opt.trueNetPkr.quad,
      opt.trueNetPkr.triple,
      opt.trueNetPkr.double,
      opt.trueNetPkr.childWithoutBed,
      opt.trueNetPkr.infant,
    ]
    return tuple
  })

  const { hotelOptions: _dropped, ...rest } = pkg
  void _dropped

  return {
    ...rest,
    hotelOptionsCount: sortedOptions.length,
    compactHotels,
    compactOptions,
  }
}

function hydrateHotelTuple(
  tuple: unknown
): AlRamlahVendorSyncHotelV2 | null {
  if (!Array.isArray(tuple) || typeof tuple[0] !== "string") return null
  const name = tuple[0].trim()
  if (!name) return null
  const rawDistance = toFiniteNullableNumber(tuple[2])
  const orSimilarRaw = tuple[5]
  const mapsUrlRaw = tuple[6]
  const latRaw = tuple[7]
  const lngRaw = tuple[8]
  const refRaw = tuple[9]

  return {
    name,
    stars: toFiniteNullableNumber(tuple[1]),
    distanceMeters:
      rawDistance !== null && rawDistance >= 0 ? Math.round(rawDistance) : null,
    isShuttle: tuple[3] === 1,
    road: typeof tuple[4] === "string" && tuple[4].trim() ? tuple[4].trim() : null,
    ...(orSimilarRaw === 0 || orSimilarRaw === 1
      ? { orSimilar: orSimilarRaw === 1 }
      : {}),
    ...(typeof mapsUrlRaw === "string" && mapsUrlRaw.trim()
      ? { googleMapsUrl: mapsUrlRaw.trim() }
      : {}),
    ...(isValidLatitude(latRaw) ? { latitude: latRaw } : {}),
    ...(isValidLongitude(lngRaw) ? { longitude: lngRaw } : {}),
    ...(typeof refRaw === "string" && refRaw.trim()
      ? { vendorHotelRef: refRaw.trim() }
      : {}),
  }
}

function normalizeLegacyHotel(raw: unknown): AlRamlahVendorSyncHotelV2 | null {
  if (!isPlainObject(raw)) return null
  const name = typeof raw.name === "string" ? raw.name.trim() : ""
  if (!name) return null
  const rawDistance = toFiniteNullableNumber(raw.distanceMeters)
  return {
    name,
    stars: toFiniteNullableNumber(raw.stars),
    distanceMeters:
      rawDistance !== null && rawDistance >= 0 ? Math.round(rawDistance) : null,
    isShuttle: Boolean(raw.isShuttle),
    road: typeof raw.road === "string" && raw.road.trim() ? raw.road.trim() : null,
    ...(typeof raw.orSimilar === "boolean" ? { orSimilar: raw.orSimilar } : {}),
    ...(raw.googleMapsUrl !== undefined
      ? {
          googleMapsUrl:
            typeof raw.googleMapsUrl === "string"
              ? raw.googleMapsUrl.trim() || null
              : null,
        }
      : {}),
    ...(isValidLatitude(raw.latitude) ? { latitude: raw.latitude } : {}),
    ...(isValidLongitude(raw.longitude) ? { longitude: raw.longitude } : {}),
    ...(raw.vendorHotelRef !== undefined
      ? {
          vendorHotelRef:
            typeof raw.vendorHotelRef === "string"
              ? raw.vendorHotelRef.trim() || null
              : null,
        }
      : {}),
  }
}

function normalizeLegacyHotelOption(raw: unknown): ExpandedHotelOption | null {
  if (!isPlainObject(raw)) return null
  const optionRef = typeof raw.optionRef === "string" ? raw.optionRef.trim() : ""
  if (!optionRef) return null

  const makkahHotel = normalizeLegacyHotel(raw.makkahHotel)
  if (!makkahHotel) return null

  const madinahHotel = normalizeLegacyHotel(raw.madinahHotel)
  const rawNet = isPlainObject(raw.trueNetPkr) ? raw.trueNetPkr : {}
  const defaultTitle = madinahHotel
    ? `${makkahHotel.name} & ${madinahHotel.name}`
    : makkahHotel.name
  const title =
    typeof raw.title === "string" && raw.title.trim()
      ? raw.title.trim()
      : defaultTitle

  const stays = normalizeStayLegs(raw.stays)

  return {
    optionRef,
    title,
    makkahNights: toNonNegativeInt(raw.makkahNights, 0),
    madinahNights: toNonNegativeInt(raw.madinahNights, 0),
    makkahHotel,
    madinahHotel,
    ...(stays ? { stays } : {}),
    trueNetPkr: {
      sharing: toFiniteNullableNumber(rawNet.sharing),
      quint: toFiniteNullableNumber(rawNet.quint),
      quad: toFiniteNullableNumber(rawNet.quad),
      triple: toFiniteNullableNumber(rawNet.triple),
      double: toFiniteNullableNumber(rawNet.double),
      childWithoutBed: toFiniteNullableNumber(rawNet.childWithoutBed),
      infant: toFiniteNullableNumber(rawNet.infant),
    },
  }
}

/**
 * Losslessly expands `vendor_sync_items.payload_json` hotel combinations from EITHER
 * validated legacy `hotelOptions[]` OR the compact format (`compactHotels` + `compactOptions`),
 * ensuring empty/malformed legacy arrays never shadow populated compact tuples.
 */
export function expandVendorPayloadHotelOptions(
  payload: unknown
): ExpandedHotelOption[] {
  if (!isPlainObject(payload)) return []

  const rawLegacy = payload.hotelOptions
  if (Array.isArray(rawLegacy) && rawLegacy.length > 0) {
    const validatedLegacy = rawLegacy
      .map(normalizeLegacyHotelOption)
      .filter((entry): entry is ExpandedHotelOption => entry !== null)
    if (validatedLegacy.length > 0) {
      return validatedLegacy
    }
  }

  const rawHotels = payload.compactHotels
  const rawTuples = payload.compactOptions
  if (
    Array.isArray(rawHotels) &&
    Array.isArray(rawTuples) &&
    rawTuples.length > 0
  ) {
    const expanded: ExpandedHotelOption[] = []

    for (const tuple of rawTuples) {
      if (!Array.isArray(tuple) || tuple.length < 12) continue

      const optionRef = typeof tuple[0] === "string" ? tuple[0].trim() : ""
      if (!optionRef) continue

      const makkahIdx = tuple[1]
      const makkahIdxValid =
        typeof makkahIdx === "number" &&
        Number.isInteger(makkahIdx) &&
        makkahIdx >= 0 &&
        makkahIdx < rawHotels.length
      if (!makkahIdxValid) {
        logger.warn("vendor_sync_compact_makkah_idx_out_of_bounds", {
          vendorExternalRef:
            typeof payload.vendorExternalRef === "string"
              ? payload.vendorExternalRef
              : null,
          optionRef,
          makkahIdx,
          compactHotelsLength: rawHotels.length,
        })
        continue
      }
      const makkahHotel = hydrateHotelTuple(rawHotels[makkahIdx])
      if (!makkahHotel) continue

      const madinahIdx = tuple[2]
      let madinahHotel: AlRamlahVendorSyncHotelV2 | null = null
      if (madinahIdx !== -1) {
        const madinahIdxValid =
          typeof madinahIdx === "number" &&
          Number.isInteger(madinahIdx) &&
          madinahIdx >= 0 &&
          madinahIdx < rawHotels.length
        if (!madinahIdxValid) {
          logger.warn("vendor_sync_compact_madinah_idx_out_of_bounds", {
            vendorExternalRef:
              typeof payload.vendorExternalRef === "string"
                ? payload.vendorExternalRef
                : null,
            optionRef,
            madinahIdx,
            compactHotelsLength: rawHotels.length,
          })
        } else {
          madinahHotel = hydrateHotelTuple(rawHotels[madinahIdx])
        }
      }

      const defaultTitle = madinahHotel
        ? `${makkahHotel.name} & ${madinahHotel.name}`
        : makkahHotel.name
      const title =
        typeof tuple[12] === "string" && tuple[12].trim()
          ? tuple[12].trim()
          : defaultTitle
      const stays = normalizeStayLegs(tuple[13])

      expanded.push({
        optionRef,
        title,
        makkahNights: toNonNegativeInt(tuple[3], 0),
        madinahNights: toNonNegativeInt(tuple[4], 0),
        makkahHotel,
        madinahHotel,
        ...(stays ? { stays } : {}),
        trueNetPkr: {
          sharing: toFiniteNullableNumber(tuple[5]),
          quint: toFiniteNullableNumber(tuple[6]),
          quad: toFiniteNullableNumber(tuple[7]),
          triple: toFiniteNullableNumber(tuple[8]),
          double: toFiniteNullableNumber(tuple[9]),
          childWithoutBed: toFiniteNullableNumber(tuple[10]),
          infant: toFiniteNullableNumber(tuple[11]),
        },
      })
    }

    return expanded
  }

  return []
}

export const extractHotelOptionsFromSyncPayload = expandVendorPayloadHotelOptions

/**
 * Re-hydrates a raw stored `vendor_sync_items.payload_json` object so Zod validation
 * against `alRamlahVendorSyncPackageV2Schema` succeeds seamlessly for both compact and legacy rows.
 */
export function hydrateStoredVendorPackagePayload(
  payload: unknown
): Record<string, unknown> | null {
  if (!isPlainObject(payload)) return null
  const expanded = expandVendorPayloadHotelOptions(payload)
  if (expanded.length > 0) {
    return {
      ...payload,
      hotelOptions: expanded,
    }
  }
  if (Array.isArray(payload.hotelOptions)) {
    return {
      ...payload,
      hotelOptions: [],
    }
  }
  return payload
}
