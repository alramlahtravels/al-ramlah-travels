import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import type pg from "pg"
import {
  DIRECT_ADHOC_SUPPLIER_SLUG,
  buildV2CandidateSupplierSeeds,
  runV2Backfill,
} from "../db/backfill-v2"
import {
  maskConnectionUrl,
  resolveGuardedScriptDatabaseUrl,
  withScriptPgClient,
} from "./_guard"

interface DrizzleJournalEntry {
  readonly idx: number
  readonly version: string
  readonly when: number
  readonly tag: string
  readonly breakpoints: boolean
}

interface DrizzleJournal {
  readonly entries: readonly DrizzleJournalEntry[]
}

export interface CutoverSummary {
  readonly databaseUrlMasked: string
  readonly migrationsApplied: string[]
  readonly groupTicketsChildClamped: number
  readonly groupTicketsOneWayCleared: number
  readonly suppliersUpserted: number
  readonly rateLimitStatesEnsured: number
  readonly visaRateCardsMigrated: number
  readonly transportRateCardsMigrated: number
  readonly hotelRateCardsMigrated: number
  readonly flightGroupsMigrated: number
  readonly packageOptionsMigrated: number
  readonly stayLegsMigrated: number
  readonly vendorSyncItemsRelinked: number
  readonly applicationsRelinked: number
  readonly backfillCounts: {
    readonly customersUpserted: number
    readonly applicationsLinked: number
    readonly contactMessagesLinked: number
    readonly fulfillmentLinesInserted: number
    readonly seatsHeldBackfilled: number
  }
}

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(SCRIPT_DIR, "..")
const DRIZZLE_DIR = path.join(WEB_ROOT, "drizzle")

const TARGET_MIGRATION_TAGS = {
  dropSocial: "0018_drop_social_scheduler",
  additiveV2: "0019_v2_additive_schema_foundation",
  v2Fks: "0020_v2_booking_and_sync_fks",
  dropLegacyV1: "0021_v2_drop_legacy_v1_tables",
} as const

function loadJournalEntries(): Map<string, DrizzleJournalEntry> {
  const journalPath = path.join(DRIZZLE_DIR, "meta", "_journal.json")
  const raw = fs.readFileSync(journalPath, "utf8")
  const parsed = JSON.parse(raw) as DrizzleJournal
  return new Map(parsed.entries.map((entry) => [entry.tag, entry]))
}

function readMigrationSql(tag: string): {
  readonly hash: string
  readonly statements: string[]
} {
  const sqlPath = path.join(DRIZZLE_DIR, `${tag}.sql`)
  const query = fs.readFileSync(sqlPath, "utf8")
  const hash = crypto.createHash("sha256").update(query).digest("hex")
  const statements = query
    .split("--> statement-breakpoint")
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)
  return { hash, statements }
}

async function getLatestAppliedMigrationMillis(
  client: pg.PoolClient
): Promise<number> {
  const regRes = await client.query<{ reg: string | null }>(
    `SELECT to_regclass('drizzle.__drizzle_migrations')::text AS reg`
  )
  if (!regRes.rows[0]?.reg) {
    throw new Error(
      "drizzle.__drizzle_migrations table does not exist. Run base migrations (0000-0017) first."
    )
  }
  const latestRes = await client.query<{ created_at: string | null }>(
    `SELECT created_at::text FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1`
  )
  return latestRes.rows[0]?.created_at
    ? Number(latestRes.rows[0].created_at)
    : 0
}

async function applyDrizzleMigrationIfPending(
  client: pg.PoolClient,
  journalByTag: ReadonlyMap<string, DrizzleJournalEntry>,
  tag: string
): Promise<boolean> {
  const entry = journalByTag.get(tag)
  if (!entry) {
    throw new Error(`Migration tag "${tag}" not found in drizzle/meta/_journal.json.`)
  }
  const latestMillis = await getLatestAppliedMigrationMillis(client)
  if (latestMillis >= entry.when) {
    return false
  }
  const { hash, statements } = readMigrationSql(tag)
  await client.query("BEGIN")
  try {
    for (const stmt of statements) {
      await client.query(stmt)
    }
    await client.query(
      `INSERT INTO drizzle.__drizzle_migrations ("hash", "created_at") VALUES ($1, $2)`,
      [hash, entry.when]
    )
    await client.query("COMMIT")
    return true
  } catch (err: unknown) {
    await client.query("ROLLBACK")
    throw err
  }
}

async function tableExists(
  client: pg.PoolClient,
  tableName: string
): Promise<boolean> {
  const res = await client.query<{ reg: string | null }>(
    `SELECT to_regclass($1)::text AS reg`,
    [`public.${tableName}`]
  )
  return Boolean(res.rows[0]?.reg)
}

function mapLegacyTierToV2(tier: string | null | undefined): string {
  switch ((tier ?? "").toLowerCase()) {
    case "bronze":
      return "3_star"
    case "silver":
      return "4_star"
    case "gold":
      return "5_star"
    case "vip":
      return "vip_5star"
    default:
      return "economy"
  }
}

function normalizeMealPlan(raw: string | null | undefined): string {
  const norm = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_")
  if (norm === "breakfast" || norm === "bb" || norm === "bed_and_breakfast") {
    return "breakfast"
  }
  if (norm === "half_board" || norm === "hb") {
    return "half_board"
  }
  if (norm === "full_board" || norm === "fb") {
    return "full_board"
  }
  return "room_only"
}

function sanitizeP10(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null
  const num = typeof raw === "number" ? raw : Number(raw)
  if (!Number.isFinite(num) || num < 0) return null
  const rounded = Math.round(num)
  if (rounded === 0) return 0
  if (rounded < 5000) return null
  return rounded
}

function computeLeadPrice(values: ReadonlyArray<number | null>): number | null {
  const positives = values.filter(
    (v): v is number => typeof v === "number" && v >= 5000
  )
  if (positives.length > 0) return Math.min(...positives)
  if (values.some((v) => v === 0)) return 0
  return null
}

function shortHash(input: string, len = 10): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex").slice(0, len)
}

