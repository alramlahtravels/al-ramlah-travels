# 09 — Master Reference Catalogs (Corporate Banks, Sabre Airlines & Airports, Suppliers, Registration Cities & Metadata)

> **Source Integrity**: 100% verbatim offline extraction from `banks-sanitized.json`, `master-airlines-flights.json` (`169` airlines), `master-airports-flights.json` (`20` featured airports), `39-flights-ajax-calendar-LHE-JED.json` (`31` Jan 2027 fares), `umrah-group-tickets-43-clean.json`, `raw/14-newusers-pay-payments.html`, `raw/16-newusers-credit-history.html`, `raw/28-agent-registration.html`, and `summary.json`.
> **Redaction Compliance**: All bank account numbers, IBANs, live airline PNRs, ledger `acc_id` values, and personal mobile numbers are strictly replaced with `<REDACTED>`.

---

## 1. Corporate Bank Accounts (`24` Accounts — `/newusers/bank-details.php` & `/newusers/pay_payments.php`)

Matched 1:1 between the `24` bank detail cards and `<select name="bank">` database IDs `1..24`. Summary: **`15×` `ARBAB CHAUDHRY TRAVEL`**, **`7×` `AL-SABOOR TRAVELS (PVT) LTD`**, **`1×` `Misc. Office Bank Account | Cash`**, and **`1×` `Demo Bank | Mr Demo`** (live QA test row — `SEC-07`).

| `bank_id` | Bank Label (Verbatim) | Account Title (Verbatim) | Account No. | IBAN | Branch Address (Verbatim) | Entity Group |
| :-: | :--- | :--- | :---: | :---: | :--- | :--- |
| `1` | `ALLIED BANK` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Chenab Block Allama Iqbal Town Lahore` | Arbab Chaudhry |
| `2` | `MCB BANK` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Moon Market Allama Iqbal Town Lahore` | Arbab Chaudhry |
| `3` | `HBL BANK` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Scheme Moor Multan Road Lahore` | Arbab Chaudhry |
| `4` | `BANK ALFALAH` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Sabzazar Multan Road Lahore` | Arbab Chaudhry |
| `5` | `SUMMIT BANK` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Kashmir Block Allama Iqbal Town Lahore` | Arbab Chaudhry |
| `6` | `MEEZAN BANK` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Allama Iqbal Town Lahore` | Arbab Chaudhry |
| `7` | `UBL BANK` | `ARBAB CHAUDHRY Travels` | `<REDACTED>` | `<REDACTED>` | `1-Huma Block Allama Iqbal Town Lahore` | Arbab Chaudhry |
| `8` | `BANK AL HABIB LTD.` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Allama Iqbal Town Lahore` | Arbab Chaudhry |
| `9` | `FAYSAL BANK` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Zeenat Block Allama Iqbal Town Lahore` | Arbab Chaudhry |
| `10` | `SONERI BANK` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Allama Iqbal Town Lahore` | Arbab Chaudhry |
| `11` | `Misc. Office Bank Account` | `Cash` | `<REDACTED>` | `<REDACTED>` | `Abdullah Chaudhry Centre, 4-Industrial Block, Main Blvd Allama Iqbal Town, Lahore, 54000` | Office Cash |
| `12` | `Meezan Bank Qartaba Chowk` | `Arbab Chaudhry Travel` | `<REDACTED>` | `<REDACTED>` | `Qartaba Chowk Branch` | Arbab Chaudhry |
| `13` | `ABL-SABOOR-0068` | `AL-SABOOR TRAVELS (PVT) LTD` | `<REDACTED>` | `<REDACTED>` | `Chenab Block Allama Iqbal Town Lahore` | Al-Saboor |
| `14` | `UBL-Arbab` | `AL-SABOOR TRAVELS` | `<REDACTED>` | `<REDACTED>` | `4-Huma Block Allama Iqbal Town Lahore` | Al-Saboor |
| `15` | `MCB-SABOOR` | `AL-SABOOR TRAVELS (PVT) LTD` | `<REDACTED>` | `<REDACTED>` | `11-Satluj Block, Moon Market, Allama Iqbal Town, Lahore` | Al-Saboor |
| **`16`** | **`Demo Bank`** | **`Mr Demo`** | `<REDACTED>` | `<REDACTED>` | `Allama Iqbal Town Lahore` | **QA TEST ROW (`SEC-07`)** |
| `17` | `Askari Bank` | `Arbab Chaudhry Travel` | `<REDACTED>` | `<REDACTED>` | `Allama Iqbal Town Lahore` | Arbab Chaudhry |
| `18` | `HBL` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Moon Market Allama Iqbal Town Lahore` | Arbab Chaudhry |
| `19` | `MEEZAN BANK SCHEME MOOR` | `Arbab Chaudhry Travel` | `<REDACTED>` | `<REDACTED>` | `SCHEME MOOR INDUSTRIAL BLOCK AIT` | Arbab Chaudhry |
| `20` | `STANDARD CHARTERED` | `AL SABOOR TRAVELS ( PVT ) LTD` | `<REDACTED>` | `<REDACTED>` | `Lahore` | Al-Saboor |
| `21` | `STANDARD CHARTERED ( ARBAB )` | `ARBAB CHAUDHRY TRAVEL` | `<REDACTED>` | `<REDACTED>` | `Lahore` | Arbab Chaudhry |
| `22` | `ALfalah` | `AL SABOOR TRAVELS (PVT) LTD` | `<REDACTED>` | `<REDACTED>` | `SABZAZAR MULTAN RD.LHE (BR 0290)` | Al-Saboor |
| `23` | `ABL-SABOOR-0688` | `AL SABOOR TRAVELS ( PVT ) LTD` | `<REDACTED>` | `<REDACTED>` | `Chenab Block Allama Iqbal Town LHE` | Al-Saboor |
| `24` | `UBL` | `AL SABOOR TRAVELS PVT LTD` | `<REDACTED>` | `<REDACTED>` | `HUMA BLOCK AIT LHE BR CODE2130` | Al-Saboor |

