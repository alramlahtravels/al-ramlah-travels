// covers: AC-1, AC-2, AC-3, AC-4
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import * as schema from "@/db/schema"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

function readWebFile(relPath: string): string {
  return fs.readFileSync(path.join(WEB_ROOT, relPath), "utf8")
}

// ---------------------------------------------------------------------------
// Hoisted Mock Controls (reset in afterEach)
// ---------------------------------------------------------------------------
interface RecordedDbWrite {
  table: unknown
  payload?: unknown
}

const mockControls = vi.hoisted(() => ({
  currentUserRole: "super_admin" as "super_admin" | "staff",
  currentUserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  findManyVendorSyncItems: [] as Array<Record<string, unknown>>,
  selectHandler: null as
    | ((
        table: unknown,
        columns: Record<string, unknown> | undefined
      ) => unknown[])
    | null,
  executeQueue: [] as Array<{ rows: Array<Record<string, unknown>> }>,
  queriedTables: [] as unknown[],
  inserts: [] as RecordedDbWrite[],
  updates: [] as RecordedDbWrite[],
  deletes: [] as RecordedDbWrite[],
  executedSqlCalls: [] as unknown[],
  auditLogCalls: [] as Array<Record<string, unknown>>,
  deleteR2Calls: [] as string[][],
  optimizePosterCalls: [] as Array<{ keyPrefix: string; size: number }>,
  triggerCalls: [] as Array<{ taskId: string; payload: unknown }>,
}))

vi.mock("next/navigation", () => ({
  redirect: vi.fn((target: string) => {
    const err = new Error(`NEXT_REDIRECT:${target}`) as Error & {
      digest?: string
    }
    err.digest = `NEXT_REDIRECT;replace;${target};307;`
    throw err
  }),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/admin/desk",
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.77" }),
  cookies: async () => ({
    getAll: () => [],
    get: () => undefined,
    set: vi.fn(),
  }),
}))

vi.mock("next/cache", async () => {
  const actual =
    await vi.importActual<typeof import("next/cache")>("next/cache")
  return {
    ...actual,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
  }
})

vi.mock("@/lib/rate-limit", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit")
  return {
    ...actual,
    enforceRateLimit: vi.fn(
      async (
        _ns: string,
        _id: string,
        opts: { max: number; windowSec: number }
      ) => ({
        allowed: true,
        remaining: Math.max(0, opts.max - 1),
        retryAfterSec: 0,
        resetAtEpochMs: Date.now() + opts.windowSec * 1000,
      })
    ),
  }
})

vi.mock("@/lib/auth-guard", () => ({
  requireAdmin: vi.fn(async () => ({
    user: {
      id: mockControls.currentUserId,
      name:
        mockControls.currentUserRole === "super_admin"
          ? "Mock Super Admin"
          : "Mock Desk Staff",
      email:
        mockControls.currentUserRole === "super_admin"
          ? "super@alramlahtravels.com"
          : "staff@alramlahtravels.com",
      role: mockControls.currentUserRole,
      mustChangePassword: false,
      isActive: true,
    },
  })),
  requireSuperAdmin: vi.fn(async () => {
    if (mockControls.currentUserRole !== "super_admin") {
      throw new Error(
        "Forbidden: Super Administrator privileges are required for this action."
      )
    }
    return {
      user: {
        id: mockControls.currentUserId,
        name: "Mock Super Admin",
        email: "super@alramlahtravels.com",
        role: "super_admin",
        mustChangePassword: false,
        isActive: true,
      },
    }
  }),
}))

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    mockControls.auditLogCalls.push(entry)
  }),
}))

vi.mock("@/lib/storage/r2", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/storage/r2")>("@/lib/storage/r2")
  return {
    ...actual,
    deleteR2Objects: vi.fn(async (keys: string[]) => {
      mockControls.deleteR2Calls.push(keys)
      return {
        deleted: [...keys],
        errors: [] as Array<{ key: string; message: string }>,
      }
    }),
    optimizePosterForSocialToR2: vi.fn(
      async (buffer: Buffer, keyPrefix: string) => {
        mockControls.optimizePosterCalls.push({
          keyPrefix,
          size: buffer.length,
        })
        return {
          socialJpegUrl: `https://pub-audit.r2.dev/${keyPrefix}_social.jpg`,
          storageKey: `${keyPrefix}_social.jpg`,
        }
      }
    ),
  }
})

vi.mock("@/lib/storage/upload-security", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/storage/upload-security")>(
      "@/lib/storage/upload-security"
    )
  return {
    ...actual,
    verifyManagedR2AssetIntegrity: vi.fn(async () => ({ ok: true as const })),
  }
})

vi.mock("@/trigger/dispatch", async () => {
  const actual =
    await vi.importActual<typeof import("@/trigger/dispatch")>(
      "@/trigger/dispatch"
    )
  return {
    ...actual,
    cancelTriggerRunIfActive: vi.fn(async () => ({ cancelled: true })),
    triggerByIdBackgroundOrInline: vi.fn(
      async (taskId: string, payload: unknown) => {
        mockControls.triggerCalls.push({ taskId, payload })
        return { id: `run_mock_${mockControls.triggerCalls.length}` }
      }
    ),
  }
})

vi.mock("@/lib/social/publish-executor", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/social/publish-executor")>(
      "@/lib/social/publish-executor"
    )
  return {
    ...actual,
    buildTargetSocialPostPayload: vi.fn(
      (
        post: Parameters<typeof actual.buildTargetSocialPostPayload>[0],
        provider: Parameters<typeof actual.buildTargetSocialPostPayload>[1]
      ) => actual.buildTargetSocialPostPayload(post, provider)
    ),
    dispatchPostToIntegration: vi.fn(
      async (params: Parameters<typeof actual.dispatchPostToIntegration>[0]) =>
        actual.dispatchPostToIntegration(params)
    ),
    tryPublishFirstCommentForTarget: vi.fn(
      async (
        params: Parameters<typeof actual.tryPublishFirstCommentForTarget>[0]
      ) => actual.tryPublishFirstCommentForTarget(params)
    ),
  }
})

vi.mock("@/db", async () => {
  const createSelectChain = (
    table: unknown,
    columns: Record<string, unknown> | undefined
  ) => {
    mockControls.queriedTables.push(table)
    const resolveRows = (): unknown[] => {
      if (mockControls.selectHandler) {
        return mockControls.selectHandler(table, columns)
      }
      return []
    }

    const chain = {
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      offset: () => chain,
      for: () => chain,
      then: <TResult1 = unknown[], TResult2 = never>(
        onfulfilled?:
          | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?:
          | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
          | null
      ) => Promise.resolve(resolveRows()).then(onfulfilled, onrejected),
    }
    return chain
  }

  const txClient = {
    query: {
      vendorSyncItems: {
        findMany: vi.fn(async () => mockControls.findManyVendorSyncItems),
      },
      applications: {
        findFirst: vi.fn(async () => null),
      },
    },
    select: (cols?: Record<string, unknown>) => ({
      from: (table: unknown) => createSelectChain(table, cols),
    }),
    insert: (table: unknown) => ({
      values: (payload: unknown) => {
        mockControls.inserts.push({ table, payload })
        const items = Array.isArray(payload) ? payload : [payload]
        const insertedRows = items.map((item, idx) => ({
          id: `99999999-9999-4999-8999-99999999999${idx}`,
          ...(typeof item === "object" && item !== null ? item : {}),
        }))
        const chain = {
          returning: async () => insertedRows,
          onConflictDoNothing: () => chain,
          onConflictDoUpdate: () => chain,
          then: <TResult1 = unknown[], TResult2 = never>(
            onfulfilled?:
              | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
              | null,
            onrejected?:
              | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
              | null
          ) => Promise.resolve(insertedRows).then(onfulfilled, onrejected),
        }
        return chain
      },
    }),
    update: (table: unknown) => ({
      set: (payload: unknown) => {
        mockControls.updates.push({ table, payload })
        const updatedRow = {
          id: "88888888-8888-4888-8888-888888888888",
          slug: "mock-updated-slug",
          scheduledFor: new Date("2026-12-06T10:00:00.000Z"),
          retryCount: 1,
          ...(typeof payload === "object" && payload !== null ? payload : {}),
        }
        const whereResult = {
          returning: async () => [updatedRow],
          then: <TResult1 = unknown[], TResult2 = never>(
            onfulfilled?:
              | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
              | null,
            onrejected?:
              | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
              | null
          ) => Promise.resolve([updatedRow]).then(onfulfilled, onrejected),
        }
        return {
          where: () => whereResult,
        }
      },
    }),
    delete: (table: unknown) => ({
      where: async () => {
        mockControls.deletes.push({ table })
        return []
      },
    }),
    execute: vi.fn(async (sqlQuery: unknown) => {
      mockControls.executedSqlCalls.push(sqlQuery)
      return mockControls.executeQueue.shift() ?? { rows: [] }
    }),
  }

  const dbMock = {
    ...txClient,
    transaction: async <T,>(
      fn: (tx: typeof txClient) => Promise<T>
    ): Promise<T> => fn(txClient),
  }

  return {
    db: dbMock,
    activeDbDriver: "node-postgres",
    withTransaction: async <T,>(
      fn: (tx: typeof txClient) => Promise<T>
    ): Promise<T> => fn(txClient),
    closeDatabasePool: async () => {},
  }
})

