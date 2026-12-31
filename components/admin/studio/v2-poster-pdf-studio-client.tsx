"use client"

import * as React from "react"
import Link from "next/link"
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  LayoutGrid,
  Lock,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react"

import {
  generateStudioDocumentAction,
  listGeneratedDocumentsAction,
} from "@/app/actions/studio-documents"
import { useClientSafeMode } from "@/components/admin/shell/client-safe-mode-context"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type {
  GeneratedDocumentSummary,
  StudioMealPlan,
  StudioPosterAspectRatio,
  StudioRoomColumn,
  StudioTemplateKind,
} from "@/lib/studio/types"
import {
  DEFAULT_STUDIO_ROOM_COLUMNS,
  STUDIO_ROOM_COLUMNS,
} from "@/lib/studio/types"
import { cn } from "@/lib/utils"

export interface StudioSelectableStayLeg {
  readonly legOrder: number
  readonly city: "makkah" | "madinah"
  readonly hotelName: string
  readonly stars: number | null
  readonly distanceMeters: number | null
  readonly isShuttle: boolean
  readonly propertyGuarantee: "exact" | "or_similar_pool"
  readonly nights: number
}

export interface StudioSelectablePackage {
  readonly id: string
  readonly optionCode: string
  readonly title: string
  readonly tier: string
  readonly totalMakkahNights: number
  readonly totalMadinahNights: number
  readonly hotelMealPlan: StudioMealPlan
  readonly includesVisa: boolean
  readonly includesTransport: boolean
  readonly includesZiyarat: boolean
  readonly giftedInclusions: readonly string[]
  readonly sharingPkr: number | null
  readonly quintPkr: number | null
  readonly quadPkr: number | null
  readonly triplePkr: number | null
  readonly doublePkr: number | null
  readonly cwbPkr: number | null
  readonly infantPkr: number | null
  readonly leadPricePkr: number | null
  readonly promoDiscountPkr: number | null
  readonly promoEndsAtIso: string | null
  readonly flightGroup: {
    readonly batchCode: string
    readonly packageMode: "with_flight" | "land_only"
    readonly departureCityCode: string | null
    readonly arrivalAirportCode: string | null
    readonly airlineName: string | null
    readonly departureDate: string | null
    readonly returnDate: string | null
    readonly durationDays: number | null
    readonly outboundFlightNo: string | null
    readonly outboundDepTime: string | null
    readonly outboundArrTime: string | null
    readonly returnFlightNo: string | null
    readonly returnDepTime: string | null
    readonly returnArrTime: string | null
    readonly isDirect: boolean
    readonly baggageLabel: string | null
  }
  readonly stayLegs: readonly StudioSelectableStayLeg[]
}

export interface StudioSelectableQuoteOption {
  readonly id: string
  readonly label: string
  readonly totalRetailPkr: number
  readonly belowMinMargin: boolean
}

export interface StudioSelectableQuote {
  readonly id: string
  readonly quoteCode: string
  readonly title: string
  readonly status: string
  readonly customerName: string
  readonly customerCode: string
  readonly adults: number
  readonly children: number
  readonly childrenWithoutBed: number
  readonly infants: number
  readonly validUntilIso: string | null
  readonly updatedAtIso: string
  readonly hasUnapprovedBelowFloor: boolean
  readonly options: readonly StudioSelectableQuoteOption[]
}

export interface StudioAgencyBankStatus {
  readonly ibanVerified: boolean
  readonly bankName: string | null
  readonly accountTitle: string | null
}

export interface V2PosterPdfStudioClientProps {
  readonly packages: readonly StudioSelectablePackage[]
  readonly quotes: readonly StudioSelectableQuote[]
  readonly initialDocuments: readonly GeneratedDocumentSummary[]
  readonly agencyBank: StudioAgencyBankStatus
  readonly isSuperAdmin: boolean
  readonly initialNowMs: number
  readonly initialTemplate: StudioTemplateKind
  readonly initialOptionIds: readonly string[]
  readonly initialQuoteId?: string
}

const ROOM_COLUMN_CHIP_LABELS: Readonly<Record<StudioRoomColumn, string>> = {
  sharing: "Sharing",
  quint: "Quint",
  quad: "Quad",
  triple: "Triple",
  double: "Double",
  cwb: "CWB",
  infant: "Infant",
}

const ASPECT_RATIO_OPTIONS: ReadonlyArray<{
  readonly value: StudioPosterAspectRatio
  readonly label: string
  readonly shortLabel: string
}> = [
  {
    value: "1080x1520",
    label: "1080×1520 Poster",
    shortLabel: "1080×1520",
  },
  {
    value: "1080x1350",
    label: "1080×1350 (4:5 Feed)",
    shortLabel: "4:5 Feed",
  },
  {
    value: "1080x1920",
    label: "1080×1920 (9:16 Story)",
    shortLabel: "9:16 Story",
  },
]

const TEMPLATE_LABELS: Readonly<Record<StudioTemplateKind, string>> = {
  single_spotlight_4k: "Spotlight 4K",
  multi_package_sheet: "Multi-Package Sheet",
  luxury_quote_pdf: "Luxury A4 PDF",
}

const MEAL_PLAN_LABELS: Readonly<Record<StudioMealPlan, string>> = {
  room_only: "Room Only",
  breakfast: "Breakfast",
  half_board: "Half Board",
  full_board: "Full Board",
}

function formatPkr(amount: number | null | undefined): string {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return "On Request"
  }
  return `PKR ${Math.round(amount).toLocaleString("en-US")}`
}

function toDateTimeLocalValue(baseMs: number, offsetHours: number): string {
  return new Date(baseMs + offsetHours * 3_600_000).toISOString().slice(0, 16)
}

function isoToDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return ""
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return ""
  return new Date(ms).toISOString().slice(0, 16)
}

