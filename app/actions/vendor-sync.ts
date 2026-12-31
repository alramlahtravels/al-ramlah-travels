"use server"

import crypto from "node:crypto"
import { revalidatePath } from "next/cache"
import { and, eq, inArray, notInArray, sql } from "drizzle-orm"
import { z } from "zod"
import { db, withTransaction, type TransactionClient } from "@/db"
import * as schema from "@/db/schema"
import { recordAuditLog } from "@/lib/audit-log"
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guard"
import { bumpInventoryRevisionTx } from "@/lib/domain/inventory-revision"
import {
  supportsSupplierCommission,
  supportsSupplierTicketCommission,
} from "@/lib/domain/vendor-registry"
import {
  addDaysToIsoDate,
  buildNeutralPackageBatchCode,
  buildNeutralTicketCode,
  buildNeutralTicketSlug,
  buildNeutralUmrahPackageSlug,
  buildPersistedFlightSegmentsJson,
  buildPersistedRoomOccupancyRules,
  coerceVendorDistanceMeters,
  computeSyncedInventoryStatus,
  computeSyncedTotalSeats,
  computeVendorCwbRetailPricePkr,
  computeVendorInfantRetailPricePkr,
  computeVendorRetailPricePkr,
  deriveVendorPriceBasis,
  formatFlightBaggageAllowance,
  inferPackageTierFromSpecs,
  ingestVendorSyncPayloadTx,
  normalizeAirlineCodeToIata,
  normalizeHotelMealPlanValue,
  normalizeHotelStarRating,
  normalizeStopsCount,
  normalizeViaAirportCode,
  parseBaggageWeightKg,
  parseStagedPackagePayload,
  parseStagedTicketPayload,
  recalculateSupplierInventoryTx,
  resolveCleanAirlineIdentity,
  resolveVendorDurationDays,
  sanitizeVendorFreeText,
  slugifyVendorSegment,
} from "@/lib/domain/vendor-sync"
import {
  buildCanonicalTicketFlightKey,
  buildNormalizedCanonicalFlightKey,
} from "@/lib/umrah/vendor-winner-comparator"
import { hydrateStoredVendorPackagePayload } from "@/lib/domain/vendor-sync-compact"
import { enforceRateLimit } from "@/lib/rate-limit"
import { computeInventorySeatStatus } from "@/lib/domain/seat-status"
import {
  canonicalizeHotelName,
  scrubVendorBrandNames,
} from "@/lib/domain/hotel-canonical"
import {
  revalidateInventorySeoPaths,
  type RevalidateInventorySeoOptions,
} from "@/lib/seo/revalidate-public"
import {
  adjustMatrixBedNetPkr,
  computeMatrixOptionCommissionDeltaPkr,
  invalidateFlightMatrixCache,
  queryAdminFlightHotelOptions,
} from "@/lib/umrah/flight-matrix-engine"
import {
  alRamlahVendorSyncPayloadV2Schema,
  curateAndPublishStagedFlightGroupSchema,
  dismissVendorSyncItemsSchema,
  publishStagedGroupTicketsSchema,
  type AlRamlahVendorSyncHotelOptionV2,
  type AlRamlahVendorSyncPackageV2,
} from "@/lib/validations/vendor-sync"

function revalidateVendorInventorySurface(
  options?: RevalidateInventorySeoOptions
): void {
  invalidateFlightMatrixCache()
  try {
    revalidatePath("/admin")
    revalidatePath("/admin/inventory")
    revalidatePath("/admin/sync")
    revalidatePath("/admin/catalog")
    revalidatePath("/admin/desk")
  } catch {
    // Safe no-op outside Next.js incremental cache runtime
  }
  revalidateInventorySeoPaths(options)
}

function toOptionalPositiveInt(val: number | null | undefined): number | null {
  if (val === null || val === undefined || !Number.isFinite(val) || val <= 0) {
    return null
  }
  return Math.round(val)
}

function getTodayPktIsoDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}

function cleanSyncedHotelName(
  rawName: string | null | undefined,
  fallback: string
): string {
  if (!rawName) return fallback
  const sanitized = sanitizeVendorFreeText(rawName)
  const scrubbed = scrubVendorBrandNames(sanitized)
  return scrubbed || sanitized || fallback
}

const MAX_MANUAL_SYNC_IMPORT_BYTES = Math.floor(3.5 * 1024 * 1024)

const VALID_AIRLINE_CODE_RE = /^(?:[A-Z]{2,3}|[A-Z]\d|\d[A-Z])$/
const FLIGHT_NUMBER_CARRIER_PREFIX_RE =
  /^([A-Z]{3}|[A-Z]{2}|[A-Z]\d|\d[A-Z])[-\s]?\d+/i

function normalizeCarrierCode(
  rawCode: string | null | undefined
): string | null {
  const normalized = normalizeAirlineCodeToIata(rawCode)
  if (!normalized || !VALID_AIRLINE_CODE_RE.test(normalized)) {
    return null
  }
  return normalized
}

function extractCarrierCodeFromFlightNumber(
  flightNumber: string | null | undefined
): string | null {
  if (!flightNumber) return null
  const match = FLIGHT_NUMBER_CARRIER_PREFIX_RE.exec(flightNumber.trim())
  return match?.[1] ? normalizeCarrierCode(match[1]) : null
}

function extractAirlineNameVariants(rawName: string): Set<string> {
  const variants = new Set<string>()
  const trimmed = rawName.trim()
  if (!trimmed) return variants

  const add = (value: string) => {
    const normalized = value.replace(/\s+/g, " ").trim().toLowerCase()
    if (normalized) variants.add(normalized)
  }

  add(trimmed)
  add(trimmed.replace(/\s*\([^)]*\)/g, " "))
  for (const match of trimmed.matchAll(/\(([^)]+)\)/g)) {
    if (match[1]) add(match[1])
  }
  return variants
}

async function resolveOrCreateAirlineIdTx(
  tx: TransactionClient,
  iataCode: string | null,
  airlineName: string,
  flightNumber?: string | null
): Promise<string | null> {
  const normalizedCode =
    normalizeCarrierCode(iataCode) ??
    extractCarrierCodeFromFlightNumber(flightNumber)
  const cleanName = sanitizeVendorFreeText(airlineName)
  const resolvedIdentity = resolveCleanAirlineIdentity(
    normalizedCode,
    cleanName || airlineName,
    flightNumber
  )

  const existingAirlines = await tx
    .select({
      id: schema.airlines.id,
      name: schema.airlines.name,
      iataCode: schema.airlines.iataCode,
    })
    .from(schema.airlines)

  if (normalizedCode) {
    const byCode = existingAirlines.find(
      (row) => row.iataCode.trim().toUpperCase() === normalizedCode
    )
    if (byCode) return byCode.id
  }

  const incomingVariants = new Set<string>()
  for (const variant of extractAirlineNameVariants(cleanName)) {
    incomingVariants.add(variant)
  }
  if (
    resolvedIdentity.name &&
    resolvedIdentity.name.toLowerCase() !== "group carrier"
  ) {
    for (const variant of extractAirlineNameVariants(resolvedIdentity.name)) {
      incomingVariants.add(variant)
    }
  }
  const codeFromName = normalizeCarrierCode(cleanName)

  if (incomingVariants.size > 0 || codeFromName) {
    if (codeFromName) {
      const byNameCode = existingAirlines.find(
        (row) => row.iataCode.trim().toUpperCase() === codeFromName
      )
      if (byNameCode) return byNameCode.id
    }

    for (const row of existingAirlines) {
      const rowVariants = extractAirlineNameVariants(row.name)
      for (const candidate of incomingVariants) {
        if (rowVariants.has(candidate)) {
          return row.id
        }
      }
    }
  }

  const insertName = cleanName
    ? resolvedIdentity.name &&
      resolvedIdentity.name.toLowerCase() !== "group carrier"
      ? resolvedIdentity.name
      : cleanName
    : ""

  if (normalizedCode && insertName) {
    const [inserted] = await tx
      .insert(schema.airlines)
      .values({
        name: insertName,
        iataCode: normalizedCode,
        isDirectAvailable: true,
        isConnectingAvailable: true,
        isActive: true,
        sortOrder: 50,
      })
      .onConflictDoNothing({ target: schema.airlines.iataCode })
      .returning({ id: schema.airlines.id })

    if (inserted) return inserted.id

    const [fallback] = await tx
      .select({ id: schema.airlines.id })
      .from(schema.airlines)
      .where(sql`UPPER(${schema.airlines.iataCode}) = ${normalizedCode}`)
      .limit(1)
    return fallback?.id ?? null
  }

  return null
}

async function resolveDepartureCityIdTx(
  tx: TransactionClient,
  gatewayCode: string
): Promise<string | null> {
  const cleanCode = gatewayCode.trim().toUpperCase()
  if (cleanCode) {
    const [exact] = await tx
      .select({ id: schema.departureCities.id })
      .from(schema.departureCities)
      .where(sql`UPPER(${schema.departureCities.airportCode}) = ${cleanCode}`)
      .limit(1)
    if (exact) return exact.id
  }

  const [lhe] = await tx
    .select({ id: schema.departureCities.id })
    .from(schema.departureCities)
    .where(eq(schema.departureCities.airportCode, "LHE"))
    .limit(1)
  if (lhe) return lhe.id

  const [anyCity] = await tx
    .select({ id: schema.departureCities.id })
    .from(schema.departureCities)
    .limit(1)
  return anyCity?.id ?? null
}

async function resolveMatchingHotelIdTx(
  tx: TransactionClient,
  city: "makkah" | "madinah",
  hotelName: string | null | undefined,
  options?: {
    supplierId?: string | null
    vendorHotelRef?: string | null
  }
): Promise<string | null> {
  // Tier 0: Exact supplier-scoped vendorHotelRef alias lookup (`Spec 0068` `BUG-10`, `AC-3`)
  const trimmedRef = (options?.vendorHotelRef ?? "").trim()
  if (options?.supplierId && trimmedRef) {
    const [byVendorRef] = await tx
      .select({ hotelId: schema.hotelAliases.hotelId })
      .from(schema.hotelAliases)
      .where(
        and(
          eq(schema.hotelAliases.supplierId, options.supplierId),
          eq(schema.hotelAliases.city, city),
          eq(schema.hotelAliases.vendorHotelRef, trimmedRef)
        )
      )
      .limit(1)
    if (byVendorRef) return byVendorRef.hotelId
  }

  const raw = (hotelName ?? "").trim()
  if (!raw) return null

  const canonical = canonicalizeHotelName(city, raw)
  if (canonical.isPlaceholder) return null

  // Tier 1: Exact canonicalKey match on hotels (city + canonical_key)
  if (canonical.canonicalKey) {
    const [byCanonicalKey] = await tx
      .select({ id: schema.hotels.id })
      .from(schema.hotels)
      .where(
        and(
          eq(schema.hotels.city, city),
          eq(schema.hotels.canonicalKey, canonical.canonicalKey)
        )
      )
      .limit(1)
    if (byCanonicalKey) return byCanonicalKey.id
  }

  // Tier 2: Alias lookup in hotel_aliases (city + normalizedAlias)
  const aliasCandidates = Array.from(
    new Set(
      [
        canonical.normalizedAlias,
        canonical.canonicalKey,
        raw.toLowerCase(),
      ].filter((value): value is string => Boolean(value && value.length > 0))
    )
  )
  if (aliasCandidates.length > 0) {
    const [byAlias] = await tx
      .select({ hotelId: schema.hotelAliases.hotelId })
      .from(schema.hotelAliases)
      .where(
        and(
          eq(schema.hotelAliases.city, city),
          inArray(schema.hotelAliases.normalizedAlias, aliasCandidates)
        )
      )
      .limit(1)
    if (byAlias) return byAlias.hotelId
  }

  // Tier 3: Exact trimmed case-insensitive name fallback
  const nameCandidates = Array.from(
    new Set(
      [canonical.primaryCandidateName, scrubVendorBrandNames(raw), raw]
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean)
    )
  )
  for (const candidateName of nameCandidates) {
    const [matched] = await tx
      .select({ id: schema.hotels.id })
      .from(schema.hotels)
      .where(
        and(
          eq(schema.hotels.city, city),
          sql`LOWER(BTRIM(${schema.hotels.name})) = ${candidateName}`
        )
      )
      .limit(1)
    if (matched) return matched.id
  }

  return null
}

async function allocateUniquePackageSlugTx(
  tx: TransactionClient,
  baseTitle: string,
  preferredExistingSlug?: string | null
): Promise<string> {
  if (preferredExistingSlug) {
    return preferredExistingSlug
  }
  const baseSlug = slugifyVendorSegment(sanitizeVendorFreeText(baseTitle), 100)
  const [existing] = await tx
    .select({ id: schema.umrahPackageOptions.id })
    .from(schema.umrahPackageOptions)
    .where(eq(schema.umrahPackageOptions.slug, baseSlug))
    .limit(1)

  if (!existing) {
    return baseSlug
  }

  for (let i = 2; i <= 25; i += 1) {
    const candidate = `${baseSlug}-${i}`.slice(0, 120)
    const [hit] = await tx
      .select({ id: schema.umrahPackageOptions.id })
      .from(schema.umrahPackageOptions)
      .where(eq(schema.umrahPackageOptions.slug, candidate))
      .limit(1)
    if (!hit) return candidate
  }

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const randHex = crypto.randomBytes(4).toString("hex")
    const candidate = `${baseSlug.slice(0, 111)}-${randHex}`
    const [hit] = await tx
      .select({ id: schema.umrahPackageOptions.id })
      .from(schema.umrahPackageOptions)
      .where(eq(schema.umrahPackageOptions.slug, candidate))
      .limit(1)
    if (!hit) return candidate
  }

  throw new Error(
    `Unable to allocate a unique package slug for "${baseSlug}" after collision retries.`
  )
}

