// covers: AC-1, AC-2, AC-3, AC-4, AC-5
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3"
import { NextRequest } from "next/server"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/admin/studio",
  useSearchParams: () => new URLSearchParams(),
}))

import { POST as vendorSyncPostHandler } from "@/app/api/admin/vendor-sync/route"
import { GET as mediaGetHandler } from "@/app/api/media/[...key]/route"
import { evaluateSystemConfigHealth } from "@/components/admin/settings/config-health"
import {
  GroupTicketsWorkbenchClient,
  type GroupTicketRecord,
} from "@/components/admin/studio/group-tickets-workbench-client"
import {
  PackageWorkbenchClient,
  type StudioPackageRecord,
} from "@/components/admin/studio/package-workbench-client"
import { buildTrustedOrigins } from "@/lib/auth"
import { parseEnv } from "@/lib/env"
import {
  clearMemoryRateLimitsForTests,
  extractClientIp,
  getTrustedProxyIpHeaders,
  resolveTrustedProxyMode,
} from "@/lib/rate-limit"
import {
  createSignedMediaProxyUrl,
  deleteLocalFallbackObject,
  deleteR2Objects,
  readR2ObjectHeaderBytes,
  setR2S3ClientOverrideForTests,
  uploadAssetToR2,
  writeLocalFallbackObject,
  type R2S3ClientLike,
} from "@/lib/storage/r2"
import {
  RECEIPT_ALLOWED_MIMES,
  setRouteAdminVerifierForTests,
  verifyManagedR2AssetIntegrity,
} from "@/lib/storage/upload-security"
import { proxy } from "@/proxy"
import { buildNextConfig } from "../../next.config"
import {
  UnsafeScriptTargetError,
  assertSafeHttpSyncTarget,
} from "../../scripts/_guard"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")
const REPO_ROOT = path.resolve(WEB_ROOT, "..")

function makeStrictProdEnv(
  overrides: Record<string, string | undefined> = {}
): NodeJS.ProcessEnv {
  const base: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://app:strong_pw@db.example.com:5432/alramlah",
    DATABASE_URL_POOLED:
      "postgresql://app:strong_pw@pool.db.example.com:5432/alramlah",
    BETTER_AUTH_SECRET:
      "b9f2c7e4a1d683059c2e4a7f1b8d3062e5a9c4f7012b6e8d3c9a5f0418b7e2d6",
    NEXT_PUBLIC_APP_URL: "https://alramlahtravels.com",
    BETTER_AUTH_URL: "https://alramlahtravels.com",
    ENCRYPTION_KEY:
      "a7c4e912f0b3586d2e4c7a9183f5b024d6e8a1c3f5b7092481d6e3f5a7b9c012",
    R2_ACCOUNT_ID: "cf_acc_prod_12345",
    R2_ACCESS_KEY_ID: "cf_key_prod_12345",
    R2_SECRET_ACCESS_KEY: "cf_secret_prod_9876543210",
    R2_BUCKET_NAME: "al-ramlah-public-media",
    TRIGGER_SECRET_KEY: "tr_prod_real_key_value_987654",
    OPENROUTER_API_KEY: "sk-or-v1-real-production-key-987654",
    RESEND_API_KEY: "re_real_live_key_9f8e7d6c5b4a3210",
  }

  const merged: NodeJS.ProcessEnv = { ...base }
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) {
      delete merged[k]
    } else {
      merged[k] = v
    }
  }
  return merged
}

function makeStudioPackageFixture(
  overrides: Partial<StudioPackageRecord> = {}
): StudioPackageRecord {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    title: "15 Days Haramain Courtyard Gold",
    slug: "15-days-haramain-courtyard-gold",
    tier: "gold",
    packageMode: "with_flight",
    durationDays: 15,
    makkahNights: 8,
    madinahNights: 6,
    airlineId: "22222222-2222-4222-8222-222222222222",
    makkahHotelId: "33333333-3333-4333-8333-333333333333",
    madinahHotelId: "44444444-4444-4444-8444-444444444444",
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    sharingPricePkr: 350_000,
    quintPricePkr: 375_000,
    quadPricePkr: 410_000,
    triplePricePkr: 455_000,
    doublePricePkr: 515_000,
    childWithoutBedPricePkr: 0,
    infantPricePkr: 70_000,
    netSharingPkr: 315_000,
    netQuintPkr: 335_000,
    netQuadPkr: 365_000,
    netTriplePkr: 405_000,
    netDoublePkr: 460_000,
    giftedInclusions: ["5L Zamzam Water"],
    multiHotelOptions: [],
    highlights: ["Direct Saudia Flight"],
    isFeatured: true,
    isActive: true,
    sortOrder: 0,
    airline: {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Saudia",
      iataCode: "SV",
    },
    makkahHotel: {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Swissotel Al Maqam Makkah",
      city: "makkah",
      starRating: 5,
      distanceMeters: 50,
      distanceLabel: "50m Courtyard",
      accessType: "walking",
    },
    madinahHotel: {
      id: "44444444-4444-4444-8444-444444444444",
      name: "Anwar Al Madinah Movenpick",
      city: "madinah",
      starRating: 5,
      distanceMeters: 30,
      distanceLabel: "30m Markaziyah",
      accessType: "walking",
    },
    supplier: {
      id: "77777777-7777-4777-8777-777777777777",
      name: "Secret Wholesale Supplier",
      codePrefix: "SWS",
      vendorAdapter: "upsky_mcp",
    },
    departures: [
      {
        id: "dep-slice-a-1",
        packageId: "11111111-1111-4111-8111-111111111111",
        batchCode: "SLICE-A-LHE-01",
        departureCityId: "55555555-5555-4555-8555-555555555555",
        departureDate: "2099-03-10",
        returnDate: "2099-03-24",
        totalSeats: 40,
        bookedSeats: 8,
        status: "open",
        outboundFlightNumber: "SV-739",
        returnFlightNumber: "SV-738",
        baggageAllowance: "46 KG",
        departureCity: {
          id: "55555555-5555-4555-8555-555555555555",
          cityName: "Lahore",
          airportCode: "LHE",
        },
      },
    ],
    ...overrides,
  }
}

