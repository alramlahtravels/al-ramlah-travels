# 06 — Live Inventory Catalog & Explicit vs. Hidden Inclusions Matrix

*All counts and ranges reflect the live authenticated snapshot captured from `https://upsky.pk` on `2026-12-21 UTC`.*

---

## 1. Full Umrah Packages Inventory (`package2/index.php`)

### 1.1 Portfolio Summary

| Metric | Value | Breakdown |
| :--- | ---: | :--- |
| **Total Departure Cards (`.pkg`)** | **123** | `49` Non-Commission (`comtype=0`) + `74` Commission (`comtype=1`) |
| **Total Hotel-Pair Rows (`.api-detail-tr`)** | **299** | `140` on `comtype=0` + `159` on `comtype=1` (`1` row: 44 cards · `2`: 25 · `3`: 28 · `4`: 17 · `5`: 1 · `6`: 8) |
| **Total Bookable Room-Tier Cells** | **1,196** | Exact `299 × 4 = 1,196` (`100%` of rows populate all 4 tiers: `shared`, `quad`, `triple`, `double`; `quint` = `0`) |
| **Departure Date Window** | `2026-12-31` → `2027-01-31` | Peak winter / Rajab–Sha'ban season |
| **Durations Offered** | `15`, `21`, `28` days | `21d`: **111** (90.2%) · `15d`: **8** (6.5%, all `comtype=1` SV) · `28d`: **4** (3.3%, all `comtype=1` SV MUX) |
| **Sectors Offered** | 3 Pakistani Gateways | `LHE-JED-LHE`: **60** · `ISB-JED-ISB`: **43** · `MUX-JED-MUX`: **20** *(all direct JED arrival)* |
| **Airlines Offered** | 2 Active Carriers | `Saudi Arabian Airlines` (`SV`): **73** labeled + **1** unlabeled (`UPV813`, `SV 735/SV 738`, `data-airline=""`) on `comtype=1` · `Air Sial` (`PF`): **49** on `comtype=0` |
| **Sharing Price Range (`comtype=0` Net)** | `PKR 240,400 – 320,800` | Air Sial net blocks (`26` LHE + `23` ISB, all 21-day) |
| **Sharing Price Range (`comtype=1` Gross)** | `PKR 275,800 – 368,500` | Saudia commissionable blocks (`28` 21d LHE + `1` unlabeled 21d LHE + `17` 21d ISB + `16` 21d MUX + `5` 15d LHE + `3` 15d ISB + `4` 28d MUX) |
| **Package Infant Selling Price** | `PKR 72,000` | Verified across **9/9** diverse `confirm-package-old.php` samples (`15d`/`21d`/`28d`, `comtype=0`/`1`): Visa `37,000` + Ticket `35,000` |

### 1.2 Universal 3-Leg Split-Stay Itinerary Structure (`Makkah → Madinah → Makkah`) & `confirm-package-old.php` UI Bug
Pass-2 sampling across `15-day`, `21-day`, and `28-day` packages proves that **ALL three durations use 3-leg split stays (`Makkah → Madinah → Makkah`)**:
- **15-Day (`UPV826`)**: **Makkah 4N** (`Jan 8–12`) → **Madinah 6N** (`Jan 12–18`) → **Makkah 5N** (`Jan 18–23`) = `9N Makkah + 6N Madinah = 15 nights` (`6` rows; `11` rows use `8N Makkah + 6N Madinah = 14 nights`).
- **21-Day (`UPV736`, `UPV725`, `UPV813`, `UPV794`, `UPV739`, `UPV730`, `UPV749`)**:
  - `12N Makkah (6N + 6N) + 8N Madinah = 20 nights` (**`242`** of 299 hotel rows)
  - `13N Makkah (6N + 7N) + 8N Madinah = 21 nights` (**`23`** rows)
  - `13N Makkah + 7N Madinah = 20 nights` (**`5`** rows) · `14N Makkah + 6N Madinah = 20 nights` (**`4`** rows).
