import sharp from "sharp"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  assertNoWholesaleFieldsInStudioSnapshot,
  buildStudioInclusionsD20,
  escapeHtml,
  generateQrSvgString,
  mapRetailQuoteToPdfInput,
  rasterizePosterSvgToPng,
  renderMultiPackageSheetHtml,
  renderMultiPackageSheetSvg,
  renderQuotationPdfHtml,
  renderSingleSpotlightHtml,
  renderSingleSpotlightSvg,
  type StudioBrandContact,
  type StudioPackageCardInput,
  type StudioQuotationPdfInput,
} from "@/lib/studio"

const mockSession = {
  user: {
    id: "user-admin-1",
    name: "Admin User",
    email: "admin@alramlahtravels.com",
    role: "super_admin" as "super_admin" | "staff",
    isActive: true,
    mustChangePassword: false,
  },
}

const mockRequireAdmin = vi.fn(async () => mockSession)
const mockGetAuthenticatedAdminOrNull = vi.fn(
  async () => mockAuthRouteUser as typeof mockSession | null
)
let mockAuthRouteUser: typeof mockSession | null = mockSession

const selectResultsQueue: unknown[] = []
const insertResultsQueue: unknown[] = []
const insertedValues: Array<{ table: unknown; values: unknown }> = []

function makeSelectChain(result: unknown) {
  const promise = Promise.resolve(result)
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
    where: () => chain,
    orderBy: () => chain,
    limit: () => promise,
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  }
  return chain
}

function makeInsertChain(table: unknown, result: unknown) {
  return {
    values: (values: unknown) => {
      insertedValues.push({ table, values })
      const promise = Promise.resolve(result)
      return {
        returning: () => promise,
        then: promise.then.bind(promise),
        catch: promise.catch.bind(promise),
      }
    },
  }
}

const mockDb = {
  select: () => makeSelectChain(selectResultsQueue.shift() ?? []),
  insert: (table: unknown) =>
    makeInsertChain(table, insertResultsQueue.shift() ?? []),
}

vi.mock("@/lib/auth-guard", () => ({
  requireAdmin: () => mockRequireAdmin(),
  getAuthenticatedAdminOrNull: () => mockGetAuthenticatedAdminOrNull(),
}))

vi.mock("@/db", () => ({
  db: mockDb,
  withTransaction: async <T>(fn: (tx: typeof mockDb) => Promise<T>) =>
    fn(mockDb),
}))

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}))

const BRAND: StudioBrandContact = {
  agencyName: "Al Ramlah Travels",
  tagline: "Where Purpose Meets Excellence",
  phoneDisplay: "+92 327 4029701 · +92 319 0462638",
  email: "alramlahtravels@gmail.com",
  website: "www.alramlahtravels.com",
  address: "Office No. 38, Street 1, Sector C, Askari 10, Lahore Cantt",
}

const OPTION_ID_1 = "11111111-1111-4111-8111-111111111111"
const OPTION_ID_2 = "22222222-2222-4222-8222-222222222222"
const QUOTE_ID = "33333333-3333-4333-8333-333333333333"
const CUSTOMER_ID = "44444444-4444-4444-8444-444444444444"
const DOC_ID = "55555555-5555-4555-8555-555555555555"

function makeSampleCard(
  overrides: Partial<StudioPackageCardInput> = {}
): StudioPackageCardInput {
  return {
    optionId: OPTION_ID_1,
    cardNum: "01",
    refCode: "ART-POST-20261230-AB12",
    daysTitle: "15 DAYS",
    airlineName: "Saudia",
    routePill: "LHE - JED | JED - LHE",
    baggageLabel: "23KG OUTBOUND · 46KG RETURN",
    outboundLeg: {
      flightNo: "SV 733",
      dateLabel: "13-NOV",
      routeLabel: "LHE → JED",
      depTime: "18:10",
      arrTime: "21:50",
      isDirect: true,
      arrivalAirport: "JED",
    },
    returnLeg: {
      flightNo: "SV 732",
      dateLabel: "28-NOV",
      routeLabel: "JED → LHE",
      depTime: "09:50",
      arrTime: "16:30",
      isDirect: true,
      arrivalAirport: "JED",
    },
    packageMode: "with_flight",
    stayLegs: [
      {
        legOrder: 1,
        city: "makkah",
        hotelName: "Mather Al Jewar",
        nights: 5,
        distanceLabel: "550M WALK",
        isShuttle: false,
        orSimilar: true,
        stars: 3,
      },
      {
        legOrder: 2,
        city: "madinah",
        hotelName: "Rou Khair",
        nights: 5,
        distanceLabel: "400M WALK",
        isShuttle: false,
        orSimilar: false,
        stars: 4,
      },
      {
        legOrder: 3,
        city: "makkah",
        hotelName: "Swissotel Makkah",
        nights: 4,
        distanceLabel: "100M WALK",
        isShuttle: false,
        orSimilar: false,
        stars: 5,
      },
    ],
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: false,
    giftedInclusions: [],
    hotelMealPlan: "breakfast",
    prices: {
      sharing: 269_899,
      quint: 264_500,
      quad: 274_599,
      triple: null,
      double: 297_999,
      cwb: 0,
      infant: 65_000,
    },
    validUntilIso: "2027-01-15T18:59:59.000Z",
    qrTargetUrl: "https://alramlahtravels.com/umrah/sample-pkg",
    departureDateIso: "2026-11-13",
    ...overrides,
  }
}