function makeGroupTicketFixture(
  overrides: Partial<GroupTicketRecord> = {}
): GroupTicketRecord {
  return {
    id: "88888888-8888-4888-8888-888888888888",
    slug: "sv-lhe-jed-mar-01",
    ticketCode: "ART-TKT-LHE-JED-01",
    category: "umrah",
    isRoundTrip: true,
    departureCityId: "55555555-5555-4555-8555-555555555555",
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-JED / JED-LHE",
    airlineId: "22222222-2222-4222-8222-222222222222",
    airlineNameSnapshot: "Saudia",
    outboundFlightNumber: "SV-739",
    outboundDate: "2099-03-10",
    outboundTime: "09:15",
    returnFlightNumber: "SV-738",
    returnDate: "2099-03-24",
    returnTime: "18:40",
    baggageAllowance: "46 KG",
    mealIncluded: true,
    totalSeats: 30,
    bookedSeats: 5,
    status: "open",
    adultPricePkr: 165_000,
    childPricePkr: 145_000,
    infantPricePkr: 38_000,
    supplierId: "77777777-7777-4777-8777-777777777777",
    netAdultPkr: 142_000,
    isFeatured: false,
    isActive: true,
    sortOrder: 0,
    airline: {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Saudia",
      iataCode: "SV",
    },
    departureCity: {
      id: "55555555-5555-4555-8555-555555555555",
      cityName: "Lahore",
      airportCode: "LHE",
    },
    supplier: {
      id: "77777777-7777-4777-8777-777777777777",
      name: "Secret Ticket Supplier",
      codePrefix: "STS",
      vendorAdapter: "saer_mcp",
    },
    ...overrides,
  }
}

afterEach(() => {
  setR2S3ClientOverrideForTests(null)
  setRouteAdminVerifierForTests(null)
  clearMemoryRateLimitsForTests()
})