async function allocateUniqueBatchCodeTx(
  tx: TransactionClient,
  supplierId: string,
  vendorExternalRef: string
): Promise<string> {
  const base = buildNeutralPackageBatchCode(supplierId, vendorExternalRef)
  const [exact] = await tx
    .select({ id: schema.umrahFlightGroups.id })
    .from(schema.umrahFlightGroups)
    .where(eq(schema.umrahFlightGroups.batchCode, base))
    .limit(1)

  if (!exact) return base

  for (let i = 2; i <= 20; i += 1) {
    const candidate = `${base}-${String(i).padStart(2, "0")}`.slice(0, 48)
    const [hit] = await tx
      .select({ id: schema.umrahFlightGroups.id })
      .from(schema.umrahFlightGroups)
      .where(eq(schema.umrahFlightGroups.batchCode, candidate))
      .limit(1)
    if (!hit) return candidate
  }

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const randHex = crypto.randomBytes(4).toString("hex").toUpperCase()
    const candidate = `${base.slice(0, 39)}-${randHex}`.slice(0, 48)
    const [hit] = await tx
      .select({ id: schema.umrahFlightGroups.id })
      .from(schema.umrahFlightGroups)
      .where(eq(schema.umrahFlightGroups.batchCode, candidate))
      .limit(1)
    if (!hit) return candidate
  }

  throw new Error(
    `Unable to allocate a unique departure batch code for "${base}" after collision retries.`
  )
}

async function allocateUniqueTicketSlugAndCodeTx(
  tx: TransactionClient,
  supplierId: string,
  ticketInput: {
    vendorExternalRef: string
    originCode: string
    destinationCode: string
    outboundFlightNumber: string
    outboundDate: string
  }
): Promise<{ slug: string; ticketCode: string }> {
  const baseTicketCode = buildNeutralTicketCode(
    supplierId,
    ticketInput.vendorExternalRef
  )
  let ticketCode: string | null = null
  const [existingCode] = await tx
    .select({ id: schema.groupTickets.id })
    .from(schema.groupTickets)
    .where(eq(schema.groupTickets.ticketCode, baseTicketCode))
    .limit(1)
  if (!existingCode) {
    ticketCode = baseTicketCode
  } else {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = `ART-TK-${crypto.randomBytes(4).toString("hex").toUpperCase()}`
      const [hit] = await tx
        .select({ id: schema.groupTickets.id })
        .from(schema.groupTickets)
        .where(eq(schema.groupTickets.ticketCode, candidate))
        .limit(1)
      if (!hit) {
        ticketCode = candidate
        break
      }
    }
  }
  if (!ticketCode) {
    throw new Error(
      `Unable to allocate a unique ticket code for "${baseTicketCode}" after collision retries.`
    )
  }

  const baseSlug = buildNeutralTicketSlug(supplierId, ticketInput)
  let slug: string | null = null
  const [existingSlug] = await tx
    .select({ id: schema.groupTickets.id })
    .from(schema.groupTickets)
    .where(eq(schema.groupTickets.slug, baseSlug))
    .limit(1)
  if (!existingSlug) {
    slug = baseSlug
  } else {
    for (let i = 2; i <= 20; i += 1) {
      const candidate = `${baseSlug.slice(0, 130)}-${i}`
      const [hit] = await tx
        .select({ id: schema.groupTickets.id })
        .from(schema.groupTickets)
        .where(eq(schema.groupTickets.slug, candidate))
        .limit(1)
      if (!hit) {
        slug = candidate
        break
      }
    }
    if (!slug) {
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const randHex = crypto.randomBytes(4).toString("hex")
        const candidate = `${baseSlug.slice(0, 126)}-${randHex}`
        const [hit] = await tx
          .select({ id: schema.groupTickets.id })
          .from(schema.groupTickets)
          .where(eq(schema.groupTickets.slug, candidate))
          .limit(1)
        if (!hit) {
          slug = candidate
          break
        }
      }
    }
  }
  if (!slug) {
    throw new Error(
      `Unable to allocate a unique ticket slug for "${baseSlug}" after collision retries.`
    )
  }

  return { slug, ticketCode }
}

function lowestPositiveEntryPrice(pkg: AlRamlahVendorSyncPackageV2): number {
  const candidates = [
    pkg.trueNetPkr.sharing,
    pkg.trueNetPkr.quint,
    pkg.trueNetPkr.quad,
    pkg.trueNetPkr.triple,
    pkg.trueNetPkr.double,
  ].filter((n): n is number => typeof n === "number" && n > 0)
  return candidates.length > 0
    ? Math.min(...candidates)
    : Number.MAX_SAFE_INTEGER
}

function expandHotelOptionToPackageV2(
  basePkg: AlRamlahVendorSyncPackageV2,
  opt: AlRamlahVendorSyncHotelOptionV2
): AlRamlahVendorSyncPackageV2 {
  const matchesBaseNights =
    basePkg.durationDays > 0 &&
    opt.makkahNights === basePkg.makkahNights &&
    opt.madinahNights === basePkg.madinahNights

  const durationDays = matchesBaseNights
    ? basePkg.durationDays
    : Math.max(1, Math.min(90, opt.makkahNights + opt.madinahNights + 1))

  return {
    ...basePkg,
    vendorExternalRef: opt.optionRef,
    title: opt.title,
    durationDays,
    makkahNights: opt.makkahNights,
    madinahNights: opt.madinahNights,
    makkahHotel: opt.makkahHotel,
    madinahHotel: opt.madinahHotel,
    trueNetPkr: opt.trueNetPkr,
    hotelOptions: undefined,
  }
}

const syncItemUuidSchema = z.string().uuid("Invalid vendor sync item ID.")

/**
 * Fetches all `hotelOptions` (up to 512+ combinations) for a single Flight-Matrix `vendor_sync_items`
 * row on demand (`super_admin` only), keeping RSC payloads on `/admin/sync` lightweight.
 */
export async function getFlightGroupHotelOptionsAction(syncItemId: string) {
  await requireSuperAdmin()

  const parsedId = syncItemUuidSchema.safeParse(syncItemId)
  if (!parsedId.success) {
    return {
      success: false as const,
      error: "Invalid vendor sync item ID.",
    }
  }

  try {
    const row = await db.query.vendorSyncItems.findFirst({
      where: and(
        eq(schema.vendorSyncItems.id, parsedId.data),
        eq(schema.vendorSyncItems.itemKind, "umrah_package")
      ),
    })

    if (!row) {
      return {
        success: false as const,
        error: "Flight group sync item not found.",
      }
    }

    const rawPayload = row.payloadJson ?? {}
    const hydrated =
      hydrateStoredVendorPackagePayload(rawPayload) ?? rawPayload
    const pkg = parseStagedPackagePayload(hydrated)
    if (!pkg) {
      return {
        success: false as const,
        error: "Sync item contains an invalid package payload.",
      }
    }

    if (pkg.hotelOptions && pkg.hotelOptions.length > 0) {
      return {
        success: true as const,
        hotelOptions: pkg.hotelOptions,
      }
    }

    const synthesizedSingleOption: AlRamlahVendorSyncHotelOptionV2 = {
      optionRef: pkg.vendorExternalRef,
      title: pkg.title,
      makkahNights: pkg.makkahNights,
      madinahNights: pkg.madinahNights,
      makkahHotel: pkg.makkahHotel,
      madinahHotel: pkg.madinahHotel,
      trueNetPkr: pkg.trueNetPkr,
    }

    return {
      success: true as const,
      hotelOptions: [synthesizedSingleOption],
    }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to load flight group hotel options.",
    }
  }
}

/**
 * Returns all hotel combinations on an active Umrah package for Admin Studio inspection (`admin` / `super_admin`).
 * Redacts all `net*` and `profit*` fields for non-`super_admin` staff (`CONST-SEC-04`).
 */
export async function getAdminFlightOptionsAction(packageId: string) {
  const session = await requireAdmin()

  const parsedId = syncItemUuidSchema.safeParse(packageId)
  if (!parsedId.success) {
    return {
      success: false as const,
      error: "Invalid group package ID.",
    }
  }

  const includeWholesale = session.user.role === "super_admin"
  const data = await queryAdminFlightHotelOptions(
    parsedId.data,
    includeWholesale,
    {
      includeInactive: true,
      includeWithoutFutureDepartures: true,
    }
  )
  if (!data) {
    return {
      success: false as const,
      error: "Umrah flight package not found.",
    }
  }

  return {
    success: true as const,
    includeWholesale,
    flight: data.flight,
    options: data.options,
  }
}

/**
 * Imports a raw JSON string or object containing `al-ramlah-vendor-sync/v2` into `vendor_sync_items`
 * and auto-publishes/updates inventory (`super_admin` only).
 */
export async function importVendorSyncPayloadAction(rawJsonOrObject: unknown) {
  const session = await requireSuperAdmin()

  let payloadBytes = 0
  if (typeof rawJsonOrObject === "string") {
    payloadBytes = Buffer.byteLength(rawJsonOrObject, "utf8")
  } else if (rawJsonOrObject !== null && rawJsonOrObject !== undefined) {
    try {
      payloadBytes = Buffer.byteLength(
        JSON.stringify(rawJsonOrObject) ?? "",
        "utf8"
      )
    } catch {
      return {
        success: false as const,
        error: "Invalid JSON syntax in vendor sync payload.",
      }
    }
  }

  if (payloadBytes > MAX_MANUAL_SYNC_IMPORT_BYTES) {
    return {
      success: false as const,
      error:
        "Vendor sync payload exceeds the 3.5 MB import limit. Split the batch or sync via npm run vendor:sync.",
    }
  }

  const rateLimit = await enforceRateLimit(
    "admin:vendor-sync-import",
    session.user.id,
    { max: 20, windowSec: 60 }
  )
  if (!rateLimit.allowed) {
    return {
      success: false as const,
      error: `Too many vendor sync imports. Please wait ${rateLimit.retryAfterSec} seconds and try again.`,
    }
  }

  let candidate: unknown = rawJsonOrObject
  if (typeof rawJsonOrObject === "string") {
    try {
      candidate = JSON.parse(rawJsonOrObject) as unknown
    } catch {
      return {
        success: false as const,
        error: "Invalid JSON syntax in vendor sync payload.",
      }
    }
  }

  // Convenience unwrap if SAER HTTP wrapper `{ exportedAtPkt, payload: ... }` was pasted manually
  if (
    candidate &&
    typeof candidate === "object" &&
    "payload" in candidate &&
    !("schemaVersion" in candidate)
  ) {
    candidate = (candidate as { payload: unknown }).payload
  }

  const parsed = alRamlahVendorSyncPayloadV2Schema.safeParse(candidate)
  if (!parsed.success) {
    return {
      success: false as const,
      error:
        parsed.error.issues[0]?.message ||
        "Payload does not match al-ramlah-vendor-sync/v2 schema.",
    }
  }

  try {
    const summary = await withTransaction(async (tx) => {
      const res = await ingestVendorSyncPayloadTx(tx, parsed.data)

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "vendor_sync.manual_import",
          entityType: "vendor_sync",
          entityId: res.supplierId,
          after: { ...res },
        },
        tx
      )

      return res
    })

    revalidateVendorInventorySurface({
      packagesMutated:
        summary.autoPublishedPackages > 0 ||
        summary.autoUpdatedPackages > 0 ||
        (summary.closedMissingPackages ?? 0) > 0 ||
        (summary.closedMissingDepartures ?? 0) > 0,
      ticketsMutated:
        summary.autoPublishedTickets > 0 ||
        summary.autoUpdatedTickets > 0 ||
        (summary.closedMissingTickets ?? 0) > 0,
      hotelsMutated: summary.syncedHotels > 0,
    })
    return { success: true as const, summary }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error ? err.message : "Failed to ingest vendor payload.",
    }
  }
}

const updateSupplierMarkupSchema = z.object({
  supplierId: z.string().uuid("Invalid supplier ID."),
  umrahMarkupMode: z.enum(["fixed_pkr", "percent"]),
  umrahMarkupValue: z.number().int().min(0).max(50_000_000),
  ticketMarkupMode: z.enum(["fixed_pkr", "percent"]),
  ticketMarkupValue: z.number().int().min(0).max(50_000_000),
  infantMarkupMode: z.enum(["fixed_pkr", "percent"]).optional(),
  infantMarkupValue: z.number().int().min(0).max(50_000_000).optional(),
  cwbMarkupValue: z.number().int().min(0).max(50_000_000).nullable().optional(),
  commissionDeductionPkr: z.number().int().min(0).max(500_000).optional(),
  upskyCommissionDeductionPkr: z
    .number()
    .int()
    .min(0)
    .max(500_000)
    .optional(),
  ticketUmrahCommissionDeductionPkr: z
    .number()
    .int()
    .min(0)
    .max(500_000)
    .optional(),
  ticketOtherCommissionDeductionPkr: z
    .number()
    .int()
    .min(0)
    .max(500_000)
    .optional(),
  overwriteCustomMarkups: z.boolean().optional().default(false),
})

