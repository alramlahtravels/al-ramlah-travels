export type UmrahGatewayCitySlug = "lahore" | "karachi" | "islamabad"
export type PakistanGatewayCitySlug =
  | UmrahGatewayCitySlug
  | "multan"
  | "sialkot"
  | "faisalabad"
  | "peshawar"
  | "quetta"
  | "dera-ghazi-khan"
  | "rahim-yar-khan"

export type HaramainCitySlug = "makkah" | "madinah"

export interface UmrahGatewayCityInfo {
  slug: UmrahGatewayCitySlug
  routeSegment: `from-${UmrahGatewayCitySlug}`
  cityName: string
  province: string
  airportCode: "LHE" | "KHI" | "ISB"
  airportName: string
  terminalBriefing: string
  catchmentCities: readonly string[]
  directCarriersSummary: string
}

export interface PakistanGatewayCityInfo {
  slug: PakistanGatewayCitySlug
  routeSegment: `from-${PakistanGatewayCitySlug}`
  cityName: string
  province: string
  airportCode:
    | "LHE"
    | "KHI"
    | "ISB"
    | "MUX"
    | "SKT"
    | "LYP"
    | "PEW"
    | "UET"
    | "DGK"
    | "RYK"
  airportName: string
  terminalBriefing: string
  catchmentCities: readonly string[]
  directCarriersSummary: string
}

export const UMRAH_GATEWAY_CITIES: Record<
  UmrahGatewayCitySlug,
  UmrahGatewayCityInfo
> = {
  lahore: {
    slug: "lahore",
    routeSegment: "from-lahore",
    cityName: "Lahore",
    province: "Punjab",
    airportCode: "LHE",
    airportName: "Allama Iqbal International Airport",
    terminalBriefing:
      "International Hajj & Umrah departures operate from the main Allama Iqbal International Terminal with dedicated Ihram changing rooms adjacent to Askari 10 & Airport Road.",
    catchmentCities: [
      "Lahore",
      "Gujranwala",
      "Faisalabad",
      "Sialkot",
      "Kasur",
      "Sheikhupura",
      "Okara",
    ],
    directCarriersSummary:
      "Direct non-stop flights to Jeddah (JED) and Madinah (MED) on Saudia (SV), PIA (PK), Airblue (PA), and SereneAir (ER), plus 1-stop Gulf connections.",
  },
  karachi: {
    slug: "karachi",
    routeSegment: "from-karachi",
    cityName: "Karachi",
    province: "Sindh",
    airportCode: "KHI",
    airportName: "Jinnah International Airport",
    terminalBriefing:
      "Shortest flight time from Pakistan to the Haramain (~4 hours non-stop to Jeddah) departing from Jinnah International Satellite West & East concourses.",
    catchmentCities: [
      "Karachi",
      "Hyderabad",
      "Sukkur",
      "Mirpurkhas",
      "Quetta",
      "Gwadar",
    ],
    directCarriersSummary:
      "High-frequency daily non-stop flights to Jeddah (JED) and Madinah (MED) via Saudia (SV), PIA (PK), Airblue (PA), SereneAir (ER), Emirates (EK), and Qatar Airways (QR).",
  },
  islamabad: {
    slug: "islamabad",
    routeSegment: "from-islamabad",
    cityName: "Islamabad",
    province: "Islamabad Capital Territory & Northern Punjab / KP",
    airportCode: "ISB",
    airportName: "Islamabad International Airport",
    terminalBriefing:
      "Modern greenfield international terminal near Fateh Jang serving twin-city, Potohar, Azad Kashmir, and Khyber Pakhtunkhwa pilgrims with spacious prayer lounges.",
    catchmentCities: [
      "Islamabad",
      "Peshawar",
      "Abbottabad",
      "Jhelum",
      "Chakwal",
      "Mirpur AJK",
      "Mardan",
    ],
    directCarriersSummary:
      "Direct wide-body Saudia (SV) and PIA (PK) departures to Jeddah (JED) and Madinah (MED) alongside Airblue (PA) and premium Gulf carriers.",
  },
} as const

export const ALL_PAKISTAN_GATEWAY_CITIES: Record<
  PakistanGatewayCitySlug,
  PakistanGatewayCityInfo
