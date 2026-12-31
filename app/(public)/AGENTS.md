# Public Site & SEO Surface (`app/(public)`)

## Overview

Public pilgrim-facing Hub-and-Spoke pages (`20` indexable route patterns covered by `PUBLIC_SEO_PATHS` + dynamic `/umrah-packages/[slug]`, `/hotels/[city]/[hotelSlug]`, and `/guides/[slug]`), luxury Custom Journey Builder flows, and token-gated confirmation vouchers (`/voucher/[token]`). Operates in `Persuade` (landing, packages, builder) and `Read` (visa, Hajj, hotel, Ziyarat guides, FAQ, policies) modes per [DESIGN.md](../../DESIGN.md).

## Key files

| File | Owns |
|---|---|
| [layout.tsx](./layout.tsx) | Public shell, `<PublicMotionProvider>`, `<CompareProvider>`, `<CompareFloatingTray />`, `<UtmTracker />` (`<Suspense>`), header/footer, WhatsApp FAB |
| [page.tsx](./page.tsx) | `/` hub (`revalidate = 300`), builder showcase, status tracker |
| [public-page-header.tsx](../../components/public/public-page-header.tsx) & [public-page-hero.tsx](../../components/public/public-page-hero.tsx) | Unified Warm Canvas `PublicPageHeader` (invisible `BreadcrumbList` JSON-LD, zero UI breadcrumb clutter) & legacy `PublicPageHero` |
| [umrah-category-shell.tsx](../../components/public/umrah/umrah-category-shell.tsx) | Unified Category 2 Royal Petrol header, route switcher & explorer loading skeleton for `/umrah-packages`, `/umrah-packages/from-*` (via [umrah-packages/slug](./umrah-packages/%5Bslug%5D/page.tsx)), and `/ramadan-umrah-2027` + [slug/facet](./umrah-packages/%5Bslug%5D/%5Bfacet%5D/page.tsx) |
| [umrah-packages/slug](./umrah-packages/%5Bslug%5D/page.tsx) | Package detail (active ephemeral `noindex, follow` + self-canonical + 5-level hub breadcrumbs; expired V1 `308`; expired V2 `RT-08` soft-404 recovery w/ live replacements) + [opengraph-image.tsx](./umrah-packages/%5Bslug%5D/opengraph-image.tsx) (`next/og` `1200x630` generator; pages emit `DEFAULT_PUBLIC_OG_IMAGE_URL`) |
| [land-only, compare & quote](./umrah-packages/land-only/page.tsx) | Evergreen Land-Only Umrah Hub (`/umrah-packages/land-only`), Umrah-Native 2–3 Finalist Family Compare (`/compare`, `D-16`, `SAER-WIN-03`) & token-gated Shared Family Quote Portal (`/quote/[token]`, `RT-17`, `noindex`, `no-referrer`) |
| [hotels/city](./hotels/%5Bcity%5D/page.tsx) | Makkah & Madinah hotel guides (`dynamicParams = false`, Google Maps pill) + [hotels/city/hotelSlug](./hotels/%5Bcity%5D/%5BhotelSlug%5D/page.tsx) verified hotel spokes (`isVerified`-only + [hotel-gallery-lightbox.tsx](../../components/public/hotel-gallery-lightbox.tsx)) |
| [flight-matrix-engine.ts](../../lib/umrah/flight-matrix-engine.ts) | Cross-vendor canonical flight dedup (`E-016`), `Math.max` seats, cheapest active supplier failover, `maxPricePkr`/`unknown` band filters, #2..#512 photo/map hydration & `getPublicUmrahMatrixSnapshot()` |
| [guides](./guides/page.tsx) | Pilgrim Authority Guides hub + [guides/slug](./guides/%5Bslug%5D/page.tsx) (`15` seeded articles, `Article` + `FAQPage` JSON-LD, live DB PKR sidebar) |
| [track/page.tsx](./track/page.tsx) | Dedicated `Operate` dossier lookup & quotation approval workbench (`noindex`) |
| [legal-document-shell.tsx](../../components/seo/legal-document-shell.tsx) | Shared 2-column Swiss-editorial `Read` shell for `/terms`, `/privacy`, `/refund-policy`, `/cancellation-charges`, `/chargeback-policy` |
| [voucher/token](./voucher/%5Btoken%5D/page.tsx) | Private QR voucher (`force-dynamic`, `noindex`, [forbidden.tsx](./voucher/%5Btoken%5D/forbidden.tsx)) |
| [documents/token](./documents/%5Btoken%5D/page.tsx) | Private pilgrim document checklist (`force-dynamic`, `noindex`, `no-referrer`, [forbidden.tsx](./documents/%5Btoken%5D/forbidden.tsx)) |
| [metadata.ts](../../lib/seo/metadata.ts) | `buildPublicMetadata()`, apex `CANONICAL_ORIGIN`, `clampSeoTitle`/`Description` |
| [public-queries.ts](../../lib/seo/public-queries.ts) | Wholesale-SAR-stripped public DTOs & active PKT date filters |
| [json-ld.ts](../../lib/seo/json-ld.ts) | `<JsonLd />` + XSS-safe `serializeJsonLd()` (`OD-09b`/`OD-09e`/`OD-10` guards) |
| [robots.ts](../robots.ts) & [sitemap.ts](../sitemap.ts) | Crawler allow/disallow rules (`llms.txt`: [public/llms.txt](../../public/llms.txt)) |

