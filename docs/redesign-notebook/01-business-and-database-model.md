# Phase 1.1 — Al Ramlah Travels: Business Structure, Platform Workflows & Complete 39-Table Database Model

**Verified Against Codebase**: `2026-12-29` (100% line-verified against `web/db/schema/*.ts`, `web/docs/CONSTITUTION.md`, `web/PRODUCT.md`, and `web/app/(public)/**/page.tsx`)  
**Interactive Visual Companion**: [`diagrams/01-current-database-erd.html`](diagrams/01-current-database-erd.html)

---

## Part A — Business Structure & What Services Al Ramlah Travels Offers

Al Ramlah Travels (`سفريات الرملة`, Lahore Cantt HQ, `https://alramlahtravels.com`) operates a **Haramain pilgrimage commerce, bespoke quoting, and agency operations platform** serving Pakistani families (`LHE`, `KHI`, `ISB`, `MUX`, `PEW`, `SKT`, `LYP`, `UET`) and overseas Pakistani diaspora (UK, US, CA, UAE).

### The 6 Business Verticals

| # | Vertical | How It Is Priced Today | Current Supply Source | Current Status in `web/` |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Fixed Group Umrah Packages** (`with_flight`) | Fixed PKR per person across up to 7 tiers (`Sharing`, `Quint`, `Quad`, `Triple`, `Double`, `Child Without Bed`, `Infant`). `0` = `"On Request"`. | Synced from B2B wholesalers (`UpSky`, `TravelNetwork`, `Rahimia`, `SkyPass`, `KPT`, `Jinnah`, `SAER`, `TFC`) + manual Studio entries. | **Built & Live**, but stored across 3 tangled tables (`group_packages` + `group_departures` + `vendor_sync_items` JSONB). |
| **2** | **Land-Only Umrah Packages** (`land_only`) | Fixed PKR (Visa + Hotels + Transport, customer arranges own flight — e.g., diaspora or separate GDS ticket). | Schema supports `packageMode = 'land_only'`; SAER has `207` Land-Only combos, **0% synced today**. | **Schema exists, supply barely wired**. |
| **3** | **Standalone Group Tickets** | Fixed PKR (`Adult`, `Child`, `Infant`) across 5 categories: `umrah` (RT), `ksa_one_way`, `uae_one_way`, `gulf_other`, `uk_other`. **100% Economy class** blocks. | Synced from `TravelNetwork`, `SkyPass`, `UpSky`, `KPT`, `SAER`, `TFC` (and audited candidates `Al-Haider`, `Al-Saboor`, `MCT`, `Amaar Shoaib`). | **Built & Live** (`group_tickets` table + `/group-tickets` public board). |
| **4** | **Custom 5-Pillar Umrah & Standalone Services** (`Visa`, `Flights`, `Hotels`, `Transport`, `Ziyarat`) | **Dual-Mode Rule (`CONST-DOM-03`)**: `Visa Only` = Fixed PKR (`short_term` <=30d / `long_term` 31–90d). Any combo with Flights/Hotels/Transport/Ziyarat = `"Live Rate — Confirmed upon submission"`. | Manual admin tables (`visa_rates`, `hotels` flat SAR columns, `transport_rates`, `ziyarat_places`). **Synced `vendor_catalog_rates` are NOT wired in.** | **Built, but rate tables are disconnected & too flat** (no seasonal slabs, no Thu/Fri weekend rates, no vendor comparison). |
| **5** | **Live On-Demand GDS / NDC Flights** *(Business/First, non-group dates, multi-city, immediate PNR)* | Live dynamic fare (`Base + Tax + Fee` minus GDS/NDC commission, e.g. `-3%` SV/PK on TravelsNetwork). **NEVER cron-synced** (live fare volatility + hold rules). | External portals today (`TravelsNetwork.pk` 6-provider, `Al-Saboor` zero-2FA Sabre GDS+NDC, `KPT` Travelport, `TFC` IATI 8-PCC, `Amaar Shoaib` Sabre EDIFACT). | **100% Missing inside `web/`** — consultants open external portals manually; zero DB schema for live quotes or hold timers. |
| **6** | **Hajj 2027 Pre-Registration** | Strictly indicative PKR estimates (`Maktab` tier + regulatory disclaimer; `0` deposits collected online). | Manual `hajj_packages` table. | **Built & Clean** (low complexity). |

