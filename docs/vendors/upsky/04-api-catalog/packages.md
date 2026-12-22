# 04B — Umrah Package & Poster Endpoints (`package2/` & `package/`)

## 1. `GET /package2/index.php` (Primary Full Umrah Packages Catalog)

- **Auth**: Session (`Cookie: PHPSESSID=<REDACTED>`)
- **Query Params**: None (entire active catalog SSR-rendered in one HTML response).
- **Observed Live Response**:
  - Status: `200 OK`, `text/html; charset=UTF-8`, **`1,510.3 KB`** (uncompressed HTML), Brotli compressed.
  - Contains `123` `.pkg.api-flight-card` blocks (`49` `data-comtype="0"`, `74` `data-comtype="1"`), `299` `.api-detail-tr` (`<div>`) hotel-pair rows (`44×1`, `25×2`, `28×3`, `17×4`, `1×5`, `8×6` rows/card), and **`1,196`** `.api-book-cell` room-tier cells (`100%` of all 299 rows populate all 4 columns: `Sharing`, `Quad`, `Triple`, `Double`).

### Embedded Data Contract (Card `.pkg` `data-*` Attributes)

| Attribute | Type / Format | Example | Notes |
| :--- | :--- | :--- | :--- |
| `data-comtype` | `"0" \| "1"` | `"0"` / `"1"` | `0` = Non-Commission (Net), `1` = Commission (Gross). |
| `data-duration` | `integer` | `"21"` | Days (`15`, `21`, `28` observed). |
| `data-airline` | `string (lowercase)` | `"air sial"` | `"saudi arabian airlines"` (`73`), `"air sial"` (`49`), or `""` (`1` unlabeled card `idx=57` / `UPV813`, which runs `SV 735 / SV 738` with `default.png` logo and disappears when filtering by Saudia!). |
| `data-sector` | `string (lowercase)` | `"lhe-jed-lhe"` | `"lhe-jed-lhe"` (`60`), `"isb-jed-isb"` (`43`), `"mux-jed-mux"` (`20`). |
| `data-date` | `YYYY-MM-DD` | `"2027-01-03"` | Outbound departure date. |
| `data-minprice` | `integer (PKR)` | `"277000"` | Lowest per-person price across all hotel rows on card. |
| `data-seats` | `integer` | `"17"` | Remaining group allotment seats. |
| `data-roomtypes` | `csv` | `"shared,quad,triple,double"` | Available occupancy columns (`100%` of cards expose all 4). |
| `data-distance` | `integer (meters)` | `"500"` | Minimum hotel Haram distance across options on card (`350m`–`1800m`). |
| `data-transport` | `string` | `"jed-mak-med-jed mak-med"` | **Empty `""` on `111/123` (`90.2%`) cards across BOTH `comtype=0` (`41/49`) and `comtype=1` (`70/74`)**, even though **100% (`9/9`)** of sampled packages bundle Saudi bus transport via `visa_type="transport"` (`JED-MAK-MED-MAK-JED`)! Only `12/123` cards (`8` `comtype=0` + `4` `comtype=1`) populate `"jed-mak-med-jed mak-med"` or `"jed-mak-med-airport med-jed airport"`. |

### Embedded Data Contract (Detail Row `.api-detail-tr` & Booking Cell)
- `.api-pkg-badge`: `UPV<package_id>` (e.g., `UPV736`, `UPV725`).
- `.api-hotel-name` (2 cells: Makkah, Madinah): Raw name + distance + `"or similar"` + optional `" n"` suffix.
- `.api-hotel-meta`: `<distance> m from Haram • <nights> Nights` (total nights in that city across split stays).
- `.api-book-cell`: `data-label` (`Sharing` | `Quad` | `Triple` | `Double`), `data-base-price` (PKR integer), `onclick="selectPackageWithMarkup('<package_id>','<hotel_id>','<room_type>',this,'<entry_no>')"`.

---

## 2. `GET /package2/confirm-package-old.php` (Booking Review & Unit-Economics Leak)

- **Auth**: Session
- **Query Params**:

| Param | Type | Example | Purpose |
| :--- | :--- | :--- | :--- |
| `package_id` | `int` | `736` | Primary package master ID. |
| `hotel_id` | `int` | `1231` | Selected hotel-combination ID. |
| `room_type` | `enum` | `shared \| quad \| triple \| double` | Occupancy tier (`double`/`triple` lock `guestsPerCard = 2`/`3`). |
| `price` | `int` | `282700` | Per-person price passed from client (includes any agent markup!). |
| `entry_no` | `int` | `1883` | Package-hotel pricing matrix entry row ID. |

