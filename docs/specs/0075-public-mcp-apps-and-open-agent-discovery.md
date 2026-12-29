# 0075. Public MCP Apps Server and Open Agent Discovery Surface

**Date**: 2026-12-28
**Status**: In Progress
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #100
**Constitutional Invariants**: `CONST-SEO-01`, `CONST-SEO-03`, `CONST-SEO-06`, `CONST-SEC-04`, `CONST-UI-01`, `CONST-UI-04`, `CONST-DOM-03`, `CONST-DOM-04`, `CONST-DOM-05`, `CONST-DOM-09`
**Owned Paths (Touch Boundary)**:
- `web/app/api/public/**`
- `web/app/.well-known/**`
- `web/app/mcp/**`
- `web/app/openapi.json/**`
- `web/app/skills/**`
- `web/app/llms-full.txt/**`
- `web/lib/seo/**`
- `web/next.config.ts`
- `web/public/llms.txt`
- `web/tests/unit/spec-0075-*.test.ts`
- `mcp/**`
**UI Surface Mode**: Persuade

---

## Summary

Al Ramlah Travels will launch a dedicated, read only Model Context Protocol (MCP, the open protocol AI assistants use to call live tools) server in a sibling repository (`mcp/`, deployed to Vercel at `https://mcp.alramlahtravels.com/mcp`) with three interactive ChatGPT and Claude visual cards, backed by five edge cached public JSON routes on `alramlahtravels.com`. On the main domain, we will also publish a unified open agent discovery layer (`/.well-known/ai-catalog.json`, `/.well-known/ard.json`, `/.well-known/agent-card.json`, `/mcp/server-card`, `/openapi.json`, `/skills/umrah-planning/SKILL.md`, `/llms-full.txt`, and homepage `Link` headers) while leaving `web/app/robots.ts` completely untouched so existing SEO rules stay intact. This design avoids throwaway rewrite phases, keeps Next.js builds clean, protects the Aiven PostgreSQL `max=1` connection pool from AI burst traffic, and routes pilgrims into verified `/custom-umrah` and WhatsApp booking handoffs.

---

## Context

AI search and answer engines already represent Al Ramlah Travels' fastest growing discovery and conversion channel, driving half of recent tracked pilgrim inquiries and nearly a third of branded and non branded search clicks even without a registered MCP server, an Agent to Agent (A2A) card, or an AI Catalog manifest. Today, AI assistants must scrape raw HTML pages, cannot filter live Umrah flight matrices or verified Makkah and Madinah hotel distances cleanly, and cannot display rich interactive comparison cards inside ChatGPT or Claude.

Several hard operational forces constrain how this must be built. First, `web/` runs Next.js `16.4.6` on Vercel (`sin1`) against an Aiven PostgreSQL instance capped at `max=1` connection per serverless function (`CONST-SEC-08`, Spec 0052). Any AI crawler spike or interactive MCP traffic hitting PostgreSQL directly can trigger `53300` connection exhaustion on the storefront. Second, `web/app/robots.ts` disallows `/api/` and `web/proxy.ts` stamps `X-Robots-Tag: noindex, nofollow` on `/api/*`, so public agent discovery descriptors and MCP endpoints cannot sit under `/api/`. Third, `CONST-SEO-03` and `CONST-SEC-04` strictly forbid ever serializing wholesale SAR hotel tariffs, vendor net PKR costs, raw supplier names, or unmasked vendor codes to public clients. Finally, the team wants to build directly toward the final production architecture from day one rather than shipping a temporary data only server and rewriting it later for interactive ChatGPT and Claude UI Views.

---

## Requirements

**User stories**:
- As a pilgrim using ChatGPT, Claude, Cursor, or another MCP client, I want to search live Umrah packages, group air tickets, and verified Makkah and Madinah hotels in PKR with interactive cards so that I can compare options and jump straight into a prefilled quote or WhatsApp conversation with the Askari 10 Lahore desk.
- As an automated AI finder or enterprise agent gateway (Google, SAP, AWS, GitHub, Chrome Lighthouse), I want a single standards compliant discovery catalog on `alramlahtravels.com` pointing to live HTTP 200 descriptors so that I can index Al Ramlah's capabilities reliably without scraping.
- As the agency owner, I want AI traffic completely isolated from the Aiven PostgreSQL connection pool, free of wholesale cost leaks, and tracked anonymously inside our existing US PostHog project without adding new paid infrastructure.