### Non-Negotiable Haramain Domain Laws (From `CONSTITUTION.md`)
These real-world pilgrimage rules are enforced in your backend and should be preserved in V2:
1. **Makkah Has No Airport (`CONST-DOM-04`)**: Any itinerary starting in Makkah locks Entry Airport to Jeddah (`JED`) + ground transfer.
2. **Beds/Seats vs. Passports (`CONST-DOM-05`)**:
   - `totalPassportCount = Adults + Children + Infants` (every soul needs a passport + visa).
   - `bedAndSeatCount = Adults + Children` (`Infants < 2 yrs` occupy `0` hotel beds and `0` flight/vehicle seats, paying infant airfare + visa only).
   - `childrenWithoutBed` (`CWB`, `<= children`) gets a flight seat + visa + transport seat, with `0` hotel bed.
3. **Server-Derived Visa Duration (`CONST-DOM-01` & `02`)**: Never let pilgrims manually pick `short_term` vs `long_term` — compute `totalKsaDays = nights + 1` on the server (`<=30d` vs `31–90d`). Standalone Visa uses fixed PKR; hotel-linked Visa uses Masar SAR brackets (`10d/15d/21d/28d`) × `sarToPkrRate`.
4. **Atomic Seat Holds Only on `approved` (`CONST-DOM-07`)**: Submitting a public inquiry does NOT lock seats. Seats (`booked_seats += Adults + Children`) deduct atomically via `SELECT ... FOR UPDATE` only when an admin moves an application to `approved` (and release on `approved → rejected | cancelled`).
5. **Voucher Unlock Gate (`CONST-DOM-08`)**: Public signed QR voucher (`/voucher/[token]`) unlocks ONLY when `status === 'approved'` AND `paymentStatus IN ('deposit_paid', 'paid_in_full')` with positive verified payments (returns HTTP `403` otherwise).
6. **Zero Wholesale Leaks (`CONST-SEC-04` & `CONST-SEO-03`)**: Public pages and non-`super_admin` (`staff`) sessions NEVER see vendor names, raw vendor codes (`ART-` masked), wholesale SAR costs, vendor net PKR costs, supplier commissions, or profit margins.
7. **Zero-Maintenance WhatsApp (`CONST-OMNI-01` / `OD-12`)**: No unofficial Baileys sockets or heavy WABA webhook server — all WhatsApp handoffs use clean sanitized `wa.me/<e164>?text=...` deep links + Resend email fallback.

---

## Part B — How the Platform Works End-to-End Today

```text
PUBLIC STOREFRONT (20 indexable route patterns in app/(public)/)
  ├── Discovery: /, /umrah-packages/[slug]/[facet], /group-tickets/[route],
  │              /hotels/[city]/[hotelSlug], /umrah-visa, /hajj-2027, /ziyarat/[city], /guides/[slug]
  ├── Conversion (4 Inquiry Sources → writes to `applications`):
  │     1. Fixed Umrah Package Modal  → source = "group_booking"
  │     2. Group Ticket Modal         → source = "group_ticket"
  │     3. Custom 5-Pillar Wizard     → source = "custom_builder" (+ stays & transport rows)
  │     4. Hajj 2027 Form             → source = "hajj_inquiry"
  └── Self-Service Portals:
        • /track               (ART-XXXX + phone anti-enumeration lookup)
        • /documents/[token]   (Pilgrim passport / CNIC / visa-photo upload → private R2)
        • /voucher/[token]     (Signed QR confirmation voucher — gated on approved + verified payment)

ADMIN OPERATIONS (app/admin/(dashboard)/)
  ├── /admin            → Executive KPIs & SLA alerts
  ├── /admin/desk       → Kanban pipeline (`pending_quote → quoted → revision_requested → approved`) + contact messages
  ├── /admin/applications/[id] → Dossier, agreed PKR total, `application_payments` ledger, document verification, voucher
  ├── /admin/studio     → Package workbench, Group Tickets workbench, Vendor Sync Inbox & Staged Review Queue
  ├── /admin/catalog    → Manual Visa, Airlines/Cities, Hotels (+ merge/verify), Vehicles, Transport Sectors/Rates, Ziyarat, Hajj, CMS
  ├── /admin/campaigns  → Core 5 Social Scheduler (IG, FB, YT, GBP, TikTok) via Trigger.dev v4
  └── /admin/settings   → Agency NAP/IBAN/ROE, Staff RBAC, Social OAuth, Health diagnostics
```

