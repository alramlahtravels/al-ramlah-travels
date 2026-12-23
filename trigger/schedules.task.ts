import { logger, schedules } from "@trigger.dev/sdk"
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm"
import { db, type Database } from "@/db"
import {
  applicationDocuments,
  applicationPayments,
  applications,
  applicationTravellers,
  REVISION_REQUESTED_STATUS,
} from "@/db/schema/applications"
import { auditLogs, rateLimitBuckets } from "@/db/schema/audit-logs"
import {
  rateLimit as rateLimitTable,
  session as sessionTable,
  user as userTable,
  verification as verificationTable,
} from "@/db/schema/auth"
import {
  groupDepartures,
  groupPackages,
  groupTickets,
} from "@/db/schema/packages"
import { agencySettings } from "@/db/schema/settings"
import {
  vendorCatalogRates,
  vendorSyncItems,
  vendorSyncRuns,
} from "@/db/schema/suppliers"
import { getCompanyInfo } from "@/lib/company-info"
import { BRAND_GOOGLE_REVIEW_URL } from "@/lib/constants/brand"
import { addDays, getPktTodayIso } from "@/lib/domain/date-chaining"
import { bumpInventoryRevisionTx } from "@/lib/domain/inventory-revision"
import { resolveAnchorReturnDateIso } from "@/lib/domain/pilgrim-documents"
import { escapeHtml } from "@/lib/security/html-escape"
import {
  sendPostTripGoogleReviewEmail,
  sendTransactionalEmail,
} from "@/lib/security/mailer"
import {
  evaluatePostTripReviewEligibility,
  GOOGLE_REVIEW_AUDIT_ACTION,
} from "@/lib/seo/google-review-qr"
import { syncAllPublishedPostsAnalytics } from "@/lib/social/analytics"
import { refreshExpiringSocialTokens } from "@/lib/social/token-refresh"
import type { SocialProviderId } from "@/lib/social/types"
import { deleteR2Objects, type DeleteR2ObjectsResult } from "@/lib/storage/r2"
import { rethrowAsTaskError } from "@/trigger/errors"
import { updateTaskProgress } from "@/trigger/metadata"
import { scheduledMaintenanceQueue } from "@/trigger/queues"
import {
  runSweepDueSocialPosts,
  sweepDueSocialPostsSchedule,
} from "./publish-social-post.task"

export { runSweepDueSocialPosts, sweepDueSocialPostsSchedule }

export interface ProactiveTokenRefreshItemResult {
  integrationId: string
  provider: SocialProviderId
  status:
    "refreshed" | "deactivated_permanent_error" | "transient_error" | "skipped"
  newExpiresAt?: string | null
  error?: string
}

export interface ProactiveTokenRefreshSummary {
  checkedAt: string
  withinHours: number
  scannedCount: number
  checked: number
  refreshedCount: number
  refreshed: number
  deactivatedCount: number
  expiredCount: number
  transientErrorCount: number
  transientFailureCount: number
  failed: number
  skippedCount: number
  results: ProactiveTokenRefreshItemResult[]
  details: Array<{
    integrationId: string
    provider: string
    status: "refreshed" | "skipped" | "failed"
    error?: string
  }>
}

/**
 * Delegates proactive OAuth token renewal across Core 5 Social Integrations (`instagram`,
 * `facebook`, `tiktok`, `youtube`, `gmb`) to the single canonical `lib/social/token-refresh.ts`
 * engine (`T-074`, `A18-010`).
 */
export async function runProactiveSocialTokenRefresh(options?: {
  withinHours?: number
}): Promise<ProactiveTokenRefreshSummary> {
  const withinHours = options?.withinHours ?? 24
  const checkedAt = new Date().toISOString()

  updateTaskProgress({
    taskType: "proactive-social-token-refresh",
    entityId: "system",
    stage: "initializing",
    progress: 15,
    detail: `Scanning social integrations expiring within ${withinHours}h`,
  })

  const batch = await refreshExpiringSocialTokens({ withinHours })

  const skippedCount = batch.results.filter(
    (r) => r.status === "skipped"
  ).length

  const mappedResults: ProactiveTokenRefreshItemResult[] = batch.results.map(
    (item) => ({
      integrationId: item.integrationId,
      provider: item.provider,
      status:
        item.status === "refreshed"
          ? "refreshed"
          : item.status === "expired"
            ? "deactivated_permanent_error"
            : item.status === "transient_failure"
              ? "transient_error"
              : "skipped",
      newExpiresAt: item.tokenExpiresAt ?? null,
      ...(item.error ? { error: item.error } : {}),
    })
  )

  updateTaskProgress({
    taskType: "proactive-social-token-refresh",
    entityId: "system",
    stage: "completed",
    progress: 100,
    detail: `Refreshed ${batch.refreshedCount}/${batch.scannedCount} expiring social tokens`,
    counters: {
      sent: batch.refreshedCount,
      failed: batch.expiredCount + batch.transientFailureCount,
      total: batch.scannedCount,
    },
  })

  return {
    checkedAt,
    withinHours,
    scannedCount: batch.scannedCount,
    checked: batch.scannedCount,
    refreshedCount: batch.refreshedCount,
    refreshed: batch.refreshedCount,
    deactivatedCount: batch.expiredCount,
    expiredCount: batch.expiredCount,
    transientErrorCount: batch.transientFailureCount,
    transientFailureCount: batch.transientFailureCount,
    failed: batch.expiredCount + batch.transientFailureCount,
    skippedCount,
    results: mappedResults,
    details: batch.results.map((item) => ({
      integrationId: item.integrationId,
      provider: item.provider,
      status:
        item.status === "refreshed"
          ? "refreshed"
          : item.status === "skipped"
            ? "skipped"
            : "failed",
      ...(item.error ? { error: item.error } : {}),
    })),
  }
}

export const runProactiveSocialTokenRefreshInline =
  runProactiveSocialTokenRefresh

/**
 * Scheduled Cron #1: Proactive Social OAuth Token Refresh (`T-074`, `OD-07`).
 * Runs once daily at 10:00 PKT in `Asia/Karachi` (`PRODUCTION` only, `concurrencyLimit: 1`).
 */
export const proactiveSocialTokenRefreshSchedule = schedules.task({
  id: "proactive-social-token-refresh",
  cron: {
    pattern: "0 10 * * *",
    timezone: "Asia/Karachi",
    environments: ["PRODUCTION"],
  },
  queue: scheduledMaintenanceQueue,
  maxDuration: 180,
  run: async (payload) => {
    logger.info("Running proactive social OAuth token refresh sweep", {
      timestamp: payload.timestamp.toISOString(),
    })

    try {
      const summary = await runProactiveSocialTokenRefresh({ withinHours: 24 })

      if (summary.transientFailureCount > 0 && summary.refreshed === 0) {
        throw new Error(
          `Transient OAuth token refresh failure across ${summary.transientFailureCount} integration(s)`
        )
      }

      logger.info("Completed proactive social OAuth token refresh", {
        scannedCount: summary.scannedCount,
        refreshedCount: summary.refreshedCount,
        expiredCount: summary.expiredCount,
        transientFailureCount: summary.transientFailureCount,
      })
      return summary
    } catch (error) {
      return rethrowAsTaskError(
        error,
        "Proactive social OAuth token refresh failed"
      )
    }
  },
})

/**
 * Scheduled Cron #2: Cross-Channel Social Analytics Sync (`T-074`, `OD-07`).
 * Runs twice daily during PKT business windows (`10:00` & `18:00` PKT, `PRODUCTION` only).
 */
export const syncRecentSocialAnalyticsSchedule = schedules.task({
  id: "sync-recent-social-analytics",
  cron: {
    pattern: "0 10,18 * * *",
    timezone: "Asia/Karachi",
    environments: ["PRODUCTION"],
  },
  queue: scheduledMaintenanceQueue,
  maxDuration: 240,
  run: async () => {
    try {
      const result = await syncAllPublishedPostsAnalytics(25)
      logger.info("Synced cross-channel social post analytics", {
        syncedPostsCount: result.syncedPostsCount,
        syncedTargetsCount: result.syncedTargetsCount,
      })
      return {
        syncedPostsCount: result.syncedPostsCount,
        syncedTargetsCount: result.syncedTargetsCount,
        totalImpressions: result.overview.totalImpressions,
        totalEngagements: result.overview.totalEngagements,
      }
    } catch (error) {
      return rethrowAsTaskError(
        error,
        "Cross-channel social analytics sync failed"
      )
    }
  },
})