> = {
  ...UMRAH_GATEWAY_CITIES,
  multan: {
    slug: "multan",
    routeSegment: "from-multan",
    cityName: "Multan",
    province: "Southern Punjab",
    airportCode: "MUX",
    airportName: "Multan International Airport",
    terminalBriefing:
      "Direct Southern Punjab international departures to Jeddah (JED), Madinah (MED), and Gulf transit hubs with convenient regional ground access across Multan, Bahawalpur, and D.G. Khan.",
    catchmentCities: [
      "Multan",
      "Bahawalpur",
      "Muzaffargarh",
      "Khanewal",
      "Vehari",
      "Dera Ghazi Khan",
      "Lodhran",
    ],
    directCarriersSummary:
      "Direct flights to Jeddah (JED) and Madinah (MED) via Saudia (SV), PIA (PK), and Airblue (PA), plus Gulf connections via Flydubai (FZ), SalamAir (OV), and Air Arabia (G9).",
  },
  sialkot: {
    slug: "sialkot",
    routeSegment: "from-sialkot",
    cityName: "Sialkot",
    province: "Central-Northern Punjab",
    airportCode: "SKT",
    airportName: "Sialkot International Airport",
    terminalBriefing:
      "Pakistan's flagship private international terminal serving the Sialkot, Gujranwala, Gujrat, and Narowal industrial belt with streamlined Umrah check-in counters.",
    catchmentCities: [
      "Sialkot",
      "Gujranwala",
      "Gujrat",
      "Wazirabad",
      "Daska",
      "Narowal",
      "Jhelum",
    ],
    directCarriersSummary:
      "Direct and 1-stop Umrah departures to Jeddah (JED), Madinah (MED), and UAE/Oman via PIA (PK), Flydubai (FZ), SalamAir (OV), Gulf Air (GF), and Emirates (EK).",
  },
  faisalabad: {
    slug: "faisalabad",
    routeSegment: "from-faisalabad",
    cityName: "Faisalabad",
    province: "Central Punjab",
    airportCode: "LYP",
    airportName: "Faisalabad International Airport",
    terminalBriefing:
      "Serving Faisalabad, Jhang, Sargodha, and Toba Tek Singh pilgrims with direct Gulf connections and seasonal Saudi Umrah group blocks.",
    catchmentCities: [
      "Faisalabad",
      "Sargodha",
      "Jhang",
      "Toba Tek Singh",
      "Chiniot",
      "Gojra",
    ],
    directCarriersSummary:
      "Umrah and Gulf group air blocks operated via Flydubai (FZ), Air Arabia (G9), SalamAir (OV), PIA (PK), and Gulf Air (GF) into Jeddah and Madinah.",
  },
  peshawar: {
    slug: "peshawar",
    routeSegment: "from-peshawar",
    cityName: "Peshawar",
    province: "Khyber Pakhtunkhwa",
    airportCode: "PEW",
    airportName: "Bacha Khan International Airport",
    terminalBriefing:
      "Primary Khyber Pakhtunkhwa international gateway offering direct Saudia, PIA, and Gulf carrier connections to Jeddah (JED) and Madinah (MED).",
    catchmentCities: [
      "Peshawar",
      "Mardan",
      "Swat",
      "Nowshera",
      "Charsadda",
      "Kohat",
      "Swabi",
    ],
    directCarriersSummary:
      "Frequent Jeddah (JED), Madinah (MED), and Gulf departures via Saudia (SV), PIA (PK), Airblue (PA), SalamAir (OV), Emirates (EK), and Qatar Airways (QR).",
  },
  quetta: {
    slug: "quetta",
    routeSegment: "from-quetta",
    cityName: "Quetta",
    province: "Balochistan",
    airportCode: "UET",
    airportName: "Quetta International Airport",
    terminalBriefing:
      "Dedicated Balochistan international gateway connecting Quetta and surrounding districts to Jeddah, Madinah, and Gulf hubs with coordinated Umrah assistance.",
    catchmentCities: ["Quetta", "Chaman", "Pishin", "Mastung", "Zhob", "Kalat"],
    directCarriersSummary:
      "Direct and 1-stop Umrah flights via PIA (PK), Flydubai (FZ), and SalamAir (OV) to Jeddah (JED) and Madinah (MED).",
  },
  "dera-ghazi-khan": {
    slug: "dera-ghazi-khan",
    routeSegment: "from-dera-ghazi-khan",
    cityName: "Dera Ghazi Khan",
    province: "Southern Punjab",
    airportCode: "DGK",
    airportName: "Dera Ghazi Khan International Airport",
    terminalBriefing:
      "Regional Southern Punjab gateway serving Dera Ghazi Khan, Rajanpur, Layyah, and Taunsa Sharif pilgrims with direct Gulf connections and seasonal Saudi Umrah group departures.",
    catchmentCities: [
      "Dera Ghazi Khan",
      "Taunsa Sharif",
      "Rajanpur",
      "Layyah",
      "Jampur",
      "Kot Addu",
    ],
    directCarriersSummary:
      "Direct and 1-stop Umrah and Gulf flights via PIA (PK), Flydubai (FZ), and Air Arabia (G9) connecting into Jeddah (JED), Madinah (MED), and UAE hubs.",
  },
  "rahim-yar-khan": {
    slug: "rahim-yar-khan",
    routeSegment: "from-rahim-yar-khan",
    cityName: "Rahim Yar Khan",
    province: "Southern Punjab",
    airportCode: "RYK",
    airportName: "Shaikh Zayed International Airport",
    terminalBriefing:
      "Dedicated Southern Punjab & upper-Sindh border gateway serving Rahim Yar Khan, Sadiqabad, Khanpur, and Bahawalpur pilgrims with streamlined international check-in.",
    catchmentCities: [
      "Rahim Yar Khan",
      "Sadiqabad",
      "Khanpur",
      "Liaquatpur",
      "Ghotki",
      "Bahawalpur",
    ],
    directCarriersSummary:
      "Direct UAE and seasonal Umrah departures via PIA (PK), Etihad / Air Arabia Abu Dhabi, and Gulf partners connecting onward to Jeddah (JED) and Madinah (MED).",
  },
} as const

