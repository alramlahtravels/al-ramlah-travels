import crypto from "node:crypto"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { and, eq, or, sql } from "drizzle-orm"
import * as schema from "./schema"
import {
  buildFallbackGoogleMapsUrl,
  canonicalizeHotelName,
} from "../lib/domain/hotel-canonical"
import { VENDOR_REGISTRY } from "../lib/domain/vendor-registry"
import {
  FLEET_MEDIA_PATHS,
  ZIYARAT_MEDIA_PATHS,
} from "../lib/domain/ziyarat-fleet-media"
import {
  assertSafeScriptTarget,
  loadSafeScriptEnv,
  resolveGuardedScriptDatabaseUrl,
} from "../scripts/_guard"

export interface RunSeedOptions {
  closePool?: boolean
  argv?: readonly string[]
  resetOperationalData?: boolean
}

export interface RahimiaHotelOidSeed {
  readonly city: "makkah" | "madinah"
  readonly vendorHotelRef: string
  readonly aliasName: string
  readonly canonicalHotelName: string
  readonly distanceMeters: number | null
  readonly accessType: "walking" | "shuttle"
  readonly starRating: number | null
}

/**
 * Verbatim 12/12 master `HotelOid` GUIDs from Rahimia Group (`Report 07` §4)
 * seeded into `hotel_aliases` for deterministic Tier-1 canonical resolution.
 */
export const RAHIMIA_HOTEL_OID_SEEDS: readonly RahimiaHotelOidSeed[] = [
  {
    city: "makkah",
    vendorHotelRef: "819d4712-1fb3-4e6e-84ec-a58b2a188bd9",
    aliasName: "EMAAR AL KHAIR GOLDEN HOTEL MAKKAH (800 METER)",
    canonicalHotelName: "Emaar Al Khair Golden Hotel",
    distanceMeters: 800,
    accessType: "walking",
    starRating: null,
  },
  {
    city: "makkah",
    vendorHotelRef: "3c5c0bf9-1aea-4eb2-9e94-28efe1be9d6b",
    aliasName: "ANWAR AL RAYAN MAKKAH (1200 METER)",
    canonicalHotelName: "Anwar Al Rayan Makkah",
    distanceMeters: 1200,
    accessType: "walking",
    starRating: null,
  },
  {
    city: "makkah",
    vendorHotelRef: "ac8c3b8f-b860-4654-b192-feb8078d1860",
    aliasName: "RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH",
    canonicalHotelName: "Rawafed Al Asmiah Hotel",
    distanceMeters: null,
    accessType: "shuttle",
    starRating: null,
  },
  {
    city: "makkah",
    vendorHotelRef: "f9001585-8d40-476a-a3c6-7fe78c1d1f7d",
    aliasName: "AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)",
    canonicalHotelName: "Al Juhani Ajyad Makkah",
    distanceMeters: 550,
    accessType: "walking",
    starRating: null,
  },
  {
    city: "makkah",
    vendorHotelRef: "f636243f-9fea-4213-be56-33aa1672806b",
    aliasName: "MATHAR AL JEWAR MAKKAH (500-550 METER)",
    canonicalHotelName: "Mathar Al Jewar Makkah",
    distanceMeters: 550,
    accessType: "walking",
    starRating: null,
  },
  {
    city: "makkah",
    vendorHotelRef: "17d9e365-ee76-4083-83ab-37fe9944eaad",
    aliasName: "VOCO HOTEL",
    canonicalHotelName: "Voco Makkah (an IHG Hotel)",
    distanceMeters: null,
    accessType: "walking",
    starRating: 5,
  },
  {
    city: "madinah",
    vendorHotelRef: "9e615e4f-b814-4f6b-bcb6-3fdb7382367d",
    aliasName: "MANAZIL AL MARJHAAN AL MADINA (1000 METER)",
    canonicalHotelName: "Manazil Al Marjan Al Madinah",
    distanceMeters: 1000,
    accessType: "walking",
    starRating: null,
  },
  {
    city: "madinah",
    vendorHotelRef: "6c3f5f3e-0e45-4ceb-8309-18e8d9ecd05e",
    aliasName: "DIYAR SAFA MADINA (700-750 METER)",
    canonicalHotelName: "Diyar Safa Madinah",
    distanceMeters: 750,
    accessType: "walking",
    starRating: null,
  },
  {
    city: "madinah",
    vendorHotelRef: "6ab77b72-c85f-4e13-b3d3-ce29237e34de",
    aliasName: "SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)",
    canonicalHotelName: "Shuqaq Falah Awali",
    distanceMeters: 600,
    accessType: "walking",
    starRating: null,
  },
  {
    city: "madinah",
    vendorHotelRef: "e5c66db1-e42f-42aa-aa3b-a0f08c76a1eb",
    aliasName: "ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)",
    canonicalHotelName: "Arjwan Al Madinah",
    distanceMeters: 300,
    accessType: "walking",
    starRating: null,
  },
  {
    city: "madinah",
    vendorHotelRef: "be851f6d-27c9-4c90-839c-da4361c79d8c",
    aliasName: "ALKERAM ALJADID / ALKIRAM ALFIDI (350-400 METER)",
    canonicalHotelName: "Alkeram Aljadid",
    distanceMeters: 400,
    accessType: "walking",
    starRating: null,
  },
  {
    city: "madinah",
    vendorHotelRef: "eadb5dfd-7c61-4e22-835c-fa85cb6cc6fc",
    aliasName: "NUSK AL MADINAH",
    canonicalHotelName: "Nusk Al Madinah",
    distanceMeters: null,
    accessType: "walking",
    starRating: 5,
  },
] as const

function resolveBootstrapPassword(): string {
  const configured = process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim() ?? ""
  const isProd = process.env.NODE_ENV === "production"

  if (isProd && configured.length < 12) {
    throw new Error(
      "ADMIN_BOOTSTRAP_PASSWORD (>= 12 chars) is required when running db/seed.ts in NODE_ENV=production."
    )
  }

  if (configured.length >= 12) {
    return configured
  }

  return `Art!${crypto.randomBytes(16).toString("base64url")}`
}

function getTodayPktIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

