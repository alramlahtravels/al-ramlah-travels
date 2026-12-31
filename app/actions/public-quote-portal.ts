"use server"

import { headers } from "next/headers"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { db, withTransaction } from "@/db"
import { auditLogs } from "@/db/schema/audit-logs"
import { customerQuoteOptions, customerQuotes } from "@/db/schema/crm-quotes"
import { agencySettings } from "@/db/schema/settings"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { getTodayPktIso } from "@/lib/domain/date-formatters"
import { toWaMeUrl } from "@/lib/phone"
import { enforceRateLimit, extractClientIp, hashIp } from "@/lib/rate-limit"

// ==========================================
// ZOD SCHEMAS (`CONST-SEC-03`, `RT-17`)
// ==========================================

const PUBLIC_QUOTE_TOKEN_RE = /^[a-f0-9]{24,128}$/i

const selectPublicQuoteOptionSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(PUBLIC_QUOTE_TOKEN_RE, "Invalid quotation link token."),
  optionId: z.string().uuid("Invalid option identifier."),
  customerNote: z.string().trim().max(500).optional(),
})

const requestPublicQuoteRevisionSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(PUBLIC_QUOTE_TOKEN_RE, "Invalid quotation link token."),
  revisionNote: z
    .string()
    .trim()
    .min(5, "Please share at least 5 characters describing your request.")
    .max(1000, "Revision request must be 1,000 characters or fewer."),
})

export type SelectPublicQuoteOptionInput = z.infer<
  typeof selectPublicQuoteOptionSchema
>
export type RequestPublicQuoteRevisionInput = z.infer<
  typeof requestPublicQuoteRevisionSchema
>

export interface PublicQuotePortalError {
  readonly ok: false
  readonly status: 404 | 410 | 422 | 429 | 500
  readonly error: string
  readonly fieldErrors?: Readonly<Record<string, string[]>>
}

export interface SelectPublicQuoteOptionData {
  readonly quoteCode: string
  readonly selectedOptionId: string
  readonly selectedOptionLabel: string
  readonly totalRetailPkr: number
  readonly waMeHref: string
}

export interface RequestPublicQuoteRevisionData {
  readonly quoteCode: string
  readonly recordedAtIso: string
}

export type PublicQuotePortalResult<T> =
  | { readonly ok: true; readonly data: T }
  | PublicQuotePortalError

// ==========================================
// HELPERS
// ==========================================

function toFieldErrors(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>
): Record<string, string[]> {
  const map: Record<string, string[]> = {}
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "form"
    if (!map[key]) map[key] = []
    map[key].push(issue.message)
  }
  return map
}

async function resolvePortalClientIp(): Promise<string> {
  try {
    const reqHeaders = await headers()
    return extractClientIp(reqHeaders)
  } catch {
    return "127.0.0.1"
  }
}

async function resolveAgencyWhatsapp(): Promise<string> {
  try {
    const [row] = await db
      .select({ primaryWhatsapp: agencySettings.primaryWhatsapp })
      .from(agencySettings)
      .where(eq(agencySettings.id, "default"))
      .limit(1)
    return row?.primaryWhatsapp?.trim() || DEFAULT_COMPANY_INFO.primaryWhatsapp
  } catch {
    return DEFAULT_COMPANY_INFO.primaryWhatsapp
  }
}

function appendDatedNote(
  existing: string | null | undefined,
  label: string,
  note: string,
  now: Date
): string {
  const stamp = getTodayPktIso(now)
  const line = `[${stamp}] ${label}: ${note}`
  const base = existing?.trim()
  return base ? `${base}\n${line}` : line
}

// ==========================================
// SERVER ACTIONS (`RT-17`, RATE-LIMITED)
// ==========================================

/**
 * Lets a pilgrim select their preferred option on a valid, unexpired `/quote/[token]` link.
 * Rejects expired quotes with `410`, cross-quote option tampering with `404`, and
 * rate-limits bursts with `429`.
 */
