import { queue } from "@trigger.dev/sdk"

/**
 * Overlap guard (`concurrencyLimit: 1`) for scheduled maintenance, SLA, and
 * retention cron jobs (`T-074`).
 */
export const scheduledMaintenanceQueue = queue({
  name: "scheduled-maintenance-queue",
  concurrencyLimit: 1,
})
