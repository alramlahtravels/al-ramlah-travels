# 0076. Group Tickets Search and Results Redesign

**Date**: 2026-12-28
**Status**: In Progress
**Tier**: Beta
**Scope**: [scope.md](../../scope/scope.md) Feature #101 (Slice 97)
**Constitutional Invariants**: `CONST-DOM-03`, `CONST-DOM-05`, `CONST-DOM-07`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SEO-01`, `CONST-SEO-02`, `CONST-SEO-03`, `CONST-SEO-04`, `CONST-SEO-05`, `CONST-UI-01`, `CONST-UI-02`, `CONST-UI-03`, `CONST-UI-04`, `CONST-UI-05`
**Owned Paths (Touch Boundary)**:
- `web/lib/seo/public-queries.ts`
- `web/lib/domain/group-ticket-display.ts`
- `web/app/actions/public-booking.ts`
- `web/components/public/group-tickets-explorer.tsx`
- `web/components/public/group-tickets/**`
- `web/app/(public)/group-tickets/page.tsx`
- `web/app/(public)/group-tickets/loading.tsx`
- `web/app/(public)/group-tickets/[route]/page.tsx`
- `web/tests/unit/**`
- `web/tests/e2e/j27-group-tickets-explorer.spec.ts`
- `web/docs/specs/0076-group-tickets-search-and-results-redesign/**`
**UI Surface Mode**: Persuade + Operate (`../../../DESIGN.md`, `../../../PRODUCT.md`)

---

## Summary

This spec redesigns `/group-tickets` and `/group-tickets/[route]` around a clean, airline grade flight search bar modeled on Emirates and Etihad while stripping away stacked widget boxes above the results so confirmed flight cards appear above the fold. The top search dock offers `One-way`, `Return` (the default on `/group-tickets`, surfacing return Umrah flights first without redundant sector tabs), and `Multi-city`, with guided automatic focus progression (`From` -> `To` -> `Departure` -> `Return` -> `Passengers & Cabin`). Because synced database inventory holds fixed Economy group blocks, `Economy` searches filter instant PKR group blocks immediately (with nearby group alternatives when exact dates miss), while `Premium Economy`, `Business`, `First`, `Multi-city`, or custom non group dates open an inline one step Live GDS Flight Quote card backed by `createInstantCatalogBookingAction` (`kind: "custom_flight_quote"`). Zero database schema migrations are required, and all `DESIGN.md`, ISR, SEO, and wholesale redaction rules hold.

---

## Requirements

**User stories**:
- As a traveler or family organizer, I want an Emirates style flight search bar with `One-way`, `Return`, and `Multi-city` modes that automatically advances from `From` to `To`, `Departure`, `Return`, and `Passengers & Cabin` (`Adults`, `Children`, `Infants`, and cabin class) so searching feels effortless and familiar.
- As a shopper comparing group seats, I want flight cards visible immediately above the fold without stacked boxes of redundant sector pills, popular route cards, or carrier widgets pushing results off screen.
- As a traveler needing `Business` or `First Class`, a `Multi-city` open jaw Umrah itinerary (such as `Lahore -> Jeddah` and `Madinah -> Lahore`), or exact dates outside fixed group blocks, I want a one step Live GDS Flight Quote request right on `/group-tickets` that issues an `ART-...` tracking reference and connects me to the Lahore flight desk.

**Acceptance criteria**:
- **AC-1**: When a visitor opens `/group-tickets` without an explicit `trip` or legacy `category` URL parameter, the search bar shall default to `Return` (`tripMode = "return"`, `cabinClass = "economy"`), naturally surfacing return Umrah flights ahead of cheap UAE one way tickets without rendering a separate sector preset pill bar (`Umrah Return | KSA One-Way | UAE & Gulf | All`). On locked corridor pages (`/group-tickets/[route]`), `tripMode` defaults to `return` when return inventory exists on that corridor and falls back to `oneway` when only one way blocks exist. Legacy deep links carrying `?category=umrah`, `?category=ksa_one_way`, `?category=uae_one_way`, `?category=gulf_other`, or `?category=all` remain backward compatible (`ksa_one_way`, `uae_one_way`, and `gulf_other` map `tripMode` to `oneway` and scope destination matching accordingly).
- **AC-2**: The single unified search bar on `/group-tickets` and `/group-tickets/[route]` shall present `One-way`, `Return`, and `Multi-city` trip pills on its header row and a clean horizontal field row below:
  - For `Return` and `One-way`: searchable `From` and `To` airport comboboxes (`City or airport`, matching city, airport name, country, or 3 letter IATA code, with guarded swap button locked on `/group-tickets/[route]`), `Departure` Fare Calendar popover (`id="explorer-quick-date"`, `density="fares"`), `Return` Calendar popover (`id="explorer-return-date"`, rendered when `tripMode === "return"`, disabling dates earlier than `Departure` and highlighting available group return dates), unified `Passengers & Cabin` popover (`Adults` `1..30`, `Children` `0..20`, `Infants` `0..min(10, adults)`, plus cabin class `Economy`, `Premium Economy`, `Business`, `First`), and a `Search` action button.
  - Guided auto advance choreography: selecting an origin in `From` automatically opens and focuses `To` (or `Departure` when `To` is locked); selecting a destination in `To` automatically opens `Departure`; selecting a `Departure` date automatically opens `Return` when `tripMode === "return"` or `Passengers & Cabin` when `tripMode === "oneway"`; selecting a `Return` date automatically opens `Passengers & Cabin`. Users may also open, clear, or edit any field in any order at any time.
  - For `Multi-city`: renders 2 to 5 flight leg rows (`From`, `To`, `Departure` per leg, prefilling Leg `N+1` `From` from Leg `N` `To` and enforcing chronological minimum dates) with `+ Add flight`, per leg remove (`> 2` legs), `Passengers & Cabin`, and guided auto advance across each leg's fields.
  - URL query parameters synchronize bidirectionally via `<Suspense>` hydration and `window.history.replaceState` (`trip`, `origin`, `dest`, `date`, `returnDate`, `adults`, `children`, `infants`, `cabin`, `stops`, `time`, `airline`, `maxPrice`, `sort`, `view`), omitting defaults so `revalidate = 1800` ISR never bails out.
- **AC-3**: Stacked above the fold widget boxes (`Popular routes` card, `Airlines on this search` card, `Flight or carrier` keyword input, and the outer `Weekly departure fares` card header and month pills) shall be removed so the first flight card is visible above the fold on a `1440x900` desktop viewport. Below the search bar (when browsing `Economy` `Return` or `One-way` inventory), only a slim borderless single row date strip (`snap-x snap-mandatory`, `data-date-card`, `aria-label="Scroll dates right"` with `shrink-0`) renders on the Warm Canvas surface, displaying daily lowest PKR when a route or single trip direction is anchored and flight counts when mixed. Internal SEO corridor links remain intact via subtle zero height inline route links on mapped corridors (`buildValidCorridorRouteSlug` with `prefetch={false}`), `Schedule Table` headers, and the bottom editorial `Popular Flight Corridors from Pakistan` directory.
- **AC-4**: `getPublicGroupTickets()` in `web/lib/seo/public-queries.ts` (`"public-group-tickets-v4"`) projects `outboundArrivesNextDay`, `returnArrivesNextDay`, `outboundBaggageKg`, and `returnBaggageKg` onto `PublicGroupTicketDto` (copying `returnArrivesNextDay` alongside `returnTime` in `deduplicatePublicGroupTickets`) with zero wholesale `net*`, `*Sar`, `supplierId`, or markup leakage (`CONST-SEO-03`, `CONST-SEC-04`). Pure helpers in `web/lib/domain/group-ticket-display.ts` derive arrival times, UTC offset durations (Pakistan `+5`, KSA `+3`, UAE/Oman `+4`, Gulf/Turkey `IST` `+3`, UK `Europe/London` GMT/BST), `+1` next day badges (only when arrival time exists), `stayDays`, canonical carrier IATA codes and local `/airlines/{code}.png` logos, and baggage kg precedence while honestly omitting missing arrival times or durations with zero `"Single sector"` filler text.
- **AC-5**: In the default `Cards` view, round trip cards stack Outbound above Return (carrier logo, flight number, date and time, IATA codes, `"Non-stop"` or `"1-Stop via <IATA>"`, arrival time with `+1` badge, `Stay Days` badge, and inline `Flight details` trigger with zero 44px grey footer), while `Cards | Schedule Table` switches to an airline and sector grouped schedule table (`PAGE_BATCH_SIZE = 20` sliced across groups, `overflow-x-auto` on mobile, `startTransition`, and single `useDeferredValue`).
- **AC-6**: Expanding `Flight details` opens an inline 3 tab panel (`Itinerary`, `Fare Breakdown`, `Baggage & Rules`) showing multi leg timelines and layovers, Adult/Child/Infant PKR rates with `ART-` masked ticket code, asymmetric or symmetric checked and cabin baggage, tri state meal status, and 5L Zamzam guidance for KSA corridors (`SAUDI_CORRIDOR_CODES`).
- **AC-7**: The desktop filter rail and mobile `Filters` `<Sheet>` shall be pared down to four high signal flight filters without bloated chip grids: `Stops` (`Any`, `Non-stop`, `1 Stop`, plus `2+ Stops` only when present), `Airlines` (expanded carrier list with single click `Only`), `Departure Time` (`Early Morning`, `Morning`, `Afternoon`, `Evening`), and `Max Price` (`Slider`, `step = 1,000 PKR`, shown when `max > min`). The 4 tab sort bar (`Best Value`, `Lowest Fare`, `Earliest`, `Direct First`) displays live lowest PKR per tab and pushes unpriced (`adultPricePkr <= 0`) rows after priced flights.
- **AC-8**: Each Economy group card evaluates `resolveMatchedTicketOffer` for the active `Adults`, `Children`, and `Infants` counts: eligible `backupOffers` fail over automatically with a `"Family Block Available"` badge and live `estimatedPartyTotalPkr`, while sold out or ineligible rows without backups move behind `"Show N unavailable flights"`. Whenever the traveler selects `Multi-city`, selects `Premium Economy` / `Business` / `First`, or picks an exact `Departure` / `Return` date or route with zero matching fixed group blocks, an inline 1 step **Live GDS Flight Quote** card (`web/components/public/group-tickets/custom-flight-quote-card.tsx`) renders prefilled with the exact legs, dates, travelers, and cabin class (alongside closest available group dates on that route when in `Economy`), submitting via `createInstantCatalogBookingAction` (`kind: "custom_flight_quote"`) to create a rate limited, Zod validated `pending_quote` `flights_only` application (`agreedTotalPkr = 0`, honest `"Live Rate"` positioning per `CONST-DOM-03`) with an `ART-...` tracking reference, `/track` status link, and WhatsApp flight desk deep link.
- **AC-9**: Visual restraint stays locked to `DESIGN.md` (`CONST-UI-01` to `CONST-UI-05`): single light theme (zero `dark:`), Base UI `render` props (zero `asChild`), `>= text-xs` (`12px`) typography floor, `tabular-nums` on all prices, dates, times, and codes, amber scarcity strictly when `1 <= seatsRemaining <= 3`, Royal Petrol `#0A2433` solid fills reserved for primary conversion CTAs (`Book Seats`, search submit, and GDS quote submit, plus mobile floating `Filters` button and `Slider` track), synced `GroupTicketsExplorerSkeleton` and `loading.tsx`, zero horizontal overflow, and zero critical or serious Axe WCAG 2.2 AA violations across `1440x900`, `375x812`, and `320x640`.
- **AC-10**: Public SEO, caching, and regression invariants hold across `/group-tickets` and `/group-tickets/[route]`: `revalidate = 1800` ISR, `buildPublicMetadata()`, `buildGroupTicketsHubJsonLd()` (40 item cap, zero `AggregateRating`, zero wholesale keys), `buildValidCorridorRouteSlug` validation, no `app/(public)/group-tickets/opengraph-image.tsx`, green unit suites (`group-ticket-display.test.ts`, `spec-0076-group-tickets-redesign.test.tsx`, and all reconciled storefront/SEO tests), green Playwright E2E + Axe (`j27-group-tickets-explorer.spec.ts`), and `9/9` `npm run cdd:check` gates.

---

## Decision

**Chosen option**: Option 2: Emirates style guided hybrid flight search with modular components, pared down chrome, and `createInstantCatalogBookingAction` (`kind: "custom_flight_quote"`) with zero schema migration (see [rationale.md](rationale.md))

**Implementation skills**: `shadcn` (`shadcn/ui`, `web/.agents/skills/shadcn/`) · `impeccable` (`pbakaus/impeccable`, `web/.agents/skills/impeccable/`) · `hallmark` (`hallmark`, `web/.agents/skills/hallmark/`) · `seo` (`claude-seo`, `web/.agents/skills/seo/`) · `develop` (`jsmastery-skills`, `web/.agents/skills/develop/`) · `check` (`jsmastery-skills`, `web/.agents/skills/check/`) · `test` (`jsmastery-skills`, `web/.agents/skills/test/`)

---

## Feature design

### Data model sketch

Zero PostgreSQL schema migrations are required:
- **Public read projection (`PublicGroupTicketDto`)**: Projects `outboundArrivesNextDay`, `returnArrivesNextDay`, `outboundBaggageKg`, and `returnBaggageKg` from `group_tickets` (`"public-group-tickets-v4"`).
- **Custom GDS flight quote persistence (`applications`)**: Uses existing `applications` columns (`source = "custom_builder"`, `presetMode = "flights_only"`, `status = "pending_quote"`, `includeFlights = true`, `cabinClass = "economy" | "business"`, `agreedTotalPkr = 0`, `paymentStatus = "unpaid"`, `customerPriceNotes` storing the formatted cabin and leg itinerary summary, `inquirySnapshotJson` via `buildCustomInquirySnapshot`, plus `application_travellers` and 3 missing document checklist rows per traveler).

### State transitions

- **Guided search choreography**: Selecting `From` transitions `activePopover` -> `"destination"` (auto focusing the `To` combobox input); selecting `To` transitions `activePopover` -> `"departure"`; selecting `Departure` transitions `activePopover` -> `"return"` (when `tripMode === "return"`) or `"passengers"` (when `tripMode === "oneway"`); selecting `Return` transitions `activePopover` -> `"passengers"`. In `Multi-city`, each leg advances `From` -> `To` -> `Departure` -> next leg (prefilling next leg `From` with previous leg `To`).
- **Results vs Hybrid GDS Quote routing**:
  - `tripMode !== "multicity"` and `cabinClass === "economy"` with `>= 1` matching group blocks -> renders slim date strip, 4 filter sidebar, sort bar, and instant PKR flight cards / schedule table.
  - `tripMode === "multicity"` OR `cabinClass !== "economy"` OR `0` exact matching group blocks -> renders inline `CustomFlightQuoteCard` prefilled with the active itinerary and party, plus closest available Economy group flights on that corridor (if any exist) right underneath.

### API surface

| Endpoint / Action | Method | Key Inputs | Key Outputs | Auth | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `getPublicGroupTickets()` | Server Cache Loader (`revalidate = 1800`, tag `tickets`) | None | `PublicGroupTicketDto[]` (deduplicated, wholesale stripped, `ART-` masked) | Public | Empty array on no active tickets |
| `getTicketCorridorPageData(routeSlug)` | Server Cache Loader (`revalidate = 1800`, tag `tickets`) | `routeSlug: string` | Corridor metadata, `tickets`, `priceByDate`, `priceByAirline`, related routes | Public | `null` -> `notFound()` or `308` redirect |
| `createInstantCatalogBookingAction` | Existing Server Action (`web/app/actions/public-booking.ts`) | `kind: "group_ticket"` OR `kind: "custom_flight_quote"` (`tripMode`, `cabinClass`, `legs`, `returnDate`, `adults`, `children`, `infants`, contact & UTM fields) | `{ success, referenceNumber, statusPath, whatsappHref }` | Public + PostgreSQL rate limit + honeypot + Zod | `400`, `422`, `429` |

### Value sourcing

Every value produced, computed, or displayed across the redesigned explorer traces to an explicit authoritative source:

| Action / Surface | Value Produced or Displayed | Authoritative Source |
| :--- | :--- | :--- |
| Trip mode pills (`One-way`, `Return`, `Multi-city`) | Default `return` on `/group-tickets` (or `oneway` on one way only locked corridors), active trip mode, multi leg row list (`2..5` legs) | Active `tickets` return count + URL `trip` / legacy `category` params |
| Guided `From` and `To` airport pickers | Airport label (`Lahore (LHE)`), city name, country, IATA code, reachable `To` options + global GDS hubs, guarded swap state, auto advance focus | `AIRPORT_DIRECTORY` (`resolveAirportDirectoryEntry` in `web/lib/seo/slugs.ts`) merged with live `originCode` and `destinationCode` values in `tickets` |
| `Departure` and `Return` calendars | Per day compact PKR (`167k`, shown on single direction or full corridor), available group return dates highlighted for chosen departure, chronological min date (`returnDate >= departureDate`) | `calendarDayMeta` and `returnCalendarDayMeta` derived from active filtered `tickets`, PKT today via `getTodayPktIso()` |
| `Passengers & Cabin` popover | Button summary (`1 Passenger, Economy` / `3 Passengers, Business`), `Adults 1..30`, `Children 0..20`, `Infants 0..min(10, adults)`, cabin (`Economy`, `Premium Economy`, `Business`, `First`) | Explorer traveler and cabin state synced with URL `adults`, `children`, `infants`, `cabin` (`CONST-DOM-05`) |
| Slim borderless date strip | Scrollable day chips (`data-date-card`), per day lowest PKR (when route or single trip direction is anchored) or flight count | Active filtered `tickets` excluding date filter, formatted with `formatRibbonDayLabel` and `formatCompactPkrFare` |
| Flight card Outbound & Return rows + inline corridor link | Carrier logo (`/airlines/{code}.png`), flight numbers, dates, times, `"Non-stop"` or `"1-Stop via DXB"`, arrival time, `+1` badge (only with arrival time), UTC offset leg duration, `Stay Days` badge, optional inline `/group-tickets/[route]` link | `effectiveOffer` + `deriveGroupTicketDisplay()` (`segmentsJson`, `outboundArrivesNextDay`, `returnArrivesNextDay`, static UTC offsets incl. `IST`) + `buildValidCorridorRouteSlug` |
| Flight card badges, scarcity & family total | `"Lowest Fare"`, `"Adults Only (12+)"`, `"Family Block Available"`, meal badge, amber `"N Seat(s) Left"` (`1..3`), green `"N Seats Open"` (`>= 4`), `"Est. PKR X total (N travelers)"` | `resolveMatchedTicketOffer`, `effectiveOffer.seatsRemaining`, `formatTriStateMealLabel`, search bar party counts (`CONST-DOM-03`, `CONST-DOM-05`) |
| Tabbed detail panel (`Itinerary`, `Fare Breakdown`, `Baggage & Rules`) | Multi leg timeline + layovers, Adult/Child/Infant PKR rates, masked `ART-` code, `outboundBaggageKg` / `returnBaggageKg` precedence, 5L Zamzam / PNR rules | `effectiveOffer.segments`, `maskPublicVendorCode`, `outboundBaggageKg`, `returnBaggageKg`, `formatTicketBaggageLabel`, `SAUDI_CORRIDOR_CODES` |
| Pared down filter rail & 4 tab sort bar | `Stops`, `Airlines` (+ `Only`), `Departure Time`, `Max Price` slider (`step = 1,000`), `Best Value | Lowest Fare | Earliest | Direct First` tab lows | Derived counts and bounds from active filtered `tickets` + pure `sortGroupTickets()` |
| Hybrid Live GDS Flight Quote card & submission | Prefilled `One-way` / `Return` / `Multi-city` legs, cabin class, passenger summary, `"Live Rate"` notice, nearby Economy group blocks, generated `ART-...` reference, `/track` link, `wa.me` deep link | Active search state submitted to `createInstantCatalogBookingAction({ kind: "custom_flight_quote", ... })` in `web/app/actions/public-booking.ts` |
| Group seat booking modal prefill | Selected group ticket (`effectiveOffer`) + initial `adults`, `children`, `infants` | Active card `ticket` + clamped search bar traveler counts via `clampGroupTicketInitialPassengers` |

### Key invariants

- **Zero wholesale cost leakage (`CONST-SEO-03`, `CONST-SEC-04`)**: Zero `net*`, `*Sar`, `supplierId`, `markupValue`, or raw vendor codes in public RSC or DTOs.
- **Honest Dual Mode Tariff (`CONST-DOM-03`)**: Fixed group blocks display exact PKR fares; `Multi-city`, `Premium Economy`, `Business`, `First`, and non group dates clearly state `"Live Rate"` quoted by the Lahore flight desk (`agreedTotalPkr = 0`, `status = "pending_quote"`).
- **Infants consume zero seats (`CONST-DOM-05`, `CONST-DOM-07`)**: Seat thresholds count `Adults + Children` only; `infants <= adults`.
- **ISR & CWV protection (`CONST-SEO-05`)**: `<Suspense>` around `useSearchParams()`, dynamic `Calendar` / `CalendarFooterBar` / `GroupTicketBookingModal` with zero `keepMounted`, `PAGE_BATCH_SIZE = 20`, `revalidate = 1800`.

### Security model

- **Public read surface**: Wholesale stripped, active non expired group tickets only.
- **Write boundary**: Both `kind: "group_ticket"` and `kind: "custom_flight_quote"` execute inside `createInstantCatalogBookingAction`, enforcing honeypot rejection, PostgreSQL `public:booking-submit` IP rate limiting, strict Zod leg/date/IATA/phone validation, CSPRNG `ART-` reference allocation, and `clientSubmissionId` idempotency.

---

## Build plan

1. **Slice 1 (DTO projection, pure display helpers & `custom_flight_quote` booking action)**: Keep `PublicGroupTicketDto` (`"public-group-tickets-v4"`) and `web/lib/domain/group-ticket-display.ts` helpers (including canonical carrier IATA + local logo inference and return date filtering), and extend `createInstantCatalogBookingAction` in `web/app/actions/public-booking.ts` with `kind: "custom_flight_quote"` (`One-way`, `Return`, `Multi-city` `2..5` legs, cabin class, `pending_quote` `flights_only` persistence); satisfies **AC-4**, **AC-7**, **AC-8**, **AC-10**.
2. **Slice 2 (Emirates style guided search bar & slim borderless date strip)**: Rewrite `web/components/public/group-tickets/search-bar.tsx` with `One-way | Return | Multi-city` pills, `From`, `To`, `Departure`, `Return`, `Passengers & Cabin`, multi leg builder, and automatic step focus progression; delete `popular-corridors-bar.tsx` and `airline-insights-strip.tsx`; strip the outer card box, header, and month pills from `weekly-fare-strip.tsx`; satisfies **AC-1**, **AC-2**, **AC-3**, **AC-9**.
3. **Slice 3 (Pared down 4 control filter rail, inline GDS quote card & card corridor link)**: Pare down `filter-rail.tsx` to `Stops`, `Airlines`, `Departure Time`, and `Max Price`; create `custom-flight-quote-card.tsx` for `Multi-city`, `Premium Economy` / `Business` / `First`, and exact date misses; preserve clean two row `flight-card.tsx` (with subtle inline valid corridor link), `flight-detail-tabs.tsx`, and `schedule-table.tsx`; satisfies **AC-3**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-9**.
4. **Slice 4 (Thin explorer orchestration, loading skeleton & verification gates)**: Wire the decluttered layout and hybrid GDS quote routing in `group-tickets-explorer.tsx` and `loading.tsx`; update unit tests (`group-ticket-display.test.ts`, `spec-0076-group-tickets-redesign.test.tsx`) and Playwright E2E + Axe (`j27-group-tickets-explorer.spec.ts`) to verify guided auto advance, `Return` date picker, `Multi-city` / `Business` GDS quote flow, above the fold flight card visibility, and WCAG 2.2 AA; run all local gates; satisfies **AC-1** through **AC-10**.

---

## Consequences

**Positive**:
- Matches the familiar, frictionless guided search flow travelers expect from Emirates and Etihad (`From` -> `To` -> `Departure` -> `Return` -> `Passengers & Cabin`).
- Eliminates five stacked above the fold boxes so Flight Card #1 appears immediately in the first desktop viewport.
- Captures high value `Business Class`, `First Class`, `Multi-city` Umrah open jaw (`LHE -> JED`, `MED -> LHE`), and custom date flight leads directly into `/admin/desk` instead of dead ending visitors.

**Negative / tradeoffs**:
- `Business`, `First`, `Premium Economy`, and `Multi-city` searches generate live desk quote dossiers rather than instant automated GDS checkout until an on demand live GDS adapter (`travelsnetwork.pk` / `tfctours`) is built in a future slice.

---

## Follow-up

- [ ] Optionally unify the Homepage `Group Flights` tab (`web/components/public/home/home-search-hero.tsx`) with the same guided Emirates auto advance (`Return | One-way | Multi-city` + `Passengers & Cabin`) once `/group-tickets` is verified.
- [ ] Run `/sync` after Slice 97 ships to record Spec `0076` in `web/app/(public)/AGENTS.md` and `web/components/AGENTS.md`.
