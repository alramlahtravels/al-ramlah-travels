import { randomBytes } from "node:crypto"
import { eq } from "drizzle-orm"
import type { DbOrTx } from "@/db"
import * as schema from "@/db/schema"
import { getTodayPktIso } from "./date-formatters"

const CROCKFORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

export function buildCsprngApplicationReference(
  now: Date = new Date()
): string {
  const datePart = getTodayPktIso(now).replace(/-/g, "")
  const bytes = randomBytes(6) // 48 bits of CSPRNG entropy
  let bits = 0n
  for (const byte of bytes) {
    bits = (bits << 8n) | BigInt(byte)
  }
  let code = ""
  for (let i = 0; i < 10; i++) {
    const idx = Number(bits & 31n)
    code = CROCKFORD_ALPHABET[idx] + code
    bits >>= 5n
  }
  return `ART-${datePart}-${code}`
}

/**
 * Allocates a collision-checked `ART-YYYYMMDD-XXXXXXXXXX` reference using the
 * caller's active `DbOrTx` executor.
 *
 * Always pass `tx` when called inside `withTransaction(...)` so constrained
 * single-connection pools (`isAivenOnVercel` -> `max: 1`) never self-deadlock
 * waiting on a second connection from the global `db` pool.
 */
export async function allocateUniqueReferenceNumber(
  executor: DbOrTx
): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = buildCsprngApplicationReference()
    const existing = await executor.query.applications.findFirst({
      where: eq(schema.applications.referenceNumber, candidate),
      columns: { id: true },
    })
    if (!existing) {
      return candidate
    }
  }
  throw new Error("Unable to allocate unique reference number. Please retry.")
}
