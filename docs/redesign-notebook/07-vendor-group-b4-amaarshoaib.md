# Phase 2.5 — Group B4: Amaar Shoaib Tours (`amaarshoaibtoursportal.com` + Candidate `amaarshoaib-mcp` `:8799`)

**Verified Against**: `web/docs/vendors/amaarshoaib/*` (`15` files; audited `2026-12-28`, `69` serialized requests, `0` `429`/`403`, `0` 2FA/CAPTCHA)  
**Corporate Owner**: **Amaar Shoaib Tours & Travels (Pvt) Ltd**, Eden Heights, Jail Road, Lahore (`1` real bank: `MEEZAN BANK` Gulberg; bank #2 `ALL BANKS` is a zeros placeholder)  
**Account Profile**: Al Ramlah Travels · Agent Code `1010` *(not prompted on login — email + password only!)* · Ledger `0 Cr` (`0` credit limit)  
**Platform DNA**: Single-PHP **Journey Online PHP/MySQL ERP** + older **Agent1 Sabre GDS/NDC** (`/flights/*`) on **Bluehost Shared Hosting** (`Apache`). **ZERO 2FA, ZERO CAPTCHA, ZERO Cloudflare WAF** (note: Bluehost `409 humans_21909=1` gate on `/contact-us.php`, `.htaccess` soft-404 rewrite to `200` `/index.php`, `/newusers/index.php` HTTP `500`).

---

## 10-Point Forensic Scorecard

### 1. Supply-Chain Role & Strategic Identity
- **SMOKING-GUN TFC Supply-Chain Proof (`100%` Mathematical Match!)**:
  - **TFC Tours `amaar-shoaib` === `amaarshoaibtoursportal.com`!**
  - **`27 / 27` (`100%`)** exact integer IDs (`1215–1286`), **`27 / 27` (`100%`)** exact `+0 PKR` adult pass-through, and `25/27` identical live seats (`±1` across 8.5h).
  - **Closes `100%` (`4/4`) of TFC Tours' external group-ticket feeds** (`upsky`, `al-haider`, `mct`, `amaar-shoaib`) — turning TFC's entire group-ticket stream into pure `E-111` backup!
  - **Direct Scraping Strictly Beats TFC**: TFC strips `childPrice = 0` and `infantPrice = 0` on all `27` blocks, whereas direct Amaar Shoaib exposes **real Child (`PKR 181,000–190,000`) & fixed Infant (`PKR 32,000`) tariffs** + full seat capacity (`536`).
- **100% SAER.PK Disproof**: **`0 / 27`** matches across all `7` SAER portals (`689` rows) — proves neither remaining unsolved SAER portal (`portal_6a47f417` nor `portal_6a5f38a5`) is Amaar Shoaib! Also **`0` exact overlap** with Al-Saboor, KPT, UpSky, SkyPass, or Al-Haider (only `1` flight overlap each with MCT & TravelNetwork).
- **Upstream Wholesaler**: `100%` (`27 / 27`) of blocks come from **`ALTAQWA TRAVELS` (`agentId=53`)**.

### 2. Data Verticals Available
| Vertical | Available? | Exact Live Volume & Details |
| :--- | :---: | :--- |
| **Group Tickets (Umrah RT Economy)** | **YES (P0 — Cron Drip)** | **`27` Saudia (`SV`) blocks** (`357` avail / `536` total seats, `2026-12-31` → `2027-02-27`), **`LHE-JED-LHE` (`24`: `21` direct + `3` 3-leg connecting returns via `RUH` `SV:1022/736`)** & **`MUX-JED-MUX` (`3`)**, unique short/mid durations **`12d / 13d / 14d / 15d / 17d / 20d / 21d / 28d`**, **`PKR 179,500–191,000`** Adult, **Real Child `181k–190k`**, **Fixed Infant `32,000`**. **1 single Pure-HTTP GET (`/umrah-group-booking.php`, `317 KB`)!** |
| **Umrah Visa & Sharing Bus (`D-10` Feed!)** | **YES (P1 — 1×/Day)** | Live `/umrah_calculator.php` + `/trate.php`: **Umrah Visa `SAR 500 sell`** (`SAR 485 buy` — **cheaper than KPT & TN `550 SAR`!**) + **Sharing Bus (`jed mak med mak jed`) `SAR 85 sell`** (`SAR 65 buy`). *(Zero hotels populated in calculator.)* |
| **Live Dynamic Flights (Sabre GDS + NDC)** | **BROKEN NDC — SKIP!** | `/flights/*` (zero 2FA): `24` EDIFACT GDS itins are **100% rupee-identical to Al-Saboor (`OV:522/285 = PKR 115,919`)**, **BUT all `26` Sabre NDC itins (`SV`, `EK`, `QR`) are SEVERELY BROKEN on `snrd.php`** (displays tax-only `PKR 45,852` for `SV:739` while real checkout is **`PKR 221,792` `Business Basic C(I)`** on an Economy search! Plus `+2h` timezone bug, broken airport autocomplete, no calendar, no fare rules, external `agent1.pk` JS). **Use Al-Saboor for Sabre GDS+NDC instead!** |
| **Umrah Packages / OW Groups / Hotels / Visas** | **EMPTY / Soft-404** | `0` Umrah packages (`.htaccess` soft-404 to `/index.php`), `0` OW groups, `0` standalone hotel rates, `0` standalone visas (Agent1 redirect). |

### 3. Closed-Form Pricing & Commission Math
- **Net B2B (`0` Commission Deduction)**: `0` structured commission slabs anywhere on the portal (homepage `"All Airlines Discount — Upto 5% OFF"` is a static marketing image only).
- **Leaked Wholesale Spreads (`data-adult_pkr` vs selling `data-price`)**: `22/27` at `+0 PKR` pass-through, **`2` distress dumps below cost** (`AG-1230`: `179.5k` sell vs `185k` buy = `-5,500`; `AG-1249`: `181k` vs `183k` = `-2,000`), and `3` positive spreads (`AG-1286` `+8,000`, `AG-1241`/`1245` `+1,000`).
- **Real Family Fares**: Child **`PKR 181,000–190,000`** (watch `AG-1230` Child `183k` > Adult `179.5k` inversion!) and flat Infant **`PKR 32,000`** (beats UpSky `35k`!).
- **Cheapest Standalone SAR Visa**: **`500 SAR`** sell (`+15 SAR` over `485` buy) + **`85 SAR`** sharing bus (`+20 SAR` over `65` buy) — feeds directly into our `D-10` Best-Price Rate Engine!

### 4. Auth, Pacing & Pure-HTTP Profile (`D-12` Friendly)
- **Zero 2FA, Zero CAPTCHA, Zero Chrome CDP (`~20 MB` RAM)**: Plain `POST /agent-login.php` (`csemail`, `cspass`, `login_btn` — **NO `ag_code` field!**).
- **Minimal Footprint**: **1 GET (`/umrah-group-booking.php`, `317 KB`) every 45m** (`~1.3 req/hr`) + **2 calls/day** (`/umrah_calculator.php` + `/trate.php`).
- **Hard Operational Avoid List**:
  - **NEVER hit `/contact-us.php`** (triggers Bluehost `HTTP 409 humans_21909=1` JS gate!).
  - **NEVER hit `/newusers/index.php`** (`HTTP 500` PHP fatal!).
  - **NEVER scrape `/airline-groups.php`** (swaps `data-price`/`data-category` + unauth `302` `288.9 KB` missing-`exit;` body leak!).

### 5. Unique Operational Features / Data Value for Al Ramlah V2
1. **3-Leg Connecting Group Return Support (`JED → RUH → LHE`)**: Forces V2 `group_tickets` to natively render 1-stop connecting group flights (`stopsCount = 1`, `viaAirportCode = "RUH"`, full 3-leg `segments_json` timeline) clearly so pilgrims know about the Riyadh layover upfront!
2. **Short/Mid-Stay Lahore Saudia Coverage (`12d / 13d / 14d / 17d`) + Real Family Pricing (`Child` + `32k Infant`)**: Fills duration gaps absent on KPT (`20–28d`), UpSky (`15/21/28d`), and Al-Saboor (`15/16/21/24/25/28d`) while giving instant family quotes without `"On Call"` friction.
3. **Competitive `500 SAR` Visa & `85 SAR` Sharing Bus Benchmark**: Feeds `D-10` Visa & Transport Rate Cards daily (`50 SAR` cheaper per visa than KPT/TravelNetwork!).

### 6. Critical Data Traps & New Platform Invariants (`P-14`..`P-17`)
- **`P-14` Price-Swap Route Ban (`AST-BUG-01`)**: `/airline-groups.php` stores **wholesale buy** in `data-price` and **sell** in `data-category` (with trailing comma). Ban `/airline-groups.php`; scrape **`/umrah-group-booking.php`** exclusively and deduplicate its `2` `.booknow` buttons per row by `data-fixid`.
- **`P-15` Leg-Derived Sector + 3-Leg Connecting Segment Schema (`AST-BUG-02`, `AST-GAP-08`)**: All `3` Multan (`MUX`) blocks hardcode `data-sector="LHE-JED-LHE"` — **ALWAYS derive `originCode`, `destinationCode`, and `sector` from desktop flight leg rows!** Support 3-leg `RUH` returns in `segments_json` and warn on `AG-1284`'s `18:55 → 18:45` arrival-before-departure typo.
- **`P-16` Child > Adult Fare Inversion Clamp (`AST-BUG-04`)**: On distress close-out `AG-1230` (`179.5k` Adult vs `183k` Child), enforce **`effectiveChildNetPkr = Math.min(sellChild, sellAdult)`** globally across all vendors so the public storefront NEVER quotes a child ticket above an adult ticket!
- **`P-17` Soft-404 DOM Assertion & Anti-Bot `409` Stop Gate (`AST-GAP-11`, `AST-GAP-12`)**: `.htaccess` rewrites missing routes to `200 OK` `/index.php` (`46.4 KB`) — NEVER trust HTTP `200` without verifying `.booknow[data-fixid]` DOM markers; treat any `409` as immediate `60m` cooldown (`0` retries, never solve JS bot gates).
- *(Plus desktop-only parsing [`P-12`, mobile truncates `27/27` to `:00`], asymmetric `23/46 KG` on `AG-1230` [`P-10`], and RAM stripping of `data-pnr_1` / `data-adult_pkr` / `ALTAQWA TRAVELS`!)*

### 7. Build / Keep / Drop Recommendation (For Phase 2.12 Final Roster Vote)
- **`KEEP + BUILD LIGHTWEIGHT PURE-HTTP MCP` (`C:\dev\amaarshoaib-mcp` `:8799`, ~80% code reuse from `alsaboor-mcp`, ~20 MB RAM — Group Tickets + Daily Visa/Bus Rates ONLY; SKIP Broken `/flights/` GDS!)**:
  - **Why Keep**: Closes **`100%` (`4/4`)** of TFC's external group-ticket feeds (freeing us from TFC on tickets!), adds `27` disjoint `12d–28d` `LHE/MUX` Saudia blocks with real Child + `32k` Infant fares in **1 single zero-2FA GET**, AND feeds the cheapest live **`500 SAR` Umrah Visa & `85 SAR` Bus** into `D-10`!
  - **What to Skip**: Do **NOT** wire Amaar Shoaib's `/flights/` Sabre GDS into our Admin Live GDS Desk — Al-Saboor already gives the exact same Sabre EDIFACT fares to the rupee PLUS clean Sabre NDC, 31-day JSON calendar, live fare rules, and zero `agent1.pk` third-party JS risk!
