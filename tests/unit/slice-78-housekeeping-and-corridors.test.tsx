// covers: AC-2, AC-3, AC-4, AC-5, AC-6, AC-7
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { PublicGroupTicketDto } from "@/lib/seo/public-queries"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

const mockState = vi.hoisted(() => ({
  publicTickets: [] as PublicGroupTicketDto[],
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/group-tickets",
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.78" }),
  cookies: async () => ({
    getAll: () => [],
    get: () => undefined,
  }),
}))

vi.mock("next/cache", async () => {
  const actual =
    await vi.importActual<typeof import("next/cache")>("next/cache")
  return {
    ...actual,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
  }
})

vi.mock("@/lib/auth-guard", () => ({
  requireSuperAdmin: vi.fn(async () => ({
    user: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      name: "Test Super Admin",
      email: "admin@alramlahtravels.com",
      role: "super_admin",
      mustChangePassword: false,
      isActive: true,
    },
  })),
}))

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async () => undefined),
}))

vi.mock("@/lib/storage/upload-security", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/storage/upload-security")
  >("@/lib/storage/upload-security")
  return {
    ...actual,
    verifyManagedR2AssetIntegrity: vi.fn(async () => ({
      ok: true as const,
      key: null,
    })),
  }
})

vi.mock("@/lib/seo/revalidate-public", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/seo/revalidate-public")
  >("@/lib/seo/revalidate-public")
  return {
    ...actual,
    revalidatePublicSeoPaths: vi.fn(),
  }
})

vi.mock("@/lib/seo/public-queries", async () => {
  const actual = await vi.importActual<typeof import("@/lib/seo/public-queries")>(
    "@/lib/seo/public-queries"
  )
  return {
    ...actual,
    getPublicGroupTickets: vi.fn(async () => mockState.publicTickets),
  }
})

vi.mock("@/db", () => {
  const createRow = (payload: unknown) => ({
    id: "78000000-0000-4000-8000-000000000001",
    ...(typeof payload === "object" && payload !== null ? payload : {}),
  })

  const txClient = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [],
        }),
      }),
    }),
    insert: () => ({
      values: (payload: unknown) => {
        const items = Array.isArray(payload) ? payload : [payload]
        const rows = items.map(createRow)
        const chain = {
          returning: async () => rows,
          onConflictDoNothing: () => chain,
          then: <TResult1 = unknown[], TResult2 = never>(
            onfulfilled?:
              | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
              | null,
            onrejected?:
              | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
              | null
          ) => Promise.resolve(rows).then(onfulfilled, onrejected),
        }
        return chain
      },
    }),
    update: () => ({
      set: (payload: unknown) => ({
        where: () => ({
          returning: async () => [createRow(payload)],
        }),
      }),
    }),
  }

  return {
    db: {
      ...txClient,
      transaction: async <T,>(fn: (tx: typeof txClient) => Promise<T>): Promise<T> =>
        fn(txClient),
    },
    withTransaction: async <T,>(
      fn: (tx: typeof txClient) => Promise<T>
    ): Promise<T> => fn(txClient),
    activeDbDriver: "node-postgres",
    closeDatabasePool: async () => undefined,
  }
})

import {
  updateHotelGalleryUrls,
  upsertHotel,
} from "@/app/actions/catalog"
import { isRenderablePreviewUrl } from "@/components/admin/catalog/hotel-dialog"
import { GroupTicketsExplorer } from "@/components/public/group-tickets-explorer"
import {
  getPopularPublicTicketCorridors,
  getTicketCorridorPageData,
} from "@/lib/seo/corridor-queries"
import {
  AIRPORT_DIRECTORY,
  buildCorridorRouteSlug,
  buildValidCorridorRouteSlug,
  parseCorridorRouteSlug,
  resolveAirportDirectoryEntry,
} from "@/lib/seo/slugs"

