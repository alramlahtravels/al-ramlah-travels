# Al Ramlah Travels — B2B Vendor Intelligence Atlas (`web/docs/vendors/`)

**Purpose**: Authoritative, two-pass live-verified forensic encyclopedia covering Al Ramlah Travels' external B2B/B2C Umrah & Group Ticket suppliers, upstream eTravel CRM / consolidator lineage, cross-vendor supply-chain overlap, pricing & inclusion ground truth, and alignment with Al Ramlah's canonical sync engine (`web/`), sibling MCP repos (`C:\dev\*-mcp`), and CDD/SDD governance.  
**Last Verified**: `2026-12-21 UTC` (`66` markdown documents across Pass-1 + Pass-2 exhaustive gap closure · `0` secrets/tokens/cookies/PNRs/PII · strictly read-only live captures & 100% bundle/master-catalog extractions).  
**Governance Anchors**: [`web/docs/CONSTITUTION.md`](../CONSTITUTION.md) (`CONST-SYNC-01..03`) · [`web/docs/INDEX.md`](../INDEX.md) (Capability 4) · [`web/docs/audit/runbooks/RB-11-vendor-drip-sync-ops.md`](../audit/runbooks/RB-11-vendor-drip-sync-ops.md)

---

## 1. Master Synthesis & Repo Audits (Start Here)

| Document | Scope | Key Takeaways |
| :--- | :--- | :--- |
| **[`_cross-vendor-comparison.md`](_cross-vendor-comparison.md)** | Master 4-vendor Pass-2 ecosystem synthesis, supply-chain proofs & next-gen sync blueprint | Maps the full Pakistani B2B wholesale topology: proves TFC's `604` Public Umrah packages are **100% resale** (`305` Rahimia `ecrm` + `299` UpSky) across TFC's **5-portal ecosystem** (`206` total endpoints + 2 hidden server-side margin engines); proves Jinnah (`22` API endpoints, `44` chunks) mirrors **`fullumrahpackage.com`** (`FUP` — an independent Arch Tech eTravel CRM tenant separate from Rahimia, with `0 PKR` delta + `205` unexposed standalone tickets) while Jinnah's `/groups` hides `100/205` groups (`57.36%` of seats!) via `DISTINCT ON (group_title)`; documents Rahimia's `.pk` CRM (`56` operations, `18` master tables, `67`-field dictionary, `UP-101570` 48-day bug) + `.com` WordPress SAR hotel showcase; and details UpSky's `49` paths / `71` contracts, universal 3-leg `MAK→MAD→MAK` stays, `111/123` `visa_type="transport"` trap, expired V2 `fixid=3769` leak, and `data-api="2"` expired aggregator token. |
| **[`_current-repo-sync-and-cdd-audit.md`](_current-repo-sync-and-cdd-audit.md)** | Forensic audit of `web/` sync engine, 3 sibling MCPs, CDD/SDD gates & Pass-2 quarantine ledger | Documents end-to-end drip sync pipeline, DB schema, pricing/commission math, `ART-` masking, drop-ratio breaker, all 9 `verify-cdd.mjs` gates, and the **Pass-2 Consolidated Live Ground-Truth Gap & Quarantine Ledger (`G-01`–`G-15`)**. |

---

## 2. Vendor Quick-Comparison Snapshot (Pass-2 Verified)

