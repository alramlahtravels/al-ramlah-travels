import { z } from "zod"
import {
  CANONICAL_RUNNER_VENDOR_KEYS,
  VENDOR_BY_RUNNER_KEY,
  normalizeRunnerVendorKey as normalizeCanonicalRunnerVendorKey,
} from "../domain/vendor-registry"
import {
  alRamlahVendorSyncCalculatorCatalogV2Schema,
  alRamlahVendorSyncHotelOptionV2Schema,
  alRamlahVendorSyncPackageV2Schema,
  alRamlahVendorSyncTicketV2Schema,
  vendorFailureKindSchema as validationVendorFailureKindSchema,
  type AlRamlahVendorSyncAuthHealthV2_1,
  type AlRamlahVendorSyncCalculatorCatalogV2,
  type AlRamlahVendorSyncDiscountCanaryV2_1,
  type AlRamlahVendorSyncFulfillmentPolicyV2_1,
  type AlRamlahVendorSyncHotelOptionV2,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
  type AlRamlahVendorSyncPricingModelV2_1,
  type AlRamlahVendorSyncQuarantinedItemV2_1,
  type AlRamlahVendorSyncTicketV2,
  type VendorFailureKind as ValidationVendorFailureKind,
  type VendorSyncRunWarningsJson,
  type VendorSyncSchemaVersion,
} from "../validations/vendor-sync"

export const RUNNER_VENDOR_KEYS = [
  "upsky",
  "travelnetwork",
  "rahimia",
  "skypass",
  "kpt",
  "jinnah",
  "alsaboor",
  "mct",
  "amaarshoaib",
  "alhaider",
  "saer",
  "tfc",
] as const
export type RunnerVendorKey = (typeof RUNNER_VENDOR_KEYS)[number]
export type PayloadVendorKey = AlRamlahVendorSyncPayloadV2["vendor"]

export const RUNNER_FAILURE_KINDS = [
  "auth_expired",
  "totp_required",
  "waf_cooldown",
  "transient_reload",
  "rpc_timeout",
  "partial_chunk_failure",
  "discount_canary",
] as const
export type VendorFailureKind = (typeof RUNNER_FAILURE_KINDS)[number]
export const runnerFailureKindSchema = z.enum(RUNNER_FAILURE_KINDS)

export type SchedulerMode = "win32" | "systemd" | "manual"

export interface RunnerScheduleStatus {
  mode: SchedulerMode
  supported: boolean
  installed: boolean
  taskName: string
  status: string
  nextRunTime: string | null
  lastRunTime: string | null
  taskToRun: string | null
  unitDir?: string
  note?: string
  rawOutput?: string
}

// Compile-time check that RUNNER_VENDOR_KEYS stays 1:1 with CANONICAL_RUNNER_VENDOR_KEYS
const _assertCanonicalRunnerKeys: readonly RunnerVendorKey[] =
  CANONICAL_RUNNER_VENDOR_KEYS
void _assertCanonicalRunnerKeys

export const UPSKY_TICKET_ROTATION_CATEGORIES = [
  "umrah",
  "ksa_one_way",
  "uae_one_way",
  "oman_one_way",
  "uk_one_way",
] as const

export type UpskyTicketRotationCategory =
  (typeof UPSKY_TICKET_ROTATION_CATEGORIES)[number]

export const VENDOR_SYNC_CLI_COMMANDS = [
  "status",
  "run",
  "bootstrap",
  "pause",
  "resume",
  "publish-staged",
  "schedule:status",
  "schedule:install",
  "schedule:uninstall",
] as const

export type VendorSyncCliCommand = (typeof VENDOR_SYNC_CLI_COMMANDS)[number]

export const activeHoursPktSchema = z
  .object({
    startHour: z.number().int().min(0).max(23).default(9),
    endHour: z.number().int().min(1).max(24).default(23),
  })
  .default(() => ({ startHour: 9, endHour: 23 }))

export type ActiveHoursPkt = z.infer<typeof activeHoursPktSchema>

function clampInt(min: number, max: number) {
  return z
    .number()
    .finite()
    .transform((n) => Math.max(min, Math.min(max, Math.round(n))))
}

