import { afterEach, describe, expect, it } from "vitest"
import {
  createPresignedUploadUrl,
  createSignedMediaProxyUrl,
  deleteR2Objects,
  setR2S3ClientOverrideForTests,
  uploadAssetToR2,
} from "@/lib/storage/r2"
import { startAiOpenRouterFake } from "../fakes/ai-openrouter.fake"
import { createR2S3Fake } from "../fakes/r2-s3.fake"

describe("Hermetic Local Contract Fakes Verification (T-039)", () => {
  const originalFetch = globalThis.fetch
  const savedEnv = {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
  }

  afterEach(() => {
    globalThis.fetch = originalFetch
    setR2S3ClientOverrideForTests(null)
    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = val
      }
    }
  })

  it("1. r2-s3.fake.ts segregates private PII prefixes from public CDN keys and verifies presigns", async () => {
    const r2Fake = createR2S3Fake()
    setR2S3ClientOverrideForTests(r2Fake)
    process.env.R2_ACCOUNT_ID = "audit-r2-acct"
    process.env.R2_ACCESS_KEY_ID = "audit_r2_key"
    process.env.R2_SECRET_ACCESS_KEY = "audit_r2_secret"
    process.env.R2_BUCKET_NAME = "audit-local-bucket"
    process.env.R2_PUBLIC_URL = "https://pub-audit.r2.dev"

    const passportUpload = await uploadAssetToR2(
      "passports/pilgrim-scan.jpg",
      Buffer.from([0xff, 0xd8, 0xff]),
      "image/jpeg"
    )
    expect(passportUpload.url).toBe("/api/media/passports/pilgrim-scan.jpg")
    expect(r2Fake.privateObjects.has("passports/pilgrim-scan.jpg")).toBe(true)
    expect(r2Fake.publicObjects.has("passports/pilgrim-scan.jpg")).toBe(false)
    expect(
      r2Fake.getObjectRecord("passports/pilgrim-scan.jpg")?.cacheControl
    ).toBe("private, no-store")

    const posterUpload = await uploadAssetToR2(
      "posters/umrah-flyer.jpg",
      Buffer.from([0xff, 0xd8, 0xff]),
      "image/jpeg"
    )
    expect(posterUpload.url).toBe("https://pub-audit.r2.dev/posters/umrah-flyer.jpg")
    expect(r2Fake.publicObjects.has("posters/umrah-flyer.jpg")).toBe(true)

    const presign = await createPresignedUploadUrl({
      filename: "flyer.jpg",
      contentType: "image/jpeg",
      folder: "posters",
      sizeBytes: 4096,
    })
    const inspected = r2Fake.inspectPresignedUrl(presign.uploadUrl)
    expect(inspected.isHttps).toBe(true)
    expect(inspected.hasSignature).toBe(true)
    expect(inspected.expiresSeconds).toBe(900)

    const nowMs = 1_763_164_800_000
    const signedProxy = createSignedMediaProxyUrl("passports/pilgrim-scan.jpg", {
      nowMs,
      ttlSeconds: 600,
    })
    expect(r2Fake.verifyMediaProxyUrl(signedProxy, nowMs + 60_000)).toBe(true)
    expect(r2Fake.verifyMediaProxyUrl(signedProxy, nowMs + 700_000)).toBe(false)

    await deleteR2Objects(["passports/pilgrim-scan.jpg"])
    expect(r2Fake.deletedKeys).toContain("passports/pilgrim-scan.jpg")
  })

  it("2. ai-openrouter.fake.ts serves structured completions with Zero-Data-Retention and detects PII leaks", async () => {
    const aiFake = await startAiOpenRouterFake({
      forbiddenPilgrimNames: ["Tariq Mahmood"],
    })
    try {
      const scrubbed =
        "Pilgrim [REDACTED] ([PHONE], [EMAIL], CNIC [REDACTED]) wants ART-SV-15D-01"
      const res = await fetch(`${aiFake.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [{ role: "user", content: scrubbed }],
          provider: { data_collection: "deny" },
        }),
      })
      expect(res.status).toBe(200)
      const report = aiFake.inspectRecordedPrompts()
      expect(report.clean).toBe(true)
      expect(aiFake.calls[0]?.hasZdrOption).toBe(true)
      expect(aiFake.calls[0]?.rawPromptText).toContain("ART-SV-15D-01")
    } finally {
      await aiFake.close()
    }
  })
})