| Vendor | Portal Ecosystem | Platform & Endpoint Count | Live Umrah Pkgs | Live Group Tickets | Price Basis & Margin / Commission Guard | Free Ziyarat? | Supply-Chain Role |
| :--- | :--- | :--- | :---: | :---: | :--- | :---: | :--- |
| **[UpSky Group](upsky/README.md)** | `upsky.pk` (`34+` UI routes / `104` `href`s across 4 shells) | Journey Online PHP/MySQL (`hws`) · **`49` paths / `71` HTTP contracts** | **299** combos (`123` cards, `1,196` cells; universal 3-leg `MAK→MAD→MAK`) | **46** (V1) / **47** (V2 incl. 1 expired `fixid=3769`) | Split: `comtype=0` Net (`PF`, `+7k–14.1k` margin) vs `comtype=1` Gross (`SV`, `+40k–67.6k` margin; `22,000` ledger slab) | No | **Direct Originator** (resold 1:1 by TFC; 3 `data-api="2"` partner feeds currently fail on expired token) |
| **[TFC Tours](tfctours/README.md)** | **5 Portals**: `groups.tfctours.com`, `/admin-portal/`, `agent.tfctours.com`, `www.tfctours.com`, `theflightcentre.pk` | Vite React (`3.41 MB` + `4.37 MB` Admin) + Express/MongoDB + IATI Java EE + Next.js 16 · **`192 + 14 = 206` endpoints** | **604** Public (`305 ecrm` + `299 upsky`; **`0` native!**) | **404** Auth (`357` Public w/ `upsky: 0`) + **21** Private + **249** IATI GDS | B2B Net (`incentive: 0` + server `supplier-margin`/`package-margin`); Tickets stack server 3-scope `PricingRule` + `+1,000` client margin (`-1,000` logged-out delta!) | No *(paid add-on)* | **Meta-Aggregator** (`357` non-UpSky tickets via `mct`/`al-haider`/`amaar-shoaib` + 8-PCC IATI GDS + Calculators + Backup) |
| **[Jinnah Travels](jinnah/README.md)** | `jinnahtravel.com` + `api.jinnahtravel.com` + upstream `fullumrahpackage.com` (`FUP`) | Next.js App Router (`44` chunks) + Express/PG/Redis + FUP eTravel CRM facade · **`22` API endpoints** (+ `15` FUP routes/APIs) | **3,443** avail (`3,515` total across **`205` groups / `7,631` seats**; `100` groups hidden on `/groups`!) | **0** on Jinnah *(**`205/205` priced** `PKR 137k–193k` on FUP `/api/tickets`!)* | Public B2C Retail (`...99` PKR; **`0 PKR` delta** vs upstream FUP across all `13,772` adult prices; `0` markup & `0` commission default) | **YES — 4 Free Gifts** *(from FUP)* | **High-Volume Retail & Ziyarat** (`fullumrahpackage.com` independent Arch Tech eTravel CRM tenant) |
| **[Rahimia Group](rahimia/README.md)** | `rahimiagroup.pk` (B2B CRM) + `rahimiagroup.com` (`72` SAR cards + `45` Elementor CSS photos) | Arch Tech eTravel CRM 15/16 (ASP.NET 4.8 / XPO / MVC 5.3 / Web API 2) · **`56` operations + `18` master tables** | **305** (`108` flights; `3,137` avail / `3,577` total seats; `1` `UP-101570` 48d bug) | **0** live (`[]` local & federated) | B2B Net / `*999` (`11` `*998` rows; `GetTotalDiscount = 0`; 10-yr sweep `0` txns; keep `commissionDeductionPkr = 0`) | No *(optional paid)* | **Direct Originator** (independent Arch Tech eTravel CRM tenant; resold 1:1 by TFC as `ecrm`!) |