/**
 * Updates supplier Umrah & Ticket markup rules and bulk-recalculates retail PKR across
 * all linked `umrah_package_options` and `group_tickets` (`super_admin` only),
 * preserving `0` ("On Request").
 */
export async function updateSupplierMarkupAndRecalculateAction(
  rawInput: unknown
) {
  const session = await requireSuperAdmin()

  const parsed = updateSupplierMarkupSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      error:
        parsed.error.issues[0]?.message ?? "Invalid supplier markup settings.",
    }
  }

  const input = parsed.data
  const now = new Date()

  try {
    const result = await withTransaction(async (tx) => {
      const [existingSupplier] = await tx
        .select()
        .from(schema.suppliers)
        .where(eq(schema.suppliers.id, input.supplierId))
        .limit(1)

      if (!existingSupplier) {
        throw new Error("Supplier record not found.")
      }

      const prevCommission = existingSupplier.commissionDeductionPkr ?? 0
      const resolvedNextCommission =
        input.commissionDeductionPkr ?? input.upskyCommissionDeductionPkr
      const supportsCommissionDeduction =
        existingSupplier.supportsCommissionDeduction === true ||
        supportsSupplierCommission(existingSupplier.vendorAdapter)
      const supportsTicketCommissionDeduction =
        supportsSupplierTicketCommission(existingSupplier.vendorAdapter)
      const nextCommission =
        supportsCommissionDeduction && resolvedNextCommission !== undefined
          ? resolvedNextCommission
          : prevCommission
      const commissionDelta = supportsCommissionDeduction
        ? nextCommission - prevCommission
        : 0
      const prevTicketUmrahCommission =
        existingSupplier.ticketUmrahCommissionDeductionPkr ?? 0
      const nextTicketUmrahCommission =
        supportsTicketCommissionDeduction &&
        input.ticketUmrahCommissionDeductionPkr !== undefined
          ? input.ticketUmrahCommissionDeductionPkr
          : prevTicketUmrahCommission
      const prevTicketOtherCommission =
        existingSupplier.ticketOtherCommissionDeductionPkr ?? 0
      const nextTicketOtherCommission =
        supportsTicketCommissionDeduction &&
        input.ticketOtherCommissionDeductionPkr !== undefined
          ? input.ticketOtherCommissionDeductionPkr
          : prevTicketOtherCommission
      const ticketUmrahCommissionDelta = supportsTicketCommissionDeduction
        ? nextTicketUmrahCommission - prevTicketUmrahCommission
        : 0
      const ticketOtherCommissionDelta = supportsTicketCommissionDeduction
        ? nextTicketOtherCommission - prevTicketOtherCommission
        : 0

      const nextInfantMarkupMode =
        input.infantMarkupMode ?? existingSupplier.infantMarkupMode
      const nextInfantMarkupValue =
        input.infantMarkupValue ?? existingSupplier.infantMarkupValue
      const nextCwbMarkupValue =
        input.cwbMarkupValue !== undefined
          ? input.cwbMarkupValue
          : existingSupplier.cwbMarkupValue

      await tx
        .update(schema.suppliers)
        .set({
          umrahMarkupMode: input.umrahMarkupMode,
          umrahMarkupValue: input.umrahMarkupValue,
          ticketMarkupMode: input.ticketMarkupMode,
          ticketMarkupValue: input.ticketMarkupValue,
          ...(input.infantMarkupMode !== undefined
            ? { infantMarkupMode: input.infantMarkupMode }
            : {}),
          ...(input.infantMarkupValue !== undefined
            ? { infantMarkupValue: input.infantMarkupValue }
            : {}),
          ...(input.cwbMarkupValue !== undefined
            ? { cwbMarkupValue: input.cwbMarkupValue }
            : {}),
          ...(supportsCommissionDeduction && resolvedNextCommission !== undefined
            ? {
                commissionDeductionPkr: resolvedNextCommission,
              }
            : {}),
          ...(supportsTicketCommissionDeduction &&
          input.ticketUmrahCommissionDeductionPkr !== undefined
            ? {
                ticketUmrahCommissionDeductionPkr:
                  input.ticketUmrahCommissionDeductionPkr,
              }
            : {}),
          ...(supportsTicketCommissionDeduction &&
          input.ticketOtherCommissionDeductionPkr !== undefined
            ? {
                ticketOtherCommissionDeductionPkr:
                  input.ticketOtherCommissionDeductionPkr,
              }
            : {}),
          updatedAt: now,
        })
        .where(eq(schema.suppliers.id, input.supplierId))

      const recalcStats = await recalculateSupplierInventoryTx(tx, {
        supplierId: input.supplierId,
        vendorAdapter: existingSupplier.vendorAdapter,
        umrahMarkupMode: input.umrahMarkupMode,
        umrahMarkupValue: input.umrahMarkupValue,
        ticketMarkupMode: input.ticketMarkupMode,
        ticketMarkupValue: input.ticketMarkupValue,
        infantMarkupMode: nextInfantMarkupMode,
        infantMarkupValue: nextInfantMarkupValue,
        cwbMarkupValue: nextCwbMarkupValue,
        commissionDelta,
        ticketUmrahCommissionDelta,
        ticketOtherCommissionDelta,
        supportsCommissionDeduction,
        supportsTicketCommissionDeduction,
        recalcPackages: true,
        recalcTickets: true,
        overwriteCustomMarkups: input.overwriteCustomMarkups,
        now,
      })

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "vendor_sync.update_markup_and_recalculate",
          entityType: "supplier",
          entityId: input.supplierId,
          before: {
            umrahMarkupMode: existingSupplier.umrahMarkupMode,
            umrahMarkupValue: existingSupplier.umrahMarkupValue,
            ticketMarkupMode: existingSupplier.ticketMarkupMode,
            ticketMarkupValue: existingSupplier.ticketMarkupValue,
            infantMarkupMode: existingSupplier.infantMarkupMode,
            infantMarkupValue: existingSupplier.infantMarkupValue,
            cwbMarkupValue: existingSupplier.cwbMarkupValue,
            commissionDeductionPkr: prevCommission,
            ticketUmrahCommissionDeductionPkr: prevTicketUmrahCommission,
            ticketOtherCommissionDeductionPkr: prevTicketOtherCommission,
          },
          after: {
            umrahMarkupMode: input.umrahMarkupMode,
            umrahMarkupValue: input.umrahMarkupValue,
            ticketMarkupMode: input.ticketMarkupMode,
            ticketMarkupValue: input.ticketMarkupValue,
            infantMarkupMode: nextInfantMarkupMode,
            infantMarkupValue: nextInfantMarkupValue,
            cwbMarkupValue: nextCwbMarkupValue,
            commissionDeductionPkr: nextCommission,
            commissionDelta,
            ticketUmrahCommissionDeductionPkr: nextTicketUmrahCommission,
            ticketOtherCommissionDeductionPkr: nextTicketOtherCommission,
            ticketUmrahCommissionDelta,
            ticketOtherCommissionDelta,
            overwriteCustomMarkups: input.overwriteCustomMarkups,
            ...recalcStats,
          },
        },
        tx
      )

      return {
        supplierId: input.supplierId,
        ...recalcStats,
      }
    })

    revalidateVendorInventorySurface({
      packagesMutated: result.updatedPackagesCount > 0,
      ticketsMutated: result.updatedTicketsCount > 0,
    })
    return { success: true as const, ...result }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to update supplier markup rules.",
    }
  }
}

const toggleInventoryActiveSchema = z.object({
  itemType: z.enum(["umrah_package", "group_ticket"]),
  id: z.string().uuid("Invalid inventory item ID."),
  isActive: z.boolean(),
})

/**
 * Toggles `isPublished` on an `umrah_package_options` record or `isActive` on a `group_tickets` record,
 * updates flight group/ticket statuses and `closedReason` safely, and syncs linked `vendor_sync_items.status` (`super_admin` only).
 */
export async function toggleInventoryActiveAction(rawInput: unknown) {
  const session = await requireSuperAdmin()

  const parsed = toggleInventoryActiveSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid toggle request.",
    }
  }

  const { itemType, id, isActive } = parsed.data
  const now = new Date()
  const todayPktIso = getTodayPktIsoDate(now)
  const nextSyncStatus = isActive ? "published" : "dismissed"

  try {
    const out = await withTransaction(async (tx) => {
      let targetSlug: string | null = null

      if (itemType === "umrah_package") {
        const [updated] = await tx
          .update(schema.umrahPackageOptions)
          .set({ isPublished: isActive, updatedAt: now })
          .where(eq(schema.umrahPackageOptions.id, id))
          .returning({
            id: schema.umrahPackageOptions.id,
            slug: schema.umrahPackageOptions.slug,
            flightGroupId: schema.umrahPackageOptions.flightGroupId,
          })

        if (!updated) {
          throw new Error("Umrah package option not found.")
        }
        targetSlug = updated.slug

        const [fg] = await tx
          .select({
            id: schema.umrahFlightGroups.id,
            packageMode: schema.umrahFlightGroups.packageMode,
            departureDate: schema.umrahFlightGroups.departureDate,
            totalSeats: schema.umrahFlightGroups.totalSeats,
            bookedSeats: schema.umrahFlightGroups.bookedSeats,
            status: schema.umrahFlightGroups.status,
            closedReason: schema.umrahFlightGroups.closedReason,
          })
          .from(schema.umrahFlightGroups)
          .where(eq(schema.umrahFlightGroups.id, updated.flightGroupId))
          .limit(1)

        if (fg && fg.packageMode === "with_flight") {
          if (!isActive) {
            const [otherLive] = await tx
              .select({ id: schema.umrahPackageOptions.id })
              .from(schema.umrahPackageOptions)
              .where(
                and(
                  eq(schema.umrahPackageOptions.flightGroupId, fg.id),
                  eq(schema.umrahPackageOptions.isPublished, true)
                )
              )
              .limit(1)
            if (
              !otherLive &&
              (fg.status === "open" || fg.status === "filling_fast")
            ) {
              await tx
                .update(schema.umrahFlightGroups)
                .set({
                  status: "closed",
                  closedReason: "manual_admin",
                  updatedAt: now,
                })
                .where(eq(schema.umrahFlightGroups.id, fg.id))
            }
          } else if (fg.departureDate && fg.departureDate < todayPktIso) {
            if (fg.status !== "sold_out") {
              await tx
                .update(schema.umrahFlightGroups)
                .set({
                  status: "closed",
                  closedReason: "expired",
                  updatedAt: now,
                })
                .where(eq(schema.umrahFlightGroups.id, fg.id))
            }
          } else if (
            fg.closedReason !== "vendor_missing" &&
            (fg.status === "closed" || fg.closedReason === "manual_admin")
          ) {
            const reopenedStatus = computeInventorySeatStatus({
              totalSeats: fg.totalSeats,
              bookedSeats: fg.bookedSeats,
            })
            await tx
              .update(schema.umrahFlightGroups)
              .set({
                status: reopenedStatus,
                closedReason: null,
                updatedAt: now,
              })
              .where(eq(schema.umrahFlightGroups.id, fg.id))
          }
        }

        await tx
          .update(schema.vendorSyncItems)
          .set({ status: nextSyncStatus, updatedAt: now })
          .where(
            and(
              eq(schema.vendorSyncItems.publishedOptionId, id),
              notInArray(schema.vendorSyncItems.status, [
                "removed_upstream",
                "quarantined",
              ])
            )
          )
      } else {
        const [existingTicket] = await tx
          .select({
            id: schema.groupTickets.id,
            slug: schema.groupTickets.slug,
            outboundDate: schema.groupTickets.outboundDate,
            totalSeats: schema.groupTickets.totalSeats,
            bookedSeats: schema.groupTickets.bookedSeats,
            status: schema.groupTickets.status,
            closedReason: schema.groupTickets.closedReason,
          })
          .from(schema.groupTickets)
          .where(eq(schema.groupTickets.id, id))
          .limit(1)

        if (!existingTicket) {
          throw new Error("Group ticket not found.")
        }
        targetSlug = existingTicket.slug

        let nextTicketStatus: "open" | "filling_fast" | "sold_out" | "closed"
        let nextClosedReason: "manual_admin" | "vendor_missing" | "expired" | null

        if (!isActive) {
          nextTicketStatus =
            existingTicket.totalSeats > 0 &&
            existingTicket.bookedSeats >= existingTicket.totalSeats
              ? "sold_out"
              : "closed"
          nextClosedReason =
            nextTicketStatus === "closed" ? "manual_admin" : null
        } else if (existingTicket.outboundDate < todayPktIso) {
          nextTicketStatus =
            existingTicket.totalSeats > 0 &&
            existingTicket.bookedSeats >= existingTicket.totalSeats
              ? "sold_out"
              : "closed"
          nextClosedReason = nextTicketStatus === "closed" ? "expired" : null
        } else {
          nextTicketStatus = computeInventorySeatStatus({
            totalSeats: existingTicket.totalSeats,
            bookedSeats: existingTicket.bookedSeats,
          })
          nextClosedReason = null
        }

        await tx
          .update(schema.groupTickets)
          .set({
            isActive,
            status: nextTicketStatus,
            closedReason: nextClosedReason,
            updatedAt: now,
          })
          .where(eq(schema.groupTickets.id, id))

        await tx
          .update(schema.vendorSyncItems)
          .set({ status: nextSyncStatus, updatedAt: now })
          .where(
            and(
              eq(schema.vendorSyncItems.publishedTicketId, id),
              notInArray(schema.vendorSyncItems.status, [
                "removed_upstream",
                "quarantined",
              ])
            )
          )
      }

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "vendor_sync.toggle_inventory_active",
          entityType: itemType,
          entityId: id,
          after: { isActive, syncStatus: nextSyncStatus },
        },
        tx
      )

      await bumpInventoryRevisionTx(tx)

      return { targetSlug }
    })

    revalidateVendorInventorySurface(
      itemType === "umrah_package"
        ? {
            extraPathsOrSlugs: out.targetSlug ? [out.targetSlug] : undefined,
            packagesMutated: true,
          }
        : {
            ticketsMutated: true,
          }
    )

    return { success: true as const, itemType, id, isActive }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to toggle inventory visibility.",
    }
  }
}