export interface SlaMonitorOptions {
  now?: Date
  slaHours?: number
  slaHoursOverride?: number
  /** Optional test filter scoping queries strictly to specific application UUIDs */
  applicationIdsFilter?: string[]
  sendEmailAlerts?: boolean
}

export interface SlaOverdueApplicationItem {
  id: string
  referenceNumber: string
  customerName: string
  customerPhone: string
  customerCity: string
  createdAt: string
  hoursWaiting: number
  newlyFlagged: boolean
}

export interface SlaOverdueQuoteMonitorSummary {
  checkedAt: string
  slaHours: number
  slaHoursThreshold: number
  overdueCount: number
  overdueUnquotedCount: number
  newlyFlaggedCount: number
  newlyFlagged: number
  flaggedRefs: string[]
  escalatedApplicationIds: string[]
  overdueApplications: SlaOverdueApplicationItem[]
}

export type SlaMonitorSummary = SlaOverdueQuoteMonitorSummary

/**
 * Evaluates unquoted leads (`new` + `pending_quote`) whose direct `agreedTotalPkr <= 0` and
 * `quoteSentAt IS NULL` exceed `agency_settings.slaOverdueHours` (`T-074`, `OD-12`).
 * Stamps `applications.slaEscalatedAt = now` with zero mutation to `specialRequests`.
 */
export async function runSlaOverdueQuoteMonitor(
  options?: SlaMonitorOptions
): Promise<SlaOverdueQuoteMonitorSummary> {
  const now = options?.now ?? new Date()

  let slaHours = options?.slaHoursOverride ?? options?.slaHours
  if (slaHours === undefined) {
    const [settingsRow] = await db
      .select({ slaOverdueHours: agencySettings.slaOverdueHours })
      .from(agencySettings)
      .orderBy(desc(agencySettings.updatedAt))
      .limit(1)
    slaHours = settingsRow?.slaOverdueHours ?? 24
  }
  const effectiveSlaHours = Math.max(1, Math.trunc(slaHours))
  const cutoffDate = new Date(
    now.getTime() - effectiveSlaHours * 60 * 60 * 1000
  )

  if (
    options?.applicationIdsFilter &&
    options.applicationIdsFilter.length === 0
  ) {
    return {
      checkedAt: now.toISOString(),
      slaHours: effectiveSlaHours,
      slaHoursThreshold: effectiveSlaHours,
      overdueCount: 0,
      overdueUnquotedCount: 0,
      newlyFlaggedCount: 0,
      newlyFlagged: 0,
      flaggedRefs: [],
      escalatedApplicationIds: [],
      overdueApplications: [],
    }
  }

  const overdueStatusPredicate = or(
    and(
      eq(applications.status, "pending_quote"),
      lte(applications.createdAt, cutoffDate),
      isNull(applications.quoteSentAt),
      lte(applications.agreedTotalPkr, 0)
    ),
    and(
      eq(applications.status, REVISION_REQUESTED_STATUS),
      lte(applications.updatedAt, cutoffDate)
    )
  )!

  const scopeFilter =
    options?.applicationIdsFilter && options.applicationIdsFilter.length > 0
      ? [inArray(applications.id, options.applicationIdsFilter)]
      : []

  // Query unflagged overdue leads FIRST with `isNull(slaEscalatedAt)` + `ORDER BY created_at ASC`
  // so old already-escalated rows can never starve newly overdue leads or revisions (`AUD-26`).
  const unflaggedOverdue = await db
    .select({
      id: applications.id,
      referenceNumber: applications.referenceNumber,
      status: applications.status,
      customerName: applications.customerName,
      customerPhone: applications.customerPhone,
      customerCity: applications.customerCity,
      createdAt: applications.createdAt,
      updatedAt: applications.updatedAt,
      slaEscalatedAt: applications.slaEscalatedAt,
    })
    .from(applications)
    .where(
      and(
        overdueStatusPredicate,
        isNull(applications.slaEscalatedAt),
        ...scopeFilter
      )
    )
    .orderBy(asc(applications.createdAt))
    .limit(200)

  const alreadyFlaggedOverdue = await db
    .select({
      id: applications.id,
      referenceNumber: applications.referenceNumber,
      status: applications.status,
      customerName: applications.customerName,
      customerPhone: applications.customerPhone,
      customerCity: applications.customerCity,
      createdAt: applications.createdAt,
      updatedAt: applications.updatedAt,
      slaEscalatedAt: applications.slaEscalatedAt,
    })
    .from(applications)
    .where(
      and(
        overdueStatusPredicate,
        isNotNull(applications.slaEscalatedAt),
        ...scopeFilter
      )
    )
    .orderBy(desc(applications.createdAt))
    .limit(200)

  const overdueUnquoted = [...unflaggedOverdue, ...alreadyFlaggedOverdue]

  let newlyFlagged = 0
  const flaggedRefs: string[] = []
  const escalatedApplicationIds: string[] = []
  const overdueApplications: SlaOverdueApplicationItem[] = []

  for (const app of overdueUnquoted) {
    const anchorTime =
      app.status === REVISION_REQUESTED_STATUS ? app.updatedAt : app.createdAt
    const hoursWaiting =
      Math.round(
        ((now.getTime() - anchorTime.getTime()) / (3600 * 1000)) * 10
      ) / 10

    let wasNewlyFlagged = false
    if (!app.slaEscalatedAt) {
      const updated = await db
        .update(applications)
        .set({
          slaEscalatedAt: now,
          updatedAt: now,
        })
        .where(
          and(eq(applications.id, app.id), isNull(applications.slaEscalatedAt))
        )
        .returning({ id: applications.id })

      if (updated.length > 0) {
        wasNewlyFlagged = true
        newlyFlagged++
        flaggedRefs.push(app.referenceNumber)
        escalatedApplicationIds.push(app.id)
      }
    }

    overdueApplications.push({
      id: app.id,
      referenceNumber: app.referenceNumber,
      customerName: app.customerName,
      customerPhone: app.customerPhone,
      customerCity: app.customerCity,
      createdAt: app.createdAt.toISOString(),
      hoursWaiting,
      newlyFlagged: wasNewlyFlagged,
    })
  }

  if (newlyFlagged > 0 && options?.sendEmailAlerts !== false) {
    try {
      const admins = await db
        .select({ email: userTable.email })
        .from(userTable)
        .where(
          and(eq(userTable.role, "super_admin"), eq(userTable.isActive, true))
        )
        .limit(5)

      const recipientEmails = admins
        .map((a) => a.email?.trim())
        .filter((e): e is string => Boolean(e))

      if (recipientEmails.length > 0) {
        const safeRefsHtml = flaggedRefs.map((ref) => escapeHtml(ref)).join(", ")
        await sendTransactionalEmail({
          to: recipientEmails,
          subject: `[SLA Alert] ${newlyFlagged} unquoted pilgrim lead(s) exceeded ${effectiveSlaHours}h SLA`,
          html: `<p><strong>${newlyFlagged}</strong> pilgrim dossier(s) have exceeded the ${effectiveSlaHours}-hour quote SLA:</p><p>${safeRefsHtml}</p>`,
          text: `${newlyFlagged} pilgrim dossier(s) exceeded the ${effectiveSlaHours}h quote SLA: ${flaggedRefs.join(", ")}`,
        })
      }
    } catch (mailErr) {
      logger.warn("Non-fatal SLA alert email notification warning", {
        error: mailErr instanceof Error ? mailErr.message : String(mailErr),
      })
    }
  }

  return {
    checkedAt: now.toISOString(),
    slaHours: effectiveSlaHours,
    slaHoursThreshold: effectiveSlaHours,
    overdueCount: overdueApplications.length,
    overdueUnquotedCount: overdueApplications.length,
    newlyFlaggedCount: newlyFlagged,
    newlyFlagged,
    flaggedRefs,
    escalatedApplicationIds,
    overdueApplications,
  }
}

export const runSlaOverdueQuoteMonitorInline = runSlaOverdueQuoteMonitor

export interface PostReturnGoogleReviewSummary {
  checkedAt: string
  scannedCount: number
  eligibleCount: number
  sentCount: number
  failedCount: number
  skippedAlreadyRequestedCount: number
  sentApplicationIds: string[]
  sentRefs: string[]
}