describe("Spec 0033 Slice A: Security Hardening, RBAC & Guardrails Regression Suite", () => {
  // covers: AC-1
  it("AC-1: resolves trusted proxy headers per mode, strips wildcard vercel origins in strict prod, keeps legacy redirects, and validates prod env", async () => {
    // 1. Vercel mode ignores spoofed X-Forwarded-For & X-Real-IP and falls back to 127.0.0.1 when header missing
    const vercelEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      TRUSTED_PROXY_MODE: "vercel",
    }
    expect(resolveTrustedProxyMode(vercelEnv)).toBe("vercel")
    expect(resolveTrustedProxyMode({ VERCEL: "1" })).toBe("vercel")
    expect(getTrustedProxyIpHeaders(vercelEnv)).toEqual([
      "x-vercel-forwarded-for",
    ])
    expect(
      extractClientIp(
        {
          "x-vercel-forwarded-for": "203.0.113.10, 10.1.0.4",
          "x-forwarded-for": "198.51.100.250",
          "x-real-ip": "198.51.100.251",
        },
        vercelEnv
      )
    ).toBe("203.0.113.10")
    expect(
      extractClientIp(
        {
          "x-forwarded-for": "198.51.100.250",
          "x-real-ip": "198.51.100.251",
        },
        vercelEnv
      )
    ).toBe("127.0.0.1")

    // 2. Cloudflare mode honors cf-connecting-ip
    const cfEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      TRUSTED_PROXY_MODE: "cloudflare",
    }
    expect(resolveTrustedProxyMode({ CLOUDFLARE_PROXY: "true" })).toBe(
      "cloudflare"
    )
    expect(getTrustedProxyIpHeaders(cfEnv)).toEqual(["cf-connecting-ip"])
    expect(
      extractClientIp(
        new Headers({
          "cf-connecting-ip": "198.51.100.42",
          "x-forwarded-for": "192.0.2.99",
          "x-vercel-forwarded-for": "192.0.2.88",
        }),
        cfEnv
      )
    ).toBe("198.51.100.42")

    // 3. Nginx mode honors x-real-ip then rightmost x-forwarded-for
    const nginxEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      TRUSTED_PROXY_MODE: "nginx",
    }
    expect(getTrustedProxyIpHeaders(nginxEnv)).toEqual(["x-real-ip"])
    expect(
      extractClientIp(
        {
          "x-real-ip": "192.0.2.15",
          "x-forwarded-for": "198.51.100.1, 198.51.100.2",
        },
        nginxEnv
      )
    ).toBe("192.0.2.15")
    expect(
      extractClientIp(
        {
          "x-forwarded-for": "198.51.100.1, 192.0.2.77",
        },
        nginxEnv
      )
    ).toBe("192.0.2.77")

    // 4. "none" fails closed in strict prod and preserves fallback in test/audit mode
    const noneProdEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      TRUSTED_PROXY_MODE: "none",
    }
    expect(getTrustedProxyIpHeaders(noneProdEnv)).toEqual([])
    expect(
      extractClientIp(
        {
          "x-forwarded-for": "198.51.100.50",
          "x-real-ip": "198.51.100.51",
          "cf-connecting-ip": "198.51.100.52",
          "x-vercel-forwarded-for": "198.51.100.53",
        },
        noneProdEnv
      )
    ).toBe("127.0.0.1")

    const noneTestEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "test",
      TRUSTED_PROXY_MODE: "none",
    }
    expect(
      extractClientIp(
        {
          "x-forwarded-for": "198.51.100.1, 192.0.2.77",
        },
        noneTestEnv
      )
    ).toBe("192.0.2.77")

    const noneAuditLocalEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      AUDIT_E2E_LOCAL: "1",
      TRUSTED_PROXY_MODE: "none",
      DATABASE_URL: "postgresql://audit:audit@127.0.0.1:54329/alramlah_audit",
      DATABASE_URL_POOLED:
        "postgresql://audit:audit@127.0.0.1:54329/alramlah_audit",
    }
    expect(
      extractClientIp(
        {
          "x-real-ip": "198.51.100.66",
        },
        noneAuditLocalEnv
      )
    ).toBe("198.51.100.66")

    // 5. Strict production Server Actions & Better Auth trusted origins exclude .vercel.app, while preview includes preview URLs
    const prodVercelEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      NEXT_PUBLIC_APP_URL: "https://alramlahtravels.com",
      BETTER_AUTH_URL: "https://alramlahtravels.com",
      VERCEL_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "al-ramlah-travels.vercel.app",
      VERCEL_URL: "al-ramlah-preview.vercel.app",
      VERCEL_BRANCH_URL: "al-ramlah-branch.vercel.app",
    }
    const prodConfig = buildNextConfig(prodVercelEnv)
    const prodAllowedOrigins =
      prodConfig.experimental?.serverActions?.allowedOrigins ?? []
    expect(prodAllowedOrigins).toContain("alramlahtravels.com")
    expect(prodAllowedOrigins).toContain("www.alramlahtravels.com")
    expect(prodAllowedOrigins).not.toContain("*.vercel.app")
    expect(prodAllowedOrigins).not.toContain("al-ramlah-travels.vercel.app")
    expect(prodAllowedOrigins).not.toContain("al-ramlah-preview.vercel.app")

    const prodTrusted = buildTrustedOrigins(prodVercelEnv)
    expect(prodTrusted).toContain("https://alramlahtravels.com")
    expect(prodTrusted).toContain("https://www.alramlahtravels.com")
    expect(prodTrusted).not.toContain("https://al-ramlah-travels.vercel.app")
    expect(prodTrusted).not.toContain("https://al-ramlah-preview.vercel.app")
    expect(prodTrusted).not.toContain("https://*.vercel.app")

    const previewVercelEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      NEXT_PUBLIC_APP_URL: "https://alramlahtravels.com",
      BETTER_AUTH_URL: "https://alramlahtravels.com",
      VERCEL_ENV: "preview",
      VERCEL_URL: "al-ramlah-git-feat.vercel.app",
      VERCEL_BRANCH_URL: "al-ramlah-branch.vercel.app",
    }
    const previewConfig = buildNextConfig(previewVercelEnv)
    const previewAllowedOrigins =
      previewConfig.experimental?.serverActions?.allowedOrigins ?? []
    expect(previewAllowedOrigins).toContain("al-ramlah-git-feat.vercel.app")
    expect(previewAllowedOrigins).toContain("al-ramlah-branch.vercel.app")

    const previewTrusted = buildTrustedOrigins(previewVercelEnv)
    expect(previewTrusted).toContain("https://al-ramlah-git-feat.vercel.app")
    expect(previewTrusted).toContain("https://al-ramlah-branch.vercel.app")

    // 6. Legacy admin route redirects
    const configuredRedirects = await prodConfig.redirects?.()
    expect(configuredRedirects).toBeDefined()
    expect(configuredRedirects).toContainEqual(
      expect.objectContaining({
        source: "/admin/groups",
        destination: "/admin/inventory",
        permanent: true,
      })
    )
    expect(configuredRedirects).toContainEqual(
      expect.objectContaining({
        source: "/admin/users",
        destination: "/admin/settings?tab=staff",
        permanent: true,
      })
    )

    // 7. Strict production parseEnv() rejects placeholder RESEND_API_KEY and accepts R2_PRIVATE_BUCKET_NAME & TRUSTED_PROXY_MODE
    expect(() =>
      parseEnv(
        makeStrictProdEnv({
          RESEND_API_KEY: "re_audit_placeholder_12345",
        })
      )
    ).toThrow(/RESEND_API_KEY matches a known placeholder/)

    expect(() =>
      parseEnv(
        makeStrictProdEnv({
          RESEND_API_KEY: "re_test_placeholder_abc",
        })
      )
    ).toThrow(/RESEND_API_KEY matches a known placeholder/)

    const validParsed = parseEnv(
      makeStrictProdEnv({
        R2_PRIVATE_BUCKET_NAME: "al-ramlah-private-pii",
        TRUSTED_PROXY_MODE: "vercel",
      })
    )
    expect(validParsed.R2_PRIVATE_BUCKET_NAME).toBe("al-ramlah-private-pii")
    expect(validParsed.TRUSTED_PROXY_MODE).toBe("vercel")
  })

  // covers: AC-2
  it("AC-2: permits /admin/login?change_password=1 with session cookie, locks mutations when mustChangePassword=true, and unmounts sidebar/topbar in AdminDashboardLayout", async () => {
    // 1. proxy() behavior on /admin/login with & without ?change_password=1
    const changePassReq = new NextRequest(
      "https://alramlahtravels.com/admin/login?change_password=1",
      {
        headers: {
          cookie: "__Secure-better-auth.session_token=live_session_token_abc",
        },
      }
    )
    const changePassRes = proxy(changePassReq)
    expect(changePassRes.status).toBe(200)
    expect(changePassRes.status).not.toBe(307)
    expect(changePassRes.status).not.toBe(308)

    const standardLoginReq = new NextRequest(
      "https://alramlahtravels.com/admin/login",
      {
        headers: {
          cookie: "better-auth.session_token=live_session_token_abc",
        },
      }
    )
    const standardLoginRes = proxy(standardLoginReq)
    expect(standardLoginRes.status).toBe(307)
    expect(standardLoginRes.headers.get("location")).toBe(
      "https://alramlahtravels.com/admin"
    )

    // 2. auth-guard & dashboard layout source contracts
    const authGuardSrc = fs.readFileSync(
      path.join(WEB_ROOT, "lib/auth-guard.ts"),
      "utf8"
    )
    expect(authGuardSrc).toContain(
      "export async function requireAdminPageSession()"
    )
    expect(authGuardSrc).toContain(
      "export async function requireSuperAdminPageSession()"
    )
    expect(authGuardSrc).toContain(
      "Forbidden: Mandatory password rotation required before accessing admin resources"
    )

    const layoutSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/admin/(dashboard)/layout.tsx"),
      "utf8"
    )
    expect(layoutSrc).toContain("requireAdminPageSession()")
    expect(layoutSrc).toContain("if (mustChangePassword)")
    expect(layoutSrc).toContain("<MandatoryPasswordChangeGate")

    // 3. Runtime verification of auth-guard & AdminDashboardLayout with mustChangePassword=true
    let mustRotate = true
    vi.resetModules()
    vi.doMock("next/headers", () => ({
      headers: async () => new Headers(),
    }))
    vi.doMock("@/lib/auth", () => ({
      auth: {
        api: {
          getSession: async () => ({
            session: {
              id: "sess-1",
              userId: "usr-1",
              expiresAt: new Date(Date.now() + 3600_000),
            },
            user: {
              id: "usr-1",
              name: "Bootstrap Admin",
              email: "admin@alramlahtravels.com",
              role: "super_admin",
              isActive: true,
              mustChangePassword: mustRotate,
            },
          }),
        },
      },
    }))
    vi.doMock("@/db", () => ({
      db: {
        query: {
          user: {
            findFirst: async () => ({
              id: "usr-1",
              name: "Bootstrap Admin",
              email: "admin@alramlahtravels.com",
              role: "super_admin",
              isActive: true,
              mustChangePassword: mustRotate,
            }),
          },
        },
        delete: () => ({
          where: async () => undefined,
        }),
        execute: async () => ({ rows: [] }),
      },
    }))

    try {
      const authGuardMod = await import("@/lib/auth-guard")
      const pageSession = await authGuardMod.requireAdminPageSession()
      expect(pageSession.user.mustChangePassword).toBe(true)
      const superPageSession = await authGuardMod.requireSuperAdminPageSession()
      expect(superPageSession.user.role).toBe("super_admin")

      await expect(authGuardMod.requireAdmin()).rejects.toThrow(
        "Forbidden: Mandatory password rotation required"
      )
      await expect(authGuardMod.requireSuperAdmin()).rejects.toThrow(
        "Forbidden: Mandatory password rotation required"
      )
      await expect(
        authGuardMod.getAuthenticatedAdminOrNull(new Headers())
      ).rejects.toThrow("Forbidden: Mandatory password rotation required")

      mustRotate = false
      vi.resetModules()
      const rotatedGuardMod = await import("@/lib/auth-guard")
      const okSuper = await rotatedGuardMod.requireSuperAdmin()
      expect(okSuper.user.mustChangePassword).toBe(false)

      // Verify AdminDashboardLayout unmounts AdminSidebar/AdminTopbar & children when mustChangePassword=true
      vi.resetModules()
      vi.doMock("@/lib/auth-guard", () => ({
        requireAdminPageSession: async () => ({
          session: {
            id: "sess-2",
            userId: "usr-1",
            expiresAt: new Date(Date.now() + 3600_000),
          },
          user: {
            id: "usr-1",
            name: "Bootstrap Admin",
            email: "admin@alramlahtravels.com",
            role: "super_admin",
            isActive: true,
            mustChangePassword: true,
          },
        }),
      }))
      const layoutMod = await import("@/app/admin/(dashboard)/layout")
      const gatedElement = await layoutMod.default({
        children: React.createElement("div", null, "__BLOCKED_ADMIN_CHILDREN__"),
      })
      const gatedHtml = renderToStaticMarkup(gatedElement)
      expect(gatedHtml).toContain("/admin/login?change_password=1")
      expect(gatedHtml).not.toContain("__BLOCKED_ADMIN_CHILDREN__")
      expect(gatedHtml).not.toContain('href="/admin/desk"')
      expect(gatedHtml).not.toContain('href="/admin/studio"')
    } finally {
      vi.doUnmock("next/headers")
      vi.doUnmock("@/lib/auth")
      vi.doUnmock("@/db")
      vi.doUnmock("@/lib/auth-guard")
      vi.resetModules()
    }
  })

  // covers: AC-3
  it("AC-3: enforces super_admin on Studio/Settings/ConfigHealth, strips wholesale/rateHints/IBAN for staff, and hides Studio mutation controls when isSuperAdmin=false", () => {
    // 1. All 10 Studio mutations in app/actions/groups.ts enforce requireSuperAdmin()
    const groupsSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/actions/groups.ts"),
      "utf8"
    )
    const studioMutations = [
      "upsertGroupPackage",
      "upsertGroupPackageWithBatches",
      "toggleGroupPackageActive",
      "deleteGroupPackage",
      "upsertGroupDeparture",
      "cloneGroupDepartureBatch",
      "deleteGroupDeparture",
      "upsertGroupTicket",
      "toggleGroupTicketActive",
      "deleteGroupTicket",
    ] as const
    for (const fnName of studioMutations) {
      const fnIdx = groupsSrc.indexOf(`export async function ${fnName}(`)
      expect(fnIdx, `Missing export ${fnName}`).toBeGreaterThan(-1)
      const fnHead = groupsSrc.slice(fnIdx, fnIdx + 220)
      expect(fnHead, `${fnName} must enforce requireSuperAdmin()`).toContain(
        "await requireSuperAdmin()"
      )
    }

    // 2. getSystemConfigHealthAction in app/actions/catalog.ts enforces requireSuperAdmin()
    const catalogActionsSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/actions/catalog.ts"),
      "utf8"
    )
    expect(catalogActionsSrc).toMatch(
      /export async function getSystemConfigHealthAction[\s\S]{0,180}await requireSuperAdmin\(\)/
    )

    // 3. Settings page enforces requireSuperAdminPageSession() & redacts officialIban
    const settingsPageSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/admin/(dashboard)/settings/page.tsx"),
      "utf8"
    )
    expect(settingsPageSrc).toContain("requireSuperAdminPageSession()")
    expect(settingsPageSrc).toContain(
      "officialIban: isSuperAdmin ? settings.officialIban : null"
    )

    // 4. Catalog page redacts all *Sar rates, suppliers, transportRates & sarToPkrRate (V2 48-table schema)
    const catalogPageSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/admin/(dashboard)/catalog/page.tsx"),
      "utf8"
    )
    expect(catalogPageSrc).toContain("defaultRateSar: 0")
    expect(catalogPageSrc).toContain("ziyaratRateSar: 0")
    expect(catalogPageSrc).toContain("sharedBusRateSarPerPax: 0")
    expect(catalogPageSrc).toContain("terminalParkingFeeSar: 0")
    expect(catalogPageSrc).toContain(
      "priceSar: isSuperAdmin ? cardToSar(shortCard, 470) : 0"
    )
    expect(catalogPageSrc).toContain(
      "withoutMasarPriceSar: isSuperAdmin ? cardToSar(shortCard, 470) : null"
    )
    expect(catalogPageSrc).toContain(
      "sarToPkrRate={isSuperAdmin ? sarToPkrRate : 0}"
    )

    // 5. Application detail dossier redacts rateHints, supplier, net*Pkr & *Sar tariffs (V2 48-table schema)
    const appDetailSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/admin/(dashboard)/applications/[id]/page.tsx"),
      "utf8"
    )
    expect(appDetailSrc).toContain("const rateHints = isSuperAdmin")
    expect(appDetailSrc).toContain("supplierNetCostPkr: 0")
    expect(appDetailSrc).toContain("commissionPkr: 0")
    expect(appDetailSrc).toContain("netAdultPkr: null")
    expect(appDetailSrc).toContain("netChildPkr: null")
    expect(appDetailSrc).toContain("defaultRateSar: 0")
    expect(appDetailSrc).toContain("sharedBusRateSarPerPax: 0")

    // 6. Command lookup action masks supplier identity & net costs for staff
    const cmdLookupSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/actions/command-lookup.ts"),
      "utf8"
    )
    expect(cmdLookupSrc).toMatch(
      /supplierName:\s*isSuperAdmin\s*\?\s*row\.supplierName\s*\|\|\s*"Al Ramlah Group Inventory"\s*:\s*"Al Ramlah Group Inventory"/
    )
    expect(cmdLookupSrc).toMatch(
      /supplierName:\s*isSuperAdmin\s*\?\s*row\.supplierName\s*\|\|\s*"Al Ramlah Group Ticket"\s*:\s*"Al Ramlah Group Ticket"/
    )
    expect(cmdLookupSrc).toContain(
      'isSuperAdmin ? row.supplierCodePrefix || "GRP" : "GRP"'
    )
    expect(cmdLookupSrc).toContain(
      'isSuperAdmin ? row.supplierCodePrefix || "TKT" : "TKT"'
    )
    expect(cmdLookupSrc).toContain("netSharingPkr: isSuperAdmin ? netSharing : 0")
    expect(cmdLookupSrc).toContain("commissionPkr: isSuperAdmin ? commission : 0")
    expect(cmdLookupSrc).toContain("netSharingPkr: isSuperAdmin ? netAdult : 0")
    expect(cmdLookupSrc).toContain("commissionPkr: isSuperAdmin ? margin : 0")

    // 7. Studio UI workbenches hide mutation controls & wholesale profit when isSuperAdmin={false}
    const pkgFixture = makeStudioPackageFixture()
    const pkgStaffHtml = renderToStaticMarkup(
      React.createElement(PackageWorkbenchClient, {
        initialPackages: [pkgFixture],
        airlines: [{ id: pkgFixture.airlineId!, name: "Saudia", iataCode: "SV" }],
        hotels: [],
        departureCities: [
          {
            id: "55555555-5555-4555-8555-555555555555",
            cityName: "Lahore",
            airportCode: "LHE",
          },
        ],
        todayPktIso: "2026-11-24",
        isSuperAdmin: false,
      })
    )
    expect(pkgStaffHtml).toContain(pkgFixture.title)
    expect(pkgStaffHtml).not.toContain("New Manual Package")
    expect(pkgStaffHtml).not.toContain('role="switch"')
    expect(pkgStaffHtml).not.toContain(`Delete ${pkgFixture.title}`)
    expect(pkgStaffHtml).not.toContain("Secret Wholesale Supplier")
    expect(pkgStaffHtml).not.toContain("Net PKR")

    const pkgSuperHtml = renderToStaticMarkup(
      React.createElement(PackageWorkbenchClient, {
        initialPackages: [pkgFixture],
        airlines: [{ id: pkgFixture.airlineId!, name: "Saudia", iataCode: "SV" }],
        hotels: [],
        departureCities: [
          {
            id: "55555555-5555-4555-8555-555555555555",
            cityName: "Lahore",
            airportCode: "LHE",
          },
        ],
        todayPktIso: "2026-11-24",
        isSuperAdmin: true,
      })
    )
    expect(pkgSuperHtml).toContain("New Manual Package")
    expect(pkgSuperHtml).toContain('role="switch"')
    expect(pkgSuperHtml).toContain(`Delete ${pkgFixture.title}`)
    expect(pkgSuperHtml).toContain("Secret Wholesale Supplier")
    expect(pkgSuperHtml).toContain("Net PKR")

    const ticketFixture = makeGroupTicketFixture()
    const ticketStaffHtml = renderToStaticMarkup(
      React.createElement(GroupTicketsWorkbenchClient, {
        initialTickets: [ticketFixture],
        airlines: [{ id: ticketFixture.airlineId!, name: "Saudia", iataCode: "SV" }],
        departureCities: [
          {
            id: "55555555-5555-4555-8555-555555555555",
            cityName: "Lahore",
            airportCode: "LHE",
          },
        ],
        todayPktIso: "2026-11-24",
        isSuperAdmin: false,
      })
    )
    expect(ticketStaffHtml).toContain(ticketFixture.ticketCode)
    expect(ticketStaffHtml).not.toContain("New Ticket Block")
    expect(ticketStaffHtml).not.toContain('role="switch"')
    expect(ticketStaffHtml).not.toContain(
      `Edit ticket ${ticketFixture.ticketCode}`
    )
    expect(ticketStaffHtml).not.toContain(
      `Delete ticket ${ticketFixture.ticketCode}`
    )
    expect(ticketStaffHtml).not.toContain("All Suppliers")
    expect(ticketStaffHtml).not.toContain("STS")
    expect(ticketStaffHtml).not.toContain("142,000")

    const ticketSuperHtml = renderToStaticMarkup(
      React.createElement(GroupTicketsWorkbenchClient, {
        initialTickets: [ticketFixture],
        airlines: [{ id: ticketFixture.airlineId!, name: "Saudia", iataCode: "SV" }],
        departureCities: [
          {
            id: "55555555-5555-4555-8555-555555555555",
            cityName: "Lahore",
            airportCode: "LHE",
          },
        ],
        todayPktIso: "2026-11-24",
        isSuperAdmin: true,
      })
    )
    expect(ticketSuperHtml).toContain("New Ticket Block")
    expect(ticketSuperHtml).toContain('role="switch"')
    expect(ticketSuperHtml).toContain(`Edit ticket ${ticketFixture.ticketCode}`)
    expect(ticketSuperHtml).toContain(
      `Delete ticket ${ticketFixture.ticketCode}`
    )
    expect(ticketSuperHtml).toContain("STS")
    expect(ticketSuperHtml).toContain("142,000")
  })

  // covers: AC-4
  it("AC-4: splits R2 private vs public buckets, falls back on NoSuchKey, enforces media proxy headers, deletes SVG/HTML polyglots, and rejects >10MB vendor-sync", async () => {
    const prevEnv = {
      R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
      R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
      R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
      R2_PRIVATE_BUCKET_NAME: process.env.R2_PRIVATE_BUCKET_NAME,
      R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
      VENDOR_SYNC_TOKEN: process.env.VENDOR_SYNC_TOKEN,
    }

    const validJpegBytes = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ])
    const validPngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ])
    const validPdfBytes = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8")
    const polyglotSvgBytes = Buffer.from(
      "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
      "utf8"
    )
    const polyglotHtmlBytes = Buffer.from(
      "<!DOCTYPE html><html><script>alert(1)</script></html>",
      "utf8"
    )

    const tempFallbackKey = "passports/test.jpg"

    try {
      process.env.R2_ACCOUNT_ID = "cf_acc_test_slice_a"
      process.env.R2_ACCESS_KEY_ID = "cf_access_test_slice_a"
      process.env.R2_SECRET_ACCESS_KEY = "cf_secret_test_slice_a"
      process.env.R2_BUCKET_NAME = "alramlah-public-bucket"
      process.env.R2_PRIVATE_BUCKET_NAME = "alramlah-private-bucket"
      process.env.R2_PUBLIC_URL = "https://r2.alramlahtravels.com"

      const putCalls: Array<{ bucket?: string; key?: string }> = []
      const getCalls: Array<{ bucket?: string; key?: string }> = []
      const deleteCalls: Array<{ bucket?: string; keys: string[] }> = []

      const storedObjects = new Map<string, Buffer>([
        ["alramlah-public-bucket/passports/legacy-doc.pdf", validPdfBytes],
        ["alramlah-private-bucket/receipts/fake.jpg", polyglotSvgBytes],
        ["alramlah-private-bucket/receipts/fake-html.jpg", polyglotHtmlBytes],
        ["alramlah-private-bucket/receipts/valid-jpg.jpg", validJpegBytes],
        ["alramlah-private-bucket/receipts/valid-png.png", validPngBytes],
        ["alramlah-private-bucket/receipts/valid-pdf.pdf", validPdfBytes],
      ])

      const fakeS3Client: R2S3ClientLike = {
        async send(command) {
          if (command instanceof PutObjectCommand) {
            putCalls.push({
              bucket: command.input.Bucket,
              key: command.input.Key,
            })
            return { ETag: '"mock-etag"' }
          }
          if (command instanceof GetObjectCommand) {
            const bucket = command.input.Bucket ?? ""
            const key = command.input.Key ?? ""
            getCalls.push({ bucket, key })
            const bytes = storedObjects.get(`${bucket}/${key}`)
            if (!bytes) {
              const err = new Error("NoSuchKey") as Error & {
                name: string
                $metadata: { httpStatusCode: number }
              }
              err.name = "NoSuchKey"
              err.$metadata = { httpStatusCode: 404 }
              throw err
            }
            return {
              Body: bytes,
              ContentLength: bytes.byteLength,
              ContentType: "application/octet-stream",
            }
          }
          if (command instanceof DeleteObjectsCommand) {
            const bucket = command.input.Bucket ?? ""
            const keys = (command.input.Delete?.Objects ?? [])
              .map((o) => o.Key)
              .filter((k): k is string => Boolean(k))
            deleteCalls.push({ bucket, keys })
            return {
              Deleted: keys.map((Key) => ({ Key })),
              Errors: [],
            }
          }
          return {}
        },
      }

      setR2S3ClientOverrideForTests(fakeS3Client)

      // 1. Private prefixes route PutObjectCommand to R2_PRIVATE_BUCKET_NAME; public prefixes route to R2_BUCKET_NAME
      const passportPut = await uploadAssetToR2(
        "passports/app-1/doc.pdf",
        validPdfBytes,
        "application/pdf"
      )
      expect(passportPut.provider).toBe("cloudflare_r2")
      expect(passportPut.url).toBe("/api/media/passports/app-1/doc.pdf")

      await uploadAssetToR2(
        "receipts/app-1/slip.jpg",
        validJpegBytes,
        "image/jpeg"
      )
      await uploadAssetToR2(
        "cms/hero-slides/banner.jpg",
        validJpegBytes,
        "image/jpeg"
      )
      await uploadAssetToR2(
        "hotels/makkah-view.jpg",
        validJpegBytes,
        "image/jpeg"
      )

      expect(putCalls).toEqual([
        {
          bucket: "alramlah-private-bucket",
          key: "passports/app-1/doc.pdf",
        },
        {
          bucket: "alramlah-private-bucket",
          key: "receipts/app-1/slip.jpg",
        },
        {
          bucket: "alramlah-public-bucket",
          key: "cms/hero-slides/banner.jpg",
        },
        {
          bucket: "alramlah-public-bucket",
          key: "hotels/makkah-view.jpg",
        },
      ])

      // 2. readR2ObjectHeaderBytes retries R2_BUCKET_NAME on NoSuchKey from R2_PRIVATE_BUCKET_NAME
      const legacyHeader = await readR2ObjectHeaderBytes(
        "passports/legacy-doc.pdf",
        64
      )
      expect(legacyHeader).not.toBeNull()
      expect(legacyHeader?.headerBytes.subarray(0, 5).toString("ascii")).toBe(
        "%PDF-"
      )
      expect(getCalls).toEqual([
        { bucket: "alramlah-private-bucket", key: "passports/legacy-doc.pdf" },
        { bucket: "alramlah-public-bucket", key: "passports/legacy-doc.pdf" },
      ])

      // 3. DeleteObjectsCommand routes private keys to R2_PRIVATE_BUCKET_NAME and public keys to R2_BUCKET_NAME
      await deleteR2Objects([
        "passports/app-1/doc.pdf",
        "cms/hero-slides/banner.jpg",
      ])
      expect(deleteCalls).toContainEqual({
        bucket: "alramlah-private-bucket",
        keys: ["passports/app-1/doc.pdf"],
      })
      expect(deleteCalls).toContainEqual({
        bucket: "alramlah-public-bucket",
        keys: ["cms/hero-slides/banner.jpg"],
      })

      // 4. verifyManagedR2AssetIntegrity rejects HTML/SVG polyglots and deletes them, rejects wrong prefix, accepts JPEG/PNG/PDF
      deleteCalls.length = 0
      const svgReject = await verifyManagedR2AssetIntegrity(
        "receipts/fake.jpg",
        {
          allowedMimes: RECEIPT_ALLOWED_MIMES,
          maxBytes: 10 * 1024 * 1024,
          requiredPrefix: "receipts/",
        }
      )
      expect(svgReject.ok).toBe(false)
      if (!svgReject.ok) {
        expect(svgReject.reason).toBe("mime")
      }
      expect(deleteCalls).toContainEqual({
        bucket: "alramlah-private-bucket",
        keys: ["receipts/fake.jpg"],
      })

      deleteCalls.length = 0
      const htmlReject = await verifyManagedR2AssetIntegrity(
        "receipts/fake-html.jpg",
        {
          allowedMimes: RECEIPT_ALLOWED_MIMES,
          maxBytes: 10 * 1024 * 1024,
          requiredPrefix: "receipts/",
        }
      )
      expect(htmlReject.ok).toBe(false)
      if (!htmlReject.ok) {
        expect(htmlReject.reason).toBe("mime")
      }
      expect(deleteCalls).toContainEqual({
        bucket: "alramlah-private-bucket",
        keys: ["receipts/fake-html.jpg"],
      })

      const wrongPrefix = await verifyManagedR2AssetIntegrity("cms/hero.jpg", {
        allowedMimes: RECEIPT_ALLOWED_MIMES,
        maxBytes: 10 * 1024 * 1024,
        requiredPrefix: "receipts/",
      })
      expect(wrongPrefix.ok).toBe(false)
      if (!wrongPrefix.ok) {
        expect(wrongPrefix.reason).toBe("prefix")
      }

      for (const validKey of [
        "receipts/valid-jpg.jpg",
        "receipts/valid-png.png",
        "receipts/valid-pdf.pdf",
      ]) {
        const validResult = await verifyManagedR2AssetIntegrity(validKey, {
          allowedMimes: RECEIPT_ALLOWED_MIMES,
          maxBytes: 10 * 1024 * 1024,
          requiredPrefix: "receipts/",
        })
        expect(validResult, `${validKey} should pass magic-byte verification`).toEqual({
          ok: true,
          key: validKey,
        })
      }

      // 5. evaluateSystemConfigHealth surfaces R2_PRIVATE_BUCKET_NAME & isolation note
      const isolatedHealth = evaluateSystemConfigHealth(makeStrictProdEnv({
        R2_BUCKET_NAME: "alramlah-public",
        R2_PRIVATE_BUCKET_NAME: "alramlah-private",
      }))
      const isolatedR2 = isolatedHealth.subsystems.find((s) => s.id === "r2")
      expect(isolatedR2).toBeDefined()
      const isolatedPrivCheck = isolatedR2?.checks.find(
        (c) => c.key === "R2_PRIVATE_BUCKET_NAME"
      )
      expect(isolatedPrivCheck?.configured).toBe(true)
      expect(isolatedR2?.summaryNote).toContain("isolated private")

      const unisolatedHealth = evaluateSystemConfigHealth(makeStrictProdEnv({
        R2_BUCKET_NAME: "alramlah-shared",
        R2_PRIVATE_BUCKET_NAME: "alramlah-shared",
      }))
      const unisolatedR2 = unisolatedHealth.subsystems.find(
        (s) => s.id === "r2"
      )
      expect(
        unisolatedR2?.checks.find((c) => c.key === "R2_PRIVATE_BUCKET_NAME")
          ?.configured
      ).toBe(false)
      expect(unisolatedR2?.summaryNote).toContain("R2_PRIVATE_BUCKET_NAME")

      // 6. GET /api/media/passports/test.jpg returns X-Robots-Tag and Referrer-Policy: no-referrer
      setR2S3ClientOverrideForTests(null)
      delete process.env.R2_ACCOUNT_ID
      delete process.env.R2_ACCESS_KEY_ID
      delete process.env.R2_SECRET_ACCESS_KEY

      setRouteAdminVerifierForTests(() => ({
        ok: false,
        status: 401,
        error: "Unauthorized",
      }))
      const unauthMediaRes = await mediaGetHandler(
        new NextRequest("http://127.0.0.1:3000/api/media/passports/test.jpg"),
        { params: Promise.resolve({ key: ["passports", "test.jpg"] }) }
      )
      expect(unauthMediaRes.status).toBe(401)
      expect(unauthMediaRes.headers.get("X-Robots-Tag")).toBe(
        "noindex, nofollow, noarchive, nosnippet"
      )
      expect(unauthMediaRes.headers.get("Referrer-Policy")).toBe("no-referrer")

      await writeLocalFallbackObject(
        tempFallbackKey,
        validJpegBytes,
        "image/jpeg"
      )
      const signedMediaPath = createSignedMediaProxyUrl(tempFallbackKey, {
        ttlSeconds: 300,
      })
      const signedMediaRes = await mediaGetHandler(
        new NextRequest(`http://127.0.0.1:3000${signedMediaPath}`),
        { params: Promise.resolve({ key: ["passports", "test.jpg"] }) }
      )
      expect(signedMediaRes.status).toBe(200)
      expect(signedMediaRes.headers.get("X-Robots-Tag")).toBe(
        "noindex, nofollow, noarchive, nosnippet"
      )
      expect(signedMediaRes.headers.get("Referrer-Policy")).toBe("no-referrer")
      expect(signedMediaRes.headers.get("X-Content-Type-Options")).toBe(
        "nosniff"
      )

      // 7. POST /api/admin/vendor-sync enforces 10MB body limit (413) with valid bearer token
      const syncToken = "slice_a_vendor_sync_bearer_token_123456"
      process.env.VENDOR_SYNC_TOKEN = syncToken
      clearMemoryRateLimitsForTests()

      const declaredTooBigRes = await vendorSyncPostHandler(
        new NextRequest("http://127.0.0.1:3000/api/admin/vendor-sync", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${syncToken}`,
            "Content-Type": "application/json",
            "Content-Length": String(10 * 1024 * 1024 + 1),
          },
          body: "{}",
        })
      )
      expect(declaredTooBigRes.status).toBe(413)

      const actualOversizedBody = "a".repeat(10 * 1024 * 1024 + 64)
      const actualTooBigRes = await vendorSyncPostHandler(
        new NextRequest("http://127.0.0.1:3000/api/admin/vendor-sync", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${syncToken}`,
            "Content-Type": "application/json",
          },
          body: actualOversizedBody,
        })
      )
      expect(actualTooBigRes.status).toBe(413)
    } finally {
      setR2S3ClientOverrideForTests(null)
      setRouteAdminVerifierForTests(null)
      clearMemoryRateLimitsForTests()
      await deleteLocalFallbackObject(tempFallbackKey).catch(() => undefined)
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) {
          delete process.env[k]
        } else {
          process.env[k] = v
        }
      }
    }
  })

  // covers: AC-5
  it("AC-5: enforces assertSafeHttpSyncTarget guard, scrubs literal ck_ secrets from MCP configs, and verifies retired scripts stay deleted", () => {
    // 1. assertSafeHttpSyncTarget
    expect(
      assertSafeHttpSyncTarget("http://localhost:3000/api/admin/vendor-sync", [])
    ).toEqual({
      hostname: "localhost",
      isLocal: true,
    })

    expect(() =>
      assertSafeHttpSyncTarget(
        "https://alramlahtravels.com/api/admin/vendor-sync",
        []
      )
    ).toThrow(UnsafeScriptTargetError)

    expect(
      assertSafeHttpSyncTarget(
        "https://alramlahtravels.com/api/admin/vendor-sync",
        ["node", "sync-vendors.ts", "--confirm-target=alramlahtravels.com"]
      )
    ).toEqual({
      hostname: "alramlahtravels.com",
      isLocal: false,
    })

    // 2. Zero literal ck_ Composio keys across web/.mcp.json and (when in full monorepo workspace) parent MCP configs
    const webMcpPath = path.join(WEB_ROOT, ".mcp.json")
    const parentWorkspaceMcpPaths = [
      path.join(REPO_ROOT, ".mcp.json"),
      path.join(REPO_ROOT, ".gemini/settings.json"),
      path.join(
        REPO_ROOT,
        ".agents/plugins/al-ramlah-workspace/mcp_config.json"
      ),
    ]
    const hasParentWorkspace =
      fs.existsSync(path.join(REPO_ROOT, "AGENTS.md")) &&
      fs.existsSync(path.join(REPO_ROOT, ".agents"))

    const mcpPaths = [
      webMcpPath,
      ...(hasParentWorkspace
        ? parentWorkspaceMcpPaths
        : parentWorkspaceMcpPaths.filter((cfgPath) => fs.existsSync(cfgPath))),
    ]
    for (const cfgPath of mcpPaths) {
      expect(fs.existsSync(cfgPath), `Missing MCP config: ${cfgPath}`).toBe(
        true
      )
      const raw = fs.readFileSync(cfgPath, "utf8")
      expect(raw).not.toMatch(/ck_[A-Za-z0-9_-]{6,}/)
      expect(raw).toContain("${AL_RAMLAH_COMPOSIO_CONSUMER_KEY}")
    }

    // 3. Retired unsafe standalone scripts remain deleted
    const retiredScripts = [
      "scripts/db-package-cleanup.ts",
      "scripts/sync-phase3-columns.ts",
      "scripts/sync-slice40-schema.ts",
    ]
    for (const relPath of retiredScripts) {
      expect(
        fs.existsSync(path.join(WEB_ROOT, relPath)),
        `Retired script should not exist: ${relPath}`
      ).toBe(false)
    }
  })
})