// ---------------------------------------------------------------------------
// Real Modules Under Test
// ---------------------------------------------------------------------------
import { convertContactMessageToApplicationAction } from "@/app/actions/cms"
import { convertCommandLookupToApplicationAction } from "@/app/actions/command-lookup"
import {
  getStudioPackageMultiHotelOptionsAction,
  upsertGroupPackage,
} from "@/app/actions/groups"
import {
  saveDirectBookingPricingAction,
  sendBookingSummaryEmailAction,
  updateApplicationStatus,
} from "@/app/actions/quotes"
import { createScheduledSocialPostAction } from "@/app/actions/social-scheduler"
import {
  curateAndPublishStagedFlightGroupAction,
  updateSupplierMarkupAndRecalculateAction,
} from "@/app/actions/vendor-sync"
import MessagesRedirectPage from "@/app/admin/(dashboard)/messages/page"
import {
  MessagesClient,
  type ContactMessageData,
} from "@/components/admin/catalog/messages-client"
import { VisaClient } from "@/components/admin/catalog/visa-client"
import { buildExecutiveSmartInsights } from "@/components/admin/dashboard/overview-metrics"
import { DeskHubClient } from "@/components/admin/hubs/desk-hub-client"
import { CommandPalette } from "@/components/layout/command-palette"
import type { TransactionClient } from "@/db"
import * as mailer from "@/lib/security/mailer"
import { syncAllPublishedPostsAnalytics } from "@/lib/social/analytics"
import { encryptToken } from "@/lib/social/crypto"
import * as publishExecutor from "@/lib/social/publish-executor"
import { gmbProvider, SocialProviderError } from "@/lib/social/providers/gmb"
import {
  getYouTubeDailyQuotaUsage,
  resetYouTubeQuotaTrackerForTests,
  youtubeProvider,
} from "@/lib/social/providers/youtube"
import { executeClaimedScheduledPostPublish } from "@/lib/trigger/publish-scheduled-post"
import {
  computeSyncedTotalSeats,
  computeVendorInfantRetailPricePkr,
  ingestVendorSyncPayloadTx,
  resolveCommissionDeductionPkr,
  resolveUpskyCommissionDeductionPkr,
} from "@/lib/domain/vendor-sync"
import {
  publishSocialPostTask,
  runPublishSocialPostExecution,
  runSweepDueSocialPosts,
} from "@/trigger/publish-social-post.task"
import {
  runPiiAndMediaRetentionPurge,
  runSlaOverdueQuoteMonitor,
} from "@/trigger/schedules.task"