- **28-Day (`UPV753`)**: **Makkah 8N** (`Jan 8–16`) → **Madinah 12N** (`Jan 16–28`) → **Makkah 7N** (`Jan 28–Feb 4`) = `15N Makkah + 12N Madinah = 27 nights` (`8` rows).
- **Two Portal Rendering Bugs Caused by 3-Leg Stays**:
  1. **`poster.php`** naively joins both Makkah legs with `" + "` (`"Jafria (600m) or similar + Jafria (600m) or similar"`).
  2. **`confirm-package-old.php`** (verified on **9/9** packages!) visibly renders **only the two `Makkah` stay cards** in `.sticky-hotel-card` / `.confirm-detail-line` and **completely omits the `Madina` leg from the visible summary**, even though `hotel_city[] = "Madina"` is present in the hidden `<input>` array!

### 1.3 Complete Live Haramain Hotel Roster (`package2/index.php`)

**Makkah Hotels (`13` raw strings → `11` unique properties; ALL suffixed `"or similar"`)**:
1. `Blora Moazan (350m) or similar`
2. `Mather Al Jewar (550m) or similar` *(also appears with `" n"` suffix on `comtype=1`)*
3. `Jafria (600m) or similar`
4. `Jawrat Bait (600m) or similar`
5. `Multiqa Ibadat (800m) or similar`
6. `Zad al bait (800m) or similar`
7. `Mukaram Hijra (850m) or similar`
8. `Lolo Toheed (900m) or similar` *(also `" n"`)*
9. `JADDA AL KHALIL (1200m) or similar`
10. `Ajwa ziafa (Shuttle) or similar`
11. `Hotel number one 3 (Shuttle 1800m) or Similar`

**Madinah Hotels (`17` raw strings → `12` unique properties; ALL suffixed `"or similar"`)**:
1. `Abraj taiba silver (200m) or similar`
2. `Rou Taiba (200m) or similar`
3. `Shaza Zafrani (350m) or similar`
4. `Rou Khair (400m) or similar` *(also `" n"`)*
5. `Diyar al aws (500m) or similar`
6. `Safeer sakni 1 x Salam Palace (500m) or similar` *(3 case/`" n"` variants)*
7. `Ansar Plus (600m) or similar`
8. `Safeer sakni 2 x Firdous 4 (700m) or similar` *(also `" n"`)*
9. `Kinan Madina (1000m) or similar`
10. `Safwat al alam (1000m) or similar`
11. `Najoom Fiddi (Shuttle) or similar`
12. `Retaj al Madina (Shuttle) or similar` *(also `" n"`)*

> **Data Quality Observations**:
> - **0% Star Ratings**: No star rating (`3★`, `4★`, `5★`) is listed on any `package2` hotel row; hotels are positioned strictly by **meters from Haram** or **`Shuttle`**.
> - **100% `"or similar"`**: Every single Makkah and Madinah hotel string carries `"or similar"` substitution wording.
> - **Dual-Property Aliases**: Several Madinah rows bundle two interchangeable buildings with `"x"` (e.g., `Safeer sakni 1 x Salam Palace`, `Safeer sakni 2 x Firdous 4`).
> - **`" n"` Suffix Pattern**: Exclusively appears on `comtype=1` (Saudia Commission) packages — internal operator flag, NOT part of the real hotel name.

---

## 2. Group Airline Tickets Inventory