const extendedCurateAndPublishStagedFlightGroupSchema =
  curateAndPublishStagedFlightGroupSchema.extend({
    selectedOptionRefs: z
      .array(z.string().trim().min(1).max(160))
      .max(512, "Cannot bundle more than 512 hotel options in one group package")
      .optional(),
  })

/**
 * Curates 1..N staged `umrah_package` items (either legacy multi-row selections or Flight-Matrix
 * `hotelOptions[]` filtered via `selectedOptionRefs` + `primaryOptionRef`) into live V2
 * `umrah_flight_groups`, `umrah_package_options`, and `umrah_package_stay_legs` with retail PKR computed server-side.
 */
export async function curateAndPublishStagedFlightGroupAction(
  rawInput: unknown
) {
  const session = await requireSuperAdmin()
  const parsed =
    extendedCurateAndPublishStagedFlightGroupSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message || "Invalid curation parameters.",
    }
  }

  const input = parsed.data
  const uniqueIds = Array.from(new Set(input.syncItemIds))
  const selectedOptionRefsSet =
    input.selectedOptionRefs && input.selectedOptionRefs.length > 0
      ? new Set(input.selectedOptionRefs)
      : null

  try {
    const result = await withTransaction(async (tx) => {
      const items = await tx.query.vendorSyncItems.findMany({
        where: and(
          inArray(schema.vendorSyncItems.id, uniqueIds),
          eq(schema.vendorSyncItems.itemKind, "umrah_package")
        ),
        with: {
          supplier: true,
        },
      })

      if (items.length === 0) {
        throw new Error("No matching staged Umrah packages found.")
      }

      interface ExpandedCandidateEntry {
        row: (typeof items)[number]
        pkg: AlRamlahVendorSyncPackageV2
        isFromMatrix: boolean
      }

      const decodedEntries: ExpandedCandidateEntry[] = []

      for (const row of items) {
        const rawPayload = row.payloadJson ?? {}
        const hydrated =
          hydrateStoredVendorPackagePayload(rawPayload) ?? rawPayload
        const pkg = parseStagedPackagePayload(hydrated)
        if (!pkg) continue

        if (pkg.hotelOptions && pkg.hotelOptions.length > 0) {
          let chosenOptions: AlRamlahVendorSyncHotelOptionV2[]
          if (selectedOptionRefsSet) {
            chosenOptions = pkg.hotelOptions.filter((opt) =>
              selectedOptionRefsSet.has(opt.optionRef)
            )
            if (
              chosenOptions.length === 0 &&
              selectedOptionRefsSet.has(pkg.vendorExternalRef)
            ) {
              decodedEntries.push({ row, pkg, isFromMatrix: true })
              continue
            }
          } else {
            chosenOptions = pkg.hotelOptions.slice(0, 512)
          }

          for (const opt of chosenOptions) {
            decodedEntries.push({
              row,
              pkg: expandHotelOptionToPackageV2(pkg, opt),
              isFromMatrix: true,
            })
          }
        } else {
          if (
            selectedOptionRefsSet &&
            !selectedOptionRefsSet.has(pkg.vendorExternalRef)
          ) {
            continue
          }
          decodedEntries.push({ row, pkg, isFromMatrix: false })
        }
      }

      if (decodedEntries.length === 0) {
        throw new Error(
          selectedOptionRefsSet
            ? "None of the selected hotel options matched this flight group."
            : "Selected sync items contain invalid package payloads."
        )
      }

      if (decodedEntries.length > 512) {
        throw new Error(
          "Cannot bundle more than 512 hotel options in one group package."
        )
      }

      const sortedItems = [...decodedEntries].sort((a, b) => {
        const aIsPrimary = input.primaryOptionRef
          ? a.pkg.vendorExternalRef === input.primaryOptionRef
          : Boolean(
              input.primarySyncItemId && a.row.id === input.primarySyncItemId
            )
        const bIsPrimary = input.primaryOptionRef
          ? b.pkg.vendorExternalRef === input.primaryOptionRef
          : Boolean(
              input.primarySyncItemId && b.row.id === input.primarySyncItemId
            )

        if (aIsPrimary !== bIsPrimary) {
          return aIsPrimary ? -1 : 1
        }
        return lowestPositiveEntryPrice(a.pkg) - lowestPositiveEntryPrice(b.pkg)
      })

      const primaryEntry = sortedItems[0]!
      const primaryRow = primaryEntry.row
      const primaryPkg = primaryEntry.pkg
      const supplier = primaryRow.supplier

      const markupMode = input.markupMode ?? supplier.umrahMarkupMode
      const markupValue = input.markupValue ?? supplier.umrahMarkupValue
      const hasCustomMarkup =
        markupMode !== supplier.umrahMarkupMode ||
        markupValue !== supplier.umrahMarkupValue

      const primaryCommissionDeltaPkr = computeMatrixOptionCommissionDeltaPkr(
        supplier,
        primaryRow.payloadJson && typeof primaryRow.payloadJson === "object"
          ? (primaryRow.payloadJson as Record<string, unknown>)
          : undefined,
        primaryPkg.packageMode
      )

      const sharingNet = adjustMatrixBedNetPkr(
        toOptionalPositiveInt(primaryPkg.trueNetPkr.sharing),
        primaryCommissionDeltaPkr
      )
      const quintNet = adjustMatrixBedNetPkr(
        toOptionalPositiveInt(primaryPkg.trueNetPkr.quint),
        primaryCommissionDeltaPkr
      )
      const quadNet = adjustMatrixBedNetPkr(
        toOptionalPositiveInt(primaryPkg.trueNetPkr.quad),
        primaryCommissionDeltaPkr
      )
      const tripleNet = adjustMatrixBedNetPkr(
        toOptionalPositiveInt(primaryPkg.trueNetPkr.triple),
        primaryCommissionDeltaPkr
      )
      const doubleNet = adjustMatrixBedNetPkr(
        toOptionalPositiveInt(primaryPkg.trueNetPkr.double),
        primaryCommissionDeltaPkr
      )
      const childWithoutBedNet = toOptionalPositiveInt(
        primaryPkg.trueNetPkr.childWithoutBed
      )
      const infantNet = toOptionalPositiveInt(primaryPkg.trueNetPkr.infant)

      const sharingRetail = computeVendorRetailPricePkr(
        sharingNet,
        markupMode,
        markupValue
      )
      const quintRetail = computeVendorRetailPricePkr(
        quintNet,
        markupMode,
        markupValue
      )
      const quadRetail = computeVendorRetailPricePkr(
        quadNet,
        markupMode,
        markupValue
      )
      const tripleRetail = computeVendorRetailPricePkr(
        tripleNet,
        markupMode,
        markupValue
      )
      const doubleRetail = computeVendorRetailPricePkr(
        doubleNet,
        markupMode,
        markupValue
      )
      const childWithoutBedRetail = computeVendorCwbRetailPricePkr(
        childWithoutBedNet,
        markupMode,
        markupValue,
        hasCustomMarkup ? null : supplier.cwbMarkupValue
      )
      const infantRetail = computeVendorInfantRetailPricePkr(
        infantNet,
        markupMode,
        markupValue,
        hasCustomMarkup
          ? undefined
          : {
              mode: supplier.infantMarkupMode,
              value: supplier.infantMarkupValue,
            }
      )

      const primaryMakkahName = cleanSyncedHotelName(
        primaryPkg.makkahHotel.name,
        "Makkah Hotel"
      )
      const primaryMadinahName = primaryPkg.madinahHotel?.name
        ? cleanSyncedHotelName(primaryPkg.madinahHotel.name, "Madinah Hotel")
        : null

      const primaryMakkahCanonical = canonicalizeHotelName(
        "makkah",
        primaryPkg.makkahHotel.name
      )
      const primaryMadinahCanonical = primaryPkg.madinahHotel
        ? canonicalizeHotelName("madinah", primaryPkg.madinahHotel.name)
        : null
      const primaryMakkahDist = coerceVendorDistanceMeters(
        primaryPkg.makkahHotel.distanceMeters,
        primaryMakkahCanonical.extractedDistanceMeters
      )
      const primaryMadinahDist = primaryPkg.madinahHotel
        ? coerceVendorDistanceMeters(
            primaryPkg.madinahHotel.distanceMeters,
            primaryMadinahCanonical?.extractedDistanceMeters
          )
        : null
      const primaryMakkahOrSimilar = Boolean(
        primaryPkg.makkahHotel.orSimilar === true ||
          primaryMakkahCanonical.orSimilar
      )
      const primaryMadinahOrSimilar = Boolean(
        primaryPkg.madinahHotel &&
          (primaryPkg.madinahHotel.orSimilar === true ||
            primaryMadinahCanonical?.orSimilar)
      )

      const airlineId = await resolveOrCreateAirlineIdTx(
        tx,
        primaryPkg.airlineIataCode,
        primaryPkg.airlineName,
        primaryPkg.outboundFlight?.flightNumber
      )
      const makkahHotelId = await resolveMatchingHotelIdTx(
        tx,
        "makkah",
        primaryPkg.makkahHotel.name,
        {
          supplierId: supplier.id,
          vendorHotelRef: primaryPkg.makkahHotel.vendorHotelRef,
        }
      )
      const madinahHotelId = await resolveMatchingHotelIdTx(
        tx,
        "madinah",
        primaryPkg.madinahHotel?.name ?? null,
        {
          supplierId: supplier.id,
          vendorHotelRef: primaryPkg.madinahHotel?.vendorHotelRef,
        }
      )

      const curatedSiblingCount = sortedItems.length - 1
      void curatedSiblingCount

      const durationDays = resolveVendorDurationDays(primaryPkg)
      const resolvedTitle =
        sanitizeVendorFreeText(input.title?.trim() || primaryPkg.title) ||
        primaryPkg.title
      const resolvedTier =
        input.tier ??
        inferPackageTierFromSpecs(
          primaryPkg.makkahHotel.distanceMeters,
          primaryPkg.makkahHotel.stars,
          primaryPkg.makkahHotel.isShuttle
        )

      const now = new Date()
      const todayPktIso = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Karachi",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now)

      const mapToV2Tier = (
        t: typeof resolvedTier
      ): typeof schema.umrahPackageOptions.$inferInsert.tier => {
        if (t === "vip_5star") return "5_star"
        if (t === "gold") return "4_star"
        if (t === "silver") return "3_star"
        return "economy"
      }

      const toP10OptPrice = (val: number | null | undefined): number | null => {
        if (val === null || val === undefined || !Number.isFinite(val)) {
          return null
        }
        const r = Math.round(val)
        if (r === 0) return 0
        if (r < 5000) return null
        return r
      }

      const depDate =
        primaryPkg.packageMode === "with_flight"
          ? primaryPkg.outboundFlight?.departureDate || null
          : null
      const rawRet =
        primaryPkg.packageMode === "with_flight"
          ? primaryPkg.returnFlight?.departureDate || null
          : null
      const retDate =
        depDate && rawRet && rawRet > depDate
          ? rawRet
          : depDate
            ? addDaysToIsoDate(depDate, Math.max(1, durationDays - 1))
            : null

      const departureCityId =
        primaryPkg.packageMode === "with_flight"
          ? await resolveDepartureCityIdTx(tx, primaryPkg.gatewayCode)
          : null
      const depArrivalCode =
        primaryPkg.packageMode === "with_flight"
          ? (primaryPkg.arrivalAirportCode || "JED").trim().toUpperCase() ||
            "JED"
          : null
      const depStopsCount =
        primaryPkg.packageMode === "with_flight"
          ? normalizeStopsCount(
              primaryPkg.outboundFlight?.stops,
              primaryPkg.outboundFlight?.isDirect
            )
          : 0
      const depViaAirportCode =
        primaryPkg.packageMode === "with_flight"
          ? normalizeViaAirportCode(
              primaryPkg.outboundFlight?.viaAirportCode,
              depStopsCount
            )
          : null
      const depIsDirect =
        primaryPkg.packageMode === "with_flight"
          ? primaryPkg.outboundFlight?.isDirect !== undefined
            ? primaryPkg.outboundFlight.isDirect && depStopsCount === 0
            : depStopsCount === 0
          : true
      const depSegmentsJson =
        primaryPkg.packageMode === "with_flight"
          ? buildPersistedFlightSegmentsJson(
              primaryPkg.outboundFlight?.segments,
              primaryPkg.returnFlight?.segments
            )
          : null
      const depOutboundBaggageKg =
        primaryPkg.packageMode === "with_flight"
          ? parseBaggageWeightKg(
              primaryPkg.outboundFlight?.baggageKg,
              primaryPkg.outboundFlight?.baggage
            )
          : null
      const depReturnBaggageKg =
        primaryPkg.packageMode === "with_flight"
          ? parseBaggageWeightKg(
              primaryPkg.returnFlight?.baggageKg,
              primaryPkg.returnFlight?.baggage
            )
          : null
      const resolvedBaggageAllowance =
        primaryPkg.packageMode === "with_flight"
          ? formatFlightBaggageAllowance(
              primaryPkg.outboundFlight?.baggage,
              primaryPkg.returnFlight?.baggage
            )
          : null
      const cleanAirlineName = sanitizeVendorFreeText(primaryPkg.airlineName)
      const resolvedAirlineForKey =
        primaryPkg.packageMode === "with_flight"
          ? resolveCleanAirlineIdentity(
              primaryPkg.airlineIataCode,
              primaryPkg.airlineName,
              primaryPkg.outboundFlight?.flightNumber
            )
          : { iataCode: null, name: "" }
      const depCanonicalFlightKey =
        primaryPkg.packageMode === "with_flight" && depDate && retDate
          ? buildNormalizedCanonicalFlightKey({
              gatewayCode: primaryPkg.gatewayCode,
              arrivalAirportCode: depArrivalCode ?? "JED",
              outboundDate: depDate,
              returnDate: retDate,
              airlineIataCode:
                resolvedAirlineForKey.iataCode ?? primaryPkg.airlineIataCode,
              outboundFlightNumber:
                primaryPkg.outboundFlight?.flightNumber ?? "",
              returnFlightNumber: primaryPkg.returnFlight?.flightNumber ?? null,
              packageMode: "with_flight",
              stopsCount: depStopsCount,
              viaAirportCode: depViaAirportCode,
            }) || null
          : null

      const fgVendorExternalRef = primaryEntry.isFromMatrix
        ? primaryRow.vendorExternalRef
        : primaryPkg.vendorExternalRef

      const [existingFg] = await tx
        .select()
        .from(schema.umrahFlightGroups)
        .where(
          and(
            eq(schema.umrahFlightGroups.supplierId, supplier.id),
            eq(
              schema.umrahFlightGroups.vendorExternalRef,
              fgVendorExternalRef
            )
          )
        )
        .limit(1)

      const seatCapacity = input.totalSeatsOverride
        ? {
            totalSeats: Math.max(
              existingFg?.bookedSeats ?? 0,
              input.totalSeatsOverride
            ),
            vendorReportedSeats: Math.max(
              0,
              Math.floor(primaryPkg.seatsAvailable)
            ),
            soldOutByVendor: false,
          }
        : computeSyncedTotalSeats({
            existingTotalSeats: existingFg?.totalSeats,
            bookedSeats: existingFg?.bookedSeats ?? 0,
            previousVendorReportedSeats: existingFg?.vendorReportedSeats,
            nextVendorSeatsAvailable: primaryPkg.seatsAvailable,
          })
      const fgStatus = computeSyncedInventoryStatus({
        seatCapacity,
        bookedSeats: existingFg?.bookedSeats ?? 0,
        currentStatus: existingFg?.status,
        closedReason: existingFg?.closedReason,
        departureDateIso: depDate ?? undefined,
        todayPktIso,
        forceClosed: !input.isActive,
      })
      const fgClosedReason =
        fgStatus === "closed"
          ? !input.isActive
            ? "manual_admin"
            : depDate && depDate < todayPktIso
              ? "expired"
              : (existingFg?.closedReason ?? "manual_admin")
          : null

      let flightGroupId: string
      if (existingFg) {
        await tx
          .update(schema.umrahFlightGroups)
          .set({
            upstreamSource: primaryPkg.upstreamSource ?? null,
            canonicalFlightKey: depCanonicalFlightKey,
            packageMode: primaryPkg.packageMode,
            departureCityId,
            arrivalAirportCode: depArrivalCode,
            airlineId,
            airlineNameSnapshot:
              primaryPkg.packageMode === "with_flight"
                ? cleanAirlineName || primaryPkg.airlineName
                : null,
            departureDate: depDate,
            returnDate: retDate,
            durationDays,
            outboundFlightNo:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.outboundFlight?.flightNumber ?? null)
                : null,
            outboundDepTime:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.outboundFlight?.departureTime ?? null)
                : null,
            outboundArrTime:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.outboundFlight?.arrivalTime ?? null)
                : null,
            outboundArrivesNextDay:
              primaryPkg.packageMode === "with_flight" &&
              primaryPkg.outboundFlight?.arrivesNextDay === true,
            returnFlightNo:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.returnFlight?.flightNumber ?? null)
                : null,
            returnDepTime:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.returnFlight?.departureTime ?? null)
                : null,
            returnArrTime:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.returnFlight?.arrivalTime ?? null)
                : null,
            returnArrivesNextDay:
              primaryPkg.packageMode === "with_flight" &&
              primaryPkg.returnFlight?.arrivesNextDay === true,
            isDirect: depIsDirect,
            stopsCount: depStopsCount,
            viaAirportCode: depViaAirportCode,
            segmentsJson: depSegmentsJson,
            outboundBaggageKg: depOutboundBaggageKg,
            returnBaggageKg: depReturnBaggageKg,
            baggageLabel: resolvedBaggageAllowance,
            inFlightMealIncluded:
              typeof primaryPkg.outboundFlight?.mealIncluded === "boolean"
                ? primaryPkg.outboundFlight.mealIncluded
                : null,
            totalSeats: seatCapacity.totalSeats,
            vendorAvailableSeats: seatCapacity.vendorReportedSeats,
            vendorReportedSeats: seatCapacity.vendorReportedSeats,
            seatsPlus: primaryPkg.seatsPlus === true,
            status: fgStatus,
            closedReason: fgClosedReason,
            lastSyncedAt: now,
            updatedAt: now,
          })
          .where(eq(schema.umrahFlightGroups.id, existingFg.id))
        flightGroupId = existingFg.id
      } else {
        const batchCode = await allocateUniqueBatchCodeTx(
          tx,
          supplier.id,
          fgVendorExternalRef
        )
        const [insertedFg] = await tx
          .insert(schema.umrahFlightGroups)
          .values({
            batchCode,
            supplierId: supplier.id,
            vendorExternalRef: fgVendorExternalRef,
            upstreamSource: primaryPkg.upstreamSource ?? null,
            canonicalFlightKey: depCanonicalFlightKey,
            packageMode: primaryPkg.packageMode,
            departureCityId,
            arrivalAirportCode: depArrivalCode,
            airlineId,
            airlineNameSnapshot:
              primaryPkg.packageMode === "with_flight"
                ? cleanAirlineName || primaryPkg.airlineName
                : null,
            departureDate: depDate,
            returnDate: retDate,
            durationDays,
            outboundFlightNo:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.outboundFlight?.flightNumber ?? null)
                : null,
            outboundDepTime:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.outboundFlight?.departureTime ?? null)
                : null,
            outboundArrTime:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.outboundFlight?.arrivalTime ?? null)
                : null,
            outboundArrivesNextDay:
              primaryPkg.packageMode === "with_flight" &&
              primaryPkg.outboundFlight?.arrivesNextDay === true,
            returnFlightNo:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.returnFlight?.flightNumber ?? null)
                : null,
            returnDepTime:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.returnFlight?.departureTime ?? null)
                : null,
            returnArrTime:
              primaryPkg.packageMode === "with_flight"
                ? (primaryPkg.returnFlight?.arrivalTime ?? null)
                : null,
            returnArrivesNextDay:
              primaryPkg.packageMode === "with_flight" &&
              primaryPkg.returnFlight?.arrivesNextDay === true,
            isDirect: depIsDirect,
            stopsCount: depStopsCount,
            viaAirportCode: depViaAirportCode,
            segmentsJson: depSegmentsJson,
            outboundBaggageKg: depOutboundBaggageKg,
            returnBaggageKg: depReturnBaggageKg,
            baggageLabel: resolvedBaggageAllowance,
            inFlightMealIncluded:
              typeof primaryPkg.outboundFlight?.mealIncluded === "boolean"
                ? primaryPkg.outboundFlight.mealIncluded
                : null,
            totalSeats: seatCapacity.totalSeats,
            bookedSeats: 0,
            vendorAvailableSeats: seatCapacity.vendorReportedSeats,
            localUnconfirmedHolds: 0,
            vendorReportedSeats: seatCapacity.vendorReportedSeats,
            seatsPlus: primaryPkg.seatsPlus === true,
            status: fgStatus,
            closedReason: fgClosedReason,
            lastSyncedAt: now,
          })
          .returning({ id: schema.umrahFlightGroups.id })
        flightGroupId = insertedFg!.id
      }

      const uniqueSortedItems: ExpandedCandidateEntry[] = []
      const seenOptionRefs = new Set<string>()
      for (const entry of sortedItems) {
        if (seenOptionRefs.has(entry.pkg.vendorExternalRef)) continue
        seenOptionRefs.add(entry.pkg.vendorExternalRef)
        uniqueSortedItems.push(entry)
      }

      const hotelIdCache = new Map<string, string | null>()
      const resolveHotelCached = async (
        city: "makkah" | "madinah",
        hotelName: string | null | undefined,
        vendorHotelRef: string | null | undefined
      ): Promise<string | null> => {
        if (!hotelName) return null
        const cacheKey = `${city}::${hotelName.trim().toLowerCase()}::${vendorHotelRef ?? ""}`
        if (hotelIdCache.has(cacheKey)) {
          return hotelIdCache.get(cacheKey) ?? null
        }
        const resolved = await resolveMatchingHotelIdTx(tx, city, hotelName, {
          supplierId: supplier.id,
          vendorHotelRef,
        })
        hotelIdCache.set(cacheKey, resolved)
        return resolved
      }

      hotelIdCache.set(
        `makkah::${primaryPkg.makkahHotel.name.trim().toLowerCase()}::${primaryPkg.makkahHotel.vendorHotelRef ?? ""}`,
        makkahHotelId
      )
      if (primaryPkg.madinahHotel?.name) {
        hotelIdCache.set(
          `madinah::${primaryPkg.madinahHotel.name.trim().toLowerCase()}::${primaryPkg.madinahHotel.vendorHotelRef ?? ""}`,
          madinahHotelId
        )
      }

      let primaryPackageOptionRow:
        | typeof schema.umrahPackageOptions.$inferSelect
        | null = null

      for (let idx = 0; idx < uniqueSortedItems.length; idx += 1) {
        const entry = uniqueSortedItems[idx]!
        const entryRow = entry.row
        const entryPkg = entry.pkg
        const isPrimary = idx === 0

        const entryCommissionDeltaPkr = isPrimary
          ? primaryCommissionDeltaPkr
          : computeMatrixOptionCommissionDeltaPkr(
              supplier,
              entryRow.payloadJson && typeof entryRow.payloadJson === "object"
                ? (entryRow.payloadJson as Record<string, unknown>)
                : undefined,
              entryPkg.packageMode
            )

        const entrySharingNet = isPrimary
          ? sharingNet
          : adjustMatrixBedNetPkr(
              toOptionalPositiveInt(entryPkg.trueNetPkr.sharing),
              entryCommissionDeltaPkr
            )
        const entryQuintNet = isPrimary
          ? quintNet
          : adjustMatrixBedNetPkr(
              toOptionalPositiveInt(entryPkg.trueNetPkr.quint),
              entryCommissionDeltaPkr
            )
        const entryQuadNet = isPrimary
          ? quadNet
          : adjustMatrixBedNetPkr(
              toOptionalPositiveInt(entryPkg.trueNetPkr.quad),
              entryCommissionDeltaPkr
            )
        const entryTripleNet = isPrimary
          ? tripleNet
          : adjustMatrixBedNetPkr(
              toOptionalPositiveInt(entryPkg.trueNetPkr.triple),
              entryCommissionDeltaPkr
            )
        const entryDoubleNet = isPrimary
          ? doubleNet
          : adjustMatrixBedNetPkr(
              toOptionalPositiveInt(entryPkg.trueNetPkr.double),
              entryCommissionDeltaPkr
            )
        const entryCwbNet = isPrimary
          ? childWithoutBedNet
          : toOptionalPositiveInt(entryPkg.trueNetPkr.childWithoutBed)
        const entryInfantNet = isPrimary
          ? infantNet
          : toOptionalPositiveInt(entryPkg.trueNetPkr.infant)

        const entrySharingRetail = isPrimary
          ? sharingRetail
          : computeVendorRetailPricePkr(entrySharingNet, markupMode, markupValue)
        const entryQuintRetail = isPrimary
          ? quintRetail
          : computeVendorRetailPricePkr(entryQuintNet, markupMode, markupValue)
        const entryQuadRetail = isPrimary
          ? quadRetail
          : computeVendorRetailPricePkr(entryQuadNet, markupMode, markupValue)
        const entryTripleRetail = isPrimary
          ? tripleRetail
          : computeVendorRetailPricePkr(entryTripleNet, markupMode, markupValue)
        const entryDoubleRetail = isPrimary
          ? doubleRetail
          : computeVendorRetailPricePkr(entryDoubleNet, markupMode, markupValue)
        const entryCwbRetail = isPrimary
          ? childWithoutBedRetail
          : computeVendorCwbRetailPricePkr(
              entryCwbNet,
              markupMode,
              markupValue,
              hasCustomMarkup ? null : supplier.cwbMarkupValue
            )
        const entryInfantRetail = isPrimary
          ? infantRetail
          : computeVendorInfantRetailPricePkr(
              entryInfantNet,
              markupMode,
              markupValue,
              hasCustomMarkup
                ? undefined
                : {
                    mode: supplier.infantMarkupMode,
                    value: supplier.infantMarkupValue,
                  }
            )

        const entryMakkahName = isPrimary
          ? primaryMakkahName
          : cleanSyncedHotelName(entryPkg.makkahHotel.name, "Makkah Hotel")
        const entryMadinahName = isPrimary
          ? primaryMadinahName
          : entryPkg.madinahHotel?.name
            ? cleanSyncedHotelName(entryPkg.madinahHotel.name, "Madinah Hotel")
            : null
        const entryMakkahCanonical = isPrimary
          ? primaryMakkahCanonical
          : canonicalizeHotelName("makkah", entryPkg.makkahHotel.name)
        const entryMadinahCanonical = isPrimary
          ? primaryMadinahCanonical
          : entryPkg.madinahHotel
            ? canonicalizeHotelName("madinah", entryPkg.madinahHotel.name)
            : null
        const entryMakkahDist = isPrimary
          ? primaryMakkahDist
          : coerceVendorDistanceMeters(
              entryPkg.makkahHotel.distanceMeters,
              entryMakkahCanonical.extractedDistanceMeters
            )
        const entryMadinahDist = isPrimary
          ? primaryMadinahDist
          : entryPkg.madinahHotel
            ? coerceVendorDistanceMeters(
                entryPkg.madinahHotel.distanceMeters,
                entryMadinahCanonical?.extractedDistanceMeters
              )
            : null
        const entryMakkahOrSimilar = isPrimary
          ? primaryMakkahOrSimilar
          : Boolean(
              entryPkg.makkahHotel.orSimilar === true ||
                entryMakkahCanonical.orSimilar
            )
        const entryMadinahOrSimilar = isPrimary
          ? primaryMadinahOrSimilar
          : Boolean(
              entryPkg.madinahHotel &&
                (entryPkg.madinahHotel.orSimilar === true ||
                  entryMadinahCanonical?.orSimilar)
            )
        const entryMakkahHotelId = isPrimary
          ? makkahHotelId
          : await resolveHotelCached(
              "makkah",
              entryPkg.makkahHotel.name,
              entryPkg.makkahHotel.vendorHotelRef
            )
        const entryMadinahHotelId = isPrimary
          ? madinahHotelId
          : await resolveHotelCached(
              "madinah",
              entryPkg.madinahHotel?.name ?? null,
              entryPkg.madinahHotel?.vendorHotelRef
            )

        const entryTitle = isPrimary
          ? resolvedTitle
          : sanitizeVendorFreeText(entryPkg.title) || entryPkg.title
        const entryTier = isPrimary
          ? resolvedTier
          : inferPackageTierFromSpecs(
              entryPkg.makkahHotel.distanceMeters,
              entryPkg.makkahHotel.stars,
              entryPkg.makkahHotel.isShuttle
            )

        const [existingOpt] = await tx
          .select({
            id: schema.umrahPackageOptions.id,
            slug: schema.umrahPackageOptions.slug,
          })
          .from(schema.umrahPackageOptions)
          .where(
            and(
              eq(schema.umrahPackageOptions.supplierId, supplier.id),
              eq(
                schema.umrahPackageOptions.vendorExternalRef,
                entryPkg.vendorExternalRef
              )
            )
          )
          .limit(1)

        // Flight-Matrix rows pack multiple distinct optionRefs under one vendor_sync_items row:
        // match strictly by (supplierId, optionRef) so curating a second option never overwrites the first.
        const matchedOptionId = entry.isFromMatrix
          ? (existingOpt?.id ?? null)
          : (entryRow.publishedOptionId ?? existingOpt?.id ?? null)

        let existingSlug: string | null = existingOpt?.slug ?? null
        if (!existingSlug && matchedOptionId) {
          const [exOptSlug] = await tx
            .select({ slug: schema.umrahPackageOptions.slug })
            .from(schema.umrahPackageOptions)
            .where(eq(schema.umrahPackageOptions.id, matchedOptionId))
            .limit(1)
          existingSlug = exOptSlug?.slug ?? null
        }

        const neutralFallbackSlug = buildNeutralUmrahPackageSlug(
          supplier.id,
          entryPkg
        )
        const slug = await allocateUniquePackageSlugTx(
          tx,
          isPrimary && input.title?.trim() ? entryTitle : neutralFallbackSlug,
          existingSlug
        )

        const persistedHotelMealPlan = normalizeHotelMealPlanValue(
          entryPkg.hotelMealPlan
        )
        const persistedRoomOccupancyRules = buildPersistedRoomOccupancyRules(
          entryPkg.roomOccupancyRules
        )
        const sanitizedGiftedInclusions = (entryPkg.giftedInclusions ?? [])
          .map((g) => sanitizeVendorFreeText(g))
          .filter((g) => g.length > 0)

        const sharingPkr = toP10OptPrice(entrySharingRetail)
        const quintPkr = toP10OptPrice(entryQuintRetail)
        const quadPkr = toP10OptPrice(entryQuadRetail)
        const triplePkr = toP10OptPrice(entryTripleRetail)
        const doublePkr = toP10OptPrice(entryDoubleRetail)
        const cwbPkr = toP10OptPrice(entryCwbRetail)
        const infantPkr = toP10OptPrice(entryInfantRetail)
        const positiveBeds = [
          sharingPkr,
          quintPkr,
          quadPkr,
          triplePkr,
          doublePkr,
        ].filter((v): v is number => typeof v === "number" && v >= 5000)
        const leadPricePkr =
          positiveBeds.length > 0
            ? Math.min(...positiveBeds)
            : [sharingPkr, quintPkr, quadPkr, triplePkr, doublePkr].some(
                  (v) => v === 0
                )
              ? 0
              : null

        const optionCode = `OPT-${crypto
          .createHash("sha256")
          .update(`${supplier.id}:${entryPkg.vendorExternalRef}`, "utf8")
          .digest("hex")
          .slice(0, 12)
          .toUpperCase()}`

        const optionValues = {
          flightGroupId,
          title: entryTitle,
          slug,
          optionCode,
          tier: mapToV2Tier(entryTier),
          supplierId: supplier.id,
          vendorExternalRef: entryPkg.vendorExternalRef,
          upstreamSource: entryPkg.upstreamSource ?? null,
          priceBasis: deriveVendorPriceBasis(
            supplier.vendorAdapter,
            entryPkg.upstreamSource,
            entryPkg.packageMode
          ),
          totalMakkahNights: entryPkg.makkahNights,
          totalMadinahNights: entryPkg.madinahNights,
          hotelMealPlan: persistedHotelMealPlan,
          includesVisa: entryPkg.includesVisa,
          includesTransport: entryPkg.includesTransport,
          includesZiyarat: entryPkg.includesZiyarat,
          giftedInclusions: sanitizedGiftedInclusions,
          roomOccupancyRulesJson: persistedRoomOccupancyRules,
          isLeadOption: isPrimary && !existingFg,
          isFeatured: isPrimary ? input.isFeatured : false,
          isPublished: input.isActive,
          netSharingPkr: toP10OptPrice(entrySharingNet),
          netQuintPkr: toP10OptPrice(entryQuintNet),
          netQuadPkr: toP10OptPrice(entryQuadNet),
          netTriplePkr: toP10OptPrice(entryTripleNet),
          netDoublePkr: toP10OptPrice(entryDoubleNet),
          netCwbPkr: toP10OptPrice(entryCwbNet),
          netInfantPkr: toP10OptPrice(entryInfantNet),
          sharingPkr,
          quintPkr,
          quadPkr,
          triplePkr,
          doublePkr,
          cwbPkr,
          infantPkr,
          leadPricePkr,
          lockRetailPrices: true,
          lockCuratedHotels: true,
          customMarkupMode: hasCustomMarkup ? markupMode : null,
          customMarkupValue: hasCustomMarkup ? markupValue : null,
          lastSyncedAt: now,
          updatedAt: now,
        }

        let packageOptionRow: typeof schema.umrahPackageOptions.$inferSelect
        if (matchedOptionId && existingSlug) {
          const [updated] = await tx
            .update(schema.umrahPackageOptions)
            .set(optionValues)
            .where(eq(schema.umrahPackageOptions.id, matchedOptionId))
            .returning()
          packageOptionRow = updated!
        } else {
          const [inserted] = await tx
            .insert(schema.umrahPackageOptions)
            .values(optionValues)
            .returning()
          packageOptionRow = inserted!
        }

        if (isPrimary) {
          primaryPackageOptionRow = packageOptionRow
        }

        // Sync stay legs cleanly
        const stayLegsToWrite: Array<
          typeof schema.umrahPackageStayLegs.$inferInsert
        > = []
        if (entryMakkahName && entryPkg.makkahNights > 0) {
          stayLegsToWrite.push({
            packageOptionId: packageOptionRow.id,
            legOrder: 1,
            city: "makkah",
            hotelId: entryMakkahHotelId,
            hotelNameSnapshot: entryMakkahName,
            starsSnapshot: normalizeHotelStarRating(entryPkg.makkahHotel.stars),
            distanceMetersSnapshot:
              entryMakkahDist && entryMakkahDist > 0 ? entryMakkahDist : null,
            isShuttle: entryPkg.makkahHotel.isShuttle,
            propertyGuarantee: entryMakkahOrSimilar
              ? "or_similar_pool"
              : "exact",
            nights: entryPkg.makkahNights,
          })
        }
        if (entryMadinahName && entryPkg.madinahNights > 0) {
          stayLegsToWrite.push({
            packageOptionId: packageOptionRow.id,
            legOrder: stayLegsToWrite.length + 1,
            city: "madinah",
            hotelId: entryMadinahHotelId,
            hotelNameSnapshot: entryMadinahName,
            starsSnapshot: normalizeHotelStarRating(entryPkg.madinahHotel?.stars),
            distanceMetersSnapshot:
              entryMadinahDist && entryMadinahDist > 0 ? entryMadinahDist : null,
            isShuttle: entryPkg.madinahHotel?.isShuttle ?? false,
            propertyGuarantee: entryMadinahOrSimilar
              ? "or_similar_pool"
              : "exact",
            nights: entryPkg.madinahNights,
          })
        }
        for (const leg of stayLegsToWrite) {
          await tx
            .insert(schema.umrahPackageStayLegs)
            .values(leg)
            .onConflictDoUpdate({
              target: [
                schema.umrahPackageStayLegs.packageOptionId,
                schema.umrahPackageStayLegs.legOrder,
              ],
              set: {
                city: leg.city,
                hotelId: leg.hotelId,
                hotelNameSnapshot: leg.hotelNameSnapshot,
                starsSnapshot: leg.starsSnapshot,
                distanceMetersSnapshot: leg.distanceMetersSnapshot,
                isShuttle: leg.isShuttle,
                propertyGuarantee: leg.propertyGuarantee,
                nights: leg.nights,
              },
            })
        }
      }

      const packageOptionRow = primaryPackageOptionRow!

      const publishedSyncIds = Array.from(
        new Set(uniqueSortedItems.map((entry) => entry.row.id))
      )
      await tx
        .update(schema.vendorSyncItems)
        .set({
          status: "published",
          publishedFlightGroupId: flightGroupId,
          publishedOptionId: packageOptionRow.id,
          updatedAt: now,
        })
        .where(inArray(schema.vendorSyncItems.id, publishedSyncIds))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "vendor_sync.publish_package_group",
          entityType: "umrah_package_option",
          entityId: packageOptionRow.id,
          after: {
            slug: packageOptionRow.slug,
            supplierId: supplier.id,
            bundledOptionCount: uniqueSortedItems.length,
            flightGroupId,
          },
        },
        tx
      )

      await bumpInventoryRevisionTx(tx)

      return {
        packageId: packageOptionRow.id,
        slug: packageOptionRow.slug,
        departureId: flightGroupId,
        bundledOptions: uniqueSortedItems.length,
      }
    })

    revalidateVendorInventorySurface({
      extraPathsOrSlugs: [result.slug],
      packagesMutated: true,
    })
    return { success: true as const, ...result }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to publish staged flight group.",
    }
  }
}

