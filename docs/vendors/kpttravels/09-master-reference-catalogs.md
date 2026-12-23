# 09 — Master Reference Catalogs (Hotels, Transport, Suppliers, Banks & Corporate Metadata)

> **Source Integrity**: 100% verbatim offline extraction from `meta/kpt-hotel-rates-parsed.json`, `meta/detail-hidden-economics.json`, `meta/kpt-package2-parsed.json`, `captures/ajax/*`, `captures/auth/transport-rates.html`, `captures/auth/umrah-calculator.html`, `captures/auth/users-topup-payments.html`, and `captures/sister/kpttravels-root.html`.
> **Conversion Benchmark**: `df_roe = 75.00 PKR/SAR` across all KPT hotel, visa, and transport calculations.

---

## 1. Live Contracted Makkah Hotel Tariffs (24 Rows / 23 Unique `hotel_id`s)

Extracted from `/makkah-hotels-rates.php` and joined 1:1 with MySQL `hotel_id` values returned by `POST /ajax_index.php` (`city_id=57`). Prices are **SAR per night** (`Sharing` = per bed; `Double`–`Quint` = whole room; `0` = tier not offered).

| # | `hotel_id` | Hotel Name (Verbatim) | Stars | Distance (Raw) | Validity Window | Sharing | Double | Triple | Quad | Quint | Hygiene / Anomaly Flag |
| :-: | :-: | :--- | :-: | --: | :--- | --: | --: | --: | --: | --: | :--- |
| 1 | `86` | `HADAYA TOWER` | 4★ | **`8.00 Meters`** | `06 Dec 2026 – 11 Aug 2028` | 15 | 90 | 90 | 90 | 90 | **BUG (`KPT-BUG-05`)**: `8.00 Meters` (800m typo); `ajax_index` also exposes **`Hexa` (`825`)** |
| 2 | `115` | `WHITE LINE` | 3★ | `1200.00 Meters` | `01 Aug 2026 – 31 Jan 2029` | 15 | 75 | 75 | 75 | 75 | OK |
| 3 | `136` | `Saif Al majd` | 3★ | `600.00 Meters` | `12 Jun 2026 – 21 Jan 2027` | 32 | 160 | 160 | 160 | 160 | OK |
| 4 | `138` | `BADAR ALMASA` | 1★ | `600.00 Meters` | `11 Jun 2026 – 16 Jan 2027` | 50 | 220 | 220 | 220 | 220 | OK |
| 5 | `140` | `Land premiuam(ANAS)` | 2★ | `1000.00 Meters` | `01 Aug 2026 – 01 Aug 2027` | 22 | 110 | 110 | 110 | 110 | Spelling typo (`premiuam`); supplier tag `(ANAS)` |
| 6 | `142` | `qasar e saad(anas)` | 4★ | `1300.00 Meters` | `01 Aug 2026 – 01 Aug 2027` | 13 | 48 | 48 | 48 | 48 | Supplier tag `(anas)`; budget shuttle property |
| 7 | `144` | `jada khalil (anas)` | 3★ | `700.00 Meters` | `01 Oct 2026 – 01 Oct 2027` | 25 | 85 | 85 | 85 | 85 | SAER fuzzy overlap (`JADA KHALIL`) |
| 8 | `145` | `Diyar Matar(SEI)` | 3★ | `900.00 Meters` | `01 Oct 2026 – 01 Oct 2027` | 18 | 75 | 75 | 75 | 75 | Supplier tag `(SEI)` |
| 9 | `147` | `VOCCO(UNI WORLD)` | 1★ | `800.00 Meters` | `26 Jun 2026 – 30 Jan 2027` | **0** | 185 | 185 | 185 | **0** | 1★ tag contradicts Voco 5★ brand; Sharing/Quint `0` |
| 10 | `148` | `Number one hotel` | 2★ | `1100.00 Meters` | `01 Jul 2026 – 03 Jan 2027` | 17 | 85 | 85 | 85 | 85 | SAER fuzzy overlap (`HOTEL NUMBER ONE 3`) |
| 11 | `149` | `NAJMA KHALEEJ` (Row A) | 2★ | `700.00 Meters` | `02 Jul 2026 – 02 Jul 2027` | **0** | **0** | **0** | **0** | 175 | **Duplicate split row**: Quint-only tariff |
| 12 | `149` | `NAJMA KHALEEJ` (Row B) | 2★ | `700.00 Meters` | `02 Jul 2026 – 03 Feb 2027` | 35 | 175 | 175 | 175 | **0** | **Duplicate split row**: Sharing–Quad tariff |
| 13 | `150` | `kiswa tower` | 2★ | `1300.00 Meters` | `27 Jul 2026 – 21 Oct 2027` | **0** | 90 | 90 | 90 | 90 | Sharing `0` |
| 14 | `151` | `Multaqa AL ibadat` | 2★ | `1200.00 Meters` | `06 Jul 2026 – 07 Jan 2027` | 30 | 115 | 115 | 115 | 115 | OK |
| 15 | `154` | `QILLA AJAYAD` | 2★ | `1200.00 Meters` | `17 Jul 2026 – 20 Jan 2027` | 17 | 80 | 80 | 80 | 80 | Spelling variant (`QILA AJYAD`) |
| 16 | `156` | `Arkan Al Hayat` | 4★ | `800.00 Meters` | `01 Aug 2026 – 08 Jan 2027` | 15 | 75 | 75 | 75 | 75 | OK |
| 17 | `157` | `LOLO ALSHARQ` | 1★ | `800.00 Meters` | `01 Aug 2026 – 01 Aug 2027` | 7 | 35 | 35 | 35 | 35 | Lowest SAR tariff in catalog (`525 PKR/bed`) |
| 18 | `158` | `NAKHBA FARIS` | 3★ | `800.00 Meters` | `01 Aug 2026 – 01 Aug 2027` | 12 | 60 | 60 | 60 | 60 | Leading spaces in `ajax_index` (`"     NAKHBA FARIS"`) |
| 19 | `162` | `JUD AL MARJAN` | 3★ | `700.00 Meters` | `01 Aug 2026 – 01 Aug 2027` | **0** | 100 | 100 | 100 | 100 | SAER fuzzy overlap; Sharing `0` |
| 20 | `164` | **`MAKKAH CASH HOTEL OUT SOURCE`** | 4★ | `1200.00 Meters` | `01 May 2026 – 07 Dec 2027` | 12 | 55 | 55 | 55 | 55 | **JUNK / SYNTHETIC**: Internal cash placeholder — **exclude from public catalog** |
| 21 | `165` | `TARA AL JOHARA` | 5★ | `900.00 Meters` | `01 Aug 2026 – 17 Mar 2028` | 23 | 115 | 115 | 115 | 115 | OK |
| 22 | `167` | `LOLO TOHEED` | 2★ | `900.00 Meters` | `01 Sep 2026 – 22 Apr 2027` | 18 | 90 | 90 | 90 | 90 | OK |
| 23 | `168` | `OLYAN AL HARAM` | 4★ | `300.00 Meters` | `01 Nov 2026 – 01 Nov 2027` | **0** | 435 | 435 | 435 | **0** | Closest Makkah hotel (`300m`); Sharing/Quint `0` |
| 24 | `171` | **`KPT SPECIAL`** | 2★ | `600.00 Meters` | `01 Nov 2026 – 01 Nov 2027` | 60 | 60 | 60 | 60 | 60 | **SYNTHETIC**: Flat `60 SAR` across all tiers (Sharing = Whole Room!) |

