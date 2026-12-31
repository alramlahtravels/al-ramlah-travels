// covers: AC-5, AC-7, AC-9
import "next/dist/server/node-environment-baseline"
import crypto from "node:crypto"
import { and, eq, inArray } from "drizzle-orm"
import { NextRequest } from "next/server"
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external"
import type { WorkStore } from "next/dist/server/app-render/work-async-storage.external"
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external"
import type { RequestStore } from "next/dist/server/app-render/work-unit-async-storage.external"
import { HeadersAdapter } from "next/dist/server/web/spec-extension/adapters/headers"
import {
  MutableRequestCookiesAdapter,
  RequestCookiesAdapter,
} from "next/dist/server/web/spec-extension/adapters/request-cookies"
import { RequestCookies } from "next/dist/server/web/spec-extension/cookies"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import {
  curateAndPublishStagedFlightGroupAction,
  getFlightGroupHotelOptionsAction,
} from "../../app/actions/vendor-sync"
import { POST as authPostHandler } from "../../app/api/auth/[...all]/route"
import { db, withTransaction } from "../../db"
import * as schema from "../../db/schema"
import { provisionStaffAccountInternal } from "../../lib/auth"
import { ingestVendorSyncPayloadTx } from "../../lib/domain/vendor-sync"
import type { AlRamlahVendorSyncPayloadV2 } from "../../lib/validations/vendor-sync"
import { assertAuditSafeEnvironment } from "../helpers/audit-guard"

function buildWorkStore(page = "/admin/sync"): WorkStore {
  return {
    isStaticGeneration: false,
    page,
    route: page,
    incrementalCache: undefined,
    cacheLifeProfiles: undefined,
    isOnDemandRevalidate: false,
    isPrerendering: false,
    isRevalidate: false,
    isDraftMode: false,
    forceDynamic: true,
    fetchCache: "default-no-store",
    isPrefetchRequest: false,
    buildId: "vendor-sync-matrix-int",
    reactLoadableManifest: {},
    assetPrefix: "",
    afterContext: undefined,
    dynamicShouldError: false,
    pendingRevalidates: {},
    pendingRevalidateWrites: [],
    resolveDynamicUsageError: undefined,
  } as unknown as WorkStore
}

function buildRequestStore(cookieHeader: string): RequestStore {
  const rawHeaders = new Headers({
    host: "localhost:3000",
    origin: "http://localhost:3000",
    "x-forwarded-for": "127.0.0.1",
  })
  if (cookieHeader) {
    rawHeaders.set("cookie", cookieHeader)
  }
  const reqCookies = new RequestCookies(rawHeaders)
  return {
    type: "request",
    phase: "action",
    url: { pathname: "/admin/sync", search: "" },
    headers: HeadersAdapter.seal(rawHeaders),
    cookies: RequestCookiesAdapter.seal(reqCookies),
    mutableCookies: MutableRequestCookiesAdapter.wrap(reqCookies, () => {}),
    userspaceMutableCookies: MutableRequestCookiesAdapter.wrap(
      reqCookies,
      () => {}
    ),
    draftMode: {
      isEnabled: false,
      enable: () => {},
      disable: () => {},
    },
    renderResumeDataCache: null,
    isHmrRefresh: false,
    serverComponentsHmrCache: undefined,
    implicitTags: { tags: [], exp: 0 },
  } as unknown as RequestStore
}

async function runWithSessionCookie<T>(
  cookieHeader: string,
  fn: () => Promise<T>
): Promise<T> {
  return workAsyncStorage.run(buildWorkStore(), () =>
    workUnitAsyncStorage.run(buildRequestStore(cookieHeader), fn)
  )
}

async function signInAndExtractCookie(
  email: string,
  password: string
): Promise<string> {
  const req = new NextRequest("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 200) + 10}`,
    },
    body: JSON.stringify({ email, password }),
  })
  const res = await authPostHandler(req)
  expect(res.status).toBe(200)
  return res.headers
    .getSetCookie()
    .map((raw) => raw.split(";")[0]?.trim() ?? "")
    .filter(Boolean)
    .join("; ")
}

