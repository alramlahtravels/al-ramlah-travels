import { z } from "zod"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { LIVE_RATE_CONFIRMATION_LABEL } from "@/lib/constants/brand"
import { CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import {
  publicGroupTicketsQuerySchema,
  publicHotelsQuerySchema,
  publicUmrahFlightOptionsOpenApiQuerySchema,
  publicUmrahFlightsOpenApiQuerySchema,
  publicVisaAndHajjQuerySchema,
} from "@/lib/seo/public-api-schemas"

export const MCP_ORIGIN = (
  process.env.NEXT_PUBLIC_MCP_ORIGIN?.trim() ||
  "https://mcp.alramlahtravels.com"
).replace(/\/+$/, "")

export const AI_CATALOG_POLICY_URLS_EXTENSION =
  "https://ai-catalog.org/extensions/policy-urls"

export const HOMEPAGE_AGENT_LINK_HEADER =
  '</.well-known/ai-catalog.json>; rel="ai-catalog"; type="application/ai-catalog+json", </.well-known/ard.json>; rel="ard"; type="application/ai-catalog+json", </openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"'

const POLICY_URLS_VALUE = {
  privacyPolicyUrl: `${CANONICAL_ORIGIN}/privacy`,
  termsOfServiceUrl: `${CANONICAL_ORIGIN}/terms`,
} as const

const PUBLISHER_INFO = {
  name: DEFAULT_COMPANY_INFO.agencyName,
  url: CANONICAL_ORIGIN,
} as const

const READ_ONLY_TOOL_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

/**
 * Canonical AI Catalog / ARD v1.0 document served identically at
 * `/.well-known/ai-catalog.json` and `/.well-known/ard.json` (`AC-5`).
 */
export function buildAiCatalogDocument() {
  return {
    specVersion: "1.0",
    host: {
      displayName: DEFAULT_COMPANY_INFO.agencyName,
      identifier: "alramlahtravels.com",
      documentationUrl: `${CANONICAL_ORIGIN}/llms.txt`,
    },
    entries: [
      {
        identifier: "urn:air:alramlahtravels.com:umrah-planner:mcp",
        displayName: "Al Ramlah Umrah and Flight Search MCP",
        description:
          "Stateless read-only Model Context Protocol server exposing live Pakistan-to-Haramain Umrah package searches, Economy group air tickets, verified Makkah and Madinah hotels, Saudi e-visa brackets, Hajj 2027 indicative tiers, and prefilled Custom Umrah and WhatsApp quote handoffs with interactive visual cards.",
        type: "application/mcp-server-card+json",
        url: `${CANONICAL_ORIGIN}/mcp/server-card`,
        version: "1.0.0",
        tags: [
          "umrah",
          "hajj",
          "pakistan",
          "makkah",
          "madinah",
          "flights",
          "mcp",
        ],
        publisher: PUBLISHER_INFO,
        representativeQueries: [
          "Find 15-day Umrah packages departing from Lahore under PKR 350,000",
          "Compare Economy group air tickets from Islamabad to Jeddah next month",
          "Show verified walking-distance hotels near Masjid al-Haram in Makkah",
          "Build a Custom Umrah quote handoff for 2 adults, 1 child, and 1 infant starting in Makkah",
        ],
        extensions: {
          [AI_CATALOG_POLICY_URLS_EXTENSION]: POLICY_URLS_VALUE,
        },
      },
      {
        identifier: "urn:air:alramlahtravels.com:umrah-concierge:a2a",
        displayName: "Al Ramlah Haramain Concierge A2A Agent",
        description:
          "Agent-to-Agent capability descriptor for Al Ramlah Travels' Askari 10 Lahore Cantt pilgrimage planning desk covering Umrah packages, group airfare blocks, verified Haramain hotels, e-visas, and Ziyarat guidance.",
        type: "application/a2a-agent-card+json",
        url: `${CANONICAL_ORIGIN}/.well-known/agent-card.json`,
        version: "1.0.0",
        tags: ["umrah", "concierge", "a2a", "haramain", "lahore"],
        publisher: PUBLISHER_INFO,
        representativeQueries: [
          "Check Saudi Umrah e-visa fees for a 20-day stay versus a 45-day stay in PKR",
          "Find verified Madinah Markaziyah hotels within 300 meters of Masjid an-Nabawi",
          "What Hajj 2027 Maktab options are currently listed for pre-registration?",
        ],
        extensions: {
          [AI_CATALOG_POLICY_URLS_EXTENSION]: POLICY_URLS_VALUE,
        },
      },
      {
        identifier: "urn:air:alramlahtravels.com:umrah-planning:skill",
        displayName: "Pakistan Umrah and Saudi Visa Planning Skill",
        description:
          "Structured Markdown skill guide encoding Al Ramlah Travels' MCP usage, family bed and seat rules, Makkah JED entry airport lock, 30-day vs 90-day visa brackets, Saudi Visa Bio biometrics, Nusuk Rawdah permits, airborne Miqat boundaries, and verified Askari 10 Lahore NAP.",
        type: "application/agent-skills+md",
        url: `${CANONICAL_ORIGIN}/skills/umrah-planning/SKILL.md`,
        version: "1.0.0",
        tags: ["skill", "umrah", "saudi-visa", "nusuk", "miqat", "pakistan"],
        publisher: PUBLISHER_INFO,
        representativeQueries: [
          "Do infants under 2 years count toward hotel beds and vehicle seats in Umrah?",
          "Which airport do Makkah-first Umrah pilgrims from Pakistan land at?",
          "How does the Saudi Visa Bio app fingerprint check work for Pakistani passports?",
          "What are the Nusuk Rawdah permit and airborne Miqat rules for Jeddah flights?",
        ],
        extensions: {
          [AI_CATALOG_POLICY_URLS_EXTENSION]: POLICY_URLS_VALUE,
        },
      },
      {
        identifier: "urn:air:alramlahtravels.com:public-flights-api:openapi",
        displayName: "Al Ramlah Public Umrah Flight Matrix OpenAPI",
        description:
          "OpenAPI 3.1 contract for Al Ramlah Travels' five CDN-cached, read-only public JSON endpoints covering Umrah flight matrices, hotel tier combinations, Economy group air tickets, verified Haramain hotels, and Saudi e-visa / Hajj 2027 reference data in PKR.",
        type: "application/vnd.oai.openapi+json",
        url: `${CANONICAL_ORIGIN}/openapi.json`,
        version: "1.0.0",
        tags: ["openapi", "rest", "umrah", "flights", "hotels", "pkr"],
        publisher: PUBLISHER_INFO,
        representativeQueries: [
          "Query public GET /api/public/group-tickets filtered by Lahore to Jeddah in PKR",
          "List verified Makkah walking-distance hotels via GET /api/public/hotels",
          "Fetch 30-day vs 90-day Saudi Umrah e-visa brackets via GET /api/public/visa-and-hajj",
        ],
        extensions: {
          [AI_CATALOG_POLICY_URLS_EXTENSION]: POLICY_URLS_VALUE,
        },
      },
    ],
  }
}

/**
 * SEP-2127 MCP Server Card served at `/mcp/server-card` (`AC-5`).
 */
export function buildMcpServerCard() {
  return {
    name: "com.alramlahtravels/umrah-travel-mcp",
    displayName: "Al Ramlah Travels",
    version: "1.0.0",
    description:
      "Read-only Streamable HTTP Model Context Protocol server for searching live Pakistan-to-Haramain Umrah packages, Economy group air tickets, verified Makkah and Madinah hotels, Saudi Umrah e-visa brackets, Hajj 2027 indicative tiers, and prefilled Custom Umrah / WhatsApp quote handoffs.",
    icons: [
      {
        src: `${CANONICAL_ORIGIN}/logo-icon.png`,
        mimeType: "image/png",
        sizes: ["320x320"],
      },
      {
        src: `${CANONICAL_ORIGIN}/brand/ai-icon-512.png`,
        mimeType: "image/png",
        sizes: ["512x512"],
      },
      {
        src: `${CANONICAL_ORIGIN}/tiktok-app-icon-1024.png`,
        mimeType: "image/png",
        sizes: ["1024x1024"],
      },
    ],
    transport: {
      type: "streamable-http",
      url: `${MCP_ORIGIN}/mcp`,
    },
    authentication: {
      required: false,
    },
    provider: {
      organization: DEFAULT_COMPANY_INFO.agencyName,
      url: CANONICAL_ORIGIN,
      contactEmail: DEFAULT_COMPANY_INFO.supportEmail,
    },
    documentationUrl: `${CANONICAL_ORIGIN}/llms.txt`,
    tools: [
      {
        name: "search_umrah_packages",
        description:
          "Search live Umrah group flight batches from Pakistan (LHE, KHI, ISB, MUX, SKT, LYP, PEW, UET) with retail PKR occupancy pricing and interactive comparison cards.",
        annotations: READ_ONLY_TOOL_ANNOTATIONS,
      },
      {
        name: "get_umrah_flight_options",
        description:
          "Inspect Makkah and Madinah hotel tier combinations and Sharing/Quad/Triple/Double/Quint PKR fares for a specific Umrah flight package slug.",
        annotations: READ_ONLY_TOOL_ANNOTATIONS,
      },
      {
        name: "search_group_tickets",
        description:
          "Search synced Economy Class group airfare blocks by origin, destination, sector, month, and max adult PKR price with live seat counts and baggage allowances.",
        annotations: READ_ONLY_TOOL_ANNOTATIONS,
      },
      {
        name: "search_haramain_hotels",
        description:
          "Search verified Makkah and Madinah hotels with star ratings, distance to Masjid al-Haram or Masjid an-Nabawi, walking vs 24/7 shuttle access, Google Maps links, and Custom Umrah builder IDs.",
        annotations: READ_ONLY_TOOL_ANNOTATIONS,
      },
      {
        name: "get_umrah_visa_and_hajj_info",
        description:
          "Fetch server-derived Saudi Umrah e-visa brackets (<=30d vs 31-90d fixed PKR), indicative Hajj 2027 Maktab tiers with regulatory disclaimer, Ziyarat sites, and Askari 10 Lahore desk NAP.",
        annotations: READ_ONLY_TOOL_ANNOTATIONS,
      },
      {
        name: "build_pilgrim_quote_handoff",
        description:
          "Validate family bed/seat counts (Infants = 0 beds/0 seats) and Makkah JED entry lock, optionally pull live visa PKR rates, and return a prefilled /custom-umrah URL plus sanitized wa.me handoff link.",
        annotations: READ_ONLY_TOOL_ANNOTATIONS,
      },
    ],
    prompts: [
      {
        name: "plan_family_umrah",
        description:
          "Search live Umrah packages for a family and build a validated Custom Umrah + WhatsApp quote handoff with accurate bed/seat and infant rules.",
      },
      {
        name: "compare_haramain_hotels",
        description:
          "Compare verified Makkah or Madinah hotels by walking vs 24/7 shuttle access and distance from the Haram.",
      },
      {
        name: "find_economy_group_seats",
        description:
          "Search live Economy-only group air ticket blocks across Pakistan-to-Haramain and Gulf corridors.",
      },
      {
        name: "check_umrah_visa_and_hajj",
        description:
          "Retrieve live fixed PKR Saudi Umrah e-visa tiers (<=30d vs 31-90d) and optional indicative Hajj 2027 pre-registration guidance.",
      },
    ],
    resources: [
      {
        uri: "alramlah://guides/saudi-visa-bio",
        title: "Saudi Visa Bio Enrollment Guide",
        mimeType: "text/markdown",
      },
      {
        uri: "alramlah://guides/nusuk-rawdah-permits",
        title: "Nusuk Rawdah Permits Guide",
        mimeType: "text/markdown",
      },
      {
        uri: "alramlah://guides/airborne-miqat",
        title: "Airborne Miqat & Ihram Guide",
        mimeType: "text/markdown",
      },
      {
        uri: "alramlah://guides/askari-10-desk",
        title: "Askari 10 Lahore Desk NAP & Policies",
        mimeType: "text/markdown",
      },
    ],
  }
}

/**
 * A2A Protocol Agent Card served at `/.well-known/agent-card.json` (`AC-5`).
 */
export function buildA2aAgentCard() {
  return {
    name: "Al Ramlah Haramain Concierge",
    description:
      "Read-only pilgrimage discovery and quote-handoff concierge for Al Ramlah Travels (Askari 10, Lahore Cantt, Pakistan). Provides live PKR Umrah flight matrices, Economy group tickets, verified Haramain hotels, Saudi e-visa brackets, Hajj 2027 indicative tiers, and WhatsApp handoffs.",
    url: `${MCP_ORIGIN}/mcp`,
    version: "1.0.0",
    provider: {
      organization: DEFAULT_COMPANY_INFO.agencyName,
      url: CANONICAL_ORIGIN,
    },
    capabilities: {
      streaming: false,
      pushNotifications: false,
    },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain", "application/json"],
    skills: [
      {
        id: "umrah-packages",
        name: "Umrah Package & Flight Matrix Search",
        description:
          "Compare fixed-departure Umrah packages from Pakistan gateways with retail PKR prices by occupancy and hotel distance bands.",
        tags: ["umrah", "packages", "flights", "pkr", "pakistan"],
        examples: [
          "Find 15-day Umrah departures from Lahore in PKR under 350000",
          "List walking-distance Makkah options for a Karachi Umrah flight",
        ],
      },
      {
        id: "group-tickets",
        name: "Economy Group Air Ticket Inventory",
        description:
          "Browse synced Economy Class group airfare blocks across Pakistan, Saudi Arabia, UAE, and Gulf routes with live seats and baggage.",
        tags: ["group-tickets", "economy", "airfare", "jeddah", "madinah"],
        examples: [
          "Search direct group tickets from Lahore to Jeddah",
          "Show Economy group seats from Islamabad to Madinah",
        ],
      },
      {
        id: "haramain-hotels",
        name: "Verified Haramain Hotel Directory",
        description:
          "Discover verified Makkah and Madinah properties with exact meter distances, walking vs shuttle badges, and Live Rate confirmation guidance.",
        tags: ["hotels", "makkah", "madinah", "walking-distance", "shuttle"],
        examples: [
          "Find 5-star walking hotels within 400m of Masjid al-Haram",
          "Compare Madinah Markaziyah shuttle and courtyard hotels",
        ],
      },
      {
        id: "umrah-visa-and-hajj",
        name: "Saudi E-Visa, Hajj 2027 & Ziyarat Info",
        description:
          "Check 30-day vs 90-day Saudi Umrah e-visa fixed PKR tiers, indicative Hajj 2027 Maktab options, Ziyarat sites, and Lahore office contact details.",
        tags: ["visa", "hajj-2027", "ziyarat", "lahore-office"],
        examples: [
          "What is the fixed PKR rate for a 30-day Umrah e-visa?",
          "List verified Makkah and Madinah Ziyarat landmarks",
        ],
      },
      {
        id: "pilgrim-quote-handoff",
        name: "Prefilled Custom Umrah & WhatsApp Handoff",
        description:
          "Enforce family bed/seat rules and Makkah JED entry locks to build verified /custom-umrah deep links and sanitized wa.me concierge messages.",
        tags: ["quote", "handoff", "custom-umrah", "whatsapp"],
        examples: [
          "Prepare a quote link for 2 adults, 1 child, and 1 infant flying from LHE to Makkah first",
        ],
      },
    ],
    documentationUrl: `${CANONICAL_ORIGIN}/llms.txt`,
  }
}

interface OpenApiParameter {
  name: string
  in: "query" | "path"
  required: boolean
  description?: string
  schema: Record<string, unknown>
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function zodQuerySchemaToOpenApiParameters(
  schema: z.ZodObject<z.ZodRawShape>
): OpenApiParameter[] {
  const jsonSchema = z.toJSONSchema(schema, { io: "input" })
  const properties = isPlainRecord(jsonSchema.properties)
    ? jsonSchema.properties
    : {}
  const requiredSet = new Set(
    Array.isArray(jsonSchema.required)
      ? jsonSchema.required.filter((k): k is string => typeof k === "string")
      : []
  )

  return Object.entries(properties).map(([name, rawProp]) => {
    const prop = isPlainRecord(rawProp) ? { ...rawProp } : {}
    delete prop.$schema
    const description =
      typeof prop.description === "string" ? prop.description : undefined
    delete prop.description

    return {
      name,
      in: "query",
      required: requiredSet.has(name),
      ...(description ? { description } : {}),
      schema: prop,
    }
  })
}

const STANDARD_JSON_ERROR_RESPONSES = {
  "400": {
    description: "Invalid query or path parameters.",
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: {
            error: { type: "string" },
          },
          required: ["error"],
        },
      },
    },
  },
  "500": {
    description: "Upstream catalog temporarily unavailable.",
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: {
            error: { type: "string" },
          },
          required: ["error"],
        },
      },
    },
  },
} as const