- **Observed Live Response**: `200 OK`, `114.9–117.2 KB` HTML (`141` hidden `<input>` elements / `90` distinct field names on standard packages; `165` hidden `<input>` elements / `102` distinct field names when optional `transport_type[]` rows are attached).
- **Pass-2 Cross-Catalog Verification Across 9 Diverse Samples** (`15d` `UPV826`, `21d` `UPV736` / `UPV725` / `UPV813` / `UPV794` / `UPV739` / `UPV730` / `UPV749`, `28d` `UPV753` covering `comtype=0`, `comtype=1`, unlabeled airline `UPV813`, `23/46 KG` vs `46/46 KG` vs `20/20 KG` baggage, walking `350m–600m` vs shuttle `1500m–1800m` hotels):
  1. **Universal 3-Leg Split Stay (`MAK → MAD → MAK`)**: **9/9 (`100%`)** packages — including `15d` (`UPV826`: `4N MAK → 6N MAD → 5N MAK`) and `28d` (`UPV753`: `8N MAK → 12N MAD → 7N MAK`) — serialize 3 hotel array entries (`hotel_city[] = ["Makkah", "Madina", "Makkah"]`).
  2. **Omitted-Madinah Visible UI Bug**: On **9/9 (`100%`)** packages, the visible sticky summary sidebar renders **only the 2 Makkah hotel legs** and completely omits the middle Madinah hotel card from the UI, even though the Madinah stay and its `selling_price[]` / `buying_price[]` are present in the hidden form inputs!
  3. **Invariants Across All 9 Samples**: `visa_type = "transport"` (`535–550 SAR`), `infant_price = "72000"` (`35,000` air + `37,000` infant visa), `selling_no_bed = "0"` & `buying_no_bed = "0"` (Child Without Bed free/unpriced in base formula; Child With Bed = full adult room share), **0 hotel meal plans** (`meal[] = "Meal Included"` applies exclusively to airline flight legs), and **0 Ziyarat fields**.
  4. **Template Quirks & Descriptive Transport Artifacts**:
     - `supplier_acc_id` and `supplier_acc_name` are emitted **twice** in the form for the air ticket supplier.
     - `selling_price[]` and `buying_price[]` contain 3 populated hotel leg values plus a trailing empty `""` 4th input, alongside 4 empty scalar `name="selling_price"` inputs.
     - On the `12/123` cards with non-empty `data-transport`, `transport_buy_roe[] = "280"` and `transport_sell_roe[] = "280"` (USD/PKR rate!) produce full-vehicle totals like `PKR 504,000` / `PKR 280,000` (`Coaster Bus 45 Seater`, sell `1800 × 280` & `1000 × 280`) or `PKR 840,000` / `PKR 420,000` (`GMC Yukon XL 2024`, sell `3000 × 280` & `1500 × 280`; buy `2500 × 280 = PKR 700,000` & `1200 × 280 = PKR 336,000` on `UPV794`) that are **NOT added** to the per-person `final_price`.
- **Hidden Form Payload Schema Exposed in HTML** (redacted real live values):