/**
 * Publishes 1..N staged `group_ticket` vendor sync items into live `group_tickets` inventory (`super_admin` only).
 */
export async function publishStagedGroupTicketsAction(rawInput: unknown) {
  const session = await requireSuperAdmin()
  const parsed = publishStagedGroupTicketsSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      error:
        parsed.error.issues[0]?.message || "Invalid ticket publish parameters.",
    }
  }

  const input = parsed.data
  const uniqueIds = Array.from(new Set(input.syncItemIds))

  try {
    const result = await withTransaction(async (tx) => {
      const items = await tx.query.vendorSyncItems.findMany({
        where: and(
          inArray(schema.vendorSyncItems.id, uniqueIds),
          eq(schema.vendorSyncItems.itemKind, "group_ticket")
        ),
        with: {
          supplier: true,
        },
      })

      if (items.length === 0) {
        throw new Error("No matching staged group tickets found.")
      }

      const now = new Date()
      const todayPktIso = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Karachi",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now)
      const publishedTicketIds: string[] = []
      const airlineCache = new Map<string, string | null>()
      const departureCityCache = new Map<string, string | null>()

      for (const item of items) {
        const payload = parseStagedTicketPayload(item.payloadJson)
        if (!payload) continue

        const supplier = item.supplier
        const markupMode = input.markupMode ?? supplier.ticketMarkupMode
        const markupValue = input.markupValue ?? supplier.ticketMarkupValue
        const hasCustomMarkup =
          markupMode !== supplier.ticketMarkupMode ||
          markupValue !== supplier.ticketMarkupValue

        const netAdult = Math.max(1, Math.round(payload.trueNetPkr.adult))
        const netChild = toOptionalPositiveInt(payload.trueNetPkr.child)
        const netInfant = toOptionalPositiveInt(payload.trueNetPkr.infant)

        const retailAdult = Math.max(
          1,
          computeVendorRetailPricePkr(netAdult, markupMode, markupValue)
        )
        const retailChild = computeVendorRetailPricePkr(
          netChild,
          markupMode,
          markupValue
        )
        const retailInfant = computeVendorInfantRetailPricePkr(
          netInfant,
          markupMode,
          markupValue,
          hasCustomMarkup
            ? undefined
            : {
                mode: supplier.infantMarkupMode,
                value: supplier.infantMarkupValue,
              }
        )

        const airlineCacheKey = `${(payload.airlineIataCode ?? "").trim().toUpperCase()}::${payload.airlineName.trim().toLowerCase()}::${(payload.outboundFlightNumber ?? "").trim().toUpperCase()}`
        let airlineId = airlineCache.get(airlineCacheKey)
        if (airlineId === undefined) {
          airlineId = await resolveOrCreateAirlineIdTx(
            tx,
            payload.airlineIataCode,
            payload.airlineName,
            payload.outboundFlightNumber
          )
          airlineCache.set(airlineCacheKey, airlineId)
        }

        const cityCacheKey = payload.originCode.trim().toUpperCase()
        let departureCityId = departureCityCache.get(cityCacheKey)
        if (departureCityId === undefined) {
          departureCityId = await resolveDepartureCityIdTx(
            tx,
            payload.originCode
          )
          departureCityCache.set(cityCacheKey, departureCityId)
        }

        const existingId =
          item.publishedTicketId ??
          (
            await tx
              .select({ id: schema.groupTickets.id })
              .from(schema.groupTickets)
              .where(
                and(
                  eq(schema.groupTickets.supplierId, supplier.id),
                  eq(
                    schema.groupTickets.vendorExternalRef,
                    payload.vendorExternalRef
                  )
                )
              )
              .limit(1)
          )[0]?.id ??
          null

        const safeReturnDate =
          payload.returnDate && payload.returnDate >= payload.outboundDate
            ? payload.returnDate
            : null
        const effectiveIsRoundTrip = Boolean(payload.isRoundTrip && safeReturnDate)
        const effectiveReturnFlightNumber = effectiveIsRoundTrip
          ? payload.returnFlightNumber
          : null
        const effectiveReturnDate = effectiveIsRoundTrip ? safeReturnDate : null
        const effectiveReturnTime = effectiveIsRoundTrip
          ? payload.returnTime
          : null

        const cleanAirlineName =
          sanitizeVendorFreeText(payload.airlineName) || payload.airlineName
        const cleanSector =
          sanitizeVendorFreeText(payload.sector) || payload.sector
        const cleanTicketBaggage = payload.baggage
          ? sanitizeVendorFreeText(payload.baggage) || null
          : null
        const tktOutboundBaggageKg = parseBaggageWeightKg(
          payload.outboundBaggageKg,
          payload.baggage
        )
        const tktReturnBaggageKg = parseBaggageWeightKg(
          payload.returnBaggageKg,
          null
        )
        const tktMealIncluded: boolean | null =
          typeof payload.mealIncluded === "boolean" ? payload.mealIncluded : null
        const tktAllowsChildren =
          payload.adultOnly === true ? false : payload.allowsChildren !== false
        const tktAllowsInfants =
          payload.adultOnly === true || payload.infantPolicy === "not_allowed"
            ? false
            : payload.allowsInfants !== false
        const tktStopsCount = normalizeStopsCount(
          payload.stops,
          payload.isDirect
        )
        const tktViaAirportCode = normalizeViaAirportCode(
          payload.viaAirportCode,
          tktStopsCount
        )
        const tktIsDirect =
          payload.isDirect !== undefined
            ? payload.isDirect && tktStopsCount === 0
            : tktStopsCount === 0
        const tktSegmentsJson = buildPersistedFlightSegmentsJson(
          payload.outboundSegments,
          payload.returnSegments
        )
        const tktSeatsPlus = payload.seatsPlus === true
        const resolvedTktAirline = resolveCleanAirlineIdentity(
          payload.airlineIataCode,
          payload.airlineName,
          payload.outboundFlightNumber
        )
        const tktCanonicalKey =
          buildCanonicalTicketFlightKey({
            originCode: payload.originCode,
            destinationCode: payload.destinationCode,
            outboundDate: payload.outboundDate,
            returnDate: effectiveReturnDate,
            isRoundTrip: effectiveIsRoundTrip,
            airlineIataCode:
              resolvedTktAirline.iataCode ?? payload.airlineIataCode,
            outboundFlightNumber: payload.outboundFlightNumber,
            returnFlightNumber: effectiveReturnFlightNumber,
            stopsCount: tktStopsCount,
            viaAirportCode: tktViaAirportCode,
          }) || null

        let savedId: string
        if (existingId) {
          const [existingTicket] = await tx
            .select({
              bookedSeats: schema.groupTickets.bookedSeats,
              totalSeats: schema.groupTickets.totalSeats,
              vendorReportedSeats: schema.groupTickets.vendorReportedSeats,
              status: schema.groupTickets.status,
              closedReason: schema.groupTickets.closedReason,
            })
            .from(schema.groupTickets)
            .where(eq(schema.groupTickets.id, existingId))
            .limit(1)
          const booked = existingTicket?.bookedSeats ?? 0
          const seatCapacity = computeSyncedTotalSeats({
            existingTotalSeats: existingTicket?.totalSeats ?? null,
            bookedSeats: booked,
            previousVendorReportedSeats:
              existingTicket?.vendorReportedSeats ?? null,
            nextVendorSeatsAvailable: payload.seatsAvailable,
          })
          const updatedTicketStatus = computeSyncedInventoryStatus({
            seatCapacity,
            bookedSeats: booked,
            currentStatus: existingTicket?.status ?? null,
            closedReason: existingTicket?.closedReason ?? null,
            departureDateIso: payload.outboundDate,
            todayPktIso,
            forceClosed: !input.isActive,
          })
          const updatedTicketClosedReason =
            updatedTicketStatus === "closed"
              ? !input.isActive
                ? "manual_admin"
                : payload.outboundDate < todayPktIso
                  ? "expired"
                  : (existingTicket?.closedReason ?? "manual_admin")
              : null
          const [updated] = await tx
            .update(schema.groupTickets)
            .set({
              canonicalTicketKey: tktCanonicalKey,
              category: payload.category,
              isRoundTrip: effectiveIsRoundTrip,
              departureCityId,
              originCode: payload.originCode,
              destinationCode: payload.destinationCode,
              sector: cleanSector,
              airlineId,
              airlineNameSnapshot: cleanAirlineName,
              outboundFlightNumber: payload.outboundFlightNumber,
              outboundDate: payload.outboundDate,
              outboundTime: payload.outboundTime,
              outboundArrivesNextDay: payload.outboundArrivesNextDay === true,
              returnFlightNumber: effectiveReturnFlightNumber,
              returnDate: effectiveReturnDate,
              returnTime: effectiveReturnTime,
              returnArrivesNextDay: effectiveIsRoundTrip
                ? payload.returnArrivesNextDay === true
                : false,
              baggageAllowance: cleanTicketBaggage,
              outboundBaggageKg: tktOutboundBaggageKg,
              returnBaggageKg: tktReturnBaggageKg,
              mealIncluded: tktMealIncluded,
              allowsChildren: tktAllowsChildren,
              allowsInfants: tktAllowsInfants,
              isDirect: tktIsDirect,
              stopsCount: tktStopsCount,
              viaAirportCode: tktViaAirportCode,
              segmentsJson: tktSegmentsJson,
              seatsPlus: tktSeatsPlus,
              totalSeats: seatCapacity.totalSeats,
              vendorReportedSeats: seatCapacity.vendorReportedSeats,
              status: updatedTicketStatus,
              closedReason: updatedTicketClosedReason,
              adultPricePkr: retailAdult,
              childPricePkr: retailChild,
              infantPricePkr: retailInfant,
              netAdultPkr: netAdult,
              netChildPkr: netChild,
              netInfantPkr: netInfant,
              markupMode,
              markupValue,
              hasCustomMarkup,
              upstreamSource: payload.upstreamSource ?? null,
              lastSyncedAt: now,
              isFeatured: input.isFeatured,
              isActive: input.isActive,
              updatedAt: now,
            })
            .where(eq(schema.groupTickets.id, existingId))
            .returning({ id: schema.groupTickets.id })
          savedId = updated!.id
        } else {
          const seatCapacity = computeSyncedTotalSeats({
            nextVendorSeatsAvailable: payload.seatsAvailable,
          })
          const status = computeSyncedInventoryStatus({
            seatCapacity,
            bookedSeats: 0,
            departureDateIso: payload.outboundDate,
            todayPktIso,
            forceClosed: !input.isActive,
          })
          const insertedClosedReason =
            status === "closed"
              ? !input.isActive
                ? "manual_admin"
                : payload.outboundDate < todayPktIso
                  ? "expired"
                  : "manual_admin"
              : null
          const { slug, ticketCode } = await allocateUniqueTicketSlugAndCodeTx(
            tx,
            supplier.id,
            {
              vendorExternalRef: payload.vendorExternalRef,
              originCode: payload.originCode,
              destinationCode: payload.destinationCode,
              outboundFlightNumber: payload.outboundFlightNumber,
              outboundDate: payload.outboundDate,
            }
          )
          const [inserted] = await tx
            .insert(schema.groupTickets)
            .values({
              slug,
              ticketCode,
              canonicalTicketKey: tktCanonicalKey,
              category: payload.category,
              isRoundTrip: effectiveIsRoundTrip,
              departureCityId,
              originCode: payload.originCode,
              destinationCode: payload.destinationCode,
              sector: cleanSector,
              airlineId,
              airlineNameSnapshot: cleanAirlineName,
              outboundFlightNumber: payload.outboundFlightNumber,
              outboundDate: payload.outboundDate,
              outboundTime: payload.outboundTime,
              outboundArrivesNextDay: payload.outboundArrivesNextDay === true,
              returnFlightNumber: effectiveReturnFlightNumber,
              returnDate: effectiveReturnDate,
              returnTime: effectiveReturnTime,
              returnArrivesNextDay: effectiveIsRoundTrip
                ? payload.returnArrivesNextDay === true
                : false,
              baggageAllowance: cleanTicketBaggage,
              outboundBaggageKg: tktOutboundBaggageKg,
              returnBaggageKg: tktReturnBaggageKg,
              mealIncluded: tktMealIncluded,
              allowsChildren: tktAllowsChildren,
              allowsInfants: tktAllowsInfants,
              isDirect: tktIsDirect,
              stopsCount: tktStopsCount,
              viaAirportCode: tktViaAirportCode,
              segmentsJson: tktSegmentsJson,
              seatsPlus: tktSeatsPlus,
              totalSeats: seatCapacity.totalSeats,
              bookedSeats: 0,
              vendorReportedSeats: seatCapacity.vendorReportedSeats,
              status,
              closedReason: insertedClosedReason,
              adultPricePkr: retailAdult,
              childPricePkr: retailChild,
              infantPricePkr: retailInfant,
              supplierId: supplier.id,
              vendorExternalRef: payload.vendorExternalRef,
              upstreamSource: payload.upstreamSource ?? null,
              netAdultPkr: netAdult,
              netChildPkr: netChild,
              netInfantPkr: netInfant,
              markupMode,
              markupValue,
              hasCustomMarkup,
              lastSyncedAt: now,
              isFeatured: input.isFeatured,
              isActive: input.isActive,
              sortOrder: 0,
            })
            .returning({ id: schema.groupTickets.id })
          savedId = inserted!.id
        }

        await tx
          .update(schema.vendorSyncItems)
          .set({
            status: "published",
            publishedTicketId: savedId,
            updatedAt: now,
          })
          .where(eq(schema.vendorSyncItems.id, item.id))

        publishedTicketIds.push(savedId)
      }

      if (publishedTicketIds.length === 0) {
        throw new Error("No valid staged tickets could be published.")
      }

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "vendor_sync.publish_tickets",
          entityType: "group_ticket",
          entityId: publishedTicketIds[0],
          after: {
            publishedCount: publishedTicketIds.length,
            ticketIds: publishedTicketIds,
          },
        },
        tx
      )

      await bumpInventoryRevisionTx(tx)

      return {
        publishedCount: publishedTicketIds.length,
        ticketIds: publishedTicketIds,
      }
    })

    revalidateVendorInventorySurface({
      ticketsMutated: true,
    })
    return { success: true as const, ...result }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to publish staged group tickets.",
    }
  }
}