function makeTicketFixture(
  overrides: Partial<PublicGroupTicketDto> = {}
): PublicGroupTicketDto {
  return {
    id: "tkt-78-default",
    slug: "fz-pew-rkt-oneway",
    ticketCode: "ART-TK-7801",
    category: "uae_one_way",
    isRoundTrip: false,
    originCode: "PEW",
    destinationCode: "RKT",
    sector: "PEW-RKT",
    airlineNameSnapshot: "Flydubai",
    airline: {
      id: "air-fz",
      name: "Flydubai",
      iataCode: "FZ",
      logoUrl: null,
      isDirectAvailable: true,
      isConnectingAvailable: true,
    },
    departureCity: {
      id: "city-pew",
      cityName: "Peshawar",
      name: "Peshawar",
      airportCode: "PEW",
      airportName: "Bacha Khan International Airport",
    },
    outboundFlightNumber: "FZ-376",
    outboundDate: "2099-03-10",
    outboundTime: "05:30",
    returnFlightNumber: null,
    returnDate: null,
    returnTime: null,
    baggageAllowance: "20 Kg + 7 Kg",
    mealIncluded: false,
    totalSeats: 20,
    bookedSeats: 4,
    seatsRemaining: 16,
    status: "open",
    adultPricePkr: 84_500,
    childPricePkr: 74_000,
    infantPricePkr: 24_000,
    isFeatured: false,
    updatedAt: new Date("2026-12-16T00:00:00.000Z"),
    ...overrides,
  }
}

function makeValidHotelPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: "Test Haramain Hotel",
    city: "makkah" as const,
    starRating: 5,
    distanceMeters: 150,
    distanceLabel: "150m from Masjid al-Haram",
    accessType: "walking" as const,
    imageUrl: "",
    galleryUrls: [] as string[],
    amenities: ["WiFi"],
    allowsSharedRooms: true,
    allowsPrivateRooms: true,
    availableRoomTypes: ["double", "triple", "quad"] as Array<
      "double" | "triple" | "quad"
    >,
    sharingPriceSar: 200,
    roomPriceSar: 450,
    quadPriceSar: 500,
    triplePriceSar: 600,
    doublePriceSar: 750,
    isFeatured: false,
    isActive: true,
    sortOrder: 0,
    ...overrides,
  }
}