### Hidden Calculator Room-Type Discovery (`POST /ajax_index.php`, `hotel_id=86`)
Querying `hotel_id=86` (`HADAYA TOWER`) with `test=for rooms&type=private` returned **`5` room types** (including **`Hexa`**, which is absent from the HTML tariff table columns):
- `451` = `Double` · `452` = `Triple` · `453` = `Quad` · `454` = `Quint` · **`825` = `Hexa`**

---

## 2. Live Contracted Madinah Hotel Tariffs (13 Rows / 13 Unique `hotel_id`s)

Extracted from `/madina-hotels-rates.php` and joined 1:1 with `POST /ajax_index.php` (`city_id=58`). All values in **SAR/night**.

| # | `hotel_id` | Hotel Name (Verbatim) | Stars | Distance (Raw) | Validity Window | Sharing | Double | Triple | Quad | Quint | Hygiene / Anomaly Flag |
| :-: | :-: | :--- | :-: | --: | :--- | --: | --: | --: | --: | --: | :--- |
| 1 | `67` | `MAHAD AL MADINAH` | 1★ | `750.00 Meters` | `01 Aug 2026 – 01 Aug 2027` | 28 | 140 | 140 | 140 | 140 | OK |
| 2 | `139` | `RUA TAIBA` | 4★ | `600.00 Meters` | `12 Jun 2026 – 16 Jan 2027` | 40 | 180 | 180 | 180 | 180 | OK |
| 3 | `141` | `Elaf Quba` | 5★ | `500.00 Meters` | `01 Jun 2026 – 17 Sep 2027` | 41 | 205 | 205 | 205 | 205 | Core Madinah hotel in `package2` (`50%` of combos) |
| 4 | `146` | `REHAB AL MADAIN(AFG)` | 3★ | `800.00 Meters` | `12 Oct 2026 – 09 Aug 2028` | 25 | 120 | 120 | 120 | 120 | Supplier tag `(AFG)`; core `package2` hotel |
| 5 | `152` | `ALIA DAOUDIA HOTEL2` | 2★ | `900.00 Meters` | `10 Jul 2026 – 27 Jan 2027` | 15 | 75 | 75 | 75 | 75 | Lowest Madinah SAR tariff |
| 6 | `155` | `Zahra TAIBA3` | 2★ | `500.00 Meters` | `01 Aug 2026 – 01 Jan 2027` | 50 | 200 | 210 | 215 | **0** | **Only tiered room pricing** (`200/210/215 SAR`); Quint `0` |
| 7 | `160` | `NUJUM AL MADINA` | 3★ | `700.00 Meters` | `01 Aug 2026 – 01 Aug 2027` | **0** | 180 | 180 | 180 | 180 | Leading spaces in `ajax_index`; Sharing `0` |
| 8 | `161` | `DIYAR AL SAFA` | 2★ | `600.00 Meters` | `01 Aug 2026 – 01 Aug 2027` | **0** | 110 | 110 | 110 | 110 | Leading spaces in `ajax_index`; Sharing `0` |
| 9 | `163` | `MARJAN GOLDEN INT` | 4★ | `600.00 Meters` | `01 Aug 2026 – 01 Aug 2027` | **0** | 240 | 240 | 240 | 240 | Leading spaces in `ajax_index`; Sharing `0` |
| 10 | `166` | `SAFA TOWER` | 1★ | `800.00 Meters` | `01 Aug 2026 – 01 Aug 2027` | **0** | 110 | 110 | 110 | 110 | Sharing `0` |
| 11 | `169` | `SAFWAT UL MADINAH` | 4★ | `400.00 Meters` | `01 Nov 2026 – 01 Nov 2027` | **0** | 592 | 592 | 592 | **0** | Highest SAR tariff (`44,400 PKR/room/night`); closest (`400m`) |
| 12 | `170` | `RAGHAT 8` | 3★ | `800.00 Meters` | `01 Nov 2026 – 01 Nov 2027` | 20 | 100 | 100 | 100 | 100 | Trailing space in `ajax_index` |
| 13 | `172` | **`KPT SPECIAL`** | 3★ | `600.00 Meters` | `01 Nov 2026 – 01 Nov 2027` | 16 | 80 | 80 | 80 | 80 | **SYNTHETIC**: Internal placeholder row |