/**
 * Dismisses staged vendor sync items so they remain suppressed during future syncs (`super_admin` only).
 */
export async function dismissVendorSyncItemsAction(rawInput: unknown) {
  const session = await requireSuperAdmin()
  const parsed = dismissVendorSyncItemsSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message || "Invalid dismiss request.",
    }
  }

  const uniqueIds = Array.from(new Set(parsed.data.syncItemIds))
  const now = new Date()

  try {
    const updatedRows = await withTransaction(async (tx) => {
        const updated = await tx
        .update(schema.vendorSyncItems)
        .set({ status: "dismissed", updatedAt: now })
        .where(inArray(schema.vendorSyncItems.id, uniqueIds))
        .returning({
          id: schema.vendorSyncItems.id,
          publishedFlightGroupId: schema.vendorSyncItems.publishedFlightGroupId,
          publishedOptionId: schema.vendorSyncItems.publishedOptionId,
          publishedTicketId: schema.vendorSyncItems.publishedTicketId,
        })

      const linkedFlightGroupIds = Array.from(
        new Set(
          updated
            .map((r) => r.publishedFlightGroupId)
            .filter((pid): pid is string => Boolean(pid))
        )
      )
      const linkedOptionIds = Array.from(
        new Set(
          updated
            .map((r) => r.publishedOptionId)
            .filter((oid): oid is string => Boolean(oid))
        )
      )
      const linkedTicketIds = Array.from(
        new Set(
          updated
            .map((r) => r.publishedTicketId)
            .filter((tid): tid is string => Boolean(tid))
        )
      )

      if (linkedOptionIds.length > 0) {
        await tx
          .update(schema.umrahPackageOptions)
          .set({ isPublished: false, updatedAt: now })
          .where(inArray(schema.umrahPackageOptions.id, linkedOptionIds))
      }

      if (linkedFlightGroupIds.length > 0) {
        await tx
          .update(schema.umrahPackageOptions)
          .set({ isPublished: false, updatedAt: now })
          .where(
            inArray(
              schema.umrahPackageOptions.flightGroupId,
              linkedFlightGroupIds
            )
          )

        await tx
          .update(schema.umrahFlightGroups)
          .set({
            status: "closed",
            closedReason: "manual_admin",
            updatedAt: now,
          })
          .where(
            and(
              inArray(schema.umrahFlightGroups.id, linkedFlightGroupIds),
              inArray(schema.umrahFlightGroups.status, ["open", "filling_fast"])
            )
          )
      }

      if (linkedTicketIds.length > 0) {
        await tx
          .update(schema.groupTickets)
          .set({ isActive: false, updatedAt: now })
          .where(inArray(schema.groupTickets.id, linkedTicketIds))

        await tx
          .update(schema.groupTickets)
          .set({
            status: "closed",
            closedReason: "manual_admin",
            updatedAt: now,
          })
          .where(
            and(
              inArray(schema.groupTickets.id, linkedTicketIds),
              inArray(schema.groupTickets.status, ["open", "filling_fast"])
            )
          )
      }

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "vendor_sync.dismiss_items",
          entityType: "vendor_sync",
          entityId: updated[0]?.id ?? null,
          after: {
            dismissedCount: updated.length,
            deactivatedFlightGroupIds: linkedFlightGroupIds,
            deactivatedOptionIds: linkedOptionIds,
            deactivatedTicketIds: linkedTicketIds,
            syncItemIds: uniqueIds,
          },
        },
        tx
      )

      await bumpInventoryRevisionTx(tx)

      return updated
    })

    revalidateVendorInventorySurface({
      packagesMutated: updatedRows.some(
        (row) =>
          Boolean(row.publishedFlightGroupId) || Boolean(row.publishedOptionId)
      ),
      ticketsMutated: updatedRows.some((row) => Boolean(row.publishedTicketId)),
    })
    return { success: true as const, dismissedCount: updatedRows.length }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to dismiss vendor sync items.",
    }
  }
}