function isEmailResultDelivered(result: unknown): boolean {
  if (!result || typeof result !== "object") {
    return false
  }
  const rec = result as Record<string, unknown>
  if (
    rec.delivered === false ||
    rec.sent === false ||
    rec.success === false
  ) {
    return false
  }
  if (
    rec.delivered === true ||
    rec.sent === true ||
    rec.success === true
  ) {
    return true
  }
  return rec.skipped === false
}

/**
 * Automated 48h-14d post-return Google review email outreach (`Spec 0042` AC-3, `OD-02`, `OD-10`).
 * Dispatches at-most-once per approved, verified-paid booking by checking & recording
 * `GOOGLE_REVIEW_AUDIT_ACTION` in immutable `audit_logs`.
 */
export async function runPostReturnGoogleReviewOutreach(options?: {
  now?: Date
  limit?: number
  applicationIdsFilter?: string[]
}): Promise<PostReturnGoogleReviewSummary> {
  const now = options?.now ?? new Date()
  const effectiveLimit = Math.max(
    1,
    Math.min(100, Math.trunc(options?.limit ?? 25))
  )

  if (
    options?.applicationIdsFilter &&
    options.applicationIdsFilter.length === 0
  ) {
    return {
      checkedAt: now.toISOString(),
      scannedCount: 0,
      eligibleCount: 0,
      sentCount: 0,
      failedCount: 0,
      skippedAlreadyRequestedCount: 0,
      sentApplicationIds: [],
      sentRefs: [],
    }
  }

  const conditions = [
    eq(applications.status, "approved"),
    inArray(applications.paymentStatus, ["deposit_paid", "paid_in_full"]),
    isNotNull(applications.customerEmail),
    ne(applications.customerEmail, ""),
    ne(applications.customerEmail, "[REDACTED]"),
    sql`NOT EXISTS (
      SELECT 1 FROM ${auditLogs} al
      WHERE al.entity_type = 'application'
        AND al.action = ${GOOGLE_REVIEW_AUDIT_ACTION}
        AND al.entity_id = ${applications.id}::text
    )`,
  ]

  if (
    options?.applicationIdsFilter &&
    options.applicationIdsFilter.length > 0
  ) {
    conditions.push(inArray(applications.id, options.applicationIdsFilter))
  }

  const candidateApps = await db
    .select({
      id: applications.id,
      referenceNumber: applications.referenceNumber,
      customerName: applications.customerName,
      customerEmail: applications.customerEmail,
      ksaArrivalDate: applications.ksaArrivalDate,
      ksaDepartureDate: applications.ksaDepartureDate,
      totalKsaDays: applications.totalKsaDays,
      groupReturnDate: groupDepartures.returnDate,
      ticketReturnDate: groupTickets.returnDate,
      ticketOutboundDate: groupTickets.outboundDate,
    })
    .from(applications)
    .leftJoin(
      groupDepartures,
      eq(applications.groupDepartureId, groupDepartures.id)
    )
    .leftJoin(groupTickets, eq(applications.groupTicketId, groupTickets.id))
    .where(and(...conditions))
    .orderBy(desc(applications.updatedAt))
    .limit(Math.max(effectiveLimit * 5, 100))

  const candidateIds = candidateApps.map((row) => row.id)
  const alreadyRequestedIds = new Set<string>()

  if (candidateIds.length > 0) {
    const existingAuditRows = await db
      .select({ entityId: auditLogs.entityId })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityType, "application"),
          eq(auditLogs.action, GOOGLE_REVIEW_AUDIT_ACTION),
          inArray(auditLogs.entityId, candidateIds)
        )
      )

    for (const row of existingAuditRows) {
      if (row.entityId) {
        alreadyRequestedIds.add(row.entityId)
      }
    }
  }

  let skippedAlreadyRequestedCount = 0
  const eligibleApps: Array<{
    id: string
    referenceNumber: string
    customerName: string
    customerEmail: string
    returnDateIso: string
  }> = []

  for (const app of candidateApps) {
    const cleanEmail = (app.customerEmail ?? "").trim()
    if (
      !cleanEmail ||
      cleanEmail.toUpperCase() === "[REDACTED]" ||
      !cleanEmail.includes("@")
    ) {
      continue
    }

    const returnDateIso = resolveAnchorReturnDateIso({
      ksaDepartureDate: app.ksaDepartureDate,
      groupReturnDate: app.groupReturnDate ?? app.ticketReturnDate ?? null,
      ksaArrivalDate: app.ksaArrivalDate ?? app.ticketOutboundDate ?? null,
      totalKsaDays: app.totalKsaDays,
    })

    const eligibility = evaluatePostTripReviewEligibility(returnDateIso, now)
    if (!eligibility.isEligibleForAutoCron || !eligibility.returnDateIso) {
      continue
    }

    if (alreadyRequestedIds.has(app.id)) {
      skippedAlreadyRequestedCount++
      continue
    }

    eligibleApps.push({
      id: app.id,
      referenceNumber: app.referenceNumber,
      customerName: app.customerName,
      customerEmail: cleanEmail,
      returnDateIso: eligibility.returnDateIso,
    })

    if (eligibleApps.length >= effectiveLimit) {
      break
    }
  }

  if (eligibleApps.length === 0) {
    return {
      checkedAt: now.toISOString(),
      scannedCount: candidateApps.length,
      eligibleCount: 0,
      sentCount: 0,
      failedCount: 0,
      skippedAlreadyRequestedCount,
      sentApplicationIds: [],
      sentRefs: [],
    }
  }

  const [settingsRow] = await db
    .select()
    .from(agencySettings)
    .orderBy(desc(agencySettings.updatedAt))
    .limit(1)
  const companyInfo = getCompanyInfo(settingsRow ?? null)

  let sentCount = 0
  let failedCount = 0
  const sentApplicationIds: string[] = []
  const sentRefs: string[] = []

  for (const app of eligibleApps) {
    try {
      const emailRes = await sendPostTripGoogleReviewEmail({
        to: app.customerEmail,
        customerName: app.customerName,
        referenceNumber: app.referenceNumber,
        reviewUrl: BRAND_GOOGLE_REVIEW_URL,
        companyInfo,
      })

      if (!isEmailResultDelivered(emailRes)) {
        failedCount++
        continue
      }

      await db.insert(auditLogs).values({
        actorId: null,
        actorRole: "system",
        action: GOOGLE_REVIEW_AUDIT_ACTION,
        entityType: "application",
        entityId: app.id,
        afterJson: {
          channel: "auto_cron_48h",
          referenceNumber: app.referenceNumber,
          returnDateIso: app.returnDateIso,
        },
      })

      alreadyRequestedIds.add(app.id)
      sentCount++
      sentApplicationIds.push(app.id)
      sentRefs.push(app.referenceNumber)
    } catch (err) {
      failedCount++
      logger.warn("Non-fatal post-return Google review email dispatch error", {
        applicationId: app.id,
        referenceNumber: app.referenceNumber,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  return {
    checkedAt: now.toISOString(),
    scannedCount: candidateApps.length,
    eligibleCount: eligibleApps.length,
    sentCount,
    failedCount,
    skippedAlreadyRequestedCount,
    sentApplicationIds,
    sentRefs,
  }
}

/**
 * Scheduled Cron #3: SLA Overdue Quote Escalation Monitor (`T-074`, `OD-07`).
 * Runs 4 times daily during PKT windows (`10:00`, `14:00`, `18:00`, `22:00` PKT, `PRODUCTION` only, `concurrencyLimit: 1`).
 */
export const slaOverdueQuoteMonitorSchedule = schedules.task({
  id: "sla-overdue-quote-monitor",
  cron: {
    pattern: "0 10,14,18,22 * * *",
    timezone: "Asia/Karachi",
    environments: ["PRODUCTION"],
  },
  queue: scheduledMaintenanceQueue,
  maxDuration: 120,
  run: async () => {
    try {
      const summary = await runSlaOverdueQuoteMonitor()
      if (summary.newlyFlagged > 0) {
        logger.warn("Escalated overdue unquoted Umrah/Hajj dossiers", {
          slaHours: summary.slaHours,
          overdueCount: summary.overdueCount,
          newlyFlagged: summary.newlyFlagged,
          flaggedRefs: summary.flaggedRefs,
        })
      } else {
        logger.info("SLA check passed", {
          slaHours: summary.slaHours,
          overdueCount: summary.overdueCount,
        })
      }

      try {
        const reviewSummary = await runPostReturnGoogleReviewOutreach()
        if (reviewSummary.sentCount > 0 || reviewSummary.failedCount > 0) {
          logger.info("Completed post-return Google review outreach sweep", {
            eligibleCount: reviewSummary.eligibleCount,
            sentCount: reviewSummary.sentCount,
            failedCount: reviewSummary.failedCount,
          })
        }
      } catch (reviewErr) {
        logger.warn("Non-fatal post-return Google review outreach warning", {
          error:
            reviewErr instanceof Error
              ? reviewErr.message
              : String(reviewErr),
        })
      }

      return summary
    } catch (error) {
      return rethrowAsTaskError(error, "SLA overdue quote monitor failed")
    }
  },
})

export interface PiiRetentionPurgeOptions {
  now?: Date
  /**
   * When `scopedOnly` is true (used in parallel DB integration tests), queries and mutations
   * are strictly restricted to the provided UUID lists so shared PG rows are never touched.
   */
  scopedOnly?: boolean
  scopedApplicationIds?: string[]
  scopedSessionIds?: string[]
  scopedVerificationIds?: string[]
  deleteStorageObjects?: (keys: string[]) => Promise<
    | DeleteR2ObjectsResult
    | {
        deletedCount: number
        errors: Array<string | { key: string; message: string }>
      }
  >
}

export interface PiiRetentionPurgeSummary {
  executedAt: string
  passportMediaObjectsPurged: number
  deletedR2Keys: string[]
  unbookedLeadsRedacted: number
  expiredSessionsDeleted: number
  expiredVerificationsDeleted: number
  expiredRateLimitBucketsDeleted: number
  staleRateLimitRowsDeleted: number
  staleVendorSyncItemsDeleted: number
  removedUpstreamPayloadsPruned: number
  staleVendorSyncRunsDeleted: number
  r2DeleteErrors: string[]
}

export type PiiAndMediaRetentionPurgeSummary = PiiRetentionPurgeSummary

const DAY_MS = 24 * 60 * 60 * 1000
const PASSPORT_POST_RETURN_TTL_DAYS = 60
const UNBOOKED_LEAD_TTL_DAYS = 730 // 24 months per OD-06

/**
 * Extracts a normalized Cloudflare R2 object key (`passports/...`)
 * from either a full HTTPS URL, `/api/media/...` proxy path, local `/uploads/r2-local/...` path, or bare key.
 */
export function extractRetentionR2Key(
  urlOrKey: string | null | undefined
): string | null {
  if (!urlOrKey) return null
  const trimmed = urlOrKey.trim()
  if (!trimmed) return null

  let candidate = trimmed
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsed = new URL(trimmed)
      candidate = decodeURIComponent(parsed.pathname).replace(/^\/+/, "")
    } catch {
      return null
    }
  } else if (trimmed.startsWith("/uploads/r2-local/")) {
    candidate = trimmed.slice("/uploads/r2-local/".length).replace(/^\/+/, "")
  } else if (trimmed.startsWith("/api/media/")) {
    candidate = decodeURIComponent(
      trimmed.slice("/api/media/".length).replace(/^\/+/, "")
    )
  } else {
    candidate = trimmed.replace(/^\/+/, "")
  }

  const idx = candidate.indexOf("passports/")
  if (idx === 0) {
    return candidate
  }
  if (idx > 0 && candidate[idx - 1] === "/") {
    return candidate.slice(idx)
  }

  return null
}

function collectPassportKeysFromJson(
  value: unknown,
  bucket: Set<string>
): void {
  if (!value) return
  if (typeof value === "string") {
    const key = extractRetentionR2Key(value)
    if (key && key.startsWith("passports/")) {
      bucket.add(key)
    }
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectPassportKeysFromJson(item, bucket)
    }
    return
  }
  if (typeof value === "object") {
    for (const val of Object.values(value as Record<string, unknown>)) {
      collectPassportKeysFromJson(val, bucket)
    }
  }
}