---

## 3. Full Filter Dropdown Rosters (91 Makkah + 80 Madinah Verbatim Entries)

### 3.1 Makkah Dropdown Roster (`91` Entries — `/makkah-hotels-rates.php`)
**Flagged Junk / Non-Hotel / Misplaced Entries (`10` entries)**: `#11 TEST HOTEL NAME` (**QA junk**), `#14 Makkah  Hotel on Cash`, `#35 MAKKAH ZIARAT` (**non-hotel service**), `#36 MAKKAH ON CASH`, `#39 KINAN MADINAH` (**Madinah hotel misplaced in Makkah!**), `#43 apna hotel` (**placeholder**), `#48 MAKKAH HOTEL ON CASH`, `#50 TRANSPORT` (**non-hotel service**), `#87 MAKKAH CASH HOTEL OUT SOURCE`, `#91 KPT SPECIAL`.

1. `QASAR E SAAD / SHUTLE SERVICE SIMILAR` · 2. `LAND PREMIUM / SIMILAR` · 3. `LULU TOHEED / SIMILAR` · 4. `DAR E JAMEEL / JOOD AL TAJ / SIMILAR` · 5. `SAIF AL MAJD / SIMILAR` · 6. `TARA KHALIL` · 7. `MANAZAL AL FAWZ/Similar Masjid Bilal side` · 8. `LAND PREMIUM` · 9. `DAR E JAMEEL` · 10. `SAIF AL MAJID` · 11. **`TEST HOTEL NAME`** *(JUNK)* · 12. `FNDAQ MIYAAR MESAR` · 13. `AL ZAER AL KHALIL` · 14. **`Makkah  Hotel on Cash`** *(CASH)* · 15. `Atizaz Makkah hotel` · 16. `HIDAYA TOWER` · 17. `MAYAR MAISAR` · 18. `FUNDAQ BILAL` · 19. `TURKI AL SHARIF 2` · 20. `JADA AL KHALIL` · 21. `LAND PREMIUM  3*` · 22. `TURKI AL SHARIF 1` · 23. `SAILF AL MAJAD 3*` · 24. `MATHER AL JAWAR` · 25. `DAR JAMEEL 1*` · 26. `JOHRA AL  MAJAD` · 27. `MIAD AL MAJAD` · 28. `DAIRY AL MAJD` · 29. `AL MAJD AL ZAHABI` · 30. `VOCO MAKKAH 5*` · 31. `DIYAR MATAR  1*` · 32. `JADA AL KHALIL 3*` · 33. `DIYAR MAJAD 3*` · 34. `NAWARAT SHAMS` · 35. **`MAKKAH ZIARAT`** *(NON-HOTEL)* · 36. **`MAKKAH ON CASH`** *(CASH)* · 37. `AL JUHANI AJYAD` · 38. `MAKAREM AL HIUJRA HOTEL / OLD BURJ ABBAS` · 39. **`KINAN MADINAH`** *(WRONG CITY)* · 40. `EMAAR ANDULUSIA` · 41. `MAJD SEHBI` · 42. **`HADAYA TOWER`** *(8.00m typo)* · 43. **`apna hotel`** *(PLACEHOLDER)* · 44. `AREEJ AL WAFA` · 45. `FUNDAQ BILAL SHUTTLE SERVICE` · 46. `EMAAR ANDALUSIA` · 47. `Fajar Al Badi 4` · 48. **`MAKKAH HOTEL ON CASH`** *(CASH)* · 49. `QASAR E SAAD` · 50. **`TRANSPORT`** *(NON-HOTEL)* · 51. `NUQABA FINE` · 52. `DIYAR E MATHER` · 53. `Miyad Al Majid` · 54. `MAIEN TAIBA` · 55. `TARA AL JOHRA` · 56. `WHITE LINE` · 57. `JOHRA MIYASER` · 58. `WADDAM 6` · 59. `QILA AJYAD` · 60. `NOUR AL MASHIR` · 61. `DIYAR MATHER ( R-Z )` · 62. `SAMA AL BAIT(ARD )` · 63. `LAND PRIMUM( ARD )` · 64. `DAIRY MAJID` · 65. `TARA AL JOHRA KPT` · 66. `WHITE LINE KPT` · 67. `HADAYA KUBRA` · 68. `JADA KHALIL` · 69. `Saif Al majd` · 70. `BADAR ALMASA` · 71. `Land premiuam(ANAS)` · 72. `qasar e saad(anas)` · 73. `TARA AL JAWARA (SEI)` · 74. `jada khalil (anas)` · 75. `Diyar Matar(SEI)` · 76. `VOCCO(UNI WORLD)` · 77. `Number one hotel` · 78. `NAJMA KHALEEJ` · 79. `kiswa tower` · 80. `Multaqa AL ibadat` · 81. `QILLA AJAYAD` · 82. `Arkan Al Hayat` · 83. `LOLO ALSHARQ` · 84. `NAKHBA FARIS` · 85. `DIYAR AL SAFA` · 86. `JUD AL MARJAN` · 87. **`MAKKAH CASH HOTEL OUT SOURCE`** *(CASH)* · 88. `TARA AL JOHARA` · 89. `LOLO TOHEED` · 90. `OLYAN AL HARAM` · 91. **`KPT SPECIAL`** *(SYNTHETIC)*.

