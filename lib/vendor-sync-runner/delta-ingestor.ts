import crypto from "node:crypto"
import {
  toPayloadVendorKey,
  type AlRamlahVendorSyncCalculatorCatalogV2,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
  type AlRamlahVendorSyncTicketV2,
  type ConsecutiveDropConfirmation,
  type RunnerVendorKey,
  type VendorDeltaIngestionResult,
  type VendorItemHashes,
  type VendorItemHashesInput,
  type VendorSyncSchemaVersion,
} from "./types"

const MAX_PACKAGES_PER_CHUNK = 10
const MAX_TICKETS_PER_CHUNK = 250
export const MAX_PACKAGE_CHUNK_BYTES = 2_000_000
export const MAX_VENDOR_SYNC_CHUNK_BYTES = 3_500_000
export const DEFAULT_DROP_BREAKER_RATIO = 0.5
export const DEFAULT_DROP_BREAKER_CONFIRMATIONS = 2
export const CHUNK_POST_TIMEOUT_MS = 120_000
const MIN_CHUNK_DELAY_MS = 2_500
const DEFAULT_CHUNK_DELAY_MS = 2_600

export type HashPublishMode = "pub" | "stg"

export class DeltaIngestionError extends Error {
  public readonly needsRevalidation: boolean
  public readonly postsSent: number
  public readonly committedHashes: VendorItemHashes
  public readonly httpStatus: number | null
  public readonly itemsPublished: number
  public readonly itemsStaged: number
  public readonly itemsQuarantined: number
  public readonly itemsClosed: number
  public readonly quarantinedRefs: string[]
  public readonly responses: Array<Record<string, unknown>>

  constructor(
    message: string,
    details: {
      needsRevalidation: boolean
      postsSent: number
      committedHashes: VendorItemHashes
      httpStatus?: number | null
      itemsPublished?: number
      itemsStaged?: number
      itemsQuarantined?: number
      itemsClosed?: number
      quarantinedRefs?: string[]
      responses?: Array<Record<string, unknown>>
    }
  ) {
    super(message)
    this.name = "DeltaIngestionError"
    this.needsRevalidation = details.needsRevalidation
    this.postsSent = details.postsSent
    this.committedHashes = details.committedHashes
    this.httpStatus = details.httpStatus ?? null
    this.itemsPublished = details.itemsPublished ?? 0
    this.itemsStaged = details.itemsStaged ?? 0
    this.itemsQuarantined = details.itemsQuarantined ?? 0
    this.itemsClosed = details.itemsClosed ?? 0
    this.quarantinedRefs = details.quarantinedRefs ?? []
    this.responses = details.responses ?? []
  }
}

export function fitPackageToChunkBudget(
  pkg: AlRamlahVendorSyncPackageV2,
  maxBytes: number = MAX_PACKAGE_CHUNK_BYTES
): AlRamlahVendorSyncPackageV2 {
  const fullBytes = Buffer.byteLength(JSON.stringify(pkg), "utf8") + 4
  if (fullBytes <= maxBytes || !pkg.hotelOptions || pkg.hotelOptions.length <= 1) {
    return pkg
  }

  let lo = 1
  let hi = pkg.hotelOptions.length - 1
  let best = 1
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const candidate: AlRamlahVendorSyncPackageV2 = {
      ...pkg,
      hotelOptions: pkg.hotelOptions.slice(0, mid),
    }
    const bytes = Buffer.byteLength(JSON.stringify(candidate), "utf8") + 4
    if (bytes <= maxBytes) {
      best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }

  return {
    ...pkg,
    hotelOptions: pkg.hotelOptions.slice(0, best),
  }
}