export const UMRAH_GATEWAY_CITY_SLUGS: readonly UmrahGatewayCitySlug[] = [
  "lahore",
  "karachi",
  "islamabad",
] as const

export const ALL_PAKISTAN_GATEWAY_CITY_SLUGS: readonly PakistanGatewayCitySlug[] =
  [
    "lahore",
    "karachi",
    "islamabad",
    "multan",
    "sialkot",
    "faisalabad",
    "peshawar",
    "quetta",
    "dera-ghazi-khan",
    "rahim-yar-khan",
  ] as const

export interface AirportDirectoryEntry {
  code: string
  citySlug: string
  cityName: string
  airportName: string
  country: string
}

export const AIRPORT_DIRECTORY: Readonly<
  Record<string, AirportDirectoryEntry>
> = {
  LHE: {
    code: "LHE",
    citySlug: "lahore",
    cityName: "Lahore",
    airportName: "Allama Iqbal International Airport",
    country: "Pakistan",
  },
  KHI: {
    code: "KHI",
    citySlug: "karachi",
    cityName: "Karachi",
    airportName: "Jinnah International Airport",
    country: "Pakistan",
  },
  ISB: {
    code: "ISB",
    citySlug: "islamabad",
    cityName: "Islamabad",
    airportName: "Islamabad International Airport",
    country: "Pakistan",
  },
  MUX: {
    code: "MUX",
    citySlug: "multan",
    cityName: "Multan",
    airportName: "Multan International Airport",
    country: "Pakistan",
  },
  SKT: {
    code: "SKT",
    citySlug: "sialkot",
    cityName: "Sialkot",
    airportName: "Sialkot International Airport",
    country: "Pakistan",
  },
  LYP: {
    code: "LYP",
    citySlug: "faisalabad",
    cityName: "Faisalabad",
    airportName: "Faisalabad International Airport",
    country: "Pakistan",
  },
  PEW: {
    code: "PEW",
    citySlug: "peshawar",
    cityName: "Peshawar",
    airportName: "Bacha Khan International Airport",
    country: "Pakistan",
  },
  UET: {
    code: "UET",
    citySlug: "quetta",
    cityName: "Quetta",
    airportName: "Quetta International Airport",
    country: "Pakistan",
  },
  DGK: {
    code: "DGK",
    citySlug: "dera-ghazi-khan",
    cityName: "Dera Ghazi Khan",
    airportName: "Dera Ghazi Khan International Airport",
    country: "Pakistan",
  },
  RYK: {
    code: "RYK",
    citySlug: "rahim-yar-khan",
    cityName: "Rahim Yar Khan",
    airportName: "Shaikh Zayed International Airport",
    country: "Pakistan",
  },
  GWD: {
    code: "GWD",
    citySlug: "gwadar",
    cityName: "Gwadar",
    airportName: "New Gwadar International Airport",
    country: "Pakistan",
  },
  SKZ: {
    code: "SKZ",
    citySlug: "sukkur",
    cityName: "Sukkur",
    airportName: "Begum Nusrat Bhutto Airport",
    country: "Pakistan",
  },
  BHV: {
    code: "BHV",
    citySlug: "bahawalpur",
    cityName: "Bahawalpur",
    airportName: "Bahawalpur International Airport",
    country: "Pakistan",
  },
  JED: {
    code: "JED",
    citySlug: "jeddah",
    cityName: "Jeddah",
    airportName: "King Abdulaziz International Airport",
    country: "Saudi Arabia",
  },
  MED: {
    code: "MED",
    citySlug: "madinah",
    cityName: "Madinah",
    airportName: "Prince Mohammad bin Abdulaziz International Airport",
    country: "Saudi Arabia",
  },
  RUH: {
    code: "RUH",
    citySlug: "riyadh",
    cityName: "Riyadh",
    airportName: "King Khalid International Airport",
    country: "Saudi Arabia",
  },
  DMM: {
    code: "DMM",
    citySlug: "dammam",
    cityName: "Dammam",
    airportName: "King Fahd International Airport",
    country: "Saudi Arabia",
  },
  ELQ: {
    code: "ELQ",
    citySlug: "qassim",
    cityName: "Qassim",
    airportName: "Prince Naif bin Abdulaziz International Airport",
    country: "Saudi Arabia",
  },
  TUU: {
    code: "TUU",
    citySlug: "tabuk",
    cityName: "Tabuk",
    airportName: "Prince Sultan bin Abdulaziz Airport",
    country: "Saudi Arabia",
  },
  TIF: {
    code: "TIF",
    citySlug: "taif",
    cityName: "Taif",
    airportName: "Taif International Airport",
    country: "Saudi Arabia",
  },
  YNB: {
    code: "YNB",
    citySlug: "yanbu",
    cityName: "Yanbu",
    airportName: "Prince Abdul Mohsin bin Abdulaziz Airport",
    country: "Saudi Arabia",
  },
  GIZ: {
    code: "GIZ",
    citySlug: "jizan",
    cityName: "Jizan",
    airportName: "King Abdullah bin Abdulaziz Airport",
    country: "Saudi Arabia",
  },
  AHB: {
    code: "AHB",
    citySlug: "abha",
    cityName: "Abha",
    airportName: "Abha International Airport",
    country: "Saudi Arabia",
  },
  // satisfies AC-2
  HAS: {
    code: "HAS",
    citySlug: "hail",
    cityName: "Hail",
    airportName: "Hail International Airport",
    country: "Saudi Arabia",
  },
  ABT: {
    code: "ABT",
    citySlug: "al-baha",
    cityName: "Al Baha",
    airportName: "Al-Baha Domestic Airport",
    country: "Saudi Arabia",
  },
  DXB: {
    code: "DXB",
    citySlug: "dubai",
    cityName: "Dubai",
    airportName: "Dubai International Airport",
    country: "United Arab Emirates",
  },
  SHJ: {
    code: "SHJ",
    citySlug: "sharjah",
    cityName: "Sharjah",
    airportName: "Sharjah International Airport",
    country: "United Arab Emirates",
  },
  AUH: {
    code: "AUH",
    citySlug: "abu-dhabi",
    cityName: "Abu Dhabi",
    airportName: "Zayed International Airport",
    country: "United Arab Emirates",
  },
  RKT: {
    code: "RKT",
    citySlug: "ras-al-khaimah",
    cityName: "Ras Al Khaimah",
    airportName: "Ras Al Khaimah International Airport",
    country: "United Arab Emirates",
  },
  AAN: {
    code: "AAN",
    citySlug: "al-ain",
    cityName: "Al Ain",
    airportName: "Al Ain International Airport",
    country: "United Arab Emirates",
  },
  FJR: {
    code: "FJR",
    citySlug: "fujairah",
    cityName: "Fujairah",
    airportName: "Fujairah International Airport",
    country: "United Arab Emirates",
  },
  MCT: {
    code: "MCT",
    citySlug: "muscat",
    cityName: "Muscat",
    airportName: "Muscat International Airport",
    country: "Oman",
  },
  SLL: {
    code: "SLL",
    citySlug: "salalah",
    cityName: "Salalah",
    airportName: "Salalah International Airport",
    country: "Oman",
  },
  OHS: {
    code: "OHS",
    citySlug: "sohar",
    cityName: "Sohar",
    airportName: "Sohar Airport",
    country: "Oman",
  },
  BAH: {
    code: "BAH",
    citySlug: "bahrain",
    cityName: "Bahrain",
    airportName: "Bahrain International Airport",
    country: "Bahrain",
  },
  DOH: {
    code: "DOH",
    citySlug: "doha",
    cityName: "Doha",
    airportName: "Hamad International Airport",
    country: "Qatar",
  },
  KWI: {
    code: "KWI",
    citySlug: "kuwait",
    cityName: "Kuwait",
    airportName: "Kuwait International Airport",
    country: "Kuwait",
  },
  LHR: {
    code: "LHR",
    citySlug: "london",
    cityName: "London",
    airportName: "London Heathrow Airport",
    country: "United Kingdom",
  },
  MAN: {
    code: "MAN",
    citySlug: "manchester",
    cityName: "Manchester",
    airportName: "Manchester Airport",
    country: "United Kingdom",
  },
  BHX: {
    code: "BHX",
    citySlug: "birmingham",
    cityName: "Birmingham",
    airportName: "Birmingham Airport",
    country: "United Kingdom",
  },
  EDI: {
    code: "EDI",
    citySlug: "edinburgh",
    cityName: "Edinburgh",
    airportName: "Edinburgh Airport",
    country: "United Kingdom",
  },
  IST: {
    code: "IST",
    citySlug: "istanbul",
    cityName: "Istanbul",
    airportName: "Istanbul Airport",
    country: "Turkey",
  },
} as const