---

## 2. Embedded Sabre GDS Featured Airports (`20` Entries — `/flights/index.php`)

Embedded as the default instant-pick airport catalog inside `/flights/index.php` (`6` Pakistan gateways, `4` Saudi Arabia, `3` UAE, `3` Gulf, `4` International); backed by live `GET /flights/ajax_airlines.php?term=<query>` for global IATA search.

| # | IATA | Airport Name (Verbatim) | City | Country | ISO-2 |
| :-: | :-: | :--- | :--- | :--- | :-: |
| 1 | `KHI` | `Jinnah International Airport` | Karachi | Pakistan | `pk` |
| 2 | `LHE` | `Allama Iqbal International Airport` | Lahore | Pakistan | `pk` |
| 3 | `ISB` | `Islamabad International Airport` | Islamabad | Pakistan | `pk` |
| 4 | `PEW` | `Bacha Khan International Airport` | Peshawar | Pakistan | `pk` |
| 5 | `MUX` | `Multan International Airport` | Multan | Pakistan | `pk` |
| 6 | `SKT` | `Sialkot International Airport` | Sialkot | Pakistan | `pk` |
| 7 | `JED` | `King Abdulaziz International Airport` | Jeddah | Saudi Arabia | `sa` |
| 8 | `MED` | `Prince Mohammad Bin Abdulaziz Airport` | Madinah | Saudi Arabia | `sa` |
| 9 | `RUH` | `King Khalid International Airport` | Riyadh | Saudi Arabia | `sa` |
| 10 | `DMM` | `King Fahd International Airport` | Dammam | Saudi Arabia | `sa` |
| 11 | `DXB` | `Dubai International Airport` | Dubai | United Arab Emirates | `ae` |
| 12 | `SHJ` | `Sharjah International Airport` | Sharjah | United Arab Emirates | `ae` |
| 13 | `AUH` | `Zayed International Airport` | Abu Dhabi | United Arab Emirates | `ae` |
| 14 | `DOH` | `Hamad International Airport` | Doha | Qatar | `qa` |
| 15 | `MCT` | `Muscat International Airport` | Muscat | Oman | `om` |
| 16 | `KWI` | `Kuwait International Airport` | Kuwait City | Kuwait | `kw` |
| 17 | `LHR` | `London Heathrow Airport` | London | United Kingdom | `gb` |
| 18 | `IST` | `Istanbul Airport` | Istanbul | Turkey | `tr` |
| 19 | `GYD` | `Heydar Aliyev International Airport` | Baku | Azerbaijan | `az` |
| 20 | `KUL` | `Kuala Lumpur International Airport` | Kuala Lumpur | Malaysia | `my` |

