// covers: AC-5, AC-6
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { sanitizeHomePlannerCatalog } from "@/components/seo/trust-home-overview"
import {
  extractPgErrorCode,
  inspectPgErrorCodeForDiagnostics,
} from "@/lib/domain/pg-error-diagnostics"
import { isDirtyVendorBatchCode } from "@/lib/domain/vendor-registry"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"
import { buildMaskedBatchCode } from "@/lib/v2-engine/v2-sync-bridge"
import { maskVendorCodePrefix } from "@/lib/v2-engine/vendor-policy"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

describe("Spec 0062 (AC-5, AC-6): Public Visa SAR Redaction, Server Action Security & Staff Vendor Masking", () => {
  // covers: AC-5
  it("sanitizeHomePlannerCatalog strips all 6 wholesale visa *Sar columns and updatedByUserId while keeping pricePkr", () => {
    const rawVisa = {
      id: "visa-short-30",
      tier: "short_term" as const,
      label: "Up to 30 Days Saudi Umrah E-Visa",
      maxDays: 30,
      pricePkr: 48_000,
      notes: "Includes insurance",
      updatedAt: new Date("2026-12-20T00:00:00Z"),
      priceSar: 640,
      withoutMasarPriceSar: 490,
      withMasar10DaysSar: 610,
      withMasar15DaysSar: 640,
      withMasar21DaysSar: 690,
      withMasar28DaysSar: 750,
      updatedByUserId: "user-super-admin-01",
    }

    const sanitized = sanitizeHomePlannerCatalog({
      visaRates: [rawVisa],
      hotels: [],
      vehicles: [],
      transportSectors: [],
      ziyaratPlaces: [],
      airlines: [],
      departureCities: [],
    })

    expect(sanitized.visaRates).toHaveLength(1)
    const projected = sanitized.visaRates[0] as unknown as Record<string, unknown>
    expect(projected.pricePkr).toBe(48_000)
    expect(projected.tier).toBe("short_term")
    expect(projected.label).toBe("Up to 30 Days Saudi Umrah E-Visa")

    for (const forbidden of [
      "priceSar",
      "withoutMasarPriceSar",
      "withMasar10DaysSar",
      "withMasar15DaysSar",
      "withMasar21DaysSar",
      "withMasar28DaysSar",
      "updatedByUserId",
    ]) {
      expect(forbidden in projected).toBe(false)
      expect(projected[forbidden]).toBeUndefined()
    }
  })

  // covers: AC-5
  it("custom-umrah/page.tsx selects zero wholesale visa *Sar columns", () => {
    const pageSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/(public)/custom-umrah/page.tsx"),
      "utf8"
    )
    for (const sarField of [
      "priceSar",
      "withoutMasarPriceSar",
      "withMasar10DaysSar",
      "withMasar15DaysSar",
      "withMasar21DaysSar",
      "withMasar28DaysSar",
      "updatedByUserId",
    ]) {
      expect(pageSrc).not.toContain(`visaRates.${sarField}`)
    }
  })

  // covers: AC-6
  it("removes inspectPgErrorCodeForDiagnostics and recalculateSupplierInventoryInCatalogTx from 'use server' catalog.ts and unwraps nested PG codes via pure lib", () => {
    const catalogSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/actions/catalog.ts"),
      "utf8"
    )
    expect(catalogSrc).not.toMatch(
      /export\s+(async\s+)?function\s+inspectPgErrorCodeForDiagnostics/
    )
    expect(catalogSrc).not.toContain("recalculateSupplierInventoryInCatalogTx")

    const directErr = { code: "23505" }
    expect(extractPgErrorCode(directErr)).toBe("23505")
    expect(inspectPgErrorCodeForDiagnostics(directErr)).toBe("23505")

    const nestedErr = {
      message: "drizzle wrapper",
      cause: {
        cause: {
          originalError: { code: "23503" },
        },
      },
    }
    expect(extractPgErrorCode(nestedErr)).toBe("23503")
    expect(inspectPgErrorCodeForDiagnostics(nestedErr)).toBe("23503")

    expect(inspectPgErrorCodeForDiagnostics(new Error("non-pg"))).toBeNull()
    expect(inspectPgErrorCodeForDiagnostics(null)).toBeNull()

    // Strict 5-char SQLSTATE validation on both candidate.code and originalError.code (Nit 1)
    expect(extractPgErrorCode({ code: "55P04" })).toBe("55P04")
    expect(extractPgErrorCode({ code: "ERR_BAD" })).toBeNull()
    expect(extractPgErrorCode({ code: "1234" })).toBeNull()
    expect(extractPgErrorCode({ code: "abcde" })).toBeNull()
    expect(extractPgErrorCode({ originalError: { code: "INVALID" } })).toBeNull()
    expect(extractPgErrorCode({ originalError: { code: "22P02" } })).toBe("22P02")
  })

  // covers: AC-4, AC-6
  it("enforces Tier-0 snapshot passing, role-safe masking, canonical sanitizer reuse, and commission capability hygiene across server callers", () => {
    const voucherPageSrc = fs.readFileSync(
      path.join(
        WEB_ROOT,
        "app/admin/(dashboard)/applications/[id]/voucher/page.tsx"
      ),
      "utf8"
    )
    expect(voucherPageSrc).toContain("inquirySnapshotJson")
    expect(voucherPageSrc).toContain("sanitizeInquirySnapshotForRole")
    expect(voucherPageSrc).toContain("maskPublicVendorCode")

    const commandLookupSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/actions/command-lookup.ts"),
      "utf8"
    )
    expect(commandLookupSrc).toContain("captureGroupTicketSnapshotTx")
    expect(commandLookupSrc).toContain("captureGroupPackageSnapshotTx")

    const appDetailPageSrc = fs.readFileSync(
      path.join(
        WEB_ROOT,
        "app/admin/(dashboard)/applications/[id]/page.tsx"
      ),
      "utf8"
    )
    expect(appDetailPageSrc).toContain("sanitizeInquirySnapshotForStaff")
    expect(appDetailPageSrc).toContain(
      "isSuperAdmin ? superAdminInquirySnapshot : null"
    )
    expect(appDetailPageSrc).not.toContain(
      "sanitizeApplicationInquirySnapshotForRole"
    )

    const vendorSyncActionSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/actions/vendor-sync.ts"),
      "utf8"
    )
    const catalogActionSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/actions/catalog.ts"),
      "utf8"
    )
    expect(vendorSyncActionSrc).not.toMatch(
      /existingSupplier\.vendorAdapter\s*===\s*"jinnah_mcp"/
    )
    expect(catalogActionSrc).not.toMatch(
      /updated\.vendorAdapter\s*===\s*"jinnah_mcp"/
    )
  })

  // covers: AC-6
  it("maskPublicVendorCode masks all SQL-aligned vendor prefixes cleanly (incl. RHM-, UP-, UG-, UPV-, UPK-, TFC-, JNH-, SAR-)", () => {
    expect(maskPublicVendorCode("RHM-100")).toBe("ART-100")
    expect(maskPublicVendorCode("RAHIMIA-200")).toBe("ART-200")
    expect(maskPublicVendorCode("FUP-300")).toBe("ART-300")
    expect(maskPublicVendorCode("UP-400")).toBe("ART-400")
    expect(maskPublicVendorCode("UG-500")).toBe("ART-500")
    expect(maskPublicVendorCode("UPV-600")).toBe("ART-600")
    expect(maskPublicVendorCode("UPK-700")).toBe("ART-700")
    expect(maskPublicVendorCode("TFC-800")).toBe("ART-800")
    expect(maskPublicVendorCode("JNH-900")).toBe("ART-900")
    expect(maskPublicVendorCode("SAR-101")).toBe("ART-101")
    expect(maskPublicVendorCode("saer-102")).toBe("ART-102")
    expect(maskPublicVendorCode("upsky-103")).toBe("ART-103")
    expect(maskPublicVendorCode("jinnah-104")).toBe("ART-104")
    expect(maskPublicVendorCode("ART-999")).toBe("ART-999")
    expect(maskPublicVendorCode("")).toBe("")
    expect(maskPublicVendorCode(null)).toBe("")
  })

  // covers: AC-6
  it("prevents and neutralizes embedded ART-<VENDOR>-PORTAL batch code leaks across writer and reader guards", () => {
    const generated = buildMaskedBatchCode(
      "sup-saer-01",
      "saer-flight-portal_6a47f3cfcb7e30814815e0c8_12345"
    )
    expect(generated).toMatch(/^ART-UF-[A-F0-9]{8}$/)
    expect(generated).not.toMatch(/SAER|PORTAL|JINNAH|SKYPASS|UPSKY|TFC|KPT/i)

    expect(
      maskPublicVendorCode("ART-SAER-FLIGHT-PORTAL-6A47F-98EA52EA")
    ).toBe("ART-UF-98EA52EA")
    expect(
      maskVendorCodePrefix("ART-SAER-FLIGHT-PORTAL-6A47F-98EA52EA")
    ).toBe("ART-UF-98EA52EA")
    expect(
      maskPublicVendorCode("SAER-FLIGHT-PORTAL-6A47F-98EA52EA")
    ).toBe("ART-UF-98EA52EA")
    expect(
      maskPublicVendorCode("ART-JINNAH-PKG-99-ABCD1234")
    ).toBe("ART-UF-ABCD1234")
    expect(maskPublicVendorCode("ART-UF-SKY1")).toBe("ART-UF-SKY1")
    expect(maskPublicVendorCode("ART-UF-98EA52EA")).toBe("ART-UF-98EA52EA")
    expect(maskPublicVendorCode("ART-TK-EEC0C1CD")).toBe("ART-TK-EEC0C1CD")

    expect(
      isDirtyVendorBatchCode("ART-SAER-FLIGHT-PORTAL-6A47F-98EA52EA")
    ).toBe(true)
    expect(isDirtyVendorBatchCode("SAER-1234")).toBe(true)
    expect(isDirtyVendorBatchCode("ART-UF-98EA52EA")).toBe(false)
    expect(isDirtyVendorBatchCode("ART-UF-SKY1")).toBe(false)
    expect(isDirtyVendorBatchCode("ART-TK-EEC0C1CD")).toBe(false)
  })
})