---

## Part C — Complete 39-Table Database Encyclopedia (`web/db/schema/`)

Every single table currently defined in Drizzle ORM (`39` tables, `46` enums, `41` SQL `CHECK` constraints across `9` schema modules):

### Domain 1 — B2B Suppliers, Sync Engine & Canonical Hotel Resolution (`suppliers.ts` — 6 Tables)

| Table | Purpose | Key Columns & Mechanics | Constraints / Relations |
| :--- | :--- | :--- | :--- |
| **`suppliers`** | Master registry of B2B vendors & pricing/fulfillment rules | `slug`, `codePrefix`, `vendorAdapter` (9 enum values: `manual` + 8 MCPs), `supplierTier` (`direct \| consolidator \| reseller`), `priorityRank`, `defaultPriceBasis` (`b2b_net \| commission_gross \| public_retail`), `seatFulfillmentMode` (`held_allotment \| prepaid_unheld \| on_request`), `bankSettlementReady`, `holdPolicySummary`, `requiresPortal2fa`, `autoPublishPackages/Tickets/NewItems`, `umrahMarkupMode/Value`, `ticketMarkupMode/Value`, `infantMarkupMode/Value`, `cwbMarkupValue`, `commissionDeductionPkr`, `ticketUmrahCommissionDeductionPkr`, `ticketOtherCommissionDeductionPkr` | Unique non-manual `vendorAdapter`; `ON DELETE RESTRICT` on all downstream tables. |
| **`vendor_sync_items`** | Raw/compacted upstream staging & audit mirror per supplier item | `supplierId`, `itemKind` (`umrah_package \| group_ticket`), `vendorExternalRef`, `flightGroupKey`, `upstreamSource`, `payloadJson` *(untyped JSONB holding compacted `#1..#512` hotel matrix & `portalMeta`)*, `status` (`staged \| published \| dismissed \| removed_upstream \| quarantined`), `publishedPackageId`, `publishedDepartureId`, `publishedTicketId`, `lastSyncedAt` | Unique `(supplierId, vendorExternalRef)`. Acts as the hidden source of truth for multi-hotel options! |
| **`hotel_aliases`** | Learned vendor-name → canonical `hotels.id` mapping | `hotelId`, `city`, `aliasName`, `normalizedAlias`, `supplierId` (nullable for global alias), `vendorHotelRef` (e.g., Rahimia `HotelOid` GUID) | 3 partial unique indexes covering global alias, per-supplier alias, and per-supplier `vendorHotelRef`. |
| **`vendor_catalog_rates`** | Synced component tariffs from vendor calculators/rate pages | `supplierId`, `rateKind` (`hotel_nightly \| umrah_visa \| transport_route`), `vendorRef`, `hotelId`, `city`, `title`, `routeOrVehicle`, `primaryNetPkr`, `secondaryNetPkr`, `tertiaryNetPkr`, `currency` (`PKR \| SAR`), `roePkrPerSar`, `validFrom`, `validUntil`, `mealPlan`, `ratesJsonb` (`sharing..hexa, adult/child/infant, *NetSar`), `includesTransport`, `metadataJson` | Unique `(supplierId, rateKind, vendorRef)`. **Currently populated by sync, NEVER read by Custom Builder or Catalog!** |
| **`vendor_sync_runs`** | Per-phase telemetry & error log for every sync execution | `runId`, `supplierId`, `triggerKind` (`scheduled \| manual \| bootstrap \| publish_staged`), `phase` (`phase1_fast \| phase2_deep \| reconcile`), `status` (`running \| succeeded \| partial \| cooldown \| drop_breaker \| failed`), `httpStatus`, `cooldownUntil`, counters (`itemsFetched/Changed/Published/Staged/Quarantined/Closed`), `dropRatioPrev/Curr`, `failureKind`, `warningsJson`, `metricsJson` | Indexed on `(supplierId, startedAt DESC)` and `(runId, supplierId, phase)`. |
| **`vendor_sync_settings`** | Singleton remote control plane for the sync runner | `id = 'default'`, `globalEnabled` (default `false`), `windowStartPkt` (`09:00`), `windowEndPkt` (`23:00`), `cadenceMinutes` (`45`), `dropBreakerRatio` (`0.5`), `dropBreakerConfirmations` (`2`), `updatedByUserId` | Served via `GET /api/admin/vendor-sync/config` to the local/Linux runner. |