/**
 * OpenAPI 3.1.0 specification generated from Zod v4 schemas via `z.toJSONSchema(schema, { io: "input" })` (`AC-5`).
 */
export function buildPublicOpenApiDocument() {
  return {
    openapi: "3.1.0",
    info: {
      title: "Al Ramlah Travels Public Umrah & Travel API",
      version: "1.0.0",
      description:
        "CDN-cached, read-only public JSON API for Al Ramlah Travels (Askari 10, Lahore Cantt, Pakistan). All pricing is retail PKR only; wholesale SAR tariffs, vendor net costs, and supplier identifiers are strictly excluded.",
      contact: {
        name: DEFAULT_COMPANY_INFO.agencyName,
        email: DEFAULT_COMPANY_INFO.supportEmail,
        url: CANONICAL_ORIGIN,
      },
    },
    servers: [
      {
        url: CANONICAL_ORIGIN,
        description: "Production apex storefront (CDN-cached, read-only)",
      },
    ],
    paths: {
      "/api/public/umrah-flights": {
        get: {
          operationId: "listPublicUmrahFlights",
          summary: "Search live Umrah group flight batches",
          description:
            "Returns paginated Umrah flight departures from Pakistan with lowest retail PKR prices per occupancy, airline details, preview hotels, and canonical URLs.",
          tags: ["Umrah Packages"],
          parameters: zodQuerySchemaToOpenApiParameters(
            publicUmrahFlightsOpenApiQuerySchema
          ),
          responses: {
            "200": {
              description: "Paginated public Umrah flight matrix results in PKR.",
              content: {
                "application/json": {
                  schema: { type: "object" },
                },
              },
            },
            ...STANDARD_JSON_ERROR_RESPONSES,
          },
        },
      },
      "/api/public/umrah-flights/{slug}/options": {
        get: {
          operationId: "listPublicUmrahFlightOptions",
          summary: "List hotel tier combinations for an Umrah flight",
          description:
            "Returns Makkah and Madinah hotel combinations and retail PKR occupancy fares for a specific Umrah flight package slug.",
          tags: ["Umrah Packages"],
          parameters: [
            {
              name: "slug",
              in: "path",
              required: true,
              description: "Public Umrah flight package slug.",
              schema: { type: "string", minLength: 1, maxLength: 160 },
            },
            ...zodQuerySchemaToOpenApiParameters(
              publicUmrahFlightOptionsOpenApiQuerySchema
            ),
          ],
          responses: {
            "200": {
              description: "Matching hotel combinations and retail PKR fares.",
              content: {
                "application/json": {
                  schema: { type: "object" },
                },
              },
            },
            "404": {
              description: "Flight package slug not found.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      success: { type: "boolean" },
                      error: { type: "string" },
                    },
                  },
                },
              },
            },
            ...STANDARD_JSON_ERROR_RESPONSES,
          },
        },
      },
      "/api/public/group-tickets": {
        get: {
          operationId: "listPublicGroupTickets",
          summary: "Search Economy Class group air tickets",
          description:
            "Returns synced Economy Class group airfare blocks with retail PKR adult/child/infant fares, seat counts, baggage allowances, and corridor canonical URLs. Business and First Class fares are quoted live by the Lahore desk.",
          tags: ["Group Tickets"],
          parameters: zodQuerySchemaToOpenApiParameters(
            publicGroupTicketsQuerySchema
          ),
          responses: {
            "200": {
              description: "Filtered public Economy group ticket blocks.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      tickets: { type: "array", items: { type: "object" } },
                      totalMatching: { type: "integer" },
                      generatedAtIso: { type: "string" },
                      cabinNote: { type: "string" },
                    },
                    required: [
                      "tickets",
                      "totalMatching",
                      "generatedAtIso",
                      "cabinNote",
                    ],
                  },
                },
              },
            },
            ...STANDARD_JSON_ERROR_RESPONSES,
          },
        },
      },
      "/api/public/hotels": {
        get: {
          operationId: "listPublicHaramainHotels",
          summary: "Search verified Makkah and Madinah hotels",
          description: `Returns verified Haramain hotels with canonical detail URLs, Google Maps links, distances in meters, and Custom Umrah builder UUIDs. Standalone hotel stays use "${LIVE_RATE_CONFIRMATION_LABEL}".`,
          tags: ["Hotels"],
          parameters: zodQuerySchemaToOpenApiParameters(
            publicHotelsQuerySchema
          ),
          responses: {
            "200": {
              description: "Filtered verified Makkah and Madinah hotel list.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      hotels: { type: "array", items: { type: "object" } },
                      totalMatching: { type: "integer" },
                      standaloneRateNotice: { type: "string" },
                    },
                    required: [
                      "hotels",
                      "totalMatching",
                      "standaloneRateNotice",
                    ],
                  },
                },
              },
            },
            ...STANDARD_JSON_ERROR_RESPONSES,
          },
        },
      },
      "/api/public/visa-and-hajj": {
        get: {
          operationId: "getPublicVisaAndHajjInfo",
          summary: "Retrieve Saudi Umrah e-visa brackets, Hajj 2027, Ziyarat & office NAP",
          description:
            "Returns fixed PKR Saudi Umrah e-visa brackets (<=30d vs 31-90d), indicative non-binding Hajj 2027 Maktab tiers, verified Makkah/Madinah Ziyarat landmarks, and Askari 10 Lahore Cantt office NAP.",
          tags: ["Visa & Hajj"],
          parameters: zodQuerySchemaToOpenApiParameters(
            publicVisaAndHajjQuerySchema
          ),
          responses: {
            "200": {
              description: "Public visa, Hajj 2027, Ziyarat, and office contact payload.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      topic: { type: "string" },
                      visaRates: { type: "array", items: { type: "object" } },
                      visaBracketRules: { type: "object" },
                      hajjPackages: { type: "array", items: { type: "object" } },
                      hajjDisclaimer: { type: "string" },
                      ziyarat: { type: "array", items: { type: "object" } },
                      office: { type: "object" },
                    },
                    required: [
                      "topic",
                      "visaRates",
                      "visaBracketRules",
                      "hajjPackages",
                      "hajjDisclaimer",
                      "ziyarat",
                      "office",
                    ],
                  },
                },
              },
            },
            ...STANDARD_JSON_ERROR_RESPONSES,
          },
        },
      },
    },
  }
}