### 3.2 Madinah Dropdown Roster (`80` Entries — `/madina-hotels-rates.php`)
**Flagged Junk / Non-Hotel / Typo Entries (`7` entries)**: `#7 FUBDAQ AL NASEEM AL SHARIA` (**typo** for `#10 FUNDAQ`), `#8 MARKAZIA` (**zone name, not hotel**), `#12 MADINA HOTELS ON CASH`, `#16 Madina Hotel on Cash`, `#34 MADINAH ZIARAT` (**non-hotel service**), `#37 MADINAH ON CASH`, `#80 KPT SPECIAL`.

1. `AMJAAD E GHARRAH / AMJAAD SALAM` · 2. `Amal Saadha / Similar` · 3. `PC MADINAH / SIMILAR` · 4. `SHAROOK AL MADAYN / SIMILAR` · 5. `AMJAD AL SALEEM / SIMILAR` · 6. `MANAZAL AL FAWZ/Similar Masjid Bilal side` · 7. **`FUBDAQ AL NASEEM AL SHARIA`** *(TYPO)* · 8. **`MARKAZIA`** *(ZONE)* · 9. `MANAZAL AL FOOZ / SIMILAR` · 10. `FUNDAQ AL NASEEM AL SHARIA` · 11. `AMAL SAADAH HOTEL` · 12. **`MADINA HOTELS ON CASH`** *(CASH)* · 13. `SHAZA AL HIJRAH` · 14. `MATHER AL TAIBA 2` · 15. `ANWAR AL AWALI` · 16. **`Madina Hotel on Cash`** *(CASH)* · 17. `RUH KHAIR` · 18. `NAJOOM AL TAYEBAH` · 19. `DAR HARMAIN` · 20. `MANAZIL AL FOWZ 2` · 21. `SAMA QUBA` · 22. `DAR ABU BADAR` · 23. `SHAZA MUNAWARAH` · 24. `QASER E NOF` · 25. `ANSAR PLUS` · 26. `SHAZA BARKA / SHAZA ARMAN` · 27. `MATHAR TAIBAH 2` · 28. `ARJWAN MADINAH` · 29. `WARDA SULTANA / SIMILAR` · 30. `ROU TAIBA` · 31. `ROSE WARD` · 32. `RUA AL KHAIR / AMJAD AL SALEEM` · 33. `MAHAD AL MADINAH` · 34. **`MADINAH ZIARAT`** *(NON-HOTEL)* · 35. `ROU TAIBA / MARKAZIA` · 36. `MANAZIL WIDYAR AL MADINAH` · 37. **`MADINAH ON CASH`** *(CASH)* · 38. `FUNDAQ FURSAN / WASSAM 1 / SHUTTLE` · 39. `KINAN MADINAH` · 40. `RAGED MADINAH 7` · 41. `WASAM 1 AWALI / AFSAR PLAZA` · 42. `FUNDAQ FURSAN  / SHUTTLE` · 43. `WASSAM AL MISK / SHUTTLE SERVICE / MADINAH` · 44. `WASSAM INT / SIMILAR` · 45. `TAJ AL MADINAH` · 46. `SHAZA HIJRA` · 47. `SHAZA MUNAWRA` · 48. `SHAZA BARKA` · 49. `SHAZA ZAFRANI` · 50. `MIRAMAR` · 51. `SAMA AL MASI` · 52. `NAJAL ABDUL HAMEED` · 53. `NAZAL ABDUL HAMEED` · 54. `DIYAFA MUKHTARA` · 55. `NUSK AL EMAAN` · 56. `RAGAD AL MADINAH 8` · 57. `BURJ MAWADDAH` · 58. `MAIEN TAIBA` · 59. `AL EAIRY 9` · 60. `LUJIN GOLDEN` · 61. `SAEEDA UBAIDA` · 62. `Rehab Al Madaen` · 63. `REHAB AL MADAN KPT` · 64. `LUJIN GOLDEN KPT` · 65. `REHAB UL MADIAN` · 66. `ROU KHAIR SEI` · 67. `RUA AL KHAIR` · 68. `RUA TAIBA` · 69. `Elaf Quba` · 70. `REHAB AL MADAIN(AFG)` · 71. `ALIA DAOUDIA HOTEL2` · 72. `ARJWAN AL MADINAH` · 73. `Zahra TAIBA3` · 74. `NUJUM AL MADINA` · 75. `DIYAR AL SAFA` · 76. `MARJAN GOLDEN INT` · 77. `SAFA TOWER` · 78. `SAFWAT UL MADINAH` · 79. `RAGHAT 8` · 80. **`KPT SPECIAL`** *(SYNTHETIC)*.