describe("Slice 78 (Spec 0058): Gulf Corridors, Route Guards & Hotel Media Validation", () => {
  afterEach(() => {
    mockState.publicTickets = []
    vi.clearAllMocks()
  })

  // covers: AC-2
  it("adds all 7 regional Gulf IATA entries to AIRPORT_DIRECTORY and resolves Ras Al Khaimah corridors cleanly", () => {
    const expectedEntries = [
      {
        code: "RKT",
        citySlug: "ras-al-khaimah",
        cityName: "Ras Al Khaimah",
        airportName: "Ras Al Khaimah International Airport",
        country: "United Arab Emirates",
      },
      {
        code: "SLL",
        citySlug: "salalah",
        cityName: "Salalah",
        airportName: "Salalah International Airport",
        country: "Oman",
      },
      {
        code: "AAN",
        citySlug: "al-ain",
        cityName: "Al Ain",
        airportName: "Al Ain International Airport",
        country: "United Arab Emirates",
      },
      {
        code: "FJR",
        citySlug: "fujairah",
        cityName: "Fujairah",
        airportName: "Fujairah International Airport",
        country: "United Arab Emirates",
      },
      {
        code: "OHS",
        citySlug: "sohar",
        cityName: "Sohar",
        airportName: "Sohar Airport",
        country: "Oman",
      },
      {
        code: "HAS",
        citySlug: "hail",
        cityName: "Hail",
        airportName: "Hail International Airport",
        country: "Saudi Arabia",
      },
      {
        code: "ABT",
        citySlug: "al-baha",
        cityName: "Al Baha",
        airportName: "Al-Baha Domestic Airport",
        country: "Saudi Arabia",
      },
    ] as const

    for (const entry of expectedEntries) {
      expect(AIRPORT_DIRECTORY[entry.code]).toEqual(entry)
      expect(resolveAirportDirectoryEntry(entry.code)?.code).toBe(entry.code)
      expect(resolveAirportDirectoryEntry(entry.citySlug)?.code).toBe(
        entry.code
      )
      expect(entry.citySlug).not.toContain("-to-")
    }

    expect(AIRPORT_DIRECTORY.TUU?.citySlug).toBe("tabuk")
    expect(AIRPORT_DIRECTORY.YNB?.citySlug).toBe("yanbu")

    const pewRkt = parseCorridorRouteSlug("peshawar-to-ras-al-khaimah")
    expect(pewRkt).toEqual({
      originCode: "PEW",
      originCityName: "Peshawar",
      originAirportName: "Bacha Khan International Airport",
      destCode: "RKT",
      destCityName: "Ras Al Khaimah",
      destAirportName: "Ras Al Khaimah International Airport",
      routeSlug: "peshawar-to-ras-al-khaimah",
    })

    const isbRkt = parseCorridorRouteSlug("islamabad-to-ras-al-khaimah")
    expect(isbRkt?.originCode).toBe("ISB")
    expect(isbRkt?.destCode).toBe("RKT")
    expect(isbRkt?.routeSlug).toBe("islamabad-to-ras-al-khaimah")

    expect(parseCorridorRouteSlug("lahore-to-salalah")?.destCode).toBe("SLL")
    expect(parseCorridorRouteSlug("karachi-to-al-ain")?.destCode).toBe("AAN")
    expect(parseCorridorRouteSlug("peshawar-to-fujairah")?.destCode).toBe("FJR")
    expect(parseCorridorRouteSlug("multan-to-sohar")?.destCode).toBe("OHS")
    expect(parseCorridorRouteSlug("lahore-to-hail")?.destCode).toBe("HAS")
    expect(parseCorridorRouteSlug("islamabad-to-al-baha")?.destCode).toBe("ABT")
  })

  // covers: AC-3
  it("buildValidCorridorRouteSlug validates airport pairs and preserves buildCorridorRouteSlug compatibility", () => {
    expect(buildValidCorridorRouteSlug("PEW", "RKT")).toBe(
      "peshawar-to-ras-al-khaimah"
    )
    expect(buildValidCorridorRouteSlug("isb", "rkt")).toBe(
      "islamabad-to-ras-al-khaimah"
    )
    expect(buildValidCorridorRouteSlug("LHE", "SLL")).toBe("lahore-to-salalah")
    expect(buildValidCorridorRouteSlug("KHI", "AAN")).toBe("karachi-to-al-ain")
    expect(buildValidCorridorRouteSlug("PEW", "FJR")).toBe(
      "peshawar-to-fujairah"
    )
    expect(buildValidCorridorRouteSlug("MUX", "OHS")).toBe("multan-to-sohar")
    expect(buildValidCorridorRouteSlug("LHE", "HAS")).toBe("lahore-to-hail")
    expect(buildValidCorridorRouteSlug("ISB", "ABT")).toBe(
      "islamabad-to-al-baha"
    )

    expect(buildValidCorridorRouteSlug("PEW", "ZZZ")).toBeNull()
    expect(buildValidCorridorRouteSlug("ZZZ", "JED")).toBeNull()
    expect(buildValidCorridorRouteSlug("", "")).toBeNull()
    expect(buildValidCorridorRouteSlug("LHE", "")).toBeNull()
    expect(buildValidCorridorRouteSlug("LHE", "LHE")).toBeNull()
    expect(buildValidCorridorRouteSlug("rawalpindi", "ISB")).toBeNull()

    expect(buildCorridorRouteSlug("PEW", "ZZZ")).toBe("peshawar-to-zzz")
  })

  // covers: AC-4
  it("filters unmapped corridors before slicing in getPopularPublicTicketCorridors and in related corridor lists", async () => {
    mockState.publicTickets = [
      makeTicketFixture({
        id: "tkt-zzz-1",
        originCode: "PEW",
        destinationCode: "ZZZ",
        sector: "PEW-ZZZ",
        adultPricePkr: 62_000,
      }),
      makeTicketFixture({
        id: "tkt-zzz-2",
        originCode: "PEW",
        destinationCode: "ZZZ",
        sector: "PEW-ZZZ",
        adultPricePkr: 64_000,
      }),
      makeTicketFixture({
        id: "tkt-zzz-3",
        originCode: "PEW",
        destinationCode: "ZZZ",
        sector: "PEW-ZZZ",
        adultPricePkr: 66_000,
      }),
      makeTicketFixture({
        id: "tkt-zzz-dest",
        originCode: "ZZZ",
        destinationCode: "RKT",
        sector: "ZZZ-RKT",
        adultPricePkr: 71_000,
      }),
      makeTicketFixture({
        id: "tkt-pew-rkt",
        originCode: "PEW",
        destinationCode: "RKT",
        sector: "PEW-RKT",
        adultPricePkr: 84_500,
      }),
      makeTicketFixture({
        id: "tkt-isb-rkt",
        originCode: "ISB",
        destinationCode: "RKT",
        sector: "ISB-RKT",
        adultPricePkr: 86_000,
      }),
      makeTicketFixture({
        id: "tkt-pew-jed",
        originCode: "PEW",
        destinationCode: "JED",
        sector: "PEW-JED",
        adultPricePkr: 132_000,
      }),
    ]

    const top3 = await getPopularPublicTicketCorridors(3)
    expect(top3.map((c) => c.routeSlug)).toEqual([
      "peshawar-to-ras-al-khaimah",
      "islamabad-to-ras-al-khaimah",
      "peshawar-to-jeddah",
    ])
    expect(top3.some((c) => c.routeSlug.includes("zzz"))).toBe(false)

    const pageData = await getTicketCorridorPageData("peshawar-to-ras-al-khaimah")
    expect(pageData).not.toBeNull()
    expect(pageData?.relatedFromOrigin.map((c) => c.routeSlug)).toEqual([
      "peshawar-to-jeddah",
    ])
    expect(pageData?.relatedToDestination.map((c) => c.routeSlug)).toEqual([
      "islamabad-to-ras-al-khaimah",
    ])
  })

  // covers: AC-5
  it("GroupTicketsExplorer links mapped corridors and renders plain non-link text for unmapped airport pairs", () => {
    const mappedTicket = makeTicketFixture({
      id: "tkt-mapped",
      originCode: "PEW",
      destinationCode: "RKT",
      sector: "PEW-RKT",
    })
    const unmappedTicket = makeTicketFixture({
      id: "tkt-unmapped",
      slug: "fz-pew-zzz-oneway",
      ticketCode: "ART-TK-7899",
      originCode: "PEW",
      destinationCode: "ZZZ",
      sector: "PEW-ZZZ",
      outboundFlightNumber: "FZ-999",
    })

    const html = renderToStaticMarkup(
      React.createElement(GroupTicketsExplorer, {
        tickets: [mappedTicket, unmappedTicket],
        agencyWhatsapp: "+923274029701",
        initialCategory: "all",
      })
    )

    expect(html).toContain('href="/group-tickets/peshawar-to-ras-al-khaimah"')
    expect(html).toContain("(PEW)")
    expect(html).toContain("(RKT)")
    expect(html).toContain("ZZZ")
    expect(html).not.toContain('href="/group-tickets/peshawar-to-zzz"')
    expect(html).not.toContain("peshawar-to-zzz")

    const explorerSource = fs.readFileSync(
      path.join(WEB_ROOT, "components/public/group-tickets-explorer.tsx"),
      "utf8"
    )
    const scheduleTableSource = fs.readFileSync(
      path.join(
        WEB_ROOT,
        "components/public/group-tickets/schedule-table.tsx"
      ),
      "utf8"
    )
    expect(explorerSource).toContain("buildValidCorridorRouteSlug(")
    expect(explorerSource).not.toContain("buildCorridorRouteSlug(")
    expect(scheduleTableSource).toContain("buildValidCorridorRouteSlug(")
    expect(scheduleTableSource).not.toContain("buildCorridorRouteSlug(")
  })

  // covers: AC-6
  it("aligns upsertHotel, updateHotelGalleryUrls, and isRenderablePreviewUrl with sanitizeSafeHotelPhotoUrl while keeping non-hotel schemas intact", async () => {
    const invalidHotelUrls = [
      "http://cdn.alramlahtravels.com/hotels/cover/test.webp",
      "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb",
      "https://plus.unsplash.com/photo-1",
      "https://source.unsplash.com/featured/?hotel",
      "/brand/makkah-haram.webp",
      "/brand/og-share-1200x630.png",
      "https://alramlahtravels.com/brand/og-share-1200x630.png",
      "/airlines/sv.png",
      "javascript:alert(1)",
    ]

    for (const badUrl of invalidHotelUrls) {
      expect(isRenderablePreviewUrl(badUrl)).toBe(false)

      const badCoverRes = await upsertHotel(
        makeValidHotelPayload({ imageUrl: badUrl })
      )
      expect(badCoverRes.success).toBe(false)

      const badGalleryRes = await upsertHotel(
        makeValidHotelPayload({ galleryUrls: [badUrl] })
      )
      expect(badGalleryRes.success).toBe(false)

      const badGalleryPatchCover = await updateHotelGalleryUrls({
        hotelId: "78000000-0000-4000-8000-000000000001",
        imageUrl: badUrl,
        galleryUrls: ["https://cdn.alramlahtravels.com/hotels/cover/test.webp"],
      })
      expect(badGalleryPatchCover.success).toBe(false)

      const badGalleryPatchList = await updateHotelGalleryUrls({
        hotelId: "78000000-0000-4000-8000-000000000001",
        galleryUrls: [badUrl],
      })
      expect(badGalleryPatchList.success).toBe(false)
    }

    expect(isRenderablePreviewUrl("")).toBe(false)
    expect(
      isRenderablePreviewUrl(
        "https://cdn.alramlahtravels.com/hotels/cover/test.webp"
      )
    ).toBe(true)
    expect(isRenderablePreviewUrl("/uploads/hotel.webp")).toBe(true)

    const emptyCoverOk = await upsertHotel(
      makeValidHotelPayload({ imageUrl: "", galleryUrls: [] })
    )
    expect(emptyCoverOk.success).toBe(true)

    const validMediaOk = await upsertHotel(
      makeValidHotelPayload({
        imageUrl: "https://cdn.alramlahtravels.com/hotels/cover/test.webp",
        galleryUrls: [
          "/uploads/hotel.webp",
          "https://alramlahtravels.com/images/lobby-1.webp",
        ],
      })
    )
    expect(validMediaOk.success).toBe(true)

    const optionalCoverGalleryOk = await updateHotelGalleryUrls({
      hotelId: "78000000-0000-4000-8000-000000000001",
      imageUrl: undefined,
      galleryUrls: [
        "https://cdn.alramlahtravels.com/hotels/cover/test.webp",
        "/uploads/hotel.webp",
      ],
    })
    expect(optionalCoverGalleryOk.success).toBe(true)

    const catalogSource = fs.readFileSync(
      path.join(WEB_ROOT, "app/actions/catalog.ts"),
      "utf8"
    )
    expect(catalogSource).toContain("const safeOptionalHttpUrlSchema =")
    expect(catalogSource).toContain("mapsEmbedUrl: safeOptionalHttpUrlSchema")
  })
})
