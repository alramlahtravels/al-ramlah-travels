interface PgErrorCandidate {
  code?: unknown
  cause?: unknown
  originalError?: unknown
}

const PG_SQLSTATE_RE = /^[0-9A-Z]{5}$/

/**
 * Unwraps nested Drizzle/pg error wrappers up to 7 levels deep and returns
 * the 5-character PostgreSQL SQLSTATE code when present (e.g. "23503", "23505").
 */
export function extractPgErrorCode(err: unknown): string | null {
  let current: unknown = err
  let depth = 0
  while (current && typeof current === "object" && depth < 7) {
    const candidate = current as PgErrorCandidate
    if (
      typeof candidate.code === "string" &&
      PG_SQLSTATE_RE.test(candidate.code)
    ) {
      return candidate.code
    }
    if (
      candidate.originalError &&
      typeof candidate.originalError === "object"
    ) {
      const originalCode = (candidate.originalError as PgErrorCandidate).code
      if (
        typeof originalCode === "string" &&
        PG_SQLSTATE_RE.test(originalCode)
      ) {
        return originalCode
      }
    }
    current = candidate.cause
    depth += 1
  }
  return null
}

/**
 * Pure server-side diagnostic helper extracted out of `"use server"` actions
 * so it is never exposed as an unauthenticated Server Action endpoint (ADM-10).
 */
export function inspectPgErrorCodeForDiagnostics(err: unknown): string | null {
  return extractPgErrorCode(err)
}