export interface HaramainCityInfo {
  slug: HaramainCitySlug
  cityName: "Makkah" | "Madinah"
  formalName: string
  arabicName: string
  sacredMosqueName: string
  entryAirportNote: string
}

export const HARAMAIN_CITIES: Record<HaramainCitySlug, HaramainCityInfo> = {
  makkah: {
    slug: "makkah",
    cityName: "Makkah",
    formalName: "Makkah al-Mukarramah",
    arabicName: "مكة المكرمة",
    sacredMosqueName: "Masjid al-Haram",
    entryAirportNote:
      "Makkah has no civilian airport; all Makkah-first itineraries arrive via King Abdulaziz International Airport in Jeddah (JED) with immediate 75-minute ground or Haramain High-Speed Train transfer.",
  },
  madinah: {
    slug: "madinah",
    cityName: "Madinah",
    formalName: "Al-Madinah al-Munawwarah",
    arabicName: "المدينة المنورة",
    sacredMosqueName: "Masjid an-Nabawi",
    entryAirportNote:
      "Madinah-first itineraries land directly at Prince Mohammad bin Abdulaziz International Airport (MED), approximately 25–30 minutes from the Markaziyah hotel courtyards.",
  },
} as const

export function resolveUmrahGatewayCity(
  slugOrCode: string | null | undefined
): UmrahGatewayCityInfo | null {
  const cleaned = (slugOrCode ?? "")
    .trim()
    .toLowerCase()
    .replace(/^from-/, "")
  if (cleaned === "lahore" || cleaned === "lhe") {
    return UMRAH_GATEWAY_CITIES.lahore
  }
  if (cleaned === "karachi" || cleaned === "khi") {
    return UMRAH_GATEWAY_CITIES.karachi
  }
  if (cleaned === "islamabad" || cleaned === "isb") {
    return UMRAH_GATEWAY_CITIES.islamabad
  }
  return null
}

