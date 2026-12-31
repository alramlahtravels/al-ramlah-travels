"use client"

import * as React from "react"
import { useMemo, useState } from "react"
import NextImage, { type ImageProps } from "next/image"
import Link from "next/link"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
import { AnimatePresence, motion } from "motion/react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"
import {
  AlertCircle,
  ArrowDown,
  Check,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  Search,
  Tent,
} from "lucide-react"
import { submitHajjInquiryApplication } from "@/app/actions/applications"
import { HARAMAIN_EASE, MotionPillIndicator } from "@/components/motion"
import { trackPublicEvent } from "@/lib/observability/analytics-events"
import { useSafeQueryClient } from "@/components/providers/query-provider"
import {
  formatPkr,
  normalizePublicPhone,
  toWaMeUrl,
} from "@/components/public/public-utils"
import {
  KaabaIcon,
  MadinahDomeIcon,
} from "@/components/public/umrah/haramain-sanctuary-icons"
import {
  HAJJ_2027_REGULATORY_DISCLAIMER,
  HAJJ_READINESS_DOCUMENTS,
} from "@/components/seo/guides-hajj-data"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  DEFAULT_COMPANY_INFO,
  formatPkPhoneDisplay,
  toTelHref,
} from "@/lib/company-info"
import { readStoredAttribution } from "@/lib/seo/utm"
import { cn } from "@/lib/utils"
import { coerceMaktabCode } from "@/components/seo/guides-hajj-data"

export { coerceMaktabCode }

const Image = (
  typeof NextImage === "object" &&
  NextImage !== null &&
  "default" in NextImage &&
  (NextImage as { default?: React.ComponentType<ImageProps> }).default
    ? (NextImage as { default: React.ComponentType<ImageProps> }).default
    : NextImage
) as React.ComponentType<ImageProps>

const MAKTAB_CARD_VISUALS: Record<
  HajjMaktabCode,
  { src: string; alt: string; zoneNote: string }
> = {
  "A+": {
    src: "/brand/makkah-haram.webp",
    alt: "Masjid al-Haram courtyard tower and Maktab A+ VIP zone in Makkah",
    zoneNote: "Haram Courtyard Tower & VIP Jamarat",
  },
  A: {
    src: "/hajj/jamarat-mashair.webp",
    alt: "Jamarat Bridge pedestrian ramps and Mashair corridor in Mina",
    zoneNote: "Jamarat Pedestrian Corridor & Metro",
  },
  B: {
    src: "/hajj/mina-tent-city.webp",
    alt: "Air-conditioned white fireproof tents across the Mina valley in Makkah",
    zoneNote: "Air-Conditioned Mina Camp Valley",
  },
  C: {
    src: "/ziyarat/mashair-arafat.webp",
    alt: "Jabal ar-Rahmah and Mashair Arafat plains during Hajj",
    zoneNote: "Mashair Plains & Dedicated Shuttle",
  },
}

export interface PublicHajjPackageItem {
  id: string
  slug: string
  title: string
  seasonYear: number
  maktabTier: string
  durationDays: number
  makkahHotelName: string
  makkahDistanceLabel: string
  madinahHotelName: string
  madinahDistanceLabel: string
  aziziyahStayNotes?: string | null
  indicativeSharingPkr: number
  indicativeQuadPkr?: number | null
  indicativeTriplePkr?: number | null
  indicativeDoublePkr?: number | null
  isIndicative: boolean
  regulatoryDisclaimer: string
  highlights?: string[]
  isFeatured?: boolean
}

export interface HajjInquirySectionProps {
  hajjPackages?: PublicHajjPackageItem[]
  packages?: PublicHajjPackageItem[]
  departureCities?: { cityName: string; airportCode: string }[]
  agencyWhatsapp?: string
  secondaryPhone?: string
}

export interface HajjHotelStay {
  city: "Madinah" | "Makkah" | "Azizia"
  name: string
  meal: string
}

export type HajjMaktabCode = "A+" | "A" | "B" | "C"

export interface HajjPackageDefinition {
  id: string
  slug: string
  maktab: HajjMaktabCode
  code: string
  title: string
  tierName: "Royal VIP" | "Executive" | "Premium" | "Silver"
  duration: string
  daysCount: number
  camps: string
  hotels: HajjHotelStay[]
  sharing?: number
  pricing: {
    quad: number
    triple: number
    double: number
  }
  popular?: boolean
  regulatoryDisclaimer?: string
}