export const vendorSyncConfigSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  enabled: z.boolean().default(false),
  disabledVendors: z
    .array(z.enum(RUNNER_VENDOR_KEYS))
    .default([])
    .transform((list) => Array.from(new Set(list))),
  activeHoursPkt: activeHoursPktSchema,
  saerFlightsPerCycle: clampInt(1, 10).default(10),
  upskyTabsPerCycle: clampInt(1, 2).default(1),
  jinnahPagesPerCycle: clampInt(1, 8).default(5),
  upskyHotelRatesTtlHours: z.number().finite().min(1).max(168).default(12),
  tfcCatalogTtlHours: z.number().finite().min(1).max(168).default(6),
  saerDeepRefreshTtlHours: z.number().finite().min(1).max(168).default(24),
  chunkDelayMs: clampInt(2500, 60_000).default(2600),
  autoPublish: z.boolean().default(true),
})

export type VendorSyncConfig = z.infer<typeof vendorSyncConfigSchema>

export const DEFAULT_VENDOR_SYNC_CONFIG: VendorSyncConfig =
  vendorSyncConfigSchema.parse({})

export const vendorItemHashesSchema = z.object({
  packages: z.record(z.string(), z.string()).default(() => ({})),
  tickets: z.record(z.string(), z.string()).default(() => ({})),
  hotels: z.record(z.string(), z.string()).default(() => ({})),
  visas: z.record(z.string(), z.string()).default(() => ({})),
  transports: z.record(z.string(), z.string()).default(() => ({})),
})

export type VendorItemHashes = z.infer<typeof vendorItemHashesSchema>
export type VendorItemHashesInput = z.input<typeof vendorItemHashesSchema>

export const vendorSuccessCountsSchema = z.object({
  packages: z.number().int().min(0),
  tickets: z.number().int().min(0),
  hotels: z.number().int().min(0),
})

export const consecutiveDropConfirmationSchema = z.object({
  signature: z.string().default(""),
  count: z.number().int().min(0).default(0),
  consecutiveLowRatioRuns: z.number().int().min(0).optional(),
})

export type ConsecutiveDropConfirmation = z.infer<
  typeof consecutiveDropConfirmationSchema
>

export const vendorStateEntrySchema = z.object({
  cooldownUntilIso: z.string().nullable().default(null),
  cooldownReason: z.string().nullable().default(null),
  deferredUntilIso: z.string().nullable().default(null),
  lastRunAtIso: z.string().nullable().default(null),
  lastFailureKind: validationVendorFailureKindSchema.nullable().default(null),
  lastSummaryAtIso: z.string().nullable().default(null),
  lastDeepAtIso: z.string().nullable().default(null),
  needsRevalidation: z.boolean().default(false),
  consecutiveDropConfirmations: z
    .record(z.string(), consecutiveDropConfirmationSchema)
    .default(() => ({})),
  lastSuccessSummaryCounts: vendorSuccessCountsSchema.nullable().default(null),
  itemHashes: vendorItemHashesSchema.default(() => ({
    packages: {},
    tickets: {},
    hotels: {},
    visas: {},
    transports: {},
  })),
})

export type VendorStateEntry = z.infer<typeof vendorStateEntrySchema>

export const saerQueueFlightSchema = z.object({
  flightId: z.string().min(1),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  seats: z.number().int().min(0),
  priceFingerprint: z.string().min(1),
  pendingPriceRefresh: z.boolean().default(false),
  lowOptionStreak: z.number().int().min(0).default(0),
  hydratedAtIso: z.string().nullable().default(null),
  lastSeenAtIso: z.string(),
})

export type SaerQueueFlightEntry = z.infer<typeof saerQueueFlightSchema>
export type SaerQueueFlightEntryInput = z.input<typeof saerQueueFlightSchema>

export const saerQueueStateSchema = z.object({
  flights: z.record(z.string(), saerQueueFlightSchema).default(() => ({})),
})

export type SaerQueueState = z.infer<typeof saerQueueStateSchema>
export type SaerQueueStateInput = z.input<typeof saerQueueStateSchema>

export const saerCursorStateSchema = z.object({
  lastLandPackagesAtIso: z.string().nullable().default(null),
  lastHotelStaysAtIso: z.string().nullable().default(null),
  lastHotelTariffHash: z.string().nullable().default(null),
  lastDiscountCanaryAtIso: z.string().nullable().default(null),
})

export type SaerCursorState = z.infer<typeof saerCursorStateSchema>

export const kptCursorStateSchema = z.object({
  lastCatalogAtIso: z.string().nullable().default(null),
  lastCanaryProbeAtIso: z.string().nullable().default(null),
})

export type KptCursorState = z.infer<typeof kptCursorStateSchema>

export const upskyCursorStateSchema = z.object({
  nextCategoryIndex: z.number().int().min(0).default(0),
  lastHotelRatesAtIso: z.string().nullable().default(null),
  categoryTicketsCache: z
    .record(z.string(), z.array(alRamlahVendorSyncTicketV2Schema))
    .default(() => ({})),
  hotelRatesCache: z.record(z.string(), z.unknown()).default(() => ({})),
})