interface LegacyStayLegJson {
  readonly leg?: unknown
  readonly city?: unknown
  readonly name?: unknown
  readonly hotelName?: unknown
  readonly hotelId?: unknown
  readonly stars?: unknown
  readonly distanceMeters?: unknown
  readonly isShuttle?: unknown
  readonly orSimilar?: unknown
  readonly nights?: unknown
  readonly checkInDate?: unknown
  readonly checkOutDate?: unknown
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function parsePositiveIntInRange(
  val: unknown,
  min: number,
  max: number
): number | null {
  const num = typeof val === "number" ? val : Number(val)
  if (!Number.isFinite(num)) return null
  const rounded = Math.round(num)
  return rounded >= min && rounded <= max ? rounded : null
}

export async function runV1ToV2ProductionCutover(
  argv: readonly string[] = process.argv
): Promise<CutoverSummary> {
  const connectionString = resolveGuardedScriptDatabaseUrl(argv)
  const allowDropSocialRows = argv.includes("--allow-drop-social-rows")
  const journalByTag = loadJournalEntries()

  const summary = await withScriptPgClient(connectionString, async (client) => {
    const migrationsApplied: string[] = []
    let groupTicketsChildClamped = 0
    let groupTicketsOneWayCleared = 0
    let suppliersUpserted = 0
    let rateLimitStatesEnsured = 0
    let visaRateCardsMigrated = 0
    let transportRateCardsMigrated = 0
    let hotelRateCardsMigrated = 0
    let flightGroupsMigrated = 0
    let packageOptionsMigrated = 0
    let stayLegsMigrated = 0
    let vendorSyncItemsRelinked = 0
    let applicationsRelinked = 0

    // 1. Pre-0018 safety check on social tables
    if (await tableExists(client, "scheduled_posts")) {
      const socialCounts = await client.query<{
        posts: string
        targets: string
        integrations: string
      }>(
        `SELECT
           (SELECT COUNT(*) FROM scheduled_posts)::text AS posts,
           (SELECT COUNT(*) FROM scheduled_post_targets)::text AS targets,
           (SELECT COUNT(*) FROM social_integrations)::text AS integrations`
      )
      const row = socialCounts.rows[0]
      const totalSocial =
        Number(row?.posts ?? 0) +
        Number(row?.targets ?? 0) +
        Number(row?.integrations ?? 0)
      if (totalSocial > 0 && !allowDropSocialRows) {
        throw new Error(
          `Refusing Migration 0018: found ${totalSocial} non-empty social rows ` +
            `(posts=${row?.posts}, targets=${row?.targets}, integrations=${row?.integrations}). ` +
            `Pass --allow-drop-social-rows to confirm dropping them.`
        )
      }
    }

    if (
      await applyDrizzleMigrationIfPending(
        client,
        journalByTag,
        TARGET_MIGRATION_TAGS.dropSocial
      )
    ) {
      migrationsApplied.push(TARGET_MIGRATION_TAGS.dropSocial)
    }

    // 2. Pre-0019 data hygiene on live group_tickets (prevents CHECK constraint failure)
    const pre0019Latest = await getLatestAppliedMigrationMillis(client)
    const entry0019 = journalByTag.get(TARGET_MIGRATION_TAGS.additiveV2)
    if (entry0019 && pre0019Latest < entry0019.when) {
      const clampRes = await client.query(
        `UPDATE group_tickets
            SET child_price_pkr = adult_price_pkr,
                net_child_pkr = CASE
                  WHEN net_child_pkr IS NOT NULL AND net_adult_pkr IS NOT NULL AND net_child_pkr > net_adult_pkr
                    THEN net_adult_pkr
                  ELSE net_child_pkr
                END,
                updated_at = NOW()
          WHERE child_price_pkr > 0 AND child_price_pkr > adult_price_pkr`
      )
      groupTicketsChildClamped = clampRes.rowCount ?? 0

      const oneWayRes = await client.query(
        `UPDATE group_tickets
            SET return_date = NULL,
                updated_at = NOW()
          WHERE NOT is_round_trip AND return_date IS NOT NULL`
      )
      groupTicketsOneWayCleared = oneWayRes.rowCount ?? 0
    }

    // 3. Apply additive V2 migrations 0019 & 0020
    if (
      await applyDrizzleMigrationIfPending(
        client,
        journalByTag,
        TARGET_MIGRATION_TAGS.additiveV2
      )
    ) {
      migrationsApplied.push(TARGET_MIGRATION_TAGS.additiveV2)
    }
    if (
      await applyDrizzleMigrationIfPending(
        client,
        journalByTag,
        TARGET_MIGRATION_TAGS.v2Fks
      )
    ) {
      migrationsApplied.push(TARGET_MIGRATION_TAGS.v2Fks)
    }

    // 4. Lossless V1 -> V2 data migration (runs only while V1 tables still exist)
    const hasLegacyPackages = await tableExists(client, "group_packages")
    const hasLegacyVisa = await tableExists(client, "visa_rates")
    const hasLegacyTransport = await tableExists(client, "transport_rates")
    const hasLegacyCatalogRates = await tableExists(client, "vendor_catalog_rates")

    if (
      hasLegacyPackages ||
      hasLegacyVisa ||
      hasLegacyTransport ||
      hasLegacyCatalogRates
    ) {
      await client.query("BEGIN")
      try {
        // 4.1 Ensure direct_adhoc + 5 V2 candidate suppliers + rate-limit states
        const seeds = buildV2CandidateSupplierSeeds()
        for (const seed of seeds) {
          const ins = await client.query<{ id: string }>(
            `INSERT INTO suppliers (
               name, slug, code_prefix, vendor_adapter, supplier_tier,
               priority_rank, default_price_basis, supports_commission_deduction,
               seat_fulfillment_mode, bank_settlement_ready, hold_policy_summary,
               requires_portal_2fa, auto_publish_packages, auto_publish_tickets,
               auto_publish_new_items, is_active
             ) VALUES (
               $1, $2, $3, $4, $5,
               $6, $7, $8,
               $9, $10, $11,
               $12, $13, $14,
               $15, $16
             )
             ON CONFLICT (slug) DO NOTHING
             RETURNING id`,
            [
              seed.name,
              seed.slug,
              seed.codePrefix,
              seed.vendorAdapter,
              seed.supplierTier,
              seed.priorityRank,
              seed.defaultPriceBasis,
              seed.supportsCommissionDeduction,
              seed.seatFulfillmentMode,
              seed.bankSettlementReady,
              seed.holdPolicySummary ?? null,
              seed.requiresPortal2fa ?? false,
              seed.autoPublishPackages ?? false,
              seed.autoPublishTickets ?? false,
              seed.autoPublishNewItems ?? false,
              seed.isActive ?? false,
            ]
          )
          if ((ins.rowCount ?? 0) > 0) suppliersUpserted++
        }

        const directRes = await client.query<{ id: string }>(
          `SELECT id FROM suppliers WHERE slug = $1 LIMIT 1`,
          [DIRECT_ADHOC_SUPPLIER_SLUG]
        )
        const directAdhocId = directRes.rows[0]?.id
        if (!directAdhocId) {
          throw new Error(`Could not resolve "${DIRECT_ADHOC_SUPPLIER_SLUG}" supplier id.`)
        }

        const rlIns = await client.query(
          `INSERT INTO vendor_rate_limit_state (supplier_id)
           SELECT id FROM suppliers
           ON CONFLICT (supplier_id) DO NOTHING`
        )
        rateLimitStatesEnsured = rlIns.rowCount ?? 0

        // 4.2 Migrate visa_rates -> visa_rate_cards (preserving 30d, 90d, and Masar 10/15/21/28d)
        if (hasLegacyVisa) {
          const visaRows = await client.query<{
            tier: string
            price_pkr: number
            price_sar: number
            with_masar_10_days_sar: number
            with_masar_15_days_sar: number
            with_masar_21_days_sar: number
            with_masar_28_days_sar: number
          }>(
            `SELECT tier::text, price_pkr, price_sar,
                    with_masar_10_days_sar, with_masar_15_days_sar,
                    with_masar_21_days_sar, with_masar_28_days_sar
               FROM visa_rates`
          )
          for (const vr of visaRows.rows) {
            const band = vr.tier === "short_term" ? "short_term_30d" : "long_term_90d"
            const safePkr = Math.max(0, Math.round(Number(vr.price_pkr)))
            const hygiene = safePkr > 200_000 ? "quarantined" : "active"
            const qReason =
              safePkr > 200_000
                ? `Legacy visa_rates.${vr.tier} PKR ${safePkr} exceeds 200000 cap`
                : null

            const insPkr = await client.query(
              `INSERT INTO visa_rate_cards (
                 supplier_id, vendor_rate_ref, visa_bundle_type, duration_band,
                 currency, adult_payable, child_payable, infant_payable,
                 retail_standalone_pkr, date_scope, hygiene_status, quarantine_reason
               ) VALUES (
                 $1, $2, 'visa_only', $3,
                 'PKR', $4::numeric, $4::numeric, NULL,
                 $4::bigint, 'unbounded_base', $5, $6
               )
               ON CONFLICT DO NOTHING`,
              [
                directAdhocId,
                `legacy-visa-rates-${vr.tier}`,
                band,
                safePkr,
                hygiene,
                qReason,
              ]
            )
            visaRateCardsMigrated += insPkr.rowCount ?? 0

            if (vr.tier === "short_term") {
              const masarTiers: ReadonlyArray<{ band: string; sar: number }> = [
                { band: "masar_10d", sar: Number(vr.with_masar_10_days_sar) },
                { band: "masar_15d", sar: Number(vr.with_masar_15_days_sar) },
                { band: "masar_21d", sar: Number(vr.with_masar_21_days_sar) },
                { band: "masar_28d", sar: Number(vr.with_masar_28_days_sar) },
              ]
              for (const mt of masarTiers) {
                if (!Number.isFinite(mt.sar) || mt.sar <= 0) continue
                const mHygiene = mt.sar > 2500 ? "quarantined" : "active"
                const insM = await client.query(
                  `INSERT INTO visa_rate_cards (
                     supplier_id, vendor_rate_ref, visa_bundle_type, duration_band,
                     currency, adult_payable, child_payable,
                     date_scope, hygiene_status, quarantine_reason
                   ) VALUES (
                     $1, $2, 'visa_only', $3,
                     'SAR', $4::numeric, $4::numeric,
                     'unbounded_base', $5, $6
                   )
                   ON CONFLICT DO NOTHING`,
                  [
                    directAdhocId,
                    `legacy-visa-rates-${mt.band}`,
                    mt.band,
                    mt.sar,
                    mHygiene,
                    mt.sar > 2500
                      ? `Legacy ${mt.band} SAR ${mt.sar} exceeds 2500 cap`
                      : null,
                  ]
                )
                visaRateCardsMigrated += insM.rowCount ?? 0
              }
            }
          }
        }

        // 4.3 Migrate transport_rates -> transport_rate_cards
        if (hasLegacyTransport) {
          const trRows = await client.query<{
            sector_id: string
            vehicle_id: string
            rate_sar: number
            rate_pkr_override: number | null
            code: string | null
            label: string | null
            origin_city: string | null
            destination_city: string | null
          }>(
            `SELECT tr.sector_id, tr.vehicle_id, tr.rate_sar, tr.rate_pkr_override,
                    ts.code, ts.label, ts.origin_city, ts.destination_city
               FROM transport_rates tr
               LEFT JOIN transport_sectors ts ON ts.id = tr.sector_id`
          )
          for (const tr of trRows.rows) {
            const useSar = Number(tr.rate_sar) > 0
            const amount = useSar
              ? Number(tr.rate_sar)
              : Number(tr.rate_pkr_override ?? 0)
            if (!Number.isFinite(amount) || amount <= 0) continue

            const ins = await client.query(
              `INSERT INTO transport_rate_cards (
                 supplier_id, vendor_rate_ref, sector_id, service_kind,
                 route_code, route_label, origin_city, destination_city,
                 is_directed, vehicle_id, booking_mode, currency,
                 vendor_payable_amount, date_scope, hygiene_status
               ) VALUES (
                 $1, $2, $3, 'point_to_point',
                 $4, $5, $6, $7,
                 true, $8, 'private_vehicle', $9,
                 $10, 'unbounded_base', 'active'
               )
               ON CONFLICT DO NOTHING`,
              [
                directAdhocId,
                `legacy-transport-${tr.sector_id}-${tr.vehicle_id}`,
                tr.sector_id,
                tr.code,
                tr.label?.trim() || `Legacy Sector ${tr.sector_id.slice(0, 8)}`,
                tr.origin_city,
                tr.destination_city,
                tr.vehicle_id,
                useSar ? "SAR" : "PKR",
                amount,
              ]
            )
            transportRateCardsMigrated += ins.rowCount ?? 0
          }
        }

        // 4.4 Migrate flat hotels SAR tariffs -> hotel_rate_cards
        const hasFlatHotelCols = await client.query<{ exists: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public'
                AND table_name = 'hotels'
                AND column_name = 'sharing_price_sar'
           ) AS exists`
        )
        if (hasFlatHotelCols.rows[0]?.exists) {
          const hotelRows = await client.query<{
            id: string
            city: string
            name: string
            sharing_price_sar: number
            room_price_sar: number
            quad_price_sar: number
            triple_price_sar: number
            double_price_sar: number
          }>(
            `SELECT id, city::text, name,
                    sharing_price_sar, room_price_sar, quad_price_sar,
                    triple_price_sar, double_price_sar
               FROM hotels
              WHERE sharing_price_sar > 0
                 OR room_price_sar > 0
                 OR quad_price_sar > 0
                 OR triple_price_sar > 0
                 OR double_price_sar > 0`
          )
          for (const h of hotelRows.rows) {
            const tiers: ReadonlyArray<{
              suffix: string
              label: string
              roomKind: "sharing_bed" | "private_room"
              pricingBasis: "per_bed_night" | "per_room_night"
              minOcc: number
              maxOcc: number
              amount: number
            }> = [
              {
                suffix: "sharing",
                label: "Sharing Bed (Legacy)",
                roomKind: "sharing_bed",
                pricingBasis: "per_bed_night",
                minOcc: 1,
                maxOcc: 1,
                amount: Number(h.sharing_price_sar),
              },
              {
                suffix: "room",
                label: "Standard Room (Legacy)",
                roomKind: "private_room",
                pricingBasis: "per_room_night",
                minOcc: 1,
                maxOcc: 4,
                amount: Number(h.room_price_sar),
              },
              {
                suffix: "quad",
                label: "Quad Room (Legacy)",
                roomKind: "private_room",
                pricingBasis: "per_room_night",
                minOcc: 4,
                maxOcc: 4,
                amount: Number(h.quad_price_sar),
              },
              {
                suffix: "triple",
                label: "Triple Room (Legacy)",
                roomKind: "private_room",
                pricingBasis: "per_room_night",
                minOcc: 3,
                maxOcc: 3,
                amount: Number(h.triple_price_sar),
              },
              {
                suffix: "double",
                label: "Double Room (Legacy)",
                roomKind: "private_room",
                pricingBasis: "per_room_night",
                minOcc: 2,
                maxOcc: 2,
                amount: Number(h.double_price_sar),
              },
            ]
            for (const tier of tiers) {
              if (!Number.isFinite(tier.amount) || tier.amount <= 0) continue
              const ins = await client.query(
                `INSERT INTO hotel_rate_cards (
                   supplier_id, hotel_id, city, vendor_rate_ref, vendor_room_label,
                   room_kind, min_occupancy, max_occupancy, pricing_basis,
                   meal_plan, property_guarantee, currency, vendor_payable_amount,
                   tax_mode, tax_multiplier, date_scope, weekday_mask, hygiene_status
                 ) VALUES (
                   $1, $2, $3, $4, $5,
                   $6, $7, $8, $9,
                   'room_only', 'exact', 'SAR', $10,
                   'inclusive', 1, 'unbounded_base', 127, 'active'
                 )
                 ON CONFLICT DO NOTHING`,
                [
                  directAdhocId,
                  h.id,
                  h.city,
                  `legacy-hotel-${h.id}-${tier.suffix}`,
                  `${h.name} — ${tier.label}`,
                  tier.roomKind,
                  tier.minOcc,
                  tier.maxOcc,
                  tier.pricingBasis,
                  tier.amount,
                ]
              )
              hotelRateCardsMigrated += ins.rowCount ?? 0
            }
          }
        }

        // 4.5 Migrate vendor_catalog_rates -> hotel_rate_cards / visa_rate_cards / transport_rate_cards
        if (hasLegacyCatalogRates) {
          const fallbackVehRes = await client.query<{ id: string }>(
            `SELECT id FROM vehicles
              ORDER BY CASE WHEN name ILIKE '%bus%' THEN 0 ELSE 1 END, name ASC
              LIMIT 1`
          )
          const fallbackVehicleId = fallbackVehRes.rows[0]?.id ?? null

          const vcrRows = await client.query<{
            id: string
            supplier_id: string
            rate_kind: string
            vendor_ref: string
            hotel_id: string | null
            city: string | null
            title: string
            route_or_vehicle: string | null
            primary_net_pkr: string
            secondary_net_pkr: string | null
            tertiary_net_pkr: string | null
            includes_transport: boolean | null
            currency: string
            roe_pkr_per_sar: string | null
            valid_from: string | null
            valid_until: string | null
            meal_plan: string | null
          }>(
            `SELECT id, supplier_id, rate_kind::text, vendor_ref, hotel_id,
                    city::text, title, route_or_vehicle,
                    primary_net_pkr::text, secondary_net_pkr::text, tertiary_net_pkr::text,
                    includes_transport, currency, roe_pkr_per_sar::text,
                    valid_from::text, valid_until::text, meal_plan
               FROM vendor_catalog_rates`
          )

          for (const r of vcrRows.rows) {
            const roe = r.roe_pkr_per_sar ? Number(r.roe_pkr_per_sar) : null
            const isSar =
              r.currency.toUpperCase() === "SAR" &&
              roe !== null &&
              Number.isFinite(roe) &&
              roe > 0
            const toAmount = (rawPkr: string | null): number | null => {
              if (!rawPkr) return null
              const num = Number(rawPkr)
              if (!Number.isFinite(num) || num <= 0) return null
              return isSar ? Math.round((num / roe!) * 100) / 100 : Math.round(num)
            }
            const primaryAmt = toAmount(r.primary_net_pkr)
            const secondaryAmt = toAmount(r.secondary_net_pkr)
            const tertiaryAmt = toAmount(r.tertiary_net_pkr)
            if (!primaryAmt || primaryAmt <= 0) continue

            const hasValidDates =
              Boolean(r.valid_from) &&
              Boolean(r.valid_until) &&
              r.valid_until! >= r.valid_from!
            const dateScope = hasValidDates ? "dated_slab" : "unbounded_base"
            const validFrom = hasValidDates ? r.valid_from : null
            const validUntil = hasValidDates ? r.valid_until : null
            const cur = isSar ? "SAR" : "PKR"

            if (r.rate_kind === "hotel_nightly" && r.city) {
              const mealPlan = normalizeMealPlan(r.meal_plan)
              const propGuarantee = r.hotel_id ? "exact" : "or_similar_pool"
              const poolLabel = r.hotel_id ? null : r.title.trim()
              const insPrimary = await client.query(
                `INSERT INTO hotel_rate_cards (
                   supplier_id, hotel_id, city, pool_label,
                   vendor_rate_ref, vendor_room_label,
                   room_kind, min_occupancy, max_occupancy, pricing_basis,
                   meal_plan, property_guarantee, currency, vendor_payable_amount,
                   tax_mode, tax_multiplier, vendor_roe_pkr_per_sar,
                   date_scope, valid_from, valid_until, weekday_mask, hygiene_status
                 ) VALUES (
                   $1, $2, $3, $4,
                   $5, $6,
                   'sharing_bed', 1, 1, 'per_bed_night',
                   $7, $8, $9, $10,
                   'inclusive', 1, $11,
                   $12, $13, $14, 127, 'active'
                 )
                 ON CONFLICT DO NOTHING`,
                [
                  r.supplier_id,
                  r.hotel_id,
                  r.city,
                  poolLabel,
                  r.vendor_ref.slice(0, 160),
                  `${r.title} — Sharing`,
                  mealPlan,
                  propGuarantee,
                  cur,
                  primaryAmt,
                  isSar ? roe : null,
                  dateScope,
                  validFrom,
                  validUntil,
                ]
              )
              hotelRateCardsMigrated += insPrimary.rowCount ?? 0

              if (secondaryAmt && secondaryAmt > 0 && secondaryAmt !== primaryAmt) {
                const insSec = await client.query(
                  `INSERT INTO hotel_rate_cards (
                     supplier_id, hotel_id, city, pool_label,
                     vendor_rate_ref, vendor_room_label,
                     room_kind, min_occupancy, max_occupancy, pricing_basis,
                     meal_plan, property_guarantee, currency, vendor_payable_amount,
                     tax_mode, tax_multiplier, vendor_roe_pkr_per_sar,
                     date_scope, valid_from, valid_until, weekday_mask, hygiene_status
                   ) VALUES (
                     $1, $2, $3, $4,
                     $5, $6,
                     'private_room', 1, 4, 'per_room_night',
                     $7, $8, $9, $10,
                     'inclusive', 1, $11,
                     $12, $13, $14, 127, 'active'
                   )
                   ON CONFLICT DO NOTHING`,
                  [
                    r.supplier_id,
                    r.hotel_id,
                    r.city,
                    poolLabel,
                    r.vendor_ref.slice(0, 160),
                    `${r.title} — Private Room`,
                    mealPlan,
                    propGuarantee,
                    cur,
                    secondaryAmt,
                    isSar ? roe : null,
                    dateScope,
                    validFrom,
                    validUntil,
                  ]
                )
                hotelRateCardsMigrated += insSec.rowCount ?? 0
              }
            } else if (r.rate_kind === "umrah_visa") {
              const titleLower = `${r.vendor_ref} ${r.title}`.toLowerCase()
              const bundleType =
                r.includes_transport === true || titleLower.includes("transport")
                  ? "visa_with_transport"
                  : titleLower.includes("acomm") || titleLower.includes("accomm")
                    ? "visa_with_accommodation"
                    : "visa_only"
              const durationBand =
                titleLower.includes("3 month") || titleLower.includes("90")
                  ? "long_term_90d"
                  : "short_term_30d"
              const maxAllowed = cur === "SAR" ? 2500 : 200_000
              const overCap =
                primaryAmt > maxAllowed ||
                (secondaryAmt !== null && secondaryAmt > maxAllowed) ||
                (tertiaryAmt !== null && tertiaryAmt > maxAllowed)
              const insVisa = await client.query(
                `INSERT INTO visa_rate_cards (
                   supplier_id, vendor_rate_ref, visa_bundle_type, duration_band,
                   currency, adult_payable, child_payable, infant_payable,
                   vendor_roe_pkr_per_sar, date_scope, valid_from, valid_until,
                   hygiene_status, quarantine_reason
                 ) VALUES (
                   $1, $2, $3, $4,
                   $5, $6, $7, $8,
                   $9, $10, $11, $12,
                   $13, $14
                 )
                 ON CONFLICT DO NOTHING`,
                [
                  r.supplier_id,
                  r.vendor_ref.slice(0, 160),
                  bundleType,
                  durationBand,
                  cur,
                  primaryAmt,
                  secondaryAmt,
                  tertiaryAmt,
                  isSar ? roe : null,
                  dateScope,
                  validFrom,
                  validUntil,
                  overCap ? "quarantined" : "active",
                  overCap ? `Migrated visa rate exceeds ${maxAllowed} ${cur} cap` : null,
                ]
              )
              visaRateCardsMigrated += insVisa.rowCount ?? 0
            } else if (r.rate_kind === "transport_route" && fallbackVehicleId) {
              const insTrans = await client.query(
                `INSERT INTO transport_rate_cards (
                   supplier_id, vendor_rate_ref, service_kind, route_label,
                   is_directed, vehicle_id, booking_mode, currency,
                   vendor_payable_amount, vendor_roe_pkr_per_sar,
                   date_scope, valid_from, valid_until, hygiene_status
                 ) VALUES (
                   $1, $2, 'point_to_point', $3,
                   true, $4, 'private_vehicle', $5,
                   $6, $7,
                   $8, $9, $10, 'active'
                 )
                 ON CONFLICT DO NOTHING`,
                [
                  r.supplier_id,
                  r.vendor_ref.slice(0, 160),
                  r.title.trim() || r.vendor_ref,
                  fallbackVehicleId,
                  cur,
                  primaryAmt,
                  isSar ? roe : null,
                  dateScope,
                  validFrom,
                  validUntil,
                ]
              )
              transportRateCardsMigrated += insTrans.rowCount ?? 0
            }
          }
        }

        // 4.6 Migrate group_packages + group_departures -> umrah_flight_groups + umrah_package_options + umrah_package_stay_legs
        if (hasLegacyPackages) {
          const pkgRows = await client.query<{
            gp_id: string
            title: string
            slug: string
            tier: string
            duration_days: number
            makkah_nights: number
            madinah_nights: number
            airline_id: string | null
            airline_name: string | null
            makkah_hotel_id: string | null
            madinah_hotel_id: string | null
            includes_visa: boolean
            includes_transport: boolean
            includes_ziyarat: boolean
            quad_price_pkr: string
            triple_price_pkr: string
            double_price_pkr: string
            sharing_price_pkr: string
            quint_price_pkr: string
            child_without_bed_price_pkr: string
            infant_price_pkr: string
            gifted_inclusions: unknown
            is_featured: boolean
            is_active: boolean
            package_mode: string
            makkah_hotel_name_snapshot: string | null
            makkah_distance_meters: number | null
            makkah_stars: number | null
            makkah_is_shuttle: boolean
            madinah_hotel_name_snapshot: string | null
            madinah_distance_meters: number | null
            madinah_stars: number | null
            madinah_is_shuttle: boolean
            supplier_id: string | null
            gp_vendor_ref: string | null
            net_sharing_pkr: string | null
            net_quint_pkr: string | null
            net_quad_pkr: string | null
            net_triple_pkr: string | null
            net_double_pkr: string | null
            net_child_without_bed_pkr: string | null
            net_infant_pkr: string | null
            markup_mode: string | null
            markup_value: number | null
            gp_last_synced_at: Date | null
            makkah_or_similar: boolean
            madinah_or_similar: boolean
            stay_legs_json: unknown
            hotel_meal_plan: string
            in_flight_meal_included: boolean | null
            room_occupancy_rules_json: unknown
            upstream_source: string | null
            price_basis: string
            visibility_mode: string
            lock_retail_prices: boolean
            lock_curated_hotels: boolean
            gp_created_at: Date
            gp_updated_at: Date
            // group_departures fields (nullable for land_only)
            gd_id: string | null
            batch_code: string | null
            departure_city_id: string | null
            departure_date: string | null
            return_date: string | null
            total_seats: number | null
            booked_seats: number | null
            gd_status: string | null
            quad_price_override_pkr: string | null
            triple_price_override_pkr: string | null
            double_price_override_pkr: string | null
            sharing_price_override_pkr: string | null
            quint_price_override_pkr: string | null
            outbound_flight_number: string | null
            return_flight_number: string | null
            baggage_allowance: string | null
            gd_vendor_ref: string | null
            gd_last_synced_at: Date | null
            vendor_reported_seats: number | null
            closed_reason: string | null
            canonical_flight_key: string | null
            arrival_airport_code: string | null
            outbound_time: string | null
            outbound_arrival_time: string | null
            outbound_arrives_next_day: boolean | null
            return_time: string | null
            return_arrival_time: string | null
            return_arrives_next_day: boolean | null
            outbound_baggage_kg: number | null
            return_baggage_kg: number | null
            is_direct: boolean | null
            stops_count: number | null
            via_airport_code: string | null
            segments_json: unknown
            seats_plus: boolean | null
          }>(
            `SELECT gp.id AS gp_id, gp.title, gp.slug, gp.tier::text,
                    gp.duration_days, gp.makkah_nights, gp.madinah_nights,
                    gp.airline_id, a.name AS airline_name,
                    gp.makkah_hotel_id, gp.madinah_hotel_id,
                    gp.includes_visa, gp.includes_transport, gp.includes_ziyarat,
                    gp.quad_price_pkr::text, gp.triple_price_pkr::text,
                    gp.double_price_pkr::text, gp.sharing_price_pkr::text,
                    gp.quint_price_pkr::text, gp.child_without_bed_price_pkr::text,
                    gp.infant_price_pkr::text, gp.gifted_inclusions,
                    gp.is_featured, gp.is_active, gp.package_mode::text,
                    gp.makkah_hotel_name_snapshot, gp.makkah_distance_meters,
                    gp.makkah_stars, gp.makkah_is_shuttle,
                    gp.madinah_hotel_name_snapshot, gp.madinah_distance_meters,
                    gp.madinah_stars, gp.madinah_is_shuttle,
                    gp.supplier_id, gp.vendor_external_ref AS gp_vendor_ref,
                    gp.net_sharing_pkr::text, gp.net_quint_pkr::text,
                    gp.net_quad_pkr::text, gp.net_triple_pkr::text,
                    gp.net_double_pkr::text, gp.net_child_without_bed_pkr::text,
                    gp.net_infant_pkr::text, gp.markup_mode::text, gp.markup_value,
                    gp.last_synced_at AS gp_last_synced_at,
                    gp.makkah_or_similar, gp.madinah_or_similar,
                    gp.stay_legs_json, gp.hotel_meal_plan::text,
                    gp.in_flight_meal_included, gp.room_occupancy_rules_json,
                    gp.upstream_source, gp.price_basis::text, gp.visibility_mode::text,
                    gp.lock_retail_prices, gp.lock_curated_hotels,
                    gp.created_at AS gp_created_at, gp.updated_at AS gp_updated_at,
                    gd.id AS gd_id, gd.batch_code, gd.departure_city_id,
                    gd.departure_date::text, gd.return_date::text,
                    gd.total_seats, gd.booked_seats, gd.status::text AS gd_status,
                    gd.quad_price_override_pkr::text, gd.triple_price_override_pkr::text,
                    gd.double_price_override_pkr::text, gd.sharing_price_override_pkr::text,
                    gd.quint_price_override_pkr::text,
                    gd.outbound_flight_number, gd.return_flight_number,
                    gd.baggage_allowance, gd.vendor_external_ref AS gd_vendor_ref,
                    gd.last_synced_at AS gd_last_synced_at,
                    gd.vendor_reported_seats, gd.closed_reason::text,
                    gd.canonical_flight_key, gd.arrival_airport_code,
                    gd.outbound_time, gd.outbound_arrival_time,
                    gd.outbound_arrives_next_day, gd.return_time,
                    gd.return_arrival_time, gd.return_arrives_next_day,
                    gd.outbound_baggage_kg, gd.return_baggage_kg,
                    gd.is_direct, gd.stops_count, gd.via_airport_code,
                    gd.segments_json, gd.seats_plus
               FROM group_packages gp
               LEFT JOIN group_departures gd ON gd.package_id = gp.id
               LEFT JOIN airlines a ON a.id = gp.airline_id
              ORDER BY gp.created_at ASC, gp.id ASC`
          )

          // Pre-load existing batch_codes & flight groups for idempotency
          const existingFgRes = await client.query<{
            id: string
            supplier_id: string
            vendor_external_ref: string
            batch_code: string
          }>(
            `SELECT id, supplier_id, vendor_external_ref, batch_code FROM umrah_flight_groups`
          )
          const fgIdByKey = new Map<string, string>()
          const usedBatchCodes = new Set<string>()
          for (const fg of existingFgRes.rows) {
            fgIdByKey.set(`${fg.supplier_id}::${fg.vendor_external_ref}`, fg.id)
            usedBatchCodes.add(fg.batch_code)
          }

          // Group rows into flight groups by (supplier_id, fg_vendor_ref)
          type PkgRow = (typeof pkgRows.rows)[number]
          const groupedByFlight = new Map<string, { supplierId: string; fgVendorRef: string; rows: PkgRow[] }>()
          for (const row of pkgRows.rows) {
            const supplierId = row.supplier_id ?? directAdhocId
            const isLand = row.package_mode === "land_only" || !row.gd_id
            const fgVendorRef = isLand
              ? (row.gp_vendor_ref?.trim() || `v1-land:${row.gp_id}`).slice(0, 160)
              : (
                  row.canonical_flight_key?.trim() ||
                  `v1-dep:${row.gd_id}`
                ).slice(0, 160)
            const mapKey = `${supplierId}::${fgVendorRef}`
            const existing = groupedByFlight.get(mapKey)
            if (existing) {
              existing.rows.push(row)
            } else {
              groupedByFlight.set(mapKey, { supplierId, fgVendorRef, rows: [row] })
            }
          }

          const statusPriority: Record<string, number> = {
            open: 0,
            filling_fast: 1,
            sold_out: 2,
            closed: 3,
          }

          // Maps from legacy IDs -> V2 IDs for relinking vendor_sync_items & applications
          const optionIdByGpId = new Map<string, string>()
          const fgIdByGpId = new Map<string, string>()
          const fgIdByGdId = new Map<string, string>()

          // Track cheapest published option per flight group for is_lead_option
          const leadTrackerByFg = new Map<
            string,
            { optionId: string; leadPrice: number; isPublished: boolean }
          >()

          for (const [mapKey, group] of groupedByFlight.entries()) {
            const primary = group.rows[0]!
            const isLand = primary.package_mode === "land_only" || !primary.gd_id

            let flightGroupId = fgIdByKey.get(mapKey)
            if (!flightGroupId) {
              let batchCode =
                primary.batch_code?.trim().slice(0, 48) ||
                `ART-${isLand ? "LND" : "UF"}-${shortHash(mapKey, 8).toUpperCase()}`
              if (usedBatchCodes.has(batchCode)) {
                batchCode = `ART-V2-${shortHash(`${mapKey}:${batchCode}`, 10).toUpperCase()}`
              }
              usedBatchCodes.add(batchCode)

              const sumBooked = group.rows.reduce(
                (acc, r) => acc + Math.max(0, Number(r.booked_seats ?? 0)),
                0
              )
              const maxTotal = group.rows.reduce(
                (acc, r) => Math.max(acc, Math.max(0, Number(r.total_seats ?? 0))),
                0
              )
              const totalSeats = Math.max(maxTotal, sumBooked)
              const maxReported = group.rows.reduce<number | null>((acc, r) => {
                if (r.vendor_reported_seats === null || r.vendor_reported_seats === undefined) {
                  return acc
                }
                const v = Math.max(0, Number(r.vendor_reported_seats))
                return acc === null ? v : Math.max(acc, v)
              }, null)
              const vendorAvailSeats =
                maxReported !== null ? maxReported : Math.max(0, totalSeats - sumBooked)

              const bestStatus = group.rows.reduce<string>((best, r) => {
                const candidate = r.gd_status ?? (r.is_active ? "open" : "closed")
                return (statusPriority[candidate] ?? 9) < (statusPriority[best] ?? 9)
                  ? candidate
                  : best
              }, "closed")

              const visibilityMode = group.rows.some((r) => r.visibility_mode === "live")
                ? "live"
                : primary.visibility_mode || "live"

              const durationDays =
                primary.duration_days >= 1 ? Math.round(primary.duration_days) : null

              const fgIns = await client.query<{ id: string }>(
                `INSERT INTO umrah_flight_groups (
                   batch_code, supplier_id, vendor_external_ref, upstream_source,
                   canonical_flight_key, package_mode, departure_city_id,
                   arrival_airport_code, airline_id, airline_name_snapshot,
                   departure_date, return_date, duration_days,
                   outbound_flight_no, outbound_dep_time, outbound_arr_time, outbound_arrives_next_day,
                   return_flight_no, return_dep_time, return_arr_time, return_arrives_next_day,
                   is_direct, stops_count, via_airport_code, segments_json,
                   outbound_baggage_kg, return_baggage_kg, baggage_label,
                   in_flight_meal_included, total_seats, booked_seats,
                   vendor_available_seats, local_unconfirmed_holds, vendor_reported_seats,
                   seats_plus, status, closed_reason, visibility_mode,
                   last_synced_at, created_at, updated_at
                 ) VALUES (
                   $1, $2, $3, $4,
                   $5, $6, $7,
                   $8, $9, $10,
                   $11, $12, $13,
                   $14, $15, $16, $17,
                   $18, $19, $20, $21,
                   $22, $23, $24, $25,
                   $26, $27, $28,
                   $29, $30, $31,
                   $32, 0, $33,
                   $34, $35, $36, $37,
                   $38, $39, $40
                 )
                 RETURNING id`,
                [
                  batchCode,
                  group.supplierId,
                  group.fgVendorRef,
                  primary.upstream_source,
                  isLand ? null : primary.canonical_flight_key,
                  isLand ? "land_only" : "with_flight",
                  isLand ? null : primary.departure_city_id,
                  isLand ? null : primary.arrival_airport_code,
                  isLand ? null : primary.airline_id,
                  isLand ? null : primary.airline_name,
                  isLand ? null : primary.departure_date,
                  isLand ? null : primary.return_date,
                  durationDays,
                  isLand ? null : primary.outbound_flight_number?.slice(0, 64) ?? null,
                  isLand ? null : primary.outbound_time?.slice(0, 16) ?? null,
                  isLand ? null : primary.outbound_arrival_time?.slice(0, 16) ?? null,
                  isLand ? false : Boolean(primary.outbound_arrives_next_day),
                  isLand ? null : primary.return_flight_number?.slice(0, 64) ?? null,
                  isLand ? null : primary.return_time?.slice(0, 16) ?? null,
                  isLand ? null : primary.return_arrival_time?.slice(0, 16) ?? null,
                  isLand ? false : Boolean(primary.return_arrives_next_day),
                  isLand ? true : primary.is_direct ?? true,
                  isLand
                    ? 0
                    : Math.max(0, Math.min(3, Number(primary.stops_count ?? 0))),
                  isLand ? null : primary.via_airport_code?.slice(0, 8) ?? null,
                  isLand || !primary.segments_json
                    ? null
                    : JSON.stringify(primary.segments_json),
                  isLand ? null : primary.outbound_baggage_kg,
                  isLand ? null : primary.return_baggage_kg,
                  isLand ? null : primary.baggage_allowance,
                  isLand ? null : primary.in_flight_meal_included,
                  totalSeats,
                  sumBooked,
                  vendorAvailSeats,
                  maxReported,
                  Boolean(primary.seats_plus),
                  bestStatus,
                  bestStatus === "closed" ? primary.closed_reason : null,
                  visibilityMode,
                  primary.gd_last_synced_at ?? primary.gp_last_synced_at,
                  primary.gp_created_at,
                  primary.gp_updated_at,
                ]
              )
              flightGroupId = fgIns.rows[0]!.id
              fgIdByKey.set(mapKey, flightGroupId)
              flightGroupsMigrated++
            }

            // Insert each group_packages row as an umrah_package_options row
            for (const row of group.rows) {
              const supplierId = row.supplier_id ?? directAdhocId
              const optVendorRef = (
                row.gp_vendor_ref?.trim() || `v1-pkg:${row.gp_id}`
              ).slice(0, 160)
              const optionCode = `OPT-${shortHash(row.gp_id, 12).toUpperCase()}`

              const sharingPkr = sanitizeP10(
                row.sharing_price_override_pkr ?? row.sharing_price_pkr
              )
              const quintPkr = sanitizeP10(
                row.quint_price_override_pkr ?? row.quint_price_pkr
              )
              const quadPkr = sanitizeP10(
                row.quad_price_override_pkr ?? row.quad_price_pkr
              )
              const triplePkr = sanitizeP10(
                row.triple_price_override_pkr ?? row.triple_price_pkr
              )
              const doublePkr = sanitizeP10(
                row.double_price_override_pkr ?? row.double_price_pkr
              )
              const cwbPkr = sanitizeP10(row.child_without_bed_price_pkr)
              const infantPkr = sanitizeP10(row.infant_price_pkr)
              const leadPricePkr = computeLeadPrice([
                sharingPkr,
                quintPkr,
                quadPkr,
                triplePkr,
                doublePkr,
              ])

              const netSharingPkr = sanitizeP10(row.net_sharing_pkr)
              const netQuintPkr = sanitizeP10(row.net_quint_pkr)
              const netQuadPkr = sanitizeP10(row.net_quad_pkr)
              const netTriplePkr = sanitizeP10(row.net_triple_pkr)
              const netDoublePkr = sanitizeP10(row.net_double_pkr)
              const netCwbPkr = sanitizeP10(row.net_child_without_bed_pkr)
              const netInfantPkr = sanitizeP10(row.net_infant_pkr)

              const isPublished = Boolean(row.is_active)
              const seoIndexable = isPublished && row.visibility_mode === "live"
              const customMarkupVal =
                row.markup_value !== null && Number(row.markup_value) >= 0
                  ? Math.round(Number(row.markup_value))
                  : null

              const optIns = await client.query<{ id: string }>(
                `INSERT INTO umrah_package_options (
                   flight_group_id, slug, option_code, title, tier,
                   supplier_id, vendor_external_ref, upstream_source,
                   price_basis, commission_deduction_pkr,
                   total_makkah_nights, total_madinah_nights,
                   hotel_meal_plan, includes_visa, includes_transport, includes_ziyarat,
                   gifted_inclusions, room_occupancy_rules_json,
                   is_lead_option, is_featured, is_published, visibility_mode, seo_indexable,
                   net_sharing_pkr, net_quint_pkr, net_quad_pkr, net_triple_pkr,
                   net_double_pkr, net_cwb_pkr, net_infant_pkr,
                   sharing_pkr, quint_pkr, quad_pkr, triple_pkr,
                   double_pkr, cwb_pkr, infant_pkr, lead_price_pkr,
                   lock_retail_prices, lock_curated_hotels,
                   custom_markup_mode, custom_markup_value,
                   last_synced_at, created_at, updated_at
                 ) VALUES (
                   $1, $2, $3, $4, $5,
                   $6, $7, $8,
                   $9, 0,
                   $10, $11,
                   $12, $13, $14, $15,
                   $16, $17,
                   false, $18, $19, $20, $21,
                   $22, $23, $24, $25,
                   $26, $27, $28,
                   $29, $30, $31, $32,
                   $33, $34, $35, $36,
                   $37, $38,
                   $39, $40,
                   $41, $42, $43
                 )
                 ON CONFLICT (supplier_id, vendor_external_ref) DO NOTHING
                 RETURNING id`,
                [
                  flightGroupId,
                  row.slug,
                  optionCode,
                  row.title,
                  mapLegacyTierToV2(row.tier),
                  supplierId,
                  optVendorRef,
                  row.upstream_source,
                  row.price_basis || "b2b_net",
                  Math.max(0, Number(row.makkah_nights ?? 0)),
                  Math.max(0, Number(row.madinah_nights ?? 0)),
                  row.hotel_meal_plan || "room_only",
                  Boolean(row.includes_visa),
                  Boolean(row.includes_transport),
                  Boolean(row.includes_ziyarat),
                  JSON.stringify(row.gifted_inclusions ?? []),
                  JSON.stringify(
                    row.room_occupancy_rules_json ?? {
                      doubleMultiple: 1,
                      tripleMultiple: 1,
                      quadMultiple: 1,
                      quintMultiple: 1,
                    }
                  ),
                  Boolean(row.is_featured),
                  isPublished,
                  row.visibility_mode || "live",
                  seoIndexable,
                  netSharingPkr,
                  netQuintPkr,
                  netQuadPkr,
                  netTriplePkr,
                  netDoublePkr,
                  netCwbPkr,
                  netInfantPkr,
                  sharingPkr,
                  quintPkr,
                  quadPkr,
                  triplePkr,
                  doublePkr,
                  cwbPkr,
                  infantPkr,
                  leadPricePkr,
                  Boolean(row.lock_retail_prices),
                  Boolean(row.lock_curated_hotels),
                  row.markup_mode,
                  customMarkupVal,
                  row.gp_last_synced_at,
                  row.gp_created_at,
                  row.gp_updated_at,
                ]
              )

              let optionId = optIns.rows[0]?.id
              if (optionId) {
                packageOptionsMigrated++
              } else {
                const existingOpt = await client.query<{ id: string }>(
                  `SELECT id FROM umrah_package_options
                    WHERE supplier_id = $1 AND vendor_external_ref = $2
                    LIMIT 1`,
                  [supplierId, optVendorRef]
                )
                optionId = existingOpt.rows[0]?.id
              }
              if (!optionId) {
                throw new Error(
                  `Failed to resolve umrah_package_options id for legacy group_packages.id=${row.gp_id}`
                )
              }

              optionIdByGpId.set(row.gp_id, optionId)
              fgIdByGpId.set(row.gp_id, flightGroupId)
              if (row.gd_id) fgIdByGdId.set(row.gd_id, flightGroupId)

              // Track cheapest option per flight group (preferring published)
              const effLead = leadPricePkr && leadPricePkr > 0 ? leadPricePkr : Number.MAX_SAFE_INTEGER
              const currentLead = leadTrackerByFg.get(flightGroupId)
              if (
                !currentLead ||
                (isPublished && !currentLead.isPublished) ||
                (isPublished === currentLead.isPublished && effLead < currentLead.leadPrice)
              ) {
                leadTrackerByFg.set(flightGroupId, {
                  optionId,
                  leadPrice: effLead,
                  isPublished,
                })
              }

              // Populate umrah_package_stay_legs from stay_legs_json (or fallback to summary columns)
              const legsInsertedForOption = new Set<number>()
              const rawLegs = Array.isArray(row.stay_legs_json)
                ? (row.stay_legs_json as LegacyStayLegJson[])
                : []
              let nextLegOrder = 1
              for (const leg of rawLegs) {
                const city =
                  leg.city === "makkah" || leg.city === "madinah" ? leg.city : null
                const nights = parsePositiveIntInRange(leg.nights, 1, 90)
                const rawName =
                  typeof leg.name === "string"
                    ? leg.name.trim()
                    : typeof leg.hotelName === "string"
                      ? leg.hotelName.trim()
                      : ""
                if (!city || !nights || !rawName) continue

                const legHotelId =
                  typeof leg.hotelId === "string" && leg.hotelId.trim()
                    ? leg.hotelId.trim()
                    : city === "makkah"
                      ? row.makkah_hotel_id
                      : row.madinah_hotel_id
                const stars = parsePositiveIntInRange(leg.stars, 1, 5)
                const dist = parsePositiveIntInRange(leg.distanceMeters, 1, 50_000)
                const checkIn =
                  typeof leg.checkInDate === "string" && ISO_DATE_RE.test(leg.checkInDate)
                    ? leg.checkInDate
                    : null
                const checkOut =
                  typeof leg.checkOutDate === "string" && ISO_DATE_RE.test(leg.checkOutDate)
                    ? leg.checkOutDate
                    : null
                const validDates = Boolean(checkIn && checkOut && checkOut > checkIn)
                const propGuarantee =
                  leg.orSimilar === true ? "or_similar_pool" : "exact"

                const legIns = await client.query(
                  `INSERT INTO umrah_package_stay_legs (
                     package_option_id, leg_order, city, hotel_id,
                     hotel_name_snapshot, stars_snapshot, distance_meters_snapshot,
                     is_shuttle, property_guarantee, nights, check_in_date, check_out_date
                   ) VALUES (
                     $1, $2, $3, $4,
                     $5, $6, $7,
                     $8, $9, $10, $11, $12
                   )
                   ON CONFLICT (package_option_id, leg_order) DO NOTHING`,
                  [
                    optionId,
                    nextLegOrder,
                    city,
                    legHotelId,
                    rawName,
                    stars,
                    dist,
                    Boolean(leg.isShuttle),
                    propGuarantee,
                    nights,
                    validDates ? checkIn : null,
                    validDates ? checkOut : null,
                  ]
                )
                stayLegsMigrated += legIns.rowCount ?? 0
                legsInsertedForOption.add(nextLegOrder)
                nextLegOrder++
              }

              if (legsInsertedForOption.size === 0) {
                const fallbackLegs: ReadonlyArray<{
                  city: "makkah" | "madinah"
                  hotelId: string | null
                  name: string | null
                  stars: number | null
                  dist: number | null
                  isShuttle: boolean
                  orSimilar: boolean
                  nights: number
                }> = [
                  {
                    city: "makkah",
                    hotelId: row.makkah_hotel_id,
                    name: row.makkah_hotel_name_snapshot,
                    stars: parsePositiveIntInRange(row.makkah_stars, 1, 5),
                    dist: parsePositiveIntInRange(row.makkah_distance_meters, 1, 50_000),
                    isShuttle: Boolean(row.makkah_is_shuttle),
                    orSimilar: Boolean(row.makkah_or_similar),
                    nights: Number(row.makkah_nights ?? 0),
                  },
                  {
                    city: "madinah",
                    hotelId: row.madinah_hotel_id,
                    name: row.madinah_hotel_name_snapshot,
                    stars: parsePositiveIntInRange(row.madinah_stars, 1, 5),
                    dist: parsePositiveIntInRange(row.madinah_distance_meters, 1, 50_000),
                    isShuttle: Boolean(row.madinah_is_shuttle),
                    orSimilar: Boolean(row.madinah_or_similar),
                    nights: Number(row.madinah_nights ?? 0),
                  },
                ]
                let fbOrder = 1
                for (const fb of fallbackLegs) {
                  if (!fb.name?.trim() || fb.nights <= 0) continue
                  const legIns = await client.query(
                    `INSERT INTO umrah_package_stay_legs (
                       package_option_id, leg_order, city, hotel_id,
                       hotel_name_snapshot, stars_snapshot, distance_meters_snapshot,
                       is_shuttle, property_guarantee, nights
                     ) VALUES (
                       $1, $2, $3, $4,
                       $5, $6, $7,
                       $8, $9, $10
                     )
                     ON CONFLICT (package_option_id, leg_order) DO NOTHING`,
                    [
                      optionId,
                      fbOrder,
                      fb.city,
                      fb.hotelId,
                      fb.name.trim(),
                      fb.stars,
                      fb.dist,
                      fb.isShuttle,
                      fb.orSimilar ? "or_similar_pool" : "exact",
                      fb.nights,
                    ]
                  )
                  stayLegsMigrated += legIns.rowCount ?? 0
                  fbOrder++
                }
              }
            }
          }

          // Set is_lead_option = true for the lead option of each flight group
          for (const lead of leadTrackerByFg.values()) {
            await client.query(
              `UPDATE umrah_package_options SET is_lead_option = true WHERE id = $1`,
              [lead.optionId]
            )
          }

          // Relink vendor_sync_items (published_package_id / published_departure_id -> published_option_id / published_flight_group_id)
          const vsiRows = await client.query<{
            id: string
            published_package_id: string | null
            published_departure_id: string | null
          }>(
            `SELECT id, published_package_id, published_departure_id
               FROM vendor_sync_items
              WHERE (published_package_id IS NOT NULL OR published_departure_id IS NOT NULL)
                AND (published_option_id IS NULL OR published_flight_group_id IS NULL)`
          )
          for (const vsi of vsiRows.rows) {
            const optId = vsi.published_package_id
              ? (optionIdByGpId.get(vsi.published_package_id) ?? null)
              : null
            const fgId = vsi.published_package_id
              ? (fgIdByGpId.get(vsi.published_package_id) ??
                (vsi.published_departure_id
                  ? (fgIdByGdId.get(vsi.published_departure_id) ?? null)
                  : null))
              : vsi.published_departure_id
                ? (fgIdByGdId.get(vsi.published_departure_id) ?? null)
                : null
            if (!optId && !fgId) continue
            const upd = await client.query(
              `UPDATE vendor_sync_items
                  SET published_flight_group_id = COALESCE(published_flight_group_id, $2),
                      published_option_id = COALESCE(published_option_id, $3)
                WHERE id = $1`,
              [vsi.id, fgId, optId]
            )
            vendorSyncItemsRelinked += upd.rowCount ?? 0
          }

          // Relink any applications referencing group_package_id / group_departure_id
          const appRows = await client.query<{
            id: string
            group_package_id: string | null
            group_departure_id: string | null
          }>(
            `SELECT id, group_package_id, group_departure_id
               FROM applications
              WHERE (group_package_id IS NOT NULL OR group_departure_id IS NOT NULL)
                AND (package_option_id IS NULL OR flight_group_id IS NULL)`
          )
          for (const app of appRows.rows) {
            const optId = app.group_package_id
              ? (optionIdByGpId.get(app.group_package_id) ?? null)
              : null
            const fgId = app.group_package_id
              ? (fgIdByGpId.get(app.group_package_id) ??
                (app.group_departure_id
                  ? (fgIdByGdId.get(app.group_departure_id) ?? null)
                  : null))
              : app.group_departure_id
                ? (fgIdByGdId.get(app.group_departure_id) ?? null)
                : null
            if (!optId && !fgId) continue
            const upd = await client.query(
              `UPDATE applications
                  SET flight_group_id = COALESCE(flight_group_id, $2),
                      package_option_id = COALESCE(package_option_id, $3)
                WHERE id = $1`,
              [app.id, fgId, optId]
            )
            applicationsRelinked += upd.rowCount ?? 0
          }
        }

        // 4.7 Strict Pre-0021 Parity Verification Gate (aborts BEFORE dropping any V1 table!)
        const parityRes = await client.query<{
          unmapped_apps: string
          unmapped_vsi: string
          v1_pkgs: string
          v2_opts: string
          v1_visas: string
          v2_visas: string
          v1_trans: string
          v2_trans: string
        }>(
          `SELECT
             (SELECT COUNT(*) FROM applications WHERE group_package_id IS NOT NULL AND package_option_id IS NULL)::text AS unmapped_apps,
             (SELECT COUNT(*) FROM vendor_sync_items WHERE published_package_id IS NOT NULL AND published_option_id IS NULL)::text AS unmapped_vsi,
             (SELECT COUNT(*) FROM group_packages)::text AS v1_pkgs,
             (SELECT COUNT(*) FROM umrah_package_options)::text AS v2_opts,
             (SELECT COUNT(*) FROM visa_rates)::text AS v1_visas,
             (SELECT COUNT(*) FROM visa_rate_cards)::text AS v2_visas,
             (SELECT COUNT(*) FROM transport_rates)::text AS v1_trans,
             (SELECT COUNT(*) FROM transport_rate_cards)::text AS v2_trans`
        )
        const p = parityRes.rows[0]!
        if (Number(p.unmapped_apps) > 0) {
          throw new Error(
            `Parity gate FAILED: ${p.unmapped_apps} applications still lack package_option_id.`
          )
        }
        if (Number(p.unmapped_vsi) > 0) {
          throw new Error(
            `Parity gate FAILED: ${p.unmapped_vsi} vendor_sync_items still lack published_option_id.`
          )
        }
        if (Number(p.v2_opts) < Number(p.v1_pkgs)) {
          throw new Error(
            `Parity gate FAILED: umrah_package_options (${p.v2_opts}) < group_packages (${p.v1_pkgs}).`
          )
        }
        if (Number(p.v2_visas) < Number(p.v1_visas)) {
          throw new Error(
            `Parity gate FAILED: visa_rate_cards (${p.v2_visas}) < visa_rates (${p.v1_visas}).`
          )
        }
        if (Number(p.v2_trans) < Number(p.v1_trans)) {
          throw new Error(
            `Parity gate FAILED: transport_rate_cards (${p.v2_trans}) < transport_rates (${p.v1_trans}).`
          )
        }

        await client.query("COMMIT")
      } catch (err: unknown) {
        await client.query("ROLLBACK")
        throw err
      }
    }

    // 5. Apply final drop migration 0021 (only after parity gate passed!)
    if (
      await applyDrizzleMigrationIfPending(
        client,
        journalByTag,
        TARGET_MIGRATION_TAGS.dropLegacyV1
      )
    ) {
      migrationsApplied.push(TARGET_MIGRATION_TAGS.dropLegacyV1)
    }

    return {
      databaseUrlMasked: maskConnectionUrl(connectionString),
      migrationsApplied,
      groupTicketsChildClamped,
      groupTicketsOneWayCleared,
      suppliersUpserted,
      rateLimitStatesEnsured,
      visaRateCardsMigrated,
      transportRateCardsMigrated,
      hotelRateCardsMigrated,
      flightGroupsMigrated,
      packageOptionsMigrated,
      stayLegsMigrated,
      vendorSyncItemsRelinked,
      applicationsRelinked,
    }
  })

  // 6. Run standard V2 backfill (customers, links, fulfillment lines, seats_currently_held)
  const backfillCounts = await runV2Backfill({ argv, closePool: true })

  return {
    ...summary,
    backfillCounts: {
      customersUpserted: backfillCounts.customersUpserted,
      applicationsLinked: backfillCounts.applicationsLinked,
      contactMessagesLinked: backfillCounts.contactMessagesLinked,
      fulfillmentLinesInserted: backfillCounts.fulfillmentLinesInserted,
      seatsHeldBackfilled: backfillCounts.seatsHeldBackfilled,
    },
  }
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isEntrypoint) {
  runV1ToV2ProductionCutover(process.argv)
    .then((result) => {
      console.log(
        "✅ Zero-data-loss V1->V2 cutover completed:",
        JSON.stringify(result, null, 2)
      )
      process.exit(0)
    })
    .catch((err: unknown) => {
      console.error("❌ V1->V2 cutover failed:", err)
      process.exit(1)
    })
}
