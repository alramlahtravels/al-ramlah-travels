# 09 — Verbatim Master Reference Catalogs (`travelnetwork.pk`)

> **Purpose**: Single-source verbatim extraction of every master reference table captured offline from `scratch/travelnetwork-audit/`: all **`22` API sectors** (`23` exact raw strings), `13` canonical IATA city mappings, **`10` active carriers**, all **`139` airline route-buckets**, all **`8` Makkah + `7` Madinah hotels** (`21` pairings + implied SAR/night spreads), **`6` active + `2` dummy corporate bank accounts** (strictly redacted), **`9` official support contacts**, **`3` login promo banners**, **auto-cancel hold slabs**, and **Spatie RBAC roles & permissions**. Zero live secrets, passwords, cookies, CSRF tokens, raw PNRs, or real bank numbers/IBANs appear in this file.

---

## 1. Complete Sector Master Catalog (`22` API `sectors[]` / `23` Exact Raw Strings)

> **MySQL Collation Discovery**: `GET /admin/booking/groups?type=0&sectors=true` returns **`22`** distinct entries in `sectors[]` because MySQL `utf8mb4_unicode_ci` collapses `"peshawar-dubai"` (`2` rows: `12482`, `12483`) and `"PESHAWAR-DUBAI"` (`1` row: `12484`) into a single case-insensitive distinct value (`"peshawar-dubai"`), while keeping `"PESHAWAR-DUBAI."` (`6` rows: `12485`–`12490`, trailing period!) separate. Exact case-sensitive extraction yields **`23` raw strings** normalizing to **`20` unique physical corridors**.