function scrubPassportUrlsInJson(
  value: unknown,
  failedKeys?: ReadonlySet<string>
): unknown {
  if (!value) return value
  if (typeof value === "string") {
    const key = extractRetentionR2Key(value)
    if (key && key.startsWith("passports/")) {
      return failedKeys && failedKeys.has(key) ? value : null
    }
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubPassportUrlsInJson(item, failedKeys))
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = scrubPassportUrlsInJson(v, failedKeys)
    }
    return out
  }
  return value
}

function analyzePortalDeleteResult(
  raw:
    | DeleteR2ObjectsResult
    | {
        deletedCount: number
        errors: Array<string | { key: string; message: string }>
      },
  attemptedKeys: readonly string[]
): {
  deletedCount: number
  deletedKeys: string[]
  failedKeys: Set<string>
  errorMessages: string[]
} {
  const failedKeys = new Set<string>()
  const errorMessages: string[] = []

  for (const err of raw.errors) {
    if (typeof err === "string") {
      errorMessages.push(err)
      for (const key of attemptedKeys) {
        if (err.includes(key)) {
          failedKeys.add(key)
        }
      }
    } else {
      errorMessages.push(`${err.key}: ${err.message}`)
      if (err.key) {
        failedKeys.add(err.key)
      }
    }
  }

  if ("deleted" in raw) {
    const deletedSet = new Set(raw.deleted)
    if (raw.errors.length > 0) {
      for (const key of attemptedKeys) {
        if (!deletedSet.has(key)) {
          failedKeys.add(key)
        }
      }
    }
    const deletedKeys = raw.deleted.filter((k) => !failedKeys.has(k))
    return {
      deletedCount: deletedKeys.length,
      deletedKeys,
      failedKeys,
      errorMessages,
    }
  }

  const deletedKeys = attemptedKeys.filter((k) => !failedKeys.has(k))
  return {
    deletedCount: Math.max(0, Math.min(raw.deletedCount, deletedKeys.length)),
    deletedKeys,
    failedKeys,
    errorMessages,
  }
}

async function purgePortalDocsAndTravellersForApps(params: {
  applicationIds: readonly string[]
  redactTravellerFullName: boolean
  now: Date
  deleteStorage: NonNullable<PiiRetentionPurgeOptions["deleteStorageObjects"]>
}): Promise<{
  deletedCount: number
  deletedKeys: string[]
  errorMessages: string[]
}> {
  const { applicationIds, redactTravellerFullName, now, deleteStorage } = params
  if (applicationIds.length === 0) {
    return { deletedCount: 0, deletedKeys: [], errorMessages: [] }
  }

  const unpurgedDocs = await db
    .select({
      id: applicationDocuments.id,
      travellerId: applicationDocuments.travellerId,
      storageKey: applicationDocuments.storageKey,
    })
    .from(applicationDocuments)
    .where(
      and(
        inArray(applicationDocuments.applicationId, [...applicationIds]),
        isNull(applicationDocuments.piiPurgedAt)
      )
    )

  const portalStorageKeys = Array.from(
    new Set(
      unpurgedDocs
        .map((d) => d.storageKey?.trim() ?? "")
        .filter((k) => k.length > 0)
    )
  )

  let deletedCount = 0
  const deletedKeys: string[] = []
  const errorMessages: string[] = []
  const failedPortalKeys = new Set<string>()

  if (portalStorageKeys.length > 0) {
    try {
      const rawDeleteRes = await deleteStorage(portalStorageKeys)
      const analyzed = analyzePortalDeleteResult(
        rawDeleteRes,
        portalStorageKeys
      )
      deletedCount += analyzed.deletedCount
      deletedKeys.push(...analyzed.deletedKeys)
      errorMessages.push(...analyzed.errorMessages)
      for (const fk of analyzed.failedKeys) {
        failedPortalKeys.add(fk)
      }
    } catch (deleteErr: unknown) {
      errorMessages.push(
        deleteErr instanceof Error
          ? deleteErr.message
          : "Failed to delete pilgrim passport media objects from storage"
      )
      for (const key of portalStorageKeys) {
        failedPortalKeys.add(key)
      }
    }
  }

  const scrubbableDocIds = unpurgedDocs
    .filter((d) => {
      const cleanKey = d.storageKey?.trim() ?? ""
      return !cleanKey || !failedPortalKeys.has(cleanKey)
    })
    .map((d) => d.id)

  if (scrubbableDocIds.length > 0) {
    await db
      .update(applicationDocuments)
      .set({
        storageKey: null,
        originalFilename: null,
        status: "purged",
        piiPurgedAt: now,
        updatedAt: now,
      })
      .where(inArray(applicationDocuments.id, scrubbableDocIds))
  }

  const travellerPurgeFilter = redactTravellerFullName
    ? or(
        isNull(applicationTravellers.piiPurgedAt),
        ne(applicationTravellers.fullName, "[REDACTED]")
      )
    : isNull(applicationTravellers.piiPurgedAt)

  const [unpurgedTravellers, remainingUnpurgedDocs] = await Promise.all([
    db
      .select({ id: applicationTravellers.id })
      .from(applicationTravellers)
      .where(
        and(
          inArray(applicationTravellers.applicationId, [...applicationIds]),
          travellerPurgeFilter
        )
      ),
    db
      .select({ travellerId: applicationDocuments.travellerId })
      .from(applicationDocuments)
      .where(
        and(
          inArray(applicationDocuments.applicationId, [...applicationIds]),
          isNull(applicationDocuments.piiPurgedAt)
        )
      ),
  ])

  const travellersWithPendingDocs = new Set(
    remainingUnpurgedDocs.map((d) => d.travellerId)
  )
  const scrubbableTravellerIds = unpurgedTravellers
    .map((t) => t.id)
    .filter((tid) => !travellersWithPendingDocs.has(tid))

  if (scrubbableTravellerIds.length > 0) {
    await db
      .update(applicationTravellers)
      .set({
        ...(redactTravellerFullName ? { fullName: "[REDACTED]" } : {}),
        passportNumber: null,
        passportExpiryDate: null,
        nationalIdNumber: null,
        expiryOverrideByStaff: false,
        expiryOverrideReason: null,
        piiPurgedAt: now,
        updatedAt: now,
      })
      .where(inArray(applicationTravellers.id, scrubbableTravellerIds))
  }

  return { deletedCount, deletedKeys, errorMessages }
}