---

## 4. Live Ground Transport Tariffs & Buy/Sell Leak (6 Routes / 5 Vehicle IDs)

Extracted from `/transport-rates.php`, `/umrah_calculator.php`, `POST /transport.php`, and `POST /trate.php`:

| `vehicle_id` | Vehicle Label (Verbatim) | Route Label (Verbatim) | Wholesale Buy (`trate.php` `rate`) | B2B Sell (`selling_rate`) | Margin (SAR) | Sell in PKR (`@75`) | Notes |
| :-: | :--- | :--- | --: | --: | --: | --: | :--- |
| `1` | `Staria` | `"  JED-MAK"` *(2 leading spaces!)* | **`300.00 SAR`** | **`340 SAR`** | `+40 SAR` | `25,500 PKR` | Live verified via `trate.php` |
| `1` | `Staria` | `"MED(A)-MED(H)"` | *(Not probed)* | **`260 SAR`** | — | `19,500 PKR` | Medinah Airport -> Hotel |
| `2` | `SHARING BUS` | *(0 routes)* | — | — | — | — | Live verified empty via `transport.php` |
| `3` | `Car` | `"Jed-Mak"` | *(Not probed)* | **`290 SAR`** | — | `21,750 PKR` | Sedan transfer |
| `3` | `Car` | `"MED(A)-MED(H)"` | *(Not probed)* | **`200 SAR`** | — | `15,000 PKR` | Sedan transfer |
| `4` | `NUKABA FINE JED MAK ` | *(0 routes)* | — | — | — | — | Empty heading on `transport-rates.php` |
| `5` | `ECONOMY BY BUSS ` | `"JED TO MAK "` *(trailing space!)* | **`360.00 SAR`** | **`380 SAR`** | `+20 SAR` | `28,500 PKR` | Live verified via `trate.php` |
| `5` | `ECONOMY BY BUSS ` | `"MAK TO JED"` | *(Not probed)* | **`920 SAR`** | — | `69,000 PKR` | Extreme `2.42×` asymmetric return pricing |