## Conventions

- **Metadata & Canonicals**: Every indexable route must call `buildPublicMetadata()` — clamps title to `50–60` chars, description to `150–160` chars, sets query-free apex canonical (`https://alramlahtravels.com`), defaults `og:image` / `twitter:image` to `DEFAULT_PUBLIC_OG_IMAGE_URL` (`/brand/og-share-1200x630.png`, `1200×630` `en_PK` PNG; never square `/logo.jpg` and never hardcoded unhashed route-group `/.../opengraph-image` sub-paths), while [app/opengraph-image.tsx](../opengraph-image.tsx) (`/opengraph-image`) and [umrah-packages/slug/opengraph-image.tsx](./umrah-packages/%5Bslug%5D/opengraph-image.tsx) remain `next/og` generators via [og-card.tsx](../../lib/seo/og-card.tsx).
- **Wholesale Cost Isolation**: Fetch public DB data solely through [public-queries.ts](../../lib/seo/public-queries.ts). Never expose wholesale SAR tariffs (`sharingPriceSar`, `roomPriceSar`, `quadPriceSar`, `defaultRateSar`, `ziyaratRateSar`), vendor net PKR columns (`net*`), `updatedByUserId`, or expired hotel contracts (`validUntil < getTodayPktIso()`).
- **Penalty-Free JSON-LD & Ephemeral Suppression**: Emit Schema.org only via `<JsonLd />` in [json-ld.ts](../../lib/seo/json-ld.ts). `stripUndefinedDeep()` strips `aggregateRating` and `review` (`OD-10`); `buildHajjServiceJsonLd()` omits `Offer.price` and `InStock` (`OD-09e`); `buildUmrahPackageJsonLd()` filters `price > 0` (`OD-09b`) and honors `matrixPriceRange`; `buildHotelItemListJsonLd()` caps at `50` items, includes `url`/`hasMap`/`geo`, and omits null/0 `starRating`; `isEphemeralDateHashPackageSlug()` (`noindex` + `sitemap.ts` suppression) blocks date-hash clones. Mount `<PublicPageHero />` *after* `<JsonLd />` tags so inline `BreadcrumbList` stays last.
- **Dedup, Maps, Galleries & Batch Masking (`Spec 0048`)**: Collapse overlapping vendor flights (`E-016` via [flight-matrix-engine.ts](../../lib/umrah/flight-matrix-engine.ts)) and group tickets (`deduplicatePublicGroupTickets` in [public-queries.ts](../../lib/seo/public-queries.ts)) taking `Math.max` available seats and cheapest active supplier failover; mask all vendor batch prefixes (`SAR-`, `UPK-`, `TFC-`, `JNH-`, `SAER-`, `UPSKY-`, `JINNAH-`) to `ART-`; pass awaited `searchParams` (`await searchParams` + `parseUmrahBoardSearchParams`) into gateway & facet boards; render R2 galleries only via [hotel-gallery-lightbox.tsx](../../components/public/hotel-gallery-lightbox.tsx) (`collectSafeHotelGalleryUrls`).
- **Static/ISR Preservation**: Keep [utm-tracker.tsx](../../components/seo/utm-tracker.tsx) (`<UtmTracker />`) and `<PlannerUrlHydrator />` ([planner-context.tsx](../../components/planner/planner-context.tsx)) wrapped in `<Suspense fallback={null}>` so `useSearchParams()` never triggers dynamic rendering bailout.