| Surface / Category | Live Flights | Carriers | Adult Selling (PKR) | Infant Selling (PKR) | Notes |
| :--- | :-: | :--- | :--- | :--- | :--- |
| **Umrah Group Tickets V1** (`all-departure-umrah.php`) | **46** | Saudia (`SV`, 43), Airblue (`PA`, 3) | `178,000 – 187,000` | `34,998 – 35,000` | Filters `dep_date >= CURDATE()`. Leaks wholesale cost (`175,000–179,000` adult, `155,000–159,000` child, `27,999–28,000` infant) & `pnr_1` on 46/46 rows |
| **Umrah Group Tickets V2** (`ajax-groups-new.php` `db_type=Umrah` or `groups=all`) | **47** | Saudia (`SV`, 43), Airblue (`PA`, 4) | `175,000 – 187,000` | `34,998 – 35,000` | All `data-api="0"` (`0` `.callnow` rows). **47th extra row is `fixid=3769` (`AIRBLUE-LHE-JED-LHE`, `18 Dec 2026`, `PKR 175,000`), an expired past departure omitted by V1!** |
| **Compact View** (`compact_view.php`) | **46** | Saudia (`SV`, 43), Airblue (`PA`, 3) | Same as V1 | Same as V1 | Print-friendly schedule table (`dep_date >= CURDATE()`) |
| **KSA / UAE / Oman / UK / Bahrain One-Way (V2 & V1)** | **0** | — | — | — | Verified across all 10 regional `ajax-groups-new.php` query permutations & `all-departure.php` |

---

## 3. Standalone Hotels & Calculator Catalog (Root-Cause Verified)

- **`makkah-hotels-rates.php` & `madina-hotels-rates.php`**: **0 active rate rows** on both `GET` and filter `POST` (`subtn=Submit`, tested across wildcard and specific hotel names). Filter `<select>` dropdowns query the 20-row master `hotels` table (`10` Makkah + `10` Madinah, including QA rows `"ABC HOTEL"`, `"Makkah hotel testing"`, `"xyz"`, `"Madinah hotel testing"`), while the seasonal `hotel_rates` table has `0` active date rows (`>= CURDATE()`).
- **`umrah_calculator.php`**:
  - Hotels & Rooms (`ajax_index.php`): Accepts only `{city_id, test, type}` / `{hotel_id, test, type}` (no check-in/out dates); returns **0 active hotels** across all 4 `(57|58) × (private|sharing)` combinations and `No Room Available` on `for rooms`.
  - Visas: **5 active options** (`11 SHIRKAH MAKKAH` 580 SAR, `12 ONLY VISA-1447H` 550 SAR, `15 Only Visa` 540 buy / 600 sell SAR, `16 LS ONLY VISA` 850 SAR, plus test row `13 Testing Visa Type`).
  - Transport (`transport.php` / `trate.php` — complete matrix):
    - `1` (`7 Seater`): `JED-MKH-JED` (`500` buy / `600` sell SAR), `JED-MAKK` (`350` buy / `350` sell SAR).
    - `3` (`ROUND TRIP (JED-MAK-MAD-MAK-JED)`): **0 routes**.
    - `4` (`SUV & Seater`): `makkah to madinah to jeddah` (`25,000` buy / `40,000` sell **PKR** — mixed currency!).

---

## 4. Explicit vs. Hidden Inclusions Matrix (Where Every Inclusion Appears)