---

## 5. Umrah Visa Tariff Schedule (Calculator + Bundled Package)

| Source | `visa_type` Code / Label | Adult Buy (SAR) | Adult Sell (SAR) | Adult Sell (PKR `@75`) | Child / Infant Buy -> Sell (SAR) | Margin (SAR) |
| :--- | :--- | --: | --: | --: | :--- | --: |
| `confirm-*.php` | `transport` (`JED-MAK-MED-MAK-JED` / `MED-MAK-MED`) | `530` (`39,750 PKR`) | **`550`** | **`41,250`** | Infant: `460 -> 480 SAR` (`34,500 -> 36,000 PKR`) | `+20 SAR` |
| `umrah_calculator.php` | `1,UMRAH VISA WITH ACOMMODATION` | `680` | **`850`** | **`63,750`** | Child: `680 -> 850 SAR` | `+170 SAR` |
| `umrah_calculator.php` | `2,ONLY VISA (Without Transport)` | `520` | **`585`** | **`43,875`** | Child: `520 -> 530 SAR` | `+65 / +10 SAR` |
| `umrah_calculator.php` | `3,3 MONTH VISA ` | `520` | **`600`** | **`45,000`** | Child: `520 -> 550 SAR` | `+80 / +30 SAR` |

---

## 6. Direct Airline Supplier Accounts (`supplier_acc_id`)