// ==========================================
// SPEC 0067 — SYNC CONTROL PLANE ACTIONS (`ADM-08`, `ADM-09`)
// ==========================================

const pktTimeSchema = z
  .string()
  .trim()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM format (e.g. 09:00).")

const updateVendorSyncSettingsSchema = z.object({
  globalEnabled: z.boolean(),
  windowStartPkt: pktTimeSchema,
  windowEndPkt: pktTimeSchema,
  cadenceMinutes: z.number().int().min(15).max(720),
  dropBreakerRatio: z.number().finite().min(0.05).max(1),
  dropBreakerConfirmations: z.number().int().min(1).max(5),
})

const toggleSupplierSyncFlagsSchema = z
  .object({
    supplierId: z.string().uuid("Invalid supplier ID."),
    isActive: z.boolean().optional(),
    autoUpdatePublishedOnSync: z.boolean().optional(),
    autoPublishNewItems: z.boolean().optional(),
    autoPublishPackages: z.boolean().optional(),
    autoPublishTickets: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.isActive !== undefined ||
      data.autoUpdatePublishedOnSync !== undefined ||
      data.autoPublishNewItems !== undefined ||
      data.autoPublishPackages !== undefined ||
      data.autoPublishTickets !== undefined,
    {
      message: "Provide at least one supplier sync flag to update.",
    }
  )

function revalidateSyncControlPlanePaths(): void {
  for (const path of ["/admin/sync", "/admin/inventory", "/admin/settings"]) {
    try {
      revalidatePath(path)
    } catch {
      // Safe no-op outside Next.js incremental cache runtime
    }
  }
}

/**
 * Upserts the singleton `vendor_sync_settings` row (`id = 'default'`) controlling
 * global drip-sync scheduling and drop-breaker thresholds (`super_admin` only).
 */
export async function updateVendorSyncSettingsAction(rawInput: unknown) {
  const session = await requireSuperAdmin()
  const parsed = updateVendorSyncSettingsSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      error:
        parsed.error.issues[0]?.message ||
        "Invalid vendor sync settings payload.",
    }
  }

  const normalizedRatio = Math.round(parsed.data.dropBreakerRatio * 100) / 100
  const now = new Date()

  try {
    const saved = await withTransaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(schema.vendorSyncSettings)
        .where(eq(schema.vendorSyncSettings.id, "default"))
        .limit(1)

      const [updated] = await tx
        .insert(schema.vendorSyncSettings)
        .values({
          id: "default",
          globalEnabled: parsed.data.globalEnabled,
          windowStartPkt: parsed.data.windowStartPkt,
          windowEndPkt: parsed.data.windowEndPkt,
          cadenceMinutes: parsed.data.cadenceMinutes,
          dropBreakerRatio: normalizedRatio,
          dropBreakerConfirmations: parsed.data.dropBreakerConfirmations,
          updatedByUserId: session.user.id,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: schema.vendorSyncSettings.id,
          set: {
            globalEnabled: parsed.data.globalEnabled,
            windowStartPkt: parsed.data.windowStartPkt,
            windowEndPkt: parsed.data.windowEndPkt,
            cadenceMinutes: parsed.data.cadenceMinutes,
            dropBreakerRatio: normalizedRatio,
            dropBreakerConfirmations: parsed.data.dropBreakerConfirmations,
            updatedByUserId: session.user.id,
            updatedAt: now,
          },
        })
        .returning()

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "vendor_sync.settings.updated",
          entityType: "vendor_sync_settings",
          entityId: "default",
          before: before
            ? {
                globalEnabled: before.globalEnabled,
                windowStartPkt: before.windowStartPkt,
                windowEndPkt: before.windowEndPkt,
                cadenceMinutes: before.cadenceMinutes,
                dropBreakerRatio: before.dropBreakerRatio,
                dropBreakerConfirmations: before.dropBreakerConfirmations,
              }
            : null,
          after: {
            globalEnabled: updated.globalEnabled,
            windowStartPkt: updated.windowStartPkt,
            windowEndPkt: updated.windowEndPkt,
            cadenceMinutes: updated.cadenceMinutes,
            dropBreakerRatio: updated.dropBreakerRatio,
            dropBreakerConfirmations: updated.dropBreakerConfirmations,
          },
        },
        tx
      )

      return updated
    })

    revalidateSyncControlPlanePaths()
    return {
      success: true as const,
      settings: {
        id: saved.id,
        globalEnabled: saved.globalEnabled,
        windowStartPkt: saved.windowStartPkt,
        windowEndPkt: saved.windowEndPkt,
        cadenceMinutes: saved.cadenceMinutes,
        dropBreakerRatio: Number(saved.dropBreakerRatio),
        dropBreakerConfirmations: saved.dropBreakerConfirmations,
        updatedAt: saved.updatedAt.toISOString(),
      },
    }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to save vendor sync settings.",
    }
  }
}