| # | Verbatim `group.sector` | In API `sectors[]` | `type` Values | Legs | Flights | Avail Seats | Gross Min–Max (Med) PKR | Net Min–Max (Med) PKR | Carriers |
| :-: | :--- | :---: | :--- | :---: | ---: | ---: | :--- | :--- | :--- |
| 1 | `LAHORE-JEDDAH-LAHORE` | Yes | `UMRAH` | 2 | 69 | 1,412 | 174,000–190,000 (180,000) | 171,000–187,000 (177,000) | `9P`, `PK`, `SV` |
| 2 | `ISLAMABAD-JEDDAH-ISLAMABAD` | Yes | `UMRAH` | 2 | 32 | 776 | 180,000–190,000 (188,000) | 177,000–187,000 (185,000) | `PK`, `SV` |
| 3 | `LAHORE-RIYADH` | Yes | `KSA` | 1 | 21 | 50 | 95,000–105,000 (95,000) | 93,000–103,000 (93,000) | `F3`, `RX`, `SV`, `XY` |
| 4 | `MULTAN-JEDDAH-MULTAN` | Yes | `UMRAH` | 2 | 21 | 468 | 178,000–184,000 (184,000) | 175,000–181,000 (181,000) | `SV` |
| 5 | `ISLAMABAD-RIYADH` | Yes | `KSA` | 1 | 11 | 23 | 98,000–105,000 (102,000) | 96,000–103,000 (100,000) | `PF`, `RX` |
| 6 | `LAHORE-DAMMAM` | Yes | `KSA` | 1 | 10 | 32 | 80,000–98,000 (92,500) | 78,000–96,000 (90,500) | `9P`, `PF`, `SV`, `XY` |
| 7 | `ISLAMABAD-DUBAI` | Yes | `UAE` | 1 | 9 | 38 | 63,000–75,000 (75,000) | 61,000–73,000 (73,000) | `PK` |
| 8 | `FAISALABAD-DUBAI-MADINAH-DUBAI-FAISALABAD` | Yes | `UMRAH` | 4 | 8 | 86 | 160,000–160,000 (160,000) | 157,000–157,000 (157,000) | `FZ` |
| 9 | `ISLAMABAD-SHARJAH` | Yes | `UAE` | 1 | 6 | 24 | 57,000–75,000 (72,500) | 55,000–73,000 (70,500) | `PK` |
| 10 | **`PESHAWAR-DUBAI.`** *(trailing period typo!)* | Yes | `UAE` | 1 | 6 | 21 | 72,000–75,000 (75,000) | 70,000–73,000 (73,000) | `PK` |
| 11 | `PESHAWAR-SHARJAH` | Yes | `UAE` | 1 | 6 | 20 | 68,000–78,000 (76,500) | 66,000–76,000 (74,500) | `PK` |
| 12 | `ISLAMABAD-DAMMAM` | Yes | `KSA` | 1 | 6 | 17 | 85,000–96,000 (96,000) | 83,000–94,000 (94,000) | `9P`, `PF` |
| 13 | `SIALKOT-RIYADH` | Yes | `KSA` | 1 | 6 | 14 | 98,000–102,000 (102,000) | 96,000–100,000 (100,000) | `F3` |
| 14 | `LAHORE-MUSCAT-JEDDAH` | Yes | `KSA` | 2 | 4 | 12 | 110,000–115,000 (110,000) | 108,000–113,000 (108,000) | `OV` |
| 15 | `LAHORE-DUBAI` | Yes | `UAE` | 1 | 3 | 8 | 65,000–72,000 (72,000) | 63,000–70,000 (70,000) | `PK` |
| 16 | `FAISALABAD-SHARJAH-DAMMAM` | Yes | `KSA` | 2 | 3 | 9 | 95,000–95,000 (95,000) | 93,000–93,000 (93,000) | `G9` |
| 17 | `PESHAWAR-MUSCAT-JEDDAH` | Yes | `KSA` | 2 | 3 | 8 | 105,000–105,000 (105,000) | 103,000–103,000 (103,000) | `OV` |
| 18 | `PESHAWAR-RIYADH` *(incl. 1 lowercase `"ksa"`!)* | Yes | `KSA`, **`ksa`** | 1 | 3 | 10 | 98,000–102,000 (102,000) | 96,000–100,000 (100,000) | `F3` |
| 19 | **`peshawar-dubai`** *(lowercase)* | Yes | `UAE` | 1 | 2 | 7 | 65,000–65,000 (65,000) | 63,000–63,000 (63,000) | `PK` |
| 20 | `SIALKOT-DUBAI` | Yes | `UAE` | 1 | 1 | 4 | 78,000–78,000 (78,000) | 76,000–76,000 (76,000) | `PK` |
| 21 | `ISLAMABAD-JEDDAH` | Yes | `KSA` | 1 | 1 | 3 | 124,000–124,000 (124,000) | 122,000–122,000 (122,000) | `SV` |
| 22 | `FAISALABAD-JEDDAH-FAISALABAD` | Yes | `UMRAH` | 2 | 1 | 20 | 175,000–175,000 (175,000) | 172,000–172,000 (172,000) | `XY` |
| 23 | `PESHAWAR-DUBAI` *(collapsed into #19 in `sectors[]`)* | Collapsed | `UAE` | 1 | 1 | 3 | 68,000–68,000 (68,000) | 66,000–66,000 (66,000) | `PK` |

- **Canonical `:sector_cities` Lookup (Blade Prop on `<available-groups>` & `<bookings-create>` — `13` Cities)**: `Dammam` (`DMM`), `Dubai` (`DXB`), `Faisalabad` (`LYP`), `Islamabad` (`ISB`), `Jeddah` (`JED`), `Lahore` (`LHE`), `Madinah` (`MED`), `Multan` (`MUX`), `Muscat` (`MCT`), `Peshawar` (`PEW`), `Riyadh` (`RUH`), `Sharjah` (`SHJ`), `Sialkot` (`SKT`).

---

## 2. Canonical Operating Carriers (`10` Active + `1` Inactive `carrier_id` = `11` IDs)

| `carrier_id` | Short Code | Carrier Name | Active GT | Active Umrah Grps | Total `airlines` Buckets | Notes |
| :---: | :---: | :--- | ---: | ---: | ---: | :--- |
| `1` | `PK` | `PIA` | 73 | 28 | 14 | Active in `/admin/carrier/options?available_umrah_packages=1` |
| `2` | `PA` | `AIRBLUE` | 0 | 0 | 5 | `0` live inventory in Dec 2026 capture |
| `3` | `PF` | `AIRSIAL` | 13 | 0 | 15 | Bucket `67` (`19. AIRSIAL ISB-RUH`, `4` live rows) has `carrier_id: null` |
| `4` | `SV` | `SAUDI AIRLINE` | 86 | 28 | 16 | Active in `/admin/carrier/options?available_umrah_packages=1` |
| `5` | `9P` | `FLY JINNAH` | 6 | 0 | 12 | Plus `5` legacy `9P-G9` composite buckets (`carrier_id: null`, `0` live) |
| `6` | `G9` | `AIR ARABIA` | 3 | 0 | 13 | `LYP-SHJ-DMM` 1-stop KSA |
| `7` | `FZ` | `FLYDUBAI` | 8 | 9 | 9 | Active in Umrah packages (`LYP-DXB-MED-DXB-LYP`, `4` legs) |
| `8` | `XY` | `FLYNAS` | 11 | 4 | 6 | Active in Umrah packages (`LYP-JED-LYP`) & KSA OW |
| `9` | `F3` | `FLYADEAL` | 13 | 0 | 8 | Operates `LHE`/`SKT`/`PEW-RUH` (incl. `group 12133` `"ksa"`) |
| `10` | `OV` | `SALAM AIR` | 7 | 0 | 10 | 1-stop KSA via `MCT` (`LHE`/`PEW-MCT-JED`) |
| `11` | `RX` | `RIYADH AIR` | 13 | 0 | 4 | Active buckets `146` & `147` have `carrier_id: null`; idle `138` has `carrier_id: 11` |

---

## 3. Complete `139` Airline Route-Buckets Catalog (`GET /admin/get/airlines`)

Grouped cleanly by `short_name` (`GT` = live `type=0` flights; `UP` = live `UMRAH_PACKAGE` departure groups; `*` = one of `5` buckets omitted from `groups-all.json`'s `134`-bucket envelope):

| Carrier (`Buckets`) | Verbatim Buckets (`id: airline_name [GT/UP]`) |
| :--- | :--- |
| **`SV` (`16`)** | `9: 11. SAUDI AIRLINE ISB-JED [1/0]`, `10: 26. SAUDI AIRLINE LHE-RUH [2/0]`, `13: 47. SAUDI AIRLINE UMRAH LHE [39/23]`, `15: 49. SAUDI AIRLINE UMRAH MUX [21/0]`, `26: 10. SAUDI AIRLINE LHE-JED [0/0]`, `32: SAUDI AIRLINE PEW-JED [0/0]`, `34: 55. SAUDI AIRLINE ISB-RUH [0/0]`, `47: SAUDI AIRLINE ISB-LHR [0/0]`, `50: 48. SAUDI AIRLINE UMRAH ISB [22/5]`, `66: 50. SAUDI AIRLINE PEW-RUH [0/0]`, `109: 60. SAUDI AIRLINE MUX-JED [0/0]`, `123: 55. SAUDI AIRLINES ISB-DMM [0/0]`, `124: 55. SAUDI AIRLINES ISB-MED [0/0]`, `125: 55. SAUDI AIRLINES LHE-MED [0/0]`, `128*: SAUDI AIRLINES ISB-JED-RUH [0/0]`, `139: 17. SAUDI AIRLINE LHE-DMM [1/0]` |
| **`PF` (`15`)** | `22: AIRSIAL UMRAH ISB [0/0]`, `27: 15. AIRSIAL LHE-DMM [6/0]`, `35: 12. AIRSIAL ISB-DMM [3/0]`, `51: AIRSIAL ISB-MCT [0/0]`, `52: AIRSIAL LHE-MCT [0/0]`, `67: 19. AIRSIAL ISB-RUH [4/0]`, `68: 55. AIRSIAL UMRAH LHE [0/0]`, `73: AIRSIAL LHE-JED [0/0]`, `79: AIRSIAL ISB-JED [0/0]`, `82: 55. AIRSIAL LHE-RUH [0/0]`, `97: 60. AIRSIAL ISB-DXB [0/0]`, `98: 54. airsial lhe-dxb [0/0]`, `107*: 55. AIRSIAL SKT-DXB [0/0]`, `110: 55. AIRSIAL LHE-JED [0/0]`, `117: 55. AIRSIAL PEW-RUH [0/0]` |
| **`PK` (`14`)** | `93: 43. PIA UMRAH LYP [0/9]`, `95: 45. PIA UMRAH LHE [29/19]`, `100: 46. PIA UMRAH ISB [10/0]`, `104: 50. PIA UMRAH MUX [0/0]`, `113: 50. PIA UMRAH LYP-MED-LYP [0/0]`, `116: 55. PIA LYP-jed [0/0]`, `130: 03. PIA ISB-DXB [9/0]`, `131: 05. PIA PEW-DXB [9/0]`, `132: 04. PIA ISB-SHJ [6/0]`, `133: 02. PIA SKT-DXB [1/0]`, `134: 01. PIA LHE-DXB [3/0]`, `135: 55. PIA MUX-SHJ [0/0]`, `136: 06. PIA PEW-SHJ [6/0]`, `137: 77. PIA LHE-GYD-LHE [0/0]` |
| **`G9` (`13`)** | `23: 55. AIR ARABIA LYP-SHJ [0/0]`, `28: 55. AIR ARABIA LYP-SHJ-JED [0/0]`, `29: AIR ARABIA LHE-RKT-JED [0/0]`, `37: 55. AIR ARABIA MUX-SHJ [0/0]`, `39: AIR ARABIA LHE-RKT [0/0]`, `40: 55. AIR ARABIA SKT-SHJ [0/0]`, `62: AIR ARABIA LYP-RUH [0/0]`, `63: AIR ARABIA LYP-DMM [0/0]`, `71: AIR ARABIA ISB-RKT-JED [0/0]`, `99: 99. AIR ARABIA UMRAH LYP [0/0]`, `105: 60. AIR ARABIA PEW-SHJ [0/0]`, `140: 99. AIRARABIA LYP-TIF-LYP [0/0]`, `145: 07. AIRARABIA LYP-SHJ-DMM [3/0]` |
| **`9P` (`12`)** | `48: 55. FLY JINNAH ISB-SHJ [0/0]`, `54: 55. FLY JINNAH ISB-RUH [0/0]`, `56: 55. FLY JINNAH LHE-SHJ [0/0]`, `58: FLY JINNAH SHJ-ISB [0/0]`, `64: FLY JINNAH LHE-JED [0/0]`, `69: 85. FLY JINNAH LHE-RUH [0/0]`, `70: 44. FLY JINNAH UMRAH LHE [1/0]`, `72: 16. FLY JINNAH LHE-DMM [2/0]`, `80: FLY JINNAH LHE-MCT [0/0]`, `101: FLYJINAH LHE-SHJ-JED [0/0]`, `108: 13. FLY JINNAH ISB-DMM [3/0]`, `111: 55. FLY JINNAH LHE-DXB [0/0]` |
| **`ER` (`12`)** | `5: SERENE AIR LHE-DXB`, `8: SERENE AIR PEW-SHJ` *(code `GF` bug!)*, `16: SERENE AIR UMRAH LHE`, `20: SERENE AIR ISB-DXB`, `21: SERENE AIR ISB-RUH`, `24: SERENE AIR LHE-JED`, `25: SERENE AIR ISB-SHJ`, `33: SERENE AIR PEW-RUH`, `41: SERENE AIR UMRAH ISB`, `59: SERENE AIR UMRAH PEW`, `60: SERENE AIR ISB-JED`, `61: SERENE AIR PEW-JED` *(all `[0/0]`)* |
| **`OV` (`10`)** | `75: 55. SALAM AIR ISB-MCT-JED [0/0]`, `76: 55. SALAM AIR SKT-MCT-JED [0/0]`, `77: 08. SALAM AIR LHE-MCT-JED [4/0]`, `85: SALAM AIR SKT-RUH [0/0]`, `86: 55. SALAM AIR MUX-MCT-JED [0/0]`, `88*: SALAM AIR PEW-MCT-RUH [0/0]`, `92: 99. SALAM AIR UMRAH LHE [0/0]`, `102: 09.SALAM AIR PEW-MCT-JED [3/0]`, `114: 55. SALAM AIR MUX-MCT-MED [0/0]`, `122: 55. SALAM AIR PEW-MCT-MED [0/0]` |
| **`FZ` (`9`)** | `1: FLYDUBAI SKT-RUH [0/0]`, `3: 55. FLYDUBAI LYP-RUH [0/0]`, `14: 91. FLYDUBAI MUX-RUH [0/0]`, `81: 55. FLYDUBAI LYP-DXB [0/0]`, `83: FLYDUBAI MUX-DXB [0/0]`, `84: 42. FLYDUBAI UMRAH LYP [8/9]`, `103: flydubai pew-ruh [0/0]`, `106: 55. FLYDUBAI LYP-DXB-JED [0/0]`, `127: 99. FLYDUBAI UMRAH LYP-MED-JED-LYP [0/0]` |
| **`F3` (`8`)** | `89: 55. FLYADEAL ISB-RUH [0/0]`, `90: 22. FLYADEAL PEW-RUH [3/0]`, `91: 24. FLYADEAL LHE-RUH [4/0]`, `94: 18. FLYADEAL SKT-RUH [6/0]`, `118: 55. FLYADEAL LHE-DMM [0/0]`, `119: 55. FLYADEAL ISB-DMM [0/0]`, `120: 55. FLYADEAL PEW-DMM [0/0]`, `129: 55. FLYADEAL SKT-DMM [0/0]` |
| **`XY` (`6`)** | `36: 23. FLYNAS LHE-RUH [9/0]`, `49: 14. FLYNAS LHE-DMM [1/0]`, `115*: 55. FLYNAS ISB-RUH [0/0]`, `126: 55. FLYNAS ISB-DMM [0/0]`, `141: 43. FLYNAS UMRAH LYP [1/4]`, `144: 50. FLYNAS UMRAH SKT [0/0]` |
| **`PA` (`5`)** | `6: AIRBLUE MUX-JED`, `19: 99. AIRBLUE UMRAH LHE`, `78: 99. AIRBLUE UMRAH ISB`, `87: 51. AIRBLUE LHE-JED`, `96: 98. AIRBLUE UMRAH MUX` *(all `[0/0]`)* |
| **`9P-G9` (`5`)** | `53: FLY JINNAH ISB-SHJ-JED`, `55: FLY JINNAH ISB-SHJ-DMM`, `57: FLY JINNAH UMRAH ISB`, `65*: FLY JINNAH ISB-JED`, `74: FLY JINNAH LHE-SHJ-JED` *(all `[0/0]`)* |
| **`RX` (`4`)** | `138: 55. RIYADH AIR ISB-ELQ [0/0]`, `143: 55. RIYADH AIR LHE-ELQ [0/0]`, `146: 25. RIYADH AIR LHE-RUH [6/0]`, `147: 20. RIYADH AIR ISB-RUH [7/0]` |
| **`J9` (`3`)** | `18: JAZEERA AIRWAYS UMRAH LHE`, `31: JAZEERA AIRWAYS LHE-RUH`, `38: JAZEERA AIRWAYS ISB-RUH` *(all `[0/0]`)* |
| **`QR` (`2`), `TK` (`2`), `3L` (`1`), `EK` (`1`), `GF` (`1`)** | `42: QATAR AIRWAYS LHE-LHR`, `43: QATAR AIRWAYS LHE-MAN`, `44: TURKISH AIRLINE ISB-LHR`, `45: TURKISH AIRLINE ISB-MAN`, `30: AIR ARABIA LYP-AUH`, `46: EMIRATES AIRLINE ISB-LHR`, `17: GULF AIR UMRAH LYP` *(all `[0/0]`)* |

*(Sum check: `16+15+14+13+12+12+10+9+8+6+5+5+4+3+2+2+1+1+1 = 139` route-buckets exact!)*

---

## 4. Verbatim Umrah Hotels Master Catalog (`8` Makkah + `7` Madinah)

### 4.1 All `8` Makkah & `7` Madinah Properties (100% Append `"OR SIMILER"`)

| City | `hotel.id` | Verbatim `hotel.name` | `distance` | Variants | Groups | Gross Sharing Min–Max (Med) PKR | Net Sharing Med PKR | Implied Sharing SAR/Night Spread vs Baseline |
| :--- | :---: | :--- | :--- | ---: | ---: | :--- | ---: | :--- |
| **Makkah** | `48` | `MAYSAN AL FIDDI SHUTTLE SERVICE OR SIMILER` | `SHUTTLE` | 66 | 65 | 263,280–296,184 (279,500) | 249,500 | Baseline (`0 SAR/night` delta) |
| **Makkah** | `53` | `JADA KHALIL 1200 METER OR SIMILER` | `1200 METER` | 65 | 65 | 270,880–308,824 (295,160) | 265,160 | `+10.0` to `+12.5 SAR/night` vs `48` |
| **Makkah** | `50` | `ZAD AL BAIT 800 METER OR SIMILER` | `800 METER` | 45 | 45 | 277,720–330,788 (303,960) | 273,960 | `+19.0` to `+30.1 SAR/night` vs `48` |
| **Makkah** | `65` | `LULU TAWHEED 1000 METER OR SIMILER` | `1000 METER` | 65 | 65 | 278,480–326,888 (304,872) | 274,872 | `+20.0` to `+31.1 SAR/night` vs `48` (`+1 SAR` vs `50`) |
| **Makkah** | `49` | `FUNDAQ HARIS 850 METER OR SIMILER` | `850 METER` | 28 | 26 | 279,240–327,572 (306,438) | 276,438 | `+21.0 SAR/night` vs `48` |
| **Makkah** | `51` | `MIRA SHAEB 450 METER OR SIMILER` | `450 METER` | 65 | 64 | 285,320–337,908 (310,648) | 280,648 | `+21`–`+23 SAR/night` vs `48` (`-11` vs `63`) |
| **Makkah** | `63` | `MUKARRAM HIJRA 700 METER OR SIMILER` | `700 METER` | 37 | 37 | 287,600–341,860 (315,152) | 285,152 | `+32.0` to `+38.8 SAR/night` vs `48` |
| **Makkah** | `52` | `MATHER AL JIWAR 550 METER OR SIMILER` | `550 meter` | 72 | 62 | 307,360–369,168 (336,360) | 306,360 | `+41`–`+51 SAR/night` vs `48` (`+9`..`+12.5` vs `63`) |
| **Madinah** | `54` | `RETAJ AL MADINA SHUTTLE SERVICE OR SIMILER` | `SHUTTLE` | 21 | 21 | 266,816–290,052 (278,728) | 248,728 | `-13.0 SAR/night` vs `66` (Shuttle budget floor) |
| **Madinah** | `66` | `SAFEER SAKNI-2 700 METER OR SIMILER` | `700 METER` | 220 | 69 | 263,280–333,880 (295,752) | 265,752 | **Promo banner: `28 SAR` sharing / `140 SAR` room** (`19–27 Dec`) |
| **Madinah** | `40` | `SHAZA MUNAWRA 800 METER OR SIMILER` | `800 meter` | 17 | 17 | 279,240–316,880 (298,520) | 268,520 | `-8.0 SAR/night` vs `58` |
| **Madinah** | `57` | `MAHAD MADINA-II 500 METER OR SIMILER` | `500 METER` | 38 | 37 | 280,000–333,296 (307,608) | 277,608 | `+3.0 SAR/night` vs `66` |
| **Madinah** | `58` | `DIYAR AL AWS 450 METER OR SIMILER` | `450 METER` | 45 | 43 | 285,320–336,692 (310,648) | 280,648 | `+8.0 SAR/night` vs `40` (`-8.0` vs `59`) |
| **Madinah** | `59` | `SHAZA ZAFRANI 350 METER OR SIMILER` | `350 METER` | 86 | 63 | 292,160–360,100 (328,388) | 298,388 | `+8.0 SAR/night` vs `58` |
| **Madinah** | `36` | `ABRAJ TAIBA SILVER 200 METER OR SIMILER` | `200 METER` | 16 | 16 | 342,984–369,168 (358,552) | 328,552 | **`+37.4` to `+49.0 SAR/night` vs `59`** (Closest Markazia tier) |

*(Per-night SAR rates are not serialized verbatim as columns in the agent JSON; the pairwise spreads above are solved mathematically from exact integer SAR deltas between variants inside identical departure groups & night splits, corroborated by the `28 SAR` sharing / `140 SAR` room promo poster for `SAFEER SAKNI-2` [`id: 66`].)*

### 4.2 Top Live Makkah + Madinah Hotel Pairings (`21` Unique Pairs = `443` Rows)

| # | Makkah Hotel (`id`) | Madinah Hotel (`id`) | Rows | Gross Sharing Med | Net Sharing Med | Gross Quad Med | Gross Double Med |
| :-: | :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| 1 | `JADA KHALIL` (`53`) | `SAFEER SAKNI-2` (`66`) | 65 | 295,160 | 265,160 | 303,048 | 352,296 |
| 2 | `LULU TAWHEED` (`65`) | `SAFEER SAKNI-2` (`66`) | 65 | 304,872 | 274,872 | 319,464 | 383,304 |
| 3 | `MATHER AL JIWAR` (`52`) | `SHAZA ZAFRANI` (`59`) | 56 | 334,360 | 304,360 | 345,608 | 436,504 |
| 4 | `MAYSAN AL FIDDI` (`48`) | `SAFEER SAKNI-2` (`66`) | 45 | 282,544 | 252,544 | 289,004 | 328,220 |
| 5 | `MIRA SHAEB` (`51`) | `DIYAR AL AWS` (`58`) | 43 | 310,648 | 280,648 | 317,032 | 379,656 |
| 6 | `ZAD AL BAIT` (`50`) | `SAFEER SAKNI-2` (`66`) | 22 | 302,960 | 272,960 | 312,080 | 372,520 |
| 7 | `MAYSAN AL FIDDI` (`48`) | `RETAJ AL MADINA` (`54`) | 21 | 278,728 | 248,728 | 283,288 | 311,864 |
| 8 | `MUKARRAM HIJRA` (`63`) | `SAFEER SAKNI-2` (`66`) | 19 | 310,024 | 280,024 | 319,524 | 387,896 |
| 9 | `MIRA SHAEB` (`51`) | `SHAZA ZAFRANI` (`59`) | 17 | 316,120 | 286,120 | 323,720 | 393,640 |
| 10 | `FUNDAQ HARIS` (`49`) | `MAHAD MADINA-II` (`57`) | 16 | 307,608 | 277,608 | 318,552 | 383,160 |
| 11 | `MATHER AL JIWAR` (`52`) | `ABRAJ TAIBA SILVER` (`36`) | 16 | 358,552 | 328,552 | 368,396 | 485,900 |
| 12 | `ZAD AL BAIT` (`50`) | `MAHAD MADINA-II` (`57`) | 15 | 305,784 | 275,784 | 314,904 | 375,400 |
| 13 | `MUKARRAM HIJRA` (`63`) | `SHAZA ZAFRANI` (`59`) | 13 | 326,152 | 296,152 | 337,400 | 421,000 |
| 14–21 | *8 minor pairings (`50+40` [8], `49+40` [7], `51+57` [5], `49+66` [4], `63+40` [2], `63+57` [2], `63+58` [1], `49+58` [1])* | — | 30 | 297,190–320,468 | 267,190–290,468 | 307,868–332,058 | 370,280–414,480 |

---

## 5. Corporate Settlement Bank Accounts (`6` Active + `2` Dummy `XYZ` — Redacted)

Extracted from `GET /admin/bank_details?page=1` and `GET /admin/get/banks`:

| Row `id` | `bank_id` | Bank Name | Account Title | Account / IBAN | `status` | Address / Notes |
| :---: | :---: | :--- | :--- | :--- | :---: | :--- |
| `8` | `19` | `Al Baraka Bank (Pakistan) Limited (ABPL)` | `CASH IN HAND` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | `TRAVEL NETWORK AND TOURS, REENCY ROAD, CIVIL LINES` *(Catalyst ERP cash GL code; typo `REENCY` for Regency)* |
| `1` | `1` | `Habib Bank Limited (HBL)` | `TRAVEL NETWORK & TOURS` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | `images/banks/hbl.png` |
| `2` | `3` | `Bank Al-Falah Limited (BAFL)` | `TRAVEL NETWORK & TOURS` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | `images/banks/bank_alfalah.png` |
| `3` | `4` | `Meezan Bank Limited (MZB)` | `TRAVEL NETWORK & TOURS` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | `images/banks/mezan.png` |
| `4` | `9` | `Faysal Bank Limited (FBL)` | `TRAVEL NETWORK & TOURS` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | `images/banks/faysal_bank.png` |
| `5` | `6` | `United Bank Limited (UBL)` | `Travel Network & Tours` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | `images/banks/ubl.png` |
| `6` | `0` | *(empty)* | `XYZ` | `XYZ` / `XYZ` | `20` (Inactive) | Dummy test row leaked by `/admin/get/banks` |
| `7` | `0` | *(empty)* | `XYZ` | `XYZ` / `XYZ` | `20` (Inactive) | Dummy test row leaked by `/admin/get/banks` |

---

## 6. Official Support & Accounts Contacts (`9` Rows — `GET /admin/site_settings?type=contacts`)

| `id` | Section | Type | Verbatim `key` | Official Number |
| :---: | :--- | :--- | :--- | :--- |
| `8` | `direct` | `mobile` | `direct_mobile_+92 316 7279212` | `+92 316 7279212` |
| `12` | `direct` | `phone` | `direct_phone_041-2627101/2` | `041-2627101/2` *(Faisalabad `041` HQ landline)* |
| `13` | `inquiry` | `phone` | `inquiry_phone_041-26267104` | `041-26267104` *(Account inquiries desk)* |
| `14` | `direct` | `mobile` | `direct_mobile_+92 340 7756259` | `+92 340 7756259` |
| `15` | `direct` | `mobile` | `direct_mobile_+92 303 7339912` | `+92 303 7339912` |
| `16` | `direct` | `mobile` | `direct_mobile_+92 326 2670610` | `+92 326 2670610` |
| `18` | `direct` | `mobile` | `direct_mobile_+92 313 6664747` | `+92 313 6664747` |
| `19` | `direct` | `mobile` | `direct_mobile_+92 311 6667424` | `+92 311 6667424` |
| `20` | `direct` | `mobile` | `direct_mobile_+92 317 7007006` | `+92 317 7007006` |

---

## 7. Auto-Cancel Seat Hold Slabs & Login Promo Banners

### 7.1 Auto-Cancel Hold Policy Defaults (`auto-cancel-policy` `mod 350` in `bundles/app.js`)

| Policy Slab | `from_time` (Hours Before Dept) | `to_time` (Hours Before Dept) | `auto_cancel_time` (Minutes) | Operational Hold Window |
| :---: | :---: | :---: | :---: | :--- |
| **Slab 1 (Urgent)** | `0` h | `48` h | **`45` min** | 45-minute hold within 48 hours of flight |
| **Slab 2 (Near-Term)** | `49` h | `120` h | **`180` min** | 3-hour hold between 2 and 5 days before flight |
| **Slab 3 (Advance)** | `121` h | `0` *(unbounded)* | **`360` min** | 6-hour hold for flights >5 days out |
| **Slab 4 (Unconfigured)** | `1` | `0` | `0` | Empty placeholder slot in Vue state initializer |

### 7.2 Captured Login Popup Carousel Banners (`#galleryPopupSlider`)
1. **`/storage/gallery/1795703765.jpeg` (`451,175 B`)**: *"UMRAH PACKAGE — DISCOUNT PKR 30,000"* (confirms `commission = 30,000 PKR` across all `443` Umrah package variants).
2. **`/storage/gallery/1795703739.jpeg` (`410,724 B`)**: *"EXCLUSIVE AIRLINE DISCOUNTS (B2B Portal)"* for sister live GDS/NDC portal (`travelsnetwork.pk`): **Saudia `-5%`** (travel till 31 Dec), **PIA `-3%`**, **airblue / AirSial / flydubai / AirArabia `FACE VALUE`**.
3. **`/storage/gallery/1796985657.png` (`2,029,374 B`)**: **SAFEER SAKNI-2** (*ex Firdous-4*, `700m Opp Top Ten, Madinah`) — **`28 SAR` sharing / `140 SAR` room** (`19-DEC` to `27-DEC`).

---

## 8. Spatie RBAC Roles & Permissions Registry (`guard_name: "web"`)

### 8.1 Verified Agent Role (`role_id: 3`, `name: "Agent"`) — Live Serialized `:user` & `:can` Props

| Spatie `permission.id` | Permission Name | Granted to Agent | Description |
| :---: | :--- | :---: | :--- |
| `6` | `manage_bookings` | **Yes** | View own Ticket & Umrah booking lists and details |
| `7` | `create_bookings` | **Yes** | Access `/admin/new/booking`, `/admin/booking/groups`, `/admin/booking/create/*`, `/admin/booking/store` |
| `8` | `view_bank_detail` | **Yes** | Access `/admin/bank_details` & `/admin/get/banks` |
| `38` | `view_payment_request` | **Yes** | Access `/admin/payment/requests` |
| `39` | `create_payment_request` | **Yes** | Access `/admin/payment/request/create` & submit IBFT slips |
| `46` | `view_catalyst_accounts_ledger_report` | **Yes** | Access `/admin/catalyst/ledger/report/from` & `/report` |

### 8.2 Additional Admin/Staff Permissions Extracted Statically from `bundles/app.js` & `:can`
- **Bookings & Payments**: `view_followup_form`, `hold_bookings`, `partial_hold_bookings`, `confirm_bookings`, `cancel_bookings`, `refund_bookings`, `discount_in_bookings`, `book_on_behalf_of_other_user`, `allow_agent_to_update_pax_after_sold`, `edit_booking_payment`, `delete_booking_payment`, `edit_payment_request`, `delete_payment_request`, `update_followup_admin_info`.
- **Inventory, Banks & Admin Ops**: `create_groups`, `edit_groups`, `view_airlines`, `manage_airlines`, `create_bank_detail`, `edit_bank_detail`, `view_users`, `manage_users`, `view_user_requests`, `manage_user_requests`, `manage_packages`, `create_gallery`, `manage_gallery`, `manage_feedbacks`, `manage_settings`, `view_umrah_package`, `is_super_admin`.