## Gotchas

- **Voucher Access Gate (`OD-03`/`OD-04`)**: `/voucher/[token]` runs `resolvePublicVoucherByToken()` ([voucher-loader.ts](../../components/public/voucher-loader.ts)) with constant-time hash comparison — returns `404` `notFound()` on invalid token and HTTP `403` `forbidden()` until `approved` plus verified deposit or full payment.
- **Route Parameter Locks**: `/umrah-packages/from-[city]` and `/hotels/[city]` enforce `dynamicParams = false`; Next.js 16 `params` and `searchParams` must be awaited as `Promise`s.
- **Preview Crawl Block & Revalidation**: [robots.ts](../robots.ts) enforces RFC 9309 (zero non-standard `Host:` directive, `CONST-SEO-01`) and blocks everything when `VERCEL_ENV !== "production"`, plus `/admin/`, `/api/`, `/voucher/`, `/quote/`, `/documents/`, `/track`, `CCBot`, and `Bytespider`. Catalog/CMS mutations call `revalidatePublicSeoPaths()`, while vendor sync / publish / ticket mutations call `revalidateInventorySeoPaths()` ([revalidate-public.ts](../../lib/seo/revalidate-public.ts)) without double-pinging IndexNow or submitting legal policy URLs.
- **Live GSC & AI Search Diagnostics (`CONST-SEO-06`, `OD-14`, `Spec 0049`)**: Live GSC analytics, AI Overviews (`generativeAi`), and 10-URL indexing triage use read-only `gsc` MCP (`services/mcp-gsc`) + [RB-12](../../docs/audit/runbooks/RB-12-gsc-mcp-and-seo-ops.md) alongside the 19 `seo*` skills ([seo](../../.agents/skills/seo/), [seo-google](../../.agents/skills/seo-google/)).
- **Online Checkout & `/track` Confirmation (`Spec 0034`)**: Instant package/ticket bookings leave `documentPortalToken*` un-minted while unpaid `quoted` and route to `/track?trackRef=...`; pilgrim `"Accept Quotation"` on `/track` records confirmation (`decisionAt`) without locking airline seats until Admin approves.

## Agent skills

- [impeccable](../../.agents/skills/impeccable/): Luxury Haramain `Persuade`/`Read` layout polish, typography, and WCAG AA rules
- [hallmark](../../.agents/skills/hallmark/): Sacred Arabic presentation and domain-specific editorial craft
- [seo](../../.agents/skills/seo/) / [seo-google](../../.agents/skills/seo-google/) (`19` `seo*` skills): PSI v5, CrUX 25-wk, GA4, drift & reports paired with read-only `gsc` MCP ([RB-12](../../docs/audit/runbooks/RB-12-gsc-mcp-and-seo-ops.md))

## Related specs