afterEach(() => {
  mockControls.currentUserRole = "super_admin"
  mockControls.findManyVendorSyncItems = []
  mockControls.selectHandler = null
  mockControls.executeQueue = []
  mockControls.queriedTables = []
  mockControls.inserts = []
  mockControls.updates = []
  mockControls.deletes = []
  mockControls.executedSqlCalls = []
  mockControls.auditLogCalls = []
  mockControls.deleteR2Calls = []
  mockControls.optimizePosterCalls = []
  mockControls.triggerCalls = []
  mailer.setMailTransportForTests(null)
  mailer.clearSentMailOutboxForTests()
  resetYouTubeQuotaTrackerForTests()
  delete process.env.GBP_API_APPROVED
  delete process.env.EMAIL_FROM
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

// ---------------------------------------------------------------------------
// AC-1: Migration 0010, Studio multiHotelOptions, Vendor Sync Delta Seats & Markups
// ---------------------------------------------------------------------------
describe("Spec 0036 AC-1: Migration 0010, Studio multiHotelOptions & Vendor Sync Delta Seats", () => {
  it("verifies Migration 0010 DDL, journal idx 10, and Drizzle schema columns", () => {
    const sqlPath = path.join(
      WEB_ROOT,
      "drizzle/0010_studio_curation_vendor_seats_and_social_locks.sql"
    )
    expect(fs.existsSync(sqlPath)).toBe(true)

    const ddl = fs.readFileSync(sqlPath, "utf8")
    expect(ddl).toContain("--> statement-breakpoint")
    expect(ddl).toContain('ADD COLUMN IF NOT EXISTS "has_custom_markup"')
    expect(ddl).toContain('ADD COLUMN IF NOT EXISTS "is_curated_in_studio"')
    expect(ddl).toContain('ADD COLUMN IF NOT EXISTS "vendor_reported_seats"')
    expect(ddl).toContain('ADD COLUMN IF NOT EXISTS "claimed_at"')
    expect(ddl).toContain('ADD COLUMN IF NOT EXISTS "retry_count"')
    expect(ddl).toContain("chk_group_departures_seats_and_dates")
    expect(ddl).toContain("chk_group_tickets_seats_and_prices")
    expect(ddl).toContain("chk_scheduled_posts_non_negative_retry_count")

    const journal = JSON.parse(
      readWebFile("drizzle/meta/_journal.json")
    ) as {
      entries: Array<{ idx: number; tag: string; breakpoints: boolean }>
    }
    const entry10 = journal.entries.find((e) => e.idx === 10)
    expect(entry10).toBeDefined()
    expect(entry10?.tag).toBe(
      "0010_studio_curation_vendor_seats_and_social_locks"
    )
    expect(entry10?.breakpoints).toBe(true)

    expect("hasCustomMarkup" in schema.groupPackages).toBe(true)
    expect("isCuratedInStudio" in schema.groupPackages).toBe(true)
    expect("vendorReportedSeats" in schema.groupDepartures).toBe(true)
    expect("vendorReportedSeats" in schema.groupTickets).toBe(true)
    expect("hasCustomMarkup" in schema.groupTickets).toBe(true)
    expect("claimedAt" in schema.scheduledPosts).toBe(true)
    expect("retryCount" in schema.scheduledPosts).toBe(true)
  })

  it("redacts net*Pkr & vendorExternalRef in getStudioPackageMultiHotelOptionsAction for staff while returning them for super_admin", async () => {
    const pkgId = "11111111-1111-4111-8111-111111111111"
    const optionsFixture = [
      {
        pkgCode: "ART-OPT-2",
        label: "Swissotel Makkah / Anwar Al Madinah",
        makkahHotelName: "Swissotel Makkah",
        makkahDistance: "50m",
        madinahHotelName: "Anwar Al Madinah",
        madinahDistance: "100m",
        sharingPricePkr: 265_000,
        quintPricePkr: 280_000,
        quadPricePkr: 295_000,
        triplePricePkr: 320_000,
        doublePricePkr: 360_000,
        vendorExternalRef: "saer-opt-88",
        netSharingPkr: 245_000,
        netQuintPkr: 260_000,
        netQuadPkr: 275_000,
        netTriplePkr: 300_000,
        netDoublePkr: 340_000,
      },
    ]

    mockControls.selectHandler = () => [
      { id: pkgId, multiHotelOptions: optionsFixture },
    ]

    mockControls.currentUserRole = "staff"
    const staffRes = await getStudioPackageMultiHotelOptionsAction(pkgId)
    expect(staffRes.success).toBe(true)
    if (staffRes.success) {
      expect(staffRes.multiHotelOptions).toHaveLength(1)
      expect(staffRes.multiHotelOptions[0]?.sharingPricePkr).toBe(265_000)
      expect(staffRes.multiHotelOptions[0]?.vendorExternalRef).toBeUndefined()
      expect(staffRes.multiHotelOptions[0]?.netSharingPkr).toBeNull()
      expect(staffRes.multiHotelOptions[0]?.netQuintPkr).toBeNull()
      expect(staffRes.multiHotelOptions[0]?.netQuadPkr).toBeNull()
      expect(staffRes.multiHotelOptions[0]?.netTriplePkr).toBeNull()
      expect(staffRes.multiHotelOptions[0]?.netDoublePkr).toBeNull()
    }

    mockControls.currentUserRole = "super_admin"
    const superRes = await getStudioPackageMultiHotelOptionsAction(pkgId)
    expect(superRes.success).toBe(true)
    if (superRes.success) {
      expect(superRes.multiHotelOptions[0]?.vendorExternalRef).toBe(
        "saer-opt-88"
      )
      expect(superRes.multiHotelOptions[0]?.netSharingPkr).toBe(245_000)
      expect(superRes.multiHotelOptions[0]?.netDoublePkr).toBe(340_000)
    }

    const studioPageSrc = readWebFile("app/admin/(dashboard)/studio/page.tsx")
    const builderSheetSrc = readWebFile(
      "components/admin/studio/package-builder-sheet.tsx"
    )
    expect(studioPageSrc).toContain("multiHotelOptions: false")
    expect(studioPageSrc).toContain("multiOptionsDbCount")
    expect(builderSheetSrc).toContain("getStudioPackageMultiHotelOptionsAction")
  })

  it("preserves existing multiHotelOptions when upsertGroupPackage submits [] without clearMultiHotelOptions:true and stamps curation/custom markup flags", async () => {
    const pkgId = "22222222-2222-4222-8222-222222222222"
    const existingMulti = [
      {
        pkgCode: "ART-OPT-2",
        label: "Existing Hotel Tier",
        makkahHotelName: "Makkah Tower",
        makkahDistance: "100m",
        madinahHotelName: "Madinah Oberoi",
        madinahDistance: "80m",
        sharingPricePkr: 240_000,
        quintPricePkr: 255_000,
        quadPricePkr: 270_000,
        triplePricePkr: 295_000,
        doublePricePkr: 335_000,
        vendorExternalRef: "saer-opt-preserve",
        netSharingPkr: 220_000,
        netQuintPkr: 235_000,
        netQuadPkr: 250_000,
        netTriplePkr: 275_000,
        netDoublePkr: 315_000,
      },
    ]

    mockControls.selectHandler = () => [
      {
        id: pkgId,
        slug: "curated-december-group",
        makkahHotelNameSnapshot: "Voco Makkah",
        makkahDistanceMeters: 800,
        makkahStars: 4,
        makkahIsShuttle: true,
        madinahHotelNameSnapshot: "Emaar Royal",
        madinahDistanceMeters: 250,
        madinahStars: 4,
        madinahIsShuttle: false,
        multiHotelOptions: existingMulti,
      },
    ]

    const basePayload = {
      id: pkgId,
      title: "Curated December 14D Group",
      slug: "curated-december-group",
      tier: "silver" as const,
      packageMode: "with_flight" as const,
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 6,
      quadPricePkr: 270_000,
      triplePricePkr: 295_000,
      doublePricePkr: 335_000,
      sharingPricePkr: 240_000,
      quintPricePkr: 255_000,
      childWithoutBedPricePkr: 210_000,
      infantPricePkr: 70_000,
      markupMode: "fixed_pkr" as const,
      markupValue: 25_000,
      multiHotelOptions: [],
      highlights: ["Direct Flights"],
      isFeatured: true,
      isActive: true,
      sortOrder: 1,
    }

    const preserveRes = await upsertGroupPackage(basePayload)
    expect(preserveRes.success).toBe(true)

    const pkgUpdate1 = mockControls.updates.find(
      (u) => u.table === schema.groupPackages
    )?.payload as Record<string, unknown> | undefined
    expect(pkgUpdate1).toBeDefined()
    expect(pkgUpdate1?.multiHotelOptions).toEqual(existingMulti)
    expect(pkgUpdate1?.isCuratedInStudio).toBe(true)
    expect(pkgUpdate1?.hasCustomMarkup).toBe(true)

    mockControls.updates = []
    const clearRes = await upsertGroupPackage({
      ...basePayload,
      clearMultiHotelOptions: true,
    })
    expect(clearRes.success).toBe(true)
    const pkgUpdate2 = mockControls.updates.find(
      (u) => u.table === schema.groupPackages
    )?.payload as Record<string, unknown> | undefined
    expect(pkgUpdate2?.multiHotelOptions).toEqual([])
  })

  it("computes delta vendor seats accurately across new, local-booking, upstream-drop, sold-out, and legacy-bootstrap cases", () => {
    expect(computeSyncedTotalSeats({ nextVendorSeatsAvailable: 25 })).toEqual({
      totalSeats: 25,
      vendorReportedSeats: 25,
      soldOutByVendor: false,
    })

    // Local booking approved (booked=5): vendor still reports 25 -> totalSeats stays 25 (zero +5 inflation!)
    expect(
      computeSyncedTotalSeats({
        existingTotalSeats: 25,
        bookedSeats: 5,
        previousVendorReportedSeats: 25,
        nextVendorSeatsAvailable: 25,
      })
    ).toEqual({
      totalSeats: 25,
      vendorReportedSeats: 25,
      soldOutByVendor: false,
    })

    // Upstream vendor drops 25 -> 18 with 5 booked: totalSeats = booked + vendorSeats = 23 (zero double-subtraction, E-003)
    expect(
      computeSyncedTotalSeats({
        existingTotalSeats: 25,
        bookedSeats: 5,
        previousVendorReportedSeats: 25,
        nextVendorSeatsAvailable: 18,
      })
    ).toEqual({
      totalSeats: 23,
      vendorReportedSeats: 18,
      soldOutByVendor: false,
    })

    // Zero +1 phantom seat bounce across >0 -> 0 -> >0 sold-out transitions (E-003)
    expect(
      computeSyncedTotalSeats({
        existingTotalSeats: 1,
        bookedSeats: 0,
        previousVendorReportedSeats: 0,
        nextVendorSeatsAvailable: 10,
      })
    ).toEqual({
      totalSeats: 10,
      vendorReportedSeats: 10,
      soldOutByVendor: false,
    })
    expect(
      computeSyncedTotalSeats({
        existingTotalSeats: 2,
        bookedSeats: 2,
        previousVendorReportedSeats: 0,
        nextVendorSeatsAvailable: 10,
      })
    ).toEqual({
      totalSeats: 12,
      vendorReportedSeats: 10,
      soldOutByVendor: false,
    })

    // Upstream vendor sold out (25 -> 0) with 5 booked: totalSeats clamps to bookedSeats=5 & soldOutByVendor=true
    expect(
      computeSyncedTotalSeats({
        existingTotalSeats: 25,
        bookedSeats: 5,
        previousVendorReportedSeats: 25,
        nextVendorSeatsAvailable: 0,
      })
    ).toEqual({
      totalSeats: 5,
      vendorReportedSeats: 0,
      soldOutByVendor: true,
    })

    // Legacy bootstrap (previousVendorReportedSeats: null): preserves totalSeats=20 and seeds vendorReportedSeats=16
    expect(
      computeSyncedTotalSeats({
        previousVendorReportedSeats: null,
        existingTotalSeats: 20,
        bookedSeats: 4,
        nextVendorSeatsAvailable: 16,
      })
    ).toEqual({
      totalSeats: 20,
      vendorReportedSeats: 16,
      soldOutByVendor: false,
    })
  })

  it("honors dynamic UpSky commission deduction, preserves land_only isActive & curated overrides, protects custom markups, and updates matrix auto-packages in place", async () => {
    expect(
      resolveUpskyCommissionDeductionPkr({ commissionDeductionPkr: 17_500 })
    ).toBe(17_500)
    expect(resolveUpskyCommissionDeductionPkr(undefined)).toBe(22_000)
    expect(
      resolveCommissionDeductionPkr({ commissionDeductionPkr: 0 }, "jinnah")
    ).toBe(0)
    expect(
      resolveCommissionDeductionPkr({ commissionDeductionPkr: 15_000 }, "jinnah")
    ).toBe(15_000)

    // 1. Ingest land_only existing inactive package + curated in-studio package
    const supplierRow = {
      id: "sup-saer-d1",
      name: "Saer.pk Travels",
      slug: "saer",
      codePrefix: "SAE",
      vendorAdapter: "saer_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      contactPerson: null,
      whatsappNumber: null,
      phone: null,
      notes: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    const landOnlyPkg = {
      id: "gp-land-inactive",
      supplierId: supplierRow.id,
      vendorExternalRef: "saer-land-1",
      packageMode: "land_only" as const,
      slug: "art-land-only-inactive-01",
      title: "Land Only Hidden",
      tier: "economy" as const,
      isActive: false,
      isCuratedInStudio: false,
      markupMode: "fixed_pkr" as const,
      markupValue: 20_000,
      multiHotelOptions: [],
    }
    const curatedPkg = {
      id: "gp-curated-override",
      supplierId: supplierRow.id,
      vendorExternalRef: "saer-curated-1",
      packageMode: "with_flight" as const,
      slug: "curated-golden-package",
      title: "Al Ramlah Signature Curated Package",
      tier: "gold" as const,
      isActive: true,
      isCuratedInStudio: true,
      markupMode: "fixed_pkr" as const,
      markupValue: 35_000,
      multiHotelOptions: [],
    }

    const pkgUpdatesFromSync: Array<{ id: string; set: Record<string, unknown> }> =
      []
    const fakeSyncTx = {
      execute: async () => ({ rows: [] }),
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.suppliers
              ? [supplierRow]
              : table === schema.groupPackages
                ? [landOnlyPkg, curatedPkg]
                : []
          const chain = {
            where: () => chain,
            orderBy: () => chain,
            for: () => chain,
            limit: async () => rows.slice(0, 1),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
          return chain
        },
      }),
      insert: () => ({
        values: () => ({
          onConflictDoUpdate: async () => [],
          onConflictDoNothing: async () => [],
          returning: async () => [supplierRow],
          then: (resolve: (val: unknown[]) => void) => resolve([]),
        }),
      }),
      update: (table: unknown) => ({
        set: (values: Record<string, unknown>) => ({
          where: async () => {
            if (table === schema.groupPackages) {
              pkgUpdatesFromSync.push({
                id: String(values.vendorExternalRef ?? ""),
                set: values,
              })
            }
            return []
          },
        }),
      }),
    }

    await ingestVendorSyncPayloadTx(fakeSyncTx as unknown as TransactionClient, {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "saer",
      exportedAtIso: "2026-12-04T10:00:00Z",
      packages: [
        {
          vendorExternalRef: "saer-land-1",
          title: "Land Only Updated Feed",
          packageMode: "land_only",
          nightsTotal: 14,
          makkahNights: 7,
          madinahNights: 7,
          gatewayCode: "JED",
          sectorSummary: "JED-MAK-MED",
          airlineName: "Land Only",
          airlineIataCode: "LO",
          makkahHotel: {
            name: "Voco Makkah",
            distanceMeters: 900,
            stars: 4,
            isShuttle: true,
          },
          madinahHotel: {
            name: "Emaar Taibah",
            distanceMeters: 400,
            stars: 4,
            isShuttle: false,
          },
          seatsAvailable: 10,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: false,
          trueNetPkr: {
            sharing: 120_000,
            quint: 130_000,
            quad: 140_000,
            triple: 155_000,
            double: 180_000,
          },
          notes: [],
        },
        {
          vendorExternalRef: "saer-curated-1",
          title: "Vendor Raw Curated Title",
          packageMode: "with_flight",
          nightsTotal: 14,
          makkahNights: 7,
          madinahNights: 7,
          gatewayCode: "LHE",
          sectorSummary: "LHE-JED-LHE",
          airlineName: "Saudi Airlines",
          airlineIataCode: "SV",
          outboundFlight: {
            flightNumber: "SV-739",
            departureDate: "2027-02-20", // Spec 0063 AC-3: keep fixture in future PKT window
            origin: "LHE",
            destination: "JED",
          },
          makkahHotel: {
            name: "Swissotel Makkah",
            distanceMeters: 50,
            stars: 5,
            isShuttle: false,
          },
          madinahHotel: {
            name: "Anwar Al Madinah",
            distanceMeters: 100,
            stars: 5,
            isShuttle: false,
          },
          seatsAvailable: 15,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: {
            sharing: 240_000,
            quint: 255_000,
            quad: 270_000,
            triple: 295_000,
            double: 335_000,
          },
          notes: [],
        },
      ],
      tickets: [],
    })

    const landUpdate = pkgUpdatesFromSync.find(
      (u) => u.set.slug === "art-land-only-inactive-01"
    )
    expect(landUpdate).toBeDefined()
    expect(landUpdate?.set.isActive).toBe(false)

    const curatedUpdate = pkgUpdatesFromSync.find(
      (u) => u.set.sharingPricePkr === 275_000
    )
    expect(curatedUpdate).toBeDefined()
    expect(curatedUpdate?.set.title).toBeUndefined()
    expect(curatedUpdate?.set.tier).toBeUndefined()
    expect(curatedUpdate?.set.isActive).toBeUndefined()

    // 2. updateSupplierMarkupAndRecalculateAction skips hasCustomMarkup unless overwriteCustomMarkups=true
    const supplierId = "33333333-3333-4333-8333-333333333333"
    mockControls.selectHandler = (table) => {
      if (table === schema.suppliers) {
        return [
          {
            id: supplierId,
            umrahMarkupMode: "fixed_pkr",
            umrahMarkupValue: 20_000,
            ticketMarkupMode: "fixed_pkr",
            ticketMarkupValue: 4_000,
            commissionDeductionPkr: 22_000,
          },
        ]
      }
      if (table === schema.groupPackages) {
        return [
          {
            id: "44444444-4444-4444-8444-444444444441",
            slug: "custom-pkg",
            hasCustomMarkup: true,
            netSharingPkr: 220_000,
            netQuintPkr: 230_000,
            netQuadPkr: 240_000,
            netTriplePkr: 260_000,
            netDoublePkr: 290_000,
            netChildWithoutBedPkr: null,
            netInfantPkr: null,
            multiHotelOptions: [],
          },
          {
            id: "44444444-4444-4444-8444-444444444442",
            slug: "standard-pkg",
            hasCustomMarkup: false,
            netSharingPkr: 220_000,
            netQuintPkr: 230_000,
            netQuadPkr: 240_000,
            netTriplePkr: 260_000,
            netDoublePkr: 290_000,
            netChildWithoutBedPkr: null,
            netInfantPkr: 40_000,
            multiHotelOptions: [],
          },
        ]
      }
      if (table === schema.groupTickets) {
        return [
          {
            id: "55555555-5555-4555-8555-555555555551",
            hasCustomMarkup: true,
            netAdultPkr: 140_000,
            netChildPkr: 120_000,
            netInfantPkr: 35_000,
          },
        ]
      }
      return []
    }

    const skipRes = await updateSupplierMarkupAndRecalculateAction({
      supplierId,
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 30_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 5_000,
      overwriteCustomMarkups: false,
    })
    expect(skipRes.success).toBe(true)
    if (skipRes.success) {
      expect(skipRes.skippedCustomPackagesCount).toBe(1)
      expect(skipRes.skippedCustomTicketsCount).toBe(1)
      expect(skipRes.updatedPackagesCount).toBe(1)
      expect(skipRes.updatedTicketsCount).toBe(0)
    }

    const overwriteRes = await updateSupplierMarkupAndRecalculateAction({
      supplierId,
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 30_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 5_000,
      overwriteCustomMarkups: true,
    })
    expect(overwriteRes.success).toBe(true)
    if (overwriteRes.success) {
      expect(overwriteRes.skippedCustomPackagesCount).toBe(0)
      expect(overwriteRes.skippedCustomTicketsCount).toBe(0)
      expect(overwriteRes.updatedPackagesCount).toBe(2)
      expect(overwriteRes.updatedTicketsCount).toBe(1)
    }

    // 3. curateAndPublishStagedFlightGroupAction applies computeVendorInfantRetailPricePkr
    //    and updates uncurated auto-published matrix fallback package in place
    const syncItemId = "66666666-6666-4666-8666-666666666661"
    const existingAutoPkgId = "77777777-7777-4777-8777-777777777771"
    mockControls.inserts = []
    mockControls.updates = []
    mockControls.findManyVendorSyncItems = [
      {
        id: syncItemId,
        supplierId,
        itemKind: "umrah_package",
        publishedPackageId: existingAutoPkgId,
        publishedDepartureId: null,
        supplier: supplierRow,
        payloadJson: {
          vendorExternalRef: "matrix-flight-01",
          flightGroupKey: "pf-lhe-jed-2026-12-20",
          title: "Lahore 14D Flight Matrix",
          packageMode: "with_flight",
          durationDays: 14,
          makkahNights: 7,
          madinahNights: 7,
          gatewayCode: "LHE",
          arrivalAirportCode: "JED",
          returnAirportCode: "LHE",
          sectorSummary: "LHE-JED-LHE",
          airlineName: "AirSial",
          airlineIataCode: "PF",
          outboundFlight: null,
          returnFlight: null,
          seatsAvailable: 20,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: false,
          trueNetPkr: {
            sharing: 220_000,
            quint: 230_000,
            quad: 240_000,
            triple: 260_000,
            double: 290_000,
            childWithoutBed: 195_000,
            infant: 42_000,
          },
          makkahHotel: {
            name: "Emaar Elite",
            distanceMeters: 700,
            stars: 4,
            isShuttle: false,
          },
          madinahHotel: {
            name: "Taibah Front",
            distanceMeters: 200,
            stars: 4,
            isShuttle: false,
          },
          notes: [],
          hotelOptions: [
            {
              optionRef: "matrix-opt-selected",
              title: "Voco Makkah / Saja Al Madinah",
              makkahNights: 7,
              madinahNights: 7,
              makkahHotel: {
                name: "Voco Makkah",
                distanceMeters: 900,
                stars: 4,
                isShuttle: true,
              },
              madinahHotel: {
                name: "Saja Al Madinah",
                distanceMeters: 250,
                stars: 4,
                isShuttle: false,
              },
              trueNetPkr: {
                sharing: 215_000,
                quint: 225_000,
                quad: 235_000,
                triple: 255_000,
                double: 285_000,
                childWithoutBed: 190_000,
                infant: 42_000,
              },
            },
          ],
        },
      },
    ]

    mockControls.selectHandler = (table, columns) => {
      if (table === schema.groupPackages && columns) {
        if ("isCuratedInStudio" in columns) {
          return [
            {
              id: existingAutoPkgId,
              isCuratedInStudio: false,
              multiHotelOptions: [],
            },
          ]
        }
        if ("slug" in columns) {
          return [{ slug: "auto-matrix-fallback-slug" }]
        }
        return []
      }
      if (table === schema.airlines) {
        return [{ id: "88888888-8888-4888-8888-888888888881", iataCode: "PF" }]
      }
      if (table === schema.hotels) {
        return [{ id: "88888888-8888-4888-8888-888888888882" }]
      }
      return []
    }

    const curateRes = await curateAndPublishStagedFlightGroupAction({
      syncItemIds: [syncItemId],
      selectedOptionRefs: ["matrix-opt-selected"],
      primaryOptionRef: "matrix-opt-selected",
      markupMode: "fixed_pkr",
      markupValue: 20_000,
      isFeatured: true,
      isActive: true,
    })
    expect(curateRes.success).toBe(true)

    const updatedPkgCalls = mockControls.updates.filter(
      (u) => u.table === schema.groupPackages
    )
    const insertedPkgCalls = mockControls.inserts.filter(
      (i) => i.table === schema.groupPackages
    )
    expect(updatedPkgCalls).toHaveLength(1)
    expect(insertedPkgCalls).toHaveLength(0)
    const curatedUpdateSet = updatedPkgCalls[0]?.payload as
      | Record<string, unknown>
      | undefined
    expect(curatedUpdateSet?.isCuratedInStudio).toBe(true)
    expect(curatedUpdateSet?.infantPricePkr).toBe(
      computeVendorInfantRetailPricePkr(42_000, "fixed_pkr", 20_000)
    )
  })
})

// ---------------------------------------------------------------------------
// AC-2: Operations Desk, Contact Messages Consolidation, Cmd+K & Dashboard Cohort Math
// ---------------------------------------------------------------------------
describe("Spec 0036 AC-2: Operations Desk, Contact Messages, Cmd+K & Dashboard Cohort Math", () => {
  it("renders DeskHubClient loadError banner, Contact Messages tab label, archive notice, and MessagesClient role actions", () => {
    const deskHtml = renderToStaticMarkup(
      React.createElement(DeskHubClient, {
        applications: [],
        contactMessages: [],
        loadError: "Simulated PostgreSQL timeout while loading applications.",
        terminalApplicationsTotalCount: 42,
        loadedTerminalCount: 25,
        isSuperAdmin: false,
      })
    )

    expect(deskHtml).toContain("Database Read Error")
    expect(deskHtml).toContain(
      "Simulated PostgreSQL timeout while loading applications."
    )
    expect(deskHtml).toContain("Contact Messages")
    expect(deskHtml).toContain(
      "older cancelled/rejected records are available in the paginated queue"
    )
    expect(deskHtml).toContain("Browse Full Archive")

    const sampleMessages: ContactMessageData[] = [
      {
        id: "11111111-1111-4111-8111-111111111112",
        name: "Haji Tariq",
        email: "tariq@example.com",
        phone: "+923001234567",
        whatsapp: "+923001234567",
        subject: "Family December Umrah Quote",
        message: "Looking for 4 adults quad room near Haram.",
        status: "unread",
        createdAt: "2026-12-01T10:00:00.000Z",
      },
    ]

    const staffMsgsHtml = renderToStaticMarkup(
      React.createElement(MessagesClient, {
        initialMessages: sampleMessages,
        isSuperAdmin: false,
      })
    )
    expect(staffMsgsHtml).toContain("Convert to Application")
    expect(staffMsgsHtml).not.toContain("Delete Inquiry (Super Admin)")

    const superMsgsHtml = renderToStaticMarkup(
      React.createElement(MessagesClient, {
        initialMessages: sampleMessages,
        isSuperAdmin: true,
      })
    )
    expect(superMsgsHtml).toContain("Convert to Application")
    expect(superMsgsHtml).toContain("Delete Inquiry (Super Admin)")
  })

  it("converts contact messages to pending_quote applications with UTM preservation and redirects legacy message routes to /admin/desk?tab=inquiries", async () => {
    const msgId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
    mockControls.currentUserRole = "staff"
    mockControls.executeQueue.push({
      rows: [
        {
          id: msgId,
          name: "Amina Siddiqui",
          email: "amina@example.com",
          phone: "03274029701",
          whatsapp: "03274029701",
          subject: "Ramadan Family Package",
          message: "Need 15 days near Masjid Nabawi",
          status: "unread",
          utm_source: "google",
          utm_medium: "cpc",
          utm_campaign: "ramadan_2027",
          utm_content: "hero_cta",
          utm_term: "umrah package",
          landing_page: "/umrah-packages",
          http_referrer: "https://google.com",
        },
      ],
    })

    const res = await convertContactMessageToApplicationAction({
      messageId: msgId,
    })
    expect(res.success).toBe(true)

    const insertedApp = mockControls.inserts.find(
      (i) => i.table === schema.applications
    )?.payload as Record<string, unknown> | undefined
    expect(insertedApp).toBeDefined()
    expect(insertedApp?.status).toBe("pending_quote")
    expect(insertedApp?.source).toBe("custom_builder")
    expect(insertedApp?.utmSource).toBe("google")
    expect(insertedApp?.utmCampaign).toBe("ramadan_2027")

    const insertedTravellers = mockControls.inserts.filter(
      (i) => i.table === schema.applicationTravellers
    )
    const insertedDocs = mockControls.inserts.filter(
      (i) => i.table === schema.applicationDocuments
    )
    expect(insertedTravellers.length).toBe(1)
    expect(insertedDocs.length).toBe(1)

    const msgUpdate = mockControls.updates.find(
      (u) => u.table === schema.contactMessages
    )?.payload as Record<string, unknown> | undefined
    expect(msgUpdate?.status).toBe("replied")

    // Verify `/admin/messages` & `/admin/catalog?tab=messages` redirect + AdminTopbar link
    expect(() => MessagesRedirectPage()).toThrow(/\/admin\/desk\?tab=inquiries/)
    const catalogPageSrc = readWebFile("app/admin/(dashboard)/catalog/page.tsx")
    expect(catalogPageSrc).toContain('redirect("/admin/desk?tab=inquiries")')
    const topbarSrc = readWebFile("components/layout/admin-topbar.tsx")
    expect(topbarSrc).toContain('href="/admin/desk?tab=inquiries"')
  })

  it("enforces Cmd+K child fares, ticket capacity, traveller slots, land_only/MED routing, and staff redaction", async () => {
    const queryClient = new QueryClient()
    const paletteHtml = renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(CommandPalette, {
          open: false,
          userRole: "staff",
        })
      )
    )
    expect(typeof paletteHtml).toBe("string")

    const cmdPaletteSrc = readWebFile("components/layout/command-palette.tsx")
    expect(cmdPaletteSrc).toContain("item.childPricePkr")
    expect(cmdPaletteSrc).toContain("safeChildren * ticketChildPrice")

    // 1. Enforce group_ticket capacity
    const ticketId = "12121212-1212-4121-8121-121212121212"
    mockControls.selectHandler = (table) => {
      if (table === schema.groupTickets) {
        return [
          {
            id: ticketId,
            ticketCode: "TKT-LHE-01",
            category: "umrah",
            isRoundTrip: true,
            originCode: "LHE",
            destinationCode: "JED",
            sector: "LHE-JED-LHE",
            outboundDate: "2026-12-28",
            returnDate: "2027-01-12",
            totalSeats: 10,
            bookedSeats: 8,
            adultPricePkr: 155_000,
            childPricePkr: 135_000,
            infantPricePkr: 35_000,
            netAdultPkr: 145_000,
            netChildPkr: 125_000,
            netInfantPkr: 30_000,
            isActive: true,
            status: "filling_fast",
            departureCityId: "dc-lhe",
            airlineId: "al-sv",
            supplierId: "sup-1",
          },
        ]
      }
      return []
    }

    const overCapRes = await convertCommandLookupToApplicationAction({
      packageItemId: ticketId,
      sourceKind: "group_ticket",
      customerName: "Salman Khan",
      customerPhone: "03001234567",
      customerCity: "Lahore",
      adults: 2,
      children: 1,
      infants: 0,
    })
    expect(overCapRes.success).toBe(false)
    if (!overCapRes.success) {
      expect(overCapRes.code).toBe("INSUFFICIENT_SEATS")
    }

    // 2. Group departure conversion: land_only + madinah_makkah (MED) + staff redaction + traveller/doc slots
    const depId = "13131313-1313-4131-8131-131313131313"
    mockControls.selectHandler = (table) => {
      if (table === schema.groupDepartures) {
        return [
          {
            dep: {
              id: depId,
              batchCode: "LND-MED-01",
              departureDate: "2026-12-25",
              returnDate: "2027-01-08",
              totalSeats: 20,
              bookedSeats: 2,
              status: "open",
              departureCityId: "dc-lhe",
              routingNote: "MED first then JED exit",
              flightScheduleSummary: "Land arrangement MED -> MAK",
            },
            pkg: {
              id: "gp-land-med",
              title: "Madinah Entry Land Package",
              packageMode: "land_only",
              durationDays: 14,
              makkahNights: 7,
              madinahNights: 7,
              includesVisa: true,
              includesTransport: true,
              includesZiyarat: true,
              sharingPricePkr: 145_000,
              quintPricePkr: 155_000,
              quadPricePkr: 165_000,
              triplePricePkr: 185_000,
              doublePricePkr: 210_000,
              infantPricePkr: 45_000,
              netSharingPkr: 120_000,
              netQuintPkr: 130_000,
              netQuadPkr: 140_000,
              netTriplePkr: 160_000,
              netDoublePkr: 185_000,
              netInfantPkr: 35_000,
              airlineId: "al-sv",
              supplierId: "sup-1",
              isActive: true,
            },
            depCityCode: "LHE",
          },
        ]
      }
      return []
    }

    mockControls.currentUserRole = "staff"
    mockControls.inserts = []
    const staffConvert = await convertCommandLookupToApplicationAction({
      packageItemId: depId,
      sourceKind: "group_departure",
      customerName: "Bilal Ahmed",
      customerPhone: "03009876543",
      customerCity: "Lahore",
      selectedRoomType: "quad",
      adults: 1,
      children: 1,
      infants: 1,
    })
    expect(staffConvert.success).toBe(true)

    const staffAppInsert = mockControls.inserts.find(
      (i) => i.table === schema.applications
    )?.payload as Record<string, unknown> | undefined
    expect(staffAppInsert?.presetMode).toBe("group_package")
    expect(staffAppInsert?.includeFlights).toBe(false)
    expect(staffAppInsert?.departureCityId).toBeNull()
    expect(staffAppInsert?.preferredAirlineId).toBeNull()
    expect(staffAppInsert?.internalAdminNotes).toBeNull()

    const staffTravellerCount = mockControls.inserts
      .filter((i) => i.table === schema.applicationTravellers)
      .reduce(
        (sum, entry) =>
          sum + (Array.isArray(entry.payload) ? entry.payload.length : 1),
        0
      )
    const staffDocCount = mockControls.inserts
      .filter((i) => i.table === schema.applicationDocuments)
      .reduce(
        (sum, entry) =>
          sum + (Array.isArray(entry.payload) ? entry.payload.length : 1),
        0
      )
    expect(staffTravellerCount).toBe(3) // 1 adult + 1 child + 1 infant
    expect(staffDocCount).toBeGreaterThanOrEqual(9) // 3 travellers × 3 pilgrim docs

    // 3. With-flight Madinah-first routing -> madinah_makkah + MED entry + super_admin Vendor Net
    mockControls.selectHandler = (table) => {
      if (table === schema.groupDepartures) {
        return [
          {
            dep: {
              id: depId,
              batchCode: "MED-DEC-01",
              departureDate: "2026-12-25",
              returnDate: "2027-01-08",
              totalSeats: 20,
              bookedSeats: 2,
              status: "open",
              departureCityId: "dc-lhe",
              routingNote: "MED first then JED exit",
              flightScheduleSummary: "SV-739 LHE-MED / SV-740 JED-LHE",
            },
            pkg: {
              id: "gp-flight-med",
              title: "Madinah Entry 14D Group",
              packageMode: "with_flight",
              durationDays: 14,
              makkahNights: 7,
              madinahNights: 7,
              includesVisa: true,
              includesTransport: true,
              includesZiyarat: true,
              sharingPricePkr: 245_000,
              quintPricePkr: 255_000,
              quadPricePkr: 265_000,
              triplePricePkr: 285_000,
              doublePricePkr: 310_000,
              infantPricePkr: 65_000,
              netSharingPkr: 220_000,
              netQuintPkr: 230_000,
              netQuadPkr: 240_000,
              netTriplePkr: 260_000,
              netDoublePkr: 285_000,
              netInfantPkr: 45_000,
              airlineId: "al-sv",
              supplierId: "sup-1",
              isActive: true,
            },
            depCityCode: "LHE",
          },
        ]
      }
      return []
    }

    mockControls.currentUserRole = "super_admin"
    mockControls.inserts = []
    const superConvert = await convertCommandLookupToApplicationAction({
      packageItemId: depId,
      sourceKind: "group_departure",
      customerName: "Bilal Ahmed",
      customerPhone: "03009876543",
      customerCity: "Lahore",
      selectedRoomType: "quad",
      adults: 1,
      children: 0,
      infants: 0,
    })
    expect(superConvert.success).toBe(true)
    const superAppInsert = mockControls.inserts.find(
      (i) => i.table === schema.applications
    )?.payload as Record<string, unknown> | undefined
    expect(superAppInsert?.includeFlights).toBe(true)
    expect(superAppInsert?.citySequence).toBe("madinah_makkah")
    expect(superAppInsert?.entryAirport).toBe("MED")
    expect(superAppInsert?.exitAirport).toBe("JED")
    expect(String(superAppInsert?.internalAdminNotes ?? "")).toContain(
      "Vendor Net"
    )
  })

  it("verifies smart insight Studio tab routing, CSV security on /admin/applications, audit pagination on /admin/settings, and long_term VisaClient card cleanup", () => {
    const pkgInsights = buildExecutiveSmartInsights({
      overdueSlaCount: 0,
      slaOverdueHours: 24,
      sarToPkrRate: 76,
      nearFullBatch: {
        batchCode: "LHE-1226-01",
        packageTitle: "14D Umrah Batch",
        bookedSeats: 18,
        totalSeats: 20,
        departureDate: "2026-12-20",
        kind: "group_departure",
      },
    })
    expect(pkgInsights[0]?.actionHref).toBe("/admin/studio?tab=packages")

    const tktInsights = buildExecutiveSmartInsights({
      overdueSlaCount: 0,
      slaOverdueHours: 24,
      sarToPkrRate: 76,
      nearFullBatch: {
        batchCode: "TKT-901",
        packageTitle: "SV Group Ticket",
        bookedSeats: 14,
        totalSeats: 15,
        departureDate: "2026-12-22",
        kind: "group_ticket",
      },
    })
    expect(tktInsights[0]?.actionHref).toBe("/admin/studio?tab=tickets")

    const csvBtnSrc = readWebFile(
      "components/admin/dashboard/export-csv-button.tsx"
    )
    expect(csvBtnSrc).not.toContain("buildSanitizedCsv(")
    expect(csvBtnSrc).toContain("exportApplicationsCsvAction")

    const appsPageSrc = readWebFile(
      "app/admin/(dashboard)/applications/page.tsx"
    )
    expect(appsPageSrc).toContain("{isSuperAdmin && (")
    expect(appsPageSrc).toContain("<ExportCsvButton")

    const settingsPageSrc = readWebFile(
      "app/admin/(dashboard)/settings/page.tsx"
    )
    expect(settingsPageSrc).toContain("AUDIT_LOGS_PAGE_SIZE = 50")
    expect(settingsPageSrc).toContain("auditPage")
    expect(settingsPageSrc).toContain(".offset(auditOffset)")

    const visaHtml = renderToStaticMarkup(
      React.createElement(VisaClient, {
        initialRates: [],
        initialSarToPkrRate: 76,
        canManageCatalog: true,
      })
    )
    expect(visaHtml).toContain("st-without-masar")
    expect(visaHtml).toContain("st-with-masar-10")
    expect(visaHtml).toContain("st-with-masar-15")
    expect(visaHtml).toContain("st-with-masar-21")
    expect(visaHtml).toContain("st-with-masar-28")
    expect(visaHtml).toContain("lt-price-sar")
    expect(visaHtml).not.toContain("lt-with-masar")
    expect(visaHtml).not.toContain("lt-without-masar")
  })
})

