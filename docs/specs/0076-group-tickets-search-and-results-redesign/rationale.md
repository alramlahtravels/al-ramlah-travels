# 0076 Rationale: Group Tickets Search and Results Redesign

Decision record for [index.md](index.md).

## Context

> ⚠️ Premise note: Two practical realities govern `/group-tickets`. First, stacking multiple discovery boxes (`Sector Tabs`, `Popular Routes`, `Weekly Fares` card with month pills, `Airlines on this search`, and a 7 section filter sidebar) pushes actual flight results completely below a `900px` laptop screen and feels like an internal filter dashboard rather than a flagship airline search engine. Second, our 8 vendor synced database holds fixed Economy group blocks (`Return` and `One-way`), whereas travelers also arrive looking for `Return` date pairs outside fixed blocks, `Multi-city` open jaw itineraries (`Lahore -> Jeddah`, `Madinah -> Lahore`), or `Business` and `First Class` cabins. The search bar must guide travelers smoothly step by step like Emirates while routing non group cabins and multi city itineraries honestly into a 1 step Lahore Flight Desk quote.

When a visitor opens a professional airline search experience (such as Emirates or Etihad), they see one calm, authoritative search bar at the top: `One-way | Return | Multi-city` trip pills, followed by `From`, `To`, `Departure`, `Return`, and `Passengers & Cabin`. Selecting an origin city automatically opens `To`; selecting `To` automatically opens `Departure`; selecting `Departure` automatically advances to `Return` (or `Passengers & Cabin` on one way); and `Passengers & Cabin` combines `Adults`, `Children`, `Infants`, and cabin class (`Economy`, `Premium Economy`, `Business`, `First`) in one clean popover.

By contrast, an over engineered multi box layout creates severe visual noise:
1. Competing top controls (`Umrah Return | KSA One-Way | UAE & Gulf | All` pills next to `Trip type: All Trips | Return | One-Way` plus a `Flight or carrier` keyword input) force visitors to decode internal catalog taxonomy before picking where they want to fly. Defaulting `TripMode` to `Return` naturally surfaces our ~471 Umrah Return flights first without needing a separate sector pill bar.
2. Three separate bordered cards stacked between the search bar and the flights (`Popular routes`, `Weekly departure fares`, and `Airlines on this search`) consume over `420px` of vertical height, burying Flight Card #1 below the fold.
3. Missing `Return` date input, `Multi-city` leg builder, and `Cabin Class` picker leave travelers unable to express open jaw Umrah flights or Business Class requests.

## Options considered

### Option 1: Keep Economy group blocks only with static independent inputs and stacked discovery strips

Retain sector tabs, `Popular Routes`, `Airlines on this search`, and independent inputs without `Return` date, `Multi-city`, or `Cabin Class`.

**Pros**:
- Maps 1:1 to raw `group_tickets` database columns with no hybrid quote form.

**Cons**:
- Fails airline UX expectations (no guided step progression, no `Return` date field, no `Multi-city`, no `Business`/`First` option) and buries actual flights under five bordered boxes.

### Option 2: Emirates style guided hybrid flight search with pared down chrome and inline 1 step GDS quote request

Replace the top chrome with one clean Emirates style search bar (`One-way | Return | Multi-city`, guided `From -> To -> Departure -> Return -> Passengers & Cabin` auto advance), strip away the `Sector` pills, `Flight or carrier` box, `Popular routes` box, `Airlines on this search` box, and `Weekly Fares` outer card/month pills (keeping only a slim borderless date strip and a pared down 4 filter rail), show instant PKR group flights for `Economy`, and open an inline 1 step Live GDS Flight Quote card (`createInstantCatalogBookingAction` `kind: "custom_flight_quote"`) for `Business`/`First`/`Premium Economy`, `Multi-city`, or custom dates without a fixed group block.

**Pros**:
- Delivers authentic Emirates style guided search ergonomics and puts Flight Card #1 immediately above the fold.
- Monetizes high margin `Business Class`, `First Class`, `Multi-city` Umrah open jaw, and custom date flight leads directly in `/admin/desk` with honest `"Live Rate"` positioning (`CONST-DOM-03`) and zero database schema migrations.

**Cons**:
- `Business` and `Multi-city` requests are quoted asynchronously by the Lahore flight desk until a live GDS API integration is added in a future slice.

### Option 3: Real time live GDS/NDC API integration alongside group blocks

Integrate a live third party GDS/NDC search API (TravelsNetwork / TFC IATI / Travelport) directly into `/group-tickets` now so `Multi-city` and `Business` return live airfares on screen.

**Pros**:
- Instant live screen fares for arbitrary dates and premium cabins.

**Cons**:
- High latency, supplier session/2FA constraints (`RB-11`, `AGENTS.md`), look to book quota risk on public unauthenticated traffic, and a multi week backend scope that belongs in its own dedicated GDS architecture spec.

## Rationale

Option 2 solves both halves of the problem cleanly and honestly. Visually, removing the sector pill bar, keyword input, `Popular routes` box, `Airlines on this search` box, outer `Weekly departure fares` card, and low value sidebar chip grids eliminates box fatigue and brings Flight Card #1 straight into the primary viewport. Defaulting to `Return` achieves the exact business goal of leading with Umrah Return flights while speaking the universal airline language (`One-way | Return | Multi-city`) every traveler already knows.

Interaction wise, controlled popover progression (`From` -> `To` -> `Departure` -> `Return` -> `Passengers & Cabin`) reproduces the signature Emirates booking flow using our existing `@base-ui/react` `Combobox` and `Popover` primitives with zero new npm dependencies. Extending the existing rate limited `createInstantCatalogBookingAction` with `kind: "custom_flight_quote"` routes `Multi-city`, premium cabin, and custom date requests into `/admin/desk` as structured `flights_only` dossiers (`ART-...` reference + WhatsApp handoff) without a database migration or new unguarded Server Action exports.