*(Note: 5th registered supplier **SAER** / `saer_mcp` is a separate portal `saer.pk` currently paused in Al Ramlah's runner and documented in [`_current-repo-sync-and-cdd-audit.md`](_current-repo-sync-and-cdd-audit.md).)*

---

## 3. Complete Per-Vendor Encyclopedia File Directory (`66` Files Total)

### 3.1 UpSky Group (`upsky/` — `15` Files)
- **[README.md](upsky/README.md)** — Executive quick facts & Pass-2 module overview
- **[01-business-model-and-pricing.md](upsky/01-business-model-and-pricing.md)** — Single-rupee `comtype=0` (`+7k–14.1k`) vs `comtype=1` (`+40k–67.6k`) unit economics across 9 sampled packages, infant (`PKR 72,000`) & whole-room (`2x`/`3x`) rules
- **[02-sitemap-and-ui-flows.md](upsky/02-sitemap-and-ui-flows.md)** — Complete map of `34+` verified UI routes (`104` unique `href`s across 4 navigation shells: root, `package/`, `package2/`, `newusers/`) & `poster.php` 4-theme studio
- **[03-auth-sessions-and-security.md](upsky/03-auth-sessions-and-security.md)** — `PHPSESSID` forensics, missing headers, 141–165 hidden-input cost/supplier/PNR leaks (`data-sup="MAHAM"`), `?price=` tampering & `ledpdf.php` IDOR
- **[04-api-catalog/INDEX.md](upsky/04-api-catalog/INDEX.md)** — Master catalog of **`49` distinct PHP/AJAX/crawler paths / `71` HTTP route-mode contracts** (100% reconciled):
  - [auth.md](upsky/04-api-catalog/auth.md) (`6` paths / `10` contracts)
  - [packages.md](upsky/04-api-catalog/packages.md) (`5` paths / `6` contracts — incl. 9 `confirm-package-old.php` samples & `poster.php`)
  - [tickets.md](upsky/04-api-catalog/tickets.md) (`9` paths / `13` contracts — all `12/12` `ajax-groups-new.php` tab combos, broken `db_type=UMRAH GROUP`, V1 `46` vs V2 `47` `fixid=3769` diff, `tn_type`/`fam_type`/`api_type=amaar` & `ajax_api_call.php` `"Invalid token."`)
  - [hotels-and-calculator.md](upsky/04-api-catalog/hotels-and-calculator.md) (`7` paths / `10` contracts — 20 master dropdown hotels vs `0` active `hotel_rates` on GET/POST, `ajax_index.php`, 5 visas & mixed SAR/PKR `trate.php` matrix)
  - [bookings-and-ledger.md](upsky/04-api-catalog/bookings-and-ledger.md) (`17` paths / `27` contracts — incl. `2024–2027` historical ledger & booking sweeps)
  - [utilities.md](upsky/04-api-catalog/utilities.md) (`5` paths / `5` contracts)
- **[05-inferred-database-and-domain-model.md](upsky/05-inferred-database-and-domain-model.md)** — Reconstructed MySQL ERD, column names, 10+ supplier `acc_id`s & lifecycles
- **[06-inventory-catalog-and-inclusions.md](upsky/06-inventory-catalog-and-inclusions.md)** — Live census (`123` cards / `299` combos / `1,196` cells / `46–47` tickets), universal 3-leg `MAK→MAD→MAK` split stays (and omitted Madinah UI bug), `111/123` (`90.2%`) `visa_type="transport"` trap & `46/46 KG` vs `23/46 KG` baggage
- **[07-frontend-and-devtools-forensics.md](upsky/07-frontend-and-devtools-forensics.md)** — Network waterfall, CDNs, Bootstrap/jQuery/`html-to-image` poster stack & Journey Online DNA
- **[08-clone-blueprint-and-sync-mapping.md](upsky/08-clone-blueprint-and-sync-mapping.md)** — Clean-room replica blueprint & 10-point honest gap audit vs `upsky-mcp` & `web/`

### 3.2 The Flight Centre / TFC Tours (`tfctours/` — `17` Files)
- **[README.md](tfctours/README.md)** — Executive quick facts across TFC's 5-portal ecosystem (`groups.tfctours.com`, `/admin-portal/`, `agent.tfctours.com`, `www.tfctours.com`, `theflightcentre.pk`)
- **[01-business-model-and-pricing.md](tfctours/01-business-model-and-pricing.md)** — 8-vendor ticket aggregation, dual-layer server (`PricingRule` + `supplier-margin`/`package-margin`) + 4-tier client margin stack, `-1,000 PKR` logged-out inversion, live 8-PCC IATI `service_fee`/`supplement` & `"Remove Agency Commission"` proof
- **[02-sitemap-and-ui-flows.md](tfctours/02-sitemap-and-ui-flows.md)** — `74`-route Agency sitemap (`16`-key `SubAgent` RBAC) + **`65`-route `/admin-portal/` sitemap** (`51` functional + `14` TailAdmin demo routes, **`56`-key Admin RBAC**, `2,000`-agency cap), Tesseract.js v7.0.0 MRZ OCR & `jsPDF` quotation cart
- **[03-auth-sessions-and-security.md](tfctours/03-auth-sessions-and-security.md)** — `frontend_token` vs `admin_token` (30m idle logout), `plainPassword` registration & `?password=...&auto=true` GET impersonation leak, unauthenticated `357`-PNR public stream leak, 718-GL-account Zip Accounts BOLA, origin IP `72.60.193.91` & cross-portal `F` vs `A+` headers
- **[04-api-catalog/INDEX.md](tfctours/04-api-catalog/INDEX.md)** — **100% reconciled master catalog of `192` unique `groups.tfctours.com/api` endpoints** (`39` verified live + `153` static; `81` Agency + `111` Admin-only) + `14` sibling endpoints (`206` total):
  - [auth.md](tfctours/04-api-catalog/auth.md) (`49` endpoints)
  - [packages.md](tfctours/04-api-catalog/packages.md) (`33` endpoints — incl. `:id` HTTP `500 CastError` proof & Admin `supplier-margin`/`package-margin`)
  - [group-tickets.md](tfctours/04-api-catalog/group-tickets.md) (`18` endpoints — incl. auth `404` vs public `357` stream diff, `Private` `:id` 26-key schema & `/api/pricing-rules`)
  - [flights-iati.md](tfctours/04-api-catalog/flights-iati.md) (`20` endpoints — incl. live `LHE -> JED` `249` flights / `251` fares across 8 PCCs & Admin `ZIP_VOUCHER_PRECHECK`)
  - [calculators.md](tfctours/04-api-catalog/calculators.md) (`31` endpoints)
  - [hotels-and-margins.md](tfctours/04-api-catalog/hotels-and-margins.md) (`10` endpoints)
  - [bookings-and-ledger.md](tfctours/04-api-catalog/bookings-and-ledger.md) (`31` endpoints — incl. `822` `/api/activity-logs` entries & Zip Accounts)
- **[05-inferred-database-and-domain-model.md](tfctours/05-inferred-database-and-domain-model.md)** — Reconstructed MongoDB/Mongoose ERD (`umrahPackagemodel`, `PricingRule`, `GlobalSettings` `timeSlabs`), ObjectId `:id` trap & state machines
- **[06-inventory-catalog-and-inclusions.md](tfctours/06-inventory-catalog-and-inclusions.md)** — Live census (`604` pkgs, `404` auth / `357` public unified tickets, `21` private, `249` IATI flights, `465` Admin `cities.json` airports, `30` hotels, `62` transport routes) & inclusions matrix
- **[07-frontend-and-devtools-forensics.md](tfctours/07-frontend-and-devtools-forensics.md)** — 100% multi-chunk dissection (`3.41 MB` Agency + 4 lazy chunks + `4.37 MB` TailAdmin SPA + 2 lazy chunks), CDNs & 9 live bugs
- **[08-clone-blueprint-and-sync-mapping.md](tfctours/08-clone-blueprint-and-sync-mapping.md)** — Clean-room unified monorepo blueprint & 14-point honest gap audit vs `tfctours-mcp` & `web/`
- **[09-sibling-portals-and-gds.md](tfctours/09-sibling-portals-and-gds.md)** — Deep forensic dossier on `/admin-portal/` (`4.37 MB`), `agent.tfctours.com` (IATI Java EE B2B GDS, `11` endpoints), `www.tfctours.com` (Next.js 16 Vercel B2C, `34` URLs, `llms.txt`, static SAR calculator, `3` Turnstile/Resend APIs), and `www.theflightcentre.pk` (IATI AeroBilet B2C OTA)

### 3.3 Jinnah Travels (`jinnah/` — `15` Files)
- **[README.md](jinnah/README.md)** — Executive quick facts, `fullumrahpackage.com` lineage & module overview
- **[01-business-model-and-pricing.md](jinnah/01-business-model-and-pricing.md)** — B2C retail lead-gen vs white-label B2B Poster Studio, `0 PKR` `.99` upstream FUP passthrough, all 14 CWB/infant bands & `409` concurrency
- **[02-sitemap-and-ui-flows.md](jinnah/02-sitemap-and-ui-flows.md)** — `3,463`-URL sitemap, hidden `/posters`/`/compare`/`/shortlist`, verified `/alerts/confirm` & `/alerts/unsubscribe` (`noindex`), `0` CMS `[page]` guides, PWA (`/manifest.webmanifest`, `/sw.js`, `/offline.html`) & EN/UR RTL switcher
- **[03-auth-sessions-and-security.md](jinnah/03-auth-sessions-and-security.md)** — Public vs Admin cookie auth, Turnstile, `ratelimit-limit: 300`, HSTS/CSP/Helmet audit & client storage
- **[04-api-catalog/INDEX.md](jinnah/04-api-catalog/INDEX.md)** — Master catalog of **`22` verified & bundle-extracted endpoints** (`7` live GET + `11` public write/token + `4` admin) on `api.jinnahtravel.com`:
  - [packages.md](jinnah/04-api-catalog/packages.md) (incl. `?group=UG-101982` hidden-group breakthrough, CSV `?code=`, & `alternatives[]`)
  - [groups-and-flights.md](jinnah/04-api-catalog/groups-and-flights.md) (incl. `page > totalPages` clamping trap & `?rows=false`)
  - [hotels.md](jinnah/04-api-catalog/hotels.md) (`19` API hotels + `4` live `/hotels/:slug` captures)
  - [leads-alerts-posters-and-telemetry.md](jinnah/04-api-catalog/leads-alerts-posters-and-telemetry.md) (incl. `POST /api/v1/alerts/confirm` & `POST /api/v1/alerts/unsubscribe` + admin book download routes)
  - [system-and-rate-limits.md](jinnah/04-api-catalog/system-and-rate-limits.md) (verbatim `GET /api/v1/filters` `3,515` vs `3,443` dumps & rate-limit mechanics)
- **[05-inferred-database-and-domain-model.md](jinnah/05-inferred-database-and-domain-model.md)** — Reconstructed PostgreSQL/Redis ERD, `UP-*`/`UG-*`/UUIDv7 taxonomy & **`105/105` (`59/59` collision) mathematical proof** of `DISTINCT ON (group_title)` hiding `100` groups (`4,377` seats = `57.36%`)
- **[06-inventory-catalog-and-inclusions.md](jinnah/06-inventory-catalog-and-inclusions.md)** — Complete `205`-group / `3,443`-package / `7,631`-seat census (`105` visible vs `100` hidden), set-theoretic `|19 ∪ 21| = 25` hotel reconciliation, asymmetric `23/23+23 kg` SV baggage & 4 complimentary Ziyarat gifts
- **[07-frontend-and-devtools-forensics.md](jinnah/07-frontend-and-devtools-forensics.md)** — 100% `44`-chunk Next.js webpack manifest (`0` lazy `import()`, `0` custom Server Actions), PWA Service Worker, full `en`/`ur` dictionaries & `<canvas>` PNG card copier
- **[08-clone-blueprint-and-sync-mapping.md](jinnah/08-clone-blueprint-and-sync-mapping.md)** — Exact replica blueprint (keyed on `group_code`, never `PackageTitle`) & 8-point honest gap audit vs `jinnah-travels-mcp` & `web/`
- **[09-upstream-fullumrahpackage-forensics.md](jinnah/09-upstream-fullumrahpackage-forensics.md)** — Dedicated upstream forensics on `https://fullumrahpackage.com` (`FUP`): Arch Tech eTravel CRM + invoXol Next.js facade, `0 PKR` price identity across `3,443` packages, verified `GET /api/tickets` (`205/205` priced standalone flight tickets `PKR 137k–193k` adult / `132k–177k` child / `28.5k` infant across `7,623` seats) & `GET /api/hotels` (`23` folders / `311` photos), 48-field mapping, `"850 MERTER"` regex bug on `Zad Al Bait`, and 5-point independence proof vs Rahimia (`rahimiagroup.pk`)

### 3.4 Rahimia Group (`rahimia/` — `16` Files)
- **[README.md](rahimia/README.md)** — Executive quick facts across `rahimiagroup.pk` (B2B CRM) & `rahimiagroup.com` (WordPress SAR hotel showcase)
- **[01-business-model-and-pricing.md](rahimia/01-business-model-and-pricing.md)** — Dual-domain model, dual-currency `SAR`/`PKR` B2B ledger, `*999`/`*998` charm prices, `GetTotalDiscount = 0`, 10-year (`2016–2027`) historical sweep & commission guard
- **[02-sitemap-and-ui-flows.md](rahimia/02-sitemap-and-ui-flows.md)** — `45+` eTravel CRM WebForms, MVC & public `.com` routes (`ChangeLogo.aspx`, `List.aspx` ×3, `Bookings2.aspx` `500`, `KSAReports.aspx` modes), mega-menu & `sessionStorage` handoffs
- **[03-auth-sessions-and-security.md](rahimia/03-auth-sessions-and-security.md)** — `SEC-01`–`SEC-09`: `LoginVerify.aspx` GET-credential leak, unauthenticated `/api/UmrGroupView` (`586 KB`) & `/api/TikGroupView`, `500` stack/parser leaks, and `Bookings.aspx` `ddlCustomer` 10-sub-agency enumeration
- **[04-api-catalog/INDEX.md](rahimia/04-api-catalog/INDEX.md)** — Master catalog of **`56` HTTP endpoints, `*CB.aspx` `QueryType` branches & DevExpress callbacks** across 5 domains:
  - [auth-and-crm.md](rahimia/04-api-catalog/auth-and-crm.md) (login, all 8 `DevMasterCB` `QueryType`s, `ChangeLogo.aspx`, `/robots.txt`/`/swagger`/`/api/help` `404` probes)
  - [umrah-groups.md](rahimia/04-api-catalog/umrah-groups.md) (`/UMR/GetUmrGroupViewData`, `/api/UmrGroupView`, `12/12` `GetHotelPictures` `[]` probes, discounts & reservation submit)
  - [ticket-groups.md](rahimia/04-api-catalog/ticket-groups.md) (`/TIK/GetTicketGroupViewData`, unauth `/api/TikGroupView`, `/api/TikGroupView/customer` & `SaveReservationTyped`)
  - [bookings-and-ledger.md](rahimia/04-api-catalog/bookings-and-ledger.md) (`BookingsCB`, `NewQuickBookingCB`, `VouchersCB`, `List.aspx`, `TransferMutamerCB`/`CB2`, `KSAReportsCB`, `ReportsCB`, `MyAccount.aspx` & `UmrahDashbaord.aspx`)
  - [utilities.md](rahimia/04-api-catalog/utilities.md) (`PackageCalculatorCB` + `ddlHotel1` zero-tariff root-cause proof & client JS bugs)
- **[05-inferred-database-and-domain-model.md](rahimia/05-inferred-database-and-domain-model.md)** — Reconstructed DevExpress XPO / SQL Server 21-entity ERD, GUIDs & `UG-`/`UP-`/`UR-` lifecycles
- **[06-inventory-catalog-and-inclusions.md](rahimia/06-inventory-catalog-and-inclusions.md)** — Live census (`305` pkgs / `108` flights / `3,137` avail of `3,577` seats / `12` CRM hotels + verbatim `72`-card `rahimiagroup.com` SAR & `45`-photo Elementor CSS catalog), sparse baggage (`6/305`) & inclusions matrix
- **[07-frontend-and-devtools-forensics.md](rahimia/07-frontend-and-devtools-forensics.md)** — Porto Admin dual theme, 70 jQuery errors, 442 `console.log`s, `debugger;` statements, WebForms JS bugs & payload budgets
- **[08-clone-blueprint-and-sync-mapping.md](rahimia/08-clone-blueprint-and-sync-mapping.md)** — Replica blueprint & 4–5 GET sync mapping to Al Ramlah's DB/runner (PKT `/Date(ms)/` guard, `FligntNo` typo guard, `12/12` master `HotelOid` alias seeding, and **`UP-101570` 48-day return-date quarantine guard**)
- **[09-master-reference-catalogs.md](rahimia/09-master-reference-catalogs.md)** — **100% verbatim extraction of all `18` embedded CRM master tables** (`16` Shirkas, `13` Saudi UOs, `4` Package Tiers, `6` Room Types, `9` Room Views, `6` Meal Plans, `47` Calculator + `14` Voucher Transport Routes, `15+1` Vehicles, `6` KSA Fleet Vendors, `95` Makkah/`67` unique + `94` Madinah/`66` unique + `138` KSA Report Hotels, `125` Airlines, `70` Airports, `17` Mahram Relations, `2` Gender GUIDs & `25` Enums)
- **[10-umrah-feed-data-dictionary-and-diff.md](rahimia/10-umrah-feed-data-dictionary-and-diff.md)** — **100% `67`-field Web API vs `61`-field MVC data dictionary & `305`-row mathematical diff** (`1,525/1,525` PKT `UTC+5` date proofs, `0` mismatches across `18,605` cells, all `23` flight schedules, quartiles, `UP-101365` zero-`Sharing` 5-star row, all `11` `*998` `TripleRoom` rows, `51` active seat-velocity groups & `UP-101570` 48-day anomaly)

---

## 4. Wiring Into Al Ramlah CDD/SDD Governance

1. **Active Gate 1 & Gate 5 Wiring (Verified `9/9` via `npm run cdd:check`)**:
   - `web/docs/INDEX.md` links [`docs/vendors/INDEX.md`](INDEX.md), [`_cross-vendor-comparison.md`](_cross-vendor-comparison.md), and [`_current-repo-sync-and-cdd-audit.md`](_current-repo-sync-and-cdd-audit.md) under **Capability 4** and **Complete Governance & Runbook Directory**.
   - Root `AGENTS.md` and `web/AGENTS.md` carry concise pointers to this Vendor Intelligence Atlas well inside Gate 1's `< 24 KB` per-file / `< 120 KB` aggregate rules budget.
2. **Next Implementation-Slice Enhancements**:
   - Add a nested `web/lib/vendor-sync-runner/AGENTS.md` (+ paired `CLAUDE.md`) encoding the Pass-2 per-vendor ingestion & quarantine invariants (`G-01`–`G-15`), and add single-line pointers in `web/app/admin/AGENTS.md` and `web/db/AGENTS.md`.
   - Extend `web/scripts/verify-cdd.mjs` Gate 3 (vendor MCP parity across all 4 harness configs), Gate 5 (recursive link & secret/cookie/PNR scan across all `66` files under `web/docs/vendors/**`), and Gate 7 (`0026+` `done` scope-vs-spec status parity).