| Inclusion Item | Included on Live `package2`? | Where Displayed in UI | Hidden/Backend Reality (Forensic Proof) |
| :--- | :--- | :--- | :--- |
| **Umrah Visa** | **YES (123/123)** | `package2/index.php` table caption; `confirm-package-old.php` (`Visa: Included`); `poster.php` footer | Hidden inputs confirm `visa_sell_price = 550 SAR` (`PKR 41,250`) on every adult & `inf_selling_pkr = 37,000` on every infant. |
| **Return Economy Flight** | **YES (123/123)** | Flight panel on `index.php`, `confirm-package-old.php`, `poster.php` | Hidden `flight_class[] = "economy"`, `s_price = 175,000–180,000` PKR. |
| **Checked Baggage (Exact 123-Card & 47-Ticket Breakdown)** | **YES (123/123)** | `.api-leg-info` per flight leg (`ti-luggage`) & `poster.php` | **Packages (`package2`)**: **Air Sial (`49/49` `comtype=0`)**: `20 KG` OB & `20 KG` IB. **Saudia (`74` `comtype=1`)**: **`73/74` have `46 KG` OB & `46 KG` IB** (symmetric `46 KG`), while **`1/74` (`UPV725`) has `23 KG` OB & `46 KG` IB**! **Standalone Group Tickets**: **Saudia (`43`)** = `23 KG` OB / **`46 KG` IB**; **Airblue (`4`)** = `20 KG` OB / **`30 KG` IB**! *(Note: `confirm-package-old.php`'s summary badge only displays leg 1 baggage, hiding `UPV725`'s `46 KG` return allowance!)* |
| **In-Flight Meal** | **YES (123/123)** | `.api-leg-info` (`Meal Included`) on all 246 legs; `confirm-package-old.php` | `meal[] = "Meal Included"` on 100% of Saudia and Air Sial package legs (and `YES` on 47/47 Saudia & Airblue tickets). |
| **Ground Transport (Bus) — CRITICAL TRAP!** | **YES (Bundled in Visa on ALL packages — even on the `111/123` cards where UI says `"Not included"`!)** | `package2/index.php` caption & `poster.php` always say `"Includes ... Transport"`; **HOWEVER, `data-transport=""` is EMPTY on `111 of 123` (`90.2%`) cards (`41/49` `comtype=0` Air Sial + `70/74` `comtype=1` Saudia), causing `confirm-package-old.php` to display `"Transport: Not included"` on 90.2% of packages!** | Verified across **9/9** `confirm-package-old.php` samples (both empty & non-empty `data-transport`): **`visa_type = "transport"`, `visa_route = "JED-MAK-MED-MAK-JED"`, `visa_sell_price = 535–550 SAR (PKR 40,125–41,250)`**! Shared Saudi bus transport IS bundled into the Shirkah Visa fee on 100% of packages; the `12/123` cards with non-empty `data-transport` (`8` `comtype=0` + `4` `comtype=1`) merely attach descriptive whole-vehicle rows (`Coaster Bus 45 Seater` at `504,000 PKR` or `GMC Yukon XL 2024` at `840,000 PKR`, `roe=280`) that are **NOT added** to the package price! |
| **Haram Shuttle Bus** | **Conditional (70 keyword hits across 4 shuttle properties)** | Embedded in hotel name string only: `(Shuttle)` / `(Shuttle 1800m)` | No dedicated boolean field; must be parsed from `hotel_name[]` (`Ajwa ziafa`, `Hotel number one 3`, `Najoom Fiddi`, `Retaj al Madina`). |
| **Hotel Meals (Breakfast / Half-Board / Full-Board)** | **NO (0/123 — Room Only)** | Never mentioned (`0` hits for `breakfast`, `half board`, `full board`, `room only`) | All packages are **Room Only (RO)**. |
| **Ziyarat (Makkah / Madinah Tours)** | **NO (0/123)** | Dead CSS classes `.ziyarat-toggle-bar` & `.ziyarat-drawer` exist in `package2/index.php` stylesheet, but **0 cards render them** | Not included in current live packages (feature built in CSS, unused in data). |
| **Zamzam Water (5L)** | **NOT EXPLICITLY STATED (`0` hits)** | Absent from `index.php`, `confirm-package-old.php`, and `poster.php` | Saudi airport/airline standard (Saudia generally allows 5L Zamzam outside checked baggage; Air Sial rules vary — **never guaranteed in UpSky DOM**). |
| **Travel / Medical Insurance** | **Included implicitly via Saudi Umrah Visa only** | `0` explicit mentions anywhere on portal | Mandatory Saudi Umrah e-visa medical insurance is bundled by the Saudi MOFA/Nusuk platform inside the Shirkah visa (`550 SAR`), though UpSky does not advertise it separately. |
| **Haramain High-Speed Train** | **NO (0/123)** | `0` mentions (`train`, `haramain`) | All transport is road/shared Coaster bus. |