```json
{
  "booking_meta": {
    "package_id": "736",
    "pkg_name": "PF21D-LHE",
    "group_id": "736",
    "group_name": "PF21D-LHE",
    "group_cat": "Umrah Package",
    "created_date": "2026-12-08",
    "int_status": "",
    "no_days": "",
    "room_type": "quad",
    "price": "282700",
    "final_price": "282700",
    "df_roe": "76",
    "seats": "20",
    "seat_check": "1",
    "selling_no_bed": "0",
    "buying_no_bed": "0",
    "contact_pac_name": "",
    "contact_pac_phone": "",
    "pnr": "<REDACTED_PNR>",
    "agent_id": "<REDACTED>",
    "agent_name": "<REDACTED_AGENT_NAME>"
  },
  "air_ticket_economics": {
    "airline": "AIR SIAL",
    "supplier_acc_id": "5014",
    "supplier_acc_name": "AIRSIAL ID EMD",
    "currency": "PKR",
    "reo": "1",
    "group_price": "170578",
    "price_child": "170578",
    "price_infants": "30000",
    "adult_pkr": "170578",
    "child_pkr": "170578",
    "infant_pkr": "30000",
    "s_currency": "PKR",
    "s_reo": "1",
    "s_price": "175000",
    "s_price_child": "175000",
    "s_price_infants": "35000",
    "s_adult_pkr": "175000",
    "s_child_pkr": "175000",
    "s_infant_pkr": "35000"
  },
  "flight_legs": [
    {
      "fk_master_id": "715",
      "flight_no": "PF 716",
      "flight_date": "2027-01-03",
      "arrival_date": "2027-01-04",
      "sector_from": "LHE",
      "sector_to": "JED",
      "flight_class": "economy",
      "departure_date_time": "21:20:00",
      "arrival_date_time": "01:35:00",
      "meal": "Meal Included",
      "baggage": "20 KG"
    }
  ],
  "hotel_legs": [
    {
      "hotel_city": "Makkah",
      "hotel_name": "Jafria (600m)  or similar",
      "hotel_distance": "600",
      "hotel_checkin": "2027-01-03",
      "hotel_checkout": "2027-01-09",
      "hotel_nights": "6",
      "buying_per": "160",
      "selling_per": "0",
      "room_name": "quad",
      "buying_price": "18000",
      "selling_price": "18000",
      "supplier_acc_id_h": "5501",
      "supplier_acc_name_h": "SAFR E IBADAT TRAVEL (HOTEL SUPP)"
    }
  ],
  "visa_and_infant_economics": {
    "visa_type": "transport",
    "visa_route": "JED-MAK-MED-MAK-JED",
    "visa_buy_price": "520",
    "visa_buy_roe": "76",
    "visa_buy_pkr": "39520",
    "visa_sell_price": "550",
    "visa_sell_roe": "75",
    "visa_sell_pkr": "41250",
    "supplier_acc_id_v": "5501",
    "supplier_acc_name_v": "SAFR E IBADAT TRAVEL (HOTEL SUPP)",
    "inf_buying_price": "460",
    "inf_buying_roe": "76",
    "inf_buying_pkr": "34960",
    "inf_selling_price": "37000",
    "inf_selling_roe": "1",
    "inf_selling_pkr": "37000",
    "infant_price": "72000"
  },
  "optional_transport_legs": [
    {
      "transport_type": "Shared",
      "transport_route": "JED-MAK-MED-JED",
      "car_type": "Coaster Bus 45 Seater",
      "transport_buy_price": "1500",
      "transport_buy_roe": "280",
      "transport_buy_pkr": "420000",
      "transport_sell_price": "1800",
      "transport_sell_roe": "280",
      "transport_sell_pkr": "504000",
      "supplier_acc_id_t": "0",
      "supplier_acc_name_t": "Makkah Transport Co"
    }
  ]
}
```

---

## 3. `POST /package2/confirm-package-old.php` *(Mutating — Documented Statically Only)*

- **Content-Type**: `multipart/form-data` (uploads passport scans `passport_photo[]`, `infant_passport_photo[]`, max 5 MB, JPEG/PNG/GIF).
- **Passenger Array Fields**:
  - Bed-occupying pax: `title[]` (`adult` | `child`), `child_bed_type[]` (`1` = With Bed, `0` = Without Bed), `first_name[]`, `pass_no[]`, `passport_photo[]`, `no_pax`, `child_no_bed_count`
  - Infants: `infant_title[]` (`infant`), `infant_first_name[]`, `infant_pass_no[]`, `infant_passport_photo[]`, `infant_count`
  - Plus all 90+ hidden economic inputs above.

---

## 4. `GET /package2/poster.php` (White-Label Poster Studio)