---

### Domain 2 — Sellable Inventory: Packages, Departures, Group Tickets & Hajj (`packages.ts` — 4 Tables)

| Table | Purpose | Key Columns & Mechanics | Constraints / Relations |
| :--- | :--- | :--- | :--- |
| **`group_packages`** | Umrah package headers (lead hotel pair + retail & net prices + curation locks) | `title`, `slug`, `tier` (`economy..vip_5star`), `packageMode` (`with_flight \| land_only`), `durationDays`, `makkahNights`, `madinahNights`, `airlineId`, `makkahHotelId`, `madinahHotelId`, hotel snapshot fields (`*NameSnapshot`, `*DistanceMeters`, `*Stars`, `*IsShuttle`, `*OrSimilar`), `stayLegsJson` (`StayLeg[]` for 3-leg stays), `hotelMealPlan`, `inFlightMealIncluded`, `roomOccupancyRulesJson` (`2x/3x` whole-room multiples), `includesVisa/Transport/Ziyarat`, `giftedInclusions`, **7 retail PKR tiers** (`sharing/quint/quad/triple/double/childWithoutBed/infant`), **7 wholesale net PKR tiers** (`netSharingPkr..netInfantPkr`), `supplierId`, `vendorExternalRef`, `upstreamSource`, `priceBasis`, `visibilityMode` (`live \| backup_standby`), `lockRetailPrices`, `lockCuratedHotels`, `hasCustomMarkup`, `isCuratedInStudio`, `multiHotelOptions` JSONB | Unique `(supplierId, vendorExternalRef)`. All prices `>= 0`; stars `1..5`. |
| **`group_departures`** | Flight schedules, seat allotments & date-specific overrides per package | `packageId`, `batchCode` (`ART-UF-...` unique), `departureCityId`, `departureDate`, `returnDate`, `totalSeats`, `bookedSeats`, `vendorReportedSeats`, `seatsPlus`, `status` (`open \| filling_fast \| sold_out \| closed`), `closedReason` (`manual_admin \| vendor_missing \| expired`), 5 optional price overrides, `canonicalFlightKey`, `arrivalAirportCode` (`JED`/`MED`), outbound/return flight #, times, next-day flags, baggage (`outboundBaggageKg`, `returnBaggageKg`), `isDirect`, `stopsCount`, `viaAirportCode`, `segmentsJson` (`FlightSegmentsJson`) | `bookedSeats <= totalSeats`; `returnDate >= departureDate`; `stopsCount 0..3`. Locked with `SELECT ... FOR UPDATE` on approval. |
| **`group_tickets`** | Standalone Economy group flight seat blocks | `slug`, `ticketCode` (`ART-TK-...`), `category` (`umrah \| ksa_one_way \| uae_one_way \| gulf_other \| uk_other`), `isRoundTrip`, `departureCityId`, `originCode`, `destinationCode`, `sector`, `airlineId`, `airlineNameSnapshot`, outbound/return flight # + dates + times + next-day flags, baggage, `mealIncluded`, `allowsChildren`, `allowsInfants`, `isDirect`, `stopsCount`, `viaAirportCode`, `segmentsJson`, `totalSeats`, `bookedSeats`, `vendorReportedSeats`, `seatsPlus`, `status`, `closedReason`, retail (`adult/child/infantPricePkr`) + net (`netAdult/Child/InfantPkr`), `supplierId`, `vendorExternalRef`, `canonicalTicketKey`, `upstreamSource`, `visibilityMode`, `lockRetailPrices`, `markupMode/Value`, `hasCustomMarkup` | Unique `(supplierId, vendorExternalRef)`. `adultPricePkr > 0`; `bookedSeats <= totalSeats`. |
| **`hajj_packages`** | Indicative Hajj 2027 Maktab catalog | `slug`, `title`, `seasonYear`, `maktabTier`, `durationDays`, Makkah/Madinah hotel names & distance labels, `aziziyahStayNotes`, indicative `sharing/quad/triple/double` PKR, `isIndicative`, `regulatoryDisclaimer`, `highlights` | Purely indicative (`OD-09e`). |

