# 01 — Business Model, Distribution Channels & Pricing Mechanics

## 1. Dual Operating Model: B2C Retail Lead-Gen + Unbranded B2B Sub-Agent Poster Studio

Forensic inspection of every page, form, and JS bundle confirms that `jinnahtravel.com` operates a **hybrid two-channel model**:

### A. Primary Public Channel — B2C Retail Inquiry & WhatsApp Conversion (Zero Online Checkout)
- **No payment gateway / no card checkout**: Both `/contact` and `/umrah-packages/UP-*` explicitly state:
  > *"We re-check seats and price with the airline before confirming. No payment is taken online."*
- **Conversion funnels**:
  1. **Direct WhatsApp quote (`wa.me`)**: Floating WhatsApp button, header CTA ("Get a Quote"), package-card WhatsApp action, and Family Price Calculator pre-filled WhatsApp quote (`calculator_quote` event) containing package code, pax counts, room type, and calculated PKR total.
  2. **Structured Lead Form (`POST /api/v1/leads`)**: Protected by Cloudflare Turnstile; submits customer contact + selected `packageCode`, `room`, `adults`, `children`, `infants`, `expectedUnitPrice`, `acceptLowSeats`, `posterCode` (from `?ref=`), and `utm` attribution. Returns a tracking `reference` and verified server `quote`.
  3. **Price & Seat Drop Alerts (`POST /api/v1/alerts`)**: Captures `WHATSAPP` or `EMAIL` subscribers with optional `targetPrice` (PKR) and explicit marketing `consent` (double opt-in confirmation & unsubscribe links).
- **Upstream Inventory Supply (`fullumrahpackage.com`, Verified in Pass-2 — see [09-upstream-fullumrahpackage-forensics.md](./09-upstream-fullumrahpackage-forensics.md))**:
  - Direct inspection of `https://fullumrahpackage.com/api/packages` (`3,443` packages) and `/api/groups` (`205` groups) proves Jinnah's backend ingests inventory from **Full Umrah Package (`fullumrahpackage.com`, FUP)** — an **Arch Tech (`archerpsoftware.com`) eTravel CRM** wholesaler tenant wrapped in an invoXol Next.js facade — with **`0 PKR` price markup**!
  - Both the **`.99` retail charm pricing** across all `13,772` adult tier values and the **4 `COMPLIMENTARY` Ziyarat gifts** (`Taif Ziyarat`, `Umrah from Taif`, `Makkah Ziyarat`, `Madina Ziyarat`) already exist upstream inside `fullumrahpackage.com`. Jinnah normalizes the feed into PostgreSQL + Redis and overlays its own brand identity, Bilingual EN/UR UI, Lead/Alert workflows, and `21` local WebP hotel galleries.
  - Note: Upstream FUP also sells **205 standalone flight-only group tickets** (`fullumrahpackage.com/GroupTickets.aspx` -> `/api/tickets`), which Jinnah currently does **not** expose on `jinnahtravel.com`.
  - FAQ copy confirms automated periodic refresh: *"Departures, seats and prices are refreshed from the airline group allocations every few minutes."*