- [Spec 0025 — Public Site SEO Readiness](../../docs/specs/0025-public-site-seo-readiness.md)
- [Spec 0005 — Custom Journey Builder Modules](../../docs/specs/0005-custom-journey-builder-modules.md)
- [Spec 0007 — Group Packages & Hajj Inquiries](../../docs/specs/0007-group-packages-and-hajj-inquiries.md)
- [Spec 0026 — Home Page Editorial Redesign and Public Motion Architecture](../../docs/specs/0026-home-page-redesign-and-motion-architecture/index.md)
- [Spec 0027 — Secondary Public Hubs, Spokes and Shell Editorial Alignment](../../docs/specs/0027-public-storefront-editorial-alignment/index.md)
- [Spec 0029 — Pilgrim Document Upload Portal and Staff Verification](../../docs/specs/0029-pilgrim-document-upload-portal/index.md)
- [Spec 0030 · Hybrid Hero Video and Admin Media Uploader](../../docs/specs/0030-hybrid-hero-video-and-uploader/index.md)
- [Spec 0031 · End-to-End Umrah Package Lifecycle & Storefront Redesign](../../docs/specs/0031-umrah-package-lifecycle-and-storefront-redesign/index.md)
- [Spec 0032 · Platform Simplification, Direct Booking Ledger & Multi-Vendor MCP Sync](../../docs/specs/0032-platform-simplification-and-vendor-mcp-sync/index.md)
- [Spec 0034 · Slice B Public Funnel, Portals, Vouchers & SEO/Attribution Integrity](../../docs/specs/0034-slice-b-public-funnel-portals-and-vouchers.md)
- [Spec 0038 · Entity Graph, Search Console & Canonical Sitemap](../../docs/specs/0038-entity-graph-search-console-and-canonical-sitemap.md)
- [Spec 0039 · Programmatic Umrah Facets & Hotel Spokes](../../docs/specs/0039-programmatic-umrah-facets-and-hotel-spokes.md)
- [Spec 0040 · Topical Authority Guides & Internal Link Mesh](../../docs/specs/0040-topical-authority-guides-and-link-mesh.md)
- [Spec 0043 · GSC Indexing Hygiene, Crawl Budget & Package Redirects](../../docs/specs/0043-gsc-indexing-hygiene-and-canonical-consolidation.md)
- [Spec 0048 · Storefront UX, Hotel Maps & R2 Galleries, Cross-Vendor Dedup, Studio Scale & SEO Hygiene](../../docs/specs/0048-storefront-ux-hotel-maps-dedup-studio-scale-and-seo.md)
- [Spec 0049 · Live GSC MCP, Shared Google SEO Auth & RFC 9309 robots.txt Hygiene](../../docs/specs/0049-gsc-mcp-integration-and-robots-hygiene.md)
- [Spec 0050 · Ephemeral Flight Canonical Consolidation & Al Ramlah Local Authority Playbook](../../docs/specs/0050-ephemeral-flight-canonical-consolidation-and-local-authority-playbook.md) ([RB-13](../../docs/audit/runbooks/RB-13-gbp-citations-and-backlinks-playbook.md))
- [Spec 0051 · GSC Indexing Recovery, 17-Hotel Canonical Expansion & Sentry/Trigger.dev Repair](../../docs/specs/0051-gsc-indexing-recovery-hotel-aliases-and-sentry-trigger-repair.md)
- [Spec 0052 · Core Web Vitals (FCP/LCP/INP), Singapore (sin1) Co-Location, Edge ISR Restoration & Payload/Rage-Click Optimization](../../docs/specs/0052-core-web-vitals-sin1-colocation-edge-isr-and-inp-hardening.md)
- [Spec 0085 · V2 Slice 8 — Public Storefront Alignment (Land-Only Hub, Family Compare, `/quote/[token]` Portal & `RT-08` Expired Recovery)](../../docs/specs/0085-v2-slice-8-public-storefront-compare-land-only-quote-portal.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