**Acceptance criteria**:
- **AC-1**: When an HTTP client queries `GET /api/public/group-tickets`, `GET /api/public/hotels`, or `GET /api/public/visa-and-hajj` on `alramlahtravels.com` (alongside existing `/api/public/umrah-flights` and `/api/public/umrah-flights/[slug]/options`), the system shall validate query parameters with Zod, return HTTP 200 JSON strictly stripped of all wholesale SAR, vendor net PKR, and raw supplier fields (`CONST-SEO-03`), and emit public CDN cache headers (`Cache-Control: public, s-maxage=60, stale-while-revalidate=300` on `/api/public/group-tickets` for fresher seat counts; `public, s-maxage=300, stale-while-revalidate=1800` on `/api/public/hotels` and `/api/public/visa-and-hajj`).
- **AC-2**: When an MCP client calls `POST https://mcp.alramlahtravels.com/mcp` (`tools/list` or `tools/call`), the stateless `mcp-use` v2 server (configured with `basePath: "/mcp"`, `cors: { origin: "*" }`, `skills: false`, singleton cold start `initPromise` calling `server.__primeViews(manifest.views, { projectRoot: process.cwd(), buildId: manifest.buildId })`, and `/api/mcp` path normalization) shall expose exactly six read only tools (`search_umrah_packages`, `get_umrah_flight_options`, `search_group_tickets`, `search_haramain_hotels`, `get_umrah_visa_and_hajj_info`, and `build_pilgrim_quote_handoff`), each annotated with `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, and `openWorldHint: false`, reading exclusively from `alramlahtravels.com/api/public/*` with zero direct database connections.
- **AC-3**: When ChatGPT, Claude, or an MCP Apps compatible host invokes `search_umrah_packages`, `search_group_tickets`, or `search_haramain_hotels`, the server shall return matching schema validated `structuredContent` (stripping `dateStrip` and `facets` from Umrah flights and capping `pageSize <= 10`) bound to one of three `--inline` compiled SEP-1865 Views (`umrah-packages`, `group-tickets`, `haramain-hotels`, MIME `text/html;profile=mcp-app`, declaring `view.csp.resourceDomains` for `https://r2.alramlahtravels.com`, `https://assets.alramlahtravels.com`, and `https://alramlahtravels.com`) styled in Al Ramlah's light Haramain palette (`#0A2433`, `#FAF9F6`, `#D4B06A`, `#8A6420` text gold, `tabular-nums`) with working prefilled `/custom-umrah` and `wa.me` handoff links.
- **AC-4**: When `build_pilgrim_quote_handoff` is called, the system shall enforce Al Ramlah domain rules (`Adults + Children` for bed and seat count, `Infants` equal to `0` beds and `0` seats and clamped `<= adults`, Makkah first entry locked to `JED`, fixed retail visa tiers fetched live from `/api/public/visa-and-hajj` when visa info is requested or falling back to `<=30d` vs `31-90d` bracket classification without hardcoded PKR numbers, `"Live Rate Confirmation"` for standalone hotels, indicative disclaimer for Hajj 2027) and return a prefilled `/custom-umrah` URL using only the exact `PlannerUrlHydrator` parameters (`preset`, `departureCity`, `citySequence`, optional single UUID `hotelId`, `arrivalDate`, `departureDate`, `nights`, `adults`, `children`, `infants`, `includeZiyarat`, `ziyaratCity`, `utm_source=ai_mcp`, `utm_medium=agent`) plus a sanitized `https://wa.me/923274029701?text=...` link without persisting PII or mutating PostgreSQL.
- **AC-5**: When an agent or Lighthouse probes `alramlahtravels.com`, the system shall serve ONE canonical `application/ai-catalog+json` document (`specVersion: "1.0"`, `host`, 4 live entries with slash free `urn:air` identifiers, `displayName`, 3 to 4 `representativeQueries`, per entry `extensions["https://ai-catalog.org/extensions/policy-urls"]`, zero `collections`) at both `/.well-known/ai-catalog.json` and `/.well-known/ard.json`, advertise both plus `/openapi.json` via homepage RFC 8288 HTTP `Link` headers (omitting invalid `<link>` tags inside nested layout bodies), and serve live HTTP 200 descriptors at `/mcp/server-card`, `/.well-known/agent-card.json`, `/openapi.json` (generated via Zod v4 `z.toJSONSchema(schema, { io: "input" })`), `/skills/umrah-planning/SKILL.md`, cleaned `/llms.txt`, and `/llms-full.txt`.
- **AC-6**: While all new discovery routes are live, `web/app/robots.ts` shall remain untouched (omitting `Content-Signal` to protect existing RFC 9309 SEO behavior), and every public agent discovery path (`/.well-known/*`, `/mcp/server-card`, `/openapi.json`, `/skills/umrah-planning/SKILL.md`, `/llms.txt`, `/llms-full.txt`) shall sit outside the `/api/` disallowed prefix so all allowed crawlers and AI agents can fetch them freely.
- **AC-7**: While `mcp/` runs locally on Windows or in production on Vercel, Windows safe Node runner scripts (`mcp/scripts/run-cli.mjs`) and runtime bootstrap (`globalThis.__MCP_USE_ANONYMIZED_TELEMETRY__ = false`, `MCP_USE_ANONYMIZED_TELEMETRY=false`, `DO_NOT_TRACK=1`) shall prevent any outbound calls to `eu.i.posthog.com`, every completed tool call shall optionally emit an anonymous `mcp_tool_called` event (`tool_name`, `client_name`, `latency_ms`, `result_count`, `is_error`, zero PII) to Al Ramlah's US PostHog project, and Hono HTTP middleware on `/mcp` shall enforce per instance IP rate limiting (60 requests per minute using `x-vercel-forwarded-for`, `x-real-ip`, or first `x-forwarded-for` hop) plus an 8 second upstream fetch timeout.
- **AC-8**: While upstream `alramlahtravels.com/api/public/*` returns `5xx`, invalid JSON, or times out after 8 seconds, the affected MCP tool shall return `{ isError: true, content: [...] }` with NO `structuredContent` (so `mcp-use` skips mounting a broken View) and a clear model readable message directing the pilgrim to `https://wa.me/923274029701` and `https://alramlahtravels.com` without exposing stack traces, internal URLs, or secrets.

---

## Options considered

### Option 1: Isolated `mcp-use` v2 sibling repository (`mcp/`) on Vercel with `--inline` Views plus open discovery in `web/`

Create a standalone sibling Git repository at `c:\dev\al-ramlah-travels\mcp\` using `mcp-use@2.14.0` deployed as a separate Vercel project at `https://mcp.alramlahtravels.com/mcp`. Add three lightweight CDN cached public JSON endpoints and the complete open agent discovery layer inside `web/`.

**Pros**:
- Delivers both read only MCP tools and interactive ChatGPT and Claude SEP-1865 Views from day one with zero throwaway rewrite.
- Supports `mcp-use build --inline`, preventing post deploy asset 404 failures inside ChatGPT cached HTML shells.
- Keeps Vite 8, `@mcp-use/cli`, and `@mcp-use/inspector` completely out of `web/package.json` and `web/next.config.ts`.
- Completely decouples AI traffic from Aiven PostgreSQL `max=1` pools because `mcp/` only reads Vercel CDN cached public JSON.

**Cons**:
- Requires operating a second Vercel project and custom subdomain (`mcp.alramlahtravels.com`) plus a sibling Git repository.
- Adds a small network hop from `mcp/` to `alramlahtravels.com/api/public/*` (mitigated by co locating both in Vercel `sin1` and edge caching).

### Option 2: Data only MCP inside `web/app/mcp/route.ts` using raw `@modelcontextprotocol/server` v2

Mount a stateless JSON RPC handler directly inside `web/` with zero external deployment and zero interactive UI Views.

**Pros**:
- Smallest initial footprint, single Vercel project, zero extra subdomain or repository.
- No Vite widget pipeline and no `mcp-use` telemetry to disable.

**Cons**:
- Provides no interactive ChatGPT or Claude visual comparison cards, which forces a future rewrite into `mcp-use` or hand rolled `@modelcontextprotocol/ext-apps` bundling.
- Shares the same serverless function runtime and Aiven PostgreSQL pool directly with storefront pages unless strictly edge cached.

### Option 3: Embed `mcp-use/next` (`withMcpUse`) directly inside `web/`

Wrap `web/next.config.ts` with `withMcpUse` and serve `mcp-use` plus Views from `web/app/mcp/[[...path]]/route.ts`.

**Pros**:
- Single repository and single apex deployment with interactive Views.

**Cons**:
- Spawns a `mcp-use build` child process on every `next.config` evaluation and requires restarting `next dev` after MCP edits.
- Forces `@mcp-use/cli`, `@mcp-use/inspector`, and `vite@8.1.6` into `web/` runtime dependencies and does not expose `--inline` view bundling in `withMcpUse`.
- Collides with `web/db/index.ts` fail closed checks during Vite SSR binding validation and complicates `withSentryConfig` and `output: "standalone"` tracing.

---

## Decision

**Chosen option**: Option 1: Isolated `mcp-use` v2 sibling repository (`mcp/`) on Vercel with `--inline` Views plus open discovery in `web/`

We will build `mcp/` directly in a sibling Git repository deployed at `https://mcp.alramlahtravels.com/mcp` using `mcp-use@2.14.0` with `--inline` Views and telemetry disabled, backed by five CDN cached public JSON endpoints and a complete, zero vaporware open agent discovery layer on `alramlahtravels.com` (basis: `services/mcp-use` v2.14.0 source inspection, `services/ai-catalog` v0.9 RC specification, and `web/docs/CONSTITUTION.md` `CONST-SEO-03` and `CONST-SEC-08`).

**Implementation skills**: `mcp-apps-builder` (`mcp-use/mcp-use`, `web/.agents/skills/mcp-apps-builder/`) · `seo-agentic` (`AgriciDaniel/seo-agentic`, `web/.agents/skills/seo-agentic/`) · `ponytail` (`web/.agents/skills/ponytail/`) · `architect` (`web/.agents/skills/architect/`) · `develop` (`web/.agents/skills/develop/`) · `test` (`web/.agents/skills/test/`)

---

## Rationale

The engineer wants to avoid shipping a temporary data only MCP server only to rewrite it once interactive ChatGPT and Claude UI cards are needed. Among the two architectures that support interactive Views, embedding `mcp-use/next` inside `web/` introduces severe Next.js 16 build fragility (child process Vite builds on every config load, missing `--inline` bundling that breaks cached ChatGPT views after redeploys, and non optional CLI and Inspector dependencies) while exposing our `max=1` Aiven PostgreSQL pool directly to agent traffic (basis: `services/mcp-use` `next/config.ts` and `migration.mdx`, plus `web/db/index.ts`).

Isolating `mcp/` as a sibling Vercel project mirrors our existing workspace layout (`web/` and `content/`), unlocks `mcp-use build --inline` cleanly, keeps `web/` lean, and forces every MCP tool through CDN cached wholesale stripped `/api/public/*` JSON contracts (basis: workspace topology in `AGENTS.md` and `CONST-SEO-03`).

Two smaller standards tradeoffs are settled here directly rather than deferred:
- **`specVersion: "1.0"` inside `/.well-known/ai-catalog.json` and `/.well-known/ard.json`**: chosen over `"0.9"` so Chrome Lighthouse 13.5+ (`ard-schema`) and ARD v0.91 finders pass with zero warnings while matching the finalized v1.0 target in `services/ai-catalog` guides (runner up: literal `"0.9"`, which triggers a Lighthouse warning) (basis: `services/ai-catalog` `specification/ai-catalog.md` and `web/.agents/skills/seo/scripts/agentic_check.py`).
- **Slash free `urn:air` identifiers (`urn:air:alramlahtravels.com:<name>:<kind>`) and `application/agent-skills+md` for `/skills/umrah-planning/SKILL.md`**: slash free URNs satisfy both `ADR-0030` and Lighthouse's strict regex simultaneously; `+md` follows `ADR-0014` and passes Lighthouse at `0.9` with a single harmless type warning (runner up: `.zip` archive with `+zip`, which adds unnecessary build packaging for one markdown skill) (basis: `services/ai-catalog` `adr/0014` and `adr/0030`).

---

## Feature design

**Data model sketch**:
No PostgreSQL schema changes or Drizzle migrations are required. All endpoints read existing persisted tables strictly through existing cached, wholesale stripped public loaders in `web/lib/seo/public-queries.ts` and `web/lib/umrah/flight-matrix-engine.ts`:
- `PublicUmrahFlightBoardDto` (from `queryPublicUmrahFlightBoard`): paginated flight cards (`ART-` batch codes, departure dates, airline, Makkah and Madinah preview hotel, lowest positive retail PKR per occupancy, canonical URL).
- `PublicGroupTicketDto` (from `getPublicGroupTickets`): Economy group air ticket blocks projected strictly from verified DTO fields (`ticketCode` masked, `category`, `sector`, `originCode`, `destinationCode`, `outboundDate`, `outboundTime`, `returnDate`, `returnTime`, `isRoundTrip`, `outboundFlightNumber`, `returnFlightNumber`, `isDirect`, `stopsCount`, `viaAirportCode`, `airlineName` derived from `airline?.name ?? airlineNameSnapshot`, `airlineIataCode`, `baggageAllowance`, `allowsChildren`, `allowsInfants`, `adultPricePkr`, `childPricePkr`, `infantPricePkr`, `seatsRemaining`, `status`, plus `canonicalUrl` derived via corridor slug helper or `/group-tickets`).
- `PublicHotelDto` (from `getPublicHotelsCatalog`, filtered strictly to `isVerified === true` via `deduplicateVerifiedHotels`): `id` (UUID required by `PlannerUrlHydrator` `hotelId`), `name`, `city`, `starRating`, `distanceMeters`, `distanceLabel`, `accessType`, `googleMapsUrl`, `imageUrl`, and `canonicalUrl` derived strictly via `buildHotelDetailPath(hotel.city, hotel.name)` from `web/lib/domain/hotel-canonical.ts`.
- `PublicVisaAndHajjDto` (composite from `getPublicVisaRates`, `getPublicHajjPackages`, `getPublicZiyaratCatalog`, and `DEFAULT_COMPANY_INFO`): fixed PKR visa tiers (`<=30d` vs `31-90d`), indicative Hajj 2027 tiers with non binding disclaimer, verified Makkah and Madinah Ziyarat sites, and Lahore office NAP.
- `PilgrimQuoteHandoffDto` (computed in `mcp/`): validated traveler counts (`adults` 1..30, `children` 0..20, `infants` 0..10 clamped `<= adults`), derived `bedAndSeatCount`, derived `entryAirport`, optional live visa PKR bracket from `/api/public/visa-and-hajj`, prefilled `customUmrahUrl` (strictly using `PlannerUrlHydrator` query keys: `preset`, `departureCity`, `citySequence`, single optional UUID `hotelId`, `arrivalDate`, `departureDate`, `nights`, `adults`, `children`, `infants`, `includeZiyarat`, `ziyaratCity`, `utm_source=ai_mcp`, `utm_medium=agent`), sanitized `whatsappUrl`, and human readable summary notes.

**AI Catalog canonical inventory (`/.well-known/ai-catalog.json` & `/.well-known/ard.json`)**:
- `specVersion`: `"1.0"`
- `host`: `{ displayName: "Al Ramlah Travels", identifier: "alramlahtravels.com", documentationUrl: "https://alramlahtravels.com/llms.txt" }`
- Every entry includes `extensions["https://ai-catalog.org/extensions/policy-urls"]`: `{ privacyPolicyUrl: "https://alramlahtravels.com/privacy", termsOfServiceUrl: "https://alramlahtravels.com/terms" }` and 3 to 4 natural language `representativeQueries`:

| `identifier` | `displayName` | `type` | `url` |
|---|---|---|---|
| `urn:air:alramlahtravels.com:umrah-planner:mcp` | Al Ramlah Umrah and Flight Search MCP | `application/mcp-server-card+json` | `https://alramlahtravels.com/mcp/server-card` |
| `urn:air:alramlahtravels.com:umrah-concierge:a2a` | Al Ramlah Haramain Concierge A2A Agent | `application/a2a-agent-card+json` | `https://alramlahtravels.com/.well-known/agent-card.json` |
| `urn:air:alramlahtravels.com:umrah-planning:skill` | Pakistan Umrah and Saudi Visa Planning Skill | `application/agent-skills+md` | `https://alramlahtravels.com/skills/umrah-planning/SKILL.md` |
| `urn:air:alramlahtravels.com:public-flights-api:openapi` | Al Ramlah Public Umrah Flight Matrix OpenAPI | `application/vnd.oai.openapi+json` | `https://alramlahtravels.com/openapi.json` |

**API surface**:

| Endpoint / Tool | Method / Surface | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/public/umrah-flights` (existing) | `GET` (`web/`) | `departureCities`, `dateWindow`, `durations`, `roomType`, `maxPricePkr`, `hotelSearch`, `page`, `pageSize` (all opt) | Paginated `UmrahBoardResultDto` | Public (CDN cached) | `400` invalid Zod query, `500` server error |
| `/api/public/umrah-flights/[slug]/options` (existing) | `GET` (`web/`) | `slug` (req), `departureId`, `roomType`, `hotelSearch`, `maxPricePkr`, `makkahDistanceBands`, `madinahDistanceBands`, `sort`, `offset`, `limit` (opt) | `{ success, flight, totalMatching, options }` in PKR | Public (CDN cached) | `400` invalid params, `404` slug missing |
| `/api/public/group-tickets` (new) | `GET` (`web/`) | `origin`, `destination`, `sector`, `month`, `maxPricePkr`, `limit` (`<=50`, default `10`) | `{ tickets, totalMatching, generatedAtIso, cabinNote }` (projected from `PublicGroupTicketDto`) | Public (CDN cached 1m/5m) | `400` invalid query, `500` loader error |
| `/api/public/hotels` (new) | `GET` (`web/`) | `city` (`makkah` \| `madinah`, opt), `q`, `accessType` (`walking` \| `shuttle`), `maxDistanceMeters`, `starRating`, `limit` (`<=50`, default `10`) | `{ hotels, totalMatching, standaloneRateNotice }` (includes UUID `id` and `buildHotelDetailPath` URL) | Public (CDN cached 5m/30m) | `400` invalid query, `500` loader error |
| `/api/public/visa-and-hajj` (new) | `GET` (`web/`) | `topic` (`all` \| `visa_30d` \| `visa_90d` \| `hajj_2027` \| `ziyarat` \| `office_contact`, opt) | `{ visaRates, hajjPackages, hajjDisclaimer, ziyarat, office }` | Public (CDN cached 5m/30m) | `400` invalid topic, `500` loader error |
| `/.well-known/ai-catalog.json` & `/.well-known/ard.json` (new) | `GET` (`web/`) | None | Canonical `application/ai-catalog+json` inventory (4 live entries) | Public (CDN cached 1h) | None (static computed JSON) |
| `/mcp/server-card` (new) | `GET` (`web/`) | None | SEP-2127 MCP Server Card JSON (`application/mcp-server-card+json`) pointing to `https://mcp.alramlahtravels.com/mcp` | Public (CDN cached 1h) | None |
| `/.well-known/agent-card.json` (new) | `GET` (`web/`) | None | A2A Agent Card JSON (`application/a2a-agent-card+json`) | Public (CDN cached 1h) | None |
| `/openapi.json` (new) | `GET` (`web/`) | None | OpenAPI 3.1 JSON generated from the 5 public Zod query schemas (`z.toJSONSchema(schema, { io: "input" })`) | Public (CDN cached 1h) | None |
| `/skills/umrah-planning/SKILL.md` (new) | `GET` (`web/`) | None | Agent Skill markdown (`text/markdown; charset=utf-8`) | Public (CDN cached 1h) | None |
| `/llms-full.txt` (new) | `GET` (`web/`) | None | Expanded live text directory (`text/plain; charset=utf-8`) summarizing gateways, hotels, visa brackets, Hajj 2027, NAP | Public (CDN cached 1h) | `500` graceful fallback to static NAP |
| `https://mcp.alramlahtravels.com/mcp` (new) | `POST` / `GET` / `DELETE` / `OPTIONS` (`mcp/`) | JSON RPC MCP 2026-07-28 + legacy stateless; 6 read only tools (`cors: { origin: "*" }`, `skills: false`, singleton `initPromise`) | `CallToolResult` (`content` + `structuredContent` + SEP-1865 `--inline` View resources with `view.csp.resourceDomains`) | Public + Hono 60 req/min IP guard | `429` rate limit, `isError: true` (no `structuredContent`) on upstream timeout/error |
| `https://mcp.alramlahtravels.com/server-card` (redirect) | `GET` (`mcp/` `vercel.json`) | None | `308` permanent redirect to `https://alramlahtravels.com/mcp/server-card` (zero duplicate file drift) | Public | None |

**Value Sourcing**:

| Action / Surface | Value produced / displayed | Authoritative source |
|---|---|---|
| `search_umrah_packages` & `umrah-packages` View | Departure dates, masked `ART-` ref, airline, Makkah/Madinah hotel names, walking/shuttle badge, retail PKR prices, canonical `/umrah-packages/...` URL (with `dateStrip` and `facets` stripped and `pageSize <= 10`) | `GET https://alramlahtravels.com/api/public/umrah-flights` (`queryPublicUmrahFlightBoard`, wholesale stripped per `CONST-SEO-03`) |
| `get_umrah_flight_options` | Per flight hotel tier combinations and Quad/Triple/Double/Quint/Sharing retail PKR fares filtered by `departureId`, `roomType`, `hotelSearch`, `maxPricePkr`, distance bands, and `sort` | `GET https://alramlahtravels.com/api/public/umrah-flights/[slug]/options` |
| `search_group_tickets` & `group-tickets` View | Route (`originCode` to `destinationCode`), `outboundDate`, `returnDate`, `outboundFlightNumber`, `airlineName` (`airline?.name ?? airlineNameSnapshot`), baggage, seats remaining, Economy PKR fare, corridor `canonicalUrl`, live Business/First Class desk note | `GET https://alramlahtravels.com/api/public/group-tickets` (`getPublicGroupTickets`) + corridor slug helper + `AGENTS.md` Economy only group ticket rule |
| `search_haramain_hotels` & `haramain-hotels` View | Verified Makkah/Madinah hotel `id` (UUID), name, star rating, meters from Haram/Nabawi, walking vs shuttle access, Google Maps link, `imageUrl`, `canonicalUrl` (`buildHotelDetailPath`), `"Live Rate Confirmation"` standalone notice | `GET https://alramlahtravels.com/api/public/hotels` (`getPublicHotelsCatalog` filtered to `isVerified === true`, `web/lib/domain/hotel-canonical.ts`) + `LIVE_RATE_CONFIRMATION_LABEL` (`CONST-DOM-03`) |
| `get_umrah_visa_and_hajj_info` | 30 day vs 90 day fixed PKR visa rates, Hajj 2027 indicative tiers + non binding disclaimer, Ziyarat sites, Askari 10 Lahore desk phone/address | `GET https://alramlahtravels.com/api/public/visa-and-hajj` (`getPublicVisaRates`, `getPublicHajjPackages`, `getPublicZiyaratCatalog`, `DEFAULT_COMPANY_INFO`, `CONST-DOM-04`, `CONST-DOM-09`) |
| `build_pilgrim_quote_handoff` | `bedAndSeatCount`, `totalPassports`, `entryAirport`, optional live visa PKR tier (from `/api/public/visa-and-hajj` when visa pricing is requested, else `<=30d` vs `31-90d` bracket only), prefilled `customUmrahUrl` (`PlannerUrlHydrator` exact keys + `utm_source=ai_mcp&utm_medium=agent`), sanitized `whatsappUrl` | Zod inputs + `web/components/planner/planner-context.tsx` `parsePlannerUrlPrefill` contract + `CONST-DOM-05` + `GET /api/public/visa-and-hajj` (optional live visa lookup) + `DEFAULT_COMPANY_INFO.primaryWhatsapp` (`+923274029701`) |
| `/.well-known/ai-catalog.json` & `/ard.json` | `specVersion: "1.0"`, `host`, 4 entries (`urn:air`, `displayName`, `type`, `url`, 3 to 4 `representativeQueries`, `policy-urls`) | Single canonical builder `web/lib/seo/ai-catalog.ts` (`CANONICAL_ORIGIN`, `MCP_ORIGIN`) |
| PostHog `mcp_tool_called` event | `tool_name`, `client_name`, `latency_ms`, `result_count`, `is_error` | `mcp-use` `server.on("mcp:tools/call:complete", ...)` runtime hook (zero user arguments or PII) |

**Key invariants**:
- Zero wholesale SAR, vendor net PKR, raw supplier IDs, or unmasked vendor codes ever serialize in any public API, OpenAPI document, MCP tool response, or View payload (`CONST-SEO-03`, `CONST-SEC-04`).
- `mcp/` contains zero PostgreSQL driver imports (`pg`, `drizzle-orm`, `@neondatabase/serverless`) and zero database credentials (`CONST-SEC-08`).
- Every View bound tool declares a strict Zod `outputSchema` and returns matching `structuredContent`; all three Views compile with `mcp-use build --inline` and honor the light Haramain palette (`CONST-UI-01`, `CONST-UI-04`).
- Every entry in `/.well-known/ai-catalog.json` and `/.well-known/ard.json` maps to a live HTTP 200 endpoint; zero `collections` field; slash free `urn:air` identifiers; valid RFC 8785 JCS JSON.
- `MCP_USE_ANONYMIZED_TELEMETRY=false` and `DO_NOT_TRACK=1` are enforced in `mcp/` runtime bootstrap and scripts so zero outbound calls go to `eu.i.posthog.com`.

**Security model**:
- Entire surface is unauthenticated, strictly read only (`GET` in `web/`; `POST`/`GET`/`DELETE` read only tools in `mcp/`), and accepts zero personal data (no passport numbers, phone numbers, emails, or bookings stored through MCP).
- All query strings and tool inputs are validated with strict Zod v4 schemas (bounded lengths, integer limits capped at `<=50`, prototype pollution key rejection).
- Upstream fetches in `mcp/` only allow `ALRAMLAH_PUBLIC_BASE_URL` (strict origin pin, zero user controlled URLs to prevent SSRF) with an 8 second `AbortController` timeout.
- Per instance sliding window rate guard in `mcp/` (60 requests per minute per client IP) returns HTTP 429 / MCP error cleanly; upstream `web/app/api/public/*` responses are edge cached (`s-maxage=300, stale-while-revalidate=1800`) to absorb bursts without touching Aiven PostgreSQL.

**Configuration required**:
- `web/` (optional override): `NEXT_PUBLIC_MCP_ORIGIN` (defaults to `https://mcp.alramlahtravels.com`).
- `mcp/` (Vercel project env vars):
  - `ALRAMLAH_PUBLIC_BASE_URL`: upstream public storefront origin (default `https://alramlahtravels.com`).
  - `MCP_URL`: canonical public MCP base URL (`https://mcp.alramlahtravels.com`).
  - `MCP_USE_ANONYMIZED_TELEMETRY`: set to `false` (mandatory opt out of `mcp-use` PostHog EU telemetry).
  - `DO_NOT_TRACK`: set to `1` (disables CLI telemetry in CI and builds).
  - `POSTHOG_PROJECT_API_KEY` (optional): Al Ramlah US PostHog project key for anonymous `mcp_tool_called` events.
  - `POSTHOG_HOST` (optional): defaults to `https://us.i.posthog.com`.

**Critical test scenarios**:
- Happy path (public APIs and redaction): querying `/api/public/group-tickets`, `/api/public/hotels`, and `/api/public/visa-and-hajj` returns Zod valid PKR payloads with CDN cache headers and zero forbidden wholesale keys, verifies **AC-1**.
- Happy path (MCP tools and inline Views): invoking `tools/list` and all 6 tools via stateless `server.fetch` returns `readOnlyHint: true`, schema valid `structuredContent`, and inline `text/html;profile=mcp-app` resources for all 3 Views, verifies **AC-2**, **AC-3**.
- Domain math and handoff accuracy: calling `build_pilgrim_quote_handoff` with 2 adults, 1 child, 1 infant, Makkah first returns `bedAndSeatCount: 3`, `totalPassports: 4`, `entryAirport: "JED"`, UTM tagged `/custom-umrah` URL, and sanitized `wa.me` URL, verifies **AC-4**.
- Open discovery dual validation: validating `/.well-known/ai-catalog.json` and `/.well-known/ard.json` confirms `application/ai-catalog+json`, `specVersion: "1.0"`, zero `collections`, slash free `urn:air`, 3 to 4 `representativeQueries`, matching homepage `Link` headers, and HTTP 200 on every listed descriptor URL, verifies **AC-5**.
- Robots preservation and path safety: asserting `web/app/robots.ts` stays intact and none of the new public discovery paths match its disallowed prefixes, verifies **AC-6**.
- Telemetry opt out, rate limit, and upstream failure: asserting `eu.i.posthog.com` is never called, 61st request per minute triggers rate limit response, and an upstream 503 or 8s timeout returns a graceful WhatsApp fallback with no stack trace, verifies **AC-7**, **AC-8**.

---

## Build Plan

Ordered using Al Ramlah's **Tracer Bullet** approach (end to end vertical slices from public cached JSON contracts through open discovery and into the standalone `mcp/` server and Views):

- [x] **Task 1**: Build the three missing CDN cached, Zod validated public JSON routes (`web/app/api/public/group-tickets/route.ts`, `web/app/api/public/hotels/route.ts`, `web/app/api/public/visa-and-hajj/route.ts`) plus shared public query schemas (`web/lib/seo/public-api-schemas.ts`) wrapping existing cached loaders with `CONST-SEO-03` stripping, satisfies **AC-1**.
- [x] **Task 2**: Build the unified open agent discovery layer in `web/`: canonical `web/lib/seo/ai-catalog.ts`, `/.well-known/ai-catalog.json`, `/.well-known/ard.json`, `/mcp/server-card`, `/.well-known/agent-card.json`, `/openapi.json` (via Zod v4 `z.toJSONSchema(schema, { io: "input" })`), `/skills/umrah-planning/SKILL.md`, `/llms-full.txt`, cleaned `web/public/llms.txt`, and homepage RFC 8288 `Link` headers in `web/next.config.ts`, keeping `web/app/robots.ts` untouched, satisfies **AC-5**, **AC-6**.
- [x] **Task 3**: Scaffold the sibling Git repository `c:\dev\al-ramlah-travels\mcp\` with `mcp-use@2.14.0`, TypeScript, Zod v4, Windows safe `mcp/scripts/run-cli.mjs` + runtime `MCP_USE_ANONYMIZED_TELEMETRY=false` bootstrap, `alramlahtravels.com/api/public/*` typed fetch client with 8 second `AbortController` timeout and `{ isError: true }` fallback, Hono HTTP 60 req/min IP rate guard on `/mcp`, anonymous US PostHog `mcp_tool_called` observer, `cors: { origin: "*" }`, `skills: false`, and all 6 read only tools (including `PlannerUrlHydrator` aligned `build_pilgrim_quote_handoff`), satisfies **AC-2**, **AC-4**, **AC-7**, **AC-8**.
- [x] **Task 4**: Author the three light Haramain `--inline` SEP-1865 React Views (`views/umrah-packages/view.tsx`, `views/group-tickets/view.tsx`, `views/haramain-hotels/view.tsx`) declaring `view.csp.resourceDomains` for R2/assets, wire Vercel serverless entry (`api/mcp.ts` with singleton `initPromise`, `buildId`, and `/api/mcp` normalization, plus `vercel.json` with `sin1` region, `/mcp` rewrite, and `/server-card` `308` redirect), and add `server.json` for Official MCP Registry submission, satisfies **AC-2**, **AC-3**, **AC-4**.
- [x] **Task 5**: Add full automated regression tests (`web/tests/unit/spec-0075-public-apis-and-agent-discovery.test.ts`, `mcp/tests/mcp-server.test.ts`), verify `mcp-use build --inline` plus local headless client smoke tests plus `agentic_check.py`, and run all `web/` typecheck, lint, `ui:lint`, Vitest, and `cdd:check` gates, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**.

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test Path (`covers: AC-N`) | Verification Gate |
|---|---|---|---|
| **AC-1** | `CONST-SEO-03`, `CONST-SEC-04` | `web/tests/unit/spec-0075-public-apis-and-agent-discovery.test.ts` | `npm test` (`.env.audit`) |
| **AC-2** | `CONST-SEC-08`, `CONST-SEO-03` | `mcp/tests/mcp-server.test.ts` | `npm test` in `mcp/` |
| **AC-3** | `CONST-UI-01`, `CONST-UI-04` | `mcp/tests/mcp-server.test.ts` + `mcp-use build --inline` | `npm run build && npm test` in `mcp/` |
| **AC-4** | `CONST-DOM-03`, `CONST-DOM-04`, `CONST-DOM-05`, `CONST-DOM-09` | `mcp/tests/mcp-server.test.ts` | `npm test` in `mcp/` |
| **AC-5** | `CONST-SEO-01`, `CONST-SEO-06` | `web/tests/unit/spec-0075-public-apis-and-agent-discovery.test.ts` | `npm test` + `agentic_check.py` |
| **AC-6** | `CONST-SEO-01` | `web/tests/unit/spec-0075-public-apis-and-agent-discovery.test.ts` & `web/tests/seo/gate-b-seo-invariants.test.ts` | `npm test` |
| **AC-7** | `CONST-SEC-08` | `mcp/tests/mcp-server.test.ts` | `npm test` in `mcp/` |
| **AC-8** | `CONST-DOM-03` | `mcp/tests/mcp-server.test.ts` | `npm test` in `mcp/` |

---

## Consequences

**Positive**:
- Ships the final interactive ChatGPT and Claude MCP Apps architecture in one clean pass with zero throwaway Phase 1 rewrite.
- Protects the storefront's Aiven PostgreSQL `max=1` pool completely from AI agent bursts via Vercel CDN cached public JSON boundaries.
- Upgrades Al Ramlah Travels to full multi protocol open agent discovery (AI Catalog, ARD v0.91, SEP-2127 MCP Server Card, A2A Agent Card, OpenAPI 3.1, Agent Skill, and `llms-full.txt`) while leaving existing `robots.ts` SEO rules completely untouched.
- Attributes AI agent conversions directly into existing US PostHog dashboards and 7 column first touch UTM attribution with zero new paid vendors.

**Negative / tradeoffs**:
- Introduces a second Git repository (`mcp/`), a second Vercel project (`mcp.alramlahtravels.com`), and one DNS CNAME record to manage.
- Per instance in memory rate limiting in `mcp/` resets across serverless cold starts (acceptable because upstream JSON routes are edge cached, and documented with a `shortcut:` note if distributed Redis limiting is ever needed later).
- `application/agent-skills+md` and `application/vnd.oai.openapi+json` emit harmless non standard MIME warnings in Lighthouse 13.5 `agentic_check.py` (still passing at `0.9`) until Lighthouse aligns its allowlist with `ADR-0014`.

**Neutral**:
- Leaving `web/app/robots.ts` untouched omits optional `Content-Signal` lines (whose IETF draft expired in April 2026) while keeping all existing RFC 9309 AI allow/disallow rules and SEO tests completely intact.
- Installing `mcp-use/mcp-use@mcp-apps-builder` into `web/.agents/skills/mcp-apps-builder/` adds one workspace skill that `/sync` will index in `AGENTS.md`.

---

## Follow-up

- [ ] Install `mcp-use/mcp-use@mcp-apps-builder` into `web/.agents/skills/mcp-apps-builder/` upon plan approval and record it in `mcp/AGENTS.md` (and root `AGENTS.md` pointer) via `/sync` once built.
- [ ] Configure Vercel project `al-ramlah-travels-mcp` (`sin1`) and DNS CNAME `mcp.alramlahtravels.com` when ready to deploy to production (local first testing first; never deploy without explicit approval).
- [ ] Submit `https://mcp.alramlahtravels.com/mcp` to the Official MCP Registry (`mcp-publisher`, namespace `com.alramlahtravels/umrah-travel-mcp`), Anthropic Claude Connectors Directory, and OpenAI ChatGPT Apps Directory after production deployment.
- [ ] Publish `skills/umrah-planning/SKILL.md` to a public GitHub repository for `skills.sh` discovery and complete `RB-13` high trust entity citations (Google Business Profile, LinkedIn, TripAdvisor, Trustpilot).
- [ ] Re evaluate imperative WebMCP (`document.modelContext`) once W3C CG standardization and multi browser support mature.

---

## References

**Project sources**:
- `AGENTS.md` and `web/docs/CONSTITUTION.md` (`CONST-SEO-01..06`, `CONST-SEC-04`, `CONST-SEC-08`, `CONST-UI-01..05`, `CONST-DOM-01..09`)
- `web/lib/seo/public-queries.ts`, `web/lib/umrah/flight-matrix-engine.ts`, `web/app/api/public/umrah-flights/route.ts`, `web/app/robots.ts`, `web/proxy.ts`, `web/next.config.ts`
- `services/mcp-use` (`v2.14.0`, commit `d514bd7`, `libraries/typescript/packages/server/src/`, `libraries/typescript/packages/cli/src/toolchain/build.ts`, `examples/vercel/`, `skills/mcp-apps-builder/`)
- `services/ai-catalog` (`v0.9 RC`, commit `579333f`, `specification/ai-catalog.md`, `adr/0003`, `adr/0014`, `adr/0015`, `adr/0017`, `adr/0028`, `adr/0029`, `adr/0030`)
- `web/.agents/skills/seo-agentic/` (`SKILL.md`, `references/discovery-and-markdown.md`, `references/lighthouse-agentic-category.md`, `scripts/agentic_check.py`)

**Practices & standards**:
- Model Context Protocol Streamable HTTP stateless profile (`2026-07-28`) and MCP Apps Extension (`SEP-1865`, `@modelcontextprotocol/ext-apps`)
- MCP Server Card draft (`SEP-2127`), AI Catalog (`Agent-Card/ai-catalog` v0.9 RC / v1.0), Agentic Resource Discovery (`ARD` v0.91), Agent to Agent Protocol (`A2A`), OpenAPI 3.1, RFC 8288 (`Link`), RFC 8785 (JCS), RFC 9309 (`robots.txt`), and Cloudflare `Content-Signal` policy
