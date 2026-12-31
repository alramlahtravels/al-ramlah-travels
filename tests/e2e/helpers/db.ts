import { hashPassword } from "better-auth/crypto"
import { eq, sql } from "drizzle-orm"
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres"
import pg from "pg"
import * as schema from "../../../db/schema"
import { assertAuditSafeEnvironment } from "../../helpers/audit-guard"
import { applyHermeticAuditEnvToProcess } from "./env"

export const E2E_SUPER_ADMIN_EMAIL = "e2e-superadmin@alramlahtravels.com"
export const E2E_STAFF_EMAIL = "e2e-staff@alramlahtravels.com"
export const E2E_DEACTIVATED_EMAIL = "e2e-deactivated@alramlahtravels.com"
export const E2E_PASSWORD = "E2eStrongPass!2026"

export const E2E_POST_CODE = "ART-E2E-PKG01"
export const E2E_OPEN_BATCH_CODE = "BATCH-E2E-DEC26"
export const E2E_SOLDOUT_BATCH_CODE = "BATCH-E2E-SOLDOUT"
export const E2E_GROUP_TICKET_CODE = "E2E-KHI-JED-01"

let sharedPool: pg.Pool | null = null
let sharedDb: NodePgDatabase<typeof schema> | null = null

export function getE2eDb(): {
  pool: pg.Pool
  db: NodePgDatabase<typeof schema>
} {
  applyHermeticAuditEnvToProcess()
  assertAuditSafeEnvironment(process.env)

  if (!sharedPool || !sharedDb) {
    const connString = process.env.DATABASE_URL
    if (!connString) {
      throw new Error("[E2E-DB] DATABASE_URL missing after .env.audit load")
    }
    sharedPool = new pg.Pool({
      connectionString: connString,
      max: 6,
    })
    sharedDb = drizzle(sharedPool, { schema })
  }

  return { pool: sharedPool, db: sharedDb }
}

export async function closeE2eDb(): Promise<void> {
  if (sharedPool) {
    await sharedPool.end()
    sharedPool = null
    sharedDb = null
  }
}

export async function clearAuthRateLimits(): Promise<void> {
  const { db } = getE2eDb()
  await db.execute(sql`DELETE FROM rate_limit`)
  await db.execute(sql`DELETE FROM rate_limit_buckets`)
}

