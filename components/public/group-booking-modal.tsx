"use client"

import * as React from "react"
import { useMemo, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  MessageCircle,
  Minus,
  Plus,
  Search,
} from "lucide-react"
import { submitGroupBookingApplication } from "@/app/actions/applications"
import { useSafeQueryClient } from "@/components/providers/query-provider"
import { formatDisplayDate } from "@/lib/domain/date-formatters"
import {
  formatPkr,
  getTodayPktIso,
  normalizePublicPhone,
  toWaMeUrl,
} from "@/components/public/public-utils"
import {
  resolveInitialUmrahRoomAndAdults,
  snapAdultsForUmrahRoomTier,
} from "@/components/seo/umrah-pricing-helpers"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ButtonGroup, ButtonGroupText } from "@/components/ui/button-group"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { MIN_HOTEL_BEDS_BY_ROOM_TYPE } from "@/lib/domain/vendor-sync"
import { readStoredAttribution } from "@/lib/seo/utm"
import { formatPublicHotelDistanceLabel } from "@/lib/umrah/display-formatters"
import {
  resolveWholeRoomMultipleValidation,
  type RoomOccupancyRules,
} from "@/lib/umrah/vendor-winner-comparator"
import { cn } from "@/lib/utils"

export interface BookingModalHotelOption {
  pkgCode: string
  label: string
  makkahHotelName: string
  makkahDistance: string
  makkahShuttle?: boolean
  madinahHotelName: string
  madinahDistance: string
  madinahShuttle?: boolean
  sharingPricePkr: number
  quintPricePkr?: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  childWithoutBedPricePkr?: number
  infantPricePkr?: number
}

export interface BookingModalPackage {
  id: string
  title: string
  packageMode?: "with_flight" | "land_only"
  durationDays: number
  sharingPricePkr?: number
  quintPricePkr?: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  childWithoutBedPricePkr?: number
  infantPricePkr?: number
  roomOccupancyRulesJson?: Partial<RoomOccupancyRules> | null
  giftedInclusions?: string[]
  multiHotelOptions?: BookingModalHotelOption[]
  departures: {
    id: string
    batchCode: string
    departureDate: string
    returnDate: string
    totalSeats: number
    bookedSeats: number
    status: string
    departureCity?: { cityName: string; airportCode: string } | null
    sharingPriceOverridePkr?: number | null
    quintPriceOverridePkr?: number | null
    quadPriceOverridePkr?: number | null
    triplePriceOverridePkr?: number | null
    doublePriceOverridePkr?: number | null
    outboundFlightNumber?: string | null
    returnFlightNumber?: string | null
    flightScheduleSummary?: string | null
    baggageAllowance?: string | null
    routingNote?: string | null
  }[]
}

export type GroupRoomOccupancyTier =
  "sharing" | "quint" | "quad" | "triple" | "double"

export interface GroupRoomTierPrices {
  sharing: number
  quint?: number
  quad: number
  triple: number
  double: number
}

const GROUP_ROOM_FALLBACK_ORDER: readonly GroupRoomOccupancyTier[] = [
  "quad",
  "quint",
  "triple",
  "double",
  "sharing",
]

/**
 * Selects the preferred group occupancy tier if its PKR tariff is positive (`> 0`);
 * otherwise falls back to the first available tier in `["quad", "quint", "triple", "double", "sharing"]`
 * (or `"quad"` if all tiers are `"On Request"`).
 */
export function resolveAvailableGroupRoomType(
  prices: GroupRoomTierPrices,
  preferred?: GroupRoomOccupancyTier
): GroupRoomOccupancyTier {
  const preferredPrice = preferred ? prices[preferred] : undefined
  if (
    preferred &&
    typeof preferredPrice === "number" &&
    Number.isFinite(preferredPrice) &&
    preferredPrice > 0
  ) {
    return preferred
  }

  const firstPositive = GROUP_ROOM_FALLBACK_ORDER.find((tier) => {
    const val = prices[tier]
    return typeof val === "number" && Number.isFinite(val) && val > 0
  })
  return firstPositive ?? "quad"
}

export interface GroupBookingModalProps {
  pkg: BookingModalPackage
  selectedBatchId?: string
  defaultRoomType?: GroupRoomOccupancyTier
  trigger?: React.ReactNode
  agencyWhatsapp?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  hideTrigger?: boolean
}

function createSubmissionKey(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function formatTierOrOnRequest(price: number): string {
  return price > 0 ? formatPkr(price) : "On Request"
}

function getLowestPositiveOptionPrice(opt: BookingModalHotelOption): number {
  const positives = [
    opt.sharingPricePkr,
    opt.quintPricePkr ?? 0,
    opt.quadPricePkr,
    opt.triplePricePkr,
    opt.doublePricePkr,
  ].filter((n) => typeof n === "number" && n > 0)
  return positives.length > 0 ? Math.min(...positives) : 0
}

const groupBookingFormSchema = z
  .object({
    adults: z.number().int().min(1).max(30),
    children: z.number().int().min(0).max(20),
    childrenWithoutBed: z.number().int().min(0).max(10),
    infants: z.number().int().min(0).max(10),
    preferredArrivalDate: z
      .string()
      .trim()
      .refine(
        (v) => v.length === 0 || /^\d{4}-\d{2}-\d{2}$/.test(v),
        "Select a valid arrival date (YYYY-MM-DD)."
      ),
    ownFlightDetails: z
      .string()
      .max(300, "Own-flight details must be 300 characters or fewer."),
    customerName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(120, "Full name must not exceed 120 characters."),
    customerCity: z
      .string()
      .trim()
      .min(2, "City is required.")
      .max(100, "City cannot exceed 100 characters."),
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
        message: "Enter a valid WhatsApp phone number.",
      }),
    customerEmail: z
      .string()
      .trim()
      .refine(
        (v) => v.length === 0 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
        "Enter a valid email address or leave blank."
      ),
    specialRequests: z
      .string()
      .max(1500, "Special requests must be 1,500 characters or fewer."),
    honeypot: z.string(),
  })
  .refine((v) => v.infants <= v.adults, {
    message: "Number of infants (<2 yrs) cannot exceed accompanying adults.",
    path: ["infants"],
  })