---

### Domain 3 — Master Reference Catalog & Manual Tariffs (`catalog.ts` — 8 Tables)

| Table | Purpose | Key Columns & Mechanics | Notes / Limitations |
| :--- | :--- | :--- | :--- |
| **`hotels`** | Canonical Makkah & Madinah hotel directory **+ flat manual SAR tariff** | `name`, `city` (`makkah \| madinah`), `canonicalKey`, `starRating`, `distanceMeters`, `distanceLabel`, `accessType` (`walking \| shuttle`), `"imageUrl"` *(quoted camelCase!)*, `galleryUrls`, `amenities`, `allowsSharedRooms`, `allowsPrivateRooms`, `availableRoomTypes` *(typed only `double \| triple \| quad`!)*, `offersDining`, `availableMealPlans`, flat meal add-ons (`breakfast/lunch/dinner/fullBoardPriceSarPerPax`), flat room tariffs (`sharing/room/quad/triple/doublePriceSar`), single `validFrom`/`validUntil`, `googleMapsUrl`, `latitude`, `longitude`, `isVerified` (default `false` — gates public `/hotels/[city]/[slug]`) | **Major bottleneck**: merges master hotel identity (photos, GPS, distance) with a single flat rate window. Cannot store multiple seasonal date slabs, weekday vs. Thu/Fri weekend prices, or multi-supplier SAR rates! |
| **`visa_rates`** | Manual Umrah visa pricing (`short_term`, `long_term`) | `tier` (unique: `short_term \| long_term`), `label`, `maxDays`, `pricePkr` (standalone fixed PKR), `priceSar`, `withoutMasarPriceSar`, `withMasar10DaysSar`, `withMasar15DaysSar`, `withMasar21DaysSar`, `withMasar28DaysSar`, `notes` | Only 2 rows; no supplier linkage, no adult vs child/infant split, no validity dates, hardcoded 4 Masar duration columns. |
| **`airlines`** | Reference airline table | `name`, `iataCode` (unique 3-char), `logoUrl`, `isDirectAvailable`, `isConnectingAvailable`, `isActive`, `sortOrder` | Clean reference table. |
| **`departure_cities`** | Pakistani departure airports | `cityName`, `airportCode` (unique 3-char: `LHE`, `KHI`, `ISB`, `MUX`, `PEW`, `SKT`, `LYP`, `UET`), `airportName`, `isActive`, `sortOrder` | Clean reference table. |
| **`vehicles`** | Ground transport fleet definitions | `name`, `category` (`sedan \| suv \| van \| minibus \| bus \| train`), `bookingMode` (`private_only \| shared_and_private \| shared_only`), `seatCapacity`, `luggageCapacity`, `allowsCustomPickupTime`, `defaultRateSar`, `ziyaratRateSar`, `"imageUrl"` *(quoted camelCase!)* | Clean fleet definitions; `defaultRateSar` is fallback when `transport_rates` row is missing. |
| **`transport_sectors`** | Point-to-point KSA ground routes | `code` (unique e.g. `JED_MAK`, `MAK_MED`, `MED_JED`), `label`, `originCity`, `destinationCity`, `originType/destinationType` (`airport \| hotel`), `supportsTrain`, `sharedBusRateSarPerPax`, `isSharedBusEligible`, `terminalParkingFeeSar`, `approxDistanceKm`, `approxDurationMinutes` | Clean sector definitions; missing multi-leg bundled package routes (e.g., full 4-leg `JED→MAK→MED→MAK→JED` roundtrip bundles that vendors like TFC/Rahimia/Amaar Shoaib price as a single package!). |
| **`transport_rates`** | 2D manual matrix: `sectorId × vehicleId` | `sectorId`, `vehicleId`, `rateSar`, `ratePkrOverride`, `notes` | Unique `(sectorId, vehicleId)`. **No supplier FK, no validity dates / Ramadan peak season slab, no multi-leg bundle support.** |
| **`ziyarat_places`** | Sacred Makkah & Madinah Ziyarat sites | `city`, `name`, `arabicName`, `description`, `"imageUrl"` *(quoted camelCase!)*, `isActive`, `sortOrder` | Clean content/reference table. |