export type UpskyCursorState = z.infer<typeof upskyCursorStateSchema>
export type UpskyCursorStateInput = z.input<typeof upskyCursorStateSchema>

export const tfcCursorStateSchema = z.object({
  lastCalculatorCatalogAtIso: z.string().nullable().default(null),
})

export type TfcCursorState = z.infer<typeof tfcCursorStateSchema>

export const jinnahCursorStateSchema = z.object({
  nextPage: z.number().int().min(1).default(1),
  totalPages: z.number().int().min(1).nullable().default(null),
  sweepCompletedOnce: z.boolean().default(false),
  lastFullSweepAtIso: z.string().nullable().default(null),
  lastSweepCompletedAtIso: z.string().nullable().default(null),
  currentSweepSeenRefs: z.array(z.string()).default(() => []),
  seenOptionRefsByGroup: z
    .record(z.string(), z.array(z.string()))
    .default(() => ({})),
  missedPackageOnlySweeps: z
    .record(z.string(), z.number().int().min(0))
    .default(() => ({})),
})

export type JinnahCursorState = z.infer<typeof jinnahCursorStateSchema>

export const lastRunSummarySchema = z.object({
  startedAtIso: z.string(),
  finishedAtIso: z.string(),
  mode: z.string(),
  outcomes: z.record(z.string(), z.unknown()),
})

export type LastRunSummary = z.infer<typeof lastRunSummarySchema>

function defaultVendorStateEntry(): VendorStateEntry {
  return vendorStateEntrySchema.parse({})
}

export const vendorSyncStateSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  roundRobinCursor: z.number().int().min(0).default(0),
  vendors: z
    .object({
      upsky: vendorStateEntrySchema.default(defaultVendorStateEntry),
      travelnetwork: vendorStateEntrySchema.default(defaultVendorStateEntry),
      rahimia: vendorStateEntrySchema.default(defaultVendorStateEntry),
      skypass: vendorStateEntrySchema.default(defaultVendorStateEntry),
      kpt: vendorStateEntrySchema.default(defaultVendorStateEntry),
      jinnah: vendorStateEntrySchema.default(defaultVendorStateEntry),
      alhaider: vendorStateEntrySchema.default(defaultVendorStateEntry),
      alsaboor: vendorStateEntrySchema.default(defaultVendorStateEntry),
      mct: vendorStateEntrySchema.default(defaultVendorStateEntry),
      amaarshoaib: vendorStateEntrySchema.default(defaultVendorStateEntry),
      saer: vendorStateEntrySchema.default(defaultVendorStateEntry),
      tfc: vendorStateEntrySchema.default(defaultVendorStateEntry),
    })
    .default(() => ({
      upsky: defaultVendorStateEntry(),
      travelnetwork: defaultVendorStateEntry(),
      rahimia: defaultVendorStateEntry(),
      skypass: defaultVendorStateEntry(),
      kpt: defaultVendorStateEntry(),
      jinnah: defaultVendorStateEntry(),
      alhaider: defaultVendorStateEntry(),
      alsaboor: defaultVendorStateEntry(),
      mct: defaultVendorStateEntry(),
      amaarshoaib: defaultVendorStateEntry(),
      saer: defaultVendorStateEntry(),
      tfc: defaultVendorStateEntry(),
    })),
  saerQueue: saerQueueStateSchema.default(() => ({ flights: {} })),
  saerCursor: saerCursorStateSchema.default(() => ({
    lastLandPackagesAtIso: null,
    lastHotelStaysAtIso: null,
    lastHotelTariffHash: null,
    lastDiscountCanaryAtIso: null,
  })),
  kptCursor: kptCursorStateSchema.default(() => ({
    lastCatalogAtIso: null,
    lastCanaryProbeAtIso: null,
  })),
  upskyCursor: upskyCursorStateSchema.default(() => ({
    nextCategoryIndex: 0,
    lastHotelRatesAtIso: null,
    categoryTicketsCache: {},
    hotelRatesCache: {},
  })),
  tfcCursor: tfcCursorStateSchema.default(() => ({
    lastCalculatorCatalogAtIso: null,
  })),
  jinnahCursor: jinnahCursorStateSchema.default(() => ({
    nextPage: 1,
    totalPages: null,
    sweepCompletedOnce: false,
    lastFullSweepAtIso: null,
    lastSweepCompletedAtIso: null,
    currentSweepSeenRefs: [],
    seenOptionRefsByGroup: {},
    missedPackageOnlySweeps: {},
  })),
  lastRunSummary: lastRunSummarySchema.nullable().default(null),
})

