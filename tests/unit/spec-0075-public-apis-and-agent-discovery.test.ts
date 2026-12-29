import "../setup/hermetic-env"
import { readFileSync } from "node:fs"
import path from "node:path"
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type {
  PublicGroupTicketDto,
  PublicHajjPackageDto,
  PublicHotelDto,
  PublicVisaRateDto,
  PublicZiyaratDto,
} from "@/lib/seo/public-queries"

const mockGetPublicGroupTickets = vi.fn<() => Promise<PublicGroupTicketDto[]>>()
const mockGetPublicHotelsCatalog = vi.fn<
  (city?: "makkah" | "madinah") => Promise<PublicHotelDto[]>
>()
const mockGetPublicVisaRates = vi.fn<() => Promise<PublicVisaRateDto[]>>()
const mockGetPublicHajjPackages = vi.fn<() => Promise<PublicHajjPackageDto[]>>()
const mockGetPublicZiyaratCatalog = vi.fn<
  (city?: "makkah" | "madinah") => Promise<PublicZiyaratDto[]>
>()

vi.mock("@/lib/seo/public-queries", () => ({
  getPublicGroupTickets: () => mockGetPublicGroupTickets(),
  getPublicHotelsCatalog: (city?: "makkah" | "madinah") =>
    mockGetPublicHotelsCatalog(city),
  getPublicVisaRates: () => mockGetPublicVisaRates(),
  getPublicHajjPackages: () => mockGetPublicHajjPackages(),
  getPublicZiyaratCatalog: (city?: "makkah" | "madinah") =>
    mockGetPublicZiyaratCatalog(city),
}))

import { GET as getGroupTickets } from "@/app/api/public/group-tickets/route"
import { GET as getHotels } from "@/app/api/public/hotels/route"
import { GET as getVisaAndHajj } from "@/app/api/public/visa-and-hajj/route"
import { GET as getAiCatalog } from "@/app/.well-known/ai-catalog.json/route"
import { GET as getArdCatalog } from "@/app/.well-known/ard.json/route"
import { GET as getAgentCard } from "@/app/.well-known/agent-card.json/route"
import { GET as getGoogleConnectedApps } from "@/app/.well-known/google-connected-apps/route"
import { GET as getMcpRegistryAuth } from "@/app/.well-known/mcp-registry-auth/route"
import { GET as getOpenAiAppsChallenge } from "@/app/.well-known/openai-apps-challenge/route"
import { GET as getMcpServerCard } from "@/app/mcp/server-card/route"
import { GET as getOpenApi } from "@/app/openapi.json/route"
import { GET as getPlanningSkill } from "@/app/skills/umrah-planning/SKILL.md/route"
import { GET as getLlmsFull } from "@/app/llms-full.txt/route"
import robots from "@/app/robots"
import { LIVE_RATE_CONFIRMATION_LABEL } from "@/lib/constants/brand"
import { buildHotelDetailPath } from "@/lib/domain/hotel-canonical"
import {
  AI_CATALOG_POLICY_URLS_EXTENSION,
  HOMEPAGE_AGENT_LINK_HEADER,
  MCP_ORIGIN,
} from "@/lib/seo/ai-catalog"
import { buildNextConfig } from "@/next.config"

const ARD_URN_RE =
  /^urn:air:([a-zA-Z0-9.-]+)(?::([a-zA-Z0-9._:-]+))?:([a-zA-Z0-9._-]+)$/

const FORBIDDEN_KEY_PATTERNS = [
  /sar$/i,
  /^vendornet/i,
  /^netquad/i,
  /^netadult/i,
  /^nettriple/i,
  /^netdouble/i,
  /^netsharing/i,
  /^supplierid$/i,
  /^updatedbyuserid$/i,
]