const GATEWAY_ALIASES: Readonly<Record<string, PakistanGatewayCitySlug>> = {
  lahore: "lahore",
  lhe: "lahore",
  karachi: "karachi",
  khi: "karachi",
  islamabad: "islamabad",
  rawalpindi: "islamabad",
  isb: "islamabad",
  multan: "multan",
  mux: "multan",
  sialkot: "sialkot",
  skt: "sialkot",
  faisalabad: "faisalabad",
  lyp: "faisalabad",
  peshawar: "peshawar",
  pew: "peshawar",
  quetta: "quetta",
  uet: "quetta",
  "dera-ghazi-khan": "dera-ghazi-khan",
  "dera ghazi khan": "dera-ghazi-khan",
  "dg-khan": "dera-ghazi-khan",
  "dg khan": "dera-ghazi-khan",
  dgk: "dera-ghazi-khan",
  "rahim-yar-khan": "rahim-yar-khan",
  "rahim yar khan": "rahim-yar-khan",
  ryk: "rahim-yar-khan",
}

export function resolveAnyPakistanGatewayCity(
  slugOrCode: string | null | undefined
): PakistanGatewayCityInfo | null {
  const cleaned = (slugOrCode ?? "")
    .trim()
    .toLowerCase()
    .replace(/^from-/, "")
    .replace(/\s+\/.*$/, "")
    .trim()
  const matchedSlug = GATEWAY_ALIASES[cleaned]
  if (!matchedSlug) {
    return null
  }
  return ALL_PAKISTAN_GATEWAY_CITIES[matchedSlug]
}