| `supplier_acc_id` | `supplier_acc_name` (Verbatim) | Airline | Active `package2` Cards | Wholesale Adult Buy (`group_price`) | Ticket-Only Sell (`adult_price`) | Internal Pkg Sell (`s_price`) |
| :---: | :--- | :--- | --: | --: | --: | --: |
| **`1081`** | `SAUDI AIRLINE` | Saudia (`SV`) | 23 | `PKR 177,000` (sample `890`) | `PKR 182,000–190,000` | `PKR 212,000` (`+35k` over buy) |
| **`2461`** | `PIA PSA  ADVANCE EMD 2025` | PIA (`PK`) | 18 | `PKR 172,000` (sample `916`) | `PKR 175,000` (flat) | `PKR 202,000` (`+30k` over buy) |
| **`1055`** | `R/A AIR BLUE (GROUPS)` | Airblue (`PA`) | 25 | `PKR 157,000` (sample `933`) | `PKR 162,000–164,000` | `PKR 192,000` (`+35k` over buy) |
| **`1254`** | `Test 1` | Internal Land / Visa | 66 | Hotel/Visa placeholder ledger | — | — |

---

## 7. Corporate Bank Accounts (`4` Active Banks — `/users/pay_payments.php`)

| `bank_id` | Bank Name | Account Number | Account Title (Verbatim) | IBAN |
| :---: | :--- | :--- | :--- | :--- |
| **`1`** | **Habib Bank Limited (`HBL`)** | `5012-7000629155` | `Kahror Pacca Travels` | `PK80HABB0050127000629155` |
| **`4`** | **Meezan Bank Limited (`MBL`)** | `0321-0105923159` | `Kahror Pacca Travels` | `PK42MEZN0003210105923159` |
| **`5`** | **United Bank Limited (`UBL`)** | `0259-301641258` | `Kahror Pacca Travels` | `PK94UNIL0109000301641258` |
| **`6`** | **Bank Alfalah Limited (`BAF`)** | `0466-1008750564` | `Kahror Pacca Travels HAJJ & UMRAH` | `PK74ALFH0466001008750564` |

*(DB keys `2` and `3` are absent — indicating two retired historical corporate accounts.)*

---

## 8. Carrier Baggage, Meal & Flight Schedule Rules (`66` Active Blocks)