// ---------------------------------------------------------------------------
// AC-3: Core 5 Social Worker Unification, Sweeper Finality & Provider Fixes
// ---------------------------------------------------------------------------
describe("Spec 0036 AC-3: Social Worker Unification, Sweeper Finality & Provider Fixes", () => {
  it("delegates publishing to publish-executor and rejects inactive integrations with 403", async () => {
    const postId = "21212121-2121-4212-8212-212121212121"
    const igIntegration = {
      id: "31313131-3131-4313-8313-313131313131",
      provider: "instagram",
      name: "Al Ramlah IG",
      handle: "@alramlah",
      internalAccountId: "ig-123",
      encryptedAccessToken: encryptToken("live_token_abc"),
      encryptedRefreshToken: null,
      tokenExpiresAt: new Date(Date.now() + 86_400_000),
      isActive: true,
      status: "ACTIVE",
      metadata: {},
    }

    vi.mocked(publishExecutor.dispatchPostToIntegration).mockResolvedValueOnce({
      publishResult: {
        externalPostId: "ig-media-999",
        publishedUrl: "https://instagram.com/p/mock",
      },
      activeAccessToken: "live_token_abc",
    })
    vi.mocked(
      publishExecutor.tryPublishFirstCommentForTarget
    ).mockResolvedValueOnce({
      firstCommentExternalId: "fc-999",
      firstCommentPostedAt: new Date(),
      analyticsData: null,
    })

    mockControls.selectHandler = (table) => {
      if (table === schema.scheduledPostTargets) {
        return [
          {
            target: {
              id: "41414141-4141-4414-8414-414141414141",
              scheduledPostId: postId,
              integrationId: igIntegration.id,
              status: "pending",
              attemptCount: 0,
              idempotencyKey: "soc-k1",
            },
            integration: igIntegration,
          },
          {
            target: {
              id: "41414141-4141-4414-8414-414141414142",
              scheduledPostId: postId,
              integrationId: "31313131-3131-4313-8313-313131313132",
              status: "pending",
              attemptCount: 0,
              idempotencyKey: "soc-k2",
            },
            integration: {
              ...igIntegration,
              id: "31313131-3131-4313-8313-313131313132",
              provider: "facebook",
              name: "Inactive FB",
              isActive: false,
            },
          },
        ]
      }
      return []
    }

    const res = await executeClaimedScheduledPostPublish({
      scheduledPostId: postId,
    })

    expect(publishExecutor.buildTargetSocialPostPayload).toHaveBeenCalledTimes(1)
    expect(publishExecutor.dispatchPostToIntegration).toHaveBeenCalledTimes(1)
    expect(
      publishExecutor.tryPublishFirstCommentForTarget
    ).toHaveBeenCalledTimes(1)
    expect(res.completedTargets).toBe(1)
    expect(res.failedTargets).toBe(1)
    expect(res.postStatus).toBe("partially_failed")
    const inactiveErr = res.permanentErrors[0] as
      | { statusCode?: number }
      | undefined
    expect(inactiveErr?.statusCode).toBe(403)
  })

  it("handles retry resets vs terminal failure finality, defines onFailure, and reclaims/finalizes stale publishing rows", async () => {
    const postId = "22222222-3333-4444-8555-666666666666"
    const transientErr = Object.assign(new Error("Upstream 503 Unavailable"), {
      statusCode: 503,
    })

    mockControls.selectHandler = (table) => {
      if (table === schema.scheduledPosts) {
        return [
          {
            id: postId,
            status: "scheduled",
            scheduledFor: new Date(Date.now() - 60_000),
            pairedFollowUpPostId: null,
            twoStepDelayMinutes: 180,
          },
        ]
      }
      if (table === schema.scheduledPostTargets) {
        return [
          {
            target: {
              id: "t-transient",
              scheduledPostId: postId,
              integrationId: "int-1",
              status: "pending",
              attemptCount: 0,
              idempotencyKey: "soc-transient-1",
            },
            integration: {
              id: "int-1",
              provider: "instagram",
              name: "Al Ramlah IG",
              isActive: true,
              status: "ACTIVE",
            },
          },
        ]
      }
      return []
    }

    // Attempt 1 / 3 -> resets back to scheduled + throws retryable Error
    mockControls.updates = []
    await expect(
      runPublishSocialPostExecution({
        scheduledPostId: postId,
        attemptNumber: 1,
        maxAttempts: 3,
        publisherOverride: async () => {
          throw transientErr
        },
      })
    ).rejects.toThrow(/Upstream 503 Unavailable/)

    const retryResetUpdate = mockControls.updates
      .filter((u) => u.table === schema.scheduledPosts)
      .at(-1)?.payload as Record<string, unknown> | undefined
    expect(retryResetUpdate?.status).toBe("scheduled")
    expect(retryResetUpdate?.claimedAt).toBeNull()

    // Attempt 3 / 3 -> finalizes post as failed + throws AbortTaskRunError
    mockControls.updates = []
    await expect(
      runPublishSocialPostExecution({
        scheduledPostId: postId,
        attemptNumber: 3,
        maxAttempts: 3,
        publisherOverride: async () => {
          throw transientErr
        },
      })
    ).rejects.toThrow(/Upstream 503 Unavailable|Exhausted 3 attempts/)

    const terminalUpdate = mockControls.updates
      .filter((u) => u.table === schema.scheduledPosts)
      .at(-1)?.payload as Record<string, unknown> | undefined
    expect(terminalUpdate?.status).toBe("failed")
    expect(terminalUpdate?.claimedAt).toBeNull()

    // Verify publishSocialPostTask registers onFailure hook & id matches
    expect(publishSocialPostTask.id).toBe("publish-social-post")
    const publishTaskSrc = readWebFile("trigger/publish-social-post.task.ts")
    expect(publishTaskSrc).toContain("onFailure: async ({ payload, error }) =>")

    // Verify runSweepDueSocialPosts reclaims recoverable stale publishing rows via claimedAt
    let postQueryCall = 0
    mockControls.updates = []
    mockControls.triggerCalls = []
    mockControls.selectHandler = (table) => {
      if (table === schema.scheduledPosts) {
        postQueryCall += 1
        if (postQueryCall === 1) {
          return [
            {
              id: "stale-recover-01",
              scheduledFor: new Date(Date.now() - 20 * 60_000),
              retryCount: 1,
            },
            {
              id: "stale-dead-02",
              scheduledFor: new Date(Date.now() - 30 * 60_000),
              retryCount: 3,
            },
          ]
        }
        return []
      }
      if (table === schema.scheduledPostTargets) {
        return [{ status: "pending" }]
      }
      return []
    }

    const sweepRes = await runSweepDueSocialPosts({ graceMinutes: 10 })
    const postUpdates = mockControls.updates
      .filter((u) => u.table === schema.scheduledPosts)
      .map((u) => u.payload as Record<string, unknown>)

    expect(postUpdates.some((u) => u.status === "failed" && u.claimedAt === null)).toBe(
      true
    )
    expect(
      postUpdates.some((u) => u.status === "scheduled" && u.claimedAt === null)
    ).toBe(true)
    expect(sweepRes.sweptCount).toBe(2)
    expect(sweepRes.processed.some((p) => p.id === "stale-dead-02" && p.status === "failed")).toBe(
      true
    )
    expect(
      mockControls.updates
        .filter((u) => u.table === schema.scheduledPostTargets)
        .some((u) => (u.payload as Record<string, unknown>).status === "pending")
    ).toBe(true)
  })

  it("handles GBP HTML 502 with SocialProviderError, deduplicates GBP analytics sweeps, protects YouTube quota on 404 stream errors, and normalizes social images to R2", async () => {
    // 1. GBP HTML 502 error handling & v1 endpoint
    process.env.GBP_API_APPROVED = "true"
    const requestedUrls: string[] = []
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString()
      requestedUrls.push(url)
      if (url.includes("mybusinessbusinessinformation.googleapis.com/v1")) {
        return new Response("<html><body>502 Bad Gateway</body></html>", {
          status: 502,
          headers: { "content-type": "text/html" },
        })
      }
      if (url.includes("businessprofileperformance.googleapis.com/v1")) {
        return new Response(
          JSON.stringify({
            multiDailyMetricTimeSeries: [
              {
                dailyMetricTimeSeries: [
                  {
                    dailyMetric: "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
                    timeSeries: { datedValues: [{ value: "120" }] },
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      }
      if (url.includes("/videos/missing.mp4")) {
        return new Response("Not Found", { status: 404, statusText: "Not Found" })
      }
      return new Response(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), {
        status: 200,
        headers: {
          "content-type": "image/jpeg",
          "content-length": "4",
        },
      })
    })

    await expect(
      gmbProvider.publishPost({
        account: {
          internalAccountId: "accounts/100/locations/200",
          accessToken: "ya29.gbp_mock_token",
        },
        post: {
          id: "gbp-post-1",
          caption: "Haramain Packages 2027",
          media: [],
          postType: "post",
        },
        idempotencyKey: "k-gbp-1",
      })
    ).rejects.toBeInstanceOf(SocialProviderError)
    expect(
      requestedUrls.some((u) =>
        u.includes("mybusinessbusinessinformation.googleapis.com/v1")
      )
    ).toBe(true)

    // 2. syncAllPublishedPostsAnalytics queries ["completed", "partially_failed"] and deduplicates GBP metrics
    const gbpIntegration = {
      id: "gbp-int-shared",
      provider: "gmb",
      name: "Al Ramlah GBP",
      internalAccountId: "accounts/1/locations/2",
      encryptedAccessToken: encryptToken("ya29.live_gbp_token"),
      encryptedRefreshToken: null,
      tokenExpiresAt: new Date(Date.now() + 86_400_000),
      metadata: { locationId: "2" },
    }
    let perfFetchCount = 0
    const origSpy = vi.mocked(globalThis.fetch)
    const prevImpl = origSpy.getMockImplementation()!
    origSpy.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString()
      if (url.includes("businessprofileperformance.googleapis.com/v1")) {
        perfFetchCount += 1
      }
      return prevImpl(input, init)
    })

    mockControls.updates = []
    let currentPostLookup = 0
    mockControls.selectHandler = (table) => {
      if (table === schema.scheduledPosts) {
        return [
          {
            id: "post-newest-partial",
            caption: "Post 1",
            status: "partially_failed",
          },
          {
            id: "post-older-completed",
            caption: "Post 2",
            status: "completed",
          },
        ]
      }
      if (table === schema.scheduledPostTargets) {
        currentPostLookup += 1
        if (currentPostLookup === 1) {
          return [
            {
              target: {
                id: "tgt-gbp-1",
                status: "published",
                externalPostId: "locations/2/localPosts/p1",
                analyticsData: null,
              },
              integration: gbpIntegration,
            },
          ]
        }
        return [
          {
            target: {
              id: "tgt-gbp-2",
              status: "published",
              externalPostId: "locations/2/localPosts/p2",
              analyticsData: { impressions: 999, likes: 0, comments: 0, shares: 0, clicks: 0, lastSyncedAt: "2026-12-01T00:00:00Z" },
            },
            integration: gbpIntegration,
          },
        ]
      }
      return []
    }

    const syncSummary = await syncAllPublishedPostsAnalytics(25)
    expect(perfFetchCount).toBe(1)
    expect(syncSummary.syncedPostsCount).toBe(1)
    const clearedSecondTargetUpdate = mockControls.updates
      .filter((u) => u.table === schema.scheduledPostTargets)
      .map((u) => u.payload as Record<string, unknown>)
      .find((u) => u.analyticsData === null)
    expect(clearedSecondTargetUpdate).toBeDefined()

    // 3. YouTube burns 0 quota units on stream 404
    resetYouTubeQuotaTrackerForTests()
    await expect(
      youtubeProvider.publishPost({
        account: {
          internalAccountId: "yt-chan-1",
          accessToken: "ya29.yt_token",
        },
        post: {
          id: "yt-post-1",
          caption: "Short Video",
          media: [
            {
              type: "video",
              url: "https://media.alramlahtravels.com/videos/missing.mp4",
            },
          ],
          postType: "post",
        },
        idempotencyKey: "k-yt-404",
      })
    ).rejects.toThrow()
    expect(getYouTubeDailyQuotaUsage().usedUnits).toBe(0)

    // 4. createScheduledSocialPostAction wires optimizePosterForSocialToR2
    const igIntId = "51515151-5151-4515-8515-515151515151"
    mockControls.selectHandler = (table) => {
      if (table === schema.socialIntegrations) {
        return [
          {
            id: igIntId,
            provider: "instagram",
            name: "Al Ramlah IG",
            isActive: true,
            status: "ACTIVE",
          },
        ]
      }
      return []
    }

    const schedRes = await createScheduledSocialPostAction({
      caption: "Special Ramadan Umrah Package",
      postType: "single_image",
      postFormat: "FEED",
      scheduledFor: new Date(Date.now() + 60_000),
      mediaUrls: ["https://pub-audit.r2.dev/posters/raw-poster.png"],
      targetIntegrationIds: [igIntId],
      publishNow: true,
    })
    expect(schedRes.success).toBe(true)
    expect(mockControls.optimizePosterCalls.length).toBeGreaterThanOrEqual(1)
  })
})

// ---------------------------------------------------------------------------
// AC-4: Nightly PII Retention, SLA Cron & Lifecycle Emails
// ---------------------------------------------------------------------------
describe("Spec 0036 AC-4: Nightly PII Retention, SLA Cron & Lifecycle Emails", () => {
  it("runs Hajj storage deletion before DB scrub, preserves failed keys, applies 150d null-departure safety, preserves paid fullNames while scrubbing overrides, and redacts Group B", async () => {
    const fixedNow = new Date("2026-12-04T02:00:00.000Z")
    const appHajjId = "91919191-9191-4919-8919-919191919191"
    const appGroupAId = "92929292-9292-4929-8929-929292929292"
    const appNullDepRecentId = "93939393-9393-4939-8939-939393939393"
    const appNullDepExpiredId = "94949494-9494-4949-8949-949494949494"
    const appGroupBId = "95959595-9595-4959-8959-959595959595"

    const opLog: string[] = []
    let appQuerySeq = 0
    let portalDocSeq = 0

    mockControls.updates = []
    mockControls.selectHandler = (table, cols) => {
      if (table === schema.applications && cols) {
        if ("ksaArrivalDate" in cols) {
          // Group A candidate query: one paid 70d post-return, one null-dep 100d post-arrival (< 150d!), one null-dep 151d post-arrival (>= 150d!)
          return [
            {
              id: appGroupAId,
              status: "approved",
              decisionAt: new Date("2026-09-01T00:00:00Z"),
              ksaArrivalDate: "2026-09-10",
              ksaDepartureDate: "2026-09-20", // 75d ago -> eligible Group A
              totalKsaDays: 10,
              groupReturnDate: null,
              ticketReturnDate: null,
              ticketOutboundDate: null,
            },
            {
              id: appNullDepRecentId,
              status: "approved",
              decisionAt: new Date("2026-08-25T00:00:00Z"),
              ksaArrivalDate: "2026-08-26", // 100d ago, no departure date & totalKsaDays: null -> protected!
              ksaDepartureDate: null,
              totalKsaDays: null,
              groupReturnDate: null,
              ticketReturnDate: null,
              ticketOutboundDate: null,
            },
            {
              id: appNullDepExpiredId,
              status: "approved",
              decisionAt: new Date("2026-06-01T00:00:00Z"),
              ksaArrivalDate: "2026-07-06", // 151d ago -> eligible under 90d+60d=150d rule!
              ksaDepartureDate: null,
              totalKsaDays: null,
              groupReturnDate: null,
              ticketReturnDate: null,
              ticketOutboundDate: null,
            },
          ]
        }
        if ("hajjInquiryJson" in cols) {
          appQuerySeq += 1
          if (appQuerySeq === 1) {
            return [
              {
                id: appHajjId,
                hajjInquiryJson: {
                  travellers: [
                    {
                      passportKey: "passports/hajj-ok.jpg",
                      cnicKey: "passports/hajj-fail.jpg",
                    },
                  ],
                },
              },
            ]
          }
          return []
        }
        // Group B candidate apps ({ id } only)
        return [{ id: appGroupBId }]
      }
      if (table === schema.applicationDocuments && cols && "storageKey" in cols) {
        portalDocSeq += 1
        if (portalDocSeq === 1) {
          return [
            {
              id: "doc-group-b",
              travellerId: "trv-group-b",
              storageKey: "passports/unpaid-cancelled.jpg",
            },
          ]
        }
        return [
          {
            id: "doc-group-a",
            travellerId: "trv-group-a",
            storageKey: "passports/paid-returned.jpg",
          },
          {
            id: "doc-null-dep-expired",
            travellerId: "trv-null-dep-expired",
            storageKey: "passports/null-dep-151d.jpg",
          },
        ]
      }
      if (table === schema.applicationDocuments && cols && "travellerId" in cols) {
        return []
      }
      if (table === schema.applicationTravellers) {
        return [{ id: "trv-scrub-target" }]
      }
      return []
    }

    const purgeSummary = await runPiiAndMediaRetentionPurge({
      now: fixedNow,
      scopedOnly: true,
      scopedApplicationIds: [
        appHajjId,
        appGroupAId,
        appNullDepRecentId,
        appNullDepExpiredId,
        appGroupBId,
      ],
      deleteStorageObjects: async (keys) => {
        opLog.push(`delete:${keys.join(",")}`)
        if (keys.includes("passports/hajj-fail.jpg")) {
          return {
            deleted: ["passports/hajj-ok.jpg"],
            errors: [
              {
                key: "passports/hajj-fail.jpg",
                message: "R2 503 transient failure",
              },
            ],
          }
        }
        return {
          deleted: [...keys],
          errors: [],
        }
      },
    })

    expect(opLog[0]).toContain("delete:passports/hajj-ok.jpg,passports/hajj-fail.jpg")
    const hajjJsonUpdate = mockControls.updates
      .filter((u) => u.table === schema.applications)
      .map((u) => u.payload as Record<string, unknown>)
      .find((u) => "hajjInquiryJson" in u)
    expect(hajjJsonUpdate).toBeDefined()
    const scrubbedTravellers = (
      hajjJsonUpdate?.hajjInquiryJson as {
        travellers: Array<Record<string, unknown>>
      }
    ).travellers
    expect(scrubbedTravellers[0]?.passportKey).toBeNull()
    expect(scrubbedTravellers[0]?.cnicKey).toBe("passports/hajj-fail.jpg")

    // Group B sets fullName: "[REDACTED]" while Group A preserves fullName & clears expiry overrides
    const travellerUpdates = mockControls.updates
      .filter((u) => u.table === schema.applicationTravellers)
      .map((u) => u.payload as Record<string, unknown>)

    const groupBUpdate = travellerUpdates.find(
      (u) => u.fullName === "[REDACTED]"
    )
    const groupAUpdate = travellerUpdates.find(
      (u) => u.fullName === undefined && u.expiryOverrideReason === null
    )
    expect(groupBUpdate).toBeDefined()
    expect(groupAUpdate).toBeDefined()
    expect(groupAUpdate?.expiryOverrideByStaff).toBe(false)
    expect(groupAUpdate?.passportNumber).toBeNull()

    // Ensure 100d null-departure app was NOT purged (only 151d app & groupA were eligible)
    expect(purgeSummary.passportMediaObjectsPurged).toBe(4) // 1 hajj ok + 1 groupB + 2 groupA/null151d
    const retentionTaskSrc = readWebFile("trigger/schedules.task.ts")
    expect(retentionTaskSrc).toContain("arrivalLongStayCutoffIso")
    expect(retentionTaskSrc).toContain("addDays(effectiveArrivalIso.slice(0, 10), 90)")
  })

  it("monitors overdue SLA across both pending_quote and revision_requested prioritizing unflagged leads", async () => {
    const now = new Date("2026-12-04T12:00:00.000Z")
    const unflaggedRevId = "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1"
    let selectSeq = 0

    mockControls.selectHandler = (table) => {
      if (table === schema.agencySettings) {
        return [{ slaOverdueHours: 24 }]
      }
      if (table === schema.applications) {
        selectSeq += 1
        if (selectSeq === 1) {
          return [
            {
              id: unflaggedRevId,
              referenceNumber: "ART-2026-REV1",
              status: "revision_requested",
              customerName: "Zainab Noor",
              customerPhone: "+923001112233",
              customerCity: "Lahore",
              createdAt: new Date("2026-12-01T00:00:00Z"),
              updatedAt: new Date("2026-12-02T00:00:00Z"),
              slaEscalatedAt: null,
            },
          ]
        }
        return []
      }
      return []
    }

    const res = await runSlaOverdueQuoteMonitor({
      now,
      applicationIdsFilter: [unflaggedRevId],
    })
    expect(res.newlyFlaggedCount).toBe(1)
    expect(res.newlyFlagged).toBe(1)
    expect(res.flaggedRefs).toContain("ART-2026-REV1")
    expect(res.overdueApplications[0]?.newlyFlagged).toBe(true)

    const slaSrc = readWebFile("trigger/schedules.task.ts")
    expect(slaSrc).toContain("isNull(applications.slaEscalatedAt)")
    expect(slaSrc).toContain("REVISION_REQUESTED_STATUS")
  })

  it("dispatches escaped lifecycle emails with concierge fallback, clears decision timestamps on reopen, handles mailer failures non-fatally, and enforces recipient email match", async () => {
    // 1. sendBookingLifecycleEmail dry-run capture + HTML escaping + fallback From
    delete process.env.EMAIL_FROM
    mailer.clearSentMailOutboxForTests()

    await mailer.sendBookingLifecycleEmail({
      to: "pilgrim@example.com",
      customerName: '<script>alert("xss")</script> Ahmad',
      referenceNumber: "ART-2026-LIFE1",
      event: "approved",
      agreedTotalPkr: 350_000,
      amountPaidPkr: 150_000,
      statusUrl: "https://alramlahtravels.com/track?trackRef=ART-2026-LIFE1",
    })
    await mailer.sendBookingLifecycleEmail({
      to: "pilgrim@example.com",
      customerName: "Ahmad",
      referenceNumber: "ART-2026-LIFE1",
      event: "voucher_unlocked",
      amountPaidPkr: 350_000,
      statusUrl: "https://alramlahtravels.com/track?trackRef=ART-2026-LIFE1",
      voucherUrl: "https://alramlahtravels.com/voucher/tok-123",
    })
    await mailer.sendBookingLifecycleEmail({
      to: "pilgrim@example.com",
      customerName: "Ahmad",
      referenceNumber: "ART-2026-LIFE1",
      event: "cancelled",
      reason: "<img src=x onerror=alert(1)> Visa delay",
      statusUrl: "https://alramlahtravels.com/track?trackRef=ART-2026-LIFE1",
    })

    const outbox = mailer.getSentMailOutboxForTests()
    expect(outbox).toHaveLength(3)
    expect(outbox[0]?.from).toBe(
      "Al Ramlah Travels <concierge@alramlahtravels.com>"
    )
    expect(outbox[0]?.html).toContain("&lt;script&gt;")
    expect(outbox[0]?.html).not.toContain("<script>")
    expect(outbox[1]?.subject).toContain("Confirmation Voucher Unlocked")
    expect(outbox[1]?.html).toContain("Open Confirmation Voucher")
    expect(outbox[2]?.subject).toContain("Cancelled")
    expect(outbox[2]?.html).toContain("&lt;img src=x onerror=alert(1)&gt;")

    // 2. quotes.ts reopen clears decisionAt & approvedAt + non-fatal mailer errors
    const appId = "b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1"
    mailer.setMailTransportForTests(async () => {
      throw new Error("Simulated Resend 502 outage")
    })

    mockControls.executeQueue = [
      {
        rows: [
          {
            id: appId,
            reference_number: "ART-2026-REOPEN",
            customer_name: "Umar Farooq",
            customer_email: "umar@example.com",
            source: "custom_builder",
            status: "quoted",
            adults: 2,
            children: 0,
            infants: 0,
            agreed_total_pkr: 400_000,
            deposit_required_pkr: 150_000,
            amount_paid_pkr: 0,
            payment_status: "unpaid",
            supplier_id: null,
            supplier_net_cost_pkr: 0,
            commission_pkr: 0,
            customer_price_notes: null,
            internal_admin_notes: null,
            group_package_id: null,
            group_departure_id: null,
            group_ticket_id: null,
            quote_sent_at: new Date(),
            approved_at: new Date(),
            voucher_token: null,
          },
        ],
      },
    ]

    mockControls.updates = []
    const reopenPricingRes = await saveDirectBookingPricingAction({
      applicationId: appId,
      agreedTotalPkr: 0,
      depositRequiredPkr: 0,
      allowZeroDeposit: true,
      targetStatus: "pending_quote",
    })
    expect(reopenPricingRes.success).toBe(true)
    const reopenUpdate = mockControls.updates
      .filter((u) => u.table === schema.applications)
      .at(-1)?.payload as Record<string, unknown> | undefined
    expect(reopenUpdate?.decisionAt).toBeNull()
    expect(reopenUpdate?.approvedAt).toBeNull()

    // Status update to approved succeeds non-fatally even when mailer throws
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: appId,
            reference_number: "ART-2026-APPROVE",
            customer_name: "Umar Farooq",
            customer_email: "umar@example.com",
            source: "custom_builder",
            status: "quoted",
            adults: 2,
            children: 0,
            infants: 0,
            agreed_total_pkr: 400_000,
            deposit_required_pkr: 150_000,
            amount_paid_pkr: 0,
            payment_status: "unpaid",
            group_package_id: null,
            group_departure_id: null,
            group_ticket_id: null,
            quote_sent_at: new Date(),
            approved_at: null,
            voucher_token: null,
          },
        ],
      },
    ]
    const statusRes = await updateApplicationStatus({
      applicationId: appId,
      status: "approved",
    })
    expect(statusRes.success).toBe(true)

    // 3. sendBookingSummaryEmailAction blocks RECIPIENT_MISMATCH
    mockControls.selectHandler = (table) => {
      if (table === schema.applications) {
        return [
          {
            id: appId,
            referenceNumber: "ART-2026-EMAIL",
            customerName: "Umar Farooq",
            customerEmail: "umar@example.com",
            agreedTotalPkr: 400_000,
          },
        ]
      }
      return []
    }
    const mismatchRes = await sendBookingSummaryEmailAction({
      applicationId: appId,
      recipientEmail: "attacker@evil.example",
    })
    expect(mismatchRes.success).toBe(false)
    if (!mismatchRes.success && "code" in mismatchRes) {
      expect(mismatchRes.code).toBe("RECIPIENT_MISMATCH")
    }
  })
})