function makeSampleQuoteInput(
  overrides: Partial<StudioQuotationPdfInput> = {}
): StudioQuotationPdfInput {
  return {
    quoteId: QUOTE_ID,
    quoteCode: "ART-QT-20261230-XY99",
    title: "Umrah Family Quotation",
    customerName: "Mr. Barrister Adil & Family",
    adults: 2,
    children: 1,
    childrenWithoutBed: 1,
    infants: 1,
    travelDatesLabel: "19-NOV to 01-DEC",
    durationLabel: "12 Nights",
    customerNotes: "Prepared exclusively for your family journey.",
    options: [
      {
        optionOrder: 1,
        label: "Option A — Economy",
        sourceKind: "umrah_package",
        totalRetailPkr: 1_250_000,
        deltaFromCheapestPkr: 0,
        isRecommended: false,
        airlineName: "PIA",
        routeSummary: "LHE - MED",
        baggageLabel: "30KG + 7KG",
        isDirectMed: true,
        outboundLeg: {
          flightNo: "PK 759",
          dateLabel: "19-NOV",
          routeLabel: "LHE → MED",
          depTime: "04:00",
          arrTime: "07:30",
        },
        returnLeg: {
          flightNo: "PK 760",
          dateLabel: "01-DEC",
          routeLabel: "JED → LHE",
          depTime: "09:00",
          arrTime: "16:15",
        },
        stayLegs: [
          {
            legOrder: 1,
            city: "madinah",
            hotelName: "Anwar Al Madinah",
            nights: 6,
            distanceLabel: "100M WALK",
            isShuttle: false,
            orSimilar: false,
            stars: 5,
            checkInDate: "2026-11-19",
            checkOutDate: "2026-11-25",
          },
          {
            legOrder: 2,
            city: "makkah",
            hotelName: "Hajar Tower",
            nights: 6,
            distanceLabel: "50M WALK",
            isShuttle: false,
            orSimilar: false,
            stars: 5,
            checkInDate: "2026-11-25",
            checkOutDate: "2026-12-01",
          },
        ],
        roomMixLabels: ["1x DOUBLE (2 pax)", "1x CWB (1 pax)"],
        earlyArrivalNote: "Early check-in guaranteed for 07:30 AM arrival.",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: [],
        hotelMealPlan: "breakfast",
        transportLegs: [
          {
            stepLabel: "Sector 01",
            dateLabel: "19-NOV",
            routeLabel: "MED Airport to Hotel",
            description: "Private Staria transfer.",
            vehicleLabel: "Hyundai Staria",
          },
        ],
      },
      {
        optionOrder: 2,
        label: "Option B — Executive",
        sourceKind: "custom_mix",
        totalRetailPkr: 1_570_000,
        deltaFromCheapestPkr: 320_000,
        isRecommended: true,
        airlineName: "Saudia",
        stayLegs: [
          {
            legOrder: 1,
            city: "makkah",
            hotelName: "Fairmont Clock Tower",
            nights: 12,
            distanceLabel: "0M HARAM",
            isShuttle: false,
            orSimilar: false,
            stars: 5,
          },
        ],
        roomMixLabels: ["1x TRIPLE (3 pax)"],
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: ["Gifted Taif Ziyarat"],
        hotelMealPlan: "half_board",
        transportLegs: [],
      },
    ],
    bankDetails: {
      bankName: "Meezan Bank",
      accountTitle: "Al Ramlah Travels",
      iban: "PK36MEZN0002810104567890",
      ibanVerified: false,
    },
    validUntilIso: "2027-01-10T18:59:59.000Z",
    shareUrl: "https://alramlahtravels.com/quote/tok-abc",
    ...overrides,
  }
}

