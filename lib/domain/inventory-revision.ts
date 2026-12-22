import { eq, sql } from "drizzle-orm"
import type { DbOrTx } from "@/db"
import { agencySettings } from "@/db/schema"

export const AGENCY_SETTINGS_SINGLETON_ID = "default"

/**
 * Atomically increments `agency_settings.inventory_revision` inside an active
 * transaction (or DB handle) and returns the new monotonic revision number.
 * Ensures cross-lambda storefront caches observe fresh inventory/pricing writes.
 */
export async function bumpInventoryRevisionTx(tx: DbOrTx): Promise<number | null> {
  const whereChain = tx
    .update(agencySettings)
    .set({
      inventoryRevision: sql`${agencySettings.inventoryRevision} + 1`,
    })
    .where(eq(agencySettings.id, AGENCY_SETTINGS_SINGLETON_ID))

  if (
    typeof (whereChain as { returning?: unknown }).returning === "function"
  ) {
    const returningChain = whereChain as {
      returning: (fields: {
        inventoryRevision: typeof agencySettings.inventoryRevision
      }) => Promise<Array<{ inventoryRevision: number | null }>>
    }
    const [updated] = await returningChain.returning({
      inventoryRevision: agencySettings.inventoryRevision,
    })
    return updated?.inventoryRevision !== undefined &&
      updated?.inventoryRevision !== null
      ? Number(updated.inventoryRevision)
      : 1
  }

  await whereChain
  return null
}

/**
 * Reads the current monotonic `agency_settings.inventory_revision` counter.
 * Falls back to `1` when the singleton row has not been seeded yet.
 */
export async function getCurrentInventoryRevision(
  dbOrTx: DbOrTx
): Promise<number> {
  const [row] = await dbOrTx
    .select({ inventoryRevision: agencySettings.inventoryRevision })
    .from(agencySettings)
    .where(eq(agencySettings.id, AGENCY_SETTINGS_SINGLETON_ID))
    .limit(1)

  return Number(row?.inventoryRevision ?? 1)
}
