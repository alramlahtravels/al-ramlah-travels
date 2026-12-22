# 04D — Hotel Rate Directories & Custom Umrah Calculator Endpoints

## 1. `GET /umrah_calculator.php`

- **Auth**: Session
- **Observed Live Response**: `200 OK`, `56.8 KB` HTML.
- **Static Embedded Reference Data**:
  - **Cities (`#city_0`)**: `57` = `MAKKAH`, `58` = `MADINA`
  - **Room Row Mode (`#room_row_type`)**: `private` (default) | `sharing`
  - **Visa Types (`#visa_type`)** — embeds buying & selling SAR/PKR rates on `<option>` `data-*` attributes:

| Option `value` | `data-adult-buy` | `data-adult-sell` | `data-child-buy` | `data-child-sell` | Notes |
| :--- | :-: | :-: | :-: | :-: | :--- |
| `11,SHIRKAH MAKKAH` | `580` | `580` | `580` | `580` | SAR |
| `12,ONLY VISA-1447H` | `550` | `550` | `550` | `550` | SAR |
| `13,Testing Visa Type` | `100000` | `150000` | `80000` | `100000` | Production test artifact |
| `15,Only Visa` | `540` | `600` | `540` | `600` | SAR (`+60` margin) |
| `16,LS ONLY VISA` | `850` | `850` | `850` | `850` | SAR |

  - **Vehicles (`#vehicle`)**:
    - `data-id="1"` (`value="1-7 Seater"`)
    - `data-id="3"` (`value="3-ROUND TRIP (JED-MAK-MAD-MAK-JED)"`)
    - `data-id="4"` (`value="4-SUV & Seater"`)
  - **UI Label Mismatch Bug**: Input `name="childs[]"` (`id="childs"`) is visibly labeled **`"No. of Infants"`** in the HTML template, yet the inline JS multiplies `#childs` by `data-child-sell` / `data-child-buy` (`cvisa_selling`, `cvisa_buying`)!

---

## 2. `POST /ajax_index.php` (Umrah Calculator Hotel & Room Lookups — Read-Only)

- **Auth**: Session
- **Content-Type**: `application/x-www-form-urlencoded`
- **Exact Parameter Signature**: Inspection of `umrah_calculator.php`'s `31.4 KB` inline JS confirms `ajax_index.php` accepts **ONLY `{city_id, test: "for hotels", type}`** and **`{hotel_id, test: "for rooms", type}`** — check-in/check-out dates are **never** sent to `ajax_index.php`. Because UpSky has not loaded individual room-night tariffs into the standalone calculator DB tables (publishing all 1447–1448H inventory via `package2/index.php` instead), **all 4 city × room-mode combinations return 0 hotels**:

### Mode A — Load Hotels by City (`test=for hotels`)
- **Request**: `city_id=<57|58>&test=for+hotels&type=<private|sharing>`
- **Observed Live Responses (All 4 Combinations Probed)**:
  - Makkah (`57`, `private`): `200 OK` → `<option value=''>Select Hotel</option>` (`0` active hotels)
  - Madinah (`58`, `private`): `200 OK` → `<option value=''>No Hotel Available</option>`
  - Makkah (`57`, `sharing`): `200 OK` → `<option value=''>No Hotel Available</option>`
  - Madinah (`58`, `sharing`): `200 OK` (`45 B`) → `<option value=''>No Hotel Available</option>`

### Mode B — Load Room Types by Hotel (`test=for rooms`)
- **Request**: `hotel_id=1&test=for+rooms&type=private`
- **Observed Live Response**: `200 OK` (`44 B`) → `<option value=''>No Room Available</option>` (populates `#room_<itr>_<idx>`; legacy commented-out mode: `test=for sharing`).

---

## 3. `POST /transport.php` & `POST /trate.php` (Complete Vehicle × Route Tariff Matrix — Read-Only)

- **Auth**: Session
- **Content-Type**: `application/x-www-form-urlencoded`
- **`POST /transport.php`**: Accepts `vehicle=<1|3|4>` and returns HTML `<option>` elements for `#route`.
- **`POST /trate.php`**: Accepts `vehicle=<id>&route=<route_string>` and returns JSON `{"rate": "<buying>", "selling_rate": "<selling>"}`. Client JS writes `dataResult.rate` (wholesale buying) into hidden `#rate1` (`name="rates"`) and `dataResult.selling_rate` into `#rate` (`name="rate"`).
- **Complete Live-Verified Vehicle × Route Matrix**:

| `vehicle` ID | Dropdown Label | `POST /transport.php` Routes Returned | `POST /trate.php` `rate` (Wholesale Buy) | `POST /trate.php` `selling_rate` (Agent Sell) | Margin & Currency Anomaly |
| :-: | :--- | :--- | ---: | ---: | :--- |
| **`1`** | `1-7 Seater` | `JED-MKH-JED` | `500.00` | `600` | `+100` (**SAR**) |
| **`1`** | `1-7 Seater` | `JED-MAKK` | `350.00` | `350` | `0` (**SAR**) |
| **`3`** | `3-ROUND TRIP (JED-MAK-MAD-MAK-JED)` | *(Empty — `<option value=''>Select Route</option>` only, `39 B`)* | — | — | `0` active routes configured |
| **`4`** | `4-SUV & Seater` | `makkah to madinah to jeddah` | **`25000.00`** | **`40000`** | `+15,000` (**PKR** — unflagged currency unit collision in the same `rate`/`selling_rate` JSON schema!) |

---

## 4. `POST /confirm-package.php` *(Mutating Calculator Submission — Documented Statically Only)*

- **Form Fields**: `adults[]`, `childs[]`, `visa_type`, `avisa_selling`, `avisa_buying`, `cvisa_selling`, `cvisa_buying`, `tvisa_buying`, `tvisa_selling`, `room_row_type`, `city[]`, `hotel[]`, `num_rooms[]`, `room[]`, `checkin[]`, `nights[]`, `checkout[]`, `vehicle`, `route`, `rates` (buying), `rate` (selling), `form_submit`.

---

## 5. `GET / POST /makkah-hotels-rates.php` & `/madina-hotels-rates.php`

- **Auth**: Session
- **GET & POST Live Verification (Root Cause of `0` Rows Confirmed)**:
  - `GET /makkah-hotels-rates.php` (`21.9 KB`) hides its filter `<form method="POST" style="display: none;" action="/makkah-hotels-rates.php">`, whereas `GET /madina-hotels-rates.php` (`20.3 KB`, legacy `<title>` `"MADINA Hotel Rates for Umrah package 2022 Pakistan - UPSKY"`) renders the `<form method="POST" action="/madina-hotels-rates.php">` visibly and auto-submits `.subtn` on `.distance`, `.rating`, or `.hotel` `change`.
  - **Pass-2 Live `POST` Probes**: Submitting `POST /makkah-hotels-rates.php` with `rating=&distance=&hotel=&subtn=Submit` (`21,770 B`) and `hotel=Al+JAFRIA+HOTEL&subtn=Submit` (`21,787 B`), as well as `POST /madina-hotels-rates.php` with `rating=&distance=&hotel=&subtn=Submit` (`19,991 B`) and `hotel=SAFEER+SAKNI+2+X+FIRDOUS+4+OR+SIMILAR&subtn=Submit` (`20,008 B`), all returned **`0` `<tbody>` rows** (`Hotel | Date | Distance | Sharing | Double | Triple | Quad | Quint`).
  - **SQL Proof from Dropdown Options**: Both pages render the **exact same 20 un-deduplicated `<option>` tags** inside `<select name="distance">` (`800.00, 200.00, 850.00, 1500.00, 150.00, 550.00, 650.00, 850.00, 1800.00, 300.00, 400.00, 800.00, 850.00, 150.00, 300.00, 1500.00, 300.00, 200.00, 700.00, 1500.00` — i.e., `SELECT distance FROM hotels` across all 20 master hotel rows without `DISTINCT` or `WHERE city_id`!), proving the filter dropdowns read the 20-row master `hotels` table (`10` Makkah + `10` Madinah) while the joined seasonal `hotel_rates` table is genuinely empty (`0` active rows).
- **Complete 10 Makkah + 10 Madinah Master `hotels` Dropdown Entries**:
  - **Makkah (`10` options)**: `ABC HOTEL`, `MASARAT KHALIL`, `VOCO HOTEL`, `MAATHER AL JAWAR`, `Al JAFRIA HOTEL`, `FUNDAQ HARIS / SIMILAR`, `MAYAR MAISAR / QASR E SAAD OR SIMILAR (SHUTTLE)`, `Al KISWAH TOWERS HOTEL`, `Makkah hotel testing`, `VOCO`.
  - **Madinah (`10` options)**: `xyz`, `SWISS INTERNATIONAL`, `ARJWAN AL MADINA / SIMILAR`, `ZAFRAN HOTEL / SIMILAR`, `SHAZA ALMONAWARA  / SIMILAR`, `SHAZA AL HIJRA / SIMILAR (SHUTTLE)`, `TAJ WARD`, `KARAM GOLDEN / KARAM SILVER`, `Madinah hotel testing`, `SAFEER SAKNI 2 X FIRDOUS 4 OR SIMILAR`.
