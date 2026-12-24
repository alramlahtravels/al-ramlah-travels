import fs from "node:fs"
import path from "node:path"
import { describe, expect, it, vi } from "vitest"
import type { DbOrTx } from "@/db"
import {
  allocateUniqueReferenceNumber,
  buildCsprngApplicationReference,
} from "@/lib/domain/application-reference"

const ACTIONS_DIR = path.resolve(process.cwd(), "app/actions")

function extractWithTransactionBodies(
  source: string
): Array<{ startLine: number; body: string }> {
  const results: Array<{ startLine: number; body: string }> = []
  const marker = "withTransaction("
  let searchFrom = 0

  while (searchFrom < source.length) {
    const idx = source.indexOf(marker, searchFrom)
    if (idx === -1) break

    const openParen = idx + marker.length - 1
    let parenDepth = 0
    let endParen = -1
    let inSingle = false
    let inDouble = false
    let inTemplate = false
    let inLineComment = false
    let inBlockComment = false
    let escaped = false

    for (let i = openParen; i < source.length; i++) {
      const ch = source[i]
      const next = source[i + 1]

      if (inLineComment) {
        if (ch === "\n") inLineComment = false
        continue
      }
      if (inBlockComment) {
        if (ch === "*" && next === "/") {
          inBlockComment = false
          i++
        }
        continue
      }
      if (escaped) {
        escaped = false
        continue
      }
      if (ch === "\\" && (inSingle || inDouble || inTemplate)) {
        escaped = true
        continue
      }
      if (!inSingle && !inDouble && !inTemplate) {
        if (ch === "/" && next === "/") {
          inLineComment = true
          i++
          continue
        }
        if (ch === "/" && next === "*") {
          inBlockComment = true
          i++
          continue
        }
      }
      if (!inDouble && !inTemplate && ch === "'") {
        inSingle = !inSingle
        continue
      }
      if (!inSingle && !inTemplate && ch === '"') {
        inDouble = !inDouble
        continue
      }
      if (!inSingle && !inDouble && ch === "`") {
        inTemplate = !inTemplate
        continue
      }
      if (inSingle || inDouble || inTemplate) continue

      if (ch === "(") parenDepth++
      else if (ch === ")") {
        parenDepth--
        if (parenDepth === 0) {
          endParen = i
          break
        }
      }
    }

    if (endParen === -1) break
    const startLine = source.slice(0, idx).split("\n").length
    results.push({
      startLine,
      body: source.slice(openParen + 1, endParen),
    })
    searchFrom = endParen + 1
  }

  return results
}

describe("Transaction-scoped reference allocation & pool-1 deadlock guard (JAVASCRIPT-NEXTJS-D)", () => {
  it("builds Crockford Base32 ART-YYYYMMDD-XXXXXXXXXX references in Asia/Karachi timezone", () => {
    // 2026-12-23T20:30:00Z is 2026-12-24 01:30 PKT
    const ref = buildCsprngApplicationReference(
      new Date("2026-12-23T20:30:00.000Z")
    )
    expect(ref).toMatch(/^ART-20261224-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/)
  })

  it("allocates a unique reference strictly through the supplied tx executor and retries on collision", async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce({ id: "existing-collision-1" })
      .mockResolvedValueOnce(undefined)

    const fakeTx = {
      query: {
        applications: {
          findFirst,
        },
      },
    } as unknown as DbOrTx

    const ref = await allocateUniqueReferenceNumber(fakeTx)
    expect(ref).toMatch(/^ART-\d{8}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/)
    expect(findFirst).toHaveBeenCalledTimes(2)
  })

  it("throws after 6 consecutive reference collisions", async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: "always-collides" })
    const fakeTx = {
      query: {
        applications: {
          findFirst,
        },
      },
    } as unknown as DbOrTx

    await expect(allocateUniqueReferenceNumber(fakeTx)).rejects.toThrow(
      "Unable to allocate unique reference number. Please retry."
    )
    expect(findFirst).toHaveBeenCalledTimes(6)
  })

  it("ensures no Server Action calls global db, requireAdmin, or generateApplicationReference inside withTransaction", () => {
    const actionFiles = fs
      .readdirSync(ACTIONS_DIR)
      .filter((name) => name.endsWith(".ts"))

    const violations: string[] = []
    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      {
        label: "generateApplicationReference()",
        regex: /\bgenerateApplicationReference\s*\(/,
      },
      {
        label: "requireAdmin()/requireSuperAdmin()",
        regex: /\brequire(?:Super)?Admin\s*\(/,
      },
      {
        label: "global db.* call",
        regex: /\bdb\.(?:select|insert|update|delete|execute|query)\b/,
      },
    ]

    for (const file of actionFiles) {
      const source = fs.readFileSync(path.join(ACTIONS_DIR, file), "utf8")
      if (!source.includes("withTransaction(")) continue

      for (const txBlock of extractWithTransactionBodies(source)) {
        for (const rule of forbiddenPatterns) {
          if (rule.regex.test(txBlock.body)) {
            violations.push(
              `${file}:withTransaction@${txBlock.startLine} invokes ${rule.label}`
            )
          }
        }
      }
    }

    expect(violations).toEqual([])
  })
})