/**
 * Updates per-supplier sync flags (`isActive`, `autoUpdatePublishedOnSync`,
 * `autoPublishPackages`, `autoPublishTickets`, mirroring `autoPublishNewItems`)
 * with audit logging (`super_admin` only). Bumps `inventory_revision` and revalidates
 * public storefront caches whenever `isActive` changes (`Spec 0068` `AC-2`, `BUG-6`).
 */
export async function toggleSupplierSyncFlagsAction(rawInput: unknown) {
  const session = await requireSuperAdmin()
  const parsed = toggleSupplierSyncFlagsSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      error:
        parsed.error.issues[0]?.message ||
        "Invalid supplier sync flags payload.",
    }
  }

  const {
    supplierId,
    isActive,
    autoUpdatePublishedOnSync,
    autoPublishNewItems,
    autoPublishPackages,
    autoPublishTickets,
  } = parsed.data
  const now = new Date()

  try {
    const saved = await withTransaction(async (tx) => {
      const [before] = await tx
        .select({
          id: schema.suppliers.id,
          name: schema.suppliers.name,
          isActive: schema.suppliers.isActive,
          autoUpdatePublishedOnSync: schema.suppliers.autoUpdatePublishedOnSync,
          autoPublishNewItems: schema.suppliers.autoPublishNewItems,
          autoPublishPackages: schema.suppliers.autoPublishPackages,
          autoPublishTickets: schema.suppliers.autoPublishTickets,
        })
        .from(schema.suppliers)
        .where(eq(schema.suppliers.id, supplierId))
        .limit(1)

      if (!before) {
        return null
      }

      const hasAutoPublishChange =
        autoPublishPackages !== undefined ||
        autoPublishTickets !== undefined ||
        autoPublishNewItems !== undefined
      const nextAutoPublishPackages =
        autoPublishPackages !== undefined
          ? autoPublishPackages
          : autoPublishNewItems !== undefined
            ? autoPublishNewItems
            : before.autoPublishPackages
      const nextAutoPublishTickets =
        autoPublishTickets !== undefined
          ? autoPublishTickets
          : autoPublishNewItems !== undefined
            ? autoPublishNewItems
            : before.autoPublishTickets
      const nextAutoPublishNewItems =
        nextAutoPublishPackages && nextAutoPublishTickets

      const [updated] = await tx
        .update(schema.suppliers)
        .set({
          ...(isActive !== undefined ? { isActive } : {}),
          ...(autoUpdatePublishedOnSync !== undefined
            ? { autoUpdatePublishedOnSync }
            : {}),
          ...(hasAutoPublishChange
            ? {
                autoPublishPackages: nextAutoPublishPackages,
                autoPublishTickets: nextAutoPublishTickets,
                autoPublishNewItems: nextAutoPublishNewItems,
              }
            : {}),
          updatedAt: now,
        })
        .where(eq(schema.suppliers.id, supplierId))
        .returning({
          id: schema.suppliers.id,
          name: schema.suppliers.name,
          isActive: schema.suppliers.isActive,
          autoUpdatePublishedOnSync: schema.suppliers.autoUpdatePublishedOnSync,
          autoPublishNewItems: schema.suppliers.autoPublishNewItems,
          autoPublishPackages: schema.suppliers.autoPublishPackages,
          autoPublishTickets: schema.suppliers.autoPublishTickets,
        })

      if (!updated) {
        return null
      }

      const isActiveChanged =
        isActive !== undefined && isActive !== before.isActive
      if (isActiveChanged) {
        await bumpInventoryRevisionTx(tx)
      }

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "vendor_sync.supplier_flags.updated",
          entityType: "supplier",
          entityId: supplierId,
          before: {
            isActive: before.isActive,
            autoUpdatePublishedOnSync: before.autoUpdatePublishedOnSync,
            autoPublishNewItems: before.autoPublishNewItems,
            autoPublishPackages: before.autoPublishPackages,
            autoPublishTickets: before.autoPublishTickets,
          },
          after: {
            isActive: updated.isActive,
            autoUpdatePublishedOnSync: updated.autoUpdatePublishedOnSync,
            autoPublishNewItems: updated.autoPublishNewItems,
            autoPublishPackages: updated.autoPublishPackages,
            autoPublishTickets: updated.autoPublishTickets,
          },
        },
        tx
      )

      return { updated, isActiveChanged }
    })

    if (!saved) {
      return {
        success: false as const,
        error: "Supplier record not found.",
      }
    }

    revalidateSyncControlPlanePaths()
    if (saved.isActiveChanged) {
      revalidateVendorInventorySurface({
        packagesMutated: true,
        ticketsMutated: true,
      })
    }

    return {
      success: true as const,
      supplier: {
        id: saved.updated.id,
        isActive: saved.updated.isActive,
        autoUpdatePublishedOnSync: saved.updated.autoUpdatePublishedOnSync,
        autoPublishNewItems: saved.updated.autoPublishNewItems,
        autoPublishPackages: saved.updated.autoPublishPackages,
        autoPublishTickets: saved.updated.autoPublishTickets,
      },
    }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to update supplier sync flags.",
    }
  }
}

/**
 * Alias for `toggleSupplierSyncFlagsAction` exposing per-kind supplier sync policy toggles (`Spec 0068`).
 */
export async function updateSupplierSyncPolicyAction(rawInput: unknown) {
  return toggleSupplierSyncFlagsAction(rawInput)
}