| Carrier | Flight Pairs | Sector | Blocks | Standard Schedule (Local) | Baggage Allowance | In-Flight Meal | Schedule/Data Quirks |
| :--- | :--- | :--- | --: | :--- | :--- | :-: | :--- |
| **Saudia (`SV`)** | `SV801` / `SV800` | `MUX-JED-MUX` | **23** | Out `16:35–19:55` (`1` card `14:35–19:55`); Ret `08:35–14:55` | **`23+23+7 KG`** (`21` cards); **`23+7 KG` outbound** + `23+23+7 KG` return (`2` cards) | Yes | `1` card uses space `"SV 801"` instead of `"SV801"` |
| **PIA (`PK`)** | `PK715` / `PK716` | `MUX-MED-MUX` | **18** | Out `17:45–21:15`; Ret `09:45–16:00` (`4`) or `09:55–16:10` (`14`) | **`30+7 KG`** (`18/18` cards) | Yes | `package_id=953` (`2027-02-01`) corrupts return to `MED-MED` (`MUX-MED-MED`) |
| **Airblue (`PA`)** | `PA-870`/`872` & `PA-871`/`873` | `MUX-JED-MUX` | **25** | Out `22:00–01:45` to `22:45–02:30` (+1d); Ret `03:10–10:10` to `03:45–10:45` | **`20 KG`** (`25/25` cards) | Yes | `2` AM/PM typos: `10:45 AM–02:30 AM` (`1` card) and `10:00 PM–02:05 PM` (`1` card) |
| **AirSial (`PF`)** *(Corrupted)* | `PF746` *(labeled `AIR ARABIA`)* | `LHE-SHJ` (OW) | **1** (`AG-915`) | Desktop `13:54–16:54` vs Mobile `1300–1600` | **`-KG Baggage`** (null) | Unspecified | **QUARANTINE (`KPT-BUG-02`)** |

---

## 9. Sister Public Website Corporate Metadata (`https://kpttravels.com/`)

| Attribute | Verbatim Extracted Value |
| :--- | :--- |
| **Legal Entity** | `Kahror Pacca Travels Pvt Ltd` (`KPT Travels`) |
| **Head Office Address** | `Office # 1, Mezzanine Floor, Ghousia Plaza, China Chowk, Jinnah Avenue, Blue Area, Islamabad – 46000` *(B2B portal footer lists `Office # 2 Mezzanine Floor, Ghousia Plaza...`)* |
| **Main 24/7 UAN** | `+92 304 111 1326` |
| **Support & WhatsApp Lines** | Support Line 1: `+92 301 883 1111` · Support Line 2 / Primary WhatsApp: `+92 324 882 1111` (`wa.me/923248821111`) · Support Line 3: `+92 320 245 1111` · B2B Contact Page Phone: `+92 300 4823242` |
| **Corporate Emails** | `support@kpttravels.com`, `info@b2b-kpttravels.com` |
| **Published Team Structure (`20` Staff)** | `Sales` (7), `Accounts` (5), `Ticketing` (4), `Voucher` (3), `Visa` (1) |
| **Claimed Scale** | `15+` Years Combined Experience · `30K+` Travellers Served · `50+` Countries · `24+` Airlines · `5` Core Services |
| **Social Channels** | Facebook `facebook.com/kahrorpaccatravels` · Instagram `instagram.com/kahrorpaccatravels/` · YouTube `youtube.com/@kahrorpaccatravel` *(TikTok & LinkedIn link to generic domain roots)* |
| **Web Developer / Hosting** | `kpttravels.com`: Single-file static SPA by **Relyma Solutions** (`relymasolutions.com`); `b2b-kpttravels.com`: **Journey Online** (`+92 310 0007901`) on Hostinger `hws` |
| **Direct B2B Funnel Links** | `https://b2b-kpttravels.com/package2/index.php` · `https://b2b-kpttravels.com/agent-registration-new.php` |