export function resolveAirportDirectoryEntry(
  codeOrCitySlug: string | null | undefined
): AirportDirectoryEntry | null {
  const raw = (codeOrCitySlug ?? "").trim()
  if (!raw) return null
  const upper = raw.toUpperCase()
  const direct = AIRPORT_DIRECTORY[upper]
  if (direct) return direct

  const slug = raw.toLowerCase()
  const slugAlias =
    slug === "medina"
      ? "madinah"
      : slug === "gassim"
        ? "qassim"
        : slug === "kuwait-city"
          ? "kuwait"
          : slug === "rawalpindi"
            ? "islamabad"
            : slug

  for (const entry of Object.values(AIRPORT_DIRECTORY)) {
    if (entry.citySlug === slugAlias) {
      return entry
    }
  }
  return null
}

export function buildCorridorRouteSlug(
  originCode: string,
  destCode: string
): string {
  const originEntry = resolveAirportDirectoryEntry(originCode)
  const destEntry = resolveAirportDirectoryEntry(destCode)
  const originPart =
    originEntry?.citySlug ?? (normalizeRouteSlug(originCode, 24) || "origin")
  const destPart =
    destEntry?.citySlug ?? (normalizeRouteSlug(destCode, 24) || "destination")
  return `${originPart}-to-${destPart}`
}

/**
 * Builds a corridor slug only when both endpoints resolve to distinct known airports
 * in `AIRPORT_DIRECTORY` (`parseCorridorRouteSlug` guard). Returns `null` otherwise.
 */
// satisfies AC-3
export function buildValidCorridorRouteSlug(
  originCode: string,
  destCode: string
): string | null {
  const candidate = buildCorridorRouteSlug(originCode, destCode)
  return parseCorridorRouteSlug(candidate)?.routeSlug ?? null
}

export interface ParsedCorridorRouteSlug {
  originCode: string
  originCityName: string
  originAirportName: string
  destCode: string
  destCityName: string
  destAirportName: string
  routeSlug: string
}