function assertNoForbiddenKeys(value: unknown, trail = "$"): void {
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoForbiddenKeys(item, `${trail}[${idx}]`))
    return
  }
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      for (const pattern of FORBIDDEN_KEY_PATTERNS) {
        expect(
          pattern.test(key),
          `Forbidden wholesale/vendor key "${key}" leaked at ${trail}`
        ).toBe(false)
      }
      assertNoForbiddenKeys(nested, `${trail}.${key}`)
    }
  }
}

const SAMPLE_TICKETS: PublicGroupTicketDto[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "lhe-jed-sv-735",
    ticketCode: "ART-TKT-1001",
    category: "umrah",
    isRoundTrip: true,
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-JED-LHE",
    airlineNameSnapshot: "Saudia",
    airline: {
      id: "aaaa1111-1111-4111-8111-111111111111",
      name: "Saudi Arabian Airlines",
      iataCode: "SV",
      logoUrl: null,
    },
    departureCity: {
      id: "bbbb1111-1111-4111-8111-111111111111",
      cityName: "Lahore",
      airportCode: "LHE",
      province: "Punjab",
    },
    outboundFlightNumber: "SV-735",
    outboundDate: "2027-01-15",
    outboundTime: "04:15",
    returnFlightNumber: "SV-734",
    returnDate: "2027-01-30",
    returnTime: "18:30",
    baggageAllowance: "2 x 23kg + 5L Zamzam",
    mealIncluded: true,
    allowsChildren: true,
    allowsInfants: true,
    isDirect: true,
    stopsCount: 0,
    viaAirportCode: null,
    totalSeats: 40,
    bookedSeats: 28,
    seatsRemaining: 12,
    status: "open",
    adultPricePkr: 168000,
    childPricePkr: 158000,
    infantPricePkr: 42000,
    isFeatured: true,
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    slug: "zzz-yyy-custom",
    ticketCode: "ART-TKT-1002",
    category: "gulf_other",
    isRoundTrip: false,
    originCode: "ZZZ",
    destinationCode: "YYY",
    sector: "ZZZ-YYY",
    airlineNameSnapshot: "Partner Air",
    airline: null,
    departureCity: null,
    outboundFlightNumber: "PA-900",
    outboundDate: "2027-02-10",
    outboundTime: "09:00",
    returnFlightNumber: null,
    returnDate: null,
    returnTime: null,
    baggageAllowance: "30kg",
    mealIncluded: false,
    allowsChildren: false,
    allowsInfants: false,
    isDirect: false,
    stopsCount: 1,
    viaAirportCode: "SHJ",
    totalSeats: 20,
    bookedSeats: 15,
    seatsRemaining: 5,
    status: "filling_fast",
    adultPricePkr: 215000,
    childPricePkr: 0,
    infantPricePkr: 0,
    isFeatured: false,
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  },
]