function formatTimestampShort(iso: string | null | undefined): string {
  if (!iso) return "None"
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso.slice(0, 10)
  return new Date(ms).toLocaleString("en-PK", {
    timeZone: "Asia/Karachi",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formatAspectLabel(aspect: string): string {
  switch (aspect) {
    case "1080x1520":
      return "1080×1520"
    case "1080x1350":
      return "1080×1350 (4:5)"
    case "1080x1920":
      return "1080×1920 (9:16)"
    case "a4":
      return "A4 Print-Ready"
    default:
      return aspect
  }
}

function wrapSvgForPreviewIframe(svgText: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>html,body{margin:0;padding:12px;background:#F3F5F6;display:flex;justify-content:center;align-items:flex-start;min-height:100vh;box-sizing:border-box;}svg{display:block;max-width:100%;height:auto;border-radius:8px;box-shadow:0 8px 24px rgba(10,36,51,0.12);background:#FFFFFF;}</style></head><body>${svgText}</body></html>`
}

function lowestRetailPrice(pkg: StudioSelectablePackage): number | null {
  const candidates = [
    pkg.leadPricePkr,
    pkg.sharingPkr,
    pkg.quintPkr,
    pkg.quadPkr,
    pkg.triplePkr,
    pkg.doublePkr,
  ].filter((v): v is number => typeof v === "number" && v > 0)
  if (candidates.length === 0) return null
  return Math.min(...candidates)
}

function buildRouteSummary(pkg: StudioSelectablePackage): string {
  if (pkg.flightGroup.packageMode === "land_only") {
    return "Land Only"
  }
  const from = pkg.flightGroup.departureCityCode ?? "PK"
  const to = pkg.flightGroup.arrivalAirportCode ?? "JED"
  return `${from} → ${to}`
}

function getEffectiveZiyaratState(pkg: StudioSelectablePackage): {
  readonly included: boolean
  readonly label: string
  readonly isGift: boolean
} {
  if (pkg.includesZiyarat) {
    return {
      included: true,
      label: "Ziyarat: Included",
      isGift: false,
    }
  }
  const giftZiyarat = pkg.giftedInclusions.find((g) =>
    g.toLowerCase().includes("ziyarat")
  )
  if (giftZiyarat) {
    return {
      included: true,
      label: `Ziyarat: Gifted (${giftZiyarat})`,
      isGift: true,
    }
  }
  return {
    included: false,
    label: "Ziyarat: Not Included (D-20 locked)",
    isGift: false,
  }
}

export function V2PosterPdfStudioClient({
  packages,
  quotes,
  initialDocuments,
  agencyBank,
  isSuperAdmin,
  initialNowMs,
  initialTemplate,
  initialOptionIds,
  initialQuoteId,
}: V2PosterPdfStudioClientProps) {
  const { showWholesale } = useClientSafeMode()
  const allowNegativeMarkup = isSuperAdmin && showWholesale

  const validInitialOptions = React.useMemo(() => {
    const known = new Set(packages.map((p) => p.id))
    return initialOptionIds.filter((id) => known.has(id)).slice(0, 10)
  }, [initialOptionIds, packages])

  const [templateKind, setTemplateKind] =
    React.useState<StudioTemplateKind>(initialTemplate)
  const [aspectRatio, setAspectRatio] =
    React.useState<StudioPosterAspectRatio>("1080x1520")
  const [selectedRoomColumns, setSelectedRoomColumns] = React.useState<
    StudioRoomColumn[]
  >([...DEFAULT_STUDIO_ROOM_COLUMNS])
  const [roomColHint, setRoomColHint] = React.useState<string | null>(null)

  const [spotlightOptionId, setSpotlightOptionId] = React.useState<string>(
    () => validInitialOptions[0] ?? packages[0]?.id ?? ""
  )
  const [sheetOptionIds, setSheetOptionIds] = React.useState<string[]>(() => {
    if (validInitialOptions.length > 0) return validInitialOptions
    return packages.slice(0, 3).map((p) => p.id)
  })
  const [packageSearch, setPackageSearch] = React.useState("")

  const [selectedQuoteId, setSelectedQuoteId] = React.useState<string>(() => {
    if (initialQuoteId && quotes.some((q) => q.id === initialQuoteId)) {
      return initialQuoteId
    }
    return quotes[0]?.id ?? ""
  })
  const [quoteSearch, setQuoteSearch] = React.useState("")

  const [customTitle, setCustomTitle] = React.useState("")
  const [markupDeltaInput, setMarkupDeltaInput] = React.useState("0")
  const [validUntilLocal, setValidUntilLocal] = React.useState(() =>
    toDateTimeLocalValue(initialNowMs, 48)
  )
  const [showBankIban, setShowBankIban] = React.useState(false)

  const [previewState, setPreviewState] = React.useState<{
    readonly key: string
    readonly srcDoc: string | null
    readonly error: string | null
    readonly loading: boolean
  }>({
    key: "",
    srcDoc: null,
    error: null,
    loading: false,
  })
  const [previewNonce, setPreviewNonce] = React.useState(0)

  const [documents, setDocuments] =
    React.useState<readonly GeneratedDocumentSummary[]>(initialDocuments)
  const [savedDocRecord, setSavedDocRecord] = React.useState<{
    readonly fingerprint: string
    readonly doc: GeneratedDocumentSummary
  } | null>(null)
  const [isHistoryOpen, setIsHistoryOpen] = React.useState(true)
  const [isRefreshingHistory, setIsRefreshingHistory] = React.useState(false)

  const [isGenerating, setIsGenerating] = React.useState(false)
  const [isCopyingPng, setIsCopyingPng] = React.useState(false)
  const [copiedPngSuccess, setCopiedPngSuccess] = React.useState(false)
  const [isDownloadingPng, setIsDownloadingPng] = React.useState(false)
  const [isOpeningPrint, setIsOpeningPrint] = React.useState(false)

  const [statusBanner, setStatusBanner] = React.useState<{
    readonly tone: "success" | "warning" | "danger"
    readonly text: string
  } | null>(null)

  const previewAbortRef = React.useRef<AbortController | null>(null)

  const filteredPackages = React.useMemo(() => {
    const q = packageSearch.trim().toLowerCase()
    if (!q) return packages
    return packages.filter((pkg) => {
      const hotelText = pkg.stayLegs.map((l) => l.hotelName).join(" ")
      const haystack = [
        pkg.title,
        pkg.optionCode,
        pkg.flightGroup.batchCode,
        pkg.flightGroup.airlineName ?? "",
        pkg.flightGroup.departureCityCode ?? "",
        pkg.flightGroup.departureDate ?? "",
        hotelText,
      ]
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [packages, packageSearch])

  const filteredQuotes = React.useMemo(() => {
    const q = quoteSearch.trim().toLowerCase()
    if (!q) return quotes
    return quotes.filter((quote) => {
      const haystack = [
        quote.quoteCode,
        quote.title,
        quote.customerName,
        quote.customerCode,
      ]
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [quotes, quoteSearch])

  const selectedPackages = React.useMemo(() => {
    const map = new Map(packages.map((p) => [p.id, p]))
    if (templateKind === "single_spotlight_4k") {
      const found = map.get(spotlightOptionId)
      return found ? [found] : []
    }
    if (templateKind === "multi_package_sheet") {
      return sheetOptionIds
        .map((id) => map.get(id))
        .filter((p): p is StudioSelectablePackage => Boolean(p))
    }
    return []
  }, [templateKind, spotlightOptionId, sheetOptionIds, packages])

  const selectedQuote = React.useMemo(
    () => quotes.find((q) => q.id === selectedQuoteId) ?? null,
    [quotes, selectedQuoteId]
  )

  const parsedMarkupDelta = React.useMemo(() => {
    const cleaned = markupDeltaInput.trim().replace(/,/g, "")
    if (!cleaned) return 0
    const num = Number.parseInt(cleaned, 10)
    if (!Number.isFinite(num)) return 0
    const min = allowNegativeMarkup ? -250_000 : 0
    return Math.max(min, Math.min(500_000, num))
  }, [markupDeltaInput, allowNegativeMarkup])

  const resolvedValidUntilIso = React.useMemo(() => {
    if (!validUntilLocal.trim()) return null
    const ms = Date.parse(validUntilLocal)
    if (Number.isNaN(ms)) return null
    return new Date(ms).toISOString()
  }, [validUntilLocal])

  const isQuoteFloorBlocked =
    templateKind === "luxury_quote_pdf" &&
    Boolean(selectedQuote?.hasUnapprovedBelowFloor) &&
    !isSuperAdmin

  const effectiveShowBankIban = agencyBank.ibanVerified && showBankIban
  const effectiveAspectRatio =
    templateKind === "luxury_quote_pdf"
      ? "a4"
      : templateKind === "single_spotlight_4k"
        ? aspectRatio
        : "1080x1520"

  const requestPayload = React.useMemo(() => {
    if (templateKind === "luxury_quote_pdf") {
      if (!selectedQuote) return null
      return {
        templateKind: "luxury_quote_pdf" as const,
        aspectRatio: "a4" as const,
        optionIds: [] as string[],
        quoteId: selectedQuote.id,
        selectedRoomColumns: [...DEFAULT_STUDIO_ROOM_COLUMNS],
        customMarkupDeltaPkr: 0,
        validUntilIso: resolvedValidUntilIso,
        showBankIban: effectiveShowBankIban,
        customTitle: customTitle.trim() ? customTitle.trim() : null,
      }
    }

    const optionIds =
      templateKind === "single_spotlight_4k"
        ? spotlightOptionId
          ? [spotlightOptionId]
          : []
        : sheetOptionIds.slice(0, 10)

    if (optionIds.length === 0) return null

    return {
      templateKind,
      aspectRatio: effectiveAspectRatio,
      optionIds,
      selectedRoomColumns,
      customMarkupDeltaPkr: parsedMarkupDelta,
      validUntilIso: resolvedValidUntilIso,
      showBankIban: false,
      customTitle: customTitle.trim() ? customTitle.trim() : null,
    }
  }, [
    templateKind,
    selectedQuote,
    resolvedValidUntilIso,
    effectiveShowBankIban,
    customTitle,
    spotlightOptionId,
    sheetOptionIds,
    effectiveAspectRatio,
    selectedRoomColumns,
    parsedMarkupDelta,
  ])

  const requestFingerprint = React.useMemo(
    () => (requestPayload ? JSON.stringify(requestPayload) : ""),
    [requestPayload]
  )

  const matchingSavedDoc =
    savedDocRecord && savedDocRecord.fingerprint === requestFingerprint
      ? savedDocRecord.doc
      : null

  const canRender = Boolean(requestPayload) && !isQuoteFloorBlocked
  const isPosterMode = templateKind !== "luxury_quote_pdf"
  const currentPreviewKey = canRender
    ? `${requestFingerprint}#${previewNonce}`
    : ""
  const previewSrcDoc = canRender ? previewState.srcDoc : null
  const previewError =
    canRender && previewState.key === currentPreviewKey
      ? previewState.error
      : null
  const isPreviewLoading =
    canRender &&
    (previewState.key !== currentPreviewKey || previewState.loading)

  // Debounced live preview fetch (`POST /api/admin/studio/render`)
  React.useEffect(() => {
    if (previewAbortRef.current) {
      previewAbortRef.current.abort()
      previewAbortRef.current = null
    }

    if (!requestPayload || isQuoteFloorBlocked) {
      return
    }

    const controller = new AbortController()
    previewAbortRef.current = controller
    const targetKey = `${requestFingerprint}#${previewNonce}`

    const timer = window.setTimeout(async () => {
      setPreviewState((prev) => ({
        key: targetKey,
        srcDoc: prev.srcDoc,
        error: null,
        loading: true,
      }))
      try {
        const format =
          requestPayload.templateKind === "luxury_quote_pdf" ? "html" : "svg"
        const res = await fetch("/api/admin/studio/render", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...requestPayload,
            format,
            scale: 1,
          }),
          signal: controller.signal,
        })
        if (!res.ok) {
          let message = "Unable to render live preview right now."
          try {
            const errJson = (await res.json()) as { error?: string }
            if (errJson?.error) message = errJson.error
          } catch {
            // Keep default message
          }
          if (!controller.signal.aborted) {
            setPreviewState({
              key: targetKey,
              srcDoc: null,
              error: message,
              loading: false,
            })
          }
          return
        }
        const text = await res.text()
        if (!controller.signal.aborted) {
          setPreviewState({
            key: targetKey,
            srcDoc: format === "svg" ? wrapSvgForPreviewIframe(text) : text,
            error: null,
            loading: false,
          })
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return
        }
        if (!controller.signal.aborted) {
          setPreviewState({
            key: targetKey,
            srcDoc: null,
            error: "Network error while rendering live preview.",
            loading: false,
          })
        }
      }
    }, 350)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [requestPayload, requestFingerprint, isQuoteFloorBlocked, previewNonce])

  const handleTemplateChange = (value: string) => {
    if (
      value !== "single_spotlight_4k" &&
      value !== "multi_package_sheet" &&
      value !== "luxury_quote_pdf"
    ) {
      return
    }
    setTemplateKind(value)
    setStatusBanner(null)
    if (value === "luxury_quote_pdf" && selectedQuote?.validUntilIso) {
      const nextLocal = isoToDateTimeLocal(selectedQuote.validUntilIso)
      if (nextLocal) setValidUntilLocal(nextLocal)
    }
  }

  const handleToggleSheetOption = (id: string, checked: boolean) => {
    setSheetOptionIds((prev) => {
      if (checked) {
        if (prev.includes(id)) return prev
        if (prev.length >= 10) {
          setStatusBanner({
            tone: "warning",
            text: "Multi-Package Sheet supports up to 10 package cards per poster.",
          })
          return prev
        }
        return [...prev, id]
      }
      return prev.filter((existing) => existing !== id)
    })
  }

  const handleRoomColumnsChange = (nextValues: string[]) => {
    const valid = nextValues.filter((v): v is StudioRoomColumn =>
      STUDIO_ROOM_COLUMNS.includes(v as StudioRoomColumn)
    )
    if (valid.length === 0) {
      setRoomColHint("Keep at least one room price column selected.")
      return
    }
    setRoomColHint(null)
    // Preserve canonical order (`sharing -> quint -> quad -> triple -> double -> cwb -> infant`)
    const ordered = STUDIO_ROOM_COLUMNS.filter((col) => valid.includes(col))
    setSelectedRoomColumns(ordered)
  }

  const handleSelectQuote = (quote: StudioSelectableQuote) => {
    setSelectedQuoteId(quote.id)
    setStatusBanner(null)
    const nextLocal = isoToDateTimeLocal(quote.validUntilIso)
    if (nextLocal) setValidUntilLocal(nextLocal)
  }

  const refreshHistory = async () => {
    setIsRefreshingHistory(true)
    try {
      const res = await listGeneratedDocumentsAction(30)
      if (res.ok) {
        setDocuments(res.data)
      }
    } catch {
      toast.add({
        type: "error",
        title: "History refresh failed",
        description: "Unable to reload generated Studio documents.",
      })
    } finally {
      setIsRefreshingHistory(false)
    }
  }

  const handleGenerateAndSave = async () => {
    if (!requestPayload || isQuoteFloorBlocked) return
    setIsGenerating(true)
    setStatusBanner(null)
    try {
      const res = await generateStudioDocumentAction(requestPayload)
      if (!res.ok) {
        setStatusBanner({
          tone: res.status === 403 ? "warning" : "danger",
          text: res.error,
        })
        toast.add({
          type: res.status === 403 ? "warning" : "error",
          title: "Export blocked",
          description: res.error,
        })
        return
      }
      setSavedDocRecord({
        fingerprint: requestFingerprint,
        doc: res.data,
      })
      setDocuments((prev) => [
        res.data,
        ...prev.filter((d) => d.id !== res.data.id),
      ])
      setStatusBanner({
        tone: "success",
        text: `Saved ${res.data.docCode} to export history. Traceable print and 4K PNG links are ready.`,
      })
      toast.add({
        type: "success",
        title: "Document saved",
        description: `${res.data.docCode} recorded in Generated Exports.`,
      })
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Unable to generate and save document right now.",
      })
    } finally {
      setIsGenerating(false)
    }
  }

  const handleCopyPngToClipboard = async () => {
    if (!requestPayload || !isPosterMode || isQuoteFloorBlocked) return
    setIsCopyingPng(true)
    setStatusBanner(null)
    try {
      const res = matchingSavedDoc
        ? await fetch(
            `/api/admin/studio/render?docId=${encodeURIComponent(matchingSavedDoc.id)}&format=png&scale=2`
          )
        : await fetch("/api/admin/studio/render", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...requestPayload,
              format: "png",
              scale: 2,
            }),
          })
      if (!res.ok) {
        throw new Error("PNG render failed.")
      }
      const pngBlob = await res.blob()
      if (
        typeof ClipboardItem === "undefined" ||
        !navigator.clipboard ||
        typeof navigator.clipboard.write !== "function"
      ) {
        setStatusBanner({
          tone: "warning",
          text: "Browser clipboard image copy is unavailable here. Use Download 4K PNG instead.",
        })
        toast.add({
          type: "warning",
          title: "Clipboard unavailable",
          description: "Download the 4K PNG to share on WhatsApp.",
        })
        return
      }
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": pngBlob }),
      ])
      setCopiedPngSuccess(true)
      window.setTimeout(() => setCopiedPngSuccess(false), 2200)
      toast.add({
        type: "success",
        title: "PNG copied for WhatsApp",
        description: "Paste directly into WhatsApp Web or Desktop.",
      })
    } catch {
      setStatusBanner({
        tone: "warning",
        text: "Clipboard write was blocked by the browser. Use Download 4K PNG instead.",
      })
      toast.add({
        type: "warning",
        title: "Clipboard blocked",
        description: "Use Download 4K PNG if paste is restricted.",
      })
    } finally {
      setIsCopyingPng(false)
    }
  }

  const handleDownload4kPng = async () => {
    if (!requestPayload || !isPosterMode || isQuoteFloorBlocked) return
    setIsDownloadingPng(true)
    setStatusBanner(null)
    try {
      if (matchingSavedDoc) {
        const a = document.createElement("a")
        a.href = `/api/admin/studio/render?docId=${encodeURIComponent(matchingSavedDoc.id)}&format=png&scale=3&download=1`
        a.download = `${matchingSavedDoc.docCode}-4K.png`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        toast.add({
          type: "success",
          title: "Downloading 4K PNG",
          description: `${matchingSavedDoc.docCode}-4K.png started.`,
        })
        return
      }

      const res = await fetch("/api/admin/studio/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...requestPayload,
          format: "png",
          scale: 3,
        }),
      })
      if (!res.ok) {
        throw new Error("4K PNG export failed.")
      }
      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = objectUrl
      a.download =
        templateKind === "single_spotlight_4k"
          ? "alramlah-spotlight-4K.png"
          : "alramlah-package-sheet-4K.png"
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000)
      toast.add({
        type: "success",
        title: "4K PNG downloaded",
        description: "Save export to keep an auditable ART-POST reference.",
      })
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Failed to render 4K PNG export. Please retry.",
      })
    } finally {
      setIsDownloadingPng(false)
    }
  }

  const handleOpenPrintHtml = async () => {
    if (!requestPayload || isQuoteFloorBlocked) return
    if (matchingSavedDoc) {
      window.open(
        matchingSavedDoc.renderUrls.html,
        "_blank",
        "noopener,noreferrer"
      )
      return
    }
    setIsOpeningPrint(true)
    setStatusBanner(null)
    try {
      const res = await fetch("/api/admin/studio/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...requestPayload,
          format: "html",
          scale: 1,
        }),
      })
      if (!res.ok) {
        throw new Error("Print preview failed.")
      }
      const htmlText = await res.text()
      const blob = new Blob([htmlText], { type: "text/html;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      const opened = window.open(url, "_blank", "noopener,noreferrer")
      if (!opened) {
        setStatusBanner({
          tone: "warning",
          text: "Popup blocked. Click Generate & Save Export to unlock a direct print link.",
        })
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Unable to open print-ready vector PDF view.",
      })
    } finally {
      setIsOpeningPrint(false)
    }
  }

  const sheetCardCount = sheetOptionIds.length
  const sheetDensityLabel =
    sheetCardCount === 0
      ? "0 Selected"
      : sheetCardCount <= 6
        ? "Standard (1-6)"
        : "Dense (7-10)"

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Poster &amp; Quotation PDF Studio
          </h1>
          <p className="text-sm text-muted-foreground">
            Zero-Chrome branded 4K posters and printable luxury A4 quotations
            built strictly from live retail inventory.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="whitespace-nowrap"
            nativeButton={false}
            render={<Link href="/admin/inventory" />}
          >
            Inventory
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="whitespace-nowrap"
            nativeButton={false}
            render={<Link href="/admin/desk/quotes" />}
          >
            Quote Builder
          </Button>
        </div>
      </div>

      {/* Top 3-Template Selector Tabs */}
      <Tabs value={templateKind} onValueChange={handleTemplateChange}>
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1 sm:w-fit">
          <TabsTrigger value="single_spotlight_4k" className="whitespace-nowrap">
            <ImageIcon data-icon="inline-start" aria-hidden="true" />
            Single-Package Spotlight (4K)
          </TabsTrigger>
          <TabsTrigger value="multi_package_sheet" className="whitespace-nowrap">
            <LayoutGrid data-icon="inline-start" aria-hidden="true" />
            Multi-Package Sheet (1-10 Cards)
          </TabsTrigger>
          <TabsTrigger value="luxury_quote_pdf" className="whitespace-nowrap">
            <FileText data-icon="inline-start" aria-hidden="true" />
            Luxury A4 Quotation PDF
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Main 2-Pane Operate Studio Workbench */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT CONTROLS PANE (5 cols) */}
        <Card className="min-w-0 border border-border bg-card shadow-none lg:col-span-5">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="font-heading text-base font-semibold text-foreground">
              {templateKind === "single_spotlight_4k"
                ? "Spotlight Controls"
                : templateKind === "multi_package_sheet"
                  ? "Rate Sheet Controls"
                  : "Quotation PDF Controls"}
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              {templateKind === "luxury_quote_pdf"
                ? "Select a customer quote and verify IBAN and discount gates before export."
                : "Retail-only snapshot controls with KPT selective columns and D-20 inclusion locking."}
            </CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-5 pt-4">
            {isPosterMode ? (
              <>
                {/* Package Selector */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label
                      htmlFor="studio-pkg-search"
                      className="text-sm font-medium text-foreground"
                    >
                      {templateKind === "single_spotlight_4k"
                        ? "Select Package"
                        : "Select Packages (1-10)"}
                    </Label>
                    {templateKind === "multi_package_sheet" && (
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className={cn(
                            "whitespace-nowrap tabular-nums",
                            sheetCardCount === 0 &&
                              "border-border bg-secondary text-muted-foreground",
                            sheetCardCount >= 1 &&
                              sheetCardCount <= 6 &&
                              "border-status-success-border bg-status-success-bg text-status-success",
                            sheetCardCount >= 7 &&
                              "border-status-warning-border bg-status-warning-bg text-status-warning"
                          )}
                        >
                          {sheetDensityLabel}
                        </Badge>
                        {sheetCardCount > 0 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setSheetOptionIds([])}
                            className="h-7 px-2 text-xs whitespace-nowrap"
                          >
                            Clear
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      id="studio-pkg-search"
                      value={packageSearch}
                      onChange={(e) => setPackageSearch(e.target.value)}
                      placeholder="Search code, title, hotel, or airline…"
                      className="pl-8"
                    />
                  </div>

                  <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto rounded-lg border border-border bg-background p-2">
                    {filteredPackages.length === 0 ? (
                      <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                        No published packages match this filter.
                      </div>
                    ) : templateKind === "single_spotlight_4k" ? (
                      filteredPackages.map((pkg) => {
                        const isSelected = pkg.id === spotlightOptionId
                        const leadPrice = lowestRetailPrice(pkg)
                        return (
                          <button
                            key={pkg.id}
                            type="button"
                            onClick={() => {
                              setSpotlightOptionId(pkg.id)
                              setStatusBanner(null)
                            }}
                            className={cn(
                              "flex w-full cursor-pointer flex-col gap-1 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring active:bg-secondary/70 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
                              isSelected
                                ? "border-primary bg-card"
                                : "border-transparent bg-card/70 hover:border-border hover:bg-card"
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                                {pkg.optionCode}
                              </span>
                              <span className="font-mono text-xs font-semibold whitespace-nowrap tabular-nums text-gold-text">
                                {formatPkr(leadPrice)}
                              </span>
                            </div>
                            <span className="truncate text-sm font-medium text-foreground">
                              {pkg.title}
                            </span>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <span>
                                {pkg.flightGroup.airlineName ?? "Airline TBD"}
                              </span>
                              <span>{buildRouteSummary(pkg)}</span>
                              <span className="tabular-nums">
                                {pkg.totalMakkahNights}M / {pkg.totalMadinahNights}
                                Md
                              </span>
                              <span className="tabular-nums">
                                {pkg.stayLegs.length} legs
                              </span>
                            </div>
                          </button>
                        )
                      })
                    ) : (
                      filteredPackages.map((pkg) => {
                        const isChecked = sheetOptionIds.includes(pkg.id)
                        const disableUnchecked =
                          !isChecked && sheetOptionIds.length >= 10
                        const leadPrice = lowestRetailPrice(pkg)
                        const checkboxId = `studio-sheet-pkg-${pkg.id}`
                        return (
                          <div
                            key={pkg.id}
                            className={cn(
                              "flex items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors",
                              isChecked
                                ? "border-primary bg-card"
                                : "border-transparent bg-card/70 hover:border-border hover:bg-card",
                              disableUnchecked && "opacity-55"
                            )}
                          >
                            <Checkbox
                              id={checkboxId}
                              checked={isChecked}
                              disabled={disableUnchecked}
                              onCheckedChange={(checked) =>
                                handleToggleSheetOption(pkg.id, Boolean(checked))
                              }
                              className="mt-0.5"
                            />
                            <label
                              htmlFor={checkboxId}
                              className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                                  {pkg.optionCode}
                                </span>
                                <span className="font-mono text-xs font-semibold whitespace-nowrap tabular-nums text-gold-text">
                                  {formatPkr(leadPrice)}
                                </span>
                              </div>
                              <span className="truncate text-sm font-medium text-foreground">
                                {pkg.title}
                              </span>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                                <span>
                                  {pkg.flightGroup.airlineName ?? "Airline TBD"}
                                </span>
                                <span>{buildRouteSummary(pkg)}</span>
                                <span className="tabular-nums">
                                  {pkg.flightGroup.departureDate ?? "Flexible"}
                                </span>
                              </div>
                            </label>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>

                <Separator />

                {/* Aspect Ratio (Single Spotlight only) */}
                {templateKind === "single_spotlight_4k" && (
                  <FieldSet className="gap-2">
                    <FieldLegend variant="label" className="mb-0">
                      Aspect Ratio
                    </FieldLegend>
                    <ToggleGroup
                      value={[aspectRatio]}
                      onValueChange={(vals) => {
                        const next = vals[0]
                        if (
                          next === "1080x1520" ||
                          next === "1080x1350" ||
                          next === "1080x1920"
                        ) {
                          setAspectRatio(next)
                        }
                      }}
                      variant="outline"
                      size="sm"
                      className="w-full flex-wrap"
                    >
                      {ASPECT_RATIO_OPTIONS.map((opt) => (
                        <ToggleGroupItem
                          key={opt.value}
                          value={opt.value}
                          className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                        >
                          {opt.label}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </FieldSet>
                )}

                {/* KPT Selective Room Columns */}
                <FieldSet className="gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <FieldLegend variant="label" className="mb-0">
                      KPT Selective Room Columns
                    </FieldLegend>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {selectedRoomColumns.length} active
                    </span>
                  </div>
                  <ToggleGroup
                    multiple
                    value={selectedRoomColumns}
                    onValueChange={handleRoomColumnsChange}
                    variant="outline"
                    size="sm"
                    className="w-full flex-wrap"
                  >
                    {STUDIO_ROOM_COLUMNS.map((col) => (
                      <ToggleGroupItem
                        key={col}
                        value={col}
                        className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                      >
                        {ROOM_COLUMN_CHIP_LABELS[col]}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  {roomColHint && (
                    <p className="text-xs text-status-warning">{roomColHint}</p>
                  )}
                </FieldSet>

                <Separator />

                {/* D-20 Inclusions Honesty Inspector */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">
                      Inclusions Honesty Inspector (D-20)
                    </span>
                    <Badge variant="outline" className="text-xs">
                      Verified Source
                    </Badge>
                  </div>

                  {selectedPackages.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Select a package to verify Visa, Transport, and Ziyarat
                      inclusion flags.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2 rounded-lg border border-border bg-secondary/40 p-3">
                      {selectedPackages.slice(0, 6).map((pkg) => {
                        const ziyarat = getEffectiveZiyaratState(pkg)
                        return (
                          <div
                            key={pkg.id}
                            className="flex flex-col gap-1.5 border-b border-border pb-2 last:border-b-0 last:pb-0"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-medium text-foreground">
                                {pkg.optionCode}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {MEAL_PLAN_LABELS[pkg.hotelMealPlan]}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-xs",
                                  pkg.includesVisa
                                    ? "border-status-success-border bg-status-success-bg text-status-success"
                                    : "border-border bg-card text-muted-foreground"
                                )}
                              >
                                {pkg.includesVisa
                                  ? "Visa: Included"
                                  : "Visa: Excluded"}
                              </Badge>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-xs",
                                  pkg.includesTransport
                                    ? "border-status-success-border bg-status-success-bg text-status-success"
                                    : "border-border bg-card text-muted-foreground"
                                )}
                              >
                                {pkg.includesTransport
                                  ? "Transport: Included"
                                  : "Transport: Excluded"}
                              </Badge>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-xs",
                                  ziyarat.included
                                    ? "border-status-info-border bg-status-info-bg text-status-info"
                                    : "border-status-warning-border bg-status-warning-bg text-status-warning"
                                )}
                              >
                                {ziyarat.label}
                              </Badge>
                            </div>
                          </div>
                        )
                      })}
                      {selectedPackages.length > 6 && (
                        <p className="text-xs text-muted-foreground">
                          Plus {selectedPackages.length - 6} more selected
                          packages verified automatically on render.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <Separator />

                {/* Uplift, Validity & Custom Title */}
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="studio-custom-title">
                      Custom Poster Title (optional)
                    </FieldLabel>
                    <Input
                      id="studio-custom-title"
                      maxLength={120}
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder={
                        templateKind === "single_spotlight_4k"
                          ? "Leave blank to use package heading"
                          : "e.g. RAMADAN 2027 UMRAH PACKAGES"
                      }
                    />
                  </Field>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="studio-markup-delta">
                        Margin Uplift (PKR)
                      </FieldLabel>
                      <Input
                        id="studio-markup-delta"
                        type="number"
                        step={500}
                        min={allowNegativeMarkup ? -250000 : 0}
                        max={500000}
                        value={markupDeltaInput}
                        onChange={(e) => setMarkupDeltaInput(e.target.value)}
                        className="font-mono tabular-nums"
                      />
                      <FieldDescription>
                        {allowNegativeMarkup
                          ? "Flat PKR delta on poster prices."
                          : "Flat PKR uplift (>= 0) above retail."}
                      </FieldDescription>
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="studio-valid-until">
                        Valid Until (RT-17)
                      </FieldLabel>
                      <Input
                        id="studio-valid-until"
                        type="datetime-local"
                        value={validUntilLocal}
                        onChange={(e) => setValidUntilLocal(e.target.value)}
                        className="font-mono tabular-nums"
                      />
                      <FieldDescription>Defaults to +48 hours.</FieldDescription>
                    </Field>
                  </div>
                </FieldGroup>
              </>
            ) : (
              /* LUXURY A4 QUOTATION PDF CONTROLS */
              <>
                <div className="flex flex-col gap-2.5">
                  <Label
                    htmlFor="studio-quote-search"
                    className="text-sm font-medium text-foreground"
                  >
                    Select Customer Quote
                  </Label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      id="studio-quote-search"
                      value={quoteSearch}
                      onChange={(e) => setQuoteSearch(e.target.value)}
                      placeholder="Search quote code, title, or customer…"
                      className="pl-8"
                    />
                  </div>

                  <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto rounded-lg border border-border bg-background p-2">
                    {filteredQuotes.length === 0 ? (
                      <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                        No customer quotes match this search.
                      </div>
                    ) : (
                      filteredQuotes.map((quote) => {
                        const isSelected = quote.id === selectedQuoteId
                        return (
                          <button
                            key={quote.id}
                            type="button"
                            onClick={() => handleSelectQuote(quote)}
                            className={cn(
                              "flex w-full cursor-pointer flex-col gap-1 rounded-lg border px-3 py-2.5 text-left whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring active:bg-secondary/70 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
                              isSelected
                                ? "border-primary bg-card"
                                : "border-transparent bg-card/70 hover:border-border hover:bg-card"
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                                {quote.quoteCode}
                              </span>
                              {quote.hasUnapprovedBelowFloor ? (
                                <Badge
                                  variant="outline"
                                  className="border-status-warning-border bg-status-warning-bg text-xs whitespace-nowrap text-status-warning"
                                >
                                  Needs Approval
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-xs whitespace-nowrap"
                                >
                                  {quote.options.length} opts
                                </Badge>
                              )}
                            </div>
                            <span className="truncate text-sm font-medium text-foreground">
                              {quote.title}
                            </span>
                            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                              <span className="min-w-0 truncate">
                                {quote.customerName}
                              </span>
                              <span className="shrink-0 whitespace-nowrap tabular-nums">
                                {quote.adults}A / {quote.children}C /{" "}
                                {quote.infants}I
                              </span>
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>
                </div>

                {selectedQuote && (
                  <>
                    <div className="flex flex-col gap-2 rounded-lg border border-border bg-secondary/40 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-foreground">
                          {selectedQuote.customerName}
                        </span>
                        <span className="font-mono tabular-nums text-muted-foreground">
                          {selectedQuote.customerCode}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                        <span className="tabular-nums">
                          {selectedQuote.adults} Adults
                        </span>
                        <span className="tabular-nums">
                          {selectedQuote.children} Children (
                          {selectedQuote.childrenWithoutBed} no bed)
                        </span>
                        <span className="tabular-nums">
                          {selectedQuote.infants} Infants
                        </span>
                        <span className="tabular-nums">
                          {selectedQuote.options.length} Options
                        </span>
                      </div>
                      {selectedQuote.options.length > 0 && (
                        <div className="flex flex-col gap-1 border-t border-border pt-2">
                          {selectedQuote.options.map((opt, idx) => (
                            <div
                              key={opt.id}
                              className="flex items-center justify-between gap-2"
                            >
                              <span className="truncate text-foreground">
                                Option {String.fromCharCode(65 + idx)}:{" "}
                                {opt.label}
                              </span>
                              <span className="font-mono whitespace-nowrap tabular-nums text-gold-text">
                                {formatPkr(opt.totalRetailPkr)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {selectedQuote.hasUnapprovedBelowFloor && !isSuperAdmin && (
                      <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
                        <ShieldAlert aria-hidden="true" />
                        <AlertTitle>Discount Approval Required (D-09)</AlertTitle>
                        <AlertDescription className="text-status-warning">
                          This quote includes an option below the agency floor.
                          Generate and Export stay locked until a Super Admin
                          approves the discount in Quote Builder.
                        </AlertDescription>
                      </Alert>
                    )}

                    {selectedQuote.hasUnapprovedBelowFloor && isSuperAdmin && (
                      <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
                        <AlertTriangle aria-hidden="true" />
                        <AlertTitle>Pending Discount Approval</AlertTitle>
                        <AlertDescription className="text-status-warning">
                          Super Admin can preview or export now, or approve the
                          discount in Quote Builder so staff can send it.
                        </AlertDescription>
                      </Alert>
                    )}
                  </>
                )}

                <Separator />

                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="studio-pdf-title">
                      Custom PDF Title (optional)
                    </FieldLabel>
                    <Input
                      id="studio-pdf-title"
                      maxLength={120}
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="Leave blank to use quote title"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="studio-pdf-valid-until">
                      Valid Until Override (RT-17)
                    </FieldLabel>
                    <Input
                      id="studio-pdf-valid-until"
                      type="datetime-local"
                      value={validUntilLocal}
                      onChange={(e) => setValidUntilLocal(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </Field>

                  <div
                    className={cn(
                      "flex items-start justify-between gap-3 rounded-lg border border-border p-3",
                      !agencyBank.ibanVerified && "bg-secondary/40"
                    )}
                  >
                    <div className="flex flex-col gap-1">
                      <Label
                        htmlFor="studio-show-iban"
                        className="flex items-center gap-1.5 text-sm font-medium text-foreground"
                      >
                        {!agencyBank.ibanVerified && (
                          <Lock
                            className="size-3.5 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        Include Agency Bank IBAN
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {agencyBank.ibanVerified
                          ? `Verified account ready${agencyBank.bankName ? ` (${agencyBank.bankName})` : ""}.`
                          : "Disabled until agency bank IBAN is verified in Settings (OD-03)."}
                      </p>
                    </div>
                    <Switch
                      id="studio-show-iban"
                      checked={effectiveShowBankIban}
                      disabled={!agencyBank.ibanVerified}
                      onCheckedChange={(checked) => setShowBankIban(checked)}
                    />
                  </div>
                </FieldGroup>
              </>
            )}
          </CardContent>
        </Card>

        {/* RIGHT LIVE BRANDED PREVIEW CANVAS (7 cols) */}
        <Card className="min-w-0 border border-border bg-card shadow-none lg:col-span-7">
          <CardHeader className="flex flex-col gap-3 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="font-heading text-base font-semibold text-foreground">
                  Live Branded Preview
                </CardTitle>
                <Badge variant="outline" className="text-xs whitespace-nowrap">
                  {formatAspectLabel(effectiveAspectRatio)}
                </Badge>
                {matchingSavedDoc ? (
                  <Badge
                    variant="outline"
                    className="border-status-success-border bg-status-success-bg text-xs whitespace-nowrap text-status-success"
                  >
                    <span>Saved</span>
                    <span className="font-mono tabular-nums">
                      {matchingSavedDoc.docCode}
                    </span>
                  </Badge>
                ) : (
                  <Badge
                    variant="secondary"
                    className="text-xs whitespace-nowrap"
                  >
                    Draft Preview
                  </Badge>
                )}
              </div>
              {isPreviewLoading && (
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Spinner className="size-3.5" />
                  Rendering…
                </span>
              )}
            </div>

            {/* Primary Studio Action Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPreviewNonce((n) => n + 1)}
                disabled={!canRender || isPreviewLoading}
                className="whitespace-nowrap"
              >
                <RefreshCw data-icon="inline-start" aria-hidden="true" />
                Refresh Live Preview
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={handleGenerateAndSave}
                disabled={!canRender || isGenerating}
                className="whitespace-nowrap"
              >
                {isGenerating ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <Save data-icon="inline-start" aria-hidden="true" />
                )}
                Generate &amp; Save Export
              </Button>

              {isPosterMode ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCopyPngToClipboard}
                    disabled={!canRender || isCopyingPng}
                    className="whitespace-nowrap"
                  >
                    {isCopyingPng ? (
                      <Spinner data-icon="inline-start" />
                    ) : copiedPngSuccess ? (
                      <Check data-icon="inline-start" aria-hidden="true" />
                    ) : (
                      <Copy data-icon="inline-start" aria-hidden="true" />
                    )}
                    {copiedPngSuccess ? "Copied PNG" : "Copy PNG to Clipboard"}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleDownload4kPng}
                    disabled={!canRender || isDownloadingPng}
                    className="whitespace-nowrap"
                  >
                    {isDownloadingPng ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <Download data-icon="inline-start" aria-hidden="true" />
                    )}
                    Download 4K PNG
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleOpenPrintHtml}
                    disabled={!canRender || isOpeningPrint}
                    className="whitespace-nowrap"
                  >
                    {isOpeningPrint ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <Printer data-icon="inline-start" aria-hidden="true" />
                    )}
                    Print / Save Vector PDF
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleOpenPrintHtml}
                  disabled={!canRender || isOpeningPrint}
                  className="whitespace-nowrap"
                >
                  {isOpeningPrint ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <Printer data-icon="inline-start" aria-hidden="true" />
                  )}
                  Open / Print Luxury A4 PDF
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-3 pt-4">
            {statusBanner && (
              <Alert
                variant={
                  statusBanner.tone === "danger" ? "destructive" : "default"
                }
                className={cn(
                  statusBanner.tone === "success" &&
                    "border-status-success-border bg-status-success-bg text-status-success",
                  statusBanner.tone === "warning" &&
                    "border-status-warning-border bg-status-warning-bg text-status-warning",
                  statusBanner.tone === "danger" &&
                    "border-status-danger-border bg-status-danger-bg text-status-danger"
                )}
              >
                {statusBanner.tone === "success" ? (
                  <CheckCircle2 aria-hidden="true" />
                ) : (
                  <AlertTriangle aria-hidden="true" />
                )}
                <AlertDescription
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2",
                    statusBanner.tone === "success" && "text-status-success",
                    statusBanner.tone === "warning" && "text-status-warning",
                    statusBanner.tone === "danger" && "text-status-danger"
                  )}
                >
                  <span>{statusBanner.text}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setStatusBanner(null)}
                    className="h-7 px-2 text-xs whitespace-nowrap"
                  >
                    Dismiss
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            <div
              className="relative overflow-hidden rounded-xl border border-border bg-secondary/50 p-2"
              aria-busy={isPreviewLoading}
            >
              {isQuoteFloorBlocked ? (
                <div className="py-20">
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <Lock aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>Quote Locked Pending Approval</EmptyTitle>
                      <EmptyDescription>
                        A Super Admin must approve the below-floor discount
                        before staff can preview or export this quotation PDF.
                      </EmptyDescription>
                    </EmptyHeader>
                    {selectedQuote && (
                      <Button
                        variant="outline"
                        size="sm"
                        nativeButton={false}
                        render={
                          <Link
                            href={`/admin/desk/quotes?quoteId=${encodeURIComponent(selectedQuote.id)}`}
                          />
                        }
                      >
                        Open Quote Builder
                      </Button>
                    )}
                  </Empty>
                </div>
              ) : !requestPayload ? (
                <div className="py-20">
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <Sparkles aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>Select content to preview</EmptyTitle>
                      <EmptyDescription>
                        {templateKind === "luxury_quote_pdf"
                          ? "Choose a customer quote from the left pane to render the 3-page Luxury A4 quotation."
                          : "Choose at least one published package to render the live branded poster preview."}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </div>
              ) : previewError ? (
                <div className="p-4">
                  <Alert
                    variant="destructive"
                    className="border-status-danger-border bg-status-danger-bg text-status-danger"
                  >
                    <AlertTriangle aria-hidden="true" />
                    <AlertTitle>Preview unavailable</AlertTitle>
                    <AlertDescription className="text-status-danger">
                      {previewError}
                    </AlertDescription>
                  </Alert>
                </div>
              ) : previewSrcDoc ? (
                <iframe
                  title="Live Studio Document Preview"
                  sandbox=""
                  srcDoc={previewSrcDoc}
                  className={cn(
                    "w-full rounded-lg border border-border bg-card",
                    templateKind === "luxury_quote_pdf"
                      ? "h-[760px]"
                      : aspectRatio === "1080x1920"
                        ? "h-[780px]"
                        : "h-[680px]"
                  )}
                />
              ) : (
                <div className="flex h-[520px] items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Spinner />
                  Preparing branded preview…
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Collapsible Generated Documents History Table */}
      <Collapsible open={isHistoryOpen} onOpenChange={setIsHistoryOpen}>
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <div className="flex flex-col gap-0.5">
              <CardTitle className="font-heading text-base font-semibold text-foreground">
                Generated Documents History ({documents.length})
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Recent retail-only poster and quotation exports stored with
                traceable ART codes.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={refreshHistory}
                disabled={isRefreshingHistory}
                className="whitespace-nowrap"
              >
                {isRefreshingHistory ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <RefreshCw data-icon="inline-start" aria-hidden="true" />
                )}
                Refresh
              </Button>
              <CollapsibleTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="whitespace-nowrap"
                  />
                }
              >
                {isHistoryOpen ? (
                  <>
                    <ChevronUp data-icon="inline-start" aria-hidden="true" />
                    Hide
                  </>
                ) : (
                  <>
                    <ChevronDown data-icon="inline-start" aria-hidden="true" />
                    Show
                  </>
                )}
              </CollapsibleTrigger>
            </div>
          </CardHeader>

          <CollapsibleContent>
            <CardContent className="border-t border-border pt-4">
              {documents.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  No Studio documents saved yet. Click Generate &amp; Save
                  Export above to create an auditable export.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Doc Code</TableHead>
                        <TableHead>Template</TableHead>
                        <TableHead>Aspect Ratio</TableHead>
                        <TableHead>Valid Until</TableHead>
                        <TableHead>Created At</TableHead>
                        <TableHead className="text-right">Exports</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {documents.map((doc) => (
                        <TableRow key={doc.id}>
                          <TableCell className="font-mono text-xs font-semibold whitespace-nowrap tabular-nums text-foreground">
                            {doc.docCode}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className="text-xs whitespace-nowrap"
                            >
                              {TEMPLATE_LABELS[doc.templateKind]}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">
                            {formatAspectLabel(doc.aspectRatio)}
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">
                            {formatTimestampShort(doc.validUntilIso)}
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">
                            {formatTimestampShort(doc.createdAtIso)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              {doc.renderUrls.png4k && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="whitespace-nowrap"
                                  nativeButton={false}
                                  render={
                                    <a
                                      href={`${doc.renderUrls.png4k}&download=1`}
                                      download={`${doc.docCode}-4K.png`}
                                    />
                                  }
                                >
                                  <Download
                                    data-icon="inline-start"
                                    aria-hidden="true"
                                  />
                                  4K PNG
                                </Button>
                              )}
                              <Button
                                variant="outline"
                                size="sm"
                                className="whitespace-nowrap"
                                nativeButton={false}
                                render={
                                  <a
                                    href={doc.renderUrls.html}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  />
                                }
                              >
                                <ExternalLink
                                  data-icon="inline-start"
                                  aria-hidden="true"
                                />
                                Open Print PDF
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    </div>
  )
}