export async function selectPublicQuoteOptionAction(
  input: unknown
): Promise<PublicQuotePortalResult<SelectPublicQuoteOptionData>> {
  const ip = await resolvePortalClientIp()
  const rateLimit = await enforceRateLimit("public:quote-portal", ip, {
    max: 20,
    windowSec: 300,
  })
  if (!rateLimit.allowed) {
    return {
      ok: false,
      status: 429,
      error: "Too many requests. Please wait a few minutes and try again.",
    }
  }

  const parsed = selectPublicQuoteOptionSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please check your selection details and try again.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const now = new Date()
  const [quote] = await db
    .select({
      id: customerQuotes.id,
      quoteCode: customerQuotes.quoteCode,
      title: customerQuotes.title,
      status: customerQuotes.status,
      validUntil: customerQuotes.validUntil,
      customerNotes: customerQuotes.customerNotes,
    })
    .from(customerQuotes)
    .where(eq(customerQuotes.publicShareToken, parsed.data.token))
    .limit(1)

  if (!quote) {
    return {
      ok: false,
      status: 404,
      error: "Quotation not found. Please check your link or contact our desk.",
    }
  }

  const statusText: string = quote.status
  const validUntilMs =
    quote.validUntil instanceof Date
      ? quote.validUntil.getTime()
      : quote.validUntil
        ? new Date(quote.validUntil).getTime()
        : null

  if (
    (validUntilMs !== null && Number.isFinite(validUntilMs) && validUntilMs < now.getTime()) ||
    statusText === "superseded" ||
    statusText === "expired" ||
    statusText === "archived"
  ) {
    return {
      ok: false,
      status: 410,
      error:
        "This quotation has expired. Please request refreshed live availability on WhatsApp.",
    }
  }

  const [option] = await db
    .select({
      id: customerQuoteOptions.id,
      label: customerQuoteOptions.label,
      totalRetailPkr: customerQuoteOptions.totalRetailPkr,
    })
    .from(customerQuoteOptions)
    .where(
      and(
        eq(customerQuoteOptions.id, parsed.data.optionId),
        eq(customerQuoteOptions.quoteId, quote.id)
      )
    )
    .limit(1)

  if (!option) {
    return {
      ok: false,
      status: 404,
      error: "Selected option does not belong to this quotation.",
    }
  }

  const cleanCustomerNote = parsed.data.customerNote?.trim() || ""
  const nextCustomerNotes = cleanCustomerNote
    ? appendDatedNote(quote.customerNotes, "Customer note", cleanCustomerNote, now)
    : quote.customerNotes

  await withTransaction(async (tx) => {
    await tx
      .update(customerQuoteOptions)
      .set({ isSelectedByCustomer: false })
      .where(eq(customerQuoteOptions.quoteId, quote.id))

    await tx
      .update(customerQuoteOptions)
      .set({ isSelectedByCustomer: true })
      .where(
        and(
          eq(customerQuoteOptions.id, option.id),
          eq(customerQuoteOptions.quoteId, quote.id)
        )
      )

    await tx
      .update(customerQuotes)
      .set({
        status: "accepted",
        ...(cleanCustomerNote ? { customerNotes: nextCustomerNotes } : {}),
      })
      .where(eq(customerQuotes.id, quote.id))

    await tx.insert(auditLogs).values({
      actorId: null,
      actorRole: "public_pilgrim",
      action: "public_quote_option_selected",
      entityType: "customer_quote",
      entityId: quote.id,
      afterJson: {
        quoteCode: quote.quoteCode,
        selectedOptionId: option.id,
        selectedOptionLabel: option.label,
        totalRetailPkr: Math.round(option.totalRetailPkr),
        hasCustomerNote: cleanCustomerNote.length > 0,
      },
      ipHash: hashIp(ip),
    })
  })

  const agencyWhatsapp = await resolveAgencyWhatsapp()
  const messageLines = [
    `Assalam-o-Alaikum, I selected an option on quotation ${quote.quoteCode}:`,
    `Option: ${option.label}`,
    `Total: PKR ${Math.round(option.totalRetailPkr).toLocaleString("en-US")}`,
    cleanCustomerNote ? `Note: ${cleanCustomerNote}` : "",
    "Please guide me on the next steps for seat confirmation.",
  ].filter(Boolean)

  return {
    ok: true,
    data: {
      quoteCode: quote.quoteCode,
      selectedOptionId: option.id,
      selectedOptionLabel: option.label,
      totalRetailPkr: Math.round(option.totalRetailPkr),
      waMeHref: toWaMeUrl(agencyWhatsapp, messageLines.join("\n")),
    },
  }
}

/**
 * Lets a pilgrim submit a revision note on their `/quote/[token]` link without altering locked prices.
 */
export async function requestPublicQuoteRevisionAction(
  input: unknown
): Promise<PublicQuotePortalResult<RequestPublicQuoteRevisionData>> {
  const ip = await resolvePortalClientIp()
  const rateLimit = await enforceRateLimit("public:quote-portal", ip, {
    max: 20,
    windowSec: 300,
  })
  if (!rateLimit.allowed) {
    return {
      ok: false,
      status: 429,
      error: "Too many requests. Please wait a few minutes and try again.",
    }
  }

  const parsed = requestPublicQuoteRevisionSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please share a short revision note (5–1,000 characters).",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const now = new Date()
  const recordedAtIso = now.toISOString()

  const [quote] = await db
    .select({
      id: customerQuotes.id,
      quoteCode: customerQuotes.quoteCode,
      customerNotes: customerQuotes.customerNotes,
    })
    .from(customerQuotes)
    .where(eq(customerQuotes.publicShareToken, parsed.data.token))
    .limit(1)

  if (!quote) {
    return {
      ok: false,
      status: 404,
      error: "Quotation not found. Please check your link or contact our desk.",
    }
  }

  const nextCustomerNotes = appendDatedNote(
    quote.customerNotes,
    "Revision request",
    parsed.data.revisionNote,
    now
  )

  await withTransaction(async (tx) => {
    await tx
      .update(customerQuotes)
      .set({ customerNotes: nextCustomerNotes })
      .where(eq(customerQuotes.id, quote.id))

    await tx.insert(auditLogs).values({
      actorId: null,
      actorRole: "public_pilgrim",
      action: "public_quote_revision_requested",
      entityType: "customer_quote",
      entityId: quote.id,
      afterJson: {
        quoteCode: quote.quoteCode,
        recordedAtIso,
        revisionNoteLength: parsed.data.revisionNote.length,
      },
      ipHash: hashIp(ip),
    })
  })

  return {
    ok: true,
    data: {
      quoteCode: quote.quoteCode,
      recordedAtIso,
    },
  }
}