const SAMPLE_HOTELS: PublicHotelDto[] = [
  {
    id: "33333333-3333-4333-8333-333333333333",
    name: "Swissotel Makkah",
    city: "makkah",
    starRating: 5,
    distanceMeters: 0,
    distanceLabel: "0m Haram Courtyard",
    accessType: "walking",
    imageUrl: "https://r2.alramlahtravels.com/hotels/swissotel.webp",
    galleryUrls: [],
    amenities: ["WiFi"],
    allowsSharedRooms: false,
    allowsPrivateRooms: true,
    availableRoomTypes: ["double", "triple", "quad"],
    offersDining: true,
    availableMealPlans: ["breakfast"],
    mealsAvailable: true,
    validFrom: null,
    validUntil: null,
    locationNotes: "Abraj Al Bait Clock Tower entrance",
    isVerified: true,
    googleMapsUrl: "https://maps.google.com/?q=Swissotel+Makkah",
    latitude: 21.4189,
    longitude: 39.8257,
    isFeatured: true,
    sortOrder: 0,
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  },
  {
    id: "44444444-4444-4444-8444-444444444444",
    name: "Unverified Vendor Row",
    city: "makkah",
    starRating: 3,
    distanceMeters: 1500,
    distanceLabel: "1.5 km",
    accessType: "shuttle",
    imageUrl: null,
    galleryUrls: [],
    amenities: [],
    allowsSharedRooms: true,
    allowsPrivateRooms: true,
    availableRoomTypes: ["quad"],
    offersDining: false,
    availableMealPlans: ["room_only"],
    mealsAvailable: false,
    validFrom: null,
    validUntil: null,
    locationNotes: "Unverified draft",
    isVerified: false,
    googleMapsUrl: "https://maps.google.com/?q=Unverified",
    latitude: null,
    longitude: null,
    isFeatured: false,
    sortOrder: 9,
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  },
  {
    id: "55555555-5555-4555-8555-555555555555",
    name: "Anwar Al Madinah Movenpick",
    city: "madinah",
    starRating: 5,
    distanceMeters: 50,
    distanceLabel: "50m Ladies Gate 25",
    accessType: "walking",
    imageUrl: null,
    galleryUrls: [],
    amenities: [],
    allowsSharedRooms: false,
    allowsPrivateRooms: true,
    availableRoomTypes: ["double", "triple", "quad"],
    offersDining: true,
    availableMealPlans: ["breakfast"],
    mealsAvailable: true,
    validFrom: null,
    validUntil: null,
    locationNotes: "Northern Markaziyah Courtyard",
    isVerified: true,
    googleMapsUrl: "https://maps.google.com/?q=Anwar+Al+Madinah",
    latitude: 24.4712,
    longitude: 39.6109,
    isFeatured: true,
    sortOrder: 1,
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  },
]

const SAMPLE_VISA_RATES: PublicVisaRateDto[] = [
  {
    id: "66666666-6666-4666-8666-666666666666",
    tier: "short_term",
    label: "Short-Term Umrah E-Visa (Up to 30 Days)",
    maxDays: 30,
    pricePkr: 44500,
    notes: "Includes Saudi medical insurance",
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  },
  {
    id: "77777777-7777-4777-8777-777777777777",
    tier: "long_term",
    label: "Long-Term Umrah E-Visa (31–90 Days)",
    maxDays: 90,
    pricePkr: 56000,
    notes: "Extended stay with medical insurance",
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  },
]

const SAMPLE_HAJJ_PACKAGES: PublicHajjPackageDto[] = [
  {
    id: "88888888-8888-4888-8888-888888888888",
    slug: "hajj-2027-maktab-a-plus",
    title: "Hajj 2027 Royal Maktab A+",
    seasonYear: 2027,
    maktabTier: "A+",
    durationDays: 16,
    makkahHotelName: "Swissotel Makkah",
    makkahDistanceLabel: "0m Courtyard",
    madinahHotelName: "Anwar Al Madinah Movenpick",
    madinahDistanceLabel: "50m Markaziyah",
    aziziyahStayNotes: "Non-shifting Haramain option",
    indicativeSharingPkr: 2450000,
    indicativeQuadPkr: 2650000,
    indicativeTriplePkr: 2850000,
    indicativeDoublePkr: 3150000,
    isIndicative: true,
    regulatoryDisclaimer: "Indicative pending MORA and Saudi quota confirmation.",
    highlights: ["Maktab A+ Mina Camp"],
    isFeatured: true,
    sortOrder: 0,
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  },
]

const SAMPLE_ZIYARAT: PublicZiyaratDto[] = [
  {
    id: "99999999-9999-4999-8999-999999999999",
    city: "makkah",
    name: "Jabal al-Nour (Cave of Hira)",
    arabicName: "جبل النور",
    description: "Historic mountain overlooking Makkah.",
    imageUrl: null,
    sortOrder: 0,
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  },
]