/**
 * Agent Skill Markdown served at `/skills/umrah-planning/SKILL.md` (`AC-5`).
 */
export function buildUmrahPlanningSkillMarkdown(): string {
  return [
    "---",
    "name: al-ramlah-umrah-planning",
    "description: Plan Pakistan-to-Haramain Umrah packages, Economy group air tickets, verified Makkah and Madinah hotels, Saudi Umrah e-visas, Hajj 2027 guidance, and prefilled WhatsApp quote handoffs using Al Ramlah Travels' live read-only MCP server.",
    "---",
    "",
    "# Al Ramlah Travels — Umrah & Saudi Visa Planning Skill",
    "",
    "Use this skill whenever a pilgrim traveling from Pakistan (`LHE`, `KHI`, `ISB`, `MUX`, `SKT`, `LYP`, `PEW`, `UET`) or the global Pakistani diaspora asks to compare Umrah packages, Economy group air tickets, verified Makkah/Madinah hotels, Saudi Umrah e-visas, or Hajj 2027 pre-registration.",
    "",
    "## Live MCP Server Connection",
    "",
    `- **Streamable HTTP Endpoint**: \`${MCP_ORIGIN}/mcp\``,
    "- **Authentication**: None required (stateless, read-only, zero PII stored)",
    `- **MCP Server Card**: \`${CANONICAL_ORIGIN}/mcp/server-card\``,
    `- **OpenAPI 3.1 Fallback**: \`${CANONICAL_ORIGIN}/openapi.json\``,
    "",
    "Available read-only MCP tools:",
    "",
    "1. `search_umrah_packages` — Filter live Pakistan-to-Haramain Umrah flight batches in retail PKR (renders interactive comparison card).",
    "2. `get_umrah_flight_options` — Drill into Makkah/Madinah hotel tier options and occupancy fares (`sharing`, `quad`, `triple`, `double`, `quint`) for a package `slug`.",
    "3. `search_group_tickets` — Filter synced Economy Class group airfare blocks by origin, destination, sector, `YYYY-MM` month, and max PKR fare.",
    "4. `search_haramain_hotels` — Find verified Makkah and Madinah hotels with meter distance, walking vs 24/7 shuttle badge, Google Maps link, and `hotelId` UUID.",
    "5. `get_umrah_visa_and_hajj_info` — Retrieve `<=30d` vs `31–90d` Umrah e-visa fixed PKR tiers, indicative Hajj 2027 Maktab options, Ziyarat landmarks, and office NAP.",
    "6. `build_pilgrim_quote_handoff` — Compute bed/seat counts, entry airport lock, live visa tier (when requested), prefilled `/custom-umrah` URL, and sanitized `wa.me` link.",
    "",
    "## Mandatory Domain & Pricing Rules",
    "",
    "- **Family Bed & Seat Accounting**: Count `Adults (12+ yrs) + Children (2–11 yrs)` for hotel beds and vehicle seats. `Infants (< 2 yrs)` require a passport, Saudi e-visa, and infant air ticket, occupy `0` hotel beds and `0` vehicle seats, and must never exceed the adult count (`infants <= adults`).",
    "- **Makkah Entry Airport Lock**: Makkah has no civilian airport. Every Makkah-first itinerary MUST arrive at Jeddah (`JED`, King Abdulaziz International Airport) with a ~75-minute road or Haramain High-Speed Train transfer. Madinah-first itineraries may fly directly into Madinah (`MED`).",
    "- **Saudi Umrah E-Visa Brackets**: Stay duration `<= 30 days` maps to the **Short-Term Umrah Visa** bracket; `31–90 days` maps to the **Long-Term Umrah Visa** bracket. Always quote live PKR tiers from `get_umrah_visa_and_hajj_info` — never invent or hardcode PKR amounts.",
    `- **Standalone Hotels & Volatile Pillars**: Standalone hotel stays, custom flights, transport, and Ziyarat must display \`${LIVE_RATE_CONFIRMATION_LABEL}\` until confirmed by the Lahore quoting desk.`,
    "- **Synced Group Tickets Are Economy Only**: Never present synced group tickets as Business or First Class. Direct Business/First Class, same-day, or multi-city inquiries to the Askari 10 Lahore desk.",
    "- **Hajj 2027 Regulatory Disclaimer**: All Hajj 2027 Maktab `A+`, `A`, `B`, and `C` figures are indicative and non-binding, subject to official Saudi Ministry of Hajj & Umrah and Pakistan Ministry of Religious Affairs (MORA) quota and tariff announcements.",
    "",
    "## Pilgrim Readiness Checklists",
    "",
    "- **Saudi Visa Bio**: Pakistani pilgrims enroll passport NFC chip + fingerprints using the Saudi Visa Bio smartphone app before visa issuance (children under 6 and adults 80+ qualify for standard exemptions; verify latest rules before departure).",
    "- **Nusuk Rawdah Permits**: Book Rawdah (Riyadh al-Jannah) slots in Madinah via the official Nusuk app (scheduled track or instant track inside geofence); note dedicated Ladies Gate 25 entry lanes.",
    "- **Airborne Miqat**: Direct flights to Jeddah (`JED`) cross **Yalamlam** (or **Qarn al-Manazil** depending on routing) roughly 20–30 minutes before landing — wear Ihram before boarding from Pakistan and make Niyyah when the crew announces Miqat. Madinah-first (`MED`) pilgrims enter Ihram later at **Dhul-Hulayfah (Abyar Ali)** before departing for Makkah.",
    "",
    "## Prefilled Custom Umrah Deep-Link Parameters",
    "",
    `Only emit these supported query keys on \`${CANONICAL_ORIGIN}/custom-umrah\`:`,
    "",
    "- `preset`, `departureCity`, `citySequence`, `hotelId` (single verified hotel UUID), `arrivalDate`, `departureDate`, `nights`, `adults`, `children`, `infants`, `includeZiyarat`, `ziyaratCity`, `utm_source=ai_mcp`, `utm_medium=agent`",
    "",
    "## Verified Lahore Headquarters (NAP)",
    "",
    `- **Agency**: ${DEFAULT_COMPANY_INFO.agencyName} (سفريات الرملة)`,
    `- **Address**: ${DEFAULT_COMPANY_INFO.officeAddress}`,
    `- **Primary WhatsApp & Hotline**: ${DEFAULT_COMPANY_INFO.primaryWhatsapp} (https://wa.me/923274029701)`,
    `- **Secondary Reservations**: ${DEFAULT_COMPANY_INFO.secondaryPhone}`,
    `- **Email**: ${DEFAULT_COMPANY_INFO.supportEmail}`,
    `- **Hours**: ${DEFAULT_COMPANY_INFO.workingHours}`,
    `- **Website**: ${CANONICAL_ORIGIN}`,
    "",
  ].join("\n")
}