export type VendorSyncState = z.infer<typeof vendorSyncStateSchema>

export const saerDeepCacheEntrySchema = z.object({
  flightId: z.string().min(1),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hydratedAtIso: z.string(),
  pkg: alRamlahVendorSyncPackageV2Schema,
})

export type SaerDeepCacheEntry = z.infer<typeof saerDeepCacheEntrySchema>

export const saerDeepCacheSchema = z.record(
  z.string(),
  saerDeepCacheEntrySchema
)

export type SaerDeepCache = z.infer<typeof saerDeepCacheSchema>

export const jinnahPackagesCacheEntrySchema = z.object({
  flightGroupKey: z.string().min(1),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  updatedAtIso: z.string(),
  phase1SeatsAuthoritative: z.boolean().optional(),
  pkg: alRamlahVendorSyncPackageV2Schema,
})

export type JinnahPackagesCacheEntry = z.infer<
  typeof jinnahPackagesCacheEntrySchema
>

export const jinnahPackagesCacheSchema = z.record(
  z.string(),
  jinnahPackagesCacheEntrySchema
)

export type JinnahPackagesCache = z.infer<typeof jinnahPackagesCacheSchema>

export const syncLockPayloadSchema = z.object({
  pid: z.number().int().positive(),
  hostname: z.string().min(1).optional(),
  acquiredAtMs: z.number().finite().positive().optional(),
  acquiredAtIso: z.string().optional(),
  createdAtIso: z.string().optional(),
  heartbeatAtMs: z.number().finite().positive().optional(),
  heartbeatAtIso: z.string().optional(),
  command: z.string().default("run"),
  lockId: z.string().optional(),
})

export type SyncLockPayload = z.infer<typeof syncLockPayloadSchema>

export const vendorSyncCliArgsSchema = z.object({
  command: z.enum(VENDOR_SYNC_CLI_COMMANDS).default("status"),
  vendor: z.enum(RUNNER_VENDOR_KEYS).optional(),
  manual: z.boolean().default(false),
  scheduled: z.boolean().default(false),
  stageOnly: z.boolean().default(false),
  dryRun: z.boolean().default(false),
  forceHours: z.boolean().default(false),
  forceReconcile: z.boolean().default(false),
  maxCycles: clampInt(1, 200).default(30),
  confirmEnv: z.string().optional(),
  confirmTarget: z.string().optional(),
  allowLiveDbPublish: z.boolean().default(false),
  json: z.boolean().default(false),
})

export type VendorSyncCliArgs = z.infer<typeof vendorSyncCliArgsSchema>

export function toPayloadVendorKey(vendor: RunnerVendorKey): PayloadVendorKey {
  return VENDOR_BY_RUNNER_KEY[vendor].key
}

export const runnerVendorToPayloadVendor = toPayloadVendorKey

export function normalizeRunnerVendorKey(
  raw: string | null | undefined
): RunnerVendorKey | null {
  const canonical = normalizeCanonicalRunnerVendorKey(raw)
  if (canonical) return canonical
  const cleaned = (raw ?? "").trim().toLowerCase()
  if (
    cleaned === "jinnah-travels" ||
    cleaned === "jinnahtravel" ||
    cleaned === "jinnahtravels"
  ) {
    return "jinnah"
  }
  if (cleaned === "kpt-travels" || cleaned === "kpt-mcp") {
    return "kpt"
  }
  if (cleaned === "skypass-travels" || cleaned === "skypass-mcp") {
    return "skypass"
  }
  if (cleaned === "rahimia-mcp" || cleaned === "rhm") {
    return "rahimia"
  }
  if (
    cleaned === "travel-network" ||
    cleaned === "travelnetwork-mcp" ||
    cleaned === "tvn" ||
    cleaned === "tn"
  ) {
    return "travelnetwork"
  }
  if (cleaned === "al-haider" || cleaned === "alhaider-mcp") {
    return "alhaider"
  }
  if (cleaned === "al-saboor" || cleaned === "alsaboor-mcp") {
    return "alsaboor"
  }
  if (cleaned === "mct-travels" || cleaned === "mct-mcp") {
    return "mct"
  }
  if (cleaned === "amaar-shoaib" || cleaned === "amaarshoaib-mcp") {
    return "amaarshoaib"
  }
  return null
}