### B. Secondary B2B Channel — White-Label Sub-Agent Poster Studio (`/posters`)
- **There is NO public B2B login, B2B net-rate API, or automated agent commission wallet on `jinnahtravel.com` or `api.jinnahtravel.com`.**
- Instead, Jinnah explicitly serves partner travel agents and sub-agents via **Umrah Poster Studio (`/posters`)**, a public white-label marketing engine discovered in `chunks_459-*.js` and `posters_page-*.js`:
  - Copy verbatim from `/posters`: *"Posters carry no company branding. Add your agency name and number to print them at the bottom."*
  - Sub-agent white-label controls:
    - `agency.name` (max 80 chars, *"Agency / your name"*)
    - `agency.phone` (max 40 chars, *"Phone / WhatsApp"*)
    - `agency.note` (max 120 chars, *"Extra line, e.g. address or licence"*)
    - `hideCodes: boolean` (*"Hide group codes"* — strips `UG-*`/`UP-*` references so sub-agents' end clients cannot search Jinnah directly!)
  - Output modes: Single/combined PNG poster (1–12 departures) OR bulk **Poster Book** (up to 40 departures, one per page, exported as ZIP of PNGs or single PDF).
  - Commercial implication: Partner agencies market Jinnah's **published retail PKR rates** under their own branding and settle B2B sub-agent commission offline via phone/WhatsApp with Jinnah's Sargodha/Lahore desks — verified by the agency owner (`2026-12-24`) at **`20,000 PKR`** deducted per passenger on all Umrah packages (`trueNet = portalPrice - 20,000`; see Section 2 below).

---

## 2. Pricing Basis, Currency & Psychological Rounding

| Attribute | Verified Behavior |
| :--- | :--- |
| **Currency** | **PKR only** (`priceCurrency: "PKR"` in JSON-LD, hardcoded PKR formatting across all bundles; zero SAR/USD conversion toggle) |
| **Price Basis** | **Public Retail Per-Person PKR** (NOT B2B net). Confirmed by footer disclaimer (*"Prices are per person in PKR and confirmed at the time of booking"*) and `.99` retail charm pricing. |
| **Psychological Rounding Pattern** | **100% of all `13,772` adult room prices (`3,443 × 4` across `sharing`, `quad`, `triple`, `double`) end in `99` PKR** (e.g., `225,099`, `226,099`, `231,499`, `240,599`, `258,699`, `439,899`). By contrast, `childNoBed` and `infant` are clean round thousands (`180,000`, `200,000`, `205,000`, `210,000`, `75,000`, `78,000`). **Pass-2 Upstream Proof**: Comparing `fullumrahpackage.com/api/packages` against `api.jinnahtravel.com/api/v1/packages` proves the `.99` rounding (`round100 - 1`) is applied **upstream inside FUP's Arch Tech eTravel CRM**, and Jinnah passes every tier price through at **`0 PKR` delta**! |
| **Live Price Span (2026-12-21)** | Minimum adult Sharing: **PKR 225,099** (`UP-120700`, `PA` KHI 20N); Maximum adult Sharing: **PKR 439,899** (per `/api/v1/filters`); Double tiers reach **PKR 466,599+** (`UP-116217` Mather Al Jiwar + Abraj Tabah Silver). |
| **Promo / Discount Fields** | Every tier object carries `{ price: number | null, was: number | null, discountLabel: string | null }`. UI renders strikethrough `was` price + `offer` badge + `?offers=true` filter. On capture date `2026-12-21`, `offers: 0` and `featured: 0` across all 3,515 packages (`was: null`, `discountLabel: null`). |

> [!IMPORTANT]
> **Owner-Verified Offline Commercial Commission Policy (`2026-12-24`)**:
> Forensic inspection proved that `api.jinnahtravel.com` exposes **no B2B login or net-rate API** and publishes **public B2C `.99` retail prices at `0 PKR` delta vs upstream `fullumrahpackage.com`** (`offers: 0`, `was: null`, `discountLabel: null`). The agency owner has explicitly verified the offline B2B settlement commission structure (commission is **INCLUDED** in Jinnah's displayed retail API price and **DEDUCTED** offline to compute Al Ramlah's true B2B net payable cost):
> - **All Umrah Packages (`/api/v1/packages`, `/api/v1/groups`)**: **`20,000 PKR` fixed commission deducted** (`commissionDeductionPkr = 20000`, `priceBasis: "gross_commissionable"`, `trueNet = portalPrice - 20,000`).
> - **Reconciliation with Forensic Findings**: Directly reconciles Jinnah's public `.99` B2C retail API passthrough (`0 PKR` delta vs `fullumrahpackage.com`) and white-label `/posters` model — partner agencies sell off the published gross retail rate and receive **`PKR 20,000`** offline commission upon settlement with Jinnah's Sargodha/Lahore desks.
> - **Al Ramlah Ingestion Rule**: Apply **`commissionDeductionPkr = 20000`** (`trueNet = portalPrice - 20,000`) to all Jinnah Umrah packages.

---

## 3. Room Occupancy Structure & Family Price Calculator Math

### Supported Room Tiers (Strict 4 Adult Tiers + 2 Non-Bed Pax Tiers)
Verified in `chunks_3194-*.js` (`n=["sharing","quad","triple","double"]`) and live `/api/v1/packages` responses:

| API Key | UI Label | Definition | Present in Live API? |
| :--- | :--- | :--- | :--- |
| `sharing` | **Sharing** | Shared bed/room with other pilgrims | **Yes** (always lowest adult rate; `startingPrice` basis) |
| `quad` | **Quad** | 4 pilgrims per room | **Yes** |
| `triple` | **Triple** | 3 pilgrims per room | **Yes** |
| `double` | **Double** | 2 pilgrims per room | **Yes** |
| `quint` | *(none)* | 5 per room | **NO — does NOT exist on Jinnah's API or UI** |
| `childNoBed` | **Child without bed** | Child taking flight seat + visa, sharing parents' bed | **Yes** (flat per group/airline/duration) |
| `infant` | **Infant** | Under 2 years, on lap (0 beds, 0 flight seats) | **Yes** (flat per airline/route) |

### Observed Empirical Room-Upgrade Spreads (`UG-101727`, 19 Hotel Pairs, 20N SV KHI)
The room-type surcharges are **NOT fixed flat add-ons** — they scale proportionally with hotel cost (Makkah 12N + Madinah 8N):

| Hotel Tier (Makkah + Madinah) | Sharing | Quad (`+Δ`) | Triple (`+Δ`) | Double (`+Δ`) | Child (No Bed) | Infant |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Economy Shuttle** (`Maysan Fiddi` + `Retaj Al Madina`) | 240,099 | 245,799 (`+5,700`) | 255,199 (`+15,100`) | 274,099 (`+34,000`) | 200,000 | 78,000 |
| **Mid-Range Walkable** (`Fundaq Haris 850m` + `Shaza Aman 750m`) | 265,199 | 273,699 (`+8,500`) | 292,499 (`+27,300`) | 329,999 (`+64,800`) | 200,000 | 78,000 |
| **Close Walkable** (`Mira Shaeb 450m` + `Shaza Zafrani 400m`) | 285,999 | 294,899 (`+8,900`) | 320,599 (`+34,600`) | 372,199 (`+86,200`) | 200,000 | 78,000 |
| **Top Walkable** (`Mather Al Jiwar 550m` + `Abraj Tabah Silver 200m`) | 324,699 | 341,999 (`+17,300`) | 383,599 (`+58,900`) | 466,599 (`+141,900`) | 200,000 | 78,000 |

**Key Structural Invariant**: Within any single departure group (`UG-*`), `childNoBed` and `infant` are **100% invariant across all 15–19 hotel pairs**, proving they price strictly the flight + visa + transport base without hotel bed allocation!

### Complete Empirical `childNoBed` & `infant` Band Census (100% of `3,443` Active Packages)

| Gateway | Airline | Nights | `childNoBed` (PKR) | `infant` (PKR) | Active Packages (`UP-*`) |
| :---: | :---: | :---: | ---: | ---: | ---: |
| `LHE` | `SV` | `20N` | `210,000` | `75,000` | `2,148` |
| `LHE` | `SV` | `14N` | `210,000` | `75,000` | `253` |
| `LHE` | `PA` | `20N` | `210,000` | `78,000` | `18` |
| `KHI` | `PK` | `20N` | `180,000` | `75,000` | `226` |
| `KHI` | `PA` | `20N` | `180,000` | `78,000` | `202` |
| `KHI` | `PK` | `19N` | `180,000` | `75,000` | `98` |
| `KHI` | `PK` | `20N` | `180,000` | `78,000` | `90` |
| `KHI` | `PK` | `19N` | `180,000` | `78,000` | `54` |
| `KHI` | `PK` | `18N` | `180,000` | `75,000` | `48` |
| `KHI` | `SV` | `20N` | `200,000` | `78,000` | `19` |
| `MUX` | `PA` | `20N` | `205,000` | `75,000` | `102` |
| `MUX` | `PA` | `21N` | `205,000` | `75,000` | `68` |
| `MUX` | `PA` | `28N` | `205,000` | `75,000` | `68` |
| `MUX` | `SV` | `20N` | `210,000` | `75,000` | `49` |
| **Total** | **3 Airlines** | **6 Durations** | **`180k–210k`** | **`75k–78k`** | **`3,443`** |

### Exact Client Calculator Formula (Extracted from `chunks_5186-*.js`)
```js
// Exact minified logic decompiled from chunks_5186-39ae835b96a41e6f.js
const unitPrice = confirmedPrice?.room === room ? confirmedPrice.unit : (pkg.prices[room]?.price ?? null);
const childUnit = pkg.prices.childNoBed?.price ?? unitPrice;   // Falls back to adult rate if null!
const infantUnit = pkg.prices.infant?.price ?? 0;
const totalPkr = unitPrice !== null
  ? (pax.adults * unitPrice) + (pax.children * (childUnit ?? 0)) + (pax.infants * infantUnit)
  : null;
const seatsNeeded = pax.adults + pax.children;                // Infants consume 0 flight seats
```
- **Child With Bed rule**: Explicitly labeled in UI: *"Children with a bed count as adults."*
- **Seat warning threshold**: When `seatsNeeded > pkg.seatsAvailable`, UI warns *"Only {n} seats are left on this departure."*

---

## 4. Optimistic Concurrency on Lead Submission (`HTTP 409` Guard)

When submitting `POST /api/v1/leads` from a package detail calculator, the client transmits `expectedUnitPrice` and `acceptLowSeats`. The backend re-verifies live inventory and can reject with `HTTP 409` and one of **4 structured conflict codes**:
1. `PRICE_CHANGED`: Returns refreshed `quote: { unitPrice, total }` — client updates displayed price and changes CTA to *"Confirm new price and send"*.
2. `SEATS_LOW`: Remaining seats `< adults + children` — UI reveals a checkbox (*"Send my inquiry anyway"* -> sets `acceptLowSeats: true`).
3. `SOLD_OUT`: Departure reached 0 seats — blocks submission and prompts user to pick another date or WhatsApp.
4. `ROOM_UNAVAILABLE`: Selected occupancy tier became null/unavailable — prompts user to switch room type.
