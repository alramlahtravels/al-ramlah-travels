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
} from "./types"

const MAX_PACKAGES_PER_CHUNK = 20
const MAX_TICKETS_PER_CHUNK = 250
export const MAX_PACKAGE_CHUNK_BYTES = 2_000_000
export const MAX_VENDOR_SYNC_CHUNK_BYTES = 3_500_000
export const DEFAULT_DROP_BREAKER_RATIO = 0.5
export const DEFAULT_DROP_BREAKER_CONFIRMATIONS = 2
const MIN_CHUNK_DELAY_MS = 2_500
const DEFAULT_CHUNK_DELAY_MS = 2_600

export class DeltaIngestionError extends Error {
  public readonly needsRevalidation: boolean
  public readonly postsSent: number
  public readonly committedHashes: VendorItemHashes

  constructor(
    message: string,
    details: {
      needsRevalidation: boolean
      postsSent: number
      committedHashes: VendorItemHashes
    }
  ) {
    super(message)
    this.name = "DeltaIngestionError"
    this.needsRevalidation = details.needsRevalidation
    this.postsSent = details.postsSent
    this.committedHashes = details.committedHashes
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

export interface ComputeVendorDeltaInput {
  vendor: RunnerVendorKey
  packages: readonly AlRamlahVendorSyncPackageV2[]
  tickets: readonly AlRamlahVendorSyncTicketV2[]
  calculatorCatalog?: AlRamlahVendorSyncCalculatorCatalogV2
  prevHashes: VendorItemHashesInput
  summaryScanHealthy: boolean
  packageScanHealthy?: boolean
  ticketScanHealthy?: boolean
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
    const h = hashCanonicalItem(pkg)
    packageHashesByRef[pkg.vendorExternalRef] = h
    if (prevPackages[pkg.vendorExternalRef] !== h) {
      changedPackages.push(pkg)
    }
  }

  const changedTickets: AlRamlahVendorSyncTicketV2[] = []
  const ticketHashesByRef: Record<string, string> = {}
  for (const tkt of input.tickets) {
    const h = hashCanonicalItem(tkt)
    ticketHashesByRef[tkt.vendorExternalRef] = h
    if (prevTickets[tkt.vendorExternalRef] !== h) {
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
  const pkgScanHealthy = input.packageScanHealthy ?? input.summaryScanHealthy
  const tktScanHealthy = input.ticketScanHealthy ?? input.summaryScanHealthy
  const pkgScopeComplete = input.packageScopeComplete === true
  const tktScopeComplete = input.ticketScopeComplete === true
  const forceReconcile = input.forceReconcile === true

  const dropBreakerTripped: string[] = []
  let dropRatioPrev: number | null = null
  let dropRatioCurr: number | null = null
  const nextConsecutiveDropConfirmations: Record<
    string,
    ConsecutiveDropConfirmation
  > = { ...prevConfirmations }

  const wantsPackageRecon =
    pkgScanHealthy &&
    (activePkgList.length > 0 || pkgScopeComplete) &&
    (input.reconcileWithFlight !== false || input.reconcileLandOnly !== false)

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

  const wantsTicketRecon =
    tktScanHealthy &&
    (activeTktList.length > 0 || tktScopeComplete) &&
    input.reconcileTickets !== false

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
    schemaVersion: "al-ramlah-vendor-sync/v2"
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
  exportedAtIso: string
  portalMeta?: AlRamlahVendorSyncPayloadV2["portalMeta"]
  delta: ComputedVendorDelta
  includeReconciliation: boolean
  forceRevalidate?: boolean
  maxChunkBytes?: number
}): AlRamlahVendorSyncPayloadV2[] {
  const maxChunkBytes = params.maxChunkBytes ?? MAX_VENDOR_SYNC_CHUNK_BYTES
  const packageBudgetBytes = Math.min(MAX_PACKAGE_CHUNK_BYTES, maxChunkBytes)
  const payloadVendor = toPayloadVendorKey(params.vendor)
  const baseEnvelope = {
    schemaVersion: "al-ramlah-vendor-sync/v2" as const,
    vendor: payloadVendor,
    exportedAtIso: params.exportedAtIso,
    ...(params.portalMeta ? { portalMeta: params.portalMeta } : {}),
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

  return chunks
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

export interface IngestVendorDeltaOptions {
  vendor: RunnerVendorKey
  exportedAtIso: string
  portalMeta?: AlRamlahVendorSyncPayloadV2["portalMeta"]
  packages: readonly AlRamlahVendorSyncPackageV2[]
  tickets: readonly AlRamlahVendorSyncTicketV2[]
  calculatorCatalog?: AlRamlahVendorSyncCalculatorCatalogV2
  prevHashes: VendorItemHashesInput
  summaryScanHealthy: boolean
  packageScanHealthy?: boolean
  ticketScanHealthy?: boolean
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
  dryRun?: boolean
  fetchImpl?: typeof fetch
  sleepFn?: (ms: number) => Promise<void>
  onChunkCommitted?: (nextHashes: VendorItemHashes) => void | Promise<void>
}

export async function ingestVendorDelta(
  options: IngestVendorDeltaOptions
): Promise<VendorDeltaIngestionResult> {
  const stageOnly = options.stageOnly === true || options.autoPublish === false
  const autoPublish = !stageOnly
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
    summaryScanHealthy: options.summaryScanHealthy,
    packageScanHealthy: options.packageScanHealthy,
    ticketScanHealthy: options.ticketScanHealthy,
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
      dropRatioPrev: delta.dropRatioPrev,
      dropRatioCurr: delta.dropRatioCurr,
      reconciliationAttached: false,
      autoPublish,
      dryRun,
      needsRevalidation: Boolean(options.forceRevalidate),
      dropBreakerTripped: delta.dropBreakerTripped,
      nextConsecutiveDropConfirmations: delta.nextConsecutiveDropConfirmations,
      nextHashes: committedHashes,
      responses: [],
    }
  }

  const includeReconciliation = Boolean(!dryRun && delta.reconciliation)
  const chunks = buildSyncPayloadChunks({
    vendor: options.vendor,
    exportedAtIso: options.exportedAtIso,
    portalMeta: options.portalMeta,
    delta,
    includeReconciliation,
    forceRevalidate: shouldForceRevalidateOnly,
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
      dropRatioPrev: delta.dropRatioPrev,
      dropRatioCurr: delta.dropRatioCurr,
      reconciliationAttached: false,
      autoPublish,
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

  const postUrl = new URL(options.syncUrl)
  if (!autoPublish) {
    postUrl.searchParams.set("autoPublish", "false")
  }
  const targetUrlStr = postUrl.toString()

  const responses: Array<Record<string, unknown>> = []
  let postsSent = 0
  let quarantinedCount = 0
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
        dropRatioPrev: delta.dropRatioPrev,
        dropRatioCurr: delta.dropRatioCurr,
        reconciliationAttached: false,
        autoPublish,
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

    const chunk = chunks[i]!
    const isLast = i === chunks.length - 1
    const shouldForceRevalidateHeader =
      isLast && (Boolean(options.forceRevalidate) || chunks.length > 1)
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${options.syncToken.trim()}`,
      "x-auto-publish": autoPublish ? "1" : "0",
      ...(isLast ? {} : { "x-skip-revalidate": "1" }),
      ...(shouldForceRevalidateHeader ? { "x-force-revalidate": "1" } : {}),
    }

    let res: Response
    try {
      res = await fetchImpl(targetUrlStr, {
        method: "POST",
        headers,
        body: JSON.stringify(chunk),
        signal: AbortSignal.timeout(120_000),
      })
    } catch (fetchErr: unknown) {
      const msg =
        fetchErr instanceof Error ? fetchErr.message : String(fetchErr)
      throw new DeltaIngestionError(
        `POST /api/admin/vendor-sync network/timeout failure for ${options.vendor} chunk ${i + 1}/${chunks.length}: ${msg}`,
        {
          needsRevalidation: sentSkippedRevalidate,
          postsSent,
          committedHashes,
        }
      )
    }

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
        }
      )
    }

    postsSent += 1
    responses.push(bodyJson)
    sentSkippedRevalidate = !isLast

    const summaryObj =
      bodyJson.summary &&
      typeof bodyJson.summary === "object" &&
      !Array.isArray(bodyJson.summary)
        ? (bodyJson.summary as Record<string, unknown>)
        : bodyJson
    const rawChunkQuarantined =
      typeof summaryObj.quarantinedCount === "number" &&
      Number.isFinite(summaryObj.quarantinedCount)
        ? summaryObj.quarantinedCount
        : (typeof summaryObj.quarantinedPackages === "number"
            ? summaryObj.quarantinedPackages
            : 0) +
          (typeof summaryObj.quarantinedTickets === "number"
            ? summaryObj.quarantinedTickets
            : 0)
    quarantinedCount += Math.max(0, Math.floor(rawChunkQuarantined))

    // In --stage-only (autoPublish=false) mode, isolate live itemHashes so subsequent live runs still publish
    if (!stageOnly) {
      for (const pkg of chunk.packages) {
        const h = delta.packageHashesByRef[pkg.vendorExternalRef]
        if (h) committedHashes.packages[pkg.vendorExternalRef] = h
      }
      for (const tkt of chunk.tickets) {
        const h = delta.ticketHashesByRef[tkt.vendorExternalRef]
        if (h) committedHashes.tickets[tkt.vendorExternalRef] = h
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
    dropRatioPrev: delta.dropRatioPrev,
    dropRatioCurr: delta.dropRatioCurr,
    reconciliationAttached: includeReconciliation,
    autoPublish,
    dryRun,
    needsRevalidation: false,
    dropBreakerTripped: delta.dropBreakerTripped,
    nextConsecutiveDropConfirmations: delta.nextConsecutiveDropConfirmations,
    nextHashes: committedHashes,
    responses,
  }
}