/**
 * Enforces Owner Decision **`OD-06` Option A** (updated per `OD-12`) PII & Media Retention Schedule:
 *
 * 1. **`60 days` post-return** (`ksaDepartureDate`, `group_departures.returnDate`, or `group_tickets.returnDate`/`outboundDate`):
 *    Deletes `passports/` R2 objects via `deleteR2Objects()` and scrubs `application_travellers` & `application_documents`.
 * 2. **`24 months` (`730 days`) unbooked leads**:
 *    Anonymizes PII on unbooked applications (`status != 'approved'`, `payment_status = 'unpaid'`, `amount_paid_pkr <= 0`, zero `application_payments`),
 *    while preserving booked `approved` dossiers and `application_payments` tax ledgers for 6 years.
 * 3. **Expired `session` and `verification` row cleanup**.
 */
export async function runPiiAndMediaRetentionPurge(
  options?: PiiRetentionPurgeOptions
): Promise<PiiRetentionPurgeSummary> {
  const now = options?.now ?? new Date()
  const scopedOnly = Boolean(options?.scopedOnly)
  const deleteStorage = options?.deleteStorageObjects ?? deleteR2Objects

  const passportReturnCutoffDate = new Date(
    now.getTime() - PASSPORT_POST_RETURN_TTL_DAYS * DAY_MS
  )
  const passportReturnCutoffIso = passportReturnCutoffDate
    .toISOString()
    .slice(0, 10)
  const unbookedCutoffDate = new Date(
    now.getTime() - UNBOOKED_LEAD_TTL_DAYS * DAY_MS
  )

  const passportKeysToDelete = new Set<string>()
  const r2DeleteErrors: string[] = []
  let passportMediaObjectsPurged = 0
  const allR2Keys: string[] = []

  // ---------------------------------------------------------------------------
  // 1. 60-day post-return `passports/` R2 cleanup (`OD-06`, `AUD-26`)
  //    Delete R2 objects BEFORE scrubbing URLs from `hajjInquiryJson` so failed
  //    deletions automatically retry on the next run.
  // ---------------------------------------------------------------------------
  const canQueryApps =
    !scopedOnly || (options?.scopedApplicationIds?.length ?? 0) > 0

  const hajjAppEntries = new Map<
    string,
    { hajjInquiryJson: Record<string, unknown> | null; keys: Set<string> }
  >()

  if (canQueryApps) {
    const returnedConditions = [
      isNotNull(applications.ksaDepartureDate),
      lte(applications.ksaDepartureDate, passportReturnCutoffIso),
    ]
    if (options?.scopedApplicationIds?.length) {
      returnedConditions.push(
        inArray(applications.id, options.scopedApplicationIds)
      )
    }

    const returnedApps = await db
      .select({
        id: applications.id,
        hajjInquiryJson: applications.hajjInquiryJson,
      })
      .from(applications)
      .where(and(...returnedConditions))
      .limit(300)

    for (const app of returnedApps) {
      const appPassportKeys = new Set<string>()
      collectPassportKeysFromJson(app.hajjInquiryJson, appPassportKeys)
      if (appPassportKeys.size > 0) {
        hajjAppEntries.set(app.id, {
          hajjInquiryJson: app.hajjInquiryJson,
          keys: appPassportKeys,
        })
        for (const k of appPassportKeys) {
          passportKeysToDelete.add(k)
        }
      }
    }
  }

  if (passportKeysToDelete.size > 0) {
    const keys = Array.from(passportKeysToDelete)
    const failedHajjKeys = new Set<string>()
    try {
      const analyzed = analyzePortalDeleteResult(
        await deleteStorage(keys),
        keys
      )
      passportMediaObjectsPurged += analyzed.deletedCount
      allR2Keys.push(...analyzed.deletedKeys)
      r2DeleteErrors.push(...analyzed.errorMessages)
      for (const fk of analyzed.failedKeys) {
        failedHajjKeys.add(fk)
      }
    } catch (deleteErr: unknown) {
      r2DeleteErrors.push(
        deleteErr instanceof Error
          ? deleteErr.message
          : "Failed to delete Hajj passport media objects from storage"
      )
      for (const k of keys) {
        failedHajjKeys.add(k)
      }
    }

    for (const [appId, entry] of hajjAppEntries.entries()) {
      const anyDeleted = Array.from(entry.keys).some(
        (k) => !failedHajjKeys.has(k)
      )
      if (!anyDeleted) {
        continue
      }
      await db
        .update(applications)
        .set({
          hajjInquiryJson: scrubPassportUrlsInJson(
            entry.hajjInquiryJson,
            failedHajjKeys
          ) as Record<string, unknown> | null,
          updatedAt: now,
        })
        .where(eq(applications.id, appId))
    }
  }

  // ---------------------------------------------------------------------------
  // 1b. Spec 0029 + OD-12 + AUD-26 + AUD-41a:
  //     - Unpaid cancelled/rejected (>= 60d) & 24m unbooked leads: purge docs + redact `fullName = "[REDACTED]"`
  //     - 60-day post-return approved/paid bookings: purge docs + scrub passport numbers & expiryOverrideReason while preserving `fullName` (`ITO §174`)
  // ---------------------------------------------------------------------------
  const groupBRedactedAppIdSet = new Set<string>()

  if (canQueryApps) {
    const unpaidClosedAnd24mConditions = [
      sql`(
        EXISTS (
          SELECT 1 FROM ${applicationDocuments} ad
          WHERE ad.application_id = ${applications.id}
            AND ad.pii_purged_at IS NULL
        )
        OR EXISTS (
          SELECT 1 FROM ${applicationTravellers} atv
          WHERE atv.application_id = ${applications.id}
            AND (atv.pii_purged_at IS NULL OR atv.full_name IS DISTINCT FROM '[REDACTED]')
        )
      )`,
      or(
        and(
          inArray(applications.status, ["cancelled", "rejected"]),
          lte(applications.amountPaidPkr, 0),
          sql`COALESCE(${applications.decisionAt}, ${applications.updatedAt}, ${applications.createdAt}) <= ${passportReturnCutoffDate}`,
          sql`NOT EXISTS (
            SELECT 1 FROM ${applicationPayments} ap
            WHERE ap.application_id = ${applications.id}
              AND ap.verified_at IS NOT NULL
              AND ap.voided_at IS NULL
          )`
        ),
        and(
          lte(applications.createdAt, unbookedCutoffDate),
          ne(applications.status, "approved"),
          eq(applications.paymentStatus, "unpaid"),
          lte(applications.amountPaidPkr, 0),
          sql`NOT EXISTS (
            SELECT 1 FROM ${applicationPayments} ap
            WHERE ap.application_id = ${applications.id}
          )`
        )
      ),
    ]
    if (options?.scopedApplicationIds?.length) {
      unpaidClosedAnd24mConditions.push(
        inArray(applications.id, options.scopedApplicationIds)
      )
    }

    const groupBCandidateApps = await db
      .select({ id: applications.id })
      .from(applications)
      .where(and(...unpaidClosedAnd24mConditions))
      .orderBy(asc(applications.createdAt))
      .limit(500)

    const groupBIds = groupBCandidateApps.map((r) => r.id)
    for (const id of groupBIds) {
      groupBRedactedAppIdSet.add(id)
    }

    if (groupBIds.length > 0) {
      const groupBRes = await purgePortalDocsAndTravellersForApps({
        applicationIds: groupBIds,
        redactTravellerFullName: true,
        now,
        deleteStorage,
      })
      passportMediaObjectsPurged += groupBRes.deletedCount
      allR2Keys.push(...groupBRes.deletedKeys)
      r2DeleteErrors.push(...groupBRes.errorMessages)
    }

    const decisionFallbackCutoffDate = new Date(now.getTime() - 150 * DAY_MS)
    const arrivalLongStayCutoffIso = decisionFallbackCutoffDate
      .toISOString()
      .slice(0, 10)
    const portalPurgeConditions = [
      sql`(
        EXISTS (
          SELECT 1 FROM ${applicationDocuments} ad
          WHERE ad.application_id = ${applications.id}
            AND ad.pii_purged_at IS NULL
        )
        OR EXISTS (
          SELECT 1 FROM ${applicationTravellers} atv
          WHERE atv.application_id = ${applications.id}
            AND atv.pii_purged_at IS NULL
        )
      )`,
      or(
        and(
          isNotNull(applications.ksaDepartureDate),
          lte(applications.ksaDepartureDate, passportReturnCutoffIso)
        ),
        and(
          isNull(applications.ksaDepartureDate),
          isNotNull(groupDepartures.returnDate),
          lte(groupDepartures.returnDate, passportReturnCutoffIso)
        ),
        and(
          isNull(applications.ksaDepartureDate),
          isNull(groupDepartures.returnDate),
          isNotNull(groupTickets.returnDate),
          lte(groupTickets.returnDate, passportReturnCutoffIso)
        ),
        and(
          isNull(applications.ksaDepartureDate),
          isNull(groupDepartures.returnDate),
          isNull(groupTickets.returnDate),
          isNotNull(groupTickets.outboundDate),
          or(
            and(
              isNotNull(applications.totalKsaDays),
              lte(groupTickets.outboundDate, passportReturnCutoffIso)
            ),
            and(
              isNull(applications.totalKsaDays),
              lte(groupTickets.outboundDate, arrivalLongStayCutoffIso)
            )
          )
        ),
        and(
          isNull(applications.ksaDepartureDate),
          isNull(groupDepartures.returnDate),
          isNull(groupTickets.returnDate),
          isNull(groupTickets.outboundDate),
          isNotNull(applications.ksaArrivalDate),
          or(
            and(
              isNotNull(applications.totalKsaDays),
              lte(applications.ksaArrivalDate, passportReturnCutoffIso)
            ),
            and(
              isNull(applications.totalKsaDays),
              lte(applications.ksaArrivalDate, arrivalLongStayCutoffIso)
            )
          )
        ),
        and(
          isNull(applications.ksaDepartureDate),
          isNull(groupDepartures.returnDate),
          isNull(groupTickets.returnDate),
          isNull(groupTickets.outboundDate),
          isNull(applications.ksaArrivalDate),
          eq(applications.status, "approved"),
          isNotNull(applications.decisionAt),
          lte(applications.decisionAt, decisionFallbackCutoffDate)
        )
      ),
    ]
    if (options?.scopedApplicationIds?.length) {
      portalPurgeConditions.push(
        inArray(applications.id, options.scopedApplicationIds)
      )
    }

    const candidatePortalApps = await db
      .select({
        id: applications.id,
        status: applications.status,
        decisionAt: applications.decisionAt,
        ksaArrivalDate: applications.ksaArrivalDate,
        ksaDepartureDate: applications.ksaDepartureDate,
        totalKsaDays: applications.totalKsaDays,
        groupReturnDate: groupDepartures.returnDate,
        ticketReturnDate: groupTickets.returnDate,
        ticketOutboundDate: groupTickets.outboundDate,
      })
      .from(applications)
      .leftJoin(
        groupDepartures,
        eq(applications.groupDepartureId, groupDepartures.id)
      )
      .leftJoin(groupTickets, eq(applications.groupTicketId, groupTickets.id))
      .where(and(...portalPurgeConditions))
      .orderBy(asc(applications.ksaDepartureDate), asc(applications.createdAt))
      .limit(500)

    const eligiblePortalAppIds: string[] = []
    for (const app of candidatePortalApps) {
      if (groupBRedactedAppIdSet.has(app.id)) {
        continue
      }

      const explicitReturnIso =
        app.ksaDepartureDate ??
        app.groupReturnDate ??
        app.ticketReturnDate ??
        null
      const effectiveArrivalIso =
        app.ksaArrivalDate ?? app.ticketOutboundDate ?? null

      // Long-stay null-departure safety (`AUD-26`): when return dates AND `totalKsaDays`
      // are null, assume max 90-day stay (`ksaArrivalDate + 90d`) + 60d retention = 150d.
      const anchorReturnDateIso = explicitReturnIso
        ? resolveAnchorReturnDateIso({
            ksaDepartureDate: app.ksaDepartureDate,
            groupReturnDate: app.groupReturnDate ?? app.ticketReturnDate ?? null,
            ksaArrivalDate: effectiveArrivalIso,
            totalKsaDays: app.totalKsaDays,
          })
        : effectiveArrivalIso
          ? app.totalKsaDays !== null && app.totalKsaDays !== undefined
            ? resolveAnchorReturnDateIso({
                ksaArrivalDate: effectiveArrivalIso,
                totalKsaDays: app.totalKsaDays,
              })
            : addDays(effectiveArrivalIso.slice(0, 10), 90)
          : null

      const isReturnExpired =
        anchorReturnDateIso !== null &&
        anchorReturnDateIso <= passportReturnCutoffIso
      const isNullDateDecisionExpired =
        anchorReturnDateIso === null &&
        app.status === "approved" &&
        app.decisionAt !== null &&
        app.decisionAt <= decisionFallbackCutoffDate

      if (isReturnExpired || isNullDateDecisionExpired) {
        eligiblePortalAppIds.push(app.id)
      }
    }

    if (eligiblePortalAppIds.length > 0) {
      const groupARes = await purgePortalDocsAndTravellersForApps({
        applicationIds: eligiblePortalAppIds,
        redactTravellerFullName: false,
        now,
        deleteStorage,
      })
      passportMediaObjectsPurged += groupARes.deletedCount
      allR2Keys.push(...groupARes.deletedKeys)
      r2DeleteErrors.push(...groupARes.errorMessages)
    }
  }

  // ---------------------------------------------------------------------------
  // 2. 24-month (`730d`) unbooked lead PII redaction (`OD-06`, `OD-12`, `AUD-26`)
  // ---------------------------------------------------------------------------
  let unbookedLeadsRedacted = 0
  if (canQueryApps) {
    const unbookedConditions = [
      lte(applications.createdAt, unbookedCutoffDate),
      ne(applications.status, "approved"),
      eq(applications.paymentStatus, "unpaid"),
      lte(applications.amountPaidPkr, 0),
      ne(applications.customerName, "[REDACTED EXPIRED LEAD]"),
      sql`NOT EXISTS (
        SELECT 1
        FROM ${applicationPayments} ap
        WHERE ap.application_id = ${applications.id}
      )`,
    ]
    if (options?.scopedApplicationIds?.length) {
      unbookedConditions.push(
        inArray(applications.id, options.scopedApplicationIds)
      )
    }

    const expiredUnbookedLeads = await db
      .select({
        id: applications.id,
        hajjInquiryJson: applications.hajjInquiryJson,
      })
      .from(applications)
      .where(and(...unbookedConditions))
      .limit(300)

    if (expiredUnbookedLeads.length > 0) {
      const ids = expiredUnbookedLeads.map((r) => r.id)
      const unbookedHajjKeys = new Set<string>()
      for (const lead of expiredUnbookedLeads) {
        collectPassportKeysFromJson(lead.hajjInquiryJson, unbookedHajjKeys)
      }
      if (unbookedHajjKeys.size > 0) {
        const keyList = Array.from(unbookedHajjKeys)
        try {
          const analyzed = analyzePortalDeleteResult(
            await deleteStorage(keyList),
            keyList
          )
          passportMediaObjectsPurged += analyzed.deletedCount
          allR2Keys.push(...analyzed.deletedKeys)
          r2DeleteErrors.push(...analyzed.errorMessages)
        } catch (deleteErr: unknown) {
          r2DeleteErrors.push(
            deleteErr instanceof Error
              ? deleteErr.message
              : "Failed to delete expired lead Hajj passport objects from storage"
          )
        }
      }

      const docsRes = await purgePortalDocsAndTravellersForApps({
        applicationIds: ids,
        redactTravellerFullName: true,
        now,
        deleteStorage,
      })
      passportMediaObjectsPurged += docsRes.deletedCount
      allR2Keys.push(...docsRes.deletedKeys)
      r2DeleteErrors.push(...docsRes.errorMessages)

      const redacted = await db
        .update(applications)
        .set({
          customerName: "[REDACTED EXPIRED LEAD]",
          customerPhone: "REDACTED",
          customerWhatsapp: "REDACTED",
          customerCity: "REDACTED",
          customerEmail: null,
          specialRequests: null,
          revisionNotesCustomer: null,
          hajjInquiryJson: null,
          updatedAt: now,
        })
        .where(inArray(applications.id, ids))
        .returning({ id: applications.id })
      unbookedLeadsRedacted = redacted.length
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Expired `session` and `verification` cleanup (`OD-06`)
  // ---------------------------------------------------------------------------
  let expiredSessionsDeleted = 0
  const canPurgeSessions =
    !scopedOnly || (options?.scopedSessionIds?.length ?? 0) > 0
  if (canPurgeSessions) {
    const sessionConditions = [lt(sessionTable.expiresAt, now)]
    if (options?.scopedSessionIds?.length) {
      sessionConditions.push(inArray(sessionTable.id, options.scopedSessionIds))
    }
    const deletedSessions = await db
      .delete(sessionTable)
      .where(and(...sessionConditions))
      .returning({ id: sessionTable.id })
    expiredSessionsDeleted = deletedSessions.length
  }

  let expiredVerificationsDeleted = 0
  const canPurgeVerifications =
    !scopedOnly || (options?.scopedVerificationIds?.length ?? 0) > 0
  if (canPurgeVerifications) {
    const verificationConditions = [lt(verificationTable.expiresAt, now)]
    if (options?.scopedVerificationIds?.length) {
      verificationConditions.push(
        inArray(verificationTable.id, options.scopedVerificationIds)
      )
    }
    const deletedVerifications = await db
      .delete(verificationTable)
      .where(and(...verificationConditions))
      .returning({ id: verificationTable.id })
    expiredVerificationsDeleted = deletedVerifications.length
  }

  // ---------------------------------------------------------------------------
  // 4. Prune expired rate-limit stores, 30d vendor_sync_items payloads/quarantined rows,
  //    and 90d vendor_sync_runs while keeping active `staged` & `backup_standby` untouched (`Spec 0068` AC-4)
  // ---------------------------------------------------------------------------
  let expiredRateLimitBucketsDeleted = 0
  let staleRateLimitRowsDeleted = 0
  let staleVendorSyncItemsDeleted = 0
  let removedUpstreamPayloadsPruned = 0
  let staleVendorSyncRunsDeleted = 0

  if (!scopedOnly) {
    const deletedBuckets = await db
      .delete(rateLimitBuckets)
      .where(lt(rateLimitBuckets.expiresAt, now))
      .returning({ key: rateLimitBuckets.key })
    expiredRateLimitBucketsDeleted = deletedBuckets.length

    const rateLimitCutoffMs = now.getTime() - DAY_MS
    try {
      const deletedRateLimit = await db
        .delete(rateLimitTable)
        .where(lt(rateLimitTable.lastRequest, rateLimitCutoffMs))
        .returning({ id: rateLimitTable.id })
      staleRateLimitRowsDeleted = deletedRateLimit.length
    } catch (err) {
      logger.warn("Non-fatal Better Auth rate_limit prune warning", {
        error: err instanceof Error ? err.message : String(err),
      })
    }

    const vendorSync30dCutoff = new Date(now.getTime() - 30 * DAY_MS)
    const prunedRemovedPayloads = await db
      .update(vendorSyncItems)
      .set({ payloadJson: null, updatedAt: now })
      .where(
        and(
          eq(vendorSyncItems.status, "removed_upstream"),
          lt(vendorSyncItems.lastSyncedAt, vendorSync30dCutoff),
          isNotNull(vendorSyncItems.payloadJson)
        )
      )
      .returning({ id: vendorSyncItems.id })
    removedUpstreamPayloadsPruned = prunedRemovedPayloads.length

    // Delete ONLY unlinked `quarantined` rows older than 30 days; never delete active `staged`
    // or published/standby rows.
    const deletedSyncItems = await db
      .delete(vendorSyncItems)
      .where(
        and(
          eq(vendorSyncItems.status, "quarantined"),
          lt(vendorSyncItems.lastSyncedAt, vendorSync30dCutoff),
          isNull(vendorSyncItems.publishedPackageId),
          isNull(vendorSyncItems.publishedDepartureId),
          isNull(vendorSyncItems.publishedTicketId)
        )
      )
      .returning({ id: vendorSyncItems.id })
    staleVendorSyncItemsDeleted = deletedSyncItems.length

    const vendorSyncRuns90dCutoff = new Date(now.getTime() - 90 * DAY_MS)
    const deletedSyncRuns = await db
      .delete(vendorSyncRuns)
      .where(lt(vendorSyncRuns.startedAt, vendorSyncRuns90dCutoff))
      .returning({ id: vendorSyncRuns.id })
    staleVendorSyncRunsDeleted = deletedSyncRuns.length
  }

  return {
    executedAt: now.toISOString(),
    passportMediaObjectsPurged,
    deletedR2Keys: allR2Keys,
    unbookedLeadsRedacted,
    expiredSessionsDeleted,
    expiredVerificationsDeleted,
    expiredRateLimitBucketsDeleted,
    staleRateLimitRowsDeleted,
    staleVendorSyncItemsDeleted,
    removedUpstreamPayloadsPruned,
    staleVendorSyncRunsDeleted,
    r2DeleteErrors,
  }
}

export const runPiiAndMediaRetentionPurgeInline = runPiiAndMediaRetentionPurge

export interface NightlyExpiredInventorySweepSummary {
  todayPkt: string
  closedDepartures: number
  closedTickets: number
  deactivatedPackages: number
  expiredCatalogRates: number
  bumpedRevision: number | null
}

/**
 * Nightly PKT expired-inventory closure sweep (`Spec 0063` AC-5 + `Spec 0068` AC-4).
 * 1. Marks past-dated `group_departures` (`open`/`filling_fast`/`sold_out`) as `closed` (`expired`).
 * 2. Marks past-dated active `group_tickets` as `closed` + `isActive = false` (`expired`).
 * 3. Deactivates childless active `group_packages` STRICTLY where `package_mode = 'with_flight'`
 *    (preserving `land_only` packages) and zero future non-closed departures remain.
 * 4. Soft-expires `vendor_catalog_rates` (`is_active = false` where `valid_until < todayPkt`).
 * 5. Atomically bumps `agency_settings.inventory_revision` whenever any row mutates.
 */
export async function runNightlyExpiredInventorySweep(
  database: Database = db,
  now: Date = new Date()
): Promise<NightlyExpiredInventorySweepSummary> {
  const todayPkt = getPktTodayIso(now)

  return database.transaction(async (tx) => {
    const closedDepartureRows = await tx
      .update(groupDepartures)
      .set({
        status: "closed",
        closedReason: "expired",
        updatedAt: now,
      })
      .where(
        and(
          lt(groupDepartures.departureDate, todayPkt),
          inArray(groupDepartures.status, ["open", "filling_fast", "sold_out"])
        )
      )
      .returning({ id: groupDepartures.id })

    const closedTicketRows = await tx
      .update(groupTickets)
      .set({
        status: "closed",
        isActive: false,
        closedReason: "expired",
        updatedAt: now,
      })
      .where(
        and(
          lt(groupTickets.outboundDate, todayPkt),
          eq(groupTickets.isActive, true)
        )
      )
      .returning({ id: groupTickets.id })

    const deactivatedPackageRows = await tx
      .update(groupPackages)
      .set({
        isActive: false,
        updatedAt: now,
      })
      .where(
        and(
          eq(groupPackages.isActive, true),
          eq(groupPackages.packageMode, "with_flight"),
          sql`NOT EXISTS (
            SELECT 1
            FROM group_departures gd
            WHERE gd.package_id = ${groupPackages.id}
              AND gd.departure_date >= ${todayPkt}
              AND gd.status <> 'closed'
          )`
        )
      )
      .returning({ id: groupPackages.id })

    const expiredCatalogRateRows = await tx
      .update(vendorCatalogRates)
      .set({
        isActive: false,
        updatedAt: now,
      })
      .where(
        and(
          eq(vendorCatalogRates.isActive, true),
          isNotNull(vendorCatalogRates.validUntil),
          lt(vendorCatalogRates.validUntil, todayPkt)
        )
      )
      .returning({ id: vendorCatalogRates.id })

    const closedDepartures = closedDepartureRows.length
    const closedTickets = closedTicketRows.length
    const deactivatedPackages = deactivatedPackageRows.length
    const expiredCatalogRates = expiredCatalogRateRows.length
    let bumpedRevision: number | null = null

    if (
      closedDepartures +
        closedTickets +
        deactivatedPackages +
        expiredCatalogRates >
      0
    ) {
      bumpedRevision = await bumpInventoryRevisionTx(tx)
    }

    return {
      todayPkt,
      closedDepartures,
      closedTickets,
      deactivatedPackages,
      expiredCatalogRates,
      bumpedRevision,
    }
  })
}

export function resolveProductionRevalidateOrigin(
  rawUrl: string | null | undefined
): string | null {
  const trimmed = (rawUrl ?? "").trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:") return null
    const host = parsed.hostname.toLowerCase()
    if (
      !host ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host === "[::1]" ||
      host.endsWith(".local") ||
      host.endsWith(".vercel.app")
    ) {
      return null
    }
    return parsed.origin
  } catch {
    return null
  }
}

export interface TriggerProductionRevalidateParams {
  packagesMutated: boolean
  ticketsMutated: boolean
  hotelsMutated: boolean
  reason?: string
  appUrl?: string | null
  token?: string | null
  fetchFn?: typeof fetch
}

export interface TriggerProductionRevalidateResult {
  ok: boolean
  skipped: boolean
  status?: number
  reason?: string
}

/**
 * Triggers `POST /api/admin/vendor-sync/revalidate` strictly against a verified production
 * `https://` origin using `VENDOR_SYNC_TOKEN` (`Spec 0068` AC-4).
 * Invoked ONLY from the production cron wrapper (never inside `runNightlyExpiredInventorySweep`
 * or `.env.audit` tests) and never throws to avoid masking DB sweep results.
 */
export async function triggerProductionInventoryRevalidate(
  params: TriggerProductionRevalidateParams
): Promise<TriggerProductionRevalidateResult> {
  if (
    !params.packagesMutated &&
    !params.ticketsMutated &&
    !params.hotelsMutated
  ) {
    return { ok: true, skipped: true, reason: "no_mutations" }
  }

  const origin = resolveProductionRevalidateOrigin(
    params.appUrl ?? process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL
  )
  const token = (params.token ?? process.env.VENDOR_SYNC_TOKEN ?? "").trim()

  if (!origin) {
    logger.warn(
      "Skipping nightly inventory revalidation: non-production or missing APP_URL",
      { reason: params.reason ?? "nightly_expiry_sweep" }
    )
    return { ok: false, skipped: true, reason: "non_production_app_url" }
  }
  if (token.length < 24) {
    logger.warn(
      "Skipping nightly inventory revalidation: VENDOR_SYNC_TOKEN unset or shorter than 24 chars",
      { reason: params.reason ?? "nightly_expiry_sweep" }
    )
    return { ok: false, skipped: true, reason: "missing_vendor_sync_token" }
  }

  const doFetch = params.fetchFn ?? fetch
  try {
    const response = await doFetch(`${origin}/api/admin/vendor-sync/revalidate`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        packagesMutated: params.packagesMutated,
        ticketsMutated: params.ticketsMutated,
        hotelsMutated: params.hotelsMutated,
        reason: params.reason ?? "nightly_expiry_sweep",
      }),
      signal: AbortSignal.timeout(15_000),
    })

    if (!response.ok) {
      logger.warn("Nightly inventory revalidation returned non-OK status", {
        status: response.status,
        origin,
      })
      return {
        ok: false,
        skipped: false,
        status: response.status,
        reason: `http_${response.status}`,
      }
    }

    return { ok: true, skipped: false, status: response.status }
  } catch (err: unknown) {
    logger.warn("Non-fatal nightly inventory revalidation error", {
      origin,
      error: err instanceof Error ? err.message : String(err),
    })
    return {
      ok: false,
      skipped: false,
      reason: err instanceof Error ? err.message : "fetch_failed",
    }
  }
}