---

### Domain 4 — Pilgrim Applications, Bookings, Payments & Documents (`applications.ts` — 6 Tables)

| Table | Purpose | Key Columns & Mechanics | Notes / Limitations |
| :--- | :--- | :--- | :--- |
| **`applications`** | Central 90-column booking, inquiry & direct financial ledger | `referenceNumber` (`ART-...`), `clientSubmissionId` (idempotency), `voucherToken`, `documentPortalTokenHash/Encrypted`, `source` (`custom_builder \| group_booking \| hajj_inquiry \| group_ticket`), `status` (`pending_quote \| quoted \| revision_requested \| approved \| rejected \| cancelled`), `presetMode` (9 modes), customer contact, traveller counts (`adults`, `children`, `childrenWithoutBed`, `infants`, `totalPassportCount`, `bedAndSeatCount`), 5 service pillar booleans, KSA dates & locked visa rate, flight prefs (`citySequence`, `entry/exitAirport`, `departureCityId`, `flightRouteType`, `cabinClass` [`economy \| business`], `preferredAirlineId`), inventory links (`groupPackageId`, `groupDepartureId`, `groupTicketId`, `selectedRoomType`, `selectedHotelOptionCode`, `hajjPackageId`), **single** supplier attribution (`supplierId`, `supplierPnr`, `vendorExternalRefSnapshot`, `rawOptionRefSnapshot`, `upstreamSourceSnapshot`, `inquirySnapshotJson`), direct financials (`agreedTotalPkr`, `depositRequiredPkr`, `amountPaidPkr`, `paymentStatus`, `supplierNetCostPkr`, `commissionPkr`), 7 UTM attribution columns, Ziyarat prefs, staff assignment & SLA timestamps | **Polymorphic mega-table**: forces 4 distinct booking types into 1 table; can only hold **1 supplier & 1 PNR** (breaks on multi-vendor Custom Umrah bookings!). |
| **`application_hotel_stays`** | Chronological hotel legs for Custom Builder bookings | `applicationId`, `stayOrder`, `city`, `hotelId`, `checkInDate`, `checkOutDate`, `nights`, `roomCategory` (`shared \| private`), `sharedRoomType`, `privateRoomAllocation` (`{double, triple, quad}` — **missing `quint`**), `mealPlan`, `includeBreakfast/Lunch/Dinner` | `ON DELETE CASCADE` from `applications`. No per-stay supplier or quoted SAR/PKR rate! |
| **`application_transport_segments`** | Ground transport legs for Custom Builder bookings | `applicationId`, `segmentOrder`, `sectorId`, `serviceType` (`private \| shared`), `vehicleId`, `vehicleQuantity`, `scheduledDate`, `pickupTime`, `notes` | `ON DELETE CASCADE` from `applications`. No per-segment supplier or quoted SAR/PKR rate! |
| **`application_payments`** | Append-only pilgrim payment & refund ledger | `applicationId` (`ON DELETE RESTRICT`), `entryType` (`payment \| refund`), `amountPkr > 0`, `paymentMethod` (`bank_transfer \| cash_lahore_hq \| cheque_pay_order \| online_gateway \| other`), `bankReference`, `receiptR2Key` (private R2), `recordedById`, `verifiedById`, `verifiedAt`, `voidedById`, `voidedAt`, `voidReason` | Clean financial ledger for **pilgrim-to-agency** money. **No counterpart table for agency-to-supplier payments/settlements!** |
| **`application_travellers`** | Per-passenger passport/CNIC roster for an application | `applicationId`, `slotIndex`, `category` (`adult \| child \| infant`), `categoryOrdinal`, `fullName`, `passportNumber`, `passportExpiryDate`, `nationalIdNumber`, `expiryOverrideByStaff/Reason`, `piiPurgedAt` | Unique passport per booking; 60d post-return PII purge supported cleanly. |
| **`application_documents`** | Per-traveller uploaded docs (`passport_bio_page`, `national_id`, `visa_photo`) | `applicationId`, `travellerId`, `docType`, `status` (`missing \| uploaded \| approved \| reupload_requested \| purged`), `storageKey` (private R2), `originalFilename`, `mimeType`, `sizeBytes <= 10MB`, `rejectionReason`, `reviewedByUserId`, `piiPurgedAt` | Very solid, well-constrained schema! |

