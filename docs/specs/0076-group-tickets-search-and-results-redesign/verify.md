# Verify: Group Tickets search and results redesign · spec 0076 · updated 2026-12-28

_Steps derived from spec 0076 acceptance criteria and every row of its Value Sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [ ] Open `/group-tickets` at `1440x900` with no query string, confirm `Return` is selected by default on the top search bar, confirm there are no stacked `Sector` tabs, `Popular routes` boxes, `Airlines on this search` boxes, or `Flight or carrier` inputs, and confirm Flight Card #1 is visible above the fold, covering AC-1, AC-3, and Value Sourcing row 1.
- [ ] Click `From` and select `Lahore (LHE)`, confirm `To` opens and focuses automatically; select `Jeddah (JED)`, confirm `Departure` calendar opens automatically; select an outbound date, confirm `Return` calendar opens automatically; select a return date, confirm `Passengers & Cabin` opens automatically, covering AC-2 and Value Sourcing rows 2, 3, and 4.
- [ ] In `Passengers & Cabin`, set `2 Adults, 1 Child` with `Economy` cabin, confirm `Est. PKR X total (3 travelers)` and automatic `Family Block Available` backup failover appear on eligible cards while sold out or adult only flights without backups stay tucked under `Show N unavailable flights`, covering AC-2, AC-8, and Value Sourcing rows 4 and 7.
- [ ] Switch `Passengers & Cabin` to `Business Class` (or switch trip mode to `Multi-city` and configure `Leg 1: LHE -> JED` and `Leg 2: MED -> LHE`), confirm the inline 1 step Live GDS Flight Quote card renders prefilled with the exact itinerary and cabin (`"Live Rate"` notice), submit valid contact details, and confirm an `ART-...` reference number, `/track` link, and WhatsApp flight desk link are returned, covering AC-2, AC-8, and Value Sourcing row 10.
- [ ] Inspect the slim borderless date strip (`data-date-card`), pared down 4 control filter rail (`Stops`, `Airlines` with `Only`, `Departure Time`, `Max Price` slider), 4 tab sort bar (`Best Value | Lowest Fare | Earliest | Direct First`), stacked two row flight cards, 3 tab `Flight details` (`Itinerary`, `Fare Breakdown`, `Baggage & Rules`), and `Schedule Table` view across `1440x900`, `375x812`, `320x640`, and `/group-tickets/lahore-to-jeddah`, covering AC-3, AC-4, AC-5, AC-6, AC-7, AC-9, AC-10, and Value Sourcing rows 5, 6, 8, 9, 11.

## Commands

- [ ] Run `npx vitest run tests/unit/group-ticket-display.test.ts tests/unit/spec-0076-group-tickets-redesign.test.tsx` inside `web/` and confirm all unit tests pass, covering AC-1 through AC-10.
- [ ] Run `node ./.agents/skills/hallmark/scripts/sloplint.mjs "app/(public)/group-tickets" "components/public/group-tickets" "components/public/group-tickets-explorer.tsx"` inside `web/` and confirm `0 FAIL, 0 REFLEX`, covering AC-9.
- [ ] Run `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json && npm run lint` inside `web/` and confirm zero TypeScript or ESLint errors, covering AC-9, AC-10.
- [ ] Against `.env.audit`, run `npm run build` and Playwright `tests/e2e/j27-group-tickets-explorer.spec.ts` and confirm standalone build, guided auto advance, `Business` / `Multi-city` GDS quote submission, corridor lock, zero overflow, and zero serious or critical Axe WCAG 2.2 AA violations, covering AC-1 through AC-10.
- [ ] Run `npm run cdd:check` inside `web/` and confirm all 9 governance gates pass, covering AC-10.

## Acceptance-criteria coverage

- AC-1 covered by UI step 1 + `spec-0076-group-tickets-redesign.test.tsx` + `j27-group-tickets-explorer.spec.ts`
- AC-2 covered by UI steps 2, 3, 4 + `spec-0076-group-tickets-redesign.test.tsx` + `j27-group-tickets-explorer.spec.ts`
- AC-3 covered by UI steps 1, 5 + `spec-0076-group-tickets-redesign.test.tsx` + `j27-group-tickets-explorer.spec.ts`
- AC-4 covered by `group-ticket-display.test.ts`
- AC-5 covered by UI step 5 + `spec-0076-group-tickets-redesign.test.tsx` + `j27-group-tickets-explorer.spec.ts`
- AC-6 covered by UI step 5 + `spec-0076-group-tickets-redesign.test.tsx`
- AC-7 covered by UI step 5 + `group-ticket-display.test.ts` + `j27-group-tickets-explorer.spec.ts`
- AC-8 covered by UI steps 3, 4 + `spec-0076-group-tickets-redesign.test.tsx` + `j27-group-tickets-explorer.spec.ts`
- AC-9 covered by UI steps 1, 5 + `sloplint.mjs` + `j27-group-tickets-explorer.spec.ts` (Axe WCAG 2.2 AA)
- AC-10 covered by `group-ticket-display.test.ts` + reconciled storefront suites + `npm run build` + `npm run cdd:check`
