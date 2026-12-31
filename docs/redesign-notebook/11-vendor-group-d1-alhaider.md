# Phase 2.9 — Group D1: Al-Haider International (`alhaidertravel.pk` + Candidate `alhaider-mcp` `:8796`)

**Verified Against**: `web/docs/vendors/alhaider/*` (`15` files; audited `2026-12-28`, `29` serialized requests, `0` `429`/`403`/`5xx`/2FA/CAPTCHA)  
**Corporate Owner**: **Al-Haider International Travels & Tours**, New Civil Lines Regency Road, Faisalabad HQ (+ sister manpower entity `TABARUK MANPOWER`; `8` banks: `7` Al-Haider + `1` Tabaruk)  
**Account Profile**: Account `#3668` (`Al Ramlah Travels`, Lahore, `Agent` role `3` perms, **`api_access: false`**, `0.00 PKR` balance)  
**Platform DNA**: **Upheld Solutions Laravel PHP `8.2` + Vue `2.7.16`** (exact same codebase as `travelnetwork.pk` & `mcttravels.com`!) behind **Cloudflare** (`LiteSpeed`), **PLUS an Official 12-Endpoint Public Postman REST API (`/api/*`)**. **ZERO 2FA, ZERO CAPTCHA, ZERO Chrome CDP!**

---

## 10-Point Forensic Scorecard

### 1. Supply-Chain Role & Strategic Identity
- **100% Proven Tier-1 Direct One-Way Consolidator Feeding ALL THREE Aggregators (`55.4%` of bookings arrive via `source: "api"`!)**:
  - **TFC Tours (`al-haider`)**: `4/4` surviving Dec 14 exact IDs (`3498/3499/3500/3826`), `3/4` identical live PNRs, `+0 PKR` API pass-through before TFC's `+1,000 PKR` B2B margin.
  - **SAER.PK (`portal_6a5f3dd5649a787125d1f92c`)**: `7/7` surviving Dec 22 exact `id === tour_id` matches (`33` tickets = `+4.8%` of SAER), `6/6` exact `+0 PKR` date-matched pass-through — lifting direct SAER replacement (with Al-Saboor) to **`88.0%` (`606 / 689` across `5/7` portals)** while **`100%` disproving** any link to SAER's Umrah-heavy `portal_6a47f417` (`0/22`)!
  - **MCT (`gms_id = 3`)**: `9/10` exact `gms_group_id` & PNR, `9/9` exact `purchase_price === Al-Haider price` + `+1,000 PKR` MCT markup (→ `+2,000 PKR` double-middleman penalty on TFC `mct`!).
- **Honest Niche Scope**: Affiliated with overseas recruitment (`TABARUK MANPOWER`), so Al-Haider is a **100% One-Way KSA & UAE worker/ex-pat specialist** (`21` KSA OW + `1` UAE OW; **`0` Umrah RT tickets, `0` Umrah packages, `0` Live GDS, `0` Hotels/Visas/Transport**!).

### 2. Data Verticals Available
| Vertical | Available? | Exact Live Volume & Details |
| :--- | :---: | :--- |
| **Group Tickets (One-Way KSA & UAE Economy)** | **YES (ONLY Active Vertical)** | **`22` active blocks (`62` available / `139` cap seats, `2026-12-30` → `2027-01-23`)**: **`21` `KSA ONEWAY` + `1` `UAE`** (`ISB-DXB` `PF-784`, `84k`). **`5` airlines**: `OV` Salam Air (`8` 1-stop via `MCT`), `PF` Air Sial (`7`), `XY` Flynas (`4`), `9P` Fly Jinnah (`2`), `F3` flyadeal (`1`). **`9` sectors**: `ISB` (`15`), `LHE` (`6`), `PEW` (`1`) → `RUH` (`12`), `JED` (`5`, 1-stop `OV`), `DMM` (`4`), `DXB` (`1`). **PKR `84,000–112,000`** (`100%` `1k` multiples, median `108k`). **`0` `UMRAH`, `0` `MUSCAT`.** |
| **Umrah Packages / Live GDS / Hotels / Visas / Transport** | **NONE (`0`)** | `/packages` is an empty B2C brochure CRUD (`0` rows); zero Live GDS, zero hotels/visas/transport/calculators. |

### 3. Pricing, Dynamic Yield, Partner Discounts & Hold Rules
- **Dynamic Yield Escalation**: Al-Haider actively raises `group.price` by **`+8k` to `+20k PKR`** as seats sell out (`3498`: `78k → 98k`; `3826`: `95k → 112k`), and warns unpaid holds are exposed to USD/PKR hikes.
- **Empirical Direct Partner Discount (`80 / 196` Historical Pax)**: Portal shows `0` upfront commission (`b2b_net`), YET aggregate booking history proves Al-Haider grants **`PKR 2,000`** (`69` pax) and **`PKR 2,500`** (`8` pax) preferred-partner discounts across both `direct` & `api` bookings (actionable negotiation lever with `0322 8665452`!).
- **Child & Infant**: Child = `100%` Adult (`1` seat); Infant = `0` seats, booked at adult fare then manually discounted by desk to **`PKR 18,000` net** (`102k − 84k` verified on `PF`) → emit `infant: null` (`"On Request"`).
- **Hold SLA**: Vue defaults `0–48h → 45m`, `49–120h → 180m`, `121+h → 360m`; live bookings empirically enforce **`120m` (`84.6%`)**, `60m` (`4.5%`), and `10–14h` overnight holds (`10.9%`). Edits lock permanently once Confirmed (`status = 1`).