/**
 * Scheduled Cron #4: Nightly PII & Media Retention Purge + Expired-Inventory Sweep (`T-074`, `OD-06`, `OD-07`, `Spec 0063` AC-5, `Spec 0068` AC-4).
 * Runs once nightly at `03:30 PKT` (`Asia/Karachi`, `PRODUCTION` only, `concurrencyLimit: 1`).
 */
export const piiAndMediaRetentionPurgeSchedule = schedules.task({
  id: "pii-and-media-retention-purge",
  cron: {
    pattern: "30 3 * * *",
    timezone: "Asia/Karachi",
    environments: ["PRODUCTION"],
  },
  queue: scheduledMaintenanceQueue,
  maxDuration: 240,
  run: async () => {
    try {
      const summary = await runPiiAndMediaRetentionPurge()
      logger.info("Completed nightly PII & media retention purge (OD-06)", {
        passportMediaObjectsPurged: summary.passportMediaObjectsPurged,
        unbookedLeadsRedacted: summary.unbookedLeadsRedacted,
        expiredSessionsDeleted: summary.expiredSessionsDeleted,
        expiredVerificationsDeleted: summary.expiredVerificationsDeleted,
        expiredRateLimitBucketsDeleted: summary.expiredRateLimitBucketsDeleted,
        staleRateLimitRowsDeleted: summary.staleRateLimitRowsDeleted,
        staleVendorSyncItemsDeleted: summary.staleVendorSyncItemsDeleted,
        removedUpstreamPayloadsPruned: summary.removedUpstreamPayloadsPruned,
        staleVendorSyncRunsDeleted: summary.staleVendorSyncRunsDeleted,
      })

      const expirySweep = await runNightlyExpiredInventorySweep(db, new Date())
      logger.info("Completed nightly expired-inventory closure sweep", {
        todayPkt: expirySweep.todayPkt,
        closedDepartures: expirySweep.closedDepartures,
        closedTickets: expirySweep.closedTickets,
        deactivatedPackages: expirySweep.deactivatedPackages,
        expiredCatalogRates: expirySweep.expiredCatalogRates,
        bumpedRevision: expirySweep.bumpedRevision,
      })

      const revalidateResult = await triggerProductionInventoryRevalidate({
        packagesMutated:
          expirySweep.closedDepartures > 0 ||
          expirySweep.deactivatedPackages > 0,
        ticketsMutated: expirySweep.closedTickets > 0,
        hotelsMutated: expirySweep.expiredCatalogRates > 0,
        reason: "nightly_expiry_sweep",
      })

      return { ...summary, expirySweep, revalidateResult }
    } catch (error) {
      return rethrowAsTaskError(
        error,
        "Nightly PII & media retention purge failed"
      )
    }
  },
})