describe("Spec 0032 Integration: Flight-Matrix Bulk Sync, On-Demand Options, Curation & Hotel Catalog", () => {
  const runSuffix = crypto.randomBytes(4).toString("hex")
  let staffCookie = ""
  let superAdminCookie = ""
  const createdUserIds: string[] = []
  const createdCityIds: string[] = []
  const createdSyncRefs: string[] = []
  const createdOptionIds: string[] = []
  const createdFlightGroupIds: string[] = []
  const createdHotelNames: string[] = []

  beforeAll(async () => {
    assertAuditSafeEnvironment()

    const staffEmail = `vmatrix-staff-${runSuffix}@alramlahtravels.com`
    const superEmail = `vmatrix-super-${runSuffix}@alramlahtravels.com`
    const pass = `VMatrixPass!${runSuffix}9`

    const staff = await provisionStaffAccountInternal({
      name: "Matrix Staff",
      email: staffEmail,
      password: pass,
      role: "staff",
      mustChangePassword: false,
    })
    createdUserIds.push(staff.id)
    staffCookie = await signInAndExtractCookie(staffEmail, pass)

    const superAdmin = await provisionStaffAccountInternal({
      name: "Matrix Super Admin",
      email: superEmail,
      password: pass,
      role: "super_admin",
      mustChangePassword: false,
    })
    createdUserIds.push(superAdmin.id)
    superAdminCookie = await signInAndExtractCookie(superEmail, pass)

    const lhe = await db.query.departureCities.findFirst({
      where: eq(schema.departureCities.airportCode, "LHE"),
    })
    if (!lhe) {
      const [inserted] = await db
        .insert(schema.departureCities)
        .values({
          cityName: "Lahore",
          airportCode: "LHE",
          airportName: "Allama Iqbal International Airport",
          isActive: true,
        })
        .returning()
      createdCityIds.push(inserted!.id)
    }
  })

  afterAll(async () => {
    if (createdOptionIds.length > 0) {
      const optRows = await db
        .select({ flightGroupId: schema.umrahPackageOptions.flightGroupId })
        .from(schema.umrahPackageOptions)
        .where(inArray(schema.umrahPackageOptions.id, createdOptionIds))
      for (const row of optRows) {
        if (!createdFlightGroupIds.includes(row.flightGroupId)) {
          createdFlightGroupIds.push(row.flightGroupId)
        }
      }
      await db
        .delete(schema.umrahPackageOptions)
        .where(inArray(schema.umrahPackageOptions.id, createdOptionIds))
    }
    if (createdFlightGroupIds.length > 0) {
      await db
        .delete(schema.umrahFlightGroups)
        .where(inArray(schema.umrahFlightGroups.id, createdFlightGroupIds))
    }
    if (createdSyncRefs.length > 0) {
      for (let i = 0; i < createdSyncRefs.length; i += 200) {
        const batch = createdSyncRefs.slice(i, i + 200)
        await db
          .delete(schema.vendorSyncItems)
          .where(inArray(schema.vendorSyncItems.vendorExternalRef, batch))
      }
    }
    if (createdHotelNames.length > 0) {
      await db
        .delete(schema.hotels)
        .where(inArray(schema.hotels.name, createdHotelNames))
    }
    if (createdCityIds.length > 0) {
      await db
        .delete(schema.departureCities)
        .where(inArray(schema.departureCities.id, createdCityIds))
    }
    if (createdUserIds.length > 0) {
      await db
        .delete(schema.session)
        .where(inArray(schema.session.userId, createdUserIds))
      await db
        .delete(schema.account)
        .where(inArray(schema.account.userId, createdUserIds))
      await db
        .delete(schema.user)
        .where(inArray(schema.user.id, createdUserIds))
    }
  })

  it("ingests Flight-Matrix hotelOptions[], 220+ chunked tickets, seeds missing calculatorCatalog hotels, serves on-demand options, curates selectedOptionRefs, and auto-updates on re-sync", async () => {
    const matrixRef = `saer-matrix-${runSuffix}`
    const flightGroupKey = `SV-739-LHE-${runSuffix}`
    createdSyncRefs.push(matrixRef)

    const hotelOptions = Array.from({ length: 60 }, (_, idx) => {
      const n = idx + 1
      const makkahHotelName = `Matrix Makkah ${runSuffix} ${n}`
      const madinahHotelName = `Matrix Madinah ${runSuffix} ${n}`
      createdHotelNames.push(makkahHotelName, madinahHotelName)
      return {
        optionRef: `${matrixRef}-opt-${String(n).padStart(2, "0")}`,
        title: `14D Matrix ${runSuffix} Option ${n}`,
        makkahNights: 7,
        madinahNights: 6,
        makkahHotel: {
          name: makkahHotelName,
          stars: 4,
          distanceMeters: 200 + n * 10,
          isShuttle: false,
          road: "Ibrahim Al Khalil",
        },
        madinahHotel: {
          name: madinahHotelName,
          stars: 4,
          distanceMeters: 150,
          isShuttle: false,
          road: "Markazia",
        },
        trueNetPkr: {
          // Option 1 keeps sharing null to verify CONST-DOM-03 On Request integrity
          sharing: n === 1 ? null : 210_000 + n * 1000,
          quint: 225_000 + n * 1000,
          quad: 240_000 + n * 1000,
          triple: 265_000 + n * 1000,
          double: 300_000 + n * 1000,
          childWithoutBed: 120_000,
          infant: 65_000,
        },
      }
    })

    const bulkTickets = Array.from({ length: 220 }, (_, idx) => {
      const ref = `saer-tkt-${runSuffix}-${String(idx + 1).padStart(3, "0")}`
      createdSyncRefs.push(ref)
      return {
        vendorExternalRef: ref,
        upstreamSource: null,
        category: "umrah" as const,
        isRoundTrip: true,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED-LHE",
        airlineName: "Saudia",
        airlineIataCode: "SV",
        outboundFlightNumber: "SV-739",
        outboundDate: "2027-02-15",
        outboundTime: "04:15",
        returnFlightNumber: "SV-738",
        returnDate: "2027-02-28",
        returnTime: "15:20",
        baggage: "30 Kg",
        mealIncluded: true,
        seatsAvailable: 18,
        trueNetPkr: {
          adult: 160_000 + idx * 10,
          child: 140_000,
          infant: 45_000,
        },
      }
    })

    const newHotelName = `VMatrix Shuttle Hotel ${runSuffix}`
    createdHotelNames.push(newHotelName)

    const initialPayload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "saer",
      exportedAtIso: "2026-11-28T11:00:00Z",
      packages: [
        {
          vendorExternalRef: matrixRef,
          flightGroupKey,
          upstreamSource: null,
          packageMode: "with_flight",
          title: `14D Matrix ${runSuffix}`,
          durationDays: 14,
          makkahNights: 7,
          madinahNights: 6,
          gatewayCode: "LHE",
          arrivalAirportCode: "JED",
          returnAirportCode: "MED",
          sectorSummary: "LHE-JED / MED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "SV",
          outboundFlight: {
            flightNumber: "SV-739",
            departureDate: "2027-02-15",
            departureTime: "04:15",
            arrivalTime: "08:05",
            baggage: "30 Kg",
            mealIncluded: true,
            isDirect: true,
          },
          returnFlight: {
            flightNumber: "SV-738",
            departureDate: "2027-02-28",
            departureTime: "15:20",
            arrivalTime: "22:10",
            baggage: "30 Kg",
          },
          seatsAvailable: 28,
          makkahHotel: hotelOptions[0]!.makkahHotel,
          madinahHotel: hotelOptions[0]!.madinahHotel,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: hotelOptions[0]!.trueNetPkr,
          hotelOptions,
        },
      ],
      tickets: bulkTickets,
      calculatorCatalog: {
        hotels: [
          {
            vendorHotelRef: `h-${runSuffix}`,
            name: newHotelName,
            city: "makkah",
            stars: null,
            distanceMeters: null,
            isShuttle: true,
            road: "Kudai Shuttle Road",
            sharingNetNightlyPkr: null,
            privateRoomNetNightlyPkr: null,
          },
          // Duplicate in same batch should be deduplicated cleanly
          {
            vendorHotelRef: `h-${runSuffix}-dup`,
            name: newHotelName.toLowerCase(),
            city: "makkah",
            stars: 3,
            distanceMeters: 1600,
            isShuttle: true,
            road: "Kudai",
          },
        ],
      },
    }

    // 1a. Stage Flight-Matrix + 220 chunked tickets with autoPublish=false (E-001 skips live hotel/inventory writes)
    const ingest1 = await withTransaction((tx) =>
      ingestVendorSyncPayloadTx(tx, initialPayload, { autoPublish: false })
    )
    expect(ingest1.stagedPackages).toBe(1)
    expect(ingest1.stagedPackageOptions).toBe(60)
    expect(ingest1.stagedTickets).toBe(220)
    expect(ingest1.syncedHotels).toBe(0)

    // Re-syncing same stage-only batch preserves staged state with 0 hotel writes
    const ingestRepeat = await withTransaction((tx) =>
      ingestVendorSyncPayloadTx(tx, initialPayload, { autoPublish: false })
    )
    expect(ingestRepeat.syncedHotels).toBe(0)
    expect(ingestRepeat.stagedPackages).toBe(1)
    expect(ingestRepeat.stagedPackageOptions).toBe(60)

    // 1b. Seed & deduplicate canonical calculatorCatalog.hotels under live sync (autoPublish=true)
    const catalogOnlyPayload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "saer",
      exportedAtIso: initialPayload.exportedAtIso,
      packages: [],
      tickets: [],
      calculatorCatalog: initialPayload.calculatorCatalog,
    }
    const ingestCatalog = await withTransaction((tx) =>
      ingestVendorSyncPayloadTx(tx, catalogOnlyPayload)
    )
    expect(ingestCatalog.syncedHotels).toBe(1)

    const insertedHotel = await db.query.hotels.findFirst({
      where: and(
        eq(schema.hotels.city, "makkah"),
        eq(schema.hotels.name, newHotelName)
      ),
    })
    expect(insertedHotel).toBeDefined()
    expect(insertedHotel?.starRating).toBe(3)
    expect(insertedHotel?.distanceMeters).toBe(1600)
    expect(insertedHotel?.accessType).toBe("shuttle")
    expect(insertedHotel?.distanceLabel).toBe("1600m Shuttle")

    // Re-syncing same hotel catalog inserts 0 duplicate hotels
    const ingestCatalogRepeat = await withTransaction((tx) =>
      ingestVendorSyncPayloadTx(tx, catalogOnlyPayload)
    )
    expect(ingestCatalogRepeat.syncedHotels).toBe(0)

    const matrixRow = await db.query.vendorSyncItems.findFirst({
      where: and(
        eq(schema.vendorSyncItems.supplierId, ingest1.supplierId),
        eq(schema.vendorSyncItems.vendorExternalRef, matrixRef)
      ),
    })
    expect(matrixRow).toBeDefined()

    // 2. Verify getFlightGroupHotelOptionsAction RBAC & full matrix fetch
    const staffFetch = await runWithSessionCookie(staffCookie, () =>
      getFlightGroupHotelOptionsAction(matrixRow!.id)
    ).catch((err: unknown) => ({
      success: false as const,
      error: err instanceof Error ? err.message : String(err),
    }))
    expect(staffFetch.success).toBe(false)

    const superFetch = await runWithSessionCookie(superAdminCookie, () =>
      getFlightGroupHotelOptionsAction(matrixRow!.id)
    )
    expect(superFetch.success).toBe(true)
    if (superFetch.success) {
      expect(superFetch.hotelOptions).toHaveLength(60)
    }

    // 3. Curate primary + secondary from the single Flight-Matrix row via selectedOptionRefs
    const opt1 = hotelOptions[0]! // sharing: null (On Request), quint: 226_000
    const opt3 = hotelOptions[2]! // sharing: 213_000, quint: 228_000
    const opt10 = hotelOptions[9]!

    const curate1 = await runWithSessionCookie(superAdminCookie, () =>
      curateAndPublishStagedFlightGroupAction({
        syncItemIds: [matrixRow!.id],
        primarySyncItemId: matrixRow!.id,
        selectedOptionRefs: [opt3.optionRef, opt1.optionRef],
        primaryOptionRef: opt3.optionRef,
        title: `Curated Tier A ${runSuffix}`,
        markupMode: "fixed_pkr",
        markupValue: 20_000,
      })
    )
    expect(curate1.success).toBe(true)
    if (!curate1.success) throw new Error(curate1.error)
    createdOptionIds.push(curate1.packageId)
    createdFlightGroupIds.push(curate1.departureId)
    expect(curate1.bundledOptions).toBe(2)

    const opt1Row = await db.query.umrahPackageOptions.findFirst({
      where: eq(schema.umrahPackageOptions.id, curate1.packageId),
    })
    expect(opt1Row?.vendorExternalRef).toBe(opt3.optionRef)
    expect(opt1Row?.sharingPkr).toBe(233_000) // 213_000 + 20_000
    expect(opt1Row?.quintPkr).toBe(248_000)

    // Curate a second distinct tier from the same Flight-Matrix row without overwriting opt1Row
    const curate2 = await runWithSessionCookie(superAdminCookie, () =>
      curateAndPublishStagedFlightGroupAction({
        syncItemIds: [matrixRow!.id],
        selectedOptionRefs: [opt10.optionRef],
        primaryOptionRef: opt10.optionRef,
        title: `Curated Tier B ${runSuffix}`,
        markupMode: "fixed_pkr",
        markupValue: 25_000,
      })
    )
    expect(curate2.success).toBe(true)
    if (!curate2.success) throw new Error(curate2.error)
    expect(curate2.packageId).not.toBe(curate1.packageId)
    createdOptionIds.push(curate2.packageId)
    createdFlightGroupIds.push(curate2.departureId)

    // 4. Re-sync with updated pricing inside hotelOptions[] against the V2 mirror
    const updatedOptions = hotelOptions.map((opt) => {
      if (opt.optionRef === opt3.optionRef) {
        return {
          ...opt,
          trueNetPkr: {
            ...opt.trueNetPkr,
            sharing: 223_000,
            quint: 238_000,
          },
        }
      }
      if (opt.optionRef === opt1.optionRef) {
        return {
          ...opt,
          trueNetPkr: {
            ...opt.trueNetPkr,
            sharing: null,
            quint: 231_000,
          },
        }
      }
      return opt
    })

    const resyncPayload: AlRamlahVendorSyncPayloadV2 = {
      ...initialPayload,
      packages: [
        {
          ...initialPayload.packages[0]!,
          seatsAvailable: 4,
          hotelOptions: updatedOptions,
        },
      ],
      tickets: [],
      calculatorCatalog: undefined,
    }

    const ingestUpdated = await withTransaction((tx) =>
      ingestVendorSyncPayloadTx(tx, resyncPayload)
    )
    expect(ingestUpdated.autoUpdatedPackages).toBe(1)

    const updatedFg = await db.query.umrahFlightGroups.findFirst({
      where: eq(schema.umrahFlightGroups.id, curate1.departureId),
    })
    expect(updatedFg).toBeDefined()
  }, 60_000)
})