describe("Spec 0075: Public CDN APIs & Open Agent Discovery Surface", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetPublicGroupTickets.mockResolvedValue(SAMPLE_TICKETS)
    mockGetPublicHotelsCatalog.mockImplementation(async (city) =>
      city ? SAMPLE_HOTELS.filter((h) => h.city === city) : SAMPLE_HOTELS
    )
    mockGetPublicVisaRates.mockResolvedValue(SAMPLE_VISA_RATES)
    mockGetPublicHajjPackages.mockResolvedValue(SAMPLE_HAJJ_PACKAGES)
    mockGetPublicZiyaratCatalog.mockResolvedValue(SAMPLE_ZIYARAT)
  })

  it("AC-1: /api/public/group-tickets filters, projects corridor URLs, caches, and strips wholesale keys", async () => {
    // covers: AC-1
    const res = await getGroupTickets(
      new NextRequest(
        "https://alramlahtravels.com/api/public/group-tickets?origin=lahore&destination=JED&month=2027-01&maxPricePkr=200000&limit=5"
      )
    )
    expect(res.status).toBe(200)
    expect(res.headers.get("Cache-Control")).toBe(
      "public, s-maxage=60, stale-while-revalidate=300"
    )
    const body = (await res.json()) as {
      tickets: Array<Record<string, unknown>>
      totalMatching: number
      generatedAtIso: string
      cabinNote: string
    }
    expect(body.totalMatching).toBe(1)
    expect(body.tickets[0]?.ticketCode).toBe("ART-TKT-1001")
    expect(body.tickets[0]?.airlineName).toBe("Saudi Arabian Airlines")
    expect(body.tickets[0]?.airlineIataCode).toBe("SV")
    expect(body.tickets[0]?.canonicalUrl).toBe(
      "https://alramlahtravels.com/group-tickets/lahore-to-jeddah"
    )
    expect(body.cabinNote).toContain("Economy Class only")
    expect(typeof body.generatedAtIso).toBe("string")
    assertNoForbiddenKeys(body)

    // Unknown airports fall back to /group-tickets
    const fallbackRes = await getGroupTickets(
      new NextRequest(
        "https://alramlahtravels.com/api/public/group-tickets?origin=ZZZ"
      )
    )
    const fallbackBody = (await fallbackRes.json()) as {
      tickets: Array<{ canonicalUrl: string; airlineName: string }>
    }
    expect(fallbackBody.tickets[0]?.airlineName).toBe("Partner Air")
    expect(fallbackBody.tickets[0]?.canonicalUrl).toBe(
      "https://alramlahtravels.com/group-tickets"
    )

    // Invalid params return 400 with no-store
    const badRes = await getGroupTickets(
      new NextRequest(
        "https://alramlahtravels.com/api/public/group-tickets?month=2027-13"
      )
    )
    expect(badRes.status).toBe(400)
    expect(badRes.headers.get("Cache-Control")).toBe("no-store")

    // Prototype pollution key rejected
    const protoRes = await getGroupTickets(
      new NextRequest(
        "https://alramlahtravels.com/api/public/group-tickets?__proto__=polluted"
      )
    )
    expect(protoRes.status).toBe(400)

    // Loader failure returns 500 with no-store
    mockGetPublicGroupTickets.mockRejectedValueOnce(new Error("DB down"))
    const errRes = await getGroupTickets(
      new NextRequest("https://alramlahtravels.com/api/public/group-tickets")
    )
    expect(errRes.status).toBe(500)
    expect(errRes.headers.get("Cache-Control")).toBe("no-store")
  })

  it("AC-1: /api/public/hotels returns only verified hotels with UUID id, canonical path, and Live Rate notice", async () => {
    // covers: AC-1
    const res = await getHotels(
      new NextRequest(
        "https://alramlahtravels.com/api/public/hotels?city=Makkah&accessType=Walking&maxDistanceMeters=200&starRating=5&q=swiss"
      )
    )
    expect(res.status).toBe(200)
    expect(res.headers.get("Cache-Control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=1800"
    )
    const body = (await res.json()) as {
      hotels: Array<Record<string, unknown>>
      totalMatching: number
      standaloneRateNotice: string
    }
    expect(body.totalMatching).toBe(1)
    expect(body.standaloneRateNotice).toBe(LIVE_RATE_CONFIRMATION_LABEL)
    expect(body.hotels[0]?.id).toBe("33333333-3333-4333-8333-333333333333")
    expect(body.hotels[0]?.canonicalUrl).toBe(
      `https://alramlahtravels.com${buildHotelDetailPath("makkah", "Swissotel Makkah")}`
    )
    assertNoForbiddenKeys(body)

    // Unverified row excluded even without filters
    const allRes = await getHotels(
      new NextRequest("https://alramlahtravels.com/api/public/hotels")
    )
    const allBody = (await allRes.json()) as {
      hotels: Array<{ name: string }>
      totalMatching: number
    }
    expect(allBody.totalMatching).toBe(2)
    expect(allBody.hotels.map((h) => h.name)).not.toContain(
      "Unverified Vendor Row"
    )

    const badRes = await getHotels(
      new NextRequest(
        "https://alramlahtravels.com/api/public/hotels?starRating=7"
      )
    )
    expect(badRes.status).toBe(400)
    expect(badRes.headers.get("Cache-Control")).toBe("no-store")
  })

  it("AC-1: /api/public/visa-and-hajj enforces topic filters, disclaimers, office NAP, and strips wholesale keys", async () => {
    // covers: AC-1
    const allRes = await getVisaAndHajj(
      new NextRequest("https://alramlahtravels.com/api/public/visa-and-hajj")
    )
    expect(allRes.status).toBe(200)
    expect(allRes.headers.get("Cache-Control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=1800"
    )
    const allBody = (await allRes.json()) as {
      topic: string
      visaRates: Array<{ tier: string; pricePkr: number }>
      visaBracketRules: { shortTermMaxDays: number; longTermMaxDays: number }
      hajjPackages: Array<{ slug: string }>
      hajjDisclaimer: string
      ziyarat: Array<{ name: string }>
      office: { whatsappUrl: string; officeAddress: string }
    }
    expect(allBody.topic).toBe("all")
    expect(allBody.visaRates).toHaveLength(2)
    expect(allBody.visaBracketRules.shortTermMaxDays).toBe(30)
    expect(allBody.visaBracketRules.longTermMaxDays).toBe(90)
    expect(allBody.hajjPackages).toHaveLength(1)
    expect(allBody.hajjDisclaimer).toMatch(/indicative/i)
    expect(allBody.hajjDisclaimer).toMatch(/MORA/i)
    expect(allBody.ziyarat).toHaveLength(1)
    expect(allBody.office.whatsappUrl).toBe("https://wa.me/923274029701")
    expect(allBody.office.officeAddress).toContain("Askari 10")
    assertNoForbiddenKeys(allBody)

    const visa30Res = await getVisaAndHajj(
      new NextRequest(
        "https://alramlahtravels.com/api/public/visa-and-hajj?topic=VISA_30D"
      )
    )
    const visa30Body = (await visa30Res.json()) as {
      visaRates: Array<{ tier: string }>
      hajjPackages: unknown[]
      ziyarat: unknown[]
    }
    expect(visa30Body.visaRates.map((r) => r.tier)).toEqual(["short_term"])
    expect(visa30Body.hajjPackages).toEqual([])
    expect(visa30Body.ziyarat).toEqual([])

    const badRes = await getVisaAndHajj(
      new NextRequest(
        "https://alramlahtravels.com/api/public/visa-and-hajj?topic=invalid_topic"
      )
    )
    expect(badRes.status).toBe(400)
    expect(badRes.headers.get("Cache-Control")).toBe("no-store")
  })

  it("AC-5: serves identical canonical AI Catalog JSON at /.well-known/ai-catalog.json and /.well-known/ard.json with live HTTP 200 descriptors", async () => {
    // covers: AC-5
    const [aiRes, ardRes] = await Promise.all([getAiCatalog(), getArdCatalog()])
    expect(aiRes.status).toBe(200)
    expect(ardRes.status).toBe(200)
    expect(aiRes.headers.get("Content-Type")).toBe(
      "application/ai-catalog+json; charset=utf-8"
    )
    expect(ardRes.headers.get("Content-Type")).toBe(
      "application/ai-catalog+json; charset=utf-8"
    )

    const [aiText, ardText] = await Promise.all([aiRes.text(), ardRes.text()])
    expect(aiText).toBe(ardText)

    const catalog = JSON.parse(aiText) as {
      specVersion: string
      host: { identifier: string; documentationUrl: string }
      collections?: unknown
      entries: Array<{
        identifier: string
        displayName: string
        type: string
        url: string
        representativeQueries: string[]
        extensions: Record<
          string,
          { privacyPolicyUrl: string; termsOfServiceUrl: string }
        >
      }>
    }
    expect(catalog.specVersion).toBe("1.0")
    expect(catalog.collections).toBeUndefined()
    expect(catalog.host.identifier).toBe("alramlahtravels.com")
    expect(catalog.entries).toHaveLength(4)

    for (const entry of catalog.entries) {
      expect(entry.identifier).toMatch(ARD_URN_RE)
      expect(entry.identifier).not.toContain("/")
      expect(entry.displayName.length).toBeGreaterThan(5)
      expect(entry.representativeQueries.length).toBeGreaterThanOrEqual(3)
      expect(entry.representativeQueries.length).toBeLessThanOrEqual(4)
      const policyExt = entry.extensions[AI_CATALOG_POLICY_URLS_EXTENSION]
      expect(policyExt?.privacyPolicyUrl).toBe(
        "https://alramlahtravels.com/privacy"
      )
      expect(policyExt?.termsOfServiceUrl).toBe(
        "https://alramlahtravels.com/terms"
      )
    }

    // Invoke every referenced descriptor handler directly
    const [mcpRes, a2aRes, openApiRes, skillRes, llmsFullRes] =
      await Promise.all([
        getMcpServerCard(),
        getAgentCard(),
        getOpenApi(),
        getPlanningSkill(),
        getLlmsFull(),
      ])

    expect(mcpRes.status).toBe(200)
    expect(mcpRes.headers.get("Content-Type")).toBe(
      "application/mcp-server-card+json; charset=utf-8"
    )
    const mcpCard = (await mcpRes.json()) as {
      displayName: string
      icons: Array<{ src: string }>
      transport: { type: string; url: string }
      tools: Array<{ name: string; annotations: { readOnlyHint: boolean } }>
      prompts: Array<{ name: string }>
      resources: Array<{ uri: string }>
    }
    expect(mcpCard.displayName).toBe("Al Ramlah Travels")
    expect(mcpCard.icons).toHaveLength(3)
    expect(mcpCard.transport).toEqual({
      type: "streamable-http",
      url: `${MCP_ORIGIN}/mcp`,
    })
    expect(mcpCard.tools).toHaveLength(6)
    expect(mcpCard.tools.every((t) => t.annotations.readOnlyHint)).toBe(true)
    expect(mcpCard.prompts).toHaveLength(4)
    expect(mcpCard.resources).toHaveLength(4)

    expect(a2aRes.status).toBe(200)
    expect(a2aRes.headers.get("Content-Type")).toBe(
      "application/a2a-agent-card+json; charset=utf-8"
    )
    const a2aCard = (await a2aRes.json()) as {
      skills: unknown[]
      capabilities: { streaming: boolean }
    }
    expect(a2aCard.skills.length).toBeGreaterThanOrEqual(4)
    expect(a2aCard.capabilities.streaming).toBe(false)

    expect(openApiRes.status).toBe(200)
    expect(openApiRes.headers.get("Content-Type")).toBe(
      "application/vnd.oai.openapi+json; charset=utf-8"
    )
    const openApi = (await openApiRes.json()) as {
      openapi: string
      paths: Record<string, unknown>
    }
    expect(openApi.openapi).toBe("3.1.0")
    expect(Object.keys(openApi.paths).sort()).toEqual([
      "/api/public/group-tickets",
      "/api/public/hotels",
      "/api/public/umrah-flights",
      "/api/public/umrah-flights/{slug}/options",
      "/api/public/visa-and-hajj",
    ])
    assertNoForbiddenKeys(openApi)

    expect(skillRes.status).toBe(200)
    expect(skillRes.headers.get("Content-Type")).toBe(
      "text/markdown; charset=utf-8"
    )
    const skillMd = await skillRes.text()
    expect(skillMd.startsWith("---\nname: al-ramlah-umrah-planning\n")).toBe(
      true
    )
    expect(skillMd).toContain(`${MCP_ORIGIN}/mcp`)
    expect(skillMd).toContain("Saudi Visa Bio")
    expect(skillMd).toContain("Nusuk Rawdah")

    expect(llmsFullRes.status).toBe(200)
    expect(llmsFullRes.headers.get("Content-Type")).toBe(
      "text/plain; charset=utf-8"
    )
    const llmsFull = await llmsFullRes.text()
    expect(llmsFull).toContain("Swissotel Makkah")
    expect(llmsFull).toContain("PKR 44,500")
    expect(llmsFull).toContain("Hajj 2027 Royal Maktab A+")

    // Graceful static NAP fallback if loaders throw
    mockGetPublicHotelsCatalog.mockRejectedValueOnce(new Error("DB offline"))
    mockGetPublicVisaRates.mockRejectedValueOnce(new Error("DB offline"))
    mockGetPublicHajjPackages.mockRejectedValueOnce(new Error("DB offline"))
    const fallbackLlmsRes = await getLlmsFull()
    expect(fallbackLlmsRes.status).toBe(200)
    const fallbackLlms = await fallbackLlmsRes.text()
    expect(fallbackLlms).toContain("Askari 10")
    expect(fallbackLlms).toContain("https://wa.me/923274029701")

    // Verify cleaned public/llms.txt links all discovery endpoints cleanly
    const llmsTxtPath = path.resolve(process.cwd(), "public/llms.txt")
    const llmsTxt = readFileSync(llmsTxtPath, "utf8")
    expect(llmsTxt).toContain("## Agent & MCP Discovery")
    for (const url of [
      "https://alramlahtravels.com/.well-known/ai-catalog.json",
      "https://alramlahtravels.com/.well-known/ard.json",
      "https://alramlahtravels.com/mcp/server-card",
      "https://alramlahtravels.com/.well-known/agent-card.json",
      "https://alramlahtravels.com/openapi.json",
      "https://alramlahtravels.com/skills/umrah-planning/SKILL.md",
      "https://alramlahtravels.com/llms-full.txt",
    ]) {
      expect(llmsTxt).toContain(url)
    }
  })

  it("AC-6: next.config.ts emits homepage RFC 8288 Link header and all discovery routes sit outside robots.ts disallows", async () => {
    // covers: AC-6
    const cfg = buildNextConfig({
      NODE_ENV: "production",
    } as NodeJS.ProcessEnv)
    expect(typeof cfg.headers).toBe("function")
    const headerRules = await cfg.headers!()
    const homeRule = headerRules.find((r) => r.source === "/")
    const linkHeader = homeRule?.headers.find((h) => h.key === "Link")
    expect(linkHeader?.value).toBe(HOMEPAGE_AGENT_LINK_HEADER)

    const robotsConfig = robots()
    const rules = Array.isArray(robotsConfig.rules)
      ? robotsConfig.rules
      : [robotsConfig.rules]
    const disallowedPrefixes = rules
      .filter((r) => r.userAgent === "*")
      .flatMap((r) =>
        Array.isArray(r.disallow)
          ? r.disallow
          : r.disallow
            ? [r.disallow]
            : []
      )

    const discoveryPaths = [
      "/.well-known/ai-catalog.json",
      "/.well-known/ard.json",
      "/.well-known/agent-card.json",
      "/mcp/server-card",
      "/openapi.json",
      "/skills/umrah-planning/SKILL.md",
      "/llms.txt",
      "/llms-full.txt",
    ]
    for (const p of discoveryPaths) {
      for (const prefix of disallowedPrefixes) {
        expect(
          p.startsWith(prefix),
          `Discovery path "${p}" must not match robots disallow "${prefix}"`
        ).toBe(false)
      }
    }
  })

  it("serves env-gated .well-known verification routes (404 unset, 200 exact body when set)", async () => {
    const savedOpenAi = process.env.OPENAI_APPS_CHALLENGE_TOKEN
    const savedGoogle = process.env.GOOGLE_CONNECTED_APPS_VERIFICATION_TOKEN
    const savedRegistry = process.env.MCP_REGISTRY_AUTH_RECORD

    try {
      delete process.env.OPENAI_APPS_CHALLENGE_TOKEN
      delete process.env.GOOGLE_CONNECTED_APPS_VERIFICATION_TOKEN
      delete process.env.MCP_REGISTRY_AUTH_RECORD

      const [o404, g404, r404] = await Promise.all([
        getOpenAiAppsChallenge(),
        getGoogleConnectedApps(),
        getMcpRegistryAuth(),
      ])
      expect(o404.status).toBe(404)
      expect(g404.status).toBe(404)
      expect(r404.status).toBe(404)
      expect(o404.headers.get("Cache-Control")).toBe("no-store")
      expect(g404.headers.get("Cache-Control")).toBe("no-store")
      expect(r404.headers.get("Cache-Control")).toBe("no-store")

      process.env.OPENAI_APPS_CHALLENGE_TOKEN = "  oai-verify-token-123  "
      process.env.GOOGLE_CONNECTED_APPS_VERIFICATION_TOKEN = "  goog-token-456 "
      process.env.MCP_REGISTRY_AUTH_RECORD =
        "  v=MCPv1; k=ed25519; p=AAAAbbbbCCCC  "

      const [o200, g200, r200] = await Promise.all([
        getOpenAiAppsChallenge(),
        getGoogleConnectedApps(),
        getMcpRegistryAuth(),
      ])

      expect(o200.status).toBe(200)
      expect(o200.headers.get("Content-Type")).toBe("text/plain; charset=utf-8")
      expect(o200.headers.get("Cache-Control")).toBe("no-store")
      expect(await o200.text()).toBe("oai-verify-token-123")

      expect(g200.status).toBe(200)
      expect(g200.headers.get("Content-Type")).toBe(
        "application/json; charset=utf-8"
      )
      expect(g200.headers.get("Cache-Control")).toBe("no-store")
      expect(await g200.json()).toEqual({
        verification_tokens: ["goog-token-456"],
      })

      expect(r200.status).toBe(200)
      expect(r200.headers.get("Content-Type")).toBe("text/plain; charset=utf-8")
      expect(r200.headers.get("Cache-Control")).toBe("no-store")
      expect(await r200.text()).toBe("v=MCPv1; k=ed25519; p=AAAAbbbbCCCC")
    } finally {
      if (savedOpenAi === undefined) delete process.env.OPENAI_APPS_CHALLENGE_TOKEN
      else process.env.OPENAI_APPS_CHALLENGE_TOKEN = savedOpenAi
      if (savedGoogle === undefined)
        delete process.env.GOOGLE_CONNECTED_APPS_VERIFICATION_TOKEN
      else process.env.GOOGLE_CONNECTED_APPS_VERIFICATION_TOKEN = savedGoogle
      if (savedRegistry === undefined) delete process.env.MCP_REGISTRY_AUTH_RECORD
      else process.env.MCP_REGISTRY_AUTH_RECORD = savedRegistry
    }
  })
})