- **Auth**: Session (injects logged-in agency's name, contact person, and phone from profile into poster footer!)
- **Query Params**:
  - `id` (`int`, required): Numeric `package_id` (e.g., `736`, `725`).
  - `mt` (`"fixed" | "percent"`): Markup type.
  - `mv` (`number`): Markup value (e.g., `0` or `5000`).
- **Observed Live Response**:
  - Status: `200 OK`, `~65.1 KB` HTML (`1080px`-wide `#poster` DOM stage + `<aside>` control studio; **0 backend save/AJAX endpoints** — 100% browser-side rendering and export).
  - Applies `mv` directly server-side into rendered price cells (`td.p[data-base]`) AND allows live client-side recalculation (`#mkType` `percent`/`fixed`, `#mkVal`, `#pxPre`, `#pxSuf` default `"/-"`, `#mkRound` `0/10/50/100/500/1000`, or inline `contentEditable` cell override).
  - **4 Design Templates (`TEMPLATES` JS Dictionary)**:
    - `classic`: `--navy: #1f3960`, `--orange: #f27922`, font `'Inter'`, hero height `470px`, overlay `40%`, `h1` `52px`, `h2` `33px`, `--rad: 22px`
    - `royal`: `--navy: #0b3d2e`, `--orange: #c9a227`, font `'Inter'`, hero height `470px`, overlay `45%`, `h1` `50px`, `h2` `32px`, `--rad: 14px`
    - `modern`: `--navy: #1e40af`, `--orange: #22d3ee`, font `'Poppins'`, hero height `450px`, overlay `50%`, `h1` `58px`, `h2` `30px`, `--rad: 18px`
    - `minimal`: `--navy: #1f2937`, `--orange: #0ea5a4`, font `'Inter'`, hero height `410px`, overlay `30%`, `h1` `52px`, `h2` `28px`, `--rad: 28px`
  - **Quick Theme Swatches & Fonts**: 4 `[data-theme]` swatches (`Navy #1f3960/#f27922`, `Green #0b5d3b/#c4882a`, `Maroon #7a1f2b/#e0a847`, `Dark #111827/#22c55e`) + 5 `#fontSel` options (`Inter`, `Poppins`, `Playfair Display`, `Georgia`, `Arial`).
  - **3 Header Image Presets + Custom Upload/CORS URL**:
    1. `Makkah`: `../assets/img/makkah-hero-cache.jpg` (first-party)
    2. `Makkah 2`: `https://images.trvl-media.com/place/178043/a8ed123e-3a19-4a74-90bd-925ff046c374.jpg` (Expedia CDN)
    3. `Madinah`: `https://t4.ftcdn.net/jpg/17/76/10/07/360_F_1776100750_iADtr91WhWVk6U1UArBdYGzWSX9ngr3X.jpg` (Adobe Stock preview)
    - Plus local file `FileReader.readAsDataURL` upload (`#heroFile`, `#agentLogoFile`, `#logoFile`) and pan/zoom sliders (`--hx`, `--hy`, `--hz`, `--ov`, `--hh`).
  - **Interactive DOM Canvas & Export Pipeline**:
    - Every `[data-ed]` node sets `contentEditable="true"` with plain-text paste sanitization; `#rowList` supports show/hide, star highlight (`.hl`), reorder (`↑`/`↓`), and price sort (`sortRows(1|-1)`); `input[data-col-toggle]` toggles `mk`, `md`, `shared`, `quad`, `triple`, `double`.
    - Free-floating `.pitem` stickers (`Text`, `LIMITED SEATS` badge, `Special Offer` pill, or uploaded PNG/JPG stamps) use pointer-captured drag handles (`setPointerCapture`), width/font-size/rotation/opacity/color controls, duplicate (`#siDup`), and z-index bring-to-front (`#siFront`).
    - Export (`renderBlob()`): runs `getFontCSS()` (fetches Google Fonts stylesheet, filters `/* latin */` `@font-face` blocks, and base64-inlines `.woff2` blobs into `fontEmbedCSS`), then calls `htmlToImage.toBlob()` (PNG) or `htmlToImage.toJpeg(..., { quality: 0.95 })` at `pixelRatio` `1×` (`1080px`), `2×` (`2160px`, default), or `3×` (`3240px`), supporting both file download and `navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])`.
  - **Known PHP Concatenation Bug**: Concatenates split Makkah stays (`Leg 1 + Leg 3`) as `Jafria (600m) or similar + Jafria (600m) or similar`.
  - **Known Hardcoded Footer**: Always prints `"Per person price includes visa, return ticket, accommodation & transport • 21 days"` (even on `15d` and `28d` packages!) and `"Powered by JO"` (whose toggle checkbox is commented out in HTML).

---

## 5. `GET /package/index.php` (V1) & `GET /package/index-v2.php` (V2)

- **Auth**: Session
- **Observed Live Response**:
  - `package/index.php`: `200 OK`, `57.9 KB` HTML, **0 active `.package-item` cards**.
  - `package/index-v2.php`: `200 OK`, `166.9 KB` HTML, **0 active `.package-item` cards**. Includes an HTML5 Canvas 2D share-card renderer (`renderShareCanvas`, `840×1010 @2x`).
  - Both route booking clicks to `confirm-package-old.php?package_id=${packageId}&room_type=${roomType}&price=${price}` (without `hotel_id` or `entry_no`).