---

### Domain 5 — Agency Settings, CMS & Social Marketing (`settings.ts` [1], `cms.ts` [4], `social-scheduler.ts` [3] — 8 Tables)

| Table | Module | Purpose |
| :--- | :--- | :--- |
| **`agency_settings`** | `settings.ts` | Singleton (`id = 'default'`): HQ NAP, hotlines, working hours, `slaOverdueHours` (`24`), live `sarToPkrRate` (`75`), regulatory licenses (`dts`, `mora`, `iata`, `ntn`), corporate bank IBAN + `ibanVerified` gate, and `inventoryRevision` cache-busting counter. |
| **`hero_slides`**, **`testimonials`**, **`faqs`**, **`contact_messages`** | `cms.ts` | Homepage hero image/video slides, verified pilgrim testimonials, categorized FAQs, and public contact form inbox (with 7-column UTM attribution). |
| **`social_integrations`**, **`scheduled_posts`**, **`scheduled_post_targets`** | `social-scheduler.ts` | Core 5 OAuth connections (encrypted tokens for IG/FB/YT/TikTok/GBP), scheduled posts & 2-step follow-up campaigns (`claimedAt`, `retryCount`, `triggerRunId`), and per-channel publish targets + live analytics. |

---

### Domain 6 — Auth, Security & Audit Trail (`auth.ts` [5], `audit-logs.ts` [2] — 7 Tables)

| Table | Module | Purpose |
| :--- | :--- | :--- |
| **`user`**, **`session`**, **`account`**, **`verification`**, **`rate_limit`** | `auth.ts` | Better Auth tables (`super_admin \| staff`, live `isActive` check, `mustChangePassword`, DB-backed auth rate limits). |
| **`audit_logs`** | `audit-logs.ts` | PostgreSQL trigger-enforced immutable audit trail (`BEFORE UPDATE OR DELETE` raises SQLSTATE `55000`) recording `actorId`, `actorRole`, `action`, `entityType`, `entityId`, `beforeJson`, `afterJson`. |
| **`rate_limit_buckets`** | `audit-logs.ts` | Serverless-safe PostgreSQL rate-limit counters for public forms, status tracker, and `/api/admin/vendor-sync`. |

---

## Part D — Honest Forensic Diagnosis: The 7 Architectural Cracks in the Current Model

Reading all 39 tables together makes it **immediately obvious** why the current system feels hard to manage and why adding real hotel rates, visa rates, transport rates, and live flight checks has felt painful:

1. **Crack #1 — Split-Brain Component Rates (`vendor_catalog_rates` vs. Flat Manual Tables)**
   - Vendors like **KPT** (`37` live SAR hotels), **SAER** (`40` hotels × `75.50`), **TFC** (`30` hotels, `62` transport routes, visas), **Rahimia** (`47` transport routes, `15` vehicles, `72` SAR cards), and **Amaar Shoaib** (`SAR 485/500` visa, `SAR 65/85` bus) give you live component rates.
   - Today, `vendor_catalog_rates` dumps them into generic `primaryNetPkr / secondaryNetPkr / tertiaryNetPkr` columns that **nothing in the Custom Builder or Admin Quoting Desk reads**.
   - Meanwhile, the manual `hotels` table tries to store a hotel's **identity** (name, GPS, photos, distance) AND a **single flat tariff** (`quadPriceSar`, `validFrom`, `validUntil`) in the same row — so it literally cannot represent:
     - Multiple date seasons (Jan vs. Ramadan vs. Shawwal)
     - Weekday vs. Weekend (Thu/Fri) Makkah/Madinah hotel rates
     - Meal-plan-specific supplier rates (RO / BB / HB / FB)
     - Multiple competing suppliers quoting the same canonical hotel!