export function parseCorridorRouteSlug(
  routeSlug: string
): ParsedCorridorRouteSlug | null {
  const cleaned = (routeSlug ?? "").trim().toLowerCase()
  if (!cleaned) return null

  const parts = cleaned.split("-to-")
  if (parts.length !== 2) return null

  const [originSegment, destSegment] = parts as [string, string]
  if (!originSegment || !destSegment) return null

  const origin = resolveAirportDirectoryEntry(originSegment)
  const dest = resolveAirportDirectoryEntry(destSegment)
  if (!origin || !dest || origin.code === dest.code) {
    return null
  }

  return {
    originCode: origin.code,
    originCityName: origin.cityName,
    originAirportName: origin.airportName,
    destCode: dest.code,
    destCityName: dest.cityName,
    destAirportName: dest.airportName,
    routeSlug: `${origin.citySlug}-to-${dest.citySlug}`,
  }
}

export function resolveHaramainCity(
  slug: string | null | undefined
): HaramainCityInfo | null {
  const cleaned = (slug ?? "").trim().toLowerCase()
  if (cleaned === "makkah" || cleaned === "mecca") {
    return HARAMAIN_CITIES.makkah
  }
  if (cleaned === "madinah" || cleaned === "medina") {
    return HARAMAIN_CITIES.madinah
  }
  return null
}

/**
 * Normalizes arbitrary user/CMS text into a clean lowercase ASCII URL slug (`[a-z0-9-]`).
 */
export function normalizeRouteSlug(
  raw: string | null | undefined,
  maxLen = 120
): string {
  if (!raw) return ""
  const ascii = raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")

  if (ascii.length <= maxLen) {
    return ascii
  }
  const sliced = ascii.slice(0, maxLen).replace(/-+$/g, "")
  const lastHyphen = sliced.lastIndexOf("-")
  return lastHyphen >= Math.floor(maxLen * 0.6)
    ? sliced.slice(0, lastHyphen)
    : sliced
}

export interface SemanticPackageSlugInput {
  title?: string | null
  durationDays?: number | null
  departureCityCode?: string | null
  makkahHotelName?: string | null
  postCode?: string | null
}

/**
 * Generates semantic, keyword-rich, collision-safe Umrah package slugs (`SEO-014`).
 * Example: `"15-day-umrah-lahore-swissotel-al-maqam-art-lh-01"`
 */
export function buildSemanticPackageSlug(
  input: SemanticPackageSlugInput
): string {
  const parts: string[] = []

  if (
    typeof input.durationDays === "number" &&
    Number.isFinite(input.durationDays) &&
    input.durationDays > 0
  ) {
    parts.push(`${Math.round(input.durationDays)}-day-umrah`)
  } else if (input.title) {
    parts.push(normalizeRouteSlug(input.title, 44))
  } else {
    parts.push("umrah-package")
  }

  const gateway =
    resolveAnyPakistanGatewayCity(input.departureCityCode) ??
    resolveUmrahGatewayCity(input.departureCityCode)
  if (gateway) {
    parts.push(gateway.slug)
  } else if (input.departureCityCode?.trim()) {
    parts.push(normalizeRouteSlug(input.departureCityCode, 12))
  }

  if (input.makkahHotelName?.trim()) {
    const hotelToken = normalizeRouteSlug(input.makkahHotelName, 38)
    if (hotelToken) {
      parts.push(hotelToken)
    }
  }

  if (input.postCode?.trim()) {
    const codeToken = normalizeRouteSlug(input.postCode, 28)
    if (codeToken) {
      parts.push(codeToken)
    }
  }

  return normalizeRouteSlug(parts.join("-"), 120) || "umrah-package"
}

const EPHEMERAL_DATE_HASH_SLUG_RE =
  /(?:-(?:20\d{2}-\d{2}-\d{2}|flexible|scheduled)-[0-9a-f]{4,}(?:-\d+)?)$/i

/**
 * Pure zero-DB predicate detecting ephemeral vendor-synced date/hash package slugs
 * (e.g. `15-day-umrah-lahore-sv-733-2026-12-25-2a0f91`). Safe to import in client components.
 */
export function isEphemeralDateHashPackageSlug(slug: string): boolean {
  return EPHEMERAL_DATE_HASH_SLUG_RE.test(slug.trim())
}