export interface VendorCooldownStatus {
  active: boolean
  cooldownUntilIso: string | null
  reason: string | null
  source: "mcp_file" | "runner_state" | null
}

export type SaerPriorityBucket =
  "changed_price" | "0_30d" | "31_60d" | "61d_plus" | "stale_refresh"

export interface SaerQueuePlanStats {
  totalActive: number
  hydratedCount: number
  unhydratedCount: number
  seatPatchedCount: number
  prunedCount: number
  buckets: Record<SaerPriorityBucket, number>
}

export interface SaerQueuePlanResult {
  nextQueue: SaerQueueState
  nextDeepCache: SaerDeepCache
  selectedFlightIds: string[]
  changedPriceFlightIds: string[]
  seatPatchedFlightIds: string[]
  prunedFlightIds: string[]
  stats: SaerQueuePlanStats
}

export interface VendorDeltaIngestionResult {
  vendor: RunnerVendorKey
  skipped: boolean
  postsSent: number
  changedPackages: number
  changedTickets: number
  changedHotels: number
  changedVisas: number
  changedTransports: number
  removedPackageRefs: number
  removedTicketRefs: number
  quarantinedCount?: number
  quarantinedRefs?: string[]
  dropRatioPrev?: number | null
  dropRatioCurr?: number | null
  reconciliationAttached: boolean
  autoPublish: boolean
  autoPublishPackages?: boolean
  autoPublishTickets?: boolean
  dryRun: boolean
  needsRevalidation: boolean
  dropBreakerTripped: string[]
  abortedByDeadline?: boolean
  nextConsecutiveDropConfirmations: Record<string, ConsecutiveDropConfirmation>
  nextHashes: VendorItemHashes
  responses: Array<Record<string, unknown>>
}

export const liveVendorSyncSettingsSchema = z.object({
  globalEnabled: z.boolean().optional(),
  windowStartPkt: z.union([z.string(), z.number().finite()]).optional(),
  windowEndPkt: z.union([z.string(), z.number().finite()]).optional(),
  cadenceMinutes: z.number().finite().min(15).max(720).optional(),
  dropBreakerRatio: z.number().finite().gt(0).lte(1).optional(),
  dropBreakerConfirmations: z.number().int().min(1).max(5).optional(),
})

export type LiveVendorSyncSettings = z.infer<
  typeof liveVendorSyncSettingsSchema
>

export type VendorSyncRunVendor = RunnerVendorKey
export type VendorSyncRunTriggerKind =
  | "scheduled"
  | "manual"
  | "bootstrap"
  | "publish_staged"
export type VendorSyncRunPhase = "phase1_fast" | "phase2_deep" | "reconcile"
export type VendorSyncRunStatus =
  | "running"
  | "succeeded"
  | "partial"
  | "cooldown"
  | "drop_breaker"
  | "failed"

export interface VendorSyncRunTelemetryPayload {
  runId: string
  vendor: VendorSyncRunVendor
  triggerKind: VendorSyncRunTriggerKind
  phase: VendorSyncRunPhase
  status: VendorSyncRunStatus
  startedAtIso: string
  finishedAtIso: string
  httpStatus?: number | null
  cooldownUntilIso?: string | null
  itemsFetched: number
  itemsChanged: number
  itemsPublished: number
  itemsStaged: number
  itemsQuarantined: number
  itemsClosed: number
  dropRatioPrev?: number | null
  dropRatioCurr?: number | null
  errorSummary?: string | null
  failureKind?: ValidationVendorFailureKind | null
  warningsJson?: VendorSyncRunWarningsJson | null
  metricsJson?: Record<string, unknown>
}

export type {
  AlRamlahVendorSyncAuthHealthV2_1,
  AlRamlahVendorSyncCalculatorCatalogV2,
  AlRamlahVendorSyncDiscountCanaryV2_1,
  AlRamlahVendorSyncFulfillmentPolicyV2_1,
  AlRamlahVendorSyncHotelOptionV2,
  AlRamlahVendorSyncPackageV2,
  AlRamlahVendorSyncPayloadV2,
  AlRamlahVendorSyncPricingModelV2_1,
  AlRamlahVendorSyncQuarantinedItemV2_1,
  AlRamlahVendorSyncTicketV2,
  ValidationVendorFailureKind,
  VendorSyncRunWarningsJson,
  VendorSyncSchemaVersion,
}

export {
  alRamlahVendorSyncCalculatorCatalogV2Schema,
  alRamlahVendorSyncHotelOptionV2Schema,
  alRamlahVendorSyncPackageV2Schema,
  alRamlahVendorSyncTicketV2Schema,
}