---

## 3. Embedded Sabre GDS Master Airline Directory (`169` Airlines — `/flights/index.php`)

Verbatim extraction from `master-airlines-flights.json`. **Notable Data Quirks**:
- **`QR`**: Misspelled `"Qatar Ailine"` (propagates verbatim into `ajax_sabre_search.php` cards!).
- **`AIR SIAL` & `PF`**: Duplicate entry — non-IATA 8-char code `"AIR SIAL"` (#27) coexists with valid `"PF"` (`AirSial`, #35).
- **`NL` (`Shaheen Air`)** & **`UK` (`Vistara`)**: Defunct/merged carriers retained in master table.

### 3.1 Priority Pakistan, KSA, Gulf & Core Long-Haul Carriers (`#1`–`#50`)
`1. EK` (Emirates) · `2. PK` (PIA) · `3. AA` (AMERICAN AIRLINES INC.) · `4. QR` (**Qatar Ailine** *(typo)*) · `5. AC` (AIR CANADA) · `6. AF` (AIR FRANCE) · `7. SV` (SAUDI ARABIAN AIRLINES) · `8. GF` (GULF AIR) · `9. KL` (KLM) · `10. BA` (BRITISH AIRWAYS) · `11. FZ` (FLY DUBAI) · `12. CX` (CATHAY PACIFIC AIRWAYS) · `13. HR` (HAHN AIRLINES) · `14. TG` (THAI AIRWAYS) · `15. LH` (DEUTSCHE LUFTHANSA) · `16. KU` (KUWAIT AIRWAYS) · `17. TK` (TURKISH AIRLINES) · `18. GP` (APG AIRLINES) · `19. J9` (JAZEERA AIRWAYS) · `20. UL` (SRILANKAN AIRLINES LTD) · `21. EY` (ETIHAD AIRWAYS) · `22. SQ` (SINGAPORE AIRLINES) · `23. LX` (SWISS INTERNATIONAL AIRLINES) · `24. OD` (MALINDO AIRWAYS) · `25. WY` (OMAN AIR) · `26. VS` (VIRGIN ATLANTIC AIRWAYS) · `27. AIR SIAL` (**AIR SIAL** *(non-IATA duplicate)*) · `28. PA` (AIRBLUE) · `29. ER` (SERENE AIR) · `30. OV` (SALAM AIR) · `31. PC` (Pegasus Airlines) · `32. XY` (FLY NAS) · `33. G9` (AIR ARABIA) · `34. 9P` (FLY JINNAH) · `35. PF` (AirSial) · `36. NL` (Shaheen Air *(defunct)*) · `37. F3` (Flyadeal) · `38. 3L` (Air Arabia Abu Dhabi) · `39. E5` (Air Arabia Egypt) · `40. 3O` (Air Arabia Maroc) · `41. RJ` (Royal Jordanian) · `42. ME` (Middle East Airlines) · `43. MS` (EgyptAir) · `44. NP` (Nile Air) · `45. SM` (Air Cairo) · `46. IA` (Iraqi Airways) · `47. IF` (Fly Baghdad) · `48. IY` (Yemenia) · `49. RB` (Syrian Air) · `50. 6Q` (Cham Wings Airlines).

### 3.2 Regional, Europe, CIS, South/East Asia, Americas & Africa Carriers (`#51`–`#169`)
`51. IR` (Iran Air) · `52. W5` (Mahan Air) · `53. EP` (Iran Aseman Airlines) · `54. RQ` (Kam Air) · `55. FG` (Ariana Afghan Airlines) · `56. VF` (AJet (AnadoluJet)) · `57. XQ` (SunExpress) · `58. J2` (Azerbaijan Airlines) · `59. HY` (Uzbekistan Airways) · `60. KC` (Air Astana) · `61. DV` (SCAT Airlines) · `62. T5` (Turkmenistan Airlines) · `63. SZ` (Somon Air) · `64. B2` (Belavia) · `65. OS` (Austrian Airlines) · `66. SN` (Brussels Airlines) · `67. EW` (Eurowings) · `68. DE` (Condor) · `69. AZ` (ITA Airways) · `70. IB` (Iberia) · `71. UX` (Air Europa) · `72. VY` (Vueling) · `73. TP` (TAP Air Portugal) · `74. EI` (Aer Lingus) · `75. SK` (SAS Scandinavian Airlines) · `76. AY` (Finnair) · `77. DY` (Norwegian Air Shuttle) · `78. FI` (Icelandair) · `79. LO` (LOT Polish Airlines) · `80. A3` (Aegean Airlines) · `81. RO` (TAROM) · `82. OK` (Czech Airlines) · `83. OU` (Croatia Airlines) · `84. JU` (Air Serbia) · `85. BT` (airBaltic) · `86. FB` (Bulgaria Air) · `87. KM` (KM Malta Airlines) · `88. FR` (Ryanair) · `89. U2` (easyJet) · `90. W6` (Wizz Air) · `91. 5W` (Wizz Air Abu Dhabi) · `92. SU` (Aeroflot) · `93. S7` (S7 Airlines) · `94. BG` (Biman Bangladesh Airlines) · `95. BS` (US-Bangla Airlines) · `96. AI` (Air India) · `97. IX` (Air India Express) · `98. 6E` (IndiGo) · `99. SG` (SpiceJet) · `100. UK` (Vistara) · `101. RA` (Nepal Airlines) · `102. H9` (Himalaya Airlines) · `103. KB` (Drukair) · `104. Q2` (Maldivian) · `105. FD` (Thai AirAsia) · `106. SL` (Thai Lion Air) · `107. PG` (Bangkok Airways) · `108. TR` (Scoot) · `109. MH` (Malaysia Airlines) · `110. AK` (AirAsia) · `111. D7` (AirAsia X) · `112. HX` (Hong Kong Airlines) · `113. CA` (Air China) · `114. CZ` (China Southern Airlines) · `115. MU` (China Eastern Airlines) · `116. HU` (Hainan Airlines) · `117. ZH` (Shenzhen Airlines) · `118. MF` (XiamenAir) · `119. 3U` (Sichuan Airlines) · `120. FM` (Shanghai Airlines) · `121. SC` (Shandong Airlines) · `122. JL` (Japan Airlines) · `123. NH` (All Nippon Airways (ANA)) · `124. KE` (Korean Air) · `125. OZ` (Asiana Airlines) · `126. CI` (China Airlines) · `127. BR` (EVA Air) · `128. PR` (Philippine Airlines) · `129. 5J` (Cebu Pacific) · `130. VN` (Vietnam Airlines) · `131. VJ` (VietJet Air) · `132. GA` (Garuda Indonesia) · `133. JT` (Lion Air) · `134. BI` (Royal Brunei Airlines) · `135. 8M` (Myanmar Airways International) · `136. QF` (Qantas Airways) · `137. VA` (Virgin Australia) · `138. JQ` (Jetstar Airways) · `139. NZ` (Air New Zealand) · `140. FJ` (Fiji Airways) · `141. DL` (Delta Air Lines) · `142. UA` (United Airlines) · `143. WS` (WestJet) · `144. TS` (Air Transat) · `145. AS` (Alaska Airlines) · `146. B6` (JetBlue Airways) · `147. WN` (Southwest Airlines) · `148. AM` (Aeromexico) · `149. AV` (Avianca) · `150. CM` (Copa Airlines) · `151. LA` (LATAM Airlines) · `152. G3` (GOL Linhas Aereas) · `153. AD` (Azul Brazilian Airlines) · `154. AR` (Aerolineas Argentinas) · `155. ET` (Ethiopian Airlines) · `156. KQ` (Kenya Airways) · `157. SA` (South African Airways) · `158. AT` (Royal Air Maroc) · `159. TU` (Tunisair) · `160. AH` (Air Algerie) · `161. WB` (RwandAir) · `162. MK` (Air Mauritius) · `163. HM` (Air Seychelles) · `164. DT` (TAAG Angola Airlines) · `165. KP` (ASKY Airlines) · `166. P4` (Air Peace) · `167. HC` (Air Senegal) · `168. TC` (Air Tanzania) · `169. UR` (Uganda Airlines).

---

## 4. Live Sabre `sabre_ad7_multi` 31-Day Fare Calendar (`LHE → JED`, Jan 2027, 1 ADT Economy)

Verbatim extraction from `GET /flights/ajax_calendar_fares.php` (`min_price: PKR 95,478` on `2027-01-21` & `2027-01-28` `PK`, `max_price: PKR 154,692` on `2027-01-12` `XY`):

| Date | Carrier | Lowest PKR | Tier | Date | Carrier | Lowest PKR | Tier | Date | Carrier | Lowest PKR | Tier |
| :---: | :-: | --: | :-: | :---: | :-: | --: | :-: | :---: | :-: | --: | :-: |
| `2027-01-01` | `PK` | 129,373 | `mid` | `2027-01-12` | `XY` | **154,692** | `high` | `2027-01-23` | `EK` | 109,819 | `low` |
| `2027-01-02` | `PK` | 132,028 | `mid` | `2027-01-13` | `PK` | 126,408 | `mid` | `2027-01-24` | `PK` | 101,098 | `low` |
| `2027-01-03` | `OV` | 136,419 | `mid` | `2027-01-14` | `PK` | 117,978 | `mid` | `2027-01-25` | `GF` | 110,171 | `low` |
| `2027-01-04` | `QR` | 133,643 | `mid` | `2027-01-15` | `GF` | 111,571 | `mid` | `2027-01-26` | `PK` | 95,498 | `low` |
| `2027-01-05` | `EY` | 119,639 | `mid` | `2027-01-16` | `PK` | 115,168 | `mid` | `2027-01-27` | `OV` | 101,269 | `low` |
| `2027-01-06` | `OV` | 115,919 | `mid` | `2027-01-17` | `OV` | 101,269 | `low` | `2027-01-28` | `PK` | **95,478** | `low` |
| `2027-01-07` | `PK` | 117,978 | `mid` | `2027-01-18` | `EK` | 101,949 | `low` | `2027-01-29` | `XY` | 96,527 | `low` |
| `2027-01-08` | `OV` | 115,919 | `mid` | `2027-01-19` | `PK` | 95,498 | `low` | `2027-01-30` | `XY` | 96,247 | `low` |
| `2027-01-09` | `QR` | 127,291 | `mid` | `2027-01-20` | `OV` | 115,919 | `mid` | `2027-01-31` | `OV` | 101,269 | `low` |
| `2027-01-10` | `GF` | 110,171 | `low` | `2027-01-21` | `PK` | **95,478** | `low` | — | — | — | — |
| `2027-01-11` | `GF` | 110,171 | `low` | `2027-01-22` | `OV` | 101,269 | `low` | — | — | — | — |

---

## 5. Saudia Umrah Group Flight Schedules, Baggage & Upstream Suppliers (`43` Blocks)

| Sector | Normalized Flight Pair | Raw Variants Seen | Blocks | Desktop Outbound (`HH:MM`) | Desktop Return (`HH:MM`) | Supplier Split | Baggage Rule |
| :--- | :--- | :--- | --: | :--- | :--- | :--- | :--- |
| `MUX-JED-MUX` | `SV801 / SV800` | `801/800` (14), `SV 801/SV 800` (4) | **18** | `16:35–19:55` | `08:35–14:55` | `IDARA` (13) + `ROD` (5) | `46-KG` sym (14); `23/46-KG` (4 ROD Feb) |
| `LHE-JED-LHE` | `SV739 / SV734` | `739/734` (6) | **6** | `01:35–05:15` | `03:05–09:45` | `IDARA` (6) | `46-KG` sym (6/6) |
| `LHE-JED-LHE` | `SV735 / SV738` | `SV735/SV738` (3), `SV 735/SV 738` (3) | **6** | `11:25–15:05` | `17:15–23:55` | `ROD` (6) | `46-KG` sym (3 Jan); `23/46-KG` (3 Feb) |
| `LHE-JED-LHE` | `SV733 / SV734` | `SV733/SV734` (1), `SV 733/SV 734` (2) | **3** | `18:10–21:50` | `03:05–09:45` | `ROD` (3) | `46-KG` sym (1 Jan); `23/46-KG` (2 Feb) |
| `ISB-JED-ISB` | `SV723 / SV726` | `723/726` (3) | **3** | `10:30–14:20` | `18:10–00:50` *(+1d)* | `IDARA` (3) | `46-KG` sym (3/3) |
| `ISB-JED-ISB` | `SV727 / SV722` | `727/722` (2) | **2** | `02:35–06:15` | `01:55–08:45` | `IDARA` (2) | `46-KG` sym (2/2) |
| `LHE-JED-LHE` | `SV739 / SV738` | `SV 739/SV 738` (2) | **2** | `01:35–05:15` | `17:15–23:55` | `ROD` (2) | `23/46-KG` (2/2 Feb) |
| `LHE-JED-LHE` | `SV735 / SV734` | `SV 735/SV 734` (1) | **1** | `11:25–15:05` | `03:05–09:45` | `ROD` (1) | `23/46-KG` (1/1 Feb) |
| `LHE-JED-LHE` | `SV739 / SV732` | `SV 739/SV 732` (1) | **1** | `01:35–05:15` | `09:50–16:30` | `ROD` (1) | `46-KG` sym (`AG-930` exception!) |
| `LHE-JED-LHE` | `SV733 / SV732` | `SV 733/SV 732` (1) | **1** | `18:10–21:50` | `09:50–16:30` | `ROD` (1) | `23/46-KG` (1/1 Feb) |

---

## 6. Agent Registration Master Tables (`10` Consultants, `113` Cities) & Audit Enums

### 6.1 Sales Consultants (`/agent-registration-new.php` `<select name="consultant">`)
| DB ID | Consultant Name (Verbatim) | Displayed on Login? |
| :-: | :--- | :-: |
| `4` | `TAHIR IQBAL CH` | Yes (`TAHIR CHAUDHARY`) |
| `5` | `MOHAMMAD ASIF` | Yes (`MUHAMMAD ASIF BASHIR`) |
| `6` | `SHAHID HAMEED` | No |
| `7` | `SABA NISAR BUTT` | Yes (`SABA NISAR BUTT`) |
| `9` | `SAMI UR REHMAN` | Yes (`SAMI UR REHMAN`) |
| `11` | `WAQAS ALI` | Yes (`WAQAS ALI`) |
| `16` | `ABDUL GHAFFAR` | No |
| `26` | `MIRZA ZEESHAN BAIG` | Yes (`ZEESHAN BAIG`) |
| `31` | `NEETASH IKRAM` | No |
| `32` | `SHAHID BASHIR CHAUDHARY` | No |

### 6.2 Credit-History Audit Enums (`/newusers/credit-history.php`)
- **`module`**: `credit_limit` (`Credit Limit`), `sabre_flight` (`Live Flight (Sabre)`), `group_booking` (`Group Booking`), `umrah_package` (`Umrah Package`).
- **`action_type`**: `assign_limit`, `increase_limit`, `reduce_limit`, `flight_ticket_issue`, `group_booking_confirm`, `package_booking_confirm`.

### 6.3 Agent Registration City Roster (`113` Entries — `/agent-registration-new.php`)
**Hygiene Notes**: Unquoted HTML `value` attributes truncate multi-word names (`62,Abu`, `35,D`, `66,New`, `67,Kuala`, `29,Rahim`), and `4` duplicate/typo pairs exist (`18,Jhelum` vs `101,JEHLAM`; `75,Madina` vs `100,Medina`; `94,Pak` [`PAK PATAN`] vs `95,PAKPATTAN`; `103,wahari` vs `104,vehari`; `90,Texla`).

`0` Faisalabad · `1` Lahore · `2` Islamabad · `3` Karachi · `4` Bahawalpur · `5` Quetta · `6` Peshawar · `7` Multan · `8` Sialkot · `9` Rawalpindi · `10` Murree · `11` Nathiagali · `12` Muzaffarabad · `13` Naran · `14` Skardu · `15` Hunza · `16` Gilgit · `17` Narowal · `18` Jhelum · `19` Chiniot · `20` Sheikhupura · `21` Chakwal · `22` Larkana · `23` Lasbela · `24` Gwadar · `25` Ziarat · `26` Khanpur · `27` Khanewal · `28` Hyderabad · `29` Rahim Yar Khan · `30` Attock · `31` Gujrat · `32` Abbottabad · `33` Sahiwal · `34` Sargodha · `35` D G Khan · `36` Sukkur · `37` Mardan · `38` Kasur · `39` Okara · `40` Chitral · `41` Kohat · `42` Sadiqabad · `43` Mansehra · `44` Nowshera · `45` Mandi Bahauddin · `46` Charsadda · `47` Khuzdar · `48` Swabi · `49` Swat · `50` Upper Dir · `51` Jamshoro · `52` Thatta · `53` Nankana Sahib · `54` Sharda · `55` Shogran · `56` Nagar · `57` Malam Jabba · `58` Kalam · `59` Baku · `60` Istanbul · `61` Dubai · `62` Abu Dhabi · `63` Sharjah · `64` Colombo · `65` London · `66` New York · `67` Kuala Lumpur · `68` Bangkok · `69` Singapore · `70` Phuket · `71` Pattaya · `72` Antalya · `73` Bodrum · `74` Makkah · `75` Madina · `76` Maldives · `77` Gujranwala · `78` Lodhran · `79` Kandy · `80` Muridke · `81` Jhang · `82` Hafizabad · `83` Chak Jhumra · `84` Gojra · `85` Haveli Lakha · `86` Toba Tekh Singh · `87` Muzaffargarh · `88` Chunian · `89` Chishtian · `90` Texla · `91` Khushab · `92` Mianwali · `93` Mian Channu · `94` Pak Patan · `95` Pakpattan · `96` Layyah · `97` Daska · `98` Oman · `99` Jeddah · `100` Medina · `101` Jehlam · `102` Kotla · `103` Wahari · `104` Vehari · `105` Bahawalnagar · `106` Kharian · `107` Bhalwal · `108` Burewala · `109` Shakar Garh · `110` Arifwala · `111` Mirpur · `112` Gakhar.

---

## 7. Corporate Metadata (`alsaboorportal.com`)

| Attribute | Verbatim Extracted Value |
| :--- | :--- |
| **Corporate Brand / Entities** | `AL-SABOOR GROUP` / `AL-SABOOR TRAVELS (PVT) LTD` / `ARBAB CHAUDHRY TRAVEL` |
| **Head Office Address** | `Abdullah Chaudhry Centre, 4-Industrial Block, Main Boulevard, Allama Iqbal Town, Lahore` |
| **Corporate Landline** | `042-37800653-54` |
| **WhatsApp Support Widget** | `<REDACTED_MOBILE>` *(scrubbed per mobile/phone redaction policy)* |
| **Corporate Emails** | `alsaboor47@gmail.com`, `saboortravel@yahoo.com` |
| **YouTube Channel** | `www.youtube.com/@Al-saboorTravelers` |
| **Portal Software Lineage** | Dual-PHP Hostinger `hpanel`/`hcdn`: Journey Online PHP/MySQL ERP (`PHP/5.6.40`) + Gondal Viaggi `/flights/` Live Sabre GDS+NDC engine (`PHP/8.5.14`) |
| **Account Under Audit** | `Al Ramlah Travels` (`Agent Code 3760`, `Debit ID`, `PKR 0.00` balance & credit limit, Sabre `Hold: ON · Cancel: OFF · Issue: OFF`) |