type GroupBookingFormValues = z.infer<typeof groupBookingFormSchema>

export function GroupBookingModal({
  pkg,
  selectedBatchId,
  defaultRoomType,
  trigger,
  agencyWhatsapp = DEFAULT_COMPANY_INFO.primaryWhatsapp,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  hideTrigger = false,
}: GroupBookingModalProps) {
  const queryClient = useSafeQueryClient()
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const isControlled = controlledOpen !== undefined
  const open = isControlled ? controlledOpen : uncontrolledOpen

  const setOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(nextOpen)
      }
      controlledOnOpenChange?.(nextOpen)
    },
    [controlledOnOpenChange, isControlled]
  )

  const todayPkt = useMemo(() => getTodayPktIso(), [])
  const availableBatches = useMemo(
    () =>
      pkg.departures.filter(
        (d) =>
          (d.status === "open" || d.status === "filling_fast") &&
          d.departureDate >= todayPkt &&
          d.totalSeats - d.bookedSeats > 0
      ),
    [pkg.departures, todayPkt]
  )

  const initialSetup = useMemo(() => {
    const firstBatch =
      (selectedBatchId
        ? availableBatches.find((b) => b.id === selectedBatchId)
        : undefined) ?? availableBatches[0]
    const initialTiers: Array<{ key: GroupRoomOccupancyTier; price: number }> = [
      {
        key: "sharing",
        price:
          firstBatch?.sharingPriceOverridePkr ??
          pkg.sharingPricePkr ??
          0,
      },
      {
        key: "quint",
        price: firstBatch?.quintPriceOverridePkr ?? pkg.quintPricePkr ?? 0,
      },
      {
        key: "quad",
        price: firstBatch?.quadPriceOverridePkr ?? pkg.quadPricePkr ?? 0,
      },
      {
        key: "triple",
        price: firstBatch?.triplePriceOverridePkr ?? pkg.triplePricePkr ?? 0,
      },
      {
        key: "double",
        price: firstBatch?.doublePriceOverridePkr ?? pkg.doublePricePkr ?? 0,
      },
    ]
    const seatsCap =
      pkg.packageMode !== "land_only" && firstBatch
        ? Math.max(0, firstBatch.totalSeats - firstBatch.bookedSeats)
        : null
    return resolveInitialUmrahRoomAndAdults({
      tiers: initialTiers,
      preferredRoomType: defaultRoomType ?? null,
      preferredAdults: seatsCap === 1 ? 1 : 2,
      childrenWithBed: 0,
      roomOccupancyRules: pkg.roomOccupancyRulesJson ?? null,
      maxSeats: seatsCap,
    })
  }, [
    availableBatches,
    defaultRoomType,
    pkg.doublePricePkr,
    pkg.packageMode,
    pkg.quadPricePkr,
    pkg.quintPricePkr,
    pkg.roomOccupancyRulesJson,
    pkg.sharingPricePkr,
    pkg.triplePricePkr,
    selectedBatchId,
  ])

  const form = useForm<GroupBookingFormValues>({
    resolver: zodResolver(groupBookingFormSchema),
    defaultValues: {
      adults: initialSetup.adults,
      children: 0,
      childrenWithoutBed: 0,
      infants: 0,
      preferredArrivalDate: "",
      ownFlightDetails: "",
      customerName: "",
      customerPhone: "",
      customerWhatsapp: "",
      customerCity: "Lahore",
      customerEmail: "",
      specialRequests: "",
      honeypot: "",
    },
  })

  const [serverError, setServerError] = useState<string | null>(null)
  const [submissionKey, setSubmissionKey] = useState(() =>
    createSubmissionKey("grp")
  )
  const [successResult, setSuccessResult] = useState<{
    referenceNumber: string
    grandTotalPkr: number
    whatsappUrl?: string
  } | null>(null)

  const batchSelectItems = useMemo(
    () =>
      availableBatches.map((d) => {
        const seatsLeft = d.totalSeats - d.bookedSeats
        return {
          value: d.id,
          label: `${d.batchCode}: ${d.departureCity?.cityName || "Pakistan"} (${formatDisplayDate(d.departureDate)} to ${formatDisplayDate(d.returnDate)}), ${seatsLeft} ${seatsLeft === 1 ? "seat" : "seats"} left`,
        }
      }),
    [availableBatches]
  )

  const [userBatchId, setUserBatchId] = useState<string | null>(null)
  const [selectedHotelOptionCode, setSelectedHotelOptionCode] =
    useState<string>("__standard__")
  const [userRoomType, setUserRoomType] =
    useState<GroupRoomOccupancyTier | null>(null)

  const adults = useWatch({ control: form.control, name: "adults" })
  const children = useWatch({ control: form.control, name: "children" })
  const childrenWithoutBed = useWatch({
    control: form.control,
    name: "childrenWithoutBed",
  })
  const infants = useWatch({ control: form.control, name: "infants" })

  const isLandOnly = pkg.packageMode === "land_only"
  const activeBatchId =
    userBatchId && availableBatches.some((b) => b.id === userBatchId)
      ? userBatchId
      : selectedBatchId &&
          availableBatches.some((b) => b.id === selectedBatchId)
        ? selectedBatchId
        : (availableBatches[0]?.id ?? "")

  const activeBatch =
    availableBatches.find((d) => d.id === activeBatchId) ?? availableBatches[0]
  const remainingSeats = activeBatch
    ? activeBatch.totalSeats - activeBatch.bookedSeats
    : 0
  const effectiveHotelCode =
    selectedHotelOptionCode === "__standard__" ? "" : selectedHotelOptionCode

  const matchedHotelOption = useMemo(
    () =>
      pkg.multiHotelOptions?.find(
        (opt) =>
          opt.pkgCode === effectiveHotelCode || opt.label === effectiveHotelCode
      ) ?? null,
    [pkg.multiHotelOptions, effectiveHotelCode]
  )
  const rawCwbRate =
    matchedHotelOption?.childWithoutBedPricePkr &&
    matchedHotelOption.childWithoutBedPricePkr > 0
      ? matchedHotelOption.childWithoutBedPricePkr
      : pkg.childWithoutBedPricePkr && pkg.childWithoutBedPricePkr > 0
        ? pkg.childWithoutBedPricePkr
        : 0
  const childWithoutBedRate = rawCwbRate
  const hasChildWithoutBedOption = childWithoutBedRate > 0
  const effectiveChildrenWithoutBed = hasChildWithoutBedOption
    ? childrenWithoutBed
    : 0
  const hotelBedCount = adults + children
  const partySeatCount = adults + children + effectiveChildrenWithoutBed
  const totalPassports = partySeatCount + infants
  const isOverCapacity =
    !isLandOnly && activeBatch ? partySeatCount > remainingSeats : false

  // OD-09b: Preserve 0-value tiers as 0 ("On Request") instead of masking with quadPricePkr
  const sharingTierRate = matchedHotelOption
    ? matchedHotelOption.sharingPricePkr
    : activeBatch?.sharingPriceOverridePkr !== null &&
        activeBatch?.sharingPriceOverridePkr !== undefined
      ? activeBatch.sharingPriceOverridePkr
      : pkg.sharingPricePkr !== undefined
        ? pkg.sharingPricePkr
        : pkg.quadPricePkr

  const quintTierRate = matchedHotelOption
    ? (matchedHotelOption.quintPricePkr ?? 0)
    : (activeBatch?.quintPriceOverridePkr ?? pkg.quintPricePkr ?? 0)

  const quadTierRate = matchedHotelOption
    ? matchedHotelOption.quadPricePkr
    : (activeBatch?.quadPriceOverridePkr ?? pkg.quadPricePkr)

  const tripleTierRate = matchedHotelOption
    ? matchedHotelOption.triplePricePkr
    : (activeBatch?.triplePriceOverridePkr ?? pkg.triplePricePkr)

  const doubleTierRate = matchedHotelOption
    ? matchedHotelOption.doublePricePkr
    : (activeBatch?.doublePriceOverridePkr ?? pkg.doublePricePkr)

  const roomType = resolveAvailableGroupRoomType(
    {
      sharing: sharingTierRate,
      quint: quintTierRate,
      quad: quadTierRate,
      triple: tripleTierRate,
      double: doubleTierRate,
    },
    userRoomType ?? defaultRoomType
  )

  let pricePerPerson = quadTierRate
  if (roomType === "sharing") pricePerPerson = sharingTierRate
  else if (roomType === "quint") pricePerPerson = quintTierRate
  else if (roomType === "quad") pricePerPerson = quadTierRate
  else if (roomType === "triple") pricePerPerson = tripleTierRate
  else pricePerPerson = doubleTierRate

  const infantPrice =
    matchedHotelOption?.infantPricePkr && matchedHotelOption.infantPricePkr > 0
      ? matchedHotelOption.infantPricePkr
      : pkg.infantPricePkr && pkg.infantPricePkr > 0
        ? pkg.infantPricePkr
        : 0
  const hasUnpricedInfant = infants > 0 && infantPrice <= 0
  const minBedsRequired = MIN_HOTEL_BEDS_BY_ROOM_TYPE[roomType]
  const roomValidation = resolveWholeRoomMultipleValidation(
    roomType,
    hotelBedCount,
    pkg.roomOccupancyRulesJson ?? null
  )
  const isRoomOccupancyInvalid = pricePerPerson > 0 && !roomValidation.valid
  const snappedValidAdults = snapAdultsForUmrahRoomTier({
    roomType,
    desiredAdults: adults,
    childrenWithBed: children,
    roomOccupancyRules: pkg.roomOccupancyRulesJson ?? null,
    maxSeats: !isLandOnly && remainingSeats > 0 ? remainingSeats : null,
  })
  const estimatedTotal =
    Math.max(0, pricePerPerson) * hotelBedCount +
    effectiveChildrenWithoutBed * childWithoutBedRate +
    infants * infantPrice

  function updateAdults(delta: number) {
    const nextAdults = Math.max(1, Math.min(30, adults + delta))
    form.setValue("adults", nextAdults, { shouldValidate: true })
    if (infants > nextAdults) {
      form.setValue("infants", nextAdults, { shouldValidate: true })
    }
    setSubmissionKey(createSubmissionKey("grp"))
  }

  function updateChildren(delta: number) {
    const next = Math.max(0, Math.min(20, children + delta))
    form.setValue("children", next, { shouldValidate: true })
    setSubmissionKey(createSubmissionKey("grp"))
  }

  function updateChildrenWithoutBed(delta: number) {
    if (!hasChildWithoutBedOption) return
    const next = Math.max(0, Math.min(10, childrenWithoutBed + delta))
    form.setValue("childrenWithoutBed", next, { shouldValidate: true })
    setSubmissionKey(createSubmissionKey("grp"))
  }

  function updateInfants(delta: number) {
    const next = Math.max(0, Math.min(10, adults, infants + delta))
    form.setValue("infants", next, { shouldValidate: true })
    setSubmissionKey(createSubmissionKey("grp"))
  }

  const bookingMutation = useMutation(
    {
      mutationFn: async (values: GroupBookingFormValues) =>
        submitGroupBookingApplication({
          clientSubmissionId: submissionKey,
          honeypot: values.honeypot,
          attribution: readStoredAttribution(),
          groupPackageId: pkg.id,
          groupDepartureId: activeBatch?.id || undefined,
          roomOccupancyTier: roomType,
          selectedHotelOptionCode: effectiveHotelCode || undefined,
          ...(isLandOnly
            ? {
                preferredArrivalDate:
                  values.preferredArrivalDate.trim() || null,
                ownFlightDetails: values.ownFlightDetails.trim() || null,
              }
            : {}),
          passengers: {
            adults: values.adults,
            children: values.children,
            childrenWithoutBed: effectiveChildrenWithoutBed,
            infants: values.infants,
          },
          contact: {
            customerName: values.customerName.trim(),
            customerPhone: values.customerPhone.trim(),
            customerWhatsapp: (
              values.customerWhatsapp || values.customerPhone
            ).trim(),
            customerCity: values.customerCity.trim(),
            customerEmail: values.customerEmail.trim() || undefined,
            specialRequests: values.specialRequests.trim() || undefined,
          },
          specialRequests: values.specialRequests.trim() || undefined,
        }),
      onSuccess: (res) => {
        if (!res.success || !res.referenceNumber) {
          const message =
            res.error ||
            "Unable to reserve group seats. Please verify your details and try again."
          setServerError(message)
          if (res.fieldErrors) {
            const fieldMap: Record<string, keyof GroupBookingFormValues> = {
              "contact.customerName": "customerName",
              "contact.customerCity": "customerCity",
              "contact.customerPhone": "customerPhone",
              "contact.customerWhatsapp": "customerWhatsapp",
              "contact.customerEmail": "customerEmail",
              specialRequests: "specialRequests",
            }
            for (const [key, msg] of Object.entries(res.fieldErrors)) {
              const target = fieldMap[key]
              if (target) {
                form.setError(target, { message: msg })
              }
            }
          }
          toast.add({
            title: "Reservation Could Not Proceed",
            description: message,
            type: "error",
          })
          return
        }

        setServerError(null)
        setSuccessResult({
          referenceNumber: res.referenceNumber,
          grandTotalPkr:
            res.grandTotalPkr ?? res.estimatedTotalPkr ?? estimatedTotal,
          whatsappUrl: res.whatsappUrl,
        })
        toast.add({
          title: "Group Booking Recorded",
          description: `Reference ${res.referenceNumber} logged for ${pkg.title}.`,
          type: "success",
        })
      },
      onError: (err) => {
        const message =
          err instanceof Error
            ? err.message
            : "Failed to submit group booking. Please try again."
        setServerError(message)
        toast.add({
          title: "Submission Error",
          description: message,
          type: "error",
        })
      },
    },
    queryClient
  )

  const onSubmit = form.handleSubmit((values) => {
    if (
      bookingMutation.isPending ||
      isOverCapacity ||
      isRoomOccupancyInvalid ||
      (!isLandOnly && !activeBatch) ||
      pricePerPerson <= 0
    ) {
      return
    }
    setServerError(null)
    bookingMutation.mutate(values)
  })

  function handleReset() {
    setSuccessResult(null)
    setServerError(null)
    form.clearErrors()
    form.setValue("childrenWithoutBed", 0)
    setUserBatchId(null)
    setUserRoomType(null)
    setSelectedHotelOptionCode("__standard__")
    setSubmissionKey(createSubmissionKey("grp"))
    setOpen(false)
  }

  function handleTrackStatus() {
    const refCode = successResult?.referenceNumber ?? ""
    setOpen(false)
    const element = document.getElementById("track-status")
    if (element) {
      if (refCode && typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("alramlah:prefill-tracker", {
            detail: { referenceNumber: refCode },
          })
        )
      }
      setTimeout(() => {
        element.scrollIntoView({ behavior: "smooth" })
      }, 100)
      return
    }
    const targetUrl = refCode
      ? `/track?trackRef=${encodeURIComponent(refCode)}`
      : "/track"
    if (typeof window !== "undefined") {
      window.location.assign(targetUrl)
    }
  }

  const standardSharingRate =
    activeBatch?.sharingPriceOverridePkr !== null &&
    activeBatch?.sharingPriceOverridePkr !== undefined
      ? activeBatch.sharingPriceOverridePkr
      : pkg.sharingPricePkr !== undefined
        ? pkg.sharingPricePkr
        : pkg.quadPricePkr
  const standardQuadRate = activeBatch?.quadPriceOverridePkr ?? pkg.quadPricePkr
  const standardFallbackPositive = [
    standardSharingRate,
    activeBatch?.quintPriceOverridePkr ?? pkg.quintPricePkr ?? 0,
    standardQuadRate,
    activeBatch?.triplePriceOverridePkr ?? pkg.triplePricePkr,
    activeBatch?.doublePriceOverridePkr ?? pkg.doublePricePkr,
  ].filter((n) => typeof n === "number" && n > 0)

  const roomTiers = [
    {
      key: "sharing" as const,
      label: "Sharing Bed",
      rate: sharingTierRate,
    },
    {
      key: "quint" as const,
      label: "Quint (5-Bed)",
      rate: quintTierRate,
    },
    {
      key: "quad" as const,
      label: "Quad (4-Bed)",
      rate: quadTierRate,
    },
    {
      key: "triple" as const,
      label: "Triple (3-Bed)",
      rate: tripleTierRate,
    },
    {
      key: "double" as const,
      label: "Double (2-Bed)",
      rate: doubleTierRate,
    },
  ] as const

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) {
          setServerError(null)
          form.clearErrors()
          form.setValue("childrenWithoutBed", 0)
          setUserBatchId(null)
          setUserRoomType(null)
          setSelectedHotelOptionCode("__standard__")
        }
      }}
    >
      {!hideTrigger && (
        <DialogTrigger
          render={
            trigger ? (
              (trigger as React.ReactElement)
            ) : (
              <Button className="w-full bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm">
                Book Package Seats
              </Button>
            )
          }
        />
      )}
      <DialogContent className="max-h-[92vh] overflow-y-auto border border-border bg-card sm:max-w-xl">
        {successResult ? (
          <div className="flex flex-col gap-6 py-6 text-center">
            <div className="mx-auto flex size-14 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-primary">
              <CheckCircle2 className="size-8" aria-hidden="true" />
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="font-heading text-2xl font-bold text-foreground">
                Group Booking Inquiry Recorded!
              </h3>
              <p className="text-sm text-muted-foreground">
                Your provisional reservation request on{" "}
                <strong>{pkg.title}</strong> is queued for ticketing
                confirmation.
              </p>
            </div>

            <div className="mx-auto flex w-full max-w-sm flex-col gap-2 rounded-xl border border-gold-border bg-accent/45 p-4">
              <span className="text-xs font-semibold text-gold-text">
                Booking Reference Code
              </span>
              <div className="font-mono text-2xl font-extrabold tracking-tight text-foreground tabular-nums">
                {successResult.referenceNumber}
              </div>
              <div className="flex justify-between border-t border-border/80 pt-1 text-xs text-muted-foreground">
                <span>Total Estimated Cost:</span>
                <span className="font-mono font-bold text-primary tabular-nums">
                  {successResult.grandTotalPkr > 0
                    ? `${formatPkr(successResult.grandTotalPkr)}${hasUnpricedInfant ? " (Excl. On-Request Infant Fare)" : ""}`
                    : "Pending Supplement Quote"}
                </span>
              </div>
            </div>

            <p className="mx-auto max-w-md text-xs text-muted-foreground">
              Our dedicated Lahore ticketing concierge will contact you within
              24 hours to verify passport copies and confirm seat deposit.
            </p>

            <div className="mx-auto flex w-full max-w-sm flex-col gap-2.5 pt-2">
              <a
                href={
                  successResult.whatsappUrl ||
                  toWaMeUrl(
                    agencyWhatsapp,
                    `Assalam-o-Alaikum Al Ramlah Travels, I submitted group booking ${successResult.referenceNumber} for ${pkg.title}. Please guide me on deposit verification and passport submission.`
                  )
                }
                target="_blank"
                rel="noopener noreferrer"
                data-wa-surface="group_booking_modal_confirmed"
                data-wa-city={
                  activeBatch?.departureCity?.airportCode ?? undefined
                }
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-xs font-semibold whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transition-none sm:text-sm"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                <span>Instant WhatsApp Concierge</span>
              </a>
              <Button
                type="button"
                variant="outline"
                onClick={handleTrackStatus}
                className="min-h-10 w-full border-border bg-background text-xs font-semibold text-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm"
              >
                <Search
                  data-icon="inline-start"
                  className="text-gold-text"
                  aria-hidden="true"
                />
                <span>Track Application Status Live</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={handleReset}
                className="min-h-9 w-full text-xs text-muted-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Close Window
              </Button>
            </div>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Book Group Pilgrimage Seats</DialogTitle>
              <DialogDescription>
                {pkg.title} · {pkg.durationDays} Days Itinerary
              </DialogDescription>
            </DialogHeader>

            {serverError && (
              <Alert
                role="alert"
                variant="destructive"
                className="border-destructive/35 bg-destructive/10 text-destructive"
              >
                <AlertCircle aria-hidden="true" />
                <AlertTitle>Reservation Notice</AlertTitle>
                <AlertDescription>{serverError}</AlertDescription>
              </Alert>
            )}

            <form
              onSubmit={onSubmit}
              className="flex flex-col gap-4 py-2"
              noValidate
            >
              {/* Hidden Honeypot Trap (`T-055`) */}
              <Controller
                name="honeypot"
                control={form.control}
                render={({ field }) => (
                  <div className="sr-only" aria-hidden="true">
                    <label htmlFor={`gb-website-${pkg.id}`}>
                      Company Website
                    </label>
                    <input
                      id={`gb-website-${pkg.id}`}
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

              {/* Batch Selector (or Land-Only Flexible Ground Package Banner) */}
              {isLandOnly && availableBatches.length === 0 ? (
                <div className="rounded-xl border border-border bg-secondary/65 p-3 text-xs text-foreground">
                  <span className="block font-semibold text-primary">
                    Land-Only Umrah Package (Flights Excluded)
                  </span>
                  <span className="mt-0.5 block text-muted-foreground">
                    Covers Saudi Umrah e-visa, Makkah &amp; Madinah hotels, and
                    ground transfers for your chosen arrival dates.
                  </span>
                </div>
              ) : (
                <Field>
                  <FieldLabel htmlFor="gb-batch">
                    Select Departure Batch
                  </FieldLabel>
                  <Select
                    items={batchSelectItems}
                    value={activeBatch?.id ?? ""}
                    onValueChange={(nextId) => {
                      if (nextId !== null) {
                        setUserBatchId(nextId)
                        setSubmissionKey(createSubmissionKey("grp"))
                      }
                    }}
                  >
                    <SelectTrigger
                      id="gb-batch"
                      className="min-h-10 w-full bg-background px-3 text-sm text-foreground data-[size=default]:h-10"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {batchSelectItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  {activeBatch && (
                    <div className="flex items-center justify-between pt-0.5 text-xs text-muted-foreground">
                      <span>
                        Gateway:{" "}
                        {activeBatch.departureCity?.cityName || "Pakistan"}
                        {activeBatch.departureCity?.airportCode
                          ? ` (${activeBatch.departureCity.airportCode})`
                          : ""}
                      </span>
                      <span
                        className={cn(
                          "font-semibold tabular-nums",
                          remainingSeats <= 5
                            ? "text-destructive"
                            : "text-primary"
                        )}
                      >
                        {remainingSeats} seats available on this flight
                      </span>
                    </div>
                  )}
                </Field>
              )}

              {/* Selectable Multi-Hotel Tier Options (`T-054` & `OD-09b`) */}
              {pkg.multiHotelOptions && pkg.multiHotelOptions.length > 0 && (
                <FieldSet>
                  <FieldLegend
                    variant="label"
                    className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
                  >
                    <Building2
                      className="size-3.5 text-primary"
                      aria-hidden="true"
                    />
                    <span>Choose Hotel Package Option</span>
                  </FieldLegend>
                  <RadioGroup
                    value={selectedHotelOptionCode}
                    onValueChange={(nextVal) => {
                      if (typeof nextVal === "string") {
                        setSelectedHotelOptionCode(nextVal)
                        setSubmissionKey(createSubmissionKey("grp"))
                      }
                    }}
                    className="gap-2"
                  >
                    <FieldLabel
                      htmlFor={`gb-hotel-std-${pkg.id}`}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-card p-2.5 text-xs font-normal transition-colors hover:bg-secondary/50 motion-reduce:transition-none"
                    >
                      <div className="flex items-center gap-2.5">
                        <RadioGroupItem
                          id={`gb-hotel-std-${pkg.id}`}
                          value="__standard__"
                        />
                        <span className="font-semibold text-foreground">
                          Standard Featured Package Hotels
                        </span>
                      </div>
                      <span className="font-mono font-bold text-primary tabular-nums">
                        {standardQuadRate > 0
                          ? `Quad ${formatPkr(standardQuadRate)}`
                          : standardFallbackPositive.length > 0
                            ? `From ${formatPkr(Math.min(...standardFallbackPositive))}`
                            : "On Request"}
                      </span>
                    </FieldLabel>

                    {pkg.multiHotelOptions.map((opt) => {
                      const codeKey = opt.pkgCode || opt.label
                      const lowestOptPrice = getLowestPositiveOptionPrice(opt)
                      const isAllZero = lowestOptPrice <= 0
                      const radioId = `gb-hotel-${pkg.id}-${codeKey.replace(/[^a-zA-Z0-9_-]/g, "")}`
                      const makkahDist = formatPublicHotelDistanceLabel(
                        opt.makkahDistance
                      )
                      const madinahDist = formatPublicHotelDistanceLabel(
                        opt.madinahDistance
                      )
                      return (
                        <FieldLabel
                          key={codeKey}
                          htmlFor={radioId}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-xl border p-2.5 text-xs font-normal transition-colors motion-reduce:transition-none",
                            isAllZero
                              ? "cursor-not-allowed border-border/80 bg-muted/40"
                              : "cursor-pointer border-border bg-card hover:bg-secondary/50"
                          )}
                        >
                          <div className="flex items-start gap-2.5">
                            <RadioGroupItem
                              id={radioId}
                              value={codeKey}
                              disabled={isAllZero}
                              className="mt-0.5"
                            />
                            <div>
                              <span className="block font-bold text-foreground">
                                {opt.label}
                              </span>
                              <span className="block text-xs text-muted-foreground">
                                {opt.makkahHotelName}
                                {makkahDist ? ` (${makkahDist})` : ""} and{" "}
                                {opt.madinahHotelName}
                                {madinahDist ? ` (${madinahDist})` : ""}
                              </span>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono font-bold text-primary tabular-nums">
                            {opt.quadPricePkr > 0
                              ? `Quad ${formatPkr(opt.quadPricePkr)}`
                              : lowestOptPrice > 0
                                ? `From ${formatPkr(lowestOptPrice)}`
                                : "On Request"}
                          </span>
                        </FieldLabel>
                      )
                    })}
                  </RadioGroup>
                </FieldSet>
              )}

              {/* Room Sharing Tier (`OD-09b`: <=0 renders "On Request" & disables selection) */}
              <div className="flex flex-col gap-1.5">
                <span
                  id={`gb-room-tier-label-${pkg.id}`}
                  className="text-xs font-semibold text-foreground"
                >
                  Select Room Sharing Tier
                </span>
                <ToggleGroup
                  multiple={false}
                  spacing={2}
                  value={[roomType]}
                  onValueChange={(vals) => {
                    const next = vals[0] as GroupRoomOccupancyTier | undefined
                    if (next) {
                      const found = roomTiers.find((t) => t.key === next)
                      if (found && found.rate > 0) {
                        setUserRoomType(next)
                        const nextAdults = snapAdultsForUmrahRoomTier({
                          roomType: next,
                          desiredAdults: adults,
                          childrenWithBed: children,
                          roomOccupancyRules:
                            pkg.roomOccupancyRulesJson ?? null,
                          maxSeats:
                            !isLandOnly && remainingSeats > 0
                              ? remainingSeats
                              : null,
                        })
                        if (nextAdults !== adults) {
                          form.setValue("adults", nextAdults, {
                            shouldValidate: true,
                          })
                          if (infants > nextAdults) {
                            form.setValue("infants", nextAdults, {
                              shouldValidate: true,
                            })
                          }
                        }
                        setSubmissionKey(createSubmissionKey("grp"))
                      }
                    }
                  }}
                  aria-labelledby={`gb-room-tier-label-${pkg.id}`}
                  className="grid w-full grid-cols-2 sm:grid-cols-3"
                >
                  {roomTiers.map((item) => {
                    const isZeroTier = item.rate <= 0
                    return (
                      <ToggleGroupItem
                        key={item.key}
                        value={item.key}
                        disabled={isZeroTier}
                        className="flex h-auto min-h-14 flex-col items-center justify-center rounded-xl border border-border bg-card p-2.5 text-center text-muted-foreground transition-colors hover:bg-secondary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:bg-muted/40 disabled:opacity-65 aria-pressed:border-primary aria-pressed:bg-primary/5 data-pressed:border-primary data-pressed:bg-primary/5 data-pressed:text-foreground data-pressed:ring-2 data-pressed:ring-primary/30 motion-reduce:transition-none"
                      >
                        <span className="block text-xs font-bold text-foreground">
                          {item.label}
                        </span>
                        <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                          {formatTierOrOnRequest(item.rate)}
                        </span>
                      </ToggleGroupItem>
                    )
                  })}
                </ToggleGroup>
              </div>

              {/* Passenger Demographics */}
              <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-secondary/45 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-muted-foreground tabular-nums">
                  <span>Passenger Demographics</span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>Beds: {hotelBedCount}</span>
                    {!isLandOnly ? <span>Seats: {partySeatCount}</span> : null}
                    <span>Passports: {totalPassports}</span>
                  </span>
                </div>
                <div
                  className={cn(
                    "grid grid-cols-1 gap-3",
                    hasChildWithoutBedOption
                      ? "sm:grid-cols-2"
                      : "sm:grid-cols-3"
                  )}
                >
                  <div className="flex flex-col justify-between gap-1.5 rounded-lg bg-card p-2.5">
                    <div>
                      <span className="block text-xs font-semibold text-foreground">
                        Adults (12+ yrs)
                      </span>
                      {hasChildWithoutBedOption && pricePerPerson > 0 ? (
                        <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                          {formatPkr(pricePerPerson)}{" "}
                          {isLandOnly ? "(1 bed)" : "(1 bed, 1 seat)"}
                        </span>
                      ) : null}
                    </div>
                    <ButtonGroup
                      aria-label="Adults count"
                      className="w-full justify-between"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Decrease adults"
                        disabled={adults <= 1}
                        onClick={() => updateAdults(-1)}
                        className="min-h-8 min-w-8"
                      >
                        <Minus aria-hidden="true" />
                      </Button>
                      <ButtonGroupText className="flex-1 justify-center bg-card font-mono text-sm font-bold text-primary tabular-nums">
                        {adults}
                      </ButtonGroupText>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Increase adults"
                        disabled={adults >= 30}
                        onClick={() => updateAdults(1)}
                        className="min-h-8 min-w-8"
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </ButtonGroup>
                  </div>

                  <div className="flex flex-col justify-between gap-1.5 rounded-lg bg-card p-2.5">
                    <div>
                      <span className="block text-xs font-semibold text-foreground">
                        {hasChildWithoutBedOption
                          ? "Children (With Bed, 2-11)"
                          : "Children (2 to 11 yrs)"}
                      </span>
                      {hasChildWithoutBedOption && pricePerPerson > 0 ? (
                        <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                          {formatPkr(pricePerPerson)}{" "}
                          {isLandOnly ? "(1 bed)" : "(1 bed, 1 seat)"}
                        </span>
                      ) : null}
                    </div>
                    <ButtonGroup
                      aria-label="Children count"
                      className="w-full justify-between"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Decrease children"
                        disabled={children <= 0}
                        onClick={() => updateChildren(-1)}
                        className="min-h-8 min-w-8"
                      >
                        <Minus aria-hidden="true" />
                      </Button>
                      <ButtonGroupText className="flex-1 justify-center bg-card font-mono text-sm font-bold text-primary tabular-nums">
                        {children}
                      </ButtonGroupText>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Increase children"
                        disabled={children >= 20}
                        onClick={() => updateChildren(1)}
                        className="min-h-8 min-w-8"
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </ButtonGroup>
                  </div>

                  {hasChildWithoutBedOption ? (
                    <div className="flex flex-col justify-between gap-1.5 rounded-lg bg-card p-2.5">
                      <div>
                        <span className="block text-xs font-semibold text-foreground">
                          Children (No Bed, 2-11 yrs)
                        </span>
                        <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                          {formatPkr(childWithoutBedRate)} (0 beds, 1 seat)
                        </span>
                      </div>
                      <ButtonGroup
                        aria-label="Children without bed count"
                        className="w-full justify-between"
                      >
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          aria-label="Decrease children without bed"
                          disabled={childrenWithoutBed <= 0}
                          onClick={() => updateChildrenWithoutBed(-1)}
                          className="min-h-8 min-w-8"
                        >
                          <Minus aria-hidden="true" />
                        </Button>
                        <ButtonGroupText className="flex-1 justify-center bg-card font-mono text-sm font-bold text-primary tabular-nums">
                          {childrenWithoutBed}
                        </ButtonGroupText>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          aria-label="Increase children without bed"
                          disabled={childrenWithoutBed >= 10}
                          onClick={() => updateChildrenWithoutBed(1)}
                          className="min-h-8 min-w-8"
                        >
                          <Plus aria-hidden="true" />
                        </Button>
                      </ButtonGroup>
                    </div>
                  ) : null}

                  <div className="flex flex-col justify-between gap-1.5 rounded-lg bg-card p-2.5">
                    <div>
                      <span className="block text-xs font-semibold text-foreground">
                        Infants (&lt;2 yrs)
                      </span>
                      {hasChildWithoutBedOption ? (
                        <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                          {infantPrice > 0
                            ? formatPkr(infantPrice)
                            : "On Request"}{" "}
                          {isLandOnly ? "(0 beds)" : "(0 beds, 0 seats)"}
                        </span>
                      ) : null}
                    </div>
                    <ButtonGroup
                      aria-label="Infants count"
                      className="w-full justify-between"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Decrease infants"
                        disabled={infants <= 0}
                        onClick={() => updateInfants(-1)}
                        className="min-h-8 min-w-8"
                      >
                        <Minus aria-hidden="true" />
                      </Button>
                      <ButtonGroupText className="flex-1 justify-center bg-card font-mono text-sm font-bold text-primary tabular-nums">
                        {infants}
                      </ButtonGroupText>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Increase infants"
                        disabled={infants >= Math.min(10, adults)}
                        onClick={() => updateInfants(1)}
                        className="min-h-8 min-w-8"
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </ButtonGroup>
                  </div>
                </div>

                {isOverCapacity && (
                  <Alert
                    variant="destructive"
                    className="border-destructive/35 bg-destructive/10 text-destructive"
                  >
                    <AlertCircle aria-hidden="true" />
                    <AlertTitle>Exceeds Available Seats</AlertTitle>
                    <AlertDescription>
                      Requested {partySeatCount} seat(s) exceeds the{" "}
                      {remainingSeats} available on this batch (infants require
                      0 seats).
                    </AlertDescription>
                  </Alert>
                )}

                {isRoomOccupancyInvalid && (
                  <Alert className="border-status-warning-border bg-status-warning-bg text-foreground">
                    <AlertCircle
                      className="text-status-warning"
                      aria-hidden="true"
                    />
                    <AlertTitle className="text-status-warning">
                      Room Occupancy Rule ({roomType.toUpperCase()})
                    </AlertTitle>
                    <AlertDescription className="flex flex-col gap-2 text-xs text-foreground tabular-nums">
                      <span>
                        {roomValidation.message ??
                          `Private ${roomType.toUpperCase()} rooms require at least ${minBedsRequired} bed-occupying pilgrims (currently ${hotelBedCount}).`}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            form.setValue("adults", snappedValidAdults, {
                              shouldValidate: true,
                            })
                            setSubmissionKey(createSubmissionKey("grp"))
                          }}
                          className="min-h-8 border-primary/40 bg-card text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
                        >
                          Adjust to {snappedValidAdults} Adult
                          {snappedValidAdults === 1 ? "" : "s"}
                        </Button>
                        {sharingTierRate > 0 && roomType !== "sharing" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setUserRoomType("sharing")
                              setSubmissionKey(createSubmissionKey("grp"))
                            }}
                            className="min-h-8 border-gold-border bg-card text-xs font-semibold text-primary hover:bg-secondary"
                          >
                            Switch to Sharing ({formatPkr(sharingTierRate)})
                          </Button>
                        ) : null}
                      </div>
                    </AlertDescription>
                  </Alert>
                )}
              </div>

              {isLandOnly ? (
                <div className="flex flex-col gap-3 rounded-xl border border-gold-border/60 bg-secondary/55 p-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-bold text-primary">
                      Land-Only Arrival &amp; Own-Flight Details
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Share your planned KSA arrival date so our Makkah/Madinah
                      hotel and transfer desk can prepare your vouchers.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Controller
                      name="preferredArrivalDate"
                      control={form.control}
                      render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <FieldLabel htmlFor="gb-arrival-date">
                            Preferred Arrival Date
                          </FieldLabel>
                          <Input
                            {...field}
                            id="gb-arrival-date"
                            type="date"
                            min={todayPkt}
                            aria-invalid={fieldState.invalid}
                            className="bg-card font-mono tabular-nums"
                          />
                          <FieldError errors={[fieldState.error]} />
                        </Field>
                      )}
                    />
                    <Controller
                      name="ownFlightDetails"
                      control={form.control}
                      render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <FieldLabel htmlFor="gb-own-flight">
                            Own-Flight Details (Optional)
                          </FieldLabel>
                          <Input
                            {...field}
                            id="gb-own-flight"
                            placeholder="e.g. SV-735 arriving JED 08:15"
                            aria-invalid={fieldState.invalid}
                            className="bg-card"
                          />
                          <FieldError errors={[fieldState.error]} />
                        </Field>
                      )}
                    />
                  </div>
                </div>
              ) : null}

              {/* Pilgrim Contact Info */}
              <FieldGroup className="gap-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Controller
                    name="customerName"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="gb-name">
                          Lead Pilgrim Name *
                        </FieldLabel>
                        <Input
                          {...field}
                          id="gb-name"
                          placeholder="e.g. Muhammad Farooq"
                          aria-invalid={fieldState.invalid}
                          required
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />

                  <Controller
                    name="customerCity"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="gb-city">
                          City of Residence *
                        </FieldLabel>
                        <Input
                          {...field}
                          id="gb-city"
                          placeholder="e.g. Lahore / Karachi / London"
                          aria-invalid={fieldState.invalid}
                          required
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Controller
                    name="customerPhone"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="gb-phone">
                          Phone Number *
                        </FieldLabel>
                        <Input
                          {...field}
                          id="gb-phone"
                          type="tel"
                          placeholder="0327 4029701"
                          aria-invalid={fieldState.invalid}
                          onChange={(e) => {
                            const val = e.target.value
                            const prevPhone = form.getValues("customerPhone")
                            const prevWa = form.getValues("customerWhatsapp")
                            field.onChange(val)
                            if (!prevWa || prevWa === prevPhone) {
                              form.setValue("customerWhatsapp", val)
                            }
                          }}
                          className="font-mono tabular-nums"
                          required
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />

                  <Controller
                    name="customerWhatsapp"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="gb-wa">
                          WhatsApp Number *
                        </FieldLabel>
                        <Input
                          {...field}
                          id="gb-wa"
                          type="tel"
                          placeholder="0327 4029701"
                          aria-invalid={fieldState.invalid}
                          className="font-mono tabular-nums"
                          required
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                </div>

                <Controller
                  name="customerEmail"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="gb-email">
                        Email Address (Optional)
                      </FieldLabel>
                      <Input
                        {...field}
                        id="gb-email"
                        type="email"
                        placeholder="farooq@example.com"
                        aria-invalid={fieldState.invalid}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />

                <Controller
                  name="specialRequests"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="gb-notes">
                        Special Requests (Wheelchair, Dietary, etc.)
                      </FieldLabel>
                      <Textarea
                        {...field}
                        id="gb-notes"
                        rows={2}
                        placeholder="Elderly assistance, adjacent room requests..."
                        aria-invalid={fieldState.invalid}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
              </FieldGroup>

              {/* Price Estimation Bar */}
              <div className="flex flex-col justify-between gap-2 rounded-xl border border-gold-border bg-accent/45 p-3 text-xs sm:flex-row sm:items-center">
                <div>
                  <span className="block text-muted-foreground tabular-nums">
                    {pricePerPerson > 0 ? (
                      <>
                        Estimated Total ({hotelBedCount} bed
                        {hotelBedCount === 1 ? "" : "s"} ×{" "}
                        {formatPkr(pricePerPerson)}
                        {effectiveChildrenWithoutBed > 0
                          ? ` + ${effectiveChildrenWithoutBed} child${effectiveChildrenWithoutBed > 1 ? "ren" : ""} (No Bed) × ${formatPkr(childWithoutBedRate)}`
                          : ""}
                        {infants > 0
                          ? hasUnpricedInfant
                            ? ` + ${infants} infant${infants > 1 ? "s" : ""} (Excl. On-Request Infant Fare)`
                            : ` + ${infants} infant${infants > 1 ? "s" : ""} × ${formatPkr(infantPrice)}`
                          : ""}
                        ):
                      </>
                    ) : (
                      "Selected room tier requires bespoke confirmation:"
                    )}
                  </span>
                  <span className="font-mono text-base font-extrabold text-foreground tabular-nums">
                    {pricePerPerson > 0
                      ? formatPkr(estimatedTotal)
                      : "On Request"}
                  </span>
                  {hasUnpricedInfant && pricePerPerson > 0 && (
                    <span className="mt-0.5 block font-semibold text-gold-text">
                      Excl. On-Request Infant Fare (concierge confirmation
                      required)
                    </span>
                  )}
                </div>
                <Badge
                  variant="outline"
                  className="self-start border-gold-border bg-card text-xs text-foreground sm:self-auto"
                >
                  {hasUnpricedInfant
                    ? "Pending Concierge Quote"
                    : isLandOnly
                      ? "Land-Only Reservation"
                      : "Soft Seat Hold"}
                </Badge>
              </div>

              <DialogFooter className="pt-2">
                <DialogClose
                  render={
                    <Button
                      variant="outline"
                      type="button"
                      className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    />
                  }
                >
                  Cancel
                </DialogClose>
                <Button
                  type="submit"
                  disabled={
                    bookingMutation.isPending ||
                    isOverCapacity ||
                    isRoomOccupancyInvalid ||
                    (!isLandOnly && !activeBatch) ||
                    pricePerPerson <= 0
                  }
                  className="bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {bookingMutation.isPending && (
                    <Spinner data-icon="inline-start" aria-hidden="true" />
                  )}
                  <span>
                    {isLandOnly
                      ? "Confirm Land-Only Reservation"
                      : "Confirm Group Reservation"}
                  </span>
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