### 4. Dual-Transport Auth & Token-Cap Economics
- **Track 1 (PREFERRED once `api_access: true` is enabled on `#3668`)**: **Official 12-Endpoint REST API (`/api/available/groups`, `~20 KB`, ZERO third-party PII leak, `60 req/min` Laravel throttle)**.
  - **CRITICAL TOKEN-CAP TRAP**: Bearer tokens last **1 year**, capped at **`10` active tokens** (resets incur admin fees; `10 → 50` costs **`PKR 20,000` one-time**!). Must authenticate **ONCE**, persist encrypted token for ~11 months, and NEVER call `/api/login` on restart!
- **Track 2 (Day-1 Web Fallback while `api_access: false`)**: Pure-HTTP Laravel session (`1` single GET `/admin/booking/groups?type=0&sectors=true` every `45m`, `~1.3 req/hr`, `~20 MB` RAM, zero 2FA!) with **mandatory zero-persistence RAM strip of `SEC-01` `bookings[]` (`673.5 KB` = `96.5%` BOLA leak!)**.

### 5. Unique Operational Feature Worth Adopting into Al Ramlah V2
- **Per-Airline Passenger Validation Flags (`airlines.require_*` Matrix!)**: Al-Haider's `airlines` table stores 5 operational flags per carrier (`require_passport_number`, `require_passport_issue_date` [**Flynas `XY` ONLY!**], `require_passport_expiry_date`, `require_birth_date`, `require_nationality`, `passenger_name_sequence`). Adopting these 5 boolean columns onto V2's `airlines` table lets our Booking Desk (`Workspace 2`) automatically enforce exact carrier passport rules (e.g. requiring Passport Issue Date `DOI` on Flynas `XY` while allowing `DOB + Nationality` on Salam Air `OV`) before attempting supplier holds!

### 6. Critical Traps & New Platform Invariants (`P-29`..`P-31`)
- **`P-29` Single-Token Persistence Guard (`ALH-GAP-03`)**: Enforce `max 1 /api/login per 24h` and 11-month encrypted token reuse so Al-Haider's `10`-token cap (`PKR 20k` fee) is NEVER tripped!
- **`P-30` Mandatory Memory-Boundary BOLA PII & PNR Strip (`ALH-GAP-01`, `ALH-GAP-02`)**: Web AJAX leaks **`673.5 KB` (`96.5%`)** of **`166` third-party bookings & `196` pax (`176` passports, `171` DOBs)** plus `22/22` live airline PNRs → strip `bookings`, `pnr`, `purchase_price` strictly in RAM on `JSON.parse()`!
- **`P-31` Leg-Derived `isRoundTrip`, Schedule Time & Live Seat Counter (`ALH-GAP-04`, `05`, `06`)**:
  - `12/22` **One-Way** flights (`XY`, `OV`) pollute `group.arv_date === dept_date` → NEVER infer `isRoundTrip = Boolean(arv_date)`; compute from `type === "UMRAH"` or return-to-origin legs!
  - `group 3826` (`F3-658`) has stale parent `group.dept_time = "11:45"` vs delayed leg `details[0].dept_time = "16:00"` (4h 15m drift!) → ALWAYS read times & baggage from `details[]`!
  - Read seats strictly from `group.available_no_of_pax` (`62`), never `group.no_of_pax` (`139`) or `details[].seats` (`292`)!

### 7. Build / Keep / Drop Recommendation (For Phase 2.12 Final Roster Vote)
- **`CONDITIONAL KEEP — LOW-EFFORT PURE-HTTP MCP` (`C:\dev\alhaider-mcp` `:8796`, ~85% code reuse from `travelnetwork-mcp` / `mct-mcp`, `1 GET / 45m`, ~20 MB RAM)**:
  - **Keep & Build IF** we actively sell **KSA & UAE One-Way Group Tickets** (`OV`/`PF`/`XY`/`9P`/`F3`) — saves `PKR 1,000–2,000` vs TFC/MCT, unlocks direct `PKR 2,000–2,500` partner discount negotiation, and completes `100%` replacement of TFC's external feeds + `88.0%` of SAER!
  - **Skip IF** KSA/UAE One-Way worker tickets are low-priority (`SkyPass` + `TravelNetwork` already cover `150+` KSA/UAE One-Way blocks, and Al-Haider has `0` Umrah tickets & `0` Umrah packages today).