export const HAJJ_2027_PACKAGES: HajjPackageDefinition[] = [
  {
    id: "hajj-a-01",
    slug: "hajj-2027-maktab-a-executive-10d",
    maktab: "A",
    code: "01",
    title: "Executive Short Days (10 Days)",
    tierName: "Executive",
    duration: "10 Days",
    daysCount: 10,
    camps: "Mina & Arafat camps (Maktab A category)",
    hotels: [
      {
        city: "Madinah",
        name: "Peninsula Worth Hotel Madinah / Similar (Markazia Courtyard)",
        meal: "Half Board Buffet: Breakfast + Dinner",
      },
      {
        city: "Azizia",
        name: "Executive Building, Azizia (Near Jamarat Access)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
    ],
    pricing: {
      quad: 2495000,
      triple: 2646000,
      double: 2760000,
    },
  },
  {
    id: "hajj-a-02",
    slug: "hajj-2027-maktab-a-executive-14d",
    maktab: "A",
    code: "02",
    title: "Executive Short Days (14 Days)",
    tierName: "Executive",
    duration: "14 Days",
    daysCount: 14,
    camps: "Mina & Arafat camps (Maktab A category)",
    hotels: [
      {
        city: "Madinah",
        name: "Peninsula Worth Hotel Madinah / Similar (Markazia Courtyard)",
        meal: "Half Board Buffet: Breakfast + Dinner",
      },
      {
        city: "Azizia",
        name: "Executive Building, Azizia (Near Jamarat Access)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
    ],
    pricing: {
      quad: 2600000,
      triple: 2775000,
      double: 2850000,
    },
  },
  {
    id: "hajj-a-03",
    slug: "hajj-2027-maktab-a-executive-19d",
    maktab: "A",
    code: "03",
    title: "Executive Semi-Short Days (18/19 Days)",
    tierName: "Executive",
    duration: "18/19 Days",
    daysCount: 19,
    camps: "Mina & Arafat camps (Maktab A category)",
    popular: true,
    hotels: [
      {
        city: "Madinah",
        name: "Elaf Taiba / Similar (Front Row Haram Courtyard)",
        meal: "Half Board Buffet: Breakfast + Dinner",
      },
      {
        city: "Makkah",
        name: "Swissotel Al Maqam / Similar (0m Clock Tower Courtyard)",
        meal: "Half Board Buffet: Breakfast + Dinner",
      },
      {
        city: "Azizia",
        name: "Executive Building, Azizia (Near Jamarat Access)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
    ],
    pricing: {
      quad: 2725000,
      triple: 2895000,
      double: 2990000,
    },
  },
  {
    id: "hajj-b-01",
    slug: "hajj-2027-maktab-b-premium-15d",
    maktab: "B",
    code: "01",
    title: "Premium (14/15 Days)",
    tierName: "Premium",
    duration: "14/15 Days",
    daysCount: 15,
    camps: "Mina & Arafat camps (Maktab B category)",
    hotels: [
      {
        city: "Madinah",
        name: "Elaf Taiba (Markazia Courtyard)",
        meal: "Half Board: Breakfast + Dinner (Gender-based sharing)",
      },
      {
        city: "Azizia",
        name: "Azizia Building (Nearest to Jamarat)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
    ],
    pricing: {
      quad: 2175000,
      triple: 2325000,
      double: 2475000,
    },
  },
  {
    id: "hajj-b-02",
    slug: "hajj-2027-maktab-b-executive-15d",
    maktab: "B",
    code: "02",
    title: "Executive (14/15 Days)",
    tierName: "Executive",
    duration: "14/15 Days",
    daysCount: 15,
    camps: "Mina & Arafat camps (Maktab B category)",
    hotels: [
      {
        city: "Madinah",
        name: "Verta Al Madina / Similar (Central Markazia)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
      {
        city: "Azizia",
        name: "Azizia Building (Nearest to Jamarat)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
    ],
    pricing: {
      quad: 1995000,
      triple: 2145000,
      double: 2295000,
    },
  },
  {
    id: "hajj-b-03",
    slug: "hajj-2027-maktab-b-premium-22d",
    maktab: "B",
    code: "03",
    title: "Premium (20/22 Days)",
    tierName: "Premium",
    duration: "20/22 Days",
    daysCount: 22,
    camps: "Mina & Arafat camps (Maktab B category)",
    popular: true,
    hotels: [
      {
        city: "Madinah",
        name: "Elaf Taiba (Front Row Courtyard)",
        meal: "Half Board: Breakfast + Dinner (Gender-based sharing)",
      },
      {
        city: "Makkah",
        name: "Makkah Clock Royal Tower (0m Haram Courtyard)",
        meal: "Half Board: Breakfast + Dinner (Gender-based sharing)",
      },
      {
        city: "Azizia",
        name: "Azizia Building (Nearest to Jamarat)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
    ],
    pricing: {
      quad: 2385000,
      triple: 2535000,
      double: 2685000,
    },
  },
  {
    id: "hajj-b-04",
    slug: "hajj-2027-maktab-b-executive-22d",
    maktab: "B",
    code: "04",
    title: "Executive (20/22 Days)",
    tierName: "Executive",
    duration: "20/22 Days",
    daysCount: 22,
    camps: "Mina & Arafat camps (Maktab B category)",
    hotels: [
      {
        city: "Madinah",
        name: "Verta Al Madina / Similar (Central Markazia)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
      {
        city: "Makkah",
        name: "Hilton Convention / Marriott Jabal Omar (300m Courtyard)",
        meal: "Half Board Buffet: Breakfast + Dinner",
      },
      {
        city: "Azizia",
        name: "Azizia Building (Nearest to Jamarat)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
    ],
    pricing: {
      quad: 2095000,
      triple: 2245000,
      double: 2395000,
    },
  },
  {
    id: "hajj-c-01",
    slug: "hajj-2027-maktab-c-silver-15d",
    maktab: "C",
    code: "01",
    title: "Silver (14/15 Days)",
    tierName: "Silver",
    duration: "14/15 Days",
    daysCount: 15,
    camps: "Mina & Arafat camps (Maktab C category)",
    hotels: [
      {
        city: "Madinah",
        name: "Dewan Al Madina / Similar (Markazia Walkable)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
      {
        city: "Azizia",
        name: "Azizia Building (Nearest to Jamarat)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
    ],
    pricing: {
      quad: 1700000,
      triple: 1850000,
      double: 2000000,
    },
  },
  {
    id: "hajj-c-02",
    slug: "hajj-2027-maktab-c-silver-22d",
    maktab: "C",
    code: "02",
    title: "Silver (20/22 Days)",
    tierName: "Silver",
    duration: "20/22 Days",
    daysCount: 22,
    camps: "Mina & Arafat camps (Maktab C category)",
    hotels: [
      {
        city: "Madinah",
        name: "Dewan Al Madina / Similar (Markazia Walkable)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
      {
        city: "Makkah",
        name: "Arfat Golden Rushd / Similar (650m Walkable)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
      {
        city: "Azizia",
        name: "Azizia Building (Nearest to Jamarat)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
    ],
    pricing: {
      quad: 1750000,
      triple: 1900000,
      double: 2050000,
    },
  },
  {
    id: "hajj-c-03",
    slug: "hajj-2027-maktab-c-executive-22d",
    maktab: "C",
    code: "03",
    title: "Executive (20/22 Days)",
    tierName: "Executive",
    duration: "20/22 Days",
    daysCount: 22,
    camps: "Mina & Arafat camps (Maktab C category)",
    hotels: [
      {
        city: "Madinah",
        name: "Verta Al Madina / Similar (Central Markazia)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
      {
        city: "Makkah",
        name: "Hilton Convention / Marriott Jabal Omar (300m Courtyard)",
        meal: "Half Board Buffet: Breakfast + Dinner",
      },
      {
        city: "Azizia",
        name: "Azizia Building (Nearest to Jamarat)",
        meal: "Full Board Buffet: Breakfast + Lunch + Dinner",
      },
    ],
    pricing: {
      quad: 1950000,
      triple: 2095000,
      double: 2250000,
    },
  },
]

const DIASPORA_COUNTRIES = [
  "Pakistan",
  "United Kingdom",
  "United States",
  "Canada",
  "United Arab Emirates",
  "Saudi Arabia",
  "Qatar",
  "Kuwait",
  "Bahrain",
  "Oman",
  "European Union",
  "Australia",
  "Other",
] as const

const COUNTRY_SELECT_ITEMS = DIASPORA_COUNTRIES.map((country) => ({
  value: country,
  label: country,
}))

const BLOOD_GROUP_SELECT_ITEMS = [
  { value: "__none__", label: "Select Blood Group" },
  { value: "A+", label: "A+" },
  { value: "A-", label: "A-" },
  { value: "B+", label: "B+" },
  { value: "B-", label: "B-" },
  { value: "AB+", label: "AB+" },
  { value: "AB-", label: "AB-" },
  { value: "O+", label: "O+" },
  { value: "O-", label: "O-" },
] as const

const SUGGESTED_CITIES_BY_COUNTRY: Record<string, string[]> = {
  Pakistan: [
    "Lahore",
    "Islamabad",
    "Karachi",
    "Faisalabad",
    "Multan",
    "Peshawar",
    "Sialkot",
  ],
  "United Kingdom": [
    "London",
    "Birmingham",
    "Manchester",
    "Bradford",
    "Glasgow",
  ],
  "United States": [
    "Houston",
    "New York",
    "Chicago",
    "Dallas",
    "Washington DC",
  ],
  Canada: ["Toronto", "Mississauga", "Calgary", "Vancouver", "Montreal"],
  "United Arab Emirates": ["Dubai", "Abu Dhabi", "Sharjah"],
  "Saudi Arabia": ["Riyadh", "Jeddah", "Dammam"],
}

const CORE_INCLUSIONS = [
  "Air-conditioned transport across Manasik days",
  "Return flights from Pakistan or international hubs",
  "Verified stays in Madinah, Makkah, and Azizia",
  "Mina and Arafat camps in your chosen Maktab tier",
  "Daily buffet meals as per selected package",
  "Resident scholar guidance and 24/7 ground support",
] as const

type GuideTabKey = "inclusions" | "documents" | "process"

const READINESS_TABS: ReadonlyArray<{
  key: GuideTabKey
  label: string
}> = [
  { key: "inclusions", label: "Included" },
  { key: "documents", label: "Documents" },
  { key: "process", label: "How It Works" },
]

function sanitizeMaktabDisplayText(text: string): string {
  return text
    .replace(/\s*[·•]\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function formatCompactNumericPkr(amount: number): string {
  if (!Number.isFinite(amount)) {
    return "0"
  }
  return Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",")
}

function mapDbHajjPackagesToDefinitions(
  rows: PublicHajjPackageItem[]
): HajjPackageDefinition[] {
  return rows.map((row, idx) => {
    const maktab = coerceMaktabCode(row.maktabTier)
    const quad = row.indicativeQuadPkr ?? row.indicativeSharingPkr
    const triple = row.indicativeTriplePkr ?? Math.round(quad * 1.07)
    const double = row.indicativeDoublePkr ?? Math.round(quad * 1.14)

    const hotels: HajjHotelStay[] = [
      {
        city: "Madinah",
        name: `${row.madinahHotelName} (${row.madinahDistanceLabel})`,
        meal: "Half / Full Board Buffet as per package itinerary",
      },
      {
        city: "Makkah",
        name: `${row.makkahHotelName} (${row.makkahDistanceLabel})`,
        meal: "Half / Full Board Buffet as per package itinerary",
      },
    ]

    if (row.aziziyahStayNotes) {
      hotels.push({
        city: "Azizia",
        name: row.aziziyahStayNotes,
        meal: "Full Board Buffet during Manasik days",
      })
    }

    return {
      id: row.id,
      slug: row.slug,
      maktab,
      code: String(idx + 1).padStart(2, "0"),
      title: sanitizeMaktabDisplayText(row.title),
      tierName:
        maktab === "A+"
          ? "Royal VIP"
          : maktab === "A"
            ? "Executive"
            : maktab === "B"
              ? "Premium"
              : "Silver",
      duration: `${row.durationDays} Days`,
      daysCount: row.durationDays,
      camps: `Mina & Arafat camps (Maktab ${maktab} category)`,
      hotels,
      sharing: row.indicativeSharingPkr,
      pricing: { quad, triple, double },
      popular: row.isFeatured,
      regulatoryDisclaimer: row.regulatoryDisclaimer,
    }
  })
}

function createHajjSubmissionKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `hajj_${crypto.randomUUID().replace(/-/g, "")}`
  }
  return `hajj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

const hajjFormSchema = z
  .object({
    roomType: z.enum(["quad", "triple", "double"]),
    customerName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(120, "Full name must not exceed 120 characters."),
    customerCountry: z.string().trim().min(2, "Country is required."),
    customerCity: z
      .string()
      .trim()
      .min(2, "City of residence is required.")
      .max(100, "City name is too long."),
    customerPhone: z
      .string()
      .trim()
      .refine((v) => normalizePublicPhone(v) !== null, {
        message: "Enter a valid Pakistani or international phone number.",
      }),
    customerWhatsapp: z
      .string()
      .trim()
      .refine((v) => !v || normalizePublicPhone(v) !== null, {
        message: "Enter a valid WhatsApp number.",
      }),
    customerEmail: z
      .string()
      .trim()
      .refine(
        (v) => v.length === 0 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
        "Enter a valid email address or leave blank."
      ),
    bloodGroup: z.string(),
    adults: z.number().int().min(1).max(30),
    children: z.number().int().min(0).max(20),
    infants: z.number().int().min(0).max(10),
    includeQurbani: z.boolean(),
    includeTrainTicket: z.boolean(),
    notes: z
      .string()
      .max(1000, "Special notes must be 1,000 characters or fewer."),
    honeypot: z.string(),
  })
  .refine((v) => v.infants <= v.adults, {
    message: "Number of infants cannot exceed accompanying adults.",
    path: ["infants"],
  })

type HajjFormValues = z.infer<typeof hajjFormSchema>

export function HajjInquirySection({
  hajjPackages,
  packages,
  departureCities,
  agencyWhatsapp = DEFAULT_COMPANY_INFO.primaryWhatsapp,
  secondaryPhone = DEFAULT_COMPANY_INFO.secondaryPhone,
}: HajjInquirySectionProps = {}) {
  const queryClient = useSafeQueryClient()
  const explicitDbPackages = packages !== undefined ? packages : hajjPackages

  // SEO-025 & S15-005: Treat explicit `[]` as closed (no synthetic resurrection); fallback only when `undefined`
  const catalogPackages = useMemo(() => {
    if (explicitDbPackages === undefined) {
      return HAJJ_2027_PACKAGES
    }
    if (explicitDbPackages.length > 0) {
      return mapDbHajjPackagesToDefinitions(explicitDbPackages)
    }
    return []
  }, [explicitDbPackages])

  const [selectedMaktab, setSelectedMaktab] = useState<"all" | HajjMaktabCode>(
    "all"
  )
  const [selectedPackageId, setSelectedPackageId] = useState<string>(
    () =>
      catalogPackages.find((p) => p.popular)?.id ?? catalogPackages[0]?.id ?? ""
  )
  const [activeGuideTab, setActiveGuideTab] =
    useState<GuideTabKey>("inclusions")
  const [submissionKey, setSubmissionKey] = useState(() =>
    createHajjSubmissionKey()
  )
  const [serverError, setServerError] = useState<string | null>(null)
  const [confirmedResult, setConfirmedResult] = useState<{
    referenceNumber: string
    whatsappUrl?: string
    selectedPkgTitle?: string
  } | null>(null)

  const form = useForm<HajjFormValues>({
    resolver: zodResolver(hajjFormSchema),
    defaultValues: {
      roomType: "quad",
      customerName: "",
      customerPhone: "",
      customerWhatsapp: "",
      customerCountry: "Pakistan",
      customerCity: departureCities?.[0]?.cityName ?? "Lahore",
      customerEmail: "",
      bloodGroup: "__none__",
      adults: 2,
      children: 0,
      infants: 0,
      includeQurbani: true,
      includeTrainTicket: false,
      notes: "",
      honeypot: "",
    },
  })

  const selectedRoomType = useWatch({
    control: form.control,
    name: "roomType",
  })
  const customerCountry = useWatch({
    control: form.control,
    name: "customerCountry",
  })
  const adults = useWatch({ control: form.control, name: "adults" })
  const children = useWatch({ control: form.control, name: "children" })
  const infants = useWatch({ control: form.control, name: "infants" })

  const activePackage: HajjPackageDefinition | null =
    catalogPackages.find((p) => p.id === selectedPackageId) ??
    catalogPackages[0] ??
    null

  const filteredPackages =
    selectedMaktab === "all"
      ? catalogPackages
      : catalogPackages.filter((p) => p.maktab === selectedMaktab)

  const countAPlus = catalogPackages.filter((p) => p.maktab === "A+").length
  const countA = catalogPackages.filter((p) => p.maktab === "A").length
  const countB = catalogPackages.filter((p) => p.maktab === "B").length
  const countC = catalogPackages.filter((p) => p.maktab === "C").length

  const maktabTabs = useMemo(() => {
    const list: Array<{ key: "all" | HajjMaktabCode; label: string }> = [
      { key: "all", label: `All Packages (${catalogPackages.length})` },
    ]
    if (countAPlus > 0) {
      list.push({ key: "A+", label: `Maktab A+ (${countAPlus})` })
    }
    if (countA > 0) {
      list.push({ key: "A", label: `Maktab A (${countA})` })
    }
    if (countB > 0) {
      list.push({ key: "B", label: `Maktab B (${countB})` })
    }
    if (countC > 0) {
      list.push({ key: "C", label: `Maktab C (${countC})` })
    }
    return list
  }, [catalogPackages.length, countAPlus, countA, countB, countC])

  const citySuggestions = useMemo(() => {
    const base = SUGGESTED_CITIES_BY_COUNTRY[customerCountry] ?? []
    if (customerCountry === "Pakistan" && departureCities?.length) {
      const merged = new Set<string>([
        ...departureCities.map((c) => c.cityName),
        ...base,
      ])
      return Array.from(merged)
    }
    return base
  }, [customerCountry, departureCities])

  function handleSelectPackage(
    pkg: HajjPackageDefinition,
    room: "quad" | "triple" | "double" = "quad"
  ) {
    setSelectedPackageId(pkg.id)
    form.setValue("roomType", room)
    setSubmissionKey(createHajjSubmissionKey())
    trackPublicEvent("booking_drawer_opened", {
      booking_source: "hajj_inquiry",
      package_slug: pkg.slug,
      room_type: room,
      retail_price_pkr: pkg.pricing[room] ?? null,
    })
    if (selectedMaktab !== "all" && selectedMaktab !== pkg.maktab) {
      setSelectedMaktab(pkg.maktab)
    }

    const target = document.getElementById("hajj-reservation-card")
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" })
      target.focus({ preventScroll: true })
    }
  }

  function updateAdults(delta: number) {
    const nextAdults = Math.max(1, Math.min(30, adults + delta))
    form.setValue("adults", nextAdults, { shouldValidate: true })
    if (infants > nextAdults) {
      form.setValue("infants", nextAdults, { shouldValidate: true })
    }
    setSubmissionKey(createHajjSubmissionKey())
  }

  function updateChildren(delta: number) {
    const next = Math.max(0, Math.min(20, children + delta))
    form.setValue("children", next, { shouldValidate: true })
    setSubmissionKey(createHajjSubmissionKey())
  }

  function updateInfants(delta: number) {
    const next = Math.max(0, Math.min(10, adults, infants + delta))
    form.setValue("infants", next, { shouldValidate: true })
    setSubmissionKey(createHajjSubmissionKey())
  }

  const hajjMutation = useMutation(
    {
      mutationFn: async (values: HajjFormValues) => {
        const roomLabel =
          values.roomType === "quad"
            ? "Quad Bed"
            : values.roomType === "triple"
              ? "Triple Bed"
              : "Double Bed"

        const chosenPrice = activePackage
          ? activePackage.pricing[values.roomType]
          : undefined
        const consultationType = activePackage
          ? `Maktab ${activePackage.maktab} (${activePackage.title}, ${roomLabel})`
          : `Hajj 2027 General Priority Consultation (${roomLabel})`

        return {
          roomLabel,
          res: await submitHajjInquiryApplication({
            clientSubmissionId: submissionKey,
            honeypot: values.honeypot,
            attribution: readStoredAttribution(),
            hajjConsultationType: consultationType,
            hajjPackageSlug: activePackage?.slug,
            maktabTier: activePackage?.maktab,
            roomType: values.roomType,
            indicativePricePkr: chosenPrice,
            durationLabel: activePackage?.duration,
            includeQurbani: values.includeQurbani,
            includeTrainTicket: values.includeTrainTicket,
            bloodGroup:
              values.bloodGroup && values.bloodGroup !== "__none__"
                ? values.bloodGroup
                : undefined,
            passengers: {
              adults: values.adults,
              children: values.children,
              infants: values.infants,
            },
            contact: {
              customerName: values.customerName.trim(),
              customerPhone: values.customerPhone.trim(),
              customerWhatsapp: (
                values.customerWhatsapp || values.customerPhone
              ).trim(),
              customerCountry: values.customerCountry,
              customerCity: values.customerCity.trim(),
              customerEmail: values.customerEmail.trim() || undefined,
            },
            notes: values.notes.trim() || undefined,
          }),
        }
      },
      onSuccess: ({ res, roomLabel }) => {
        if (res.success && res.referenceNumber) {
          const submittedValues = form.getValues()
          const chosenPrice = activePackage
            ? (activePackage.pricing[submittedValues.roomType] ?? 0)
            : 0
          trackPublicEvent("booking_submitted", {
            booking_source: "hajj_inquiry",
            package_slug: activePackage?.slug ?? null,
            room_type: submittedValues.roomType,
            adults: submittedValues.adults,
            children: submittedValues.children,
            infants: submittedValues.infants,
            agreed_total_pkr: chosenPrice,
          })
          setServerError(null)
          setConfirmedResult({
            referenceNumber: res.referenceNumber,
            whatsappUrl: res.whatsappUrl,
            selectedPkgTitle: activePackage
              ? `${activePackage.title} (${roomLabel})`
              : `Hajj 2027 Priority Consultation (${roomLabel})`,
          })
          toast.add({
            title: "Hajj 2027 Pre-Registration Dispatched",
            description: `Reference ${res.referenceNumber} assigned to Senior Hajj Director.`,
            type: "success",
          })
        } else {
          const msg =
            res.error || "Failed to submit Hajj pre-registration inquiry."
          setServerError(msg)
          if (res.fieldErrors) {
            const map: Record<string, keyof HajjFormValues> = {
              "contact.customerName": "customerName",
              "contact.customerCity": "customerCity",
              "contact.customerPhone": "customerPhone",
              "contact.customerWhatsapp": "customerWhatsapp",
              "contact.customerEmail": "customerEmail",
              notes: "notes",
            }
            for (const [k, v] of Object.entries(res.fieldErrors)) {
              const target = map[k]
              if (target) form.setError(target, { message: v })
            }
          }
          toast.add({
            title: "Pre-Registration Error",
            description: msg,
            type: "error",
          })
        }
      },
      onError: (err) => {
        const msg =
          err instanceof Error ? err.message : "Failed to submit inquiry."
        setServerError(msg)
        toast.add({
          title: "Submission Error",
          description: msg,
          type: "error",
        })
      },
    },
    queryClient
  )

  const onSubmit = form.handleSubmit((values) => {
    if (hajjMutation.isPending) return
    setServerError(null)
    hajjMutation.mutate(values)
  })

  function handleTrackStatus() {
    const refCode = confirmedResult?.referenceNumber ?? ""
    const element = document.getElementById("track-status")
    if (element) {
      if (refCode && typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("alramlah:prefill-tracker", {
            detail: { referenceNumber: refCode },
          })
        )
      }
      element.scrollIntoView({ behavior: "smooth" })
      return
    }
    const targetUrl = refCode
      ? `/track?trackRef=${encodeURIComponent(refCode)}`
      : "/track"
    if (typeof window !== "undefined") {
      window.location.assign(targetUrl)
    }
  }

  return (
    <section
      id="hajj-inquiry"
      className="scroll-mt-16 bg-background py-8 text-foreground sm:py-10"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 sm:px-6 lg:px-8">
        {/* Clean Single-Row Header & Maktab Tier Filter */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <h2 className="font-heading text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl">
            Choose a Maktab Category
          </h2>

          {catalogPackages.length > 0 ? (
            <div
              role="group"
              aria-label="Filter Hajj 2027 packages by Maktab tier"
              className="inline-flex shrink-0 flex-wrap items-center gap-1 self-start rounded-xl border border-border bg-secondary/50 p-1 sm:flex-nowrap lg:self-auto"
            >
              {maktabTabs.map((tab) => {
                const isActive = selectedMaktab === tab.key
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setSelectedMaktab(tab.key)}
                    aria-pressed={isActive}
                    className={cn(
                      "relative inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors active:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
                      isActive
                        ? "text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                        : "text-muted-foreground hover:bg-background hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    )}
                  >
                    {isActive && (
                      <MotionPillIndicator
                        layoutId="home-hajj-maktab-pill"
                        className="absolute inset-0 rounded-lg bg-primary"
                      />
                    )}
                    <span
                      className={cn(
                        "relative z-10",
                        isActive
                          ? "font-bold text-primary-foreground"
                          : "text-foreground"
                      )}
                    >
                      {tab.label}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>

        {/* 4 Clean Light Alabaster Maktab Cards */}
        {catalogPackages.length === 0 ? (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 rounded-2xl border border-border bg-card p-6 text-center sm:p-8">
            <h3 className="text-lg font-bold tracking-[-0.02em] text-primary">
              Hajj 2027 Tier Allotments Currently Updating
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Individual Hajj 2027 Maktab tier cards are currently paused
              pending official Government of Pakistan Ministry of Religious
              Affairs (MoRA) and Saudi Nusuk tariff notifications. You may
              register priority consultation interest below to receive immediate
              notification when official quotas open.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {filteredPackages.map((pkg, idx) => {
              const isSelected = selectedPackageId === pkg.id
              const visual = MAKTAB_CARD_VISUALS[pkg.maktab]
              const candidateRates = [
                pkg.pricing.quad,
                pkg.pricing.triple,
                pkg.pricing.double,
                ...(pkg.sharing && pkg.sharing > 0 ? [pkg.sharing] : []),
              ].filter((val) => Number.isFinite(val) && val > 0)
              const lowestRate =
                candidateRates.length > 0
                  ? Math.min(...candidateRates)
                  : pkg.pricing.quad

              const makkahHotel = pkg.hotels.find((h) => h.city === "Makkah")
              const madinahHotel = pkg.hotels.find((h) => h.city === "Madinah")
              const aziziaHotel = pkg.hotels.find((h) => h.city === "Azizia")

              const makkahStayLabel =
                makkahHotel?.name ??
                "Shifting stay via Azizia Executive Residence"
              const madinahStayLabel =
                madinahHotel?.name ?? "Central Markazia Madinah"
              const minaAziziaLabel = aziziaHotel?.name ?? pkg.camps

              return (
                <div
                  key={pkg.id}
                  className={cn(
                    "flex flex-col justify-between overflow-hidden rounded-2xl bg-card transition-colors motion-reduce:transition-none",
                    isSelected
                      ? "border-2 border-primary"
                      : "border border-border hover:border-primary/40"
                  )}
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-border bg-secondary">
                    <Image
                      src={visual.src}
                      alt={visual.alt}
                      fill
                      sizes="(min-width: 1280px) 24vw, (min-width: 768px) 46vw, 94vw"
                      preload={idx < 2}
                      className="object-cover"
                    />
                    <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold shadow-xs",
                          isSelected
                            ? "bg-primary text-primary-foreground"
                            : "bg-background/95 text-primary"
                        )}
                      >
                        <Tent
                          className={cn(
                            "size-3.5 shrink-0",
                            isSelected ? "text-gold" : "text-gold-text"
                          )}
                          aria-hidden="true"
                        />
                        <span>Maktab {pkg.maktab}</span>
                      </span>

                      <span className="rounded-full bg-background/95 px-2.5 py-0.5 font-mono text-xs font-medium text-primary tabular-nums shadow-xs">
                        {pkg.duration}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                    <div className="flex flex-col gap-3.5">
                      <div className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-gold-text">
                          {visual.zoneNote}
                        </span>
                        <h3 className="text-base leading-snug font-bold text-primary">
                          {pkg.title}
                        </h3>
                        <div className="flex flex-col">
                          <span className="font-mono text-xl font-bold tracking-tight text-primary tabular-nums">
                            From {formatPkr(lowestRate)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            per person, indicative
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-2 border-t border-border pt-3 text-xs leading-snug text-muted-foreground sm:text-sm">
                        <div className="flex items-start gap-2">
                          <KaabaIcon className="mt-0.5 size-4 shrink-0 text-gold-text" />
                          <span
                            className="line-clamp-2"
                            title={makkahStayLabel}
                          >
                            {makkahStayLabel}
                          </span>
                        </div>
                        <div className="flex items-start gap-2">
                          <MadinahDomeIcon className="mt-0.5 size-4 shrink-0 text-gold-text" />
                          <span
                            className="line-clamp-2"
                            title={madinahStayLabel}
                          >
                            {madinahStayLabel}
                          </span>
                        </div>
                        <div className="flex items-start gap-2">
                          <Tent
                            className="mt-0.5 size-4 shrink-0 text-gold-text"
                            aria-hidden="true"
                          />
                          <span
                            className="line-clamp-2"
                            title={minaAziziaLabel}
                          >
                            {minaAziziaLabel}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-3">
                      <div className="grid grid-cols-3 gap-1 rounded-xl bg-secondary/50 p-2 text-center">
                        {(["quad", "triple", "double"] as const).map(
                          (tierKey) => {
                            const rateVal = pkg.pricing[tierKey]
                            const shortName =
                              tierKey === "quad"
                                ? "Quad"
                                : tierKey === "triple"
                                  ? "Triple"
                                  : "Double"
                            const activeCell =
                              isSelected && selectedRoomType === tierKey
                            return (
                              <button
                                key={tierKey}
                                type="button"
                                onClick={() =>
                                  handleSelectPackage(pkg, tierKey)
                                }
                                aria-pressed={activeCell}
                                className={cn(
                                  "cursor-pointer rounded-lg border px-1 py-1.5 text-center transition-colors active:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
                                  activeCell
                                    ? "border-primary bg-background text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                                    : "border-transparent bg-background/75 text-foreground hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                                )}
                              >
                                <span className="block text-xs font-medium text-muted-foreground">
                                  {shortName}
                                </span>
                                <span className="mt-0.5 block font-mono text-xs font-bold text-primary tabular-nums">
                                  {formatCompactNumericPkr(rateVal)}
                                </span>
                                <span className="sr-only">
                                  {" "}
                                  — {pkg.title} ({formatPkr(rateVal)})
                                </span>
                              </button>
                            )
                          }
                        )}
                      </div>

                      <Button
                        type="button"
                        variant={isSelected ? "default" : "outline"}
                        onClick={() =>
                          handleSelectPackage(pkg, selectedRoomType)
                        }
                        className={cn(
                          "min-h-10 w-full cursor-pointer justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap active:opacity-90 disabled:cursor-not-allowed disabled:opacity-50",
                          isSelected
                            ? "bg-primary text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                            : "border-border bg-background text-primary hover:border-primary hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        )}
                      >
                        {isSelected ? (
                          <>
                            <Check
                              data-icon="inline-start"
                              className="size-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Selected</span>
                          </>
                        ) : (
                          <span>Select Maktab</span>
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Light Two-Column Priority Registration Card */}
        <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-border bg-card lg:grid-cols-12">
          {/* Left Panel (5 cols): Calm Warm Summary & Readiness Tabs */}
          <div className="flex flex-col justify-between gap-6 border-b border-border bg-secondary/35 p-6 sm:p-8 lg:col-span-5 lg:border-r lg:border-b-0">
            <div className="flex flex-col gap-5">
              {activePackage ? (
                <div className="flex flex-col gap-2 border-b border-border pb-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
                      Maktab {activePackage.maktab}
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">
                      Indicative estimate
                    </span>
                  </div>
                  <h3 className="text-lg leading-snug font-bold text-primary">
                    {activePackage.title}
                  </h3>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-mono text-lg font-bold text-primary tabular-nums">
                      {formatPkr(activePackage.pricing[selectedRoomType])}
                    </span>
                    <span className="text-xs text-muted-foreground capitalize">
                      per person ({selectedRoomType}, {activePackage.duration})
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5 border-b border-border pb-4">
                  <span className="w-fit rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
                    1448 AH Priority Queue
                  </span>
                  <h3 className="text-lg leading-snug font-bold text-primary">
                    Hajj 2027 Priority Consultation
                  </h3>
                </div>
              )}

              <Tabs
                value={activeGuideTab}
                onValueChange={(nextTab) => {
                  if (
                    nextTab === "inclusions" ||
                    nextTab === "documents" ||
                    nextTab === "process"
                  ) {
                    setActiveGuideTab(nextTab)
                  }
                }}
                className="gap-4"
              >
                <TabsList
                  aria-label="Hajj 2027 readiness information tabs"
                  render={({ role, "aria-label": ariaLabel, ...restProps }) => (
                    <div
                      role={role ?? "tablist"}
                      aria-label={
                        ariaLabel ?? "Hajj 2027 readiness information tabs"
                      }
                      {...restProps}
                    />
                  )}
                  className="grid h-auto w-full grid-cols-3 gap-1 rounded-xl border border-border bg-background p-1 group-data-horizontal/tabs:h-auto"
                >
                  {READINESS_TABS.map((tab) => {
                    const isActive = activeGuideTab === tab.key
                    return (
                      <TabsTrigger
                        key={tab.key}
                        value={tab.key}
                        id={`hajj-guide-tab-${tab.key}`}
                        className={cn(
                          "relative h-full min-h-9 rounded-lg border-0 bg-transparent px-2 py-1.5 text-center text-xs leading-tight font-semibold whitespace-normal transition-colors focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none sm:px-3 data-active:bg-transparent data-active:shadow-none",
                          isActive
                            ? "text-primary-foreground focus-visible:outline-gold data-active:font-bold data-active:text-primary-foreground"
                            : "text-muted-foreground hover:text-primary focus-visible:outline-primary"
                        )}
                      >
                        {isActive && (
                          <MotionPillIndicator
                            layoutId="home-hajj-readiness-tab"
                            className="absolute inset-0 rounded-lg bg-primary"
                          />
                        )}
                        <span className="relative z-10 block whitespace-normal">
                          {tab.label}
                        </span>
                      </TabsTrigger>
                    )
                  })}
                </TabsList>

                <AnimatePresence mode="wait" initial={false}>
                  {activeGuideTab === "inclusions" && (
                    <TabsContent value="inclusions">
                      <motion.div
                        key="inclusions"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: HARAMAIN_EASE }}
                        className="flex flex-col gap-3"
                      >
                        <ul className="flex flex-col gap-2.5 text-sm text-foreground">
                          {CORE_INCLUSIONS.map((item) => (
                            <li key={item} className="flex items-start gap-2.5">
                              <Check
                                className="mt-1 size-4 shrink-0 text-gold-text"
                                aria-hidden="true"
                              />
                              <span className="leading-snug">{item}</span>
                            </li>
                          ))}
                        </ul>
                      </motion.div>
                    </TabsContent>
                  )}

                  {activeGuideTab === "documents" && (
                    <TabsContent value="documents">
                      <motion.div
                        key="documents"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: HARAMAIN_EASE }}
                      >
                        <ol className="flex flex-col gap-3 text-sm">
                          {HAJJ_READINESS_DOCUMENTS.map((doc, idx) => (
                            <li
                              key={doc.title}
                              className="flex items-start gap-2.5"
                            >
                              <span className="mt-0.5 shrink-0 font-mono text-xs font-bold text-gold-text tabular-nums">
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              <div>
                                <span className="block font-semibold text-primary">
                                  {doc.title}
                                </span>
                                <p className="text-xs leading-relaxed text-muted-foreground">
                                  {doc.detail}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ol>
                      </motion.div>
                    </TabsContent>
                  )}

                  {activeGuideTab === "process" && (
                    <TabsContent value="process">
                      <motion.div
                        key="process"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: HARAMAIN_EASE }}
                      >
                        <ol className="flex flex-col gap-3.5 text-sm">
                          <li className="flex items-start gap-3">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-xs font-bold text-primary-foreground tabular-nums">
                              1
                            </span>
                            <div>
                              <span className="block font-semibold text-primary">
                                Pick a Maktab &amp; Room Type
                              </span>
                              <p className="text-xs leading-relaxed text-muted-foreground">
                                Choose your preferred Maktab (A+, A, B, or C)
                                and Quad, Triple, or Double room.
                              </p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-xs font-bold text-primary-foreground tabular-nums">
                              2
                            </span>
                            <div>
                              <span className="block font-semibold text-primary">
                                Free Family Readiness Check
                              </span>
                              <p className="text-xs leading-relaxed text-muted-foreground">
                                Our Lahore team reviews passport validity and
                                Pakistan or overseas routing.
                              </p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-xs font-bold text-primary-foreground tabular-nums">
                              3
                            </span>
                            <div>
                              <span className="block font-semibold text-primary">
                                First Notice When Quotas Open
                              </span>
                              <p className="text-xs leading-relaxed text-muted-foreground">
                                We contact you immediately once official MoRA or
                                Nusuk 2027 allocations open.
                              </p>
                            </div>
                          </li>
                        </ol>
                      </motion.div>
                    </TabsContent>
                  )}
                </AnimatePresence>
              </Tabs>
            </div>

            {/* Quiet Bottom Lahore Hajj Desk Row */}
            <div className="flex flex-col gap-2.5 border-t border-border pt-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-primary">
                  Askari 10 Lahore Hajj Desk
                </span>
                <span className="text-muted-foreground">
                  Mon to Sat, 9 AM to 8 PM PKT
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 font-mono font-semibold text-primary tabular-nums">
                <a
                  href={toTelHref(agencyWhatsapp)}
                  className="inline-flex min-h-6 items-center gap-1.5 rounded-sm hover:text-gold-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Phone
                    className="size-3.5 shrink-0 text-gold-text"
                    aria-hidden="true"
                  />
                  <span>{formatPkPhoneDisplay(agencyWhatsapp)}</span>
                </a>
                {secondaryPhone && (
                  <a
                    href={toTelHref(secondaryPhone)}
                    className="inline-flex min-h-6 items-center gap-1.5 rounded-sm hover:text-gold-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <Phone
                      className="size-3.5 shrink-0 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>{formatPkPhoneDisplay(secondaryPhone)}</span>
                  </a>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <a
                  href="#maktab-zone-comparison"
                  className="inline-flex min-h-7 items-center gap-1.5 rounded-sm text-xs font-semibold text-primary hover:text-gold-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span>Compare camp zones</span>
                  <ArrowDown className="size-3.5" aria-hidden="true" />
                </a>
                <Link
                  href="/contact"
                  className="inline-flex min-h-7 items-center rounded-sm text-xs font-semibold text-muted-foreground hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Visit Lahore Office
                </Link>
              </div>
            </div>
          </div>

          {/* Right Panel (7 cols): Human-Friendly Priority Registration Form */}
          <div
            id="hajj-reservation-card"
            tabIndex={-1}
            className="flex scroll-mt-24 flex-col gap-5 p-6 text-foreground outline-none sm:p-8 lg:col-span-7"
          >
            <AnimatePresence mode="wait" initial={false}>
              {confirmedResult ? (
                <motion.div
                  key="hajj-confirmed"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25, ease: HARAMAIN_EASE }}
                  className="flex flex-col gap-5 py-6 text-center"
                >
                  <div className="mx-auto flex size-14 items-center justify-center rounded-full border border-gold-border bg-accent/40 text-primary">
                    <CheckCircle2 className="size-8" aria-hidden="true" />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-2xl font-bold tracking-[-0.02em] text-primary">
                      Hajj 2027 Pre-Registration Dispatched
                    </h3>
                    <p className="mx-auto max-w-md text-xs text-muted-foreground sm:text-sm">
                      Your priority pre-registration for{" "}
                      <strong className="text-primary">
                        {confirmedResult.selectedPkgTitle}
                      </strong>{" "}
                      has been assigned to our Senior Hajj Director in Lahore.
                    </p>
                  </div>

                  <div className="mx-auto flex w-full max-w-sm flex-col gap-1 rounded-2xl border border-gold-border bg-secondary/70 px-5 py-4">
                    <span className="text-xs font-semibold text-gold-text">
                      Application Reference Code
                    </span>
                    <div className="font-mono text-xl font-bold text-primary tabular-nums sm:text-2xl">
                      {confirmedResult.referenceNumber}
                    </div>
                  </div>

                  <p className="mx-auto max-w-md text-xs leading-relaxed text-muted-foreground">
                    Our Hajj operations team will connect with you via WhatsApp
                    and phone to review passport validity and notify you first
                    when official MoRA and Nusuk 2027 quotas open.
                  </p>

                  <div className="flex flex-col flex-wrap items-center justify-center gap-2.5 pt-1 sm:flex-row">
                    <a
                      href={
                        confirmedResult.whatsappUrl ||
                        toWaMeUrl(
                          agencyWhatsapp,
                          `Assalam-o-Alaikum Al Ramlah Travels, I have submitted Hajj 2027 pre-registration ${confirmedResult.referenceNumber} for ${activePackage?.title ?? "Hajj 2027 Consultation"}. Please connect me with the Senior Hajj Director.`
                        )
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      data-wa-surface="hajj_pre_reg_confirmed"
                      data-wa-package={activePackage?.slug ?? undefined}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-90 motion-reduce:transition-none sm:w-auto sm:text-sm"
                    >
                      <MessageCircle className="size-4" aria-hidden="true" />
                      <span>Connect on WhatsApp</span>
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>

                    <button
                      type="button"
                      onClick={handleTrackStatus}
                      className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-gold-border bg-secondary px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none sm:w-auto"
                    >
                      <Search className="size-3.5" aria-hidden="true" />
                      <span>Track Status Live</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setConfirmedResult(null)
                        setSubmissionKey(createHajjSubmissionKey())
                      }}
                      className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-border bg-background px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none sm:w-auto"
                    >
                      New Pre-Registration
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.form
                  key="hajj-form"
                  onSubmit={onSubmit}
                  className="flex flex-col gap-5"
                  noValidate
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: HARAMAIN_EASE }}
                >
                  {/* Hidden Honeypot Trap (`T-055`) */}
                  <Controller
                    name="honeypot"
                    control={form.control}
                    render={({ field }) => (
                      <div className="sr-only" aria-hidden="true">
                        <label htmlFor="h-website">Company Website</label>
                        <input
                          id="h-website"
                          name="website"
                          type="text"
                          tabIndex={-1}
                          autoComplete="off"
                          value={field.value}
                          onChange={(e) => field.onChange(e.target.value)}
                        />
                      </div>
                    )}
                  />

                  {/* Form Header */}
                  <div className="border-b border-border pb-4">
                    <h3 className="font-heading text-xl font-bold tracking-[-0.02em] text-primary">
                      Join the Free 2027 Priority List
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Zero payment or deposit today. Our Lahore Hajj team will
                      contact you first when official 1448 AH quotas open.
                    </p>
                  </div>

                  {serverError && (
                    <Alert
                      variant="destructive"
                      role="alert"
                      className="border-destructive/40 bg-destructive/5 text-destructive"
                    >
                      <AlertCircle
                        className="text-destructive"
                        aria-hidden="true"
                      />
                      <AlertTitle className="text-destructive">
                        Pre-Registration Notice
                      </AlertTitle>
                      <AlertDescription className="text-destructive/90">
                        {serverError}
                      </AlertDescription>
                    </Alert>
                  )}

                  {/* 1. Room Type */}
                  <div className="flex flex-col gap-2">
                    <span
                      id="h-room-category-label"
                      className="text-sm font-semibold text-primary"
                    >
                      1. Room Type
                    </span>
                    <Controller
                      name="roomType"
                      control={form.control}
                      render={({ field }) => (
                        <ToggleGroup
                          multiple={false}
                          spacing={2}
                          value={[field.value]}
                          onValueChange={(vals) => {
                            const next = vals[0]
                            if (
                              next === "quad" ||
                              next === "triple" ||
                              next === "double"
                            ) {
                              field.onChange(next)
                            }
                          }}
                          aria-labelledby="h-room-category-label"
                          className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-3"
                        >
                          {(["quad", "triple", "double"] as const).map(
                            (tierKey) => (
                              <ToggleGroupItem
                                key={tierKey}
                                value={tierKey}
                                className="flex h-auto cursor-pointer flex-col items-center justify-center rounded-xl border border-border bg-background px-3 py-2.5 text-center text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/40 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-2 aria-pressed:border-primary aria-pressed:bg-accent/25 aria-pressed:text-primary data-pressed:border-2 data-pressed:border-primary data-pressed:bg-accent/25 data-pressed:text-primary motion-reduce:transition-none"
                              >
                                <span className="block text-xs font-semibold">
                                  {tierKey === "quad"
                                    ? "Quad (4-Bed)"
                                    : tierKey === "triple"
                                      ? "Triple (3-Bed)"
                                      : "Double (2-Bed)"}
                                </span>
                                {activePackage && (
                                  <span className="mt-0.5 block font-mono text-xs font-bold text-primary tabular-nums">
                                    {formatPkr(activePackage.pricing[tierKey])}
                                  </span>
                                )}
                              </ToggleGroupItem>
                            )
                          )}
                        </ToggleGroup>
                      )}
                    />
                  </div>

                  {/* 2. Travellers — Clean Compact Rows */}
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-semibold text-primary">
                      2. Travellers
                    </span>
                    <div className="divide-y divide-border rounded-xl border border-border bg-secondary/25 px-4">
                      <Controller
                        name="adults"
                        control={form.control}
                        render={({ field, fieldState }) => (
                          <div className="flex flex-col gap-1 py-2.5">
                            <div className="flex items-center justify-between gap-3">
                              <label
                                htmlFor="h-adults"
                                className="text-sm font-medium text-foreground"
                              >
                                Adults (12+ yrs)
                              </label>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label="Decrease Adults"
                                  disabled={adults <= 1}
                                  onClick={() => updateAdults(-1)}
                                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none"
                                >
                                  <Minus
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                                <input
                                  id="h-adults"
                                  type="number"
                                  min={1}
                                  max={30}
                                  value={field.value}
                                  onBlur={field.onBlur}
                                  onChange={(e) => {
                                    const raw = Number.parseInt(
                                      e.target.value,
                                      10
                                    )
                                    const next = Number.isNaN(raw)
                                      ? 1
                                      : Math.max(1, Math.min(30, raw))
                                    field.onChange(next)
                                    if (infants > next) {
                                      form.setValue("infants", next, {
                                        shouldValidate: true,
                                      })
                                    }
                                  }}
                                  aria-invalid={fieldState.invalid}
                                  className="w-10 [appearance:textfield] bg-transparent text-center font-mono text-sm font-bold text-primary tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                  required
                                />
                                <button
                                  type="button"
                                  aria-label="Increase Adults"
                                  disabled={adults >= 30}
                                  onClick={() => updateAdults(1)}
                                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none"
                                >
                                  <Plus
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </div>
                            <FieldError
                              errors={[fieldState.error]}
                              className="text-xs font-medium text-destructive"
                            />
                          </div>
                        )}
                      />

                      <Controller
                        name="children"
                        control={form.control}
                        render={({ field, fieldState }) => (
                          <div className="flex flex-col gap-1 py-2.5">
                            <div className="flex items-center justify-between gap-3">
                              <label
                                htmlFor="h-children"
                                className="text-sm font-medium text-foreground"
                              >
                                Children (2 to 11 yrs)
                              </label>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label="Decrease Children"
                                  disabled={children <= 0}
                                  onClick={() => updateChildren(-1)}
                                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none"
                                >
                                  <Minus
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                                <input
                                  id="h-children"
                                  type="number"
                                  min={0}
                                  max={20}
                                  value={field.value}
                                  onBlur={field.onBlur}
                                  onChange={(e) => {
                                    const raw = Number.parseInt(
                                      e.target.value,
                                      10
                                    )
                                    const next = Number.isNaN(raw)
                                      ? 0
                                      : Math.max(0, Math.min(20, raw))
                                    field.onChange(next)
                                  }}
                                  aria-invalid={fieldState.invalid}
                                  className="w-10 [appearance:textfield] bg-transparent text-center font-mono text-sm font-bold text-primary tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                />
                                <button
                                  type="button"
                                  aria-label="Increase Children"
                                  disabled={children >= 20}
                                  onClick={() => updateChildren(1)}
                                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none"
                                >
                                  <Plus
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </div>
                            <FieldError
                              errors={[fieldState.error]}
                              className="text-xs font-medium text-destructive"
                            />
                          </div>
                        )}
                      />

                      <Controller
                        name="infants"
                        control={form.control}
                        render={({ field, fieldState }) => (
                          <div className="flex flex-col gap-1 py-2.5">
                            <div className="flex items-center justify-between gap-3">
                              <label
                                htmlFor="h-infants"
                                className="text-sm font-medium text-foreground"
                              >
                                Infants (Under 2 yrs)
                              </label>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label="Decrease Infants"
                                  disabled={infants <= 0}
                                  onClick={() => updateInfants(-1)}
                                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none"
                                >
                                  <Minus
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                                <input
                                  id="h-infants"
                                  type="number"
                                  min={0}
                                  max={Math.min(10, adults)}
                                  value={field.value}
                                  onBlur={field.onBlur}
                                  onChange={(e) => {
                                    const raw = Number.parseInt(
                                      e.target.value,
                                      10
                                    )
                                    const next = Number.isNaN(raw)
                                      ? 0
                                      : Math.max(0, Math.min(10, adults, raw))
                                    field.onChange(next)
                                  }}
                                  aria-invalid={fieldState.invalid}
                                  className="w-10 [appearance:textfield] bg-transparent text-center font-mono text-sm font-bold text-primary tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                />
                                <button
                                  type="button"
                                  aria-label="Increase Infants"
                                  disabled={infants >= Math.min(10, adults)}
                                  onClick={() => updateInfants(1)}
                                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none"
                                >
                                  <Plus
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </div>
                            <FieldError
                              errors={[fieldState.error]}
                              className="text-xs font-medium text-destructive"
                            />
                          </div>
                        )}
                      />
                    </div>
                  </div>

                  {/* 3. Your Contact Details */}
                  <div className="flex flex-col gap-3.5 border-t border-border pt-4">
                    <span className="text-sm font-semibold text-primary">
                      3. Your Contact Details
                    </span>

                    <FieldGroup className="gap-3.5">
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                        <Controller
                          name="customerName"
                          control={form.control}
                          render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                              <FieldLabel
                                htmlFor="h-name"
                                className="text-xs font-medium text-foreground"
                              >
                                Full Name *
                              </FieldLabel>
                              <Input
                                {...field}
                                id="h-name"
                                placeholder="e.g. Tariq Mansoor"
                                aria-invalid={fieldState.invalid}
                                className="h-11 rounded-xl border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground/75 focus-visible:border-primary focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                                required
                              />
                              <FieldError
                                errors={[fieldState.error]}
                                className="text-xs font-medium text-destructive"
                              />
                            </Field>
                          )}
                        />

                        <Controller
                          name="customerCountry"
                          control={form.control}
                          render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                              <FieldLabel
                                htmlFor="h-country"
                                className="text-xs font-medium text-foreground"
                              >
                                Country *
                              </FieldLabel>
                              <Select
                                modal={false}
                                items={COUNTRY_SELECT_ITEMS}
                                value={field.value}
                                onValueChange={(nextCountry) => {
                                  if (nextCountry !== null) {
                                    field.onChange(nextCountry)
                                    const nextDefaultCity =
                                      SUGGESTED_CITIES_BY_COUNTRY[
                                        nextCountry
                                      ]?.[0] ?? ""
                                    if (nextDefaultCity) {
                                      form.setValue(
                                        "customerCity",
                                        nextDefaultCity
                                      )
                                    }
                                  }
                                }}
                              >
                                <SelectTrigger
                                  id="h-country"
                                  className="h-11 w-full rounded-xl border-border bg-background px-3.5 text-sm text-foreground focus-visible:border-primary focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[size=default]:h-11"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent alignItemWithTrigger={false}>
                                  <SelectGroup>
                                    {COUNTRY_SELECT_ITEMS.map((c) => (
                                      <SelectItem key={c.value} value={c.value}>
                                        {c.label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                              <FieldError
                                errors={[fieldState.error]}
                                className="text-xs font-medium text-destructive"
                              />
                            </Field>
                          )}
                        />

                        <Controller
                          name="customerCity"
                          control={form.control}
                          render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                              <FieldLabel
                                htmlFor="h-city"
                                className="text-xs font-medium text-foreground"
                              >
                                City *
                              </FieldLabel>
                              <Input
                                {...field}
                                id="h-city"
                                list="hajj-city-suggestions"
                                placeholder={
                                  customerCountry === "Pakistan"
                                    ? "Lahore / Karachi"
                                    : "London / Toronto"
                                }
                                aria-invalid={fieldState.invalid}
                                className="h-11 rounded-xl border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground/75 focus-visible:border-primary focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                                required
                              />
                              <datalist id="hajj-city-suggestions">
                                {citySuggestions.map((cityName) => (
                                  <option key={cityName} value={cityName} />
                                ))}
                              </datalist>
                              <FieldError
                                errors={[fieldState.error]}
                                className="text-xs font-medium text-destructive"
                              />
                            </Field>
                          )}
                        />

                        <Controller
                          name="customerPhone"
                          control={form.control}
                          render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                              <FieldLabel
                                htmlFor="h-phone"
                                className="text-xs font-medium text-foreground"
                              >
                                Phone Number *
                              </FieldLabel>
                              <Input
                                {...field}
                                id="h-phone"
                                type="tel"
                                placeholder="0327 4029701 or +44 7911 123456"
                                aria-invalid={fieldState.invalid}
                                onChange={(e) => {
                                  const val = e.target.value
                                  const prevPhone =
                                    form.getValues("customerPhone")
                                  const prevWa =
                                    form.getValues("customerWhatsapp")
                                  field.onChange(val)
                                  if (!prevWa || prevWa === prevPhone) {
                                    form.setValue("customerWhatsapp", val)
                                  }
                                }}
                                className="h-11 rounded-xl border-border bg-background px-3.5 font-mono text-sm text-foreground tabular-nums placeholder:text-muted-foreground/75 focus-visible:border-primary focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                                required
                              />
                              <FieldError
                                errors={[fieldState.error]}
                                className="text-xs font-medium text-destructive"
                              />
                            </Field>
                          )}
                        />

                        <Controller
                          name="customerWhatsapp"
                          control={form.control}
                          render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                              <FieldLabel
                                htmlFor="h-wa"
                                className="text-xs font-medium text-foreground"
                              >
                                WhatsApp Number *
                              </FieldLabel>
                              <Input
                                {...field}
                                id="h-wa"
                                type="tel"
                                placeholder="0327 4029701 or +44 7911 123456"
                                aria-invalid={fieldState.invalid}
                                className="h-11 rounded-xl border-border bg-background px-3.5 font-mono text-sm text-foreground tabular-nums placeholder:text-muted-foreground/75 focus-visible:border-primary focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                                required
                              />
                              <FieldError
                                errors={[fieldState.error]}
                                className="text-xs font-medium text-destructive"
                              />
                            </Field>
                          )}
                        />

                        <Controller
                          name="customerEmail"
                          control={form.control}
                          render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                              <FieldLabel
                                htmlFor="h-email"
                                className="text-xs font-medium text-foreground"
                              >
                                Email (Optional)
                              </FieldLabel>
                              <Input
                                {...field}
                                id="h-email"
                                type="email"
                                placeholder="tariq@example.com"
                                aria-invalid={fieldState.invalid}
                                className="h-11 rounded-xl border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground/75 focus-visible:border-primary focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                              />
                              <FieldError
                                errors={[fieldState.error]}
                                className="text-xs font-medium text-destructive"
                              />
                            </Field>
                          )}
                        />
                      </div>

                      {/* Optional Add-Ons & Notes */}
                      <div className="flex flex-col gap-3.5 border-t border-border pt-3.5">
                        <span className="text-xs font-semibold text-muted-foreground">
                          Add-ons &amp; notes (optional)
                        </span>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <Controller
                            name="includeQurbani"
                            control={form.control}
                            render={({ field }) => (
                              <label
                                htmlFor="opt-qurbani"
                                className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-secondary/25 px-3.5 py-2 text-xs transition-colors hover:border-primary/40 motion-reduce:transition-none"
                              >
                                <span className="flex items-center gap-2 font-medium text-foreground">
                                  <Checkbox
                                    id="opt-qurbani"
                                    checked={field.value}
                                    onCheckedChange={(checked) =>
                                      field.onChange(checked === true)
                                    }
                                    className="border-input focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground"
                                  />
                                  <span>Qurbani</span>
                                </span>
                                <span className="font-mono font-semibold whitespace-nowrap text-gold-text tabular-nums">
                                  {`~${formatPkr(55000)}`}
                                </span>
                              </label>
                            )}
                          />

                          <Controller
                            name="includeTrainTicket"
                            control={form.control}
                            render={({ field }) => (
                              <label
                                htmlFor="opt-train"
                                className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-secondary/25 px-3.5 py-2 text-xs transition-colors hover:border-primary/40 motion-reduce:transition-none"
                              >
                                <span className="flex items-center gap-2 font-medium text-foreground">
                                  <Checkbox
                                    id="opt-train"
                                    checked={field.value}
                                    onCheckedChange={(checked) =>
                                      field.onChange(checked === true)
                                    }
                                    className="border-input focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground"
                                  />
                                  <span>Haramain Train</span>
                                </span>
                                <span className="font-mono font-semibold whitespace-nowrap text-gold-text tabular-nums">
                                  {`~${formatPkr(61000)}`}
                                </span>
                              </label>
                            )}
                          />

                          <div className="sm:col-span-2">
                            <Controller
                              name="bloodGroup"
                              control={form.control}
                              render={({ field }) => (
                                <Select
                                  items={BLOOD_GROUP_SELECT_ITEMS}
                                  value={field.value}
                                  onValueChange={(nextVal) => {
                                    if (nextVal !== null)
                                      field.onChange(nextVal)
                                  }}
                                >
                                  <SelectTrigger
                                    id="h-blood"
                                    aria-label="Blood Group (Optional)"
                                    className="h-11 w-full rounded-xl border-border bg-background px-3 text-xs text-foreground focus-visible:border-primary focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[size=default]:h-11"
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent alignItemWithTrigger={false}>
                                    <SelectGroup>
                                      {BLOOD_GROUP_SELECT_ITEMS.map((bg) => (
                                        <SelectItem
                                          key={bg.value}
                                          value={bg.value}
                                        >
                                          {bg.label}
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  </SelectContent>
                                </Select>
                              )}
                            />
                          </div>
                        </div>

                        <Controller
                          name="notes"
                          control={form.control}
                          render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                              <FieldLabel htmlFor="h-notes" className="sr-only">
                                Notes
                              </FieldLabel>
                              <Textarea
                                {...field}
                                id="h-notes"
                                rows={2}
                                maxLength={1000}
                                placeholder="Wheelchair support, overseas flight hub, or family room notes…"
                                aria-invalid={fieldState.invalid}
                                className="min-h-14 rounded-xl border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/75 focus-visible:border-primary focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                              />
                              <FieldError
                                errors={[fieldState.error]}
                                className="text-xs font-medium text-destructive"
                              />
                            </Field>
                          )}
                        />
                      </div>
                    </FieldGroup>
                  </div>

                  <Button
                    type="submit"
                    disabled={hajjMutation.isPending}
                    className="min-h-12 w-full rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground hover:bg-primary-hover focus-visible:border-gold focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {hajjMutation.isPending && (
                      <Spinner data-icon="inline-start" aria-hidden="true" />
                    )}
                    <span>Submit Indicative Hajj 2027 Pre-Registration</span>
                  </Button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          {HAJJ_2027_REGULATORY_DISCLAIMER}
        </p>
      </div>
    </section>
  )
}