async function upsertE2eCredentialUser(params: {
  id: string
  email: string
  name: string
  role: "super_admin" | "staff"
  isActive: boolean
  passwordHash: string
}): Promise<void> {
  const { db } = getE2eDb()

  const existing = await db.query.user.findFirst({
    where: eq(schema.user.email, params.email),
  })

  const userId = existing?.id ?? params.id

  if (existing) {
    await db
      .update(schema.user)
      .set({
        name: params.name,
        role: params.role,
        isActive: params.isActive,
        mustChangePassword: false,
        emailVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(schema.user.id, userId))
  } else {
    await db.insert(schema.user).values({
      id: userId,
      email: params.email,
      name: params.name,
      role: params.role,
      isActive: params.isActive,
      mustChangePassword: false,
      emailVerified: true,
    })
  }

  const existingAcc = await db.query.account.findFirst({
    where: eq(schema.account.userId, userId),
  })

  if (existingAcc) {
    await db
      .update(schema.account)
      .set({
        providerId: "credential",
        accountId: userId,
        password: params.passwordHash,
        updatedAt: new Date(),
      })
      .where(eq(schema.account.id, existingAcc.id))
  } else {
    await db.insert(schema.account).values({
      id: `acc_${userId}`,
      userId,
      accountId: userId,
      providerId: "credential",
      password: params.passwordHash,
    })
  }
}

export interface E2eSeedFixturesSummary {
  openGroupPackageId: string
  otherGroupPackageId: string
  openDepartureId: string
  soldOutDepartureId: string
  supplierId: string
  groupTicketId: string
}

export async function ensureE2eBaselineFixtures(): Promise<E2eSeedFixturesSummary> {
  const { db } = getE2eDb()
  const passwordHash = await hashPassword(E2E_PASSWORD)

  await clearAuthRateLimits()

  await upsertE2eCredentialUser({
    id: "usr_e2e_superadmin",
    email: E2E_SUPER_ADMIN_EMAIL,
    name: "E2E Super Admin",
    role: "super_admin",
    isActive: true,
    passwordHash,
  })

  await upsertE2eCredentialUser({
    id: "usr_e2e_staff",
    email: E2E_STAFF_EMAIL,
    name: "E2E Staff Consultant",
    role: "staff",
    isActive: true,
    passwordHash,
  })

  await upsertE2eCredentialUser({
    id: "usr_e2e_deactivated",
    email: E2E_DEACTIVATED_EMAIL,
    name: "E2E Revocable Staff",
    role: "staff",
    isActive: true,
    passwordHash,
  })

  // Ensure baseline Transport Sectors (`JED_MAK`, `MAK_MED`, `MED_AIR`, `AIR_MED`, `MED_MAK`, `MAK_JED`, `MED_JED`) exist & are active
  const baselineSectors: Array<{
    code: string
    label: string
    originCity: string
    destinationCity: string
    originType: "airport" | "hotel"
    destinationType: "airport" | "hotel"
    sortOrder: number
  }> = [
    {
      code: "JED_MAK",
      label: "Jeddah Airport (JED) -> Makkah Hotel",
      originCity: "Jeddah",
      destinationCity: "Makkah",
      originType: "airport",
      destinationType: "hotel",
      sortOrder: 1,
    },
    {
      code: "MAK_MED",
      label: "Makkah Hotel -> Madinah Hotel",
      originCity: "Makkah",
      destinationCity: "Madinah",
      originType: "hotel",
      destinationType: "hotel",
      sortOrder: 2,
    },
    {
      code: "MED_AIR",
      label: "Madinah Hotel -> Madinah Airport (MED)",
      originCity: "Madinah",
      destinationCity: "Madinah",
      originType: "hotel",
      destinationType: "airport",
      sortOrder: 3,
    },
    {
      code: "AIR_MED",
      label: "Madinah Airport (MED) -> Madinah Hotel",
      originCity: "Madinah",
      destinationCity: "Madinah",
      originType: "airport",
      destinationType: "hotel",
      sortOrder: 4,
    },
    {
      code: "MED_MAK",
      label: "Madinah Hotel -> Makkah Hotel",
      originCity: "Madinah",
      destinationCity: "Makkah",
      originType: "hotel",
      destinationType: "hotel",
      sortOrder: 5,
    },
    {
      code: "MAK_JED",
      label: "Makkah Hotel -> Jeddah Airport (JED)",
      originCity: "Makkah",
      destinationCity: "Jeddah",
      originType: "hotel",
      destinationType: "airport",
      sortOrder: 6,
    },
    {
      code: "MED_JED",
      label: "Madinah Hotel -> Jeddah Airport (JED)",
      originCity: "Madinah",
      destinationCity: "Jeddah",
      originType: "hotel",
      destinationType: "airport",
      sortOrder: 7,
    },
  ]

  for (const sec of baselineSectors) {
    const existingSec = await db.query.transportSectors.findFirst({
      where: eq(schema.transportSectors.code, sec.code),
    })
    if (existingSec) {
      if (!existingSec.isActive) {
        await db
          .update(schema.transportSectors)
          .set({ isActive: true })
          .where(eq(schema.transportSectors.id, existingSec.id))
      }
    } else {
      await db.insert(schema.transportSectors).values({
        ...sec,
        isActive: true,
      })
    }
  }

  // Ensure Departure City (`LHE`) and Hotels exist from seed
  let lheCity = await db.query.departureCities.findFirst({
    where: eq(schema.departureCities.airportCode, "LHE"),
  })
  if (!lheCity) {
    const [createdCity] = await db
      .insert(schema.departureCities)
      .values({
        cityName: "Lahore",
        airportCode: "LHE",
        airportName: "Allama Iqbal International Airport",
        isActive: true,
      })
      .returning()
    lheCity = createdCity!
  }

  // Upcoming relative departure dates (PKT UTC+5) so E2E fixtures never expire in CI
  const addPktDaysIso = (days: number): string =>
    new Date(Date.now() + 5 * 3_600_000 + days * 86_400_000)
      .toISOString()
      .slice(0, 10)
  const openDepDate = addPktDaysIso(30)
  const openRetDate = addPktDaysIso(44)
  const soldOutDepDate = addPktDaysIso(35)
  const soldOutRetDate = addPktDaysIso(49)
  const ticketOutboundDate = addPktDaysIso(32)

  // Ensure manual direct supplier exists for V2 flight groups, options & visa_rate_cards
  let manualSupplier =
    (await db.query.suppliers.findFirst({
      where: eq(schema.suppliers.slug, "direct_adhoc"),
    })) ??
    (await db.query.suppliers.findFirst({
      where: eq(schema.suppliers.vendorAdapter, "manual"),
    }))
  if (!manualSupplier) {
    const [createdManualSupplier] = await db
      .insert(schema.suppliers)
      .values({
        name: "Direct / Ad-Hoc Contracts",
        slug: "direct_adhoc",
        codePrefix: "ART",
        vendorAdapter: "manual",
        isActive: true,
      })
      .returning()
    manualSupplier = createdManualSupplier!
  }

  // Ensure baseline visa_rate_cards (short_term_30d 42,500 / long_term_90d 68,000) exist for J1
  for (const vc of [
    {
      vendorRateRef: "direct:visa:short_term_30d",
      durationBand: "short_term_30d" as const,
      adultPayable: 470,
      retailStandalonePkr: 42500,
    },
    {
      vendorRateRef: "direct:visa:long_term_90d",
      durationBand: "long_term_90d" as const,
      adultPayable: 750,
      retailStandalonePkr: 68000,
    },
  ]) {
    const existingVisaCard = await db.query.visaRateCards.findFirst({
      where: eq(schema.visaRateCards.vendorRateRef, vc.vendorRateRef),
    })
    if (!existingVisaCard) {
      await db
        .insert(schema.visaRateCards)
        .values({
          supplierId: manualSupplier.id,
          vendorRateRef: vc.vendorRateRef,
          visaBundleType: "visa_only",
          durationBand: vc.durationBand,
          currency: "SAR",
          adultPayable: vc.adultPayable,
          childPayable: vc.adultPayable,
          infantPayable: vc.adultPayable,
          vendorRoePkrPerSar: 75,
          retailStandalonePkr: vc.retailStandalonePkr,
          dateScope: "unbounded_base",
          hygieneStatus: "active",
        })
        .onConflictDoNothing()
    }
  }

  // Upcoming open V2 flight group (`+30d` -> `+44d` PKT)
  let openDep = await db.query.umrahFlightGroups.findFirst({
    where: eq(schema.umrahFlightGroups.batchCode, E2E_OPEN_BATCH_CODE),
  })
  if (openDep) {
    const [updatedOpenFg] = await db
      .update(schema.umrahFlightGroups)
      .set({
        supplierId: manualSupplier.id,
        departureCityId: lheCity.id,
        arrivalAirportCode: "JED",
        departureDate: openDepDate,
        returnDate: openRetDate,
        durationDays: 14,
        totalSeats: 40,
        bookedSeats: 10,
        status: "open",
        closedReason: null,
        archivedAt: null,
        visibilityMode: "live",
        outboundFlightNo: "SV-739",
        returnFlightNo: "SV-738",
      })
      .where(eq(schema.umrahFlightGroups.id, openDep.id))
      .returning()
    openDep = updatedOpenFg!
  } else {
    const [insertedDep] = await db
      .insert(schema.umrahFlightGroups)
      .values({
        batchCode: E2E_OPEN_BATCH_CODE,
        supplierId: manualSupplier.id,
        vendorExternalRef: "e2e-fg-dec26",
        packageMode: "with_flight",
        departureCityId: lheCity.id,
        arrivalAirportCode: "JED",
        departureDate: openDepDate,
        returnDate: openRetDate,
        durationDays: 14,
        totalSeats: 40,
        bookedSeats: 10,
        status: "open",
        visibilityMode: "live",
        outboundFlightNo: "SV-739",
        returnFlightNo: "SV-738",
      })
      .returning()
    openDep = insertedDep!
  }

  // Sold-out V2 flight group (`J3` sold-out guard)
  let soldOutDep = await db.query.umrahFlightGroups.findFirst({
    where: eq(schema.umrahFlightGroups.batchCode, E2E_SOLDOUT_BATCH_CODE),
  })
  if (soldOutDep) {
    const [updatedSoldOutFg] = await db
      .update(schema.umrahFlightGroups)
      .set({
        supplierId: manualSupplier.id,
        departureCityId: lheCity.id,
        arrivalAirportCode: "JED",
        departureDate: soldOutDepDate,
        returnDate: soldOutRetDate,
        durationDays: 14,
        totalSeats: 30,
        bookedSeats: 30,
        status: "sold_out",
        closedReason: null,
        archivedAt: null,
        visibilityMode: "live",
      })
      .where(eq(schema.umrahFlightGroups.id, soldOutDep.id))
      .returning()
    soldOutDep = updatedSoldOutFg!
  } else {
    const [insertedSoldOut] = await db
      .insert(schema.umrahFlightGroups)
      .values({
        batchCode: E2E_SOLDOUT_BATCH_CODE,
        supplierId: manualSupplier.id,
        vendorExternalRef: "e2e-fg-soldout",
        packageMode: "with_flight",
        departureCityId: lheCity.id,
        arrivalAirportCode: "JED",
        departureDate: soldOutDepDate,
        returnDate: soldOutRetDate,
        durationDays: 14,
        totalSeats: 30,
        bookedSeats: 30,
        status: "sold_out",
        visibilityMode: "live",
      })
      .returning()
    soldOutDep = insertedSoldOut!
  }

  const existingOpenPkg = await db.query.umrahPackageOptions.findFirst({
    where: eq(schema.umrahPackageOptions.slug, "e2e-december-gold-umrah"),
  })

  let openPkg = existingOpenPkg
  if (openPkg) {
    const [updatedPkg] = await db
      .update(schema.umrahPackageOptions)
      .set({
        flightGroupId: openDep.id,
        title: "December Signature 14-Day Gold Umrah",
        isLeadOption: true,
        isFeatured: true,
        isPublished: true,
        archivedAt: null,
        visibilityMode: "live",
      })
      .where(eq(schema.umrahPackageOptions.id, openPkg.id))
      .returning()
    openPkg = updatedPkg!
  } else {
    const [createdPkg] = await db
      .insert(schema.umrahPackageOptions)
      .values({
        flightGroupId: openDep.id,
        title: "December Signature 14-Day Gold Umrah",
        slug: "e2e-december-gold-umrah",
        optionCode: "E2E-GOLD-01",
        tier: "4_star",
        supplierId: manualSupplier.id,
        vendorExternalRef: "e2e-opt-gold-01",
        totalMakkahNights: 7,
        totalMadinahNights: 7,
        quadPkr: 315000,
        triplePkr: 340000,
        doublePkr: 385000,
        sharingPkr: 290000,
        infantPkr: 68000,
        leadPricePkr: 290000,
        isLeadOption: true,
        isFeatured: true,
        isPublished: true,
        visibilityMode: "live",
      })
      .returning()
    openPkg = createdPkg!
  }

  const existingSecond = await db.query.umrahPackageOptions.findFirst({
    where: eq(schema.umrahPackageOptions.slug, "e2e-secondary-silver-umrah"),
  })

  let otherPkg = existingSecond
  if (otherPkg) {
    const [updatedSecond] = await db
      .update(schema.umrahPackageOptions)
      .set({
        flightGroupId: soldOutDep.id,
        title: "January Silver Haramain Group",
        isLeadOption: true,
        isFeatured: true,
        isPublished: true,
        archivedAt: null,
        visibilityMode: "live",
      })
      .where(eq(schema.umrahPackageOptions.id, otherPkg.id))
      .returning()
    otherPkg = updatedSecond!
  } else {
    const [createdSecond] = await db
      .insert(schema.umrahPackageOptions)
      .values({
        flightGroupId: soldOutDep.id,
        title: "January Silver Haramain Group",
        slug: "e2e-secondary-silver-umrah",
        optionCode: "E2E-SLV-01",
        tier: "3_star",
        supplierId: manualSupplier.id,
        vendorExternalRef: "e2e-opt-slv-01",
        totalMakkahNights: 7,
        totalMadinahNights: 7,
        quadPkr: 275000,
        triplePkr: 295000,
        doublePkr: 330000,
        sharingPkr: 255000,
        infantPkr: 65000,
        leadPricePkr: 255000,
        isLeadOption: true,
        isFeatured: true,
        isPublished: true,
        visibilityMode: "live",
      })
      .returning()
    otherPkg = createdSecond!
  }

  // Ensure baseline stay legs exist for both V2 package options
  const makkahHotel = await db.query.hotels.findFirst({
    where: eq(schema.hotels.city, "makkah"),
  })
  const madinahHotel = await db.query.hotels.findFirst({
    where: eq(schema.hotels.city, "madinah"),
  })
  for (const optId of [openPkg.id, otherPkg.id]) {
    for (const leg of [
      {
        packageOptionId: optId,
        legOrder: 1,
        city: "makkah" as const,
        hotelId: makkahHotel?.id ?? null,
        hotelNameSnapshot: makkahHotel?.name ?? "E2E Makkah Sanctuary Hotel",
        starsSnapshot: makkahHotel?.starRating ?? 4,
        distanceMetersSnapshot:
          makkahHotel?.distanceMeters && makkahHotel.distanceMeters > 0
            ? makkahHotel.distanceMeters
            : 450,
        isShuttle: makkahHotel?.accessType === "shuttle",
        propertyGuarantee: "exact" as const,
        nights: 7,
      },
      {
        packageOptionId: optId,
        legOrder: 2,
        city: "madinah" as const,
        hotelId: madinahHotel?.id ?? null,
        hotelNameSnapshot: madinahHotel?.name ?? "E2E Madinah Markazia Hotel",
        starsSnapshot: madinahHotel?.starRating ?? 4,
        distanceMetersSnapshot:
          madinahHotel?.distanceMeters && madinahHotel.distanceMeters > 0
            ? madinahHotel.distanceMeters
            : 250,
        isShuttle: madinahHotel?.accessType === "shuttle",
        propertyGuarantee: "exact" as const,
        nights: 7,
      },
    ]) {
      await db
        .insert(schema.umrahPackageStayLegs)
        .values(leg)
        .onConflictDoNothing()
    }
  }

  // Ensure B2B Vendor Sync Supplier & Active Group Ticket Fixture (`OD-12`)
  let supplier =
    (await db.query.suppliers.findFirst({
      where: eq(schema.suppliers.slug, "e2e-upsky-supplier"),
    })) ??
    (await db.query.suppliers.findFirst({
      where: eq(schema.suppliers.vendorAdapter, "upsky_mcp"),
    }))
  if (!supplier) {
    const [createdSupplier] = await db
      .insert(schema.suppliers)
      .values({
        name: "E2E Haramain Consolidator",
        slug: "e2e-upsky-supplier",
        codePrefix: "E2E",
        vendorAdapter: "upsky_mcp",
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20000,
        ticketMarkupMode: "fixed_pkr",
        ticketMarkupValue: 4000,
        commissionDeductionPkr: 22000,
        autoUpdatePublishedOnSync: true,
        isActive: true,
      })
      .returning()
    supplier = createdSupplier!
  }

  let groupTicket = await db.query.groupTickets.findFirst({
    where: eq(schema.groupTickets.ticketCode, E2E_GROUP_TICKET_CODE),
  })
  if (groupTicket) {
    await db
      .update(schema.groupTickets)
      .set({
        outboundDate: ticketOutboundDate,
        totalSeats: 25,
        bookedSeats: 3,
        status: "open",
        isActive: true,
        updatedAt: new Date(),
      })
      .where(eq(schema.groupTickets.id, groupTicket.id))
  } else {
    const [createdTicket] = await db
      .insert(schema.groupTickets)
      .values({
        slug: "e2e-khi-jed-group-ticket",
        ticketCode: E2E_GROUP_TICKET_CODE,
        category: "ksa_one_way",
        isRoundTrip: false,
        departureCityId: lheCity.id,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED",
        airlineNameSnapshot: "Saudia",
        outboundFlightNumber: "SV-739",
        outboundDate: ticketOutboundDate,
        outboundTime: "04:15",
        baggageAllowance: "30 Kg + 7 Kg",
        mealIncluded: true,
        totalSeats: 25,
        bookedSeats: 3,
        status: "open",
        adultPricePkr: 138000,
        childPricePkr: 118000,
        infantPricePkr: 45000,
        supplierId: supplier.id,
        vendorExternalRef: "e2e-upsky-tkt-01",
        isFeatured: true,
        isActive: true,
      })
      .returning()
    groupTicket = createdTicket!
  }

  return {
    openGroupPackageId: openPkg.id,
    otherGroupPackageId: otherPkg.id,
    openDepartureId: openDep.id,
    soldOutDepartureId: soldOutDep.id,
    supplierId: supplier.id,
    groupTicketId: groupTicket.id,
  }
}