export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(",")}]`
  }
  const keys = Object.keys(value as Record<string, unknown>)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  const parts = keys.map(
    (k) =>
      `${JSON.stringify(k)}:${canonicalJsonStringify((value as Record<string, unknown>)[k])}`
  )
  return `{${parts.join(",")}}`
}

export function hashCanonicalItem(item: unknown): string {
  const digest = crypto
    .createHash("sha256")
    .update(canonicalJsonStringify(item))
    .digest("hex")
  return `sha256:${digest}`
}

export function hashCanonicalItemWithMode(
  item: unknown,
  mode: HashPublishMode
): string {
  return `${mode}:${hashCanonicalItem(item)}`
}

export interface ComputeVendorDeltaInput {
  vendor: RunnerVendorKey
  packages: readonly AlRamlahVendorSyncPackageV2[]
  tickets: readonly AlRamlahVendorSyncTicketV2[]
  calculatorCatalog?: AlRamlahVendorSyncCalculatorCatalogV2
  prevHashes: VendorItemHashesInput
  packagePublishMode?: HashPublishMode
  ticketPublishMode?: HashPublishMode
  summaryScanHealthy: boolean
  packageScanHealthy?: boolean
  ticketScanHealthy?: boolean
  explicitEmptyPackageScope?: boolean
  explicitEmptyTicketScope?: boolean
  packageScopeComplete?: boolean
  ticketScopeComplete?: boolean
  reconcileWithFlight?: boolean
  reconcileLandOnly?: boolean
  reconcileTickets?: boolean
  forceReconcile?: boolean
  dropBreakerRatio?: number
  dropBreakerConfirmations?: number
  packageBudgetBytes?: number
  prevActivePackageCount?: number
  prevActiveTicketCount?: number
  prevConsecutiveDropConfirmations?: Readonly<
    Record<string, ConsecutiveDropConfirmation>
  >
  activePackageRefs?: readonly string[]
  activeTicketRefs?: readonly string[]
}

export interface ComputedVendorDelta {
  changedPackages: AlRamlahVendorSyncPackageV2[]
  changedTickets: AlRamlahVendorSyncTicketV2[]
  changedHotels: NonNullable<AlRamlahVendorSyncCalculatorCatalogV2["hotels"]>
  changedVisas: NonNullable<AlRamlahVendorSyncCalculatorCatalogV2["visas"]>
  changedTransports: NonNullable<
    AlRamlahVendorSyncCalculatorCatalogV2["transports"]
  >
  packageHashesByRef: Record<string, string>
  ticketHashesByRef: Record<string, string>
  hotelHashesByRef: Record<string, string>
  visaHashesByRef: Record<string, string>
  transportHashesByRef: Record<string, string>
  catalogHashesByRef: Record<string, string>
  removedPackageRefs: string[]
  removedTicketRefs: string[]
  dropBreakerTripped: string[]
  dropRatioPrev: number | null
  dropRatioCurr: number | null
  warnings: string[]
  nextConsecutiveDropConfirmations: Record<string, ConsecutiveDropConfirmation>
  reconciliation:
    | {
        activePackageRefs?: string[]
        activeTicketRefs?: string[]
        scopeComplete?: boolean
        reconcileWithFlight?: boolean
        reconcileLandOnly?: boolean
        reconcileTickets?: boolean
        explicitEmptyPackageScope?: boolean
        explicitEmptyTicketScope?: boolean
      }
    | undefined
  hasAnyChange: boolean
}

export function evaluateDropBreaker(params: {
  category: "packages" | "tickets"
  prevCount: number
  currCount: number
  forceReconcile: boolean
  prevConfirmations: Readonly<Record<string, ConsecutiveDropConfirmation>>
  dropRatio?: number
  confirmationsRequired?: number
}): {
  tripped: boolean
  nextEntry?: ConsecutiveDropConfirmation
  warningMessage?: string
} {
  const dropRatio =
    params.dropRatio !== undefined &&
    Number.isFinite(params.dropRatio) &&
    params.dropRatio > 0 &&
    params.dropRatio <= 1
      ? params.dropRatio
      : DEFAULT_DROP_BREAKER_RATIO
  const confirmationsRequired =
    params.confirmationsRequired !== undefined &&
    Number.isFinite(params.confirmationsRequired) &&
    params.confirmationsRequired >= 1
      ? Math.floor(params.confirmationsRequired)
      : DEFAULT_DROP_BREAKER_CONFIRMATIONS

  if (params.prevCount <= 0 || params.currCount / params.prevCount >= dropRatio) {
    return { tripped: false }
  }
  if (params.forceReconcile) {
    return { tripped: false }
  }
  const signature = `${params.prevCount}->${params.currCount}`
  const prevEntry = params.prevConfirmations[params.category]
  const prevRuns = prevEntry
    ? (prevEntry.consecutiveLowRatioRuns ?? prevEntry.count)
    : 0
  const nextRuns = prevRuns + 1
  const nextEntry: ConsecutiveDropConfirmation = {
    signature,
    count: nextRuns,
    consecutiveLowRatioRuns: nextRuns,
  }
  if (nextRuns >= confirmationsRequired) {
    return {
      tripped: false,
      nextEntry,
    }
  }
  const pct = Math.round(dropRatio * 100)
  return {
    tripped: true,
    nextEntry,
    warningMessage: `${params.category} <${pct}% drop-ratio breaker tripped (${signature}, consecutiveLowRatioRuns ${nextRuns}/${confirmationsRequired}); reconciliation suppressed (pass --force-reconcile to override).`,
  }
}

export function computeVendorDelta(
  input: ComputeVendorDeltaInput
): ComputedVendorDelta {
  const prevPackages = input.prevHashes.packages ?? {}
  const prevTickets = input.prevHashes.tickets ?? {}
  const prevHotels = input.prevHashes.hotels ?? {}
  const prevVisas = input.prevHashes.visas ?? {}
  const prevTransports = input.prevHashes.transports ?? {}
  const prevConfirmations = input.prevConsecutiveDropConfirmations ?? {}

  const packagePublishMode: HashPublishMode = input.packagePublishMode ?? "pub"
  const ticketPublishMode: HashPublishMode = input.ticketPublishMode ?? "pub"

  const changedPackages: AlRamlahVendorSyncPackageV2[] = []
  const packageHashesByRef: Record<string, string> = {}
  const warnings: string[] = []
  const packageBudgetBytes =
    input.packageBudgetBytes !== undefined &&
    Number.isFinite(input.packageBudgetBytes) &&
    input.packageBudgetBytes > 0
      ? Math.min(MAX_PACKAGE_CHUNK_BYTES, input.packageBudgetBytes)
      : MAX_PACKAGE_CHUNK_BYTES
  for (const rawPkg of input.packages) {
    // Fit oversized packages BEFORE computing SHA-256 so stored hashes match the exact payload pushed
    const pkg = fitPackageToChunkBudget(rawPkg, packageBudgetBytes)
    if (
      rawPkg.hotelOptions &&
      pkg.hotelOptions &&
      pkg.hotelOptions.length < rawPkg.hotelOptions.length
    ) {
      warnings.push(
        `Package "${rawPkg.vendorExternalRef}" truncated hotelOptions ${rawPkg.hotelOptions.length} -> ${pkg.hotelOptions.length} to fit ${packageBudgetBytes}B chunk budget.`
      )
    }
    const ref =
      typeof pkg.vendorExternalRef === "string" ? pkg.vendorExternalRef.trim() : ""
    const h = hashCanonicalItemWithMode(pkg, packagePublishMode)
    if (ref) {
      packageHashesByRef[ref] = h
      if (prevPackages[ref] !== h) {
        changedPackages.push(pkg)
      }
    } else {
      // Malformed row without vendorExternalRef: push once so server-side per-row quarantine records it
      changedPackages.push(pkg)
    }
  }

  const changedTickets: AlRamlahVendorSyncTicketV2[] = []
  const ticketHashesByRef: Record<string, string> = {}
  for (const tkt of input.tickets) {
    const ref =
      typeof tkt.vendorExternalRef === "string" ? tkt.vendorExternalRef.trim() : ""
    const h = hashCanonicalItemWithMode(tkt, ticketPublishMode)
    if (ref) {
      ticketHashesByRef[ref] = h
      if (prevTickets[ref] !== h) {
        changedTickets.push(tkt)
      }
    } else {
      changedTickets.push(tkt)
    }
  }

  const changedHotels: NonNullable<
    AlRamlahVendorSyncCalculatorCatalogV2["hotels"]
  > = []
  const changedVisas: NonNullable<
    AlRamlahVendorSyncCalculatorCatalogV2["visas"]
  > = []
  const changedTransports: NonNullable<
    AlRamlahVendorSyncCalculatorCatalogV2["transports"]
  > = []
  const hotelHashesByRef: Record<string, string> = {}
  const visaHashesByRef: Record<string, string> = {}
  const transportHashesByRef: Record<string, string> = {}
  const catalogHashesByRef: Record<string, string> = {}

  for (const hotel of input.calculatorCatalog?.hotels ?? []) {
    const h = hashCanonicalItem(hotel)
    hotelHashesByRef[hotel.vendorHotelRef] = h
    catalogHashesByRef[hotel.vendorHotelRef] = h
    if (prevHotels[hotel.vendorHotelRef] !== h) {
      changedHotels.push(hotel)
    }
  }
  for (const visa of input.calculatorCatalog?.visas ?? []) {
    const h = hashCanonicalItem(visa)
    visaHashesByRef[visa.vendorVisaRef] = h
    catalogHashesByRef[`visa:${visa.vendorVisaRef}`] = h
    if (prevVisas[visa.vendorVisaRef] !== h) {
      changedVisas.push(visa)
    }
  }
  for (const transport of input.calculatorCatalog?.transports ?? []) {
    const h = hashCanonicalItem(transport)
    transportHashesByRef[transport.vendorTransportRef] = h
    catalogHashesByRef[`transport:${transport.vendorTransportRef}`] = h
    if (prevTransports[transport.vendorTransportRef] !== h) {
      changedTransports.push(transport)
    }
  }

  const activePkgList = (input.activePackageRefs ?? []).filter(Boolean)
  const activeTktList = (input.activeTicketRefs ?? []).filter(Boolean)
  const explicitEmptyPackageScope = input.explicitEmptyPackageScope === true
  const explicitEmptyTicketScope = input.explicitEmptyTicketScope === true
  const forceReconcile = input.forceReconcile === true
  const pkgScanHealthy =
    input.packageScanHealthy ??
    (input.summaryScanHealthy &&
      (input.packages.length > 0 || explicitEmptyPackageScope || forceReconcile))
  const tktScanHealthy =
    input.ticketScanHealthy ??
    (input.summaryScanHealthy &&
      (input.tickets.length > 0 || explicitEmptyTicketScope || forceReconcile))
  const pkgScopeComplete = input.packageScopeComplete === true
  const tktScopeComplete = input.ticketScopeComplete === true

  const dropBreakerTripped: string[] = []
  let dropRatioPrev: number | null = null
  let dropRatioCurr: number | null = null
  const nextConsecutiveDropConfirmations: Record<
    string,
    ConsecutiveDropConfirmation
  > = { ...prevConfirmations }

  const allowEmptyPkgWipe = explicitEmptyPackageScope || forceReconcile
  const wantsPackageRecon =
    pkgScanHealthy &&
    (activePkgList.length > 0 || (pkgScopeComplete && allowEmptyPkgWipe)) &&
    (input.reconcileWithFlight !== false || input.reconcileLandOnly !== false)
  if (
    pkgScanHealthy &&
    activePkgList.length === 0 &&
    pkgScopeComplete &&
    !allowEmptyPkgWipe &&
    Object.keys(prevPackages).length > 0
  ) {
    warnings.push(
      `Refused automatic 0-item package reconciliation without explicitEmptyPackageScope or --force-reconcile.`
    )
  }

  let pkgBreakerTripped = false
  if (wantsPackageRecon) {
    const prevPkgCount =
      input.prevActivePackageCount ?? Object.keys(prevPackages).length
    const pkgDrop = evaluateDropBreaker({
      category: "packages",
      prevCount: prevPkgCount,
      currCount: activePkgList.length,
      forceReconcile,
      prevConfirmations,
      dropRatio: input.dropBreakerRatio,
      confirmationsRequired: input.dropBreakerConfirmations,
    })
    pkgBreakerTripped = pkgDrop.tripped
    if (pkgDrop.nextEntry) {
      nextConsecutiveDropConfirmations.packages = pkgDrop.nextEntry
      dropRatioPrev = prevPkgCount
      dropRatioCurr = activePkgList.length
    } else {
      delete nextConsecutiveDropConfirmations.packages
    }
    if (pkgDrop.tripped) {
      dropBreakerTripped.push("packages")
      if (pkgDrop.warningMessage) warnings.push(pkgDrop.warningMessage)
    }
  }

  const allowEmptyTktWipe = explicitEmptyTicketScope || forceReconcile
  const wantsTicketRecon =
    tktScanHealthy &&
    (activeTktList.length > 0 || (tktScopeComplete && allowEmptyTktWipe)) &&
    input.reconcileTickets !== false
  if (
    tktScanHealthy &&
    activeTktList.length === 0 &&
    tktScopeComplete &&
    !allowEmptyTktWipe &&
    Object.keys(prevTickets).length > 0
  ) {
    warnings.push(
      `Refused automatic 0-item ticket reconciliation without explicitEmptyTicketScope or --force-reconcile.`
    )
  }

  let tktBreakerTripped = false
  if (wantsTicketRecon) {
    const prevTktCount =
      input.prevActiveTicketCount ?? Object.keys(prevTickets).length
    const tktDrop = evaluateDropBreaker({
      category: "tickets",
      prevCount: prevTktCount,
      currCount: activeTktList.length,
      forceReconcile,
      prevConfirmations,
      dropRatio: input.dropBreakerRatio,
      confirmationsRequired: input.dropBreakerConfirmations,
    })
    tktBreakerTripped = tktDrop.tripped
    if (tktDrop.nextEntry) {
      nextConsecutiveDropConfirmations.tickets = tktDrop.nextEntry
      if (dropRatioPrev === null) {
        dropRatioPrev = prevTktCount
        dropRatioCurr = activeTktList.length
      }
    } else {
      delete nextConsecutiveDropConfirmations.tickets
    }
    if (tktDrop.tripped) {
      dropBreakerTripped.push("tickets")
      if (tktDrop.warningMessage) warnings.push(tktDrop.warningMessage)
    }
  }

  const canReconcilePackages = wantsPackageRecon && !pkgBreakerTripped
  const canReconcileTickets = wantsTicketRecon && !tktBreakerTripped

  const activePkgSet = new Set(activePkgList)
  const activeTktSet = new Set(activeTktList)

  const removedPackageRefs = canReconcilePackages
    ? Object.keys(prevPackages).filter((ref) => !activePkgSet.has(ref))
    : []
  const removedTicketRefs = canReconcileTickets
    ? Object.keys(prevTickets).filter((ref) => !activeTktSet.has(ref))
    : []

  const reconciliation =
    canReconcilePackages || canReconcileTickets
      ? {
          ...(canReconcilePackages ? { activePackageRefs: activePkgList } : {}),
          ...(canReconcileTickets ? { activeTicketRefs: activeTktList } : {}),
          ...((canReconcilePackages && pkgScopeComplete) ||
          (canReconcileTickets && tktScopeComplete)
            ? { scopeComplete: true }
            : {}),
          ...(canReconcilePackages &&
          activePkgList.length === 0 &&
          allowEmptyPkgWipe
            ? { explicitEmptyPackageScope: true }
            : {}),
          ...(canReconcileTickets &&
          activeTktList.length === 0 &&
          allowEmptyTktWipe
            ? { explicitEmptyTicketScope: true }
            : {}),
          ...(input.reconcileWithFlight !== undefined
            ? { reconcileWithFlight: input.reconcileWithFlight }
            : {}),
          ...(input.reconcileLandOnly !== undefined
            ? { reconcileLandOnly: input.reconcileLandOnly }
            : {}),
          ...(input.reconcileTickets !== undefined
            ? { reconcileTickets: input.reconcileTickets }
            : {}),
        }
      : undefined

  const hasAnyChange =
    changedPackages.length > 0 ||
    changedTickets.length > 0 ||
    changedHotels.length > 0 ||
    changedVisas.length > 0 ||
    changedTransports.length > 0 ||
    removedPackageRefs.length > 0 ||
    removedTicketRefs.length > 0 ||
    (forceReconcile && Boolean(reconciliation))

  return {
    changedPackages,
    changedTickets,
    changedHotels,
    changedVisas,
    changedTransports,
    packageHashesByRef,
    ticketHashesByRef,
    hotelHashesByRef,
    visaHashesByRef,
    transportHashesByRef,
    catalogHashesByRef,
    removedPackageRefs,
    removedTicketRefs,
    dropBreakerTripped,
    dropRatioPrev,
    dropRatioCurr,
    warnings,
    nextConsecutiveDropConfirmations,
    reconciliation,
    hasAnyChange,
  }
}

function serializedBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8")
}

function buildCatalogChunks(
  baseEnvelope: {
    schemaVersion: VendorSyncSchemaVersion
    vendor: AlRamlahVendorSyncPayloadV2["vendor"]
    exportedAtIso: string
    portalMeta?: AlRamlahVendorSyncPayloadV2["portalMeta"]
  },
  catalog: AlRamlahVendorSyncCalculatorCatalogV2,
  maxChunkBytes: number
): AlRamlahVendorSyncPayloadV2[] {
  const fullCandidate: AlRamlahVendorSyncPayloadV2 = {
    ...baseEnvelope,
    packages: [],
    tickets: [],
    calculatorCatalog: catalog,
  }
  if (serializedBytes(fullCandidate) <= maxChunkBytes) {
    return [fullCandidate]
  }

  const chunks: AlRamlahVendorSyncPayloadV2[] = []
  let currentCatalog: AlRamlahVendorSyncCalculatorCatalogV2 = {}
  const flush = (): void => {
    if (
      (currentCatalog.hotels?.length ?? 0) > 0 ||
      (currentCatalog.visas?.length ?? 0) > 0 ||
      (currentCatalog.transports?.length ?? 0) > 0
    ) {
      chunks.push({
        ...baseEnvelope,
        packages: [],
        tickets: [],
        calculatorCatalog: currentCatalog,
      })
      currentCatalog = {}
    }
  }
  const hasAny = (): boolean =>
    (currentCatalog.hotels?.length ?? 0) > 0 ||
    (currentCatalog.visas?.length ?? 0) > 0 ||
    (currentCatalog.transports?.length ?? 0) > 0

  for (const hotel of catalog.hotels ?? []) {
    const nextCatalog: AlRamlahVendorSyncCalculatorCatalogV2 = {
      ...currentCatalog,
      hotels: [...(currentCatalog.hotels ?? []), hotel],
    }
    const candidateBytes = serializedBytes({
      ...baseEnvelope,
      packages: [],
      tickets: [],
      calculatorCatalog: nextCatalog,
    })
    if (hasAny() && candidateBytes > maxChunkBytes) {
      flush()
      currentCatalog = { hotels: [hotel] }
    } else {
      currentCatalog = nextCatalog
    }
  }
  for (const visa of catalog.visas ?? []) {
    const nextCatalog: AlRamlahVendorSyncCalculatorCatalogV2 = {
      ...currentCatalog,
      visas: [...(currentCatalog.visas ?? []), visa],
    }
    const candidateBytes = serializedBytes({
      ...baseEnvelope,
      packages: [],
      tickets: [],
      calculatorCatalog: nextCatalog,
    })
    if (hasAny() && candidateBytes > maxChunkBytes) {
      flush()
      currentCatalog = { visas: [visa] }
    } else {
      currentCatalog = nextCatalog
    }
  }
  for (const transport of catalog.transports ?? []) {
    const nextCatalog: AlRamlahVendorSyncCalculatorCatalogV2 = {
      ...currentCatalog,
      transports: [...(currentCatalog.transports ?? []), transport],
    }
    const candidateBytes = serializedBytes({
      ...baseEnvelope,
      packages: [],
      tickets: [],
      calculatorCatalog: nextCatalog,
    })
    if (hasAny() && candidateBytes > maxChunkBytes) {
      flush()
      currentCatalog = { transports: [transport] }
    } else {
      currentCatalog = nextCatalog
    }
  }
  flush()
  return chunks
}

export function buildSyncPayloadChunks(params: {
  vendor: RunnerVendorKey
  schemaVersion?: VendorSyncSchemaVersion
  exportedAtIso: string
  portalMeta?: AlRamlahVendorSyncPayloadV2["portalMeta"]
  authHealth?: AlRamlahVendorSyncPayloadV2["authHealth"]
  pricingModel?: AlRamlahVendorSyncPayloadV2["pricingModel"]
  fulfillmentPolicy?: AlRamlahVendorSyncPayloadV2["fulfillmentPolicy"]
  discountCanary?: AlRamlahVendorSyncPayloadV2["discountCanary"]
  quarantineWarnings?: AlRamlahVendorSyncPayloadV2["quarantineWarnings"]
  quarantinedItems?: AlRamlahVendorSyncPayloadV2["quarantinedItems"]
  churnedExternalIds?: AlRamlahVendorSyncPayloadV2["churnedExternalIds"]
  failedIds?: AlRamlahVendorSyncPayloadV2["failedIds"]
  delta: ComputedVendorDelta
  includeReconciliation: boolean
  forceRevalidate?: boolean
  maxChunkBytes?: number
}): AlRamlahVendorSyncPayloadV2[] {
  const maxChunkBytes = params.maxChunkBytes ?? MAX_VENDOR_SYNC_CHUNK_BYTES
  const packageBudgetBytes = Math.min(MAX_PACKAGE_CHUNK_BYTES, maxChunkBytes)
  const payloadVendor = toPayloadVendorKey(params.vendor)
  const schemaVersion: VendorSyncSchemaVersion =
    params.schemaVersion ?? "al-ramlah-vendor-sync/v2"
  const baseEnvelope = {
    schemaVersion,
    vendor: payloadVendor,
    exportedAtIso: params.exportedAtIso,
    ...(params.portalMeta ? { portalMeta: params.portalMeta } : {}),
    ...(params.authHealth ? { authHealth: params.authHealth } : {}),
    ...(params.pricingModel ? { pricingModel: params.pricingModel } : {}),
    ...(params.fulfillmentPolicy
      ? { fulfillmentPolicy: params.fulfillmentPolicy }
      : {}),
  }

  const chunks: AlRamlahVendorSyncPayloadV2[] = []

  // Package chunks (<= 20 packages, <= 2.0 MB package budget, and <= maxChunkBytes)
  let currentPkgs: AlRamlahVendorSyncPackageV2[] = []
  let currentBytes = serializedBytes({
    ...baseEnvelope,
    packages: [],
    tickets: [],
  })
  for (const rawPkg of params.delta.changedPackages) {
    const pkg = fitPackageToChunkBudget(rawPkg, packageBudgetBytes)
    const pkgBytes = serializedBytes(pkg) + 1
    if (
      currentPkgs.length > 0 &&
      (currentPkgs.length >= MAX_PACKAGES_PER_CHUNK ||
        currentBytes + pkgBytes > packageBudgetBytes ||
        currentBytes + pkgBytes > maxChunkBytes)
    ) {
      chunks.push({
        ...baseEnvelope,
        packages: currentPkgs,
        tickets: [],
      })
      currentPkgs = [pkg]
      currentBytes =
        serializedBytes({ ...baseEnvelope, packages: [], tickets: [] }) +
        pkgBytes
    } else {
      currentPkgs.push(pkg)
      currentBytes += pkgBytes
    }
  }
  if (currentPkgs.length > 0) {
    chunks.push({
      ...baseEnvelope,
      packages: currentPkgs,
      tickets: [],
    })
  }

  // Ticket chunks (<= 250 tickets and <= maxChunkBytes)
  let currentTkts: AlRamlahVendorSyncTicketV2[] = []
  let currentTktBytes = serializedBytes({
    ...baseEnvelope,
    packages: [],
    tickets: [],
  })
  for (const tkt of params.delta.changedTickets) {
    const tktBytes = serializedBytes(tkt) + 1
    if (
      currentTkts.length > 0 &&
      (currentTkts.length >= MAX_TICKETS_PER_CHUNK ||
        currentTktBytes + tktBytes > maxChunkBytes)
    ) {
      chunks.push({
        ...baseEnvelope,
        packages: [],
        tickets: currentTkts,
      })
      currentTkts = [tkt]
      currentTktBytes =
        serializedBytes({ ...baseEnvelope, packages: [], tickets: [] }) +
        tktBytes
    } else {
      currentTkts.push(tkt)
      currentTktBytes += tktBytes
    }
  }
  if (currentTkts.length > 0) {
    chunks.push({
      ...baseEnvelope,
      packages: [],
      tickets: currentTkts,
    })
  }

  const hasChangedCatalog =
    params.delta.changedHotels.length > 0 ||
    params.delta.changedVisas.length > 0 ||
    params.delta.changedTransports.length > 0

  if (hasChangedCatalog) {
    const catalogPayload: AlRamlahVendorSyncCalculatorCatalogV2 = {
      ...(params.delta.changedHotels.length > 0
        ? { hotels: params.delta.changedHotels }
        : {}),
      ...(params.delta.changedVisas.length > 0
        ? { visas: params.delta.changedVisas }
        : {}),
      ...(params.delta.changedTransports.length > 0
        ? { transports: params.delta.changedTransports }
        : {}),
    }
    if (chunks.length > 0) {
      const candidateFirst: AlRamlahVendorSyncPayloadV2 = {
        ...chunks[0]!,
        calculatorCatalog: catalogPayload,
      }
      if (serializedBytes(candidateFirst) <= maxChunkBytes) {
        chunks[0] = candidateFirst
      } else {
        const catalogChunks = buildCatalogChunks(
          baseEnvelope,
          catalogPayload,
          maxChunkBytes
        )
        chunks.unshift(...catalogChunks)
      }
    } else {
      const catalogChunks = buildCatalogChunks(
        baseEnvelope,
        catalogPayload,
        maxChunkBytes
      )
      chunks.push(...catalogChunks)
    }
  }

  if (params.includeReconciliation && params.delta.reconciliation) {
    if (chunks.length === 0) {
      chunks.push({
        ...baseEnvelope,
        packages: [],
        tickets: [],
        reconciliation: params.delta.reconciliation,
      })
    } else {
      const lastIdx = chunks.length - 1
      const candidateLast: AlRamlahVendorSyncPayloadV2 = {
        ...chunks[lastIdx]!,
        reconciliation: params.delta.reconciliation,
      }
      if (serializedBytes(candidateLast) <= maxChunkBytes) {
        chunks[lastIdx] = candidateLast
      } else {
        chunks.push({
          ...baseEnvelope,
          packages: [],
          tickets: [],
          reconciliation: params.delta.reconciliation,
        })
      }
    }
  }

  if (chunks.length === 0 && params.forceRevalidate) {
    chunks.push({
      ...baseEnvelope,
      packages: [],
      tickets: [],
    })
  }

  const trailingV2_1Meta: Partial<AlRamlahVendorSyncPayloadV2> = {
    ...(params.discountCanary ? { discountCanary: params.discountCanary } : {}),
    ...(params.quarantineWarnings && params.quarantineWarnings.length > 0
      ? { quarantineWarnings: params.quarantineWarnings }
      : {}),
    ...(params.quarantinedItems && params.quarantinedItems.length > 0
      ? { quarantinedItems: params.quarantinedItems }
      : {}),
    ...(params.churnedExternalIds && params.churnedExternalIds.length > 0
      ? { churnedExternalIds: params.churnedExternalIds }
      : {}),
    ...(params.failedIds && params.failedIds.length > 0
      ? { failedIds: params.failedIds }
      : {}),
  }

  if (chunks.length > 0 && Object.keys(trailingV2_1Meta).length > 0) {
    const lastIdx = chunks.length - 1
    const candidateLast: AlRamlahVendorSyncPayloadV2 = {
      ...chunks[lastIdx]!,
      ...trailingV2_1Meta,
    }
    if (serializedBytes(candidateLast) <= maxChunkBytes) {
      chunks[lastIdx] = candidateLast
    } else {
      chunks.push({
        ...baseEnvelope,
        ...trailingV2_1Meta,
        packages: [],
        tickets: [],
      })
    }
  }

  return chunks
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

export interface IngestVendorDeltaOptions {
  vendor: RunnerVendorKey
  schemaVersion?: VendorSyncSchemaVersion
  exportedAtIso: string
  portalMeta?: AlRamlahVendorSyncPayloadV2["portalMeta"]
  authHealth?: AlRamlahVendorSyncPayloadV2["authHealth"]
  pricingModel?: AlRamlahVendorSyncPayloadV2["pricingModel"]
  fulfillmentPolicy?: AlRamlahVendorSyncPayloadV2["fulfillmentPolicy"]
  discountCanary?: AlRamlahVendorSyncPayloadV2["discountCanary"]
  quarantineWarnings?: AlRamlahVendorSyncPayloadV2["quarantineWarnings"]
  quarantinedItems?: AlRamlahVendorSyncPayloadV2["quarantinedItems"]
  churnedExternalIds?: AlRamlahVendorSyncPayloadV2["churnedExternalIds"]
  failedIds?: AlRamlahVendorSyncPayloadV2["failedIds"]
  packages: readonly AlRamlahVendorSyncPackageV2[]
  tickets: readonly AlRamlahVendorSyncTicketV2[]
  calculatorCatalog?: AlRamlahVendorSyncCalculatorCatalogV2
  prevHashes: VendorItemHashesInput
  summaryScanHealthy: boolean
  packageScanHealthy?: boolean
  ticketScanHealthy?: boolean
  explicitEmptyPackageScope?: boolean
  explicitEmptyTicketScope?: boolean
  packageScopeComplete?: boolean
  ticketScopeComplete?: boolean
  reconcileWithFlight?: boolean
  reconcileLandOnly?: boolean
  reconcileTickets?: boolean
  forceReconcile?: boolean
  forceRevalidate?: boolean
  dropBreakerRatio?: number
  dropBreakerConfirmations?: number
  maxChunkBytes?: number
  stageOnly?: boolean
  prevActivePackageCount?: number
  prevActiveTicketCount?: number
  prevConsecutiveDropConfirmations?: Readonly<
    Record<string, ConsecutiveDropConfirmation>
  >
  deadlineAtMs?: number
  nowFn?: () => number
  activePackageRefs?: readonly string[]
  activeTicketRefs?: readonly string[]
  syncUrl: string
  syncToken: string
  chunkDelayMs?: number
  autoPublish?: boolean
  autoPublishPackages?: boolean
  autoPublishTickets?: boolean
  dryRun?: boolean
  fetchImpl?: typeof fetch
  sleepFn?: (ms: number) => Promise<void>
  onHeartbeat?: () => void
  onChunkCommitted?: (nextHashes: VendorItemHashes) => void | Promise<void>
}

export function extractResponseMetrics(bodyJson: Record<string, unknown>): {
  itemsPublished: number
  itemsStaged: number
  itemsQuarantined: number
  itemsClosed: number
  quarantinedRefs: string[]
} {
  const summaryObj =
    bodyJson.summary &&
    typeof bodyJson.summary === "object" &&
    !Array.isArray(bodyJson.summary)
      ? (bodyJson.summary as Record<string, unknown>)
      : bodyJson

  const num = (v: unknown): number =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0

  const itemsPublished =
    num(summaryObj.autoPublishedPackages) +
    num(summaryObj.autoUpdatedPackages) +
    num(summaryObj.autoPublishedTickets) +
    num(summaryObj.autoUpdatedTickets) +
    num(summaryObj.updatedPublishedPackages) +
    num(summaryObj.updatedPublishedTickets)
  const itemsStaged =
    num(summaryObj.stagedPackages) +
    num(summaryObj.stagedTickets) +
    num(summaryObj.packagesStaged) +
    num(summaryObj.ticketsStaged)
  const itemsQuarantined =
    typeof summaryObj.quarantinedCount === "number" &&
    Number.isFinite(summaryObj.quarantinedCount)
      ? num(summaryObj.quarantinedCount)
      : Array.isArray(summaryObj.quarantinedItems)
        ? summaryObj.quarantinedItems.length
        : num(summaryObj.quarantinedItems) +
          num(summaryObj.quarantinedPackages) +
          num(summaryObj.quarantinedTickets)
  const itemsClosed =
    Math.max(
      num(summaryObj.closedMissingPackages),
      num(summaryObj.closedMissingDepartures)
    ) +
    num(summaryObj.closedMissingTickets) +
    num(summaryObj.reconciledPackagesClosed) +
    num(summaryObj.reconciledTicketsClosed) +
    num(summaryObj.closedPackages) +
    num(summaryObj.closedTickets)

  const rawRefs = Array.isArray(bodyJson.quarantinedRefs)
    ? bodyJson.quarantinedRefs
    : Array.isArray(summaryObj.quarantinedRefs)
      ? summaryObj.quarantinedRefs
      : []
  const quarantinedRefs = rawRefs
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim())

  return {
    itemsPublished,
    itemsStaged,
    itemsQuarantined,
    itemsClosed,
    quarantinedRefs,
  }
}

export async function ingestVendorDelta(
  options: IngestVendorDeltaOptions
): Promise<VendorDeltaIngestionResult> {
  const hasPerKindAutoPublish =
    options.autoPublishPackages !== undefined ||
    options.autoPublishTickets !== undefined
  const explicitStageOnly = hasPerKindAutoPublish
    ? options.stageOnly === true
    : options.stageOnly === true || options.autoPublish === false
  const effectiveAutoPublishPackages = explicitStageOnly
    ? false
    : hasPerKindAutoPublish
      ? (options.autoPublishPackages ?? true)
      : (options.autoPublish ?? true)
  const effectiveAutoPublishTickets = explicitStageOnly
    ? false
    : hasPerKindAutoPublish
      ? (options.autoPublishTickets ?? true)
      : (options.autoPublish ?? true)
  const autoPublish =
    effectiveAutoPublishPackages && effectiveAutoPublishTickets
  const packagePublishMode: HashPublishMode = effectiveAutoPublishPackages
    ? "pub"
    : "stg"
  const ticketPublishMode: HashPublishMode = effectiveAutoPublishTickets
    ? "pub"
    : "stg"
  const dryRun = options.dryRun === true
  const chunkDelayMs = Math.max(
    MIN_CHUNK_DELAY_MS,
    Math.round(options.chunkDelayMs ?? DEFAULT_CHUNK_DELAY_MS)
  )
  const fetchImpl = options.fetchImpl ?? fetch
  const sleepFn = options.sleepFn ?? defaultSleep
  const nowFn = options.nowFn ?? Date.now
  const packageBudgetBytes = Math.min(
    MAX_PACKAGE_CHUNK_BYTES,
    options.maxChunkBytes ?? MAX_VENDOR_SYNC_CHUNK_BYTES
  )

  const delta = computeVendorDelta({
    vendor: options.vendor,
    packages: options.packages,
    tickets: options.tickets,
    calculatorCatalog: options.calculatorCatalog,
    prevHashes: options.prevHashes,
    packagePublishMode,
    ticketPublishMode,
    summaryScanHealthy: options.summaryScanHealthy,
    packageScanHealthy: options.packageScanHealthy,
    ticketScanHealthy: options.ticketScanHealthy,
    explicitEmptyPackageScope: options.explicitEmptyPackageScope,
    explicitEmptyTicketScope: options.explicitEmptyTicketScope,
    packageScopeComplete: options.packageScopeComplete,
    ticketScopeComplete: options.ticketScopeComplete,
    reconcileWithFlight: options.reconcileWithFlight,
    reconcileLandOnly: options.reconcileLandOnly,
    reconcileTickets: options.reconcileTickets,
    forceReconcile: options.forceReconcile,
    dropBreakerRatio: options.dropBreakerRatio,
    dropBreakerConfirmations: options.dropBreakerConfirmations,
    packageBudgetBytes,
    prevActivePackageCount: options.prevActivePackageCount,
    prevActiveTicketCount: options.prevActiveTicketCount,
    prevConsecutiveDropConfirmations: options.prevConsecutiveDropConfirmations,
    activePackageRefs: options.activePackageRefs,
    activeTicketRefs: options.activeTicketRefs,
  })

  for (const warnMsg of delta.warnings) {
    console.warn(`[vendor:sync] ${options.vendor}: ${warnMsg}`)
  }

  const committedHashes: VendorItemHashes = {
    packages: { ...options.prevHashes.packages },
    tickets: { ...options.prevHashes.tickets },
    hotels: { ...options.prevHashes.hotels },
    visas: { ...(options.prevHashes.visas ?? {}) },
    transports: { ...(options.prevHashes.transports ?? {}) },
  }

  const computePostTimeoutMs = (): number => {
    if (options.deadlineAtMs === undefined) return CHUNK_POST_TIMEOUT_MS
    const remaining = options.deadlineAtMs - nowFn()
    return Math.min(CHUNK_POST_TIMEOUT_MS, Math.max(5_000, remaining))
  }

  const shouldForceRevalidateOnly = Boolean(options.forceRevalidate && !dryRun)
  if (!delta.hasAnyChange && !shouldForceRevalidateOnly) {
    return {
      vendor: options.vendor,
      skipped: true,
      postsSent: 0,
      changedPackages: 0,
      changedTickets: 0,
      changedHotels: 0,
      changedVisas: 0,
      changedTransports: 0,
      removedPackageRefs: 0,
      removedTicketRefs: 0,
      quarantinedCount: 0,
      quarantinedRefs: [],
      dropRatioPrev: delta.dropRatioPrev,
      dropRatioCurr: delta.dropRatioCurr,
      reconciliationAttached: false,
      autoPublish,
      autoPublishPackages: effectiveAutoPublishPackages,
      autoPublishTickets: effectiveAutoPublishTickets,
      dryRun,
      needsRevalidation: Boolean(options.forceRevalidate),
      dropBreakerTripped: delta.dropBreakerTripped,
      nextConsecutiveDropConfirmations: delta.nextConsecutiveDropConfirmations,
      nextHashes: committedHashes,
      responses: [],
    }
  }

  // Spec 0068 AC-4: On needsRevalidation recovery with 0 item deltas, call dedicated
  // POST /api/admin/vendor-sync/revalidate instead of posting a dummy empty v2 payload.
  if (!delta.hasAnyChange && shouldForceRevalidateOnly) {
    if (!options.syncToken || options.syncToken.trim().length < 24) {
      throw new Error(
        "Missing VENDOR_SYNC_TOKEN (>= 24 chars) for POST /api/admin/vendor-sync/revalidate."
      )
    }
    const revalidateUrl = new URL(
      "/api/admin/vendor-sync/revalidate",
      options.syncUrl
    ).toString()
    options.onHeartbeat?.()
    let revalRes: Response
    try {
      revalRes = await fetchImpl(revalidateUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${options.syncToken.trim()}`,
        },
        body: JSON.stringify({
          packagesMutated: true,
          ticketsMutated: true,
          hotelsMutated: false,
          reason: `runner_revalidation_recovery:${options.vendor}`,
        }),
        signal: AbortSignal.timeout(computePostTimeoutMs()),
      })
    } catch (fetchErr: unknown) {
      const msg =
        fetchErr instanceof Error ? fetchErr.message : String(fetchErr)
      throw new DeltaIngestionError(
        `POST /api/admin/vendor-sync/revalidate failed for ${options.vendor}: ${msg}`,
        {
          needsRevalidation: true,
          postsSent: 0,
          committedHashes,
        }
      )
    }
    options.onHeartbeat?.()
    const bodyJson = (await revalRes.json().catch(() => ({}))) as Record<
      string,
      unknown
    >
    if (!revalRes.ok) {
      const errDetail =
        typeof bodyJson.error === "string"
          ? bodyJson.error
          : JSON.stringify(bodyJson)
      throw new DeltaIngestionError(
        `POST /api/admin/vendor-sync/revalidate failed for ${options.vendor} with HTTP ${revalRes.status}: ${errDetail}`,
        {
          needsRevalidation: true,
          postsSent: 0,
          committedHashes,
          httpStatus: revalRes.status,
        }
      )
    }
    return {
      vendor: options.vendor,
      skipped: false,
      postsSent: 1,
      changedPackages: 0,
      changedTickets: 0,
      changedHotels: 0,
      changedVisas: 0,
      changedTransports: 0,
      removedPackageRefs: 0,
      removedTicketRefs: 0,
      quarantinedCount: 0,
      quarantinedRefs: [],
      dropRatioPrev: delta.dropRatioPrev,
      dropRatioCurr: delta.dropRatioCurr,
      reconciliationAttached: false,
      autoPublish,
      autoPublishPackages: effectiveAutoPublishPackages,
      autoPublishTickets: effectiveAutoPublishTickets,
      dryRun,
      needsRevalidation: false,
      dropBreakerTripped: delta.dropBreakerTripped,
      nextConsecutiveDropConfirmations: delta.nextConsecutiveDropConfirmations,
      nextHashes: committedHashes,
      responses: [bodyJson],
    }
  }

  const includeReconciliation = Boolean(!dryRun && delta.reconciliation)
  const chunks = buildSyncPayloadChunks({
    vendor: options.vendor,
    schemaVersion: options.schemaVersion,
    exportedAtIso: options.exportedAtIso,
    portalMeta: options.portalMeta,
    authHealth: options.authHealth,
    pricingModel: options.pricingModel,
    fulfillmentPolicy: options.fulfillmentPolicy,
    discountCanary: options.discountCanary,
    quarantineWarnings: options.quarantineWarnings,
    quarantinedItems: options.quarantinedItems,
    churnedExternalIds: options.churnedExternalIds,
    failedIds: options.failedIds,
    delta,
    includeReconciliation,
    forceRevalidate: false,
    maxChunkBytes: options.maxChunkBytes,
  })

  if (dryRun || chunks.length === 0) {
    return {
      vendor: options.vendor,
      skipped: chunks.length === 0,
      postsSent: 0,
      changedPackages: delta.changedPackages.length,
      changedTickets: delta.changedTickets.length,
      changedHotels: delta.changedHotels.length,
      changedVisas: delta.changedVisas.length,
      changedTransports: delta.changedTransports.length,
      removedPackageRefs: delta.removedPackageRefs.length,
      removedTicketRefs: delta.removedTicketRefs.length,
      quarantinedCount: 0,
      quarantinedRefs: [],
      dropRatioPrev: delta.dropRatioPrev,
      dropRatioCurr: delta.dropRatioCurr,
      reconciliationAttached: false,
      autoPublish,
      autoPublishPackages: effectiveAutoPublishPackages,
      autoPublishTickets: effectiveAutoPublishTickets,
      dryRun,
      needsRevalidation: Boolean(options.forceRevalidate),
      dropBreakerTripped: delta.dropBreakerTripped,
      nextConsecutiveDropConfirmations: delta.nextConsecutiveDropConfirmations,
      nextHashes: committedHashes,
      responses: [],
    }
  }

  if (!options.syncToken || options.syncToken.trim().length < 24) {
    throw new Error(
      "Missing VENDOR_SYNC_TOKEN (>= 24 chars) for POST /api/admin/vendor-sync."
    )
  }

  // On normal runs omit ?autoPublish=false and x-auto-publish* headers so DB
  // suppliers.auto_publish_{packages,tickets} govern; only override on explicit CLI --stage-only.
  const targetUrlStr = new URL(options.syncUrl).toString()

  const responses: Array<Record<string, unknown>> = []
  let postsSent = 0
  let quarantinedCount = 0
  let itemsPublishedTotal = 0
  let itemsStagedTotal = 0
  let itemsClosedTotal = 0
  const allQuarantinedRefs = new Set<string>()
  let sentSkippedRevalidate = Boolean(options.forceRevalidate)

  for (let i = 0; i < chunks.length; i += 1) {
    if (
      i > 0 &&
      options.deadlineAtMs !== undefined &&
      nowFn() >= options.deadlineAtMs
    ) {
      return {
        vendor: options.vendor,
        skipped: false,
        postsSent,
        changedPackages: delta.changedPackages.length,
        changedTickets: delta.changedTickets.length,
        changedHotels: delta.changedHotels.length,
        changedVisas: delta.changedVisas.length,
        changedTransports: delta.changedTransports.length,
        removedPackageRefs: delta.removedPackageRefs.length,
        removedTicketRefs: delta.removedTicketRefs.length,
        quarantinedCount,
        quarantinedRefs: Array.from(allQuarantinedRefs),
        dropRatioPrev: delta.dropRatioPrev,
        dropRatioCurr: delta.dropRatioCurr,
        reconciliationAttached: false,
        autoPublish,
        autoPublishPackages: effectiveAutoPublishPackages,
        autoPublishTickets: effectiveAutoPublishTickets,
        dryRun,
        needsRevalidation: sentSkippedRevalidate,
        dropBreakerTripped: delta.dropBreakerTripped,
        abortedByDeadline: true,
        nextConsecutiveDropConfirmations: delta.nextConsecutiveDropConfirmations,
        nextHashes: committedHashes,
        responses,
      }
    }

    if (i > 0) {
      await sleepFn(chunkDelayMs)
    }

    options.onHeartbeat?.()

    const chunk = chunks[i]!
    const isLast = i === chunks.length - 1
    const shouldForceRevalidateHeader =
      isLast && (Boolean(options.forceRevalidate) || chunks.length > 1)
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${options.syncToken.trim()}`,
      ...(explicitStageOnly
        ? {
            "x-auto-publish-packages": "0",
            "x-auto-publish-tickets": "0",
          }
        : {}),
      ...(isLast ? {} : { "x-skip-revalidate": "1" }),
      ...(shouldForceRevalidateHeader ? { "x-force-revalidate": "1" } : {}),
    }

    let res: Response
    try {
      res = await fetchImpl(targetUrlStr, {
        method: "POST",
        headers,
        body: JSON.stringify(chunk),
        signal: AbortSignal.timeout(computePostTimeoutMs()),
      })
    } catch (fetchErr: unknown) {
      options.onHeartbeat?.()
      const msg =
        fetchErr instanceof Error ? fetchErr.message : String(fetchErr)
      throw new DeltaIngestionError(
        `POST /api/admin/vendor-sync network/timeout failure for ${options.vendor} chunk ${i + 1}/${chunks.length}: ${msg}`,
        {
          needsRevalidation: sentSkippedRevalidate,
          postsSent,
          committedHashes,
          itemsPublished: itemsPublishedTotal,
          itemsStaged: itemsStagedTotal,
          itemsQuarantined: quarantinedCount,
          itemsClosed: itemsClosedTotal,
          quarantinedRefs: Array.from(allQuarantinedRefs),
          responses,
        }
      )
    }
    options.onHeartbeat?.()

    const bodyJson = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >

    if (!res.ok) {
      const errDetail =
        typeof bodyJson.error === "string"
          ? bodyJson.error
          : JSON.stringify(bodyJson)
      throw new DeltaIngestionError(
        `POST /api/admin/vendor-sync failed for ${options.vendor} chunk ${i + 1}/${chunks.length} with HTTP ${res.status}: ${errDetail}`,
        {
          needsRevalidation: sentSkippedRevalidate,
          postsSent,
          committedHashes,
          httpStatus: res.status,
          itemsPublished: itemsPublishedTotal,
          itemsStaged: itemsStagedTotal,
          itemsQuarantined: quarantinedCount,
          itemsClosed: itemsClosedTotal,
          quarantinedRefs: Array.from(allQuarantinedRefs),
          responses,
        }
      )
    }

    postsSent += 1
    responses.push(bodyJson)
    sentSkippedRevalidate = !isLast

    const metrics = extractResponseMetrics(bodyJson)
    itemsPublishedTotal += metrics.itemsPublished
    itemsStagedTotal += metrics.itemsStaged
    quarantinedCount += metrics.itemsQuarantined
    itemsClosedTotal += metrics.itemsClosed
    const chunkQuarantinedSet = new Set(metrics.quarantinedRefs)
    for (const ref of metrics.quarantinedRefs) {
      allQuarantinedRefs.add(ref)
    }

    // Commit mode-prefixed hashes in both "pub" and "stg" modes so staged feeds delta-skip
    // cleanly and auto-invalidate on publish-mode flip; skip any ref quarantined by server.
    for (const pkg of chunk.packages) {
      const ref =
        typeof pkg.vendorExternalRef === "string" ? pkg.vendorExternalRef.trim() : ""
      if (!ref || chunkQuarantinedSet.has(ref)) continue
      const h = delta.packageHashesByRef[ref]
      if (h) committedHashes.packages[ref] = h
    }
    for (const tkt of chunk.tickets) {
      const ref =
        typeof tkt.vendorExternalRef === "string" ? tkt.vendorExternalRef.trim() : ""
      if (!ref || chunkQuarantinedSet.has(ref)) continue
      const h = delta.ticketHashesByRef[ref]
      if (h) committedHashes.tickets[ref] = h
    }
    if (chunk.calculatorCatalog) {
      for (const h of chunk.calculatorCatalog.hotels ?? []) {
        const hash = delta.hotelHashesByRef[h.vendorHotelRef]
        if (hash) committedHashes.hotels[h.vendorHotelRef] = hash
      }
      for (const v of chunk.calculatorCatalog.visas ?? []) {
        const hash = delta.visaHashesByRef[v.vendorVisaRef]
        if (hash) committedHashes.visas[v.vendorVisaRef] = hash
      }
      for (const tr of chunk.calculatorCatalog.transports ?? []) {
        const hash = delta.transportHashesByRef[tr.vendorTransportRef]
        if (hash) committedHashes.transports[tr.vendorTransportRef] = hash
      }
    }

    if (isLast && chunk.reconciliation) {
      if (chunk.reconciliation.activePackageRefs) {
        const activePkgSet = new Set(chunk.reconciliation.activePackageRefs)
        for (const ref of Object.keys(committedHashes.packages)) {
          if (!activePkgSet.has(ref)) {
            delete committedHashes.packages[ref]
          }
        }
      }
      if (chunk.reconciliation.activeTicketRefs) {
        const activeTktSet = new Set(chunk.reconciliation.activeTicketRefs)
        for (const ref of Object.keys(committedHashes.tickets)) {
          if (!activeTktSet.has(ref)) {
            delete committedHashes.tickets[ref]
          }
        }
      }
    }

    if (options.onChunkCommitted) {
      await options.onChunkCommitted({
        packages: { ...committedHashes.packages },
        tickets: { ...committedHashes.tickets },
        hotels: { ...committedHashes.hotels },
        visas: { ...committedHashes.visas },
        transports: { ...committedHashes.transports },
      })
    }
  }

  return {
    vendor: options.vendor,
    skipped: false,
    postsSent,
    changedPackages: delta.changedPackages.length,
    changedTickets: delta.changedTickets.length,
    changedHotels: delta.changedHotels.length,
    changedVisas: delta.changedVisas.length,
    changedTransports: delta.changedTransports.length,
    removedPackageRefs: delta.removedPackageRefs.length,
    removedTicketRefs: delta.removedTicketRefs.length,
    quarantinedCount,
    quarantinedRefs: Array.from(allQuarantinedRefs),
    dropRatioPrev: delta.dropRatioPrev,
    dropRatioCurr: delta.dropRatioCurr,
    reconciliationAttached: includeReconciliation,
    autoPublish,
    autoPublishPackages: effectiveAutoPublishPackages,
    autoPublishTickets: effectiveAutoPublishTickets,
    dryRun,
    needsRevalidation: false,
    dropBreakerTripped: delta.dropBreakerTripped,
    nextConsecutiveDropConfirmations: delta.nextConsecutiveDropConfirmations,
    nextHashes: committedHashes,
    responses,
  }
}