2. **Crack #2 — Three-Way Package & Hotel-Matrix Storage Tangle**
   - A single synced Umrah flight with 15–512 hotel combinations is currently smeared across **3 places**:
     1. `group_packages` (lead hotel #1 + legacy `multi_hotel_options` JSONB)
     2. `group_departures` (flight schedule + seats + `canonicalFlightKey`)
     3. `vendor_sync_items.payload_json` (untyped JSONB holding compacted `#1..#512` hotel matrix tuples!)
   - Because of this split, `flight-matrix-engine.ts` has to join 4 tables and decode packed JSONB arrays at read time, and Admin Studio has to play gymnastics to let you edit markups or curate options.

3. **Crack #3 — Single-Supplier Bottleneck on Bookings (`applications.supplierId`)**
   - `applications` has **one** `supplierId`, **one** `supplierPnr`, and **one** `supplierNetCostPkr`.
   - That works for a single-vendor Fixed Group Package or Group Ticket — **it completely breaks for a Custom Umrah booking**, where one pilgrim booking might combine:
     - Flight from `TravelsNetwork` or `Al-Saboor` (Sabre GDS/NDC)
     - Makkah Hotel from `KPT`
     - Madinah Hotel from `SAER`
     - Visa from `Amaar Shoaib` / `Rahimia`
     - Transport from `TFC` / local fleet
   - There is also **zero supplier payable / settlement ledger** (unlike `application_payments` which tracks money *from* pilgrims, nothing tracks what Al Ramlah owes/paid *to* each vendor, hold deadlines, or PNR ticketing cutoffs).

4. **Crack #4 — Zero First-Class Support for Live On-Demand GDS / NDC Flights**
   - Zero tables for live GDS/NDC flight searches, selected live itineraries, fare rules/baggage, branded fare families, or hold timers (`SITO` 10-min, Upheld 45m–360m, Sabre PNR time limit).
   - `cabinClassEnum` only allows `economy | business` (missing `premium_economy` and `first`).

5. **Crack #5 — The 90-Column Polymorphic `applications` Mega-Table + Minor Schema Gaps**
   - `applications` mixes 4 completely different booking shapes into one giant row (plus an enormous `inquiry_snapshot_json` JSONB blob).
   - Small mismatches linger across tables: `hotels.availableRoomTypes` omits `sharing` & `quint`; `application_hotel_stays.privateRoomAllocation` omits `quint`; `hotels`/`vehicles`/`ziyarat_places` use quoted mixed-case `"imageUrl"` column names instead of `image_url`.

6. **Crack #6 — Legacy 2-Hotel Columns vs. Real 3-Leg Stays**
   - `group_packages` still treats every package as "1 Makkah hotel + 1 Madinah hotel" (`makkahHotelId`, `madinahHotelId`), with `stay_legs_json` bolted on later for real 3-leg `MAK → MAD → MAK` stays (which are 100% of UpSky and most Jeddah-arrival packages).

7. **Crack #7 — Admin Surface Sprawl**
   - While docs describe a "4-Hub Admin IA", `web/app/admin/(dashboard)/` has 16 subdirectories and splits **Hotels / Visas / Transport / Airlines / Suppliers** (`/admin/catalog`) away from **Packages / Group Tickets / Vendor Sync** (`/admin/studio`) and **Quotes / Bookings** (`/admin/desk`) — with no unified **Consultant Live Quoting Calculator** that pulls synced component rates + live GDS flights into a clean customer quote.

---

## Part E — What Is Already Strong (Do NOT Throw Away!)

Not everything needs to be rewritten from scratch — several parts of your DB are genuinely production-grade:
- **`application_payments`** (append-only payment/refund ledger with void reasons & R2 receipt proofs)
- **`application_travellers` + `application_documents`** (per-traveller document portal, passport uniqueness, staff verification & 60-day PII purge)
- **`hotel_aliases` + `hotels.isVerified`** (canonical Haramain hotel deduplication & verification gate)
- **`audit_logs`** (DB-trigger-enforced immutable audit trail)
- **`agency_settings`** (singleton HQ NAP, IBAN verification gate, ROE, `inventoryRevision`)
- **`auth.ts`** (Better Auth with live `isActive` revocation & dual RBAC)
- **`CONST-*` Domain & Security Guards** (Makkah→JED lock, server-derived visa duration, `Adults + Children` bed/seat math, atomic `FOR UPDATE` seat holds on `approved`, `staff` wholesale redaction, `ART-` public masking)