describe("V2 Native 3-Template Poster & PDF Studio (covers: AC-1, AC-2)", () => {
  beforeEach(() => {
    selectResultsQueue.length = 0
    insertResultsQueue.length = 0
    insertedValues.length = 0
    mockSession.user.role = "super_admin"
    mockAuthRouteUser = mockSession
    vi.clearAllMocks()
  })

  it("escapes XSS payloads safely in HTML and SVG outputs", () => {
    const xssCard = makeSampleCard({
      refCode: `ART"><script>alert(1)</script>`,
      stayLegs: [
        {
          legOrder: 1,
          city: "makkah",
          hotelName: `<img src=x onerror="alert(2)"> & Hotel`,
          nights: 7,
          distanceLabel: `500M <script>`,
          isShuttle: false,
          orSimilar: false,
          stars: 5,
        },
      ],
    })

    expect(escapeHtml(`<script>"x"&'y'`)).toBe(
      "&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;"
    )

    const svg = renderSingleSpotlightSvg(
      { card: xssCard, selectedRoomColumns: ["sharing", "quad"] },
      BRAND
    )
    const html = renderSingleSpotlightHtml(
      { card: xssCard, selectedRoomColumns: ["sharing", "quad"] },
      BRAND
    )

    expect(svg).not.toContain("<script>")
    expect(svg).not.toContain("<img ")
    expect(html).not.toContain("<script>")
    expect(html).not.toContain("<img src=x")
    expect(html).toContain("&lt;script&gt;")
  })

  it("enforces D-20 zero-hallucination Ziyarat guard across helpers and templates", () => {
    const none = buildStudioInclusionsD20({
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: false,
      giftedInclusions: [],
      hotelMealPlan: "room_only",
    })
    expect(none.join(" ")).not.toMatch(/ziyarat/i)
    expect(none).toContain("Official Umrah Visa & Insurance")
    expect(none).toContain("Complete Ground Transport")

    const withGift = buildStudioInclusionsD20({
      includesVisa: false,
      includesTransport: false,
      includesZiyarat: false,
      giftedInclusions: ["Gifted Taif Ziyarat"],
      hotelMealPlan: "breakfast",
    })
    expect(withGift).toContain("Gifted Taif Ziyarat")
    expect(withGift).toContain("Daily Breakfast Included")
    expect(withGift).not.toContain("Official Umrah Visa & Insurance")

    const spotlightHtml = renderSingleSpotlightHtml(
      {
        card: makeSampleCard({ includesZiyarat: false, giftedInclusions: [] }),
        selectedRoomColumns: ["sharing", "quad"],
      },
      BRAND
    )
    expect(spotlightHtml).not.toMatch(/ziyarat/i)

    const giftSpotlightSvg = renderSingleSpotlightSvg(
      {
        card: makeSampleCard({
          includesZiyarat: false,
          giftedInclusions: ["Gifted Taif Ziyarat"],
        }),
        selectedRoomColumns: ["sharing", "quad"],
      },
      BRAND
    )
    expect(giftSpotlightSvg).toContain("Gifted Taif Ziyarat")
  })

  it("renders KPT selective room columns, ON REQUEST for 0, and 3-leg MAK -> MED -> MAK stays", () => {
    const card = makeSampleCard()
    const svg = renderSingleSpotlightSvg(
      {
        card,
        selectedRoomColumns: ["quint", "quad", "cwb"],
        aspectRatio: "1080x1350",
      },
      BRAND
    )
    expect(svg).toContain('viewBox="0 0 1080 1350"')
    expect(svg).toContain("QUINT")
    expect(svg).toContain("264,500")
    expect(svg).toContain("QUAD")
    expect(svg).toContain("274,599")
    expect(svg).toContain("ON REQUEST")
    expect(svg).not.toContain("DOUBLE")
    expect(svg).toContain("MATHER AL JEWAR")
    expect(svg).toContain("ROU KHAIR")
    expect(svg).toContain("SWISSOTEL MAKKAH")

    // Multi-package sheet with 7 cards triggers dense layout, odd-last centering, & departure sorting
    const cards = Array.from({ length: 7 }, (_, i) =>
      makeSampleCard({
        optionId: `00000000-0000-4000-8000-00000000000${i}`,
        refCode: `PKG-0${7 - i}`,
        departureDateIso: `2026-12-${String(20 - i).padStart(2, "0")}`,
      })
    )
    const sheetHtml = renderMultiPackageSheetHtml(
      {
        daysTitle: "15 DAYS",
        routePill: "LHE - JED | JED - LHE",
        airlineName: "Saudia",
        refCode: "ART-POST-SHEET",
        cards,
        selectedRoomColumns: ["quint", "quad", "cwb"],
      },
      BRAND
    )
    const sheetSvg = renderMultiPackageSheetSvg(
      {
        daysTitle: "15 DAYS",
        routePill: "LHE - JED | JED - LHE",
        airlineName: "Saudia",
        refCode: "ART-POST-SHEET",
        cards,
        selectedRoomColumns: ["quint", "quad", "cwb"],
        aspectRatio: "1080x1920",
      },
      BRAND
    )
    expect(sheetHtml).toContain("odd-last")
    expect(sheetSvg).toContain('viewBox="0 0 1080 1920"')
    expect(sheetSvg).toContain("SWISSOTEL")
  })

  it("renders Quotation PDF with +PKR deltas, Direct MED badge, room mix, and OD-03 IBAN verification gate", () => {
    const unverifiedHtml = renderQuotationPdfHtml(
      makeSampleQuoteInput(),
      BRAND
    )
    expect(unverifiedHtml).not.toContain("PK36MEZN0002810104567890")
    expect(unverifiedHtml).toContain("+PKR 320,000")
    expect(unverifiedHtml).toContain("Base Option")
    expect(unverifiedHtml).toContain("Direct MED")
    expect(unverifiedHtml).toContain("1x DOUBLE (2 pax)")
    expect(unverifiedHtml).toContain("Early check-in guaranteed")
    expect(unverifiedHtml).toContain("Gifted Taif Ziyarat")

    const verifiedHtml = renderQuotationPdfHtml(
      makeSampleQuoteInput({
        bankDetails: {
          bankName: "Meezan Bank",
          accountTitle: "Al Ramlah Travels",
          iban: "PK36MEZN0002810104567890",
          ibanVerified: true,
        },
      }),
      BRAND
    )
    expect(verifiedHtml).toContain("PK36MEZN0002810104567890")
    expect(verifiedHtml).toContain("Verified Official Bank Account")

    const mapped = mapRetailQuoteToPdfInput({
      id: QUOTE_ID,
      quoteCode: "ART-QT-1",
      title: "Family Plan",
      publicShareToken: "tok-1",
      adults: 2,
      children: 0,
      childrenWithoutBed: 0,
      infants: 0,
      validUntil: null,
      customerNotes: null,
      approvedDiscountAt: null,
      customerName: "Ayesha",
      options: [
        {
          id: OPTION_ID_1,
          optionOrder: 1,
          label: "Option A",
          sourceKind: "umrah_package",
          totalRetailPkr: 500_000,
          isRecommended: false,
          belowMinMargin: false,
          roomMixJson: [],
          immutableSnapshotJson: {
            schemaVersion: 1,
            capturedAtIso: "2026-12-30T00:00:00Z",
            sourceKind: "umrah_package",
            supplierId: "secret-supplier",
            roePkrPerSar: 75,
            stays: [],
          },
        },
      ],
    })
    expect(() => assertNoWholesaleFieldsInStudioSnapshot(mapped)).not.toThrow()
  })

  it("throws on any wholesale, net, commission, margin, or supplier key in T-061 guard", () => {
    const forbiddenPayloads = [
      { card: { netQuadPkr: 100 } },
      { nested: [{ supplierId: "sup-1" }] },
      { meta: { marginPkr: 5000 } },
      { meta: { commissionDeductionPkr: 2000 } },
      { meta: { wholesaleCost: 120 } },
      { meta: { vendorNetRate: 90 } },
      { meta: { providerAdapter: "saer_mcp" } },
      { meta: { providerTag: "SAER" } },
    ]
    for (const payload of forbiddenPayloads) {
      expect(() => assertNoWholesaleFieldsInStudioSnapshot(payload)).toThrow(
        /Forbidden wholesale\/supplier field/i
      )
    }

    expect(() =>
      assertNoWholesaleFieldsInStudioSnapshot({
        card: makeSampleCard(),
        brand: BRAND,
      })
    ).not.toThrow()
  })

  it("rasterizes pure SVG with inline QR code into real valid PNG bytes via sharp + qrcode", async () => {
    const qrSvg = await generateQrSvgString(
      "https://alramlahtravels.com/umrah/sample-pkg",
      96
    )
    expect(qrSvg).toContain("<svg")

    const posterSvg = renderSingleSpotlightSvg(
      {
        card: makeSampleCard(),
        selectedRoomColumns: ["sharing", "quad", "triple", "double"],
        aspectRatio: "1080x1520",
      },
      BRAND,
      qrSvg
    )
    const png1x = await rasterizePosterSvgToPng(posterSvg, { scale: 1 })
    expect(png1x.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    )
    const meta1x = await sharp(png1x).metadata()
    expect(meta1x.width).toBe(1080)
    expect(meta1x.height).toBe(1520)

    const png2x = await rasterizePosterSvgToPng(posterSvg, { scale: 2 })
    const meta2x = await sharp(png2x).metadata()
    expect(meta2x.width).toBe(2160)
    expect(meta2x.height).toBe(3040)
  }, 20_000)

  it("generateStudioDocumentAction enforces D-09 floor block for staff, blocks negative staff markup, and persists clean docs + audit logs", async () => {
    const { generateStudioDocumentAction } = await import(
      "@/app/actions/studio-documents"
    )

    // Staff blocked from negative markup delta
    mockSession.user.role = "staff"
    const negRes = await generateStudioDocumentAction({
      templateKind: "single_spotlight_4k",
      optionIds: [OPTION_ID_1],
      customMarkupDeltaPkr: -5_000,
    })
    expect(negRes.ok).toBe(false)
    if (!negRes.ok) expect(negRes.status).toBe(403)

    // Staff blocked from exporting unapproved belowMinMargin quote PDF (zero wholesale leak)
    selectResultsQueue.push(
      [
        {
          agencyName: "Al Ramlah Travels",
          tagline: "Where Purpose Meets Excellence",
          primaryWhatsapp: "03274029701",
          secondaryPhone: "03190462638",
          supportEmail: "alramlahtravels@gmail.com",
          officeAddress: "Lahore Cantt",
          bankName: "Meezan",
          accountTitle: "Al Ramlah",
          officialIban: "PK36MEZN0002810104567890",
          ibanVerified: false,
        },
      ],
      [
        {
          id: QUOTE_ID,
          quoteCode: "ART-QT-20261230-1111",
          customerId: CUSTOMER_ID,
          title: "Family Umrah",
          publicShareToken: "tok-secret",
          adults: 2,
          children: 0,
          childrenWithoutBed: 0,
          infants: 0,
          validUntil: null,
          customerNotes: null,
          approvedDiscountAt: null,
          customerName: "Zainab Ali",
        },
      ],
      [
        {
          id: OPTION_ID_2,
          optionOrder: 1,
          label: "Option A",
          sourceKind: "umrah_package",
          totalRetailPkr: 240_000,
          isRecommended: true,
          belowMinMargin: true,
          roomMixJson: [],
          immutableSnapshotJson: {
            schemaVersion: 1,
            capturedAtIso: "2026-12-30T00:00:00Z",
            sourceKind: "umrah_package",
            stays: [],
          },
        },
      ]
    )

    const blockedPdf = await generateStudioDocumentAction({
      templateKind: "luxury_quote_pdf",
      quoteId: QUOTE_ID,
      showBankIban: true,
    })
    expect(blockedPdf.ok).toBe(false)
    if (!blockedPdf.ok) {
      expect(blockedPdf.status).toBe(403)
      expect(blockedPdf.error).toContain("Super Admin discount approval")
      expect(blockedPdf.error).not.toMatch(/net|margin|wholesale/i)
    }
    expect(insertedValues).toHaveLength(0)

    // Super admin succeeds and writes generated_documents + audit_logs with zero wholesale keys
    mockSession.user.role = "super_admin"
    const now = new Date("2026-12-30T12:00:00.000Z")
    selectResultsQueue.push(
      [
        {
          agencyName: "Al Ramlah Travels",
          tagline: "Where Purpose Meets Excellence",
          primaryWhatsapp: "03274029701",
          secondaryPhone: "03190462638",
          supportEmail: "alramlahtravels@gmail.com",
          officeAddress: "Lahore Cantt",
          bankName: "Meezan",
          accountTitle: "Al Ramlah",
          officialIban: "PK36MEZN0002810104567890",
          ibanVerified: false,
        },
      ],
      [
        {
          id: QUOTE_ID,
          quoteCode: "ART-QT-20261230-1111",
          customerId: CUSTOMER_ID,
          title: "Family Umrah",
          publicShareToken: "tok-secret",
          adults: 2,
          children: 0,
          childrenWithoutBed: 0,
          infants: 0,
          validUntil: null,
          customerNotes: null,
          approvedDiscountAt: null,
          customerName: "Zainab Ali",
        },
      ],
      [
        {
          id: OPTION_ID_2,
          optionOrder: 1,
          label: "Option A",
          sourceKind: "umrah_package",
          totalRetailPkr: 240_000,
          isRecommended: true,
          belowMinMargin: true,
          roomMixJson: [],
          immutableSnapshotJson: {
            schemaVersion: 1,
            capturedAtIso: "2026-12-30T00:00:00Z",
            sourceKind: "umrah_package",
            stays: [],
          },
        },
      ]
    )
    insertResultsQueue.push(
      [
        {
          id: DOC_ID,
          docCode: "ART-PDF-20261230-ABCD",
          templateKind: "luxury_quote_pdf",
          aspectRatio: "a4",
          customerId: CUSTOMER_ID,
          customerQuoteId: QUOTE_ID,
          validUntil: null,
          createdAt: now,
        },
      ],
      []
    )

    const savedPdf = await generateStudioDocumentAction({
      templateKind: "luxury_quote_pdf",
      quoteId: QUOTE_ID,
      showBankIban: true,
    })
    expect(savedPdf.ok).toBe(true)
    if (savedPdf.ok) {
      expect(savedPdf.data.docCode).toMatch(/^ART-PDF-/)
      expect(savedPdf.data.renderUrls.html).toContain(DOC_ID)
      expect(savedPdf.data.renderUrls.png).toBeNull()
    }
    expect(insertedValues).toHaveLength(2)
    const docInsert = insertedValues[0]!.values as {
      renderSnapshotJson: Record<string, unknown>
    }
    expect(() =>
      assertNoWholesaleFieldsInStudioSnapshot(docInsert.renderSnapshotJson)
    ).not.toThrow()
  })

  it("GET /api/admin/studio/render enforces 401 when unauthenticated and returns PNG with no-store headers", async () => {
    const { GET } = await import("@/app/api/admin/studio/render/route")

    mockAuthRouteUser = null
    const unauth = await GET(
      new Request(
        `http://localhost:3000/api/admin/studio/render?docId=${DOC_ID}&format=png`
      )
    )
    expect(unauth.status).toBe(401)
    expect(unauth.headers.get("Cache-Control")).toBe("no-store")
    expect(unauth.headers.get("X-Content-Type-Options")).toBe("nosniff")

    mockAuthRouteUser = mockSession
    selectResultsQueue.push([
      {
        id: DOC_ID,
        docCode: "ART-POST-20261230-TEST",
        templateKind: "single_spotlight_4k",
        customerQuoteId: null,
        renderSnapshotJson: {
          schemaVersion: 1,
          templateKind: "single_spotlight_4k",
          aspectRatio: "1080x1520",
          brand: BRAND,
          generatedAtIso: "2026-12-30T12:00:00.000Z",
          data: {
            card: makeSampleCard(),
            selectedRoomColumns: ["sharing", "quad"],
            aspectRatio: "1080x1520",
          },
        },
      },
    ])

    const okRes = await GET(
      new Request(
        `http://localhost:3000/api/admin/studio/render?docId=${DOC_ID}&format=png&scale=1`
      )
    )
    expect(okRes.status).toBe(200)
    expect(okRes.headers.get("Content-Type")).toBe("image/png")
    expect(okRes.headers.get("Cache-Control")).toBe("no-store")
    expect(okRes.headers.get("X-Content-Type-Options")).toBe("nosniff")
    const buf = Buffer.from(await okRes.arrayBuffer())
    expect(buf.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    )
  }, 20_000)
})