function addPktDaysIso(baseIso: string, daysOffset: number): string {
  const [y, m, d] = baseIso.split("-").map((part) => Number(part))
  const utcNoon = Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0)
  const shifted = new Date(utcNoon + daysOffset * 86_400_000)
  const year = shifted.getUTCFullYear()
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0")
  const day = String(shifted.getUTCDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export async function runSeed(options?: RunSeedOptions): Promise<void> {
  const argv = options?.argv ?? process.argv
  resolveGuardedScriptDatabaseUrl(argv)
  const resetOperationalData =
    options?.resetOperationalData ??
    (argv.includes("--reset-audit-fixtures") ||
      process.env.AUDIT_E2E_LOCAL === "1")

  const [{ closeDatabasePool, db }, { provisionStaffAccountInternal }] =
    await Promise.all([import("./index"), import("../lib/auth")])

  console.log("🌱 Starting Al Ramlah Travels database seed...")
  const todayPktIso = getTodayPktIso()

  // ==========================================
  // 1. ADMIN & STAFF ACCOUNTS (BETTER AUTH)
  // ==========================================
  console.log("👤 Seeding admin & staff accounts...")
  const bootstrapPassword = resolveBootstrapPassword()

  const adminProvisioned = await provisionStaffAccountInternal({
    email: "admin@alramlahtravels.com",
    password: bootstrapPassword,
    name: "Muhammad Tariq (Super Admin)",
    role: "super_admin",
    mustChangePassword: true,
  })
  const adminUserId = adminProvisioned.id

  if (adminProvisioned.created) {
    console.log(
      "   ✅ Provisioned Super Admin (admin@alramlahtravels.com) with mustChangePassword=true."
    )
  } else {
    console.log("   ✅ Super Admin exists (existing credentials preserved).")
  }

  const staffProvisioned = await provisionStaffAccountInternal({
    email: "staff@alramlahtravels.com",
    password: bootstrapPassword,
    name: "Bilal Khan (Senior Quoting Agent)",
    role: "staff",
    mustChangePassword: true,
  })

  if (staffProvisioned.created) {
    console.log(
      "   ✅ Provisioned Staff (staff@alramlahtravels.com) with mustChangePassword=true."
    )
  } else {
    console.log("   ✅ Staff exists (existing credentials preserved).")
  }

  // ==========================================
  // 2. AGENCY SETTINGS (SINGLETON — OD-10)
  // ==========================================
  console.log("🏢 Seeding agency settings...")
  const verifiedOfficeAddress =
    "Office No. 38, Street 1, Sector C, Askari 10, Airport Road, Lahore Cantt, Pakistan"

  await db
    .insert(schema.agencySettings)
    .values({
      id: "default",
      agencyName: "Al Ramlah Travels",
      legalEntityName: "Al Ramlah Travels",
      tagline: "Where Purpose Meets Excellence",
      primaryWhatsapp: "03274029701",
      secondaryPhone: "03190462638",
      supportEmail: "alramlahtravels@gmail.com",
      officeAddress: verifiedOfficeAddress,
      mapsEmbedUrl:
        "https://maps.google.com/?q=Sector+C+Askari+10+Airport+Road+Lahore+Cantt",
      facebookUrl: "https://facebook.com/alramlahtravels",
      instagramUrl: "https://instagram.com/alramlahtravels",
      youtubeUrl: "https://youtube.com/@alramlahtravels",
      tiktokUrl: "https://tiktok.com/@alramlahtravels",
      workingHours: "Monday to Saturday: 9:00 AM to 8:00 PM PKT",
      slaOverdueHours: 24,
      sarToPkrRate: 75,
      officialIban: null,
      ibanVerified: false,
      updatedByUserId: adminUserId,
    })
    .onConflictDoUpdate({
      target: schema.agencySettings.id,
      set: {
        agencyName: "Al Ramlah Travels",
        legalEntityName: "Al Ramlah Travels",
        tagline: "Where Purpose Meets Excellence",
        primaryWhatsapp: "03274029701",
        secondaryPhone: "03190462638",
        supportEmail: "alramlahtravels@gmail.com",
        officeAddress: verifiedOfficeAddress,
        mapsEmbedUrl:
          "https://maps.google.com/?q=Sector+C+Askari+10+Airport+Road+Lahore+Cantt",
        facebookUrl: sql`COALESCE(${schema.agencySettings.facebookUrl}, excluded.facebook_url)`,
        instagramUrl: sql`COALESCE(${schema.agencySettings.instagramUrl}, excluded.instagram_url)`,
        youtubeUrl: sql`COALESCE(${schema.agencySettings.youtubeUrl}, excluded.youtube_url)`,
        tiktokUrl: sql`COALESCE(${schema.agencySettings.tiktokUrl}, excluded.tiktok_url)`,
        workingHours: "Monday to Saturday: 9:00 AM to 8:00 PM PKT",
      },
    })
  console.log(
    "   ✅ Agency settings configured (Askari 10 Lahore HQ, ibanVerified=false)."
  )

  // ==========================================
  // 2b. DIRECT / AD-HOC SUPPLIER (REQUIRED BEFORE D-10 RATE CARDS)
  // ==========================================
  const existingDirectAdhoc = await db.query.suppliers.findFirst({
    where: eq(schema.suppliers.slug, "direct_adhoc"),
    columns: { id: true },
  })
  let directAdhocSupplierId: string
  if (existingDirectAdhoc) {
    directAdhocSupplierId = existingDirectAdhoc.id
  } else {
    const [insertedDirect] = await db
      .insert(schema.suppliers)
      .values({
        name: "Direct / Ad-Hoc Contracts",
        slug: "direct_adhoc",
        codePrefix: "ART",
        vendorAdapter: "manual",
        supplierTier: "direct",
        priorityRank: 1,
        defaultPriceBasis: "b2b_net",
        supportsCommissionDeduction: false,
        seatFulfillmentMode: "held_allotment",
        bankSettlementReady: true,
        holdPolicySummary:
          "Manual direct contracts and agency-negotiated hotel, visa, and transport rate cards.",
        requiresPortal2fa: false,
        autoPublishPackages: false,
        autoPublishTickets: false,
        autoPublishNewItems: false,
        isActive: true,
      })
      .onConflictDoNothing({ target: schema.suppliers.slug })
      .returning({ id: schema.suppliers.id })
    if (insertedDirect) {
      directAdhocSupplierId = insertedDirect.id
    } else {
      const refetched = await db.query.suppliers.findFirst({
        where: eq(schema.suppliers.slug, "direct_adhoc"),
        columns: { id: true },
      })
      if (!refetched) {
        throw new Error('Failed to ensure "direct_adhoc" supplier in seed.ts')
      }
      directAdhocSupplierId = refetched.id
    }
  }

  // ==========================================
  // 3. D-10 VISA RATE CARDS (EXPRESSION-INDEX-SAFE UPSERT)
  // ==========================================
  console.log("🛂 Seeding D-10 visa rate cards...")
  const directVisaCardSeeds: ReadonlyArray<{
    vendorRateRef: string
    durationBand:
      | "short_term_30d"
      | "long_term_90d"
      | "masar_10d"
      | "masar_15d"
      | "masar_21d"
      | "masar_28d"
    adultPayable: number
    retailStandalonePkr: number | null
  }> = [
    {
      vendorRateRef: "direct:visa:short_term_30d",
      durationBand: "short_term_30d",
      adultPayable: 470,
      retailStandalonePkr: 42500,
    },
    {
      vendorRateRef: "direct:visa:long_term_90d",
      durationBand: "long_term_90d",
      adultPayable: 750,
      retailStandalonePkr: 68000,
    },
    {
      vendorRateRef: "direct:visa:masar_10d",
      durationBand: "masar_10d",
      adultPayable: 500,
      retailStandalonePkr: null,
    },
    {
      vendorRateRef: "direct:visa:masar_15d",
      durationBand: "masar_15d",
      adultPayable: 515,
      retailStandalonePkr: null,
    },
    {
      vendorRateRef: "direct:visa:masar_21d",
      durationBand: "masar_21d",
      adultPayable: 530,
      retailStandalonePkr: null,
    },
    {
      vendorRateRef: "direct:visa:masar_28d",
      durationBand: "masar_28d",
      adultPayable: 545,
      retailStandalonePkr: null,
    },
  ]

  for (const vc of directVisaCardSeeds) {
    const existingCard = await db.query.visaRateCards.findFirst({
      where: and(
        eq(schema.visaRateCards.supplierId, directAdhocSupplierId),
        eq(schema.visaRateCards.vendorRateRef, vc.vendorRateRef),
        eq(schema.visaRateCards.visaBundleType, "visa_only"),
        eq(schema.visaRateCards.durationBand, vc.durationBand),
        eq(schema.visaRateCards.dateScope, "unbounded_base")
      ),
      columns: { id: true },
    })
    if (existingCard) {
      if (resetOperationalData) {
        await db
          .update(schema.visaRateCards)
          .set({
            currency: "SAR",
            adultPayable: vc.adultPayable,
            childPayable: vc.adultPayable,
            infantPayable: vc.adultPayable,
            vendorRoePkrPerSar: 75,
            retailStandalonePkr: vc.retailStandalonePkr,
            hygieneStatus: "active",
            quarantineReason: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.visaRateCards.id, existingCard.id))
      }
    } else {
      await db
        .insert(schema.visaRateCards)
        .values({
          supplierId: directAdhocSupplierId,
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
          validFrom: null,
          validUntil: null,
          isPeakOverride: false,
          hygieneStatus: "active",
        })
        .onConflictDoNothing()
    }
  }
  console.log(
    "   ✅ 6 D-10 visa rate cards configured idempotently (30d: 470 SAR / PKR 42,500, 90d: 750 SAR / PKR 68,000, Masar 10/15/21/28d)."
  )

  // ==========================================
  // 4. DEPARTURE CITIES (8 PAKISTANI HUBS)
  // ==========================================
  console.log("🛫 Seeding departure cities...")
  const citiesData = [
    {
      cityName: "Islamabad / Rawalpindi",
      airportCode: "ISB",
      airportName: "Islamabad International Airport",
      sortOrder: 1,
    },
    {
      cityName: "Lahore",
      airportCode: "LHE",
      airportName: "Allama Iqbal International Airport",
      sortOrder: 2,
    },
    {
      cityName: "Karachi",
      airportCode: "KHI",
      airportName: "Jinnah International Airport",
      sortOrder: 3,
    },
    {
      cityName: "Peshawar",
      airportCode: "PEW",
      airportName: "Bacha Khan International Airport",
      sortOrder: 4,
    },
    {
      cityName: "Multan",
      airportCode: "MUX",
      airportName: "Multan International Airport",
      sortOrder: 5,
    },
    {
      cityName: "Sialkot",
      airportCode: "SKT",
      airportName: "Sialkot International Airport",
      sortOrder: 6,
    },
    {
      cityName: "Faisalabad",
      airportCode: "LYP",
      airportName: "Faisalabad International Airport",
      sortOrder: 7,
    },
    {
      cityName: "Quetta",
      airportCode: "UET",
      airportName: "Quetta International Airport",
      sortOrder: 8,
    },
  ]

  for (const c of citiesData) {
    await db
      .insert(schema.departureCities)
      .values(c)
      .onConflictDoUpdate({
        target: schema.departureCities.airportCode,
        set: { cityName: c.cityName, airportName: c.airportName },
      })
  }
  console.log("   ✅ 8 Pakistani departure gateways seeded.")

  // ==========================================
  // 5. AIRLINES (6 MAJOR CARRIERS)
  // ==========================================
  console.log("✈️ Seeding airlines...")
  const airlinesData = [
    {
      name: "Saudia (Saudi Arabian Airlines)",
      iataCode: "SV",
      logoUrl: "/airlines/sv.png",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 1,
    },
    {
      name: "Pakistan International Airlines (PIA)",
      iataCode: "PK",
      logoUrl: "/airlines/pk.png",
      isDirectAvailable: true,
      isConnectingAvailable: true,
      sortOrder: 2,
    },
    {
      name: "Emirates",
      iataCode: "EK",
      logoUrl: "/airlines/ek.png",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 3,
    },
    {
      name: "Qatar Airways",
      iataCode: "QR",
      logoUrl: "/airlines/qr.png",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 4,
    },
    {
      name: "Airblue",
      iataCode: "PA",
      logoUrl: "/airlines/pa.png",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 5,
    },
    {
      name: "SereneAir",
      iataCode: "ER",
      logoUrl: "/airlines/er.png",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 6,
    },
    {
      name: "AirSial",
      iataCode: "PF",
      logoUrl: "/airlines/pf.png",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 7,
    },
    {
      name: "Fly Jinnah",
      iataCode: "9P",
      logoUrl: "/airlines/9p.png",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 8,
    },
    {
      name: "flynas",
      iataCode: "XY",
      logoUrl: "/airlines/xy.png",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 9,
    },
    {
      name: "flyadeal",
      iataCode: "F3",
      logoUrl: "/airlines/f3.png",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 10,
    },
    {
      name: "flydubai",
      iataCode: "FZ",
      logoUrl: "/airlines/fz.png",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 11,
    },
    {
      name: "Air Arabia",
      iataCode: "G9",
      logoUrl: "/airlines/g9.png",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 12,
    },
    {
      name: "SalamAir",
      iataCode: "OV",
      logoUrl: "/airlines/ov.png",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 13,
    },
    {
      name: "Jazeera Airways",
      iataCode: "J9",
      logoUrl: "/airlines/j9.png",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 14,
    },
    {
      name: "Riyadh Air",
      iataCode: "RX",
      logoUrl: "/airlines/rx.png",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 15,
    },
  ]

  for (const a of airlinesData) {
    await db
      .insert(schema.airlines)
      .values(a)
      .onConflictDoUpdate({
        target: schema.airlines.iataCode,
        set: {
          name: a.name,
          logoUrl: a.logoUrl,
          isDirectAvailable: a.isDirectAvailable,
        },
      })
  }
  console.log("   ✅ 15 official airline carriers seeded with local logos.")

  // ==========================================
  // 6. HOTELS (MAKKAH & MADINAH 1★, 2★, 3★, 4★, 5★)
  // ==========================================
  console.log("🏨 Seeding hotels...")
  const hotelsData = [
    // Makkah 5-Star
    {
      name: "Fairmont Makkah Clock Royal Tower",
      city: "makkah" as const,
      starRating: 5,
      distanceMeters: 0,
      distanceLabel: "0m Courtyard Access (Direct Haram / Clock Tower)",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1591604129939-f1efa4d9f7fa?w=800",
      galleryUrls: [
        "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800",
        "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800",
      ],
      amenities: [
        "Kaaba View Suites",
        "Private Elevators to Haram",
        "Executive Lounge",
        "24/7 Butler Service",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 450,
      roomPriceSar: 1250,
      quadPriceSar: 1650,
      triplePriceSar: 1450,
      doublePriceSar: 1250,
      locationNotes: "Direct Clock Tower Courtyard (Ajyad Gate)",
      latitude: 21.4188,
      longitude: 39.8256,
      isFeatured: true,
      sortOrder: 1,
    },
    {
      name: "Swissôtel Al Maqam Makkah",
      city: "makkah" as const,
      starRating: 5,
      distanceMeters: 50,
      distanceLabel: "50m Direct Courtyard (Abraj Al Bait Complex)",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=800",
      galleryUrls: [
        "https://images.unsplash.com/photo-1571896349842-33c89424de2d?w=800",
      ],
      amenities: [
        "Direct Mall & Haram Access",
        "Al Khairat Executive Lounge",
        "Soundproof Rooms",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 380,
      roomPriceSar: 980,
      quadPriceSar: 1350,
      triplePriceSar: 1150,
      doublePriceSar: 980,
      locationNotes: "Abraj Al Bait Complex - Direct Mall & Courtyard Access",
      latitude: 21.4193,
      longitude: 39.8262,
      isFeatured: true,
      sortOrder: 2,
    },
    {
      name: "Jabal Omar Hyatt Regency Makkah",
      city: "makkah" as const,
      starRating: 5,
      distanceMeters: 100,
      distanceLabel: "100m from King Fahad Gate (Ibrahim Al Khalil Rd)",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=800",
      galleryUrls: [
        "https://images.unsplash.com/photo-1584132967334-10e028bd69f7?w=800",
      ],
      amenities: [
        "Direct Prayer Audio Feed",
        "Spacious Family Suites",
        "Tea Lounge",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 350,
      roomPriceSar: 900,
      quadPriceSar: 1200,
      triplePriceSar: 1050,
      doublePriceSar: 900,
      locationNotes: "Ibrahim Al Khalil Rd, King Fahad Gate Facing",
      latitude: 21.4207,
      longitude: 39.8229,
      isFeatured: true,
      sortOrder: 3,
    },
    // Makkah 4-Star
    {
      name: "Mövenpick Hotel & Residences Hajar Tower Makkah",
      city: "makkah" as const,
      starRating: 4,
      distanceMeters: 80,
      distanceLabel: "80m from Haram Courtyard",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1566665797739-1674de7a421a?w=800",
      galleryUrls: [],
      amenities: ["Swiss Hospitality", "International Buffet", "Family Rooms"],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 260,
      roomPriceSar: 680,
      quadPriceSar: 960,
      triplePriceSar: 820,
      doublePriceSar: 680,
      locationNotes: "Hajar Tower - Haram Courtyard Frontage",
      latitude: 21.4191,
      longitude: 39.8249,
      isFeatured: false,
      sortOrder: 4,
    },
    {
      name: "Voco Makkah (an IHG Hotel)",
      city: "makkah" as const,
      starRating: 4,
      distanceMeters: 1200,
      distanceLabel: "1.2 km (24/7 Dedicated Luxury Air-Conditioned Shuttle)",
      accessType: "shuttle" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1590490360182-c33d57733427?w=800",
      galleryUrls: [],
      amenities: [
        "Continuous Shuttle to Kudai & Haram",
        "Complimentary High-Speed WiFi",
        "Spacious Prayer & Assembly Halls",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 95,
      roomPriceSar: 260,
      quadPriceSar: 360,
      triplePriceSar: 310,
      doublePriceSar: 260,
      locationNotes: "Kudai Side - 24/7 Dedicated Luxury Shuttle to Haram",
      latitude: 21.4098,
      longitude: 39.8226,
      isFeatured: false,
      sortOrder: 5,
    },
    // Makkah 3-Star, 2-Star & Economy Allotments
    {
      name: "Al Kiswah Towers Hotel",
      city: "makkah" as const,
      starRating: 2,
      distanceMeters: 1500,
      distanceLabel: "1.5 km (Continuous 24-Hour Shuttle Service)",
      accessType: "shuttle" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=800",
      galleryUrls: [],
      amenities: [
        "Clean Budget Economy Rooms",
        "24/7 Front Desk",
        "Shuttle Bus Terminal",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 42,
      roomPriceSar: 140,
      quadPriceSar: 170,
      triplePriceSar: 155,
      doublePriceSar: 140,
      locationNotes: "At-Taysir Sector - 24/7 Continuous Shuttle Terminal",
      latitude: 21.4307,
      longitude: 39.8117,
      isFeatured: false,
      sortOrder: 6,
    },
    {
      name: "Emaar Grand Hotel Makkah",
      city: "makkah" as const,
      starRating: 3,
      distanceMeters: 750,
      distanceLabel: "750m Walk via Ibrahim Al Khalil Road",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1568495248636-6432b97bd949?w=800",
      galleryUrls: [],
      amenities: [
        "Direct Road Walkway",
        "Air Conditioned",
        "Convenience Shops Nearby",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 55,
      roomPriceSar: 180,
      quadPriceSar: 220,
      triplePriceSar: 200,
      doublePriceSar: 180,
      locationNotes: "Ibrahim Al Khalil Road - 750m Direct Walkway",
      latitude: 21.4139,
      longitude: 39.8225,
      isFeatured: false,
      sortOrder: 7,
    },
    {
      name: "Nada Al Deafah",
      city: "makkah" as const,
      starRating: 3,
      distanceMeters: 450,
      distanceLabel: "450m Walk to Outer Courtyard (Ajyad Sector)",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=800",
      galleryUrls: [],
      amenities: ["Ajyad Walkway", "Air Conditioned", "Lift Access"],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 47,
      roomPriceSar: 140,
      quadPriceSar: 190,
      triplePriceSar: 165,
      doublePriceSar: 140,
      locationNotes: "Top 10 Side - Ajyad Sector - 450m Walk",
      latitude: 21.4169,
      longitude: 39.8286,
      isFeatured: false,
      sortOrder: 8,
    },
    {
      name: "Emaar Al Khalil",
      city: "makkah" as const,
      starRating: 2,
      distanceMeters: 650,
      distanceLabel: "650m Walk via Ibrahim Al Khalil Road",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1596394516093-501ba68a0ba6?w=800",
      galleryUrls: [],
      amenities: ["Ibrahim Al Khalil Walkway", "Elevator Access"],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 42,
      roomPriceSar: 130,
      quadPriceSar: 170,
      triplePriceSar: 150,
      doublePriceSar: 130,
      locationNotes: "Ibrahim Al Khalil Road - 650m Walk",
      latitude: 21.415,
      longitude: 39.8227,
      isFeatured: false,
      sortOrder: 9,
    },
    {
      name: "Fundaqiba",
      city: "makkah" as const,
      starRating: 1,
      distanceMeters: 900,
      distanceLabel: "900m Walk via Misfalah Street",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=800",
      galleryUrls: [],
      amenities: ["Misfalah Commercial Strip", "Clean Economy Rooms"],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 34,
      roomPriceSar: 110,
      quadPriceSar: 140,
      triplePriceSar: 120,
      doublePriceSar: 110,
      locationNotes: "Misfalah Sector - 900m Walk",
      latitude: 21.4126,
      longitude: 39.8248,
      isFeatured: false,
      sortOrder: 10,
    },

    // Madinah 5-Star
    {
      name: "The Biltmore Al Madinah",
      city: "madinah" as const,
      starRating: 5,
      distanceMeters: 50,
      distanceLabel: "50m from Prophet's Mosque Northern Courtyard",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1578683010236-d716f9a3f461?w=800",
      galleryUrls: [
        "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=800",
      ],
      amenities: [
        "Unobstructed Green Dome Views",
        "Mughal & Al-Ansar Restaurants",
        "Private Transport",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 490,
      roomPriceSar: 1400,
      quadPriceSar: 1900,
      triplePriceSar: 1650,
      doublePriceSar: 1400,
      locationNotes: "Northern Courtyard - Direct Facing Green Dome",
      latitude: 24.4713351,
      longitude: 39.6132502,
      isFeatured: true,
      sortOrder: 11,
    },
    {
      name: "Dar Al Taqwa Hotel Madinah",
      city: "madinah" as const,
      starRating: 5,
      distanceMeters: 30,
      distanceLabel: "30m Facing Ladies Courtyard Gate",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?w=800",
      galleryUrls: [],
      amenities: [
        "Direct Gate Entrance",
        "Al Marwa Executive Lounge",
        "Courtyard Views",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 420,
      roomPriceSar: 1200,
      quadPriceSar: 1600,
      triplePriceSar: 1400,
      doublePriceSar: 1200,
      locationNotes: "Direct Ladies Gate 25 Entrance",
      latitude: 24.47,
      longitude: 39.6095,
      isFeatured: true,
      sortOrder: 12,
    },
    {
      name: "Madinah Hilton Hotel",
      city: "madinah" as const,
      starRating: 5,
      distanceMeters: 100,
      distanceLabel: "100m from Masjid Nabawi Main Entrance",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?w=800",
      galleryUrls: [],
      amenities: [
        "Madinah Dates Lounge",
        "Traditional Hospitality",
        "Basement Parking",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 360,
      roomPriceSar: 950,
      quadPriceSar: 1280,
      triplePriceSar: 1100,
      doublePriceSar: 950,
      locationNotes: "King Fahad Gate - Southern Courtyard",
      latitude: 24.4712,
      longitude: 39.6091,
      isFeatured: true,
      sortOrder: 13,
    },
    // Madinah 4-Star
    {
      name: "Crowne Plaza Madinah",
      city: "madinah" as const,
      starRating: 4,
      distanceMeters: 200,
      distanceLabel: "200m from Southern Courtyard",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800",
      galleryUrls: [],
      amenities: [
        "IHG Clean Promise",
        "Executive Club Floor",
        "Concierge Desk",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 180,
      roomPriceSar: 480,
      quadPriceSar: 650,
      triplePriceSar: 560,
      doublePriceSar: 480,
      locationNotes: "Southern Courtyard - Central Area",
      latitude: 24.4628,
      longitude: 39.609,
      isFeatured: false,
      sortOrder: 14,
    },
    {
      name: "Leader Al Muna Kareem Hotel",
      city: "madinah" as const,
      starRating: 4,
      distanceMeters: 150,
      distanceLabel: "150m from Prophet's Mosque",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1582719508461-905c673771fd?w=800",
      galleryUrls: [],
      amenities: [
        "Central Location",
        "Pakistani & Arabic Buffet",
        "High-Speed Elevators",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 170,
      roomPriceSar: 450,
      quadPriceSar: 620,
      triplePriceSar: 530,
      doublePriceSar: 450,
      locationNotes: "Central Area Northern Side - 150m Walk",
      latitude: 24.4721,
      longitude: 39.6083,
      isFeatured: false,
      sortOrder: 15,
    },
    // Madinah 3-Star, 2-Star & Economy Allotments
    {
      name: "Emaar Elite Hotel Madinah",
      city: "madinah" as const,
      starRating: 3,
      distanceMeters: 450,
      distanceLabel: "450m Walk to Southern Courtyard",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1584132967334-10e028bd69f7?w=800",
      galleryUrls: [],
      amenities: [
        "Budget Economy Pilgrimage Rooms",
        "24/7 Reception",
        "Direct Street Access",
      ],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 60,
      roomPriceSar: 190,
      quadPriceSar: 240,
      triplePriceSar: 215,
      doublePriceSar: 190,
      locationNotes: "Markaziyah Shamaliyah (Northern Central Area)",
      latitude: 24.4737,
      longitude: 39.6085,
      isFeatured: false,
      sortOrder: 16,
    },
    {
      name: "Markaz Al Eiman",
      city: "madinah" as const,
      starRating: 1,
      distanceMeters: 300,
      distanceLabel: "300m Walk (Masjid Bilal Side)",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1595576508898-0ad5c879a061?w=800",
      galleryUrls: [],
      amenities: ["Masjid Bilal Proximity", "Clean Allotment Rooms"],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 45,
      roomPriceSar: 140,
      quadPriceSar: 180,
      triplePriceSar: 160,
      doublePriceSar: 140,
      locationNotes: "Markaziyah Janubiyah (Masjid Bilal Side) - 300m Walk",
      latitude: 24.4622,
      longitude: 39.6064,
      isFeatured: false,
      sortOrder: 17,
    },
    {
      name: "Worth Elite",
      city: "madinah" as const,
      starRating: 2,
      distanceMeters: 250,
      distanceLabel: "250m Walk behind Bilal Market",
      accessType: "walking" as const,
      imageUrl:
        "https://images.unsplash.com/photo-1571896349842-33c89424de2d?w=800",
      galleryUrls: [],
      amenities: ["Bilal Market Strip", "Air Conditioned", "24/7 Desk"],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"] as (
        "double" | "triple" | "quad"
      )[],
      sharingPriceSar: 50,
      roomPriceSar: 150,
      quadPriceSar: 200,
      triplePriceSar: 175,
      doublePriceSar: 150,
      locationNotes: "Behind Bilal Market - 250m Walk",
      latitude: 24.4631,
      longitude: 39.6067,
      isFeatured: false,
      sortOrder: 18,
    },
  ]

  for (const h of hotelsData) {
    const {
      sharingPriceSar,
      roomPriceSar: ignoredRoomPriceSar,
      quadPriceSar,
      triplePriceSar,
      doublePriceSar,
      ...hotelCore
    } = h
    void ignoredRoomPriceSar

    const canonical = canonicalizeHotelName(hotelCore.city, hotelCore.name)
    const canonicalKey = canonical.canonicalKey
    const googleMapsUrl = buildFallbackGoogleMapsUrl(
      hotelCore.name,
      hotelCore.city
    )
    const hotelValues = {
      ...hotelCore,
      canonicalKey,
      googleMapsUrl,
      isVerified: true,
    }

    const existing = await db.query.hotels.findFirst({
      where: and(
        eq(schema.hotels.city, hotelCore.city),
        or(
          eq(schema.hotels.canonicalKey, canonicalKey),
          sql`LOWER(BTRIM(${schema.hotels.name})) = ${hotelCore.name.trim().toLowerCase()}`
        )
      ),
    })

    let hotelId: string | null = existing?.id ?? null

    if (!existing) {
      const [inserted] = await db
        .insert(schema.hotels)
        .values(hotelValues)
        .onConflictDoNothing()
        .returning({ id: schema.hotels.id })
      hotelId = inserted?.id ?? null

      if (!hotelId) {
        const afterConflict = await db.query.hotels.findFirst({
          where: and(
            eq(schema.hotels.city, hotelCore.city),
            eq(schema.hotels.canonicalKey, canonicalKey)
          ),
          columns: { id: true },
        })
        hotelId = afterConflict?.id ?? null
      }
    } else if (resetOperationalData) {
      await db
        .update(schema.hotels)
        .set({
          name: hotelCore.name,
          canonicalKey,
          distanceMeters: hotelCore.distanceMeters,
          distanceLabel: hotelCore.distanceLabel,
          starRating: hotelCore.starRating,
          imageUrl: hotelCore.imageUrl,
          locationNotes: hotelCore.locationNotes,
          googleMapsUrl,
          latitude: hotelCore.latitude,
          longitude: hotelCore.longitude,
          isVerified: true,
          amenities: hotelCore.amenities,
        })
        .where(eq(schema.hotels.id, existing.id))
    }

    if (hotelId) {
      const hotelRateCardTiers: ReadonlyArray<{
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
          label: "Sharing Bed",
          roomKind: "sharing_bed",
          pricingBasis: "per_bed_night",
          minOcc: 1,
          maxOcc: 1,
          amount: sharingPriceSar,
        },
        {
          suffix: "quad",
          label: "Quad Room",
          roomKind: "private_room",
          pricingBasis: "per_room_night",
          minOcc: 4,
          maxOcc: 4,
          amount: quadPriceSar,
        },
        {
          suffix: "triple",
          label: "Triple Room",
          roomKind: "private_room",
          pricingBasis: "per_room_night",
          minOcc: 3,
          maxOcc: 3,
          amount: triplePriceSar,
        },
        {
          suffix: "double",
          label: "Double Room",
          roomKind: "private_room",
          pricingBasis: "per_room_night",
          minOcc: 2,
          maxOcc: 2,
          amount: doublePriceSar,
        },
      ]
      for (const tier of hotelRateCardTiers) {
        if (!Number.isFinite(tier.amount) || tier.amount <= 0) continue
        const vendorRateRef = `direct:hotel:${canonicalKey}:${tier.suffix}`
        const existingRateCard = await db.query.hotelRateCards.findFirst({
          where: and(
            eq(schema.hotelRateCards.supplierId, directAdhocSupplierId),
            eq(schema.hotelRateCards.hotelId, hotelId),
            eq(schema.hotelRateCards.vendorRateRef, vendorRateRef),
            eq(schema.hotelRateCards.roomKind, tier.roomKind),
            eq(schema.hotelRateCards.dateScope, "unbounded_base")
          ),
          columns: { id: true },
        })
        if (existingRateCard) {
          if (resetOperationalData) {
            await db
              .update(schema.hotelRateCards)
              .set({
                vendorPayableAmount: tier.amount,
                vendorRoomLabel: `${hotelCore.name} — ${tier.label}`,
                currency: "SAR",
                taxMode: "inclusive",
                taxMultiplier: 1,
                vendorRoePkrPerSar: 75,
                hygieneStatus: "active",
                quarantineReason: null,
                updatedAt: new Date(),
              })
              .where(eq(schema.hotelRateCards.id, existingRateCard.id))
          }
        } else {
          await db
            .insert(schema.hotelRateCards)
            .values({
              supplierId: directAdhocSupplierId,
              hotelId,
              city: hotelCore.city,
              poolLabel: null,
              zoneDistanceMaxMeters: null,
              vendorRateRef,
              vendorRoomLabel: `${hotelCore.name} — ${tier.label}`,
              roomKind: tier.roomKind,
              minOccupancy: tier.minOcc,
              maxOccupancy: tier.maxOcc,
              pricingBasis: tier.pricingBasis,
              mealPlan: "room_only",
              propertyGuarantee: "exact",
              currency: "SAR",
              vendorPayableAmount: tier.amount,
              taxMode: "inclusive",
              taxMultiplier: 1,
              vendorRoePkrPerSar: 75,
              dateScope: "unbounded_base",
              validFrom: null,
              validUntil: null,
              weekdayMask: 127,
              isPeakOverride: false,
              hygieneStatus: "active",
            })
            .onConflictDoNothing()
        }
      }
    }

    if (hotelId && canonical.normalizedAlias) {
      await db
        .insert(schema.hotelAliases)
        .values({
          hotelId,
          city: hotelCore.city,
          aliasName: hotelCore.name,
          normalizedAlias: canonical.normalizedAlias,
        })
        .onConflictDoNothing()
    }

    // Preserve legacy rebrand alias so old /hotels/madinah/the-oberoi-madina links & vendor feeds resolve idempotently
    if (hotelId && canonicalKey === "biltmore") {
      await db
        .insert(schema.hotelAliases)
        .values({
          hotelId,
          city: "madinah",
          aliasName: "The Oberoi Madina",
          normalizedAlias: "the oberoi madina",
        })
        .onConflictDoNothing()
    }
  }
  console.log(
    "   ✅ 18 named hotels seeded across 1★, 2★, 3★, 4★, 5★ and real-world allotment tiers."
  )

  // ==========================================
  // 7. VEHICLES (10 ROAD MODELS + HARAMAIN TRAIN)
  // ==========================================
  console.log("🚐 Seeding vehicles fleet...")
  const vehiclesData = [
    // Private Sedans
    {
      name: "Toyota Camry",
      category: "sedan" as const,
      bookingMode: "private_only" as const,
      seatCapacity: 4,
      luggageCapacity: 3,
      allowsCustomPickupTime: true,
      defaultRateSar: 230,
      ziyaratRateSar: 200,
      imageUrl: FLEET_MEDIA_PATHS.executiveSedan,
      description:
        "Standard luxury executive sedan for up to 4 pilgrims. Includes air conditioning and chilled mineral water.",
      sortOrder: 1,
    },
    {
      name: "Ford Taurus",
      category: "sedan" as const,
      bookingMode: "private_only" as const,
      seatCapacity: 4,
      luggageCapacity: 3,
      allowsCustomPickupTime: true,
      defaultRateSar: 230,
      ziyaratRateSar: 200,
      imageUrl: FLEET_MEDIA_PATHS.executiveSedan,
      description:
        "Comfortable executive sedan for solo pilgrims and couples. Includes chilled mineral water.",
      sortOrder: 2,
    },
    {
      name: "Hyundai Sonata",
      category: "sedan" as const,
      bookingMode: "private_only" as const,
      seatCapacity: 4,
      luggageCapacity: 3,
      allowsCustomPickupTime: true,
      defaultRateSar: 230,
      ziyaratRateSar: 200,
      imageUrl: FLEET_MEDIA_PATHS.executiveSedan,
      description:
        "Modern private sedan with air conditioning, optimal for airport transfers and intimate travel.",
      sortOrder: 3,
    },
    // Private SUVs
    {
      name: "GMC Yukon XL",
      category: "suv" as const,
      bookingMode: "private_only" as const,
      seatCapacity: 7,
      luggageCapacity: 7,
      allowsCustomPickupTime: true,
      defaultRateSar: 400,
      ziyaratRateSar: 350,
      imageUrl: FLEET_MEDIA_PATHS.luxurySuvYukon,
      description:
        "Luxury VIP large-body SUV with leather seating and 7-passenger capacity with ample luggage.",
      sortOrder: 4,
    },
    {
      name: "Chevrolet Suburban",
      category: "suv" as const,
      bookingMode: "private_only" as const,
      seatCapacity: 7,
      luggageCapacity: 7,
      allowsCustomPickupTime: true,
      defaultRateSar: 400,
      ziyaratRateSar: 350,
      imageUrl: FLEET_MEDIA_PATHS.luxurySuvYukon,
      description:
        "Executive 7-seater American SUV with massive luggage compartment for family comfort.",
      sortOrder: 5,
    },
    // Private Vans
    {
      name: "Hyundai Staria",
      category: "van" as const,
      bookingMode: "private_only" as const,
      seatCapacity: 7,
      luggageCapacity: 6,
      allowsCustomPickupTime: true,
      defaultRateSar: 280,
      ziyaratRateSar: 250,
      imageUrl: FLEET_MEDIA_PATHS.executiveVanStaria,
      description:
        "Futuristic VIP 7-seater family van with captain chairs, climate control, and ample luggage space.",
      sortOrder: 6,
    },
    {
      name: "Hyundai Starex",
      category: "van" as const,
      bookingMode: "private_only" as const,
      seatCapacity: 7,
      luggageCapacity: 5,
      allowsCustomPickupTime: true,
      defaultRateSar: 280,
      ziyaratRateSar: 250,
      imageUrl: FLEET_MEDIA_PATHS.executiveVanStaria,
      description:
        "Reliable medium-size family van designed for intercity transfers between holy cities.",
      sortOrder: 7,
    },
    // Shared and Private Minibuses & Coaches
    {
      name: "Toyota HiAce",
      category: "minibus" as const,
      bookingMode: "shared_and_private" as const,
      seatCapacity: 11,
      luggageCapacity: 15,
      allowsCustomPickupTime: true,
      defaultRateSar: 350,
      ziyaratRateSar: 300,
      imageUrl: FLEET_MEDIA_PATHS.familyMinibusHiace,
      description:
        "Spacious 11-seater minibus popular for extended family groups and custom travel parties with 15 luggage capacity.",
      sortOrder: 8,
    },
    {
      name: "Toyota Coaster",
      category: "minibus" as const,
      bookingMode: "shared_and_private" as const,
      seatCapacity: 17,
      luggageCapacity: 25,
      allowsCustomPickupTime: true,
      defaultRateSar: 550,
      ziyaratRateSar: 450,
      imageUrl: FLEET_MEDIA_PATHS.groupCoachCoaster,
      description:
        "17-seater mid-size luxury coach ideal for medium groups, ziyarat tours, and group arrivals.",
      sortOrder: 9,
    },
    {
      name: "Bus Service (Full-size Coach Bus)",
      category: "bus" as const,
      bookingMode: "shared_and_private" as const,
      seatCapacity: 49,
      luggageCapacity: 50,
      allowsCustomPickupTime: false,
      defaultRateSar: 850,
      ziyaratRateSar: 650,
      imageUrl: FLEET_MEDIA_PATHS.groupCoachCoaster,
      description:
        "49-passenger luxury touring coach with undercarriage cargo, PA system, and air conditioning.",
      sortOrder: 10,
    },
    // Train (shared only)
    {
      name: "Haramain High-Speed Train",
      category: "train" as const,
      bookingMode: "shared_only" as const,
      seatCapacity: 1,
      luggageCapacity: 1,
      allowsCustomPickupTime: false,
      defaultRateSar: 75,
      ziyaratRateSar: 0,
      imageUrl: FLEET_MEDIA_PATHS.haramainTrain,
      description:
        "300 km/h high-speed rail transit connecting Makkah, Jeddah Airport, and Madinah in comfort.",
      sortOrder: 11,
    },
  ]

  for (const v of vehiclesData) {
    const existing = await db.query.vehicles.findFirst({
      where: or(
        eq(schema.vehicles.name, v.name),
        v.name === "GMC Yukon XL"
          ? eq(schema.vehicles.name, "GMC Yukon")
          : undefined,
        v.name === "Toyota Coaster"
          ? eq(schema.vehicles.name, "Coaster (Toyota Coaster Minibus)")
          : undefined
      ),
    })
    if (!existing) {
      await db.insert(schema.vehicles).values(v)
    } else {
      await db
        .update(schema.vehicles)
        .set({
          name: v.name,
          category: v.category,
          bookingMode: v.bookingMode,
          seatCapacity: v.seatCapacity,
          luggageCapacity: v.luggageCapacity,
          defaultRateSar: v.defaultRateSar,
          ziyaratRateSar: v.ziyaratRateSar,
          imageUrl: v.imageUrl,
          description: v.description,
        })
        .where(eq(schema.vehicles.id, existing.id))
    }
  }
  console.log(
    "   ✅ 10 locked road vehicles + Haramain High-Speed Train seeded."
  )

  // ==========================================
  // 8. TRANSPORT SECTORS (12 LOCKED SECTORS)
  // ==========================================
  console.log("🛣️ Seeding transport sectors...")
  const sectorsData = [
    {
      code: "JED_MAK",
      label: "Jeddah Airport (JED) to Makkah Hotel",
      originCity: "Jeddah",
      destinationCity: "Makkah",
      originType: "airport" as const,
      destinationType: "hotel" as const,
      supportsTrain: true,
      isSharedBusEligible: true,
      sharedBusRateSarPerPax: 20,
      terminalParkingFeeSar: 90,
      approxDistanceKm: 95,
      approxDurationMinutes: 75,
      sortOrder: 1,
    },
    {
      code: "MAK_MED",
      label: "Makkah Hotel to Madinah Hotel",
      originCity: "Makkah",
      destinationCity: "Madinah",
      originType: "hotel" as const,
      destinationType: "hotel" as const,
      supportsTrain: true,
      isSharedBusEligible: true,
      sharedBusRateSarPerPax: 20,
      terminalParkingFeeSar: 0,
      approxDistanceKm: 440,
      approxDurationMinutes: 270,
      sortOrder: 2,
    },
    {
      code: "MED_MAK",
      label: "Madinah Hotel to Makkah Hotel",
      originCity: "Madinah",
      destinationCity: "Makkah",
      originType: "hotel" as const,
      destinationType: "hotel" as const,
      supportsTrain: true,
      isSharedBusEligible: true,
      sharedBusRateSarPerPax: 20,
      terminalParkingFeeSar: 0,
      approxDistanceKm: 440,
      approxDurationMinutes: 270,
      sortOrder: 3,
    },
    {
      code: "MAK_JED",
      label: "Makkah Hotel to Jeddah Airport (JED)",
      originCity: "Makkah",
      destinationCity: "Jeddah",
      originType: "hotel" as const,
      destinationType: "airport" as const,
      supportsTrain: true,
      isSharedBusEligible: true,
      sharedBusRateSarPerPax: 20,
      terminalParkingFeeSar: 0,
      approxDistanceKm: 95,
      approxDurationMinutes: 75,
      sortOrder: 4,
    },
    {
      code: "MED_AIR",
      label: "Madinah Hotel to Madinah Airport (MED)",
      originCity: "Madinah",
      destinationCity: "Madinah",
      originType: "hotel" as const,
      destinationType: "airport" as const,
      supportsTrain: false,
      isSharedBusEligible: false,
      sharedBusRateSarPerPax: 20,
      terminalParkingFeeSar: 0,
      approxDistanceKm: 25,
      approxDurationMinutes: 30,
      sortOrder: 5,
    },
    {
      code: "AIR_MED",
      label: "Madinah Airport (MED) to Madinah Hotel",
      originCity: "Madinah",
      destinationCity: "Madinah",
      originType: "airport" as const,
      destinationType: "hotel" as const,
      supportsTrain: false,
      isSharedBusEligible: false,
      sharedBusRateSarPerPax: 20,
      terminalParkingFeeSar: 0,
      approxDistanceKm: 25,
      approxDurationMinutes: 30,
      sortOrder: 6,
    },
    {
      code: "JED_MED",
      label: "Jeddah Airport (JED) to Madinah Hotel",
      originCity: "Jeddah",
      destinationCity: "Madinah",
      originType: "airport" as const,
      destinationType: "hotel" as const,
      supportsTrain: true,
      isSharedBusEligible: false,
      sharedBusRateSarPerPax: 30,
      terminalParkingFeeSar: 90,
      approxDistanceKm: 410,
      approxDurationMinutes: 260,
      sortOrder: 7,
    },
    {
      code: "MED_JED",
      label: "Madinah Hotel to Jeddah Airport (JED)",
      originCity: "Madinah",
      destinationCity: "Jeddah",
      originType: "hotel" as const,
      destinationType: "airport" as const,
      supportsTrain: true,
      isSharedBusEligible: false,
      sharedBusRateSarPerPax: 30,
      terminalParkingFeeSar: 0,
      approxDistanceKm: 410,
      approxDurationMinutes: 260,
      sortOrder: 8,
    },
    {
      code: "MAK_BADR_MED",
      label: "Makkah to Madinah via Badr Ziyarat",
      originCity: "Makkah",
      destinationCity: "Madinah",
      originType: "hotel" as const,
      destinationType: "hotel" as const,
      supportsTrain: false,
      isSharedBusEligible: false,
      sharedBusRateSarPerPax: 40,
      terminalParkingFeeSar: 0,
      approxDistanceKm: 490,
      approxDurationMinutes: 360,
      sortOrder: 9,
    },
    {
      code: "MAK_TAIF_MAK",
      label: "Makkah ↔ Taif Ziyarat & Return",
      originCity: "Makkah",
      destinationCity: "Makkah",
      originType: "hotel" as const,
      destinationType: "hotel" as const,
      supportsTrain: false,
      isSharedBusEligible: false,
      sharedBusRateSarPerPax: 40,
      terminalParkingFeeSar: 0,
      approxDistanceKm: 180,
      approxDurationMinutes: 180,
      sortOrder: 10,
    },
    {
      code: "MAK_TRN",
      label: "Makkah Hotel ↔ Makkah Haramain Train Station",
      originCity: "Makkah",
      destinationCity: "Makkah",
      originType: "hotel" as const,
      destinationType: "hotel" as const,
      supportsTrain: false,
      isSharedBusEligible: false,
      sharedBusRateSarPerPax: 15,
      terminalParkingFeeSar: 0,
      approxDistanceKm: 10,
      approxDurationMinutes: 20,
      sortOrder: 11,
    },
    {
      code: "MED_TRN",
      label: "Madinah Hotel ↔ Madinah Haramain Train Station",
      originCity: "Madinah",
      destinationCity: "Madinah",
      originType: "hotel" as const,
      destinationType: "hotel" as const,
      supportsTrain: false,
      isSharedBusEligible: false,
      sharedBusRateSarPerPax: 15,
      terminalParkingFeeSar: 0,
      approxDistanceKm: 10,
      approxDurationMinutes: 20,
      sortOrder: 12,
    },
  ]

  for (const s of sectorsData) {
    await db
      .insert(schema.transportSectors)
      .values(s)
      .onConflictDoUpdate({
        target: schema.transportSectors.code,
        set: {
          label: s.label,
          supportsTrain: s.supportsTrain,
          approxDistanceKm: s.approxDistanceKm,
          approxDurationMinutes: s.approxDurationMinutes,
          sharedBusRateSarPerPax: s.sharedBusRateSarPerPax,
          isSharedBusEligible: s.isSharedBusEligible,
          terminalParkingFeeSar: s.terminalParkingFeeSar,
        },
      })
  }
  console.log("   ✅ 12 locked transport sectors seeded.")

  // ==========================================
  // 8b. TRANSPORT RATES 2D MATRIX (SECTOR × VEHICLE)
  // ==========================================
  console.log("📊 Seeding 2D Sector × Vehicle transport rate matrix...")
  const allSectors = await db.query.transportSectors.findMany()
  const allVehicles = await db.query.vehicles.findMany()

  const sectorByCode = new Map(allSectors.map((s) => [s.code, s]))
  const vehicleMap = new Map(allVehicles.map((v) => [v.name, v.id]))

  // Real world rate sheets from Basma Emaar, Zain Travel 2026, and Zahoor Tours 1448
  const matrixDefs: Array<{
    sectorCode: string
    rates: Record<string, number>
  }> = [
    {
      sectorCode: "JED_MAK",
      rates: {
        "Toyota Camry": 230,
        "Ford Taurus": 230,
        "Hyundai Sonata": 230,
        "Hyundai Staria": 280,
        "Hyundai Starex": 280,
        "Toyota HiAce": 350,
        "GMC Yukon XL": 400,
        "Chevrolet Suburban": 400,
        "Toyota Coaster": 550,
        "Bus Service (Full-size Coach Bus)": 850,
        "Haramain High-Speed Train": 75,
      },
    },
    {
      sectorCode: "MAK_MED",
      rates: {
        "Toyota Camry": 450,
        "Ford Taurus": 450,
        "Hyundai Sonata": 450,
        "Hyundai Staria": 550,
        "Hyundai Starex": 550,
        "Toyota HiAce": 620,
        "GMC Yukon XL": 700,
        "Chevrolet Suburban": 700,
        "Toyota Coaster": 850,
        "Bus Service (Full-size Coach Bus)": 1150,
        "Haramain High-Speed Train": 175,
      },
    },
    {
      sectorCode: "MED_MAK",
      rates: {
        "Toyota Camry": 450,
        "Ford Taurus": 450,
        "Hyundai Sonata": 450,
        "Hyundai Staria": 550,
        "Hyundai Starex": 550,
        "Toyota HiAce": 620,
        "GMC Yukon XL": 700,
        "Chevrolet Suburban": 700,
        "Toyota Coaster": 850,
        "Bus Service (Full-size Coach Bus)": 1150,
        "Haramain High-Speed Train": 175,
      },
    },
    {
      sectorCode: "MAK_JED",
      rates: {
        "Toyota Camry": 200,
        "Ford Taurus": 200,
        "Hyundai Sonata": 200,
        "Hyundai Staria": 220,
        "Hyundai Starex": 220,
        "Toyota HiAce": 320,
        "GMC Yukon XL": 330,
        "Chevrolet Suburban": 330,
        "Toyota Coaster": 500,
        "Bus Service (Full-size Coach Bus)": 750,
        "Haramain High-Speed Train": 75,
      },
    },
    {
      sectorCode: "MED_AIR",
      rates: {
        "Toyota Camry": 150,
        "Ford Taurus": 150,
        "Hyundai Sonata": 150,
        "Hyundai Staria": 200,
        "Hyundai Starex": 200,
        "Toyota HiAce": 270,
        "GMC Yukon XL": 300,
        "Chevrolet Suburban": 300,
        "Toyota Coaster": 400,
        "Bus Service (Full-size Coach Bus)": 650,
        "Haramain High-Speed Train": 50,
      },
    },
    {
      sectorCode: "AIR_MED",
      rates: {
        "Toyota Camry": 150,
        "Ford Taurus": 150,
        "Hyundai Sonata": 150,
        "Hyundai Staria": 200,
        "Hyundai Starex": 200,
        "Toyota HiAce": 270,
        "GMC Yukon XL": 300,
        "Chevrolet Suburban": 300,
        "Toyota Coaster": 400,
        "Bus Service (Full-size Coach Bus)": 650,
        "Haramain High-Speed Train": 50,
      },
    },
    {
      sectorCode: "JED_MED",
      rates: {
        "Toyota Camry": 500,
        "Ford Taurus": 500,
        "Hyundai Sonata": 500,
        "Hyundai Staria": 600,
        "Hyundai Starex": 600,
        "Toyota HiAce": 700,
        "GMC Yukon XL": 800,
        "Chevrolet Suburban": 800,
        "Toyota Coaster": 1000,
        "Bus Service (Full-size Coach Bus)": 1300,
        "Haramain High-Speed Train": 225,
      },
    },
    {
      sectorCode: "MED_JED",
      rates: {
        "Toyota Camry": 500,
        "Ford Taurus": 500,
        "Hyundai Sonata": 500,
        "Hyundai Staria": 600,
        "Hyundai Starex": 600,
        "Toyota HiAce": 700,
        "GMC Yukon XL": 800,
        "Chevrolet Suburban": 800,
        "Toyota Coaster": 1000,
        "Bus Service (Full-size Coach Bus)": 1300,
        "Haramain High-Speed Train": 225,
      },
    },
    {
      sectorCode: "MAK_BADR_MED",
      rates: {
        "Toyota Camry": 600,
        "Ford Taurus": 600,
        "Hyundai Sonata": 600,
        "Hyundai Staria": 750,
        "Hyundai Starex": 750,
        "Toyota HiAce": 900,
        "GMC Yukon XL": 1000,
        "Chevrolet Suburban": 1000,
        "Toyota Coaster": 1150,
        "Bus Service (Full-size Coach Bus)": 1500,
      },
    },
    {
      sectorCode: "MAK_TAIF_MAK",
      rates: {
        "Toyota Camry": 400,
        "Ford Taurus": 400,
        "Hyundai Sonata": 400,
        "Hyundai Staria": 550,
        "Hyundai Starex": 550,
        "Toyota HiAce": 650,
        "GMC Yukon XL": 750,
        "Chevrolet Suburban": 750,
        "Toyota Coaster": 850,
        "Bus Service (Full-size Coach Bus)": 1200,
      },
    },
    {
      sectorCode: "MAK_TRN",
      rates: {
        "Toyota Camry": 100,
        "Ford Taurus": 100,
        "Hyundai Sonata": 100,
        "Hyundai Staria": 150,
        "Hyundai Starex": 150,
        "Toyota HiAce": 200,
        "GMC Yukon XL": 250,
        "Chevrolet Suburban": 250,
        "Toyota Coaster": 350,
        "Bus Service (Full-size Coach Bus)": 500,
      },
    },
    {
      sectorCode: "MED_TRN",
      rates: {
        "Toyota Camry": 100,
        "Ford Taurus": 100,
        "Hyundai Sonata": 100,
        "Hyundai Staria": 150,
        "Hyundai Starex": 150,
        "Toyota HiAce": 200,
        "GMC Yukon XL": 250,
        "Chevrolet Suburban": 250,
        "Toyota Coaster": 350,
        "Bus Service (Full-size Coach Bus)": 500,
      },
    },
  ]

  let rateMatrixCount = 0
  for (const def of matrixDefs) {
    const sector = sectorByCode.get(def.sectorCode)
    if (!sector) continue

    for (const [vehicleName, rateSar] of Object.entries(def.rates)) {
      const vehicleId = vehicleMap.get(vehicleName)
      if (!vehicleId || rateSar <= 0) continue

      const vendorRateRef = `direct:${sector.code}:${vehicleId}`
      const existingCard = await db.query.transportRateCards.findFirst({
        where: and(
          eq(schema.transportRateCards.supplierId, directAdhocSupplierId),
          eq(schema.transportRateCards.vendorRateRef, vendorRateRef),
          eq(schema.transportRateCards.vehicleId, vehicleId),
          eq(schema.transportRateCards.bookingMode, "private_vehicle"),
          eq(schema.transportRateCards.dateScope, "unbounded_base")
        ),
        columns: { id: true },
      })

      if (existingCard) {
        if (resetOperationalData) {
          await db
            .update(schema.transportRateCards)
            .set({
              sectorId: sector.id,
              routeCode: sector.code,
              routeLabel: sector.label,
              originCity: sector.originCity,
              destinationCity: sector.destinationCity,
              currency: "SAR",
              vendorPayableAmount: rateSar,
              vendorRoePkrPerSar: 75,
              hygieneStatus: "active",
              quarantineReason: null,
              updatedAt: new Date(),
            })
            .where(eq(schema.transportRateCards.id, existingCard.id))
        }
      } else {
        await db
          .insert(schema.transportRateCards)
          .values({
            supplierId: directAdhocSupplierId,
            vendorRateRef,
            sectorId: sector.id,
            serviceKind: "point_to_point",
            routeCode: sector.code,
            routeLabel: sector.label,
            originCity: sector.originCity,
            destinationCity: sector.destinationCity,
            isDirected: true,
            vehicleId,
            bookingMode: "private_vehicle",
            currency: "SAR",
            vendorPayableAmount: rateSar,
            vendorRoePkrPerSar: 75,
            dateScope: "unbounded_base",
            validFrom: null,
            validUntil: null,
            isPeakOverride: false,
            hygieneStatus: "active",
          })
          .onConflictDoNothing()
      }
      rateMatrixCount++
    }
  }
  console.log(
    `   ✅ ${rateMatrixCount} D-10 transport rate cards seeded across 12 sectors and 11 vehicle models.`
  )

  // ==========================================
  // 9. SACRED ZIYARAT SITES
  // ==========================================
  console.log("🕋 Seeding sacred ziyarat places...")
  const ziyaratData = [
    // Makkah Sites
    {
      city: "makkah" as const,
      name: "Jabal al-Nour & Cave of Hira",
      arabicName: "جبل النور وغار حراء",
      description:
        "The Mountain of Light northeast of Masjid al-Haram where the first divine revelation of Surah Al-Alaq descended upon Prophet Muhammad (PBUH). Guided early-morning visits include lower base orientation and scholar commentary.",
      imageUrl: ZIYARAT_MEDIA_PATHS.jabalAlNour,
      sortOrder: 1,
    },
    {
      city: "makkah" as const,
      name: "Jabal Thawr & Cave of Thawr",
      arabicName: "جبل ثور وغار ثور",
      description:
        "The rugged southern mountain sanctuary where the Prophet (PBUH) and Abu Bakr As-Siddiq (RA) sheltered for three nights during the sacred Hijrah from Makkah to Madinah.",
      imageUrl: ZIYARAT_MEDIA_PATHS.jabalThawr,
      sortOrder: 2,
    },
    {
      city: "makkah" as const,
      name: "Sacred Sites of Hajj: Mina, Muzdalifah & Arafat",
      arabicName: "المشاعر المقدسة: منى ومزدلفة وعرفات",
      description:
        "Panoramic scholar-led circuit through the Mashair plains of Hajj, viewing the Mina tent valley, Muzdalifah open sanctuary, Masjid Namirah, and Jabal al-Rahmah on the Plain of Arafat.",
      imageUrl: ZIYARAT_MEDIA_PATHS.mashairArafat,
      sortOrder: 3,
    },
    {
      city: "makkah" as const,
      name: "Jannat al-Mu'alla Cemetery",
      arabicName: "مقبرة المعلاة",
      description:
        "The historic burial ground north of Masjid al-Haram holding the resting place of Umm al-Mu'minin Sayyidah Khadijah al-Kubra (RA) and early companions.",
      imageUrl: ZIYARAT_MEDIA_PATHS.jannatAlMualla,
      sortOrder: 4,
    },
    {
      city: "makkah" as const,
      name: "Masjid al-Jinn & Masjid ash-Shajarah",
      arabicName: "مسجد الجن ومسجد الشجرة",
      description:
        "Historic mosques along the northern Haram corridor commemorating the pledge of the Jinn upon hearing the Holy Quran and the miracle of the obedient tree.",
      imageUrl: ZIYARAT_MEDIA_PATHS.masjidAlJinn,
      sortOrder: 5,
    },

    // Madinah Sites
    {
      city: "madinah" as const,
      name: "Masjid Quba",
      arabicName: "مسجد قباء",
      description:
        "The first mosque founded upon piety in Islamic history; departing one's Madinah hotel in wudu and praying two rak'ats nafl at Masjid Quba carries the reward of an accepted Umrah.",
      imageUrl: ZIYARAT_MEDIA_PATHS.masjidQuba,
      sortOrder: 6,
    },
    {
      city: "madinah" as const,
      name: "Mount Uhud & Martyrs Cemetery",
      arabicName: "جبل أحد ومقبرة الشهداء",
      description:
        "The beloved mountain ridge north of Madinah, visiting Jabal al-Rumat (Archers' Hill) and paying salam at the enclosure of Sayyid ash-Shuhada Hamza ibn Abdul-Muttalib (RA) and the seventy martyrs of Uhud.",
      imageUrl: ZIYARAT_MEDIA_PATHS.mountUhud,
      sortOrder: 7,
    },
    {
      city: "madinah" as const,
      name: "Masjid al-Qiblatayn",
      arabicName: "مسجد القبلتين",
      description:
        "The Mosque of the Two Qiblahs in northwestern Madinah where divine revelation commanded the prayer direction to shift toward the Holy Kaaba in Makkah.",
      imageUrl: ZIYARAT_MEDIA_PATHS.masjidQiblatayn,
      sortOrder: 8,
    },
    {
      city: "madinah" as const,
      name: "The Seven Mosques & Battle of the Trench (Khandaq)",
      arabicName: "المساجد السبعة وموقع غزوة الخندق",
      description:
        "Historic pavilion mosques along the western Sela' foothills marking the defensive trench dug by the Prophet (PBUH) and Sahabah during the Battle of Ahzab.",
      imageUrl: ZIYARAT_MEDIA_PATHS.sevenMosquesKhandaq,
      sortOrder: 9,
    },
    {
      city: "madinah" as const,
      name: "Jannat al-Baqi Cemetery",
      arabicName: "مقبرة بقيع الغرقد",
      description:
        "Located immediately east of Masjid an-Nabawi's courtyard, the blessed resting ground of Ahl al-Bayt, the Mothers of the Believers, Uthman ibn Affan (RA), and ten thousand noble Sahabah.",
      imageUrl: ZIYARAT_MEDIA_PATHS.jannatAlBaqi,
      sortOrder: 10,
    },
    {
      city: "madinah" as const,
      name: "Bir Uthman (Well of Uthman RA)",
      arabicName: "بئر عثمان بن عفان رضي الله عنه",
      description:
        "The historic Bir Rumah freshwater well and palm grove endowed by Uthman ibn Affan (RA) as an enduring charitable waqf for the people and pilgrims of Madinah.",
      imageUrl: ZIYARAT_MEDIA_PATHS.birUthman,
      sortOrder: 11,
    },
    {
      city: "madinah" as const,
      name: "Dates Market of Madinah (Souq at-Tumoor)",
      arabicName: "سوق تمور المدينة",
      description:
        "Madinah's central harvest souq south of the Haram, offering authentic graded Ajwa al-Aliyah, Safawi, Mabroom, and Amber dates directly from local orchards.",
      imageUrl: ZIYARAT_MEDIA_PATHS.madinahDatesMarket,
      sortOrder: 12,
    },
  ]

  for (const z of ziyaratData) {
    const existing = await db.query.ziyaratPlaces.findFirst({
      where: eq(schema.ziyaratPlaces.name, z.name),
    })
    if (!existing) {
      await db.insert(schema.ziyaratPlaces).values(z)
    } else {
      await db
        .update(schema.ziyaratPlaces)
        .set({
          city: z.city,
          arabicName: z.arabicName,
          description: z.description,
          imageUrl: z.imageUrl,
          sortOrder: z.sortOrder,
        })
        .where(eq(schema.ziyaratPlaces.id, existing.id))
    }
  }
  console.log("   ✅ 12 sacred ziyarat sites seeded with Arabic names.")

  // ==========================================
  // 10. GROUP PACKAGES & DEPARTURE BATCHES
  // ==========================================
  console.log("📦 Seeding group packages & departures...")
  const fairmont = await db.query.hotels.findFirst({
    where: eq(schema.hotels.name, "Fairmont Makkah Clock Royal Tower"),
  })
  const biltmore = await db.query.hotels.findFirst({
    where: eq(schema.hotels.name, "The Biltmore Al Madinah"),
  })
  const hyatt = await db.query.hotels.findFirst({
    where: eq(schema.hotels.name, "Jabal Omar Hyatt Regency Makkah"),
  })
  const hilton = await db.query.hotels.findFirst({
    where: eq(schema.hotels.name, "Madinah Hilton Hotel"),
  })
  const movenpick = await db.query.hotels.findFirst({
    where: eq(
      schema.hotels.name,
      "Mövenpick Hotel & Residences Hajar Tower Makkah"
    ),
  })
  const crowne = await db.query.hotels.findFirst({
    where: eq(schema.hotels.name, "Crowne Plaza Madinah"),
  })
  const kiswah = await db.query.hotels.findFirst({
    where: eq(schema.hotels.name, "Al Kiswah Towers Hotel"),
  })
  const emaar = await db.query.hotels.findFirst({
    where: eq(schema.hotels.name, "Emaar Elite Hotel Madinah"),
  })

  const saudia = await db.query.airlines.findFirst({
    where: eq(schema.airlines.iataCode, "SV"),
  })
  const pia = await db.query.airlines.findFirst({
    where: eq(schema.airlines.iataCode, "PK"),
  })

  const isbCity = await db.query.departureCities.findFirst({
    where: eq(schema.departureCities.airportCode, "ISB"),
  })
  const lheCity = await db.query.departureCities.findFirst({
    where: eq(schema.departureCities.airportCode, "LHE"),
  })
  const khiCity = await db.query.departureCities.findFirst({
    where: eq(schema.departureCities.airportCode, "KHI"),
  })

  const giftedInclusions = [
    "Gifted Taif Ziyarat",
    "Gifted Umrah from Taif",
    "Gifted Makkah Ziyarat",
    "Gifted Madinah Ziyarat",
  ]

  // ==========================================
  // 9b. B2B SUPPLIERS & VENDOR MCP ADAPTERS (`OD-12`, `Spec 0068`)
  // ==========================================
  console.log("🤝 Seeding B2B vendors & MCP adapters from VENDOR_REGISTRY...")
  const vendorsData: Array<
    typeof schema.suppliers.$inferInsert & { readonly runnerKey: string }
  > = VENDOR_REGISTRY.map((entry) => ({
    runnerKey: entry.runnerKey,
    name: entry.name,
    slug: entry.slug,
    codePrefix: entry.codePrefix,
    vendorAdapter: entry.adapter,
    supplierTier: entry.supplierTier,
    priorityRank: entry.priorityRank,
    defaultPriceBasis: entry.defaultPriceBasis,
    supportsCommissionDeduction: entry.supportsCommissionDeduction,
    seatFulfillmentMode: entry.seatFulfillmentMode,
    bankSettlementReady: entry.bankSettlementReady,
    holdPolicySummary: entry.holdPolicySummary,
    requiresPortal2fa: entry.requiresPortal2fa,
    autoPublishPackages: entry.defaultAutoPublishPackages,
    autoPublishTickets: entry.defaultAutoPublishTickets,
    autoPublishNewItems:
      entry.defaultAutoPublishPackages && entry.defaultAutoPublishTickets,
    umrahMarkupMode: "fixed_pkr",
    umrahMarkupValue: entry.defaultUmrahMarkupPkr,
    ticketMarkupMode: "fixed_pkr",
    ticketMarkupValue: entry.defaultTicketMarkupPkr,
    commissionDeductionPkr: entry.defaultCommissionDeductionPkr,
    ticketUmrahCommissionDeductionPkr:
      entry.defaultTicketUmrahCommissionDeductionPkr,
    ticketOtherCommissionDeductionPkr:
      entry.defaultTicketOtherCommissionDeductionPkr,
    autoUpdatePublishedOnSync: true,
    notes: entry.defaultSeedIsActive
      ? `Connected via ${entry.mcpDirName} vendor feed.`
      : `Connected via ${entry.mcpDirName} vendor feed (paused until --stage-only verification).`,
    isActive: entry.defaultSeedIsActive,
  }))

  for (const { runnerKey, ...vendor } of vendorsData) {
    const existingSupplier = await db.query.suppliers.findFirst({
      where: or(
        eq(schema.suppliers.vendorAdapter, vendor.vendorAdapter!),
        eq(schema.suppliers.slug, vendor.slug),
        eq(schema.suppliers.slug, runnerKey)
      ),
      columns: { id: true, slug: true },
    })

    if (!existingSupplier) {
      await db
        .insert(schema.suppliers)
        .values(vendor)
        .onConflictDoNothing()
      continue
    }

    if (resetOperationalData) {
      await db
        .update(schema.suppliers)
        .set({
          name: vendor.name,
          codePrefix: vendor.codePrefix,
          vendorAdapter: vendor.vendorAdapter,
          supplierTier: vendor.supplierTier,
          priorityRank: vendor.priorityRank,
          defaultPriceBasis: vendor.defaultPriceBasis,
          supportsCommissionDeduction: vendor.supportsCommissionDeduction,
          seatFulfillmentMode: vendor.seatFulfillmentMode,
          bankSettlementReady: vendor.bankSettlementReady,
          holdPolicySummary: vendor.holdPolicySummary,
          requiresPortal2fa: vendor.requiresPortal2fa,
          autoPublishPackages: vendor.autoPublishPackages,
          autoPublishTickets: vendor.autoPublishTickets,
          autoPublishNewItems: vendor.autoPublishNewItems,
          umrahMarkupMode: vendor.umrahMarkupMode,
          umrahMarkupValue: vendor.umrahMarkupValue,
          ticketMarkupMode: vendor.ticketMarkupMode,
          ticketMarkupValue: vendor.ticketMarkupValue,
          commissionDeductionPkr: vendor.commissionDeductionPkr,
          ticketUmrahCommissionDeductionPkr:
            vendor.ticketUmrahCommissionDeductionPkr,
          ticketOtherCommissionDeductionPkr:
            vendor.ticketOtherCommissionDeductionPkr,
          autoUpdatePublishedOnSync: vendor.autoUpdatePublishedOnSync,
          isActive: vendor.isActive,
          updatedAt: new Date(),
        })
        .where(eq(schema.suppliers.id, existingSupplier.id))
    }
  }
  console.log(
    `   ✅ ${VENDOR_REGISTRY.length} MCP suppliers hydrated from VENDOR_REGISTRY (paused: travelnetwork_mcp, rahimia_mcp, skypass_mcp, kpt_mcp).`
  )

  const rahimiaSupplier = await db.query.suppliers.findFirst({
    where: eq(schema.suppliers.vendorAdapter, "rahimia_mcp"),
    columns: { id: true },
  })
  if (rahimiaSupplier) {
    let rahimiaAliasesEnsured = 0
    for (const entry of RAHIMIA_HOTEL_OID_SEEDS) {
      const existingByRef = await db.query.hotelAliases.findFirst({
        where: and(
          eq(schema.hotelAliases.supplierId, rahimiaSupplier.id),
          eq(schema.hotelAliases.city, entry.city),
          eq(schema.hotelAliases.vendorHotelRef, entry.vendorHotelRef)
        ),
        columns: { id: true },
      })
      if (existingByRef) {
        rahimiaAliasesEnsured += 1
        continue
      }

      const canonicalFromAlias = canonicalizeHotelName(
        entry.city,
        entry.aliasName
      )
      const canonicalFromName = canonicalizeHotelName(
        entry.city,
        entry.canonicalHotelName
      )
      const canonicalKey =
        canonicalFromAlias.canonicalKey || canonicalFromName.canonicalKey
      const normalizedAlias = (
        canonicalFromAlias.normalizedAlias ||
        entry.aliasName.trim().toLowerCase()
      ).slice(0, 160)

      if (!canonicalKey || !normalizedAlias) {
        continue
      }

      const existingHotel = await db.query.hotels.findFirst({
        where: and(
          eq(schema.hotels.city, entry.city),
          eq(schema.hotels.canonicalKey, canonicalKey)
        ),
        columns: { id: true },
      })

      let resolvedHotelId: string | null = existingHotel?.id ?? null

      if (!resolvedHotelId) {
        const distanceLabel =
          entry.distanceMeters !== null
            ? `${entry.distanceMeters}m ${entry.accessType === "shuttle" ? "(Shuttle)" : "Walk"}`
            : entry.accessType === "shuttle"
              ? "Shuttle Service (Distance TBD)"
              : "Distance Pending Verification"

        const [insertedHotel] = await db
          .insert(schema.hotels)
          .values({
            name: entry.canonicalHotelName,
            city: entry.city,
            canonicalKey,
            starRating: entry.starRating,
            distanceMeters: entry.distanceMeters,
            distanceLabel,
            accessType: entry.accessType,
            imageUrl: "",
            galleryUrls: [],
            googleMapsUrl: buildFallbackGoogleMapsUrl(
              entry.canonicalHotelName,
              entry.city
            ),
            isVerified: false,
            isFeatured: false,
            isActive: true,
          })
          .onConflictDoNothing()
          .returning({ id: schema.hotels.id })
        resolvedHotelId = insertedHotel?.id ?? null

        if (!resolvedHotelId) {
          const afterConflict = await db.query.hotels.findFirst({
            where: and(
              eq(schema.hotels.city, entry.city),
              eq(schema.hotels.canonicalKey, canonicalKey)
            ),
            columns: { id: true },
          })
          resolvedHotelId = afterConflict?.id ?? null
        }
      }

      if (!resolvedHotelId) {
        continue
      }

      const existingBySupplierNorm = await db.query.hotelAliases.findFirst({
        where: and(
          eq(schema.hotelAliases.supplierId, rahimiaSupplier.id),
          eq(schema.hotelAliases.city, entry.city),
          eq(schema.hotelAliases.normalizedAlias, normalizedAlias)
        ),
        columns: { id: true, vendorHotelRef: true },
      })

      if (existingBySupplierNorm) {
        if (existingBySupplierNorm.vendorHotelRef === null) {
          await db
            .update(schema.hotelAliases)
            .set({
              vendorHotelRef: entry.vendorHotelRef,
            })
            .where(eq(schema.hotelAliases.id, existingBySupplierNorm.id))
          rahimiaAliasesEnsured += 1
        } else if (
          existingBySupplierNorm.vendorHotelRef === entry.vendorHotelRef
        ) {
          rahimiaAliasesEnsured += 1
        } else {
          console.warn(
            `   ⚠️ Skipping Rahimia HotelOid alias "${entry.aliasName}" (city="${entry.city}", normalized="${normalizedAlias}", vendorHotelRef="${entry.vendorHotelRef}"): supplier already owns vendorHotelRef="${existingBySupplierNorm.vendorHotelRef}".`
          )
        }
        continue
      }

      await db
        .insert(schema.hotelAliases)
        .values({
          hotelId: resolvedHotelId,
          city: entry.city,
          aliasName: entry.aliasName,
          normalizedAlias,
          supplierId: rahimiaSupplier.id,
          vendorHotelRef: entry.vendorHotelRef,
        })
        .onConflictDoNothing()
      rahimiaAliasesEnsured += 1
    }
    console.log(
      `   ✅ ${rahimiaAliasesEnsured}/${RAHIMIA_HOTEL_OID_SEEDS.length} Rahimia HotelOid aliases ensured.`
    )
  }

  // 4 Flagship Rolling Umrah Packages across ISB, LHE & KHI -> V2 tables
  const flagshipPackages: ReadonlyArray<{
    slug: string
    title: string
    optionCodePrefix: string
    tier: "vip_5star" | "5_star" | "4_star" | "3_star" | "economy"
    durationDays: number
    makkahNights: number
    madinahNights: number
    airline: typeof saudia
    makkahHotel: typeof fairmont
    makkahHotelFallbackName: string
    makkahFallbackDist: number
    makkahStars: number
    makkahIsShuttle: boolean
    madinahHotel: typeof biltmore
    madinahHotelFallbackName: string
    madinahFallbackDist: number
    madinahStars: number
    madinahIsShuttle: boolean
    isFeatured: boolean
    prices: {
      sharing: number
      quint: number
      quad: number
      triple: number
      double: number
      cwb: number
      infant: number
      netSharing: number
      netQuint: number
      netQuad: number
      netTriple: number
      netDouble: number
      netCwb: number
      netInfant: number
    }
    batches: ReadonlyArray<{
      batchCode: string
      city: typeof isbCity
      cityCode: string
      depOffsetDays: number
      totalSeats: number
      bookedSeats: number
      status: "open" | "filling_fast"
      airlineOverride?: typeof pia
      outboundFlightNo: string
      outboundDepTime: string
      outboundArrTime: string
      returnFlightNo: string
      returnDepTime: string
      returnArrTime: string
      baggageLabel: string
      isPrimarySlug?: boolean
    }>
  }> = [
    {
      slug: "royal-ramadan-15-day-luxury-umrah",
      title: "Royal Ramadan 15-Day Luxury Umrah",
      optionCodePrefix: "ART-OPT-RAM",
      tier: "vip_5star",
      durationDays: 15,
      makkahNights: 8,
      madinahNights: 7,
      airline: saudia,
      makkahHotel: fairmont,
      makkahHotelFallbackName: "Fairmont Makkah Clock Royal Tower",
      makkahFallbackDist: 50,
      makkahStars: 5,
      makkahIsShuttle: false,
      madinahHotel: biltmore,
      madinahHotelFallbackName: "The Biltmore Al Madinah",
      madinahFallbackDist: 50,
      madinahStars: 5,
      madinahIsShuttle: false,
      isFeatured: true,
      prices: {
        sharing: 419999,
        quint: 452000,
        quad: 485000,
        triple: 545000,
        double: 635000,
        cwb: 195000,
        infant: 65000,
        netSharing: 395000,
        netQuint: 425000,
        netQuad: 455000,
        netTriple: 512000,
        netDouble: 595000,
        netCwb: 180000,
        netInfant: 58000,
      },
      batches: [
        {
          batchCode: "ART-RAM-ISB-01",
          city: isbCity,
          cityCode: "ISB",
          depOffsetDays: 35,
          totalSeats: 30,
          bookedSeats: 24,
          status: "filling_fast",
          outboundFlightNo: "SV-739",
          outboundDepTime: "03:15",
          outboundArrTime: "06:20",
          returnFlightNo: "SV-738",
          returnDepTime: "18:30",
          returnArrTime: "01:10",
          baggageLabel: "23-KG Outbound / 46-KG Return",
          isPrimarySlug: true,
        },
        {
          batchCode: "ART-RAM-LHE-01",
          city: lheCity,
          cityCode: "LHE",
          depOffsetDays: 45,
          totalSeats: 35,
          bookedSeats: 12,
          status: "open",
          outboundFlightNo: "SV-737",
          outboundDepTime: "04:00",
          outboundArrTime: "07:20",
          returnFlightNo: "SV-734",
          returnDepTime: "16:00",
          returnArrTime: "22:45",
          baggageLabel: "23-KG Outbound / 46-KG Return",
        },
        {
          batchCode: "ART-RAM-KHI-01",
          city: khiCity,
          cityCode: "KHI",
          depOffsetDays: 75,
          totalSeats: 30,
          bookedSeats: 10,
          status: "open",
          outboundFlightNo: "SV-705",
          outboundDepTime: "05:30",
          outboundArrTime: "08:15",
          returnFlightNo: "SV-704",
          returnDepTime: "19:30",
          returnArrTime: "01:55",
          baggageLabel: "23-KG Outbound / 46-KG Return",
        },
      ],
    },
    {
      slug: "executive-gold-14-day-umrah",
      title: "Executive Gold 14-Day Umrah",
      optionCodePrefix: "ART-OPT-GLD",
      tier: "5_star",
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 7,
      airline: saudia,
      makkahHotel: hyatt,
      makkahHotelFallbackName: "Jabal Omar Hyatt Regency Makkah",
      makkahFallbackDist: 100,
      makkahStars: 5,
      makkahIsShuttle: false,
      madinahHotel: hilton,
      madinahHotelFallbackName: "Madinah Hilton Hotel",
      madinahFallbackDist: 100,
      madinahStars: 5,
      madinahIsShuttle: false,
      isFeatured: true,
      prices: {
        sharing: 345000,
        quint: 365000,
        quad: 385000,
        triple: 425000,
        double: 485000,
        cwb: 175000,
        infant: 65000,
        netSharing: 322000,
        netQuint: 342000,
        netQuad: 360000,
        netTriple: 398000,
        netDouble: 455000,
        netCwb: 162000,
        netInfant: 58000,
      },
      batches: [
        {
          batchCode: "ART-GLD-KHI-01",
          city: khiCity,
          cityCode: "KHI",
          depOffsetDays: 38,
          totalSeats: 40,
          bookedSeats: 15,
          status: "open",
          outboundFlightNo: "SV-701",
          outboundDepTime: "06:00",
          outboundArrTime: "08:45",
          returnFlightNo: "SV-700",
          returnDepTime: "20:00",
          returnArrTime: "02:30",
          baggageLabel: "23-KG Outbound / 46-KG Return",
          isPrimarySlug: true,
        },
        {
          batchCode: "ART-GLD-LHE-01",
          city: lheCity,
          cityCode: "LHE",
          depOffsetDays: 62,
          totalSeats: 35,
          bookedSeats: 14,
          status: "open",
          outboundFlightNo: "SV-735",
          outboundDepTime: "03:45",
          outboundArrTime: "06:55",
          returnFlightNo: "SV-734",
          returnDepTime: "17:10",
          returnArrTime: "23:50",
          baggageLabel: "23-KG Outbound / 46-KG Return",
        },
        {
          batchCode: "ART-GLD-ISB-02",
          city: isbCity,
          cityCode: "ISB",
          depOffsetDays: 95,
          totalSeats: 30,
          bookedSeats: 11,
          status: "open",
          outboundFlightNo: "SV-739",
          outboundDepTime: "03:15",
          outboundArrTime: "06:20",
          returnFlightNo: "SV-738",
          returnDepTime: "18:30",
          returnArrTime: "01:10",
          baggageLabel: "23-KG Outbound / 46-KG Return",
        },
      ],
    },
    {
      slug: "classic-silver-14-day-family-umrah",
      title: "Classic Silver 14-Day Family Umrah",
      optionCodePrefix: "ART-OPT-SLV",
      tier: "4_star",
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 7,
      airline: pia,
      makkahHotel: movenpick,
      makkahHotelFallbackName: "Mövenpick Hotel & Residences Hajar Tower Makkah",
      makkahFallbackDist: 80,
      makkahStars: 4,
      makkahIsShuttle: false,
      madinahHotel: crowne,
      madinahHotelFallbackName: "Crowne Plaza Madinah",
      madinahFallbackDist: 200,
      madinahStars: 4,
      madinahIsShuttle: false,
      isFeatured: false,
      prices: {
        sharing: 289999,
        quint: 299999,
        quad: 310000,
        triple: 345000,
        double: 395000,
        cwb: 165000,
        infant: 65000,
        netSharing: 270000,
        netQuint: 280000,
        netQuad: 290000,
        netTriple: 322000,
        netDouble: 370000,
        netCwb: 152000,
        netInfant: 58000,
      },
      batches: [
        {
          batchCode: "ART-SLV-LHE-01",
          city: lheCity,
          cityCode: "LHE",
          depOffsetDays: 50,
          totalSeats: 40,
          bookedSeats: 16,
          status: "open",
          outboundFlightNo: "PK-759",
          outboundDepTime: "07:30",
          outboundArrTime: "11:00",
          returnFlightNo: "PK-760",
          returnDepTime: "15:00",
          returnArrTime: "21:45",
          baggageLabel: "30-KG Outbound / 40-KG + 5L Zamzam Return",
          isPrimarySlug: true,
        },
        {
          batchCode: "ART-SLV-ISB-01",
          city: isbCity,
          cityCode: "ISB",
          depOffsetDays: 82,
          totalSeats: 35,
          bookedSeats: 12,
          status: "open",
          outboundFlightNo: "PK-741",
          outboundDepTime: "08:15",
          outboundArrTime: "11:40",
          returnFlightNo: "PK-742",
          returnDepTime: "16:30",
          returnArrTime: "23:10",
          baggageLabel: "30-KG Outbound / 40-KG + 5L Zamzam Return",
        },
        {
          batchCode: "ART-SLV-KHI-01",
          city: khiCity,
          cityCode: "KHI",
          depOffsetDays: 115,
          totalSeats: 40,
          bookedSeats: 9,
          status: "open",
          outboundFlightNo: "PK-731",
          outboundDepTime: "09:00",
          outboundArrTime: "11:55",
          returnFlightNo: "PK-732",
          returnDepTime: "14:20",
          returnArrTime: "20:15",
          baggageLabel: "30-KG Outbound / 40-KG + 5L Zamzam Return",
        },
      ],
    },
    {
      slug: "economy-bronze-21-day-long-stay",
      title: "Economy Bronze 21-Day Long Stay",
      optionCodePrefix: "ART-OPT-BRZ",
      tier: "3_star",
      durationDays: 21,
      makkahNights: 11,
      madinahNights: 10,
      airline: saudia,
      makkahHotel: kiswah,
      makkahHotelFallbackName: "Al Kiswah Towers Hotel",
      makkahFallbackDist: 1500,
      makkahStars: 2,
      makkahIsShuttle: true,
      madinahHotel: emaar,
      madinahHotelFallbackName: "Emaar Elite Hotel Madinah",
      madinahFallbackDist: 450,
      madinahStars: 3,
      madinahIsShuttle: false,
      isFeatured: false,
      prices: {
        sharing: 258299,
        quint: 260000,
        quad: 262099,
        triple: 268399,
        double: 280999,
        cwb: 155000,
        infant: 65000,
        netSharing: 240000,
        netQuint: 242000,
        netQuad: 244000,
        netTriple: 250000,
        netDouble: 262000,
        netCwb: 142000,
        netInfant: 58000,
      },
      batches: [
        {
          batchCode: "ART-BRZ-LHE-21",
          city: lheCity,
          cityCode: "LHE",
          depOffsetDays: 32,
          totalSeats: 45,
          bookedSeats: 18,
          status: "open",
          outboundFlightNo: "SV-739",
          outboundDepTime: "02:40",
          outboundArrTime: "05:45",
          returnFlightNo: "SV-738",
          returnDepTime: "17:15",
          returnArrTime: "23:55",
          baggageLabel: "23-KG Outbound / 46-KG Return",
          isPrimarySlug: true,
        },
        {
          batchCode: "ART-BRZ-KHI-21",
          city: khiCity,
          cityCode: "KHI",
          depOffsetDays: 68,
          totalSeats: 45,
          bookedSeats: 14,
          status: "open",
          airlineOverride: pia,
          outboundFlightNo: "PK-731",
          outboundDepTime: "09:00",
          outboundArrTime: "11:55",
          returnFlightNo: "PK-732",
          returnDepTime: "14:20",
          returnArrTime: "20:15",
          baggageLabel: "30-KG Outbound / 40-KG Return",
        },
        {
          batchCode: "ART-BRZ-ISB-21",
          city: isbCity,
          cityCode: "ISB",
          depOffsetDays: 140,
          totalSeats: 45,
          bookedSeats: 10,
          status: "open",
          airlineOverride: pia,
          outboundFlightNo: "PK-741",
          outboundDepTime: "08:15",
          outboundArrTime: "11:40",
          returnFlightNo: "PK-742",
          returnDepTime: "18:10",
          returnArrTime: "00:50",
          baggageLabel: "30-KG Outbound / 40-KG Return",
        },
      ],
    },
  ]

  let v2FlagshipCount = 0
  for (const pkg of flagshipPackages) {
    const makkahDist =
      pkg.makkahHotel?.distanceMeters && pkg.makkahHotel.distanceMeters > 0
        ? pkg.makkahHotel.distanceMeters
        : pkg.makkahFallbackDist
    const madinahDist =
      pkg.madinahHotel?.distanceMeters && pkg.madinahHotel.distanceMeters > 0
        ? pkg.madinahHotel.distanceMeters
        : pkg.madinahFallbackDist

    for (const batch of pkg.batches) {
      if (!batch.city) continue
      const airlineRow = batch.airlineOverride ?? pkg.airline
      const depDate = addPktDaysIso(todayPktIso, batch.depOffsetDays)
      const retDate = addPktDaysIso(
        todayPktIso,
        batch.depOffsetDays + pkg.durationDays
      )
      const airlineCode = airlineRow?.iataCode ?? "SV"
      const canonicalFlightKey = `${batch.cityCode}:JED:${depDate}:${retDate}:${airlineCode}:${batch.outboundFlightNo.replace("-", "")}:${batch.returnFlightNo.replace("-", "")}:0S`
      const fgRef = `seed-fg-${batch.batchCode.toLowerCase()}`
      const fgValues: typeof schema.umrahFlightGroups.$inferInsert = {
        batchCode: batch.batchCode,
        supplierId: directAdhocSupplierId,
        vendorExternalRef: fgRef,
        upstreamSource: "direct_adhoc",
        canonicalFlightKey,
        packageMode: "with_flight",
        departureCityId: batch.city.id,
        arrivalAirportCode: "JED",
        airlineId: airlineRow?.id ?? null,
        airlineNameSnapshot: airlineRow?.name ?? "Saudia (Saudi Arabian Airlines)",
        departureDate: depDate,
        returnDate: retDate,
        durationDays: pkg.durationDays,
        outboundFlightNo: batch.outboundFlightNo,
        outboundDepTime: batch.outboundDepTime,
        outboundArrTime: batch.outboundArrTime,
        outboundArrivesNextDay: false,
        returnFlightNo: batch.returnFlightNo,
        returnDepTime: batch.returnDepTime,
        returnArrTime: batch.returnArrTime,
        returnArrivesNextDay: false,
        isDirect: true,
        stopsCount: 0,
        viaAirportCode: null,
        baggageLabel: batch.baggageLabel,
        inFlightMealIncluded: true,
        totalSeats: batch.totalSeats,
        bookedSeats: batch.bookedSeats,
        vendorAvailableSeats: batch.totalSeats - batch.bookedSeats,
        localUnconfirmedHolds: 0,
        vendorReportedSeats: batch.totalSeats - batch.bookedSeats,
        seatsPlus: false,
        status: batch.status,
        visibilityMode: "live",
        lastSyncedAt: new Date(),
      }

      let fgRow = await db.query.umrahFlightGroups.findFirst({
        where: eq(schema.umrahFlightGroups.batchCode, batch.batchCode),
        columns: { id: true },
      })
      if (!fgRow) {
        const [insertedFg] = await db
          .insert(schema.umrahFlightGroups)
          .values(fgValues)
          .onConflictDoNothing({ target: schema.umrahFlightGroups.batchCode })
          .returning({ id: schema.umrahFlightGroups.id })
        fgRow = insertedFg
      } else if (resetOperationalData) {
        await db
          .update(schema.umrahFlightGroups)
          .set({
            departureDate: depDate,
            returnDate: retDate,
            durationDays: pkg.durationDays,
            canonicalFlightKey,
            totalSeats: batch.totalSeats,
            bookedSeats: batch.bookedSeats,
            vendorAvailableSeats: batch.totalSeats - batch.bookedSeats,
            vendorReportedSeats: batch.totalSeats - batch.bookedSeats,
            status: batch.status,
            visibilityMode: "live",
            lastSyncedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(schema.umrahFlightGroups.id, fgRow.id))
      }
      if (!fgRow) continue

      const optionSlug = batch.isPrimarySlug
        ? pkg.slug
        : `${pkg.slug}-${batch.batchCode.toLowerCase()}`
      const optionCode = `${pkg.optionCodePrefix}-${batch.cityCode}`.slice(
        0,
        64
      )
      const optRef = `seed-opt-${batch.batchCode.toLowerCase()}`
      const optValues: typeof schema.umrahPackageOptions.$inferInsert = {
        flightGroupId: fgRow.id,
        slug: optionSlug,
        optionCode,
        title: `${pkg.title} (${batch.cityCode} → JED)`,
        tier: pkg.tier,
        supplierId: directAdhocSupplierId,
        vendorExternalRef: optRef,
        rawOptionRef: batch.batchCode,
        upstreamSource: "direct_adhoc",
        priceBasis: "b2b_net",
        commissionDeductionPkr: 0,
        totalMakkahNights: pkg.makkahNights,
        totalMadinahNights: pkg.madinahNights,
        hotelMealPlan: "room_only",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        giftedInclusions,
        isLeadOption: true,
        isFeatured: pkg.isFeatured,
        isPublished: true,
        visibilityMode: "live",
        seoIndexable: true,
        netSharingPkr: pkg.prices.netSharing,
        netQuintPkr: pkg.prices.netQuint,
        netQuadPkr: pkg.prices.netQuad,
        netTriplePkr: pkg.prices.netTriple,
        netDoublePkr: pkg.prices.netDouble,
        netCwbPkr: pkg.prices.netCwb,
        netInfantPkr: pkg.prices.netInfant,
        sharingPkr: pkg.prices.sharing,
        quintPkr: pkg.prices.quint,
        quadPkr: pkg.prices.quad,
        triplePkr: pkg.prices.triple,
        doublePkr: pkg.prices.double,
        cwbPkr: pkg.prices.cwb,
        infantPkr: pkg.prices.infant,
        leadPricePkr: pkg.prices.sharing,
        lastSyncedAt: new Date(),
      }

      let optRow = await db.query.umrahPackageOptions.findFirst({
        where: eq(schema.umrahPackageOptions.slug, optionSlug),
        columns: { id: true },
      })
      if (!optRow) {
        const [insertedOpt] = await db
          .insert(schema.umrahPackageOptions)
          .values(optValues)
          .onConflictDoNothing({ target: schema.umrahPackageOptions.slug })
          .returning({ id: schema.umrahPackageOptions.id })
        optRow = insertedOpt
      } else if (resetOperationalData) {
        await db
          .update(schema.umrahPackageOptions)
          .set({
            flightGroupId: fgRow.id,
            title: optValues.title,
            tier: optValues.tier,
            isFeatured: pkg.isFeatured,
            isPublished: true,
            visibilityMode: "live",
            seoIndexable: true,
            netSharingPkr: pkg.prices.netSharing,
            netQuintPkr: pkg.prices.netQuint,
            netQuadPkr: pkg.prices.netQuad,
            netTriplePkr: pkg.prices.netTriple,
            netDoublePkr: pkg.prices.netDouble,
            netCwbPkr: pkg.prices.netCwb,
            netInfantPkr: pkg.prices.netInfant,
            sharingPkr: pkg.prices.sharing,
            quintPkr: pkg.prices.quint,
            quadPkr: pkg.prices.quad,
            triplePkr: pkg.prices.triple,
            doublePkr: pkg.prices.double,
            cwbPkr: pkg.prices.cwb,
            infantPkr: pkg.prices.infant,
            leadPricePkr: pkg.prices.sharing,
            lastSyncedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(schema.umrahPackageOptions.id, optRow.id))
      }
      if (!optRow) continue

      const midDate = addPktDaysIso(depDate, pkg.makkahNights)
      const stayLegs: Array<typeof schema.umrahPackageStayLegs.$inferInsert> = [
        {
          packageOptionId: optRow.id,
          legOrder: 1,
          city: "makkah",
          hotelId: pkg.makkahHotel?.id ?? null,
          hotelNameSnapshot:
            pkg.makkahHotel?.name ?? pkg.makkahHotelFallbackName,
          starsSnapshot: pkg.makkahHotel?.starRating ?? pkg.makkahStars,
          distanceMetersSnapshot: makkahDist,
          isShuttle: pkg.makkahIsShuttle,
          propertyGuarantee: "exact",
          nights: pkg.makkahNights,
          checkInDate: depDate,
          checkOutDate: midDate,
        },
        {
          packageOptionId: optRow.id,
          legOrder: 2,
          city: "madinah",
          hotelId: pkg.madinahHotel?.id ?? null,
          hotelNameSnapshot:
            pkg.madinahHotel?.name ?? pkg.madinahHotelFallbackName,
          starsSnapshot: pkg.madinahHotel?.starRating ?? pkg.madinahStars,
          distanceMetersSnapshot: madinahDist,
          isShuttle: pkg.madinahIsShuttle,
          propertyGuarantee: "exact",
          nights: pkg.madinahNights,
          checkInDate: midDate,
          checkOutDate: retDate,
        },
      ]

      for (const leg of stayLegs) {
        await db
          .insert(schema.umrahPackageStayLegs)
          .values(leg)
          .onConflictDoUpdate({
            target: [
              schema.umrahPackageStayLegs.packageOptionId,
              schema.umrahPackageStayLegs.legOrder,
            ],
            set: {
              city: leg.city,
              hotelId: leg.hotelId,
              hotelNameSnapshot: leg.hotelNameSnapshot,
              starsSnapshot: leg.starsSnapshot,
              distanceMetersSnapshot: leg.distanceMetersSnapshot,
              isShuttle: leg.isShuttle,
              propertyGuarantee: leg.propertyGuarantee,
              nights: leg.nights,
              checkInDate: leg.checkInDate,
              checkOutDate: leg.checkOutDate,
            },
          })
      }
      v2FlagshipCount++
    }
  }
  console.log(
    `   ✅ 4 flagship Umrah packages (${v2FlagshipCount} rolling V2 flight groups/options across LHE, KHI & ISB) seeded.`
  )

  // ==========================================
  // 10b. STANDALONE GROUP TICKETS (`Spec 0032`)
  // ==========================================
  console.log("🎫 Seeding standalone group tickets...")
  const airblue = await db.query.airlines.findFirst({
    where: eq(schema.airlines.iataCode, "PA"),
  })

  const groupTicketsData: Array<typeof schema.groupTickets.$inferInsert> = [
    {
      slug: "lahore-jeddah-saudia-14d-umrah-group-ticket",
      ticketCode: "ART-TKT-LHE-JED-01",
      category: "umrah",
      isRoundTrip: true,
      departureCityId: lheCity?.id ?? null,
      originCode: "LHE",
      destinationCode: "JED",
      sector: "LHE-JED / MED-LHE",
      airlineId: saudia?.id ?? null,
      airlineNameSnapshot: saudia?.name ?? "Saudia (Saudi Arabian Airlines)",
      outboundFlightNumber: "SV-739",
      outboundDate: addPktDaysIso(todayPktIso, 28),
      outboundTime: "04:10",
      returnFlightNumber: "SV-738",
      returnDate: addPktDaysIso(todayPktIso, 42),
      returnTime: "18:20",
      baggageAllowance: "23 KG x 2 + 5L Zamzam",
      mealIncluded: true,
      totalSeats: 40,
      bookedSeats: 8,
      status: "open",
      adultPricePkr: 158000,
      childPricePkr: 132000,
      infantPricePkr: 38000,
      isFeatured: true,
      isActive: true,
      sortOrder: 1,
    },
    {
      slug: "karachi-madinah-pia-one-way-ksa-ticket",
      ticketCode: "ART-TKT-KHI-MED-01",
      category: "ksa_one_way",
      isRoundTrip: false,
      departureCityId: khiCity?.id ?? null,
      originCode: "KHI",
      destinationCode: "MED",
      sector: "KHI-MED",
      airlineId: pia?.id ?? null,
      airlineNameSnapshot: pia?.name ?? "Pakistan International Airlines (PIA)",
      outboundFlightNumber: "PK-743",
      outboundDate: addPktDaysIso(todayPktIso, 21),
      outboundTime: "07:45",
      returnFlightNumber: null,
      returnDate: null,
      returnTime: null,
      baggageAllowance: "30 KG + 7 KG Hand Carry",
      mealIncluded: true,
      totalSeats: 30,
      bookedSeats: 5,
      status: "open",
      adultPricePkr: 94000,
      childPricePkr: 78000,
      infantPricePkr: 24000,
      isFeatured: false,
      isActive: true,
      sortOrder: 2,
    },
    {
      slug: "lahore-dubai-airblue-one-way-uae-ticket",
      ticketCode: "ART-TKT-LHE-DXB-01",
      category: "uae_one_way",
      isRoundTrip: false,
      departureCityId: lheCity?.id ?? null,
      originCode: "LHE",
      destinationCode: "DXB",
      sector: "LHE-DXB",
      airlineId: airblue?.id ?? null,
      airlineNameSnapshot: airblue?.name ?? "Airblue",
      outboundFlightNumber: "PA-410",
      outboundDate: addPktDaysIso(todayPktIso, 18),
      outboundTime: "10:15",
      returnFlightNumber: null,
      returnDate: null,
      returnTime: null,
      baggageAllowance: "30 KG Checked + 7 KG Cabin",
      mealIncluded: false,
      totalSeats: 32,
      bookedSeats: 6,
      status: "open",
      adultPricePkr: 64500,
      childPricePkr: 54500,
      infantPricePkr: 16500,
      isFeatured: false,
      isActive: true,
      sortOrder: 3,
    },
  ]

  for (const tkt of groupTicketsData) {
    const ticketInsert = db.insert(schema.groupTickets).values(tkt)
    if (resetOperationalData) {
      await ticketInsert.onConflictDoUpdate({
        target: schema.groupTickets.ticketCode,
        set: {
          slug: tkt.slug,
          category: tkt.category,
          isRoundTrip: tkt.isRoundTrip,
          departureCityId: tkt.departureCityId,
          originCode: tkt.originCode,
          destinationCode: tkt.destinationCode,
          sector: tkt.sector,
          airlineId: tkt.airlineId,
          airlineNameSnapshot: tkt.airlineNameSnapshot,
          outboundFlightNumber: tkt.outboundFlightNumber,
          outboundDate: tkt.outboundDate,
          outboundTime: tkt.outboundTime,
          returnFlightNumber: tkt.returnFlightNumber,
          returnDate: tkt.returnDate,
          returnTime: tkt.returnTime,
          baggageAllowance: tkt.baggageAllowance,
          mealIncluded: tkt.mealIncluded,
          totalSeats: tkt.totalSeats,
          bookedSeats: tkt.bookedSeats,
          status: tkt.status,
          adultPricePkr: tkt.adultPricePkr,
          childPricePkr: tkt.childPricePkr,
          infantPricePkr: tkt.infantPricePkr,
          isFeatured: tkt.isFeatured,
          isActive: tkt.isActive,
          sortOrder: tkt.sortOrder,
          updatedAt: new Date(),
        },
      })
    } else {
      await ticketInsert.onConflictDoNothing({
        target: schema.groupTickets.ticketCode,
      })
    }
  }
  console.log(
    "   ✅ 3 standalone group tickets seeded (LHE-JED, KHI-MED, LHE-DXB)."
  )

  // ==========================================
  // 11. PUBLIC CMS (HERO, TESTIMONIALS, FAQS)
  // ==========================================
  console.log("🌟 Seeding public CMS content...")

  // Hero Slides
  const heroSlidesData = [
    {
      badge: "Umrah Packages",
      title: "Umrah Packages from Pakistan",
      subtitle:
        "Compare fixed group departures from Lahore, Islamabad, and Karachi with confirmed flights, Makkah and Madinah hotels, and clear PKR fares.",
      imageUrl: "/brand/haramain-banner-bg.webp",
      primaryCtaLabel: "Plan Custom Journey",
      primaryCtaUrl: "#custom-journey",
      secondaryCtaLabel: "Explore Group Packages",
      secondaryCtaUrl: "#group-packages",
      sortOrder: 1,
    },
    {
      badge: "Makkah & Madinah Hotels",
      title: "Hotels Near Masjid al-Haram & Masjid an-Nabawi",
      subtitle:
        "Check real walking distances, shuttle access, and Google Maps pins across Makkah and Madinah before you book.",
      imageUrl: "/brand/madinah-nabawi.webp",
      primaryCtaLabel: "View Madinah Hotels",
      primaryCtaUrl: "#custom-journey",
      secondaryCtaLabel: "Browse Packages",
      secondaryCtaUrl: "#group-packages",
      sortOrder: 2,
    },
    {
      badge: "Flights, Visas & Hajj 2027",
      title: "Group Flights, Umrah Visas & Hajj 2027",
      subtitle:
        "Book Saudi and Gulf group seats, check 30-day or 90-day Umrah e-visa fees in PKR, or plan a custom trip with our Lahore desk.",
      imageUrl: "/brand/makkah-haram.webp",
      primaryCtaLabel: "Request Hajj Consultation",
      primaryCtaUrl: "#hajj-inquiry",
      secondaryCtaLabel: "WhatsApp Hajj 2027 Team",
      secondaryCtaUrl: "https://wa.me/923274029701",
      sortOrder: 3,
    },
  ]

  for (const s of heroSlidesData) {
    const existing = await db.query.heroSlides.findFirst({
      where: eq(schema.heroSlides.sortOrder, s.sortOrder),
    })
    if (!existing) {
      await db.insert(schema.heroSlides).values(s)
    } else {
      await db
        .update(schema.heroSlides)
        .set({
          badge: s.badge,
          title: s.title,
          subtitle: s.subtitle,
          imageUrl: s.imageUrl,
          primaryCtaUrl: s.primaryCtaUrl,
          primaryCtaLabel: s.primaryCtaLabel,
          secondaryCtaUrl: s.secondaryCtaUrl,
          secondaryCtaLabel: s.secondaryCtaLabel,
        })
        .where(eq(schema.heroSlides.id, existing.id))
    }
  }

  // FAQs (14 Dynamic-Safe Pilgrimage Q&As across all 6 categories)
  const faqsData = [
    {
      category: "visa" as const,
      question:
        "What is the difference between short-term and long-term Umrah visas?",
      answer:
        "Visas for Kingdom of Saudi Arabia stays of 30 days or fewer are categorized as short-term, while stays from 31 up to 90 days are categorized as long-term. Both tiers include mandatory Saudi healthcare and emergency medical insurance, and our Journey Planner automatically calculates the applicable visa tier from your KSA arrival and departure dates using live published PKR rates.",
      sortOrder: 1,
    },
    {
      category: "transport" as const,
      question:
        "Which airport should I select for an itinerary that begins in Makkah?",
      answer:
        "Makkah does not have a civilian airport. All itineraries starting with Makkah land at King Abdulaziz International Airport in Jeddah (JED). From Jeddah Airport, Al Ramlah provides direct ground transfer via private vehicle (approx. 75 minutes) or tickets for the Haramain High-Speed Train.",
      sortOrder: 2,
    },
    {
      category: "hotels" as const,
      question:
        "What is the difference between walking distance and shuttle hotels?",
      answer:
        "Walking hotels are situated between 0 and 750 meters from the outer courtyards of the Haramain and require no transport. Shuttle hotels are situated beyond 1,000 meters and provide continuous, 24/7 dedicated air-conditioned bus transfers to designated terminal stops near the Haram courtyards.",
      sortOrder: 3,
    },
    {
      category: "general" as const,
      question:
        "How do children and infants affect our hotel room and vehicle bookings?",
      answer:
        "Adults (12+ yrs) and children (2–11 yrs) count toward hotel beds and vehicle seats. Infants under 2 years of age require a valid passport, Saudi visa, and infant airline ticket, but occupy zero hotel beds and zero vehicle seats. When booking private rooms or vehicles, our capacity calculations count adults and children, saving you unnecessary room charges.",
      sortOrder: 4,
    },
    {
      category: "packages" as const,
      question: "Can we customize an existing group package departure date?",
      answer:
        "Group packages operate on fixed group departure batches to secure bulk wholesale airline and hotel rates. If you require custom travel dates, our 5-pillar Custom Journey Planner allows you to configure your exact dates and select identical hotels with private transfers.",
      sortOrder: 5,
    },
    {
      category: "visa" as const,
      question:
        "What documents and Saudi Visa Bio steps are required for Pakistani passport holders?",
      answer:
        "Applicants require a machine-readable passport valid for at least 6 months from travel, a CNIC or B-Form copy, a white-background digital photograph, and mobile fingerprint enrollment through the official Saudi Visa Bio smartphone app. Children under 12 and senior citizens over 80 are exempt from app biometrics under current Saudi consular rules.",
      sortOrder: 6,
    },
    {
      category: "visa" as const,
      question:
        "Can overseas Pakistanis (UK, USA, Canada, UAE) book Umrah packages and visas with Al Ramlah Travels?",
      answer:
        "Yes. Overseas diaspora families holding NICOP/POC cards or foreign passports can coordinate land-only Haramain hotel suites, private GMC Yukon or Hyundai Staria transfers, and visa processing so overseas relatives and Pakistan-departing family members check into the exact same Makkah and Madinah hotels together.",
      sortOrder: 7,
    },
    {
      category: "hotels" as const,
      question:
        "How do Quad, Triple, Double, and Sharing room allocations work in Makkah and Madinah?",
      answer:
        "Double rooms accommodate 2 beds, Triple rooms accommodate 3 beds, and Quad rooms accommodate 4 beds for private family occupancy. Sharing occupancy allocates individual beds in gender-segregated shared rooms for solo pilgrims seeking lower per-person package rates.",
      sortOrder: 8,
    },
    {
      category: "transport" as const,
      question:
        "Should our family choose the Haramain High-Speed Train or a private SUV/van between Makkah and Madinah?",
      answer:
        "The Haramain High-Speed Train connects Makkah and Madinah in roughly 2 hours 20 minutes with station-to-hotel transfers and strict per-passenger baggage dimensions. A private GMC Yukon XL, Hyundai Staria, or Toyota HiAce provides door-to-door hotel lobby pickup, flexible Miqat (Bir Ali) stops, and generous luggage capacity for families and elderly pilgrims.",
      sortOrder: 9,
    },
    {
      category: "packages" as const,
      question:
        "Why does Visa-Only show an immediate fixed PKR total while hotel and flight custom itineraries show Live Rate?",
      answer:
        "Standalone Umrah visa processing follows published regulatory PKR tiers, allowing immediate fixed pricing. Airline seats, Haramain hotel allotments, and seasonal KSA transport fluctuate daily by date and occupancy, so custom multi-service itineraries are verified by our Lahore quoting desk before issuing a binding itemized PKR proposal.",
      sortOrder: 10,
    },
    {
      category: "general" as const,
      question:
        "How are Nusuk Rawdah (Riyazul Jannah) permits arranged for Madinah stays?",
      answer:
        "Once your Umrah visa number is issued, our operations team assists every pilgrim in registering on the official Saudi Nusuk app to reserve timed men's and ladies' Rawdah ash-Sharifah prayer slots corresponding to your confirmed Madinah hotel dates.",
      sortOrder: 11,
    },
    {
      category: "hajj" as const,
      question:
        "How does Hajj 2027 pre-registration work and what do Maktab A+, A, B, and C mean?",
      answer:
        "Hajj 2027 pre-registration records your family's preferred Maktab camp zone, room occupancy, and shifting vs non-shifting hotel structure ahead of official Saudi Ministry of Hajj & Umrah and Pakistan MORA quota announcements. Maktab A+ and A offer closer Jamarat camp proximity and gypsum suite upgrades, while Maktab B and C provide structured value-focused Mina allocations with Aziziyah transit stays.",
      sortOrder: 12,
    },
    {
      category: "general" as const,
      question:
        "What wheelchair and senior-citizen assistance is available during Tawaf, Sa'i, and Ziyarat?",
      answer:
        "We prioritize zero-step courtyard hotels (such as Clock Tower and Northern/Ladies Gate Madinah properties), low-step private SUVs/vans, airline wheelchair requests at Lahore, Karachi, and Islamabad airports, and electric scooter or push-wheelchair guidance inside Masjid al-Haram.",
      sortOrder: 13,
    },
    {
      category: "general" as const,
      question:
        "Can I bring back 5-liter Zamzam water bottles on return flights to Pakistan?",
      answer:
        "Holders of valid Umrah visas departing via Jeddah (JED) or Madinah (MED) on Saudia, PIA, Airblue, and SereneAir are generally permitted one sealed 5-liter official Zamzam container per pilgrim from the airport Zamzam counter, subject to the operating carrier's conditions of carriage.",
      sortOrder: 14,
    },
  ]

  // Clean up legacy infant FAQ if present
  await db
    .delete(schema.faqs)
    .where(
      eq(
        schema.faqs.question,
        "How do infants affect our hotel room and vehicle bookings?"
      )
    )

  for (const f of faqsData) {
    const existing = await db.query.faqs.findFirst({
      where: eq(schema.faqs.question, f.question),
    })
    if (!existing) {
      await db.insert(schema.faqs).values(f)
    } else {
      await db.update(schema.faqs).set(f).where(eq(schema.faqs.id, existing.id))
    }
  }

  console.log("   ✅ Hero slides and FAQs seeded (0 fake testimonials).")

  // ==========================================
  // 12. HAJJ 2027 INDICATIVE PACKAGES (OD-09e)
  // ==========================================
  console.log("🕋 Seeding Hajj 2027 indicative packages...")
  const hajj2027Disclaimer =
    "Indicative 2027 package structure — final Maktab tariff & quota subject to Saudi Ministry of Hajj & Umrah and Pakistan MORA announcement."

  const hajjPackagesData: Array<typeof schema.hajjPackages.$inferInsert> = [
    {
      slug: "hajj-2027-maktab-a-plus-courtyard-vip",
      title: "Hajj 2027 — Maktab A+ Royal Courtyard Executive (16 Days)",
      seasonYear: 2027,
      maktabTier: "A+",
      durationDays: 16,
      makkahHotelName: "Fairmont Makkah Clock Royal Tower / Swissôtel Al Maqam",
      makkahDistanceLabel: "0–50m Direct Haram Courtyard Access",
      madinahHotelName: "The Biltmore Al Madinah / Dar Al Taqwa",
      madinahDistanceLabel: "30–50m Facing Masjid an-Nabawi Courtyard",
      aziziyahStayNotes:
        "Non-shifting courtyard stay with private VIP Maktab A+ Mina tent near Jamarat & Mashair train pass.",
      indicativeSharingPkr: 3450000,
      indicativeQuadPkr: 3650000,
      indicativeTriplePkr: 3950000,
      indicativeDoublePkr: 4450000,
      isIndicative: true,
      regulatoryDisclaimer: hajj2027Disclaimer,
      highlights: [
        "Maktab A+ Gypsum Air-Conditioned Suites Near Jamarat",
        "Non-Shifting 5-Star Haramain Courtyard Hotels",
        "Haramain High-Speed Rail & Mashair Metro Access",
        "Dedicated Resident Scholar & Medical Support",
      ],
      isFeatured: true,
      isActive: true,
      sortOrder: 1,
    },
    {
      slug: "hajj-2027-maktab-a-executive-shifting",
      title: "Hajj 2027 — Maktab A Executive Gold Shifting (21 Days)",
      seasonYear: 2027,
      maktabTier: "A",
      durationDays: 21,
      makkahHotelName: "Jabal Omar Hyatt Regency / Mövenpick Hajar Tower",
      makkahDistanceLabel: "80–100m Walk to Haram Courtyard",
      madinahHotelName: "Madinah Hilton / Crowne Plaza Madinah",
      madinahDistanceLabel: "100–200m Southern Courtyard",
      aziziyahStayNotes:
        "Dedicated executive building in Aziziyah North during Manasik days (4–13 Dhul Hijjah) with 24/7 catering.",
      indicativeSharingPkr: 2450000,
      indicativeQuadPkr: 2590000,
      indicativeTriplePkr: 2790000,
      indicativeDoublePkr: 3150000,
      isIndicative: true,
      regulatoryDisclaimer: hajj2027Disclaimer,
      highlights: [
        "Verified Maktab A Camp Zone with Sofa-Cum-Beds",
        "5-Star Makkah & Madinah Markaziyah Stays",
        "3 Buffet Pakistani & Continental Meals Daily",
        "Pre-Departure Manasik Workshop in Lahore HQ",
      ],
      isFeatured: true,
      isActive: true,
      sortOrder: 2,
    },
    {
      slug: "hajj-2027-maktab-b-classic-long-stay",
      title: "Hajj 2027 — Maktab B Classic Guided Pilgrimage (30 Days)",
      seasonYear: 2027,
      maktabTier: "B",
      durationDays: 30,
      makkahHotelName: "Voco Makkah (IHG) / Emaar Grand Makkah",
      makkahDistanceLabel: "750m Walk or 24/7 Dedicated Shuttle",
      madinahHotelName: "Emaar Elite Madinah / Leader Al Muna Kareem",
      madinahDistanceLabel: "150–450m Markaziyah Walk",
      aziziyahStayNotes:
        "Furnished Aziziyah transit residence during peak Manasik days with group bus transfers.",
      indicativeSharingPkr: 1790000,
      indicativeQuadPkr: 1890000,
      indicativeTriplePkr: 2020000,
      indicativeDoublePkr: 2250000,
      isIndicative: true,
      regulatoryDisclaimer: hajj2027Disclaimer,
      highlights: [
        "Official Maktab B Camp Allocation & Mashair Transport",
        "Extended Spiritual Stay in Makkah & Madinah",
        "Scholar-Guided Group Manasik & Ziyarat",
        "Overseas Diaspora & Pakistan Passport Support",
      ],
      isFeatured: false,
      isActive: true,
      sortOrder: 3,
    },
    {
      slug: "hajj-2027-maktab-c-economy-aziziya",
      title: "Hajj 2027 — Maktab C Economy Aziziya Long-Stay (38 Days)",
      seasonYear: 2027,
      maktabTier: "C",
      durationDays: 38,
      makkahHotelName: "Al Kiswah Towers / Nada Al Deafah + Aziziyah Building",
      makkahDistanceLabel: "24/7 Haram Shuttle & Dedicated Aziziyah Residence",
      madinahHotelName: "Markaz Al Eiman / Worth Elite Madinah",
      madinahDistanceLabel: "250–300m Walk (Masjid Bilal Sector)",
      aziziyahStayNotes:
        "Dedicated air-conditioned Aziziyah apartment residence with full Pakistani half-board catering and group Mashair bus transfers.",
      indicativeSharingPkr: 1490000,
      indicativeQuadPkr: 1580000,
      indicativeTriplePkr: 1690000,
      indicativeDoublePkr: 1890000,
      isIndicative: true,
      regulatoryDisclaimer: hajj2027Disclaimer,
      highlights: [
        "Budget-Conscious Official Maktab C Camp Allocation",
        "Extended 38-Day Spiritual Residence in Haramain & Aziziyah",
        "Urdu & English Scholar Manasik Sessions Before Departure",
        "Transparent Pre-Registration Queue Without Binding Deposit",
      ],
      isFeatured: false,
      isActive: true,
      sortOrder: 4,
    },
  ]

  for (const hp of hajjPackagesData) {
    await db
      .insert(schema.hajjPackages)
      .values(hp)
      .onConflictDoUpdate({
        target: schema.hajjPackages.slug,
        set: {
          title: hp.title,
          seasonYear: hp.seasonYear,
          maktabTier: hp.maktabTier,
          durationDays: hp.durationDays,
          makkahHotelName: hp.makkahHotelName,
          makkahDistanceLabel: hp.makkahDistanceLabel,
          madinahHotelName: hp.madinahHotelName,
          madinahDistanceLabel: hp.madinahDistanceLabel,
          aziziyahStayNotes: hp.aziziyahStayNotes,
          indicativeSharingPkr: hp.indicativeSharingPkr,
          indicativeQuadPkr: hp.indicativeQuadPkr,
          indicativeTriplePkr: hp.indicativeTriplePkr,
          indicativeDoublePkr: hp.indicativeDoublePkr,
          isIndicative: true,
          regulatoryDisclaimer: hajj2027Disclaimer,
          highlights: hp.highlights,
          isFeatured: hp.isFeatured,
          sortOrder: hp.sortOrder,
          updatedAt: new Date(),
        },
      })
  }
  console.log("   ✅ 3 indicative Hajj 2027 packages seeded.")

  const { seedV2PlatformData } = await import("./seed-v2")
  await seedV2PlatformData(db)

  console.log(
    "✨ Seed completed successfully! Core foundation catalog data populated."
  )

  if (options?.closePool !== false) {
    await closeDatabasePool()
  }
}

const isSeedEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isSeedEntrypoint) {
  loadSafeScriptEnv()
  const cliConnectionString =
    process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL || ""
  assertSafeScriptTarget(cliConnectionString, process.argv)

  runSeed({ closePool: true, argv: process.argv })
    .then(() => {
      process.exit(0)
    })
    .catch((error: unknown) => {
      console.error("❌ Seed execution failed:", error)
      process.exit(1)
    })
}
