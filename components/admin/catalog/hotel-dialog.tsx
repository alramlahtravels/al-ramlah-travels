"use client"

import * as React from "react"
import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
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
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { toast } from "@/components/ui/toast"
import { upsertHotel } from "@/app/actions/catalog"
import { shouldBypassNextImageOptimization } from "@/components/seo/umrah-pricing-helpers"
import {
  buildFallbackGoogleMapsUrl,
  computeHaramDistanceMeters,
  isAllowedGoogleMapsUrl,
  sanitizeSafeHotelPhotoUrl,
} from "@/lib/domain/hotel-canonical"
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Coins,
  Compass,
  ExternalLink,
  ImagePlus,
  Images,
  Link2,
  Loader2,
  MapPin,
  Plus,
  Trash2,
  Upload,
} from "lucide-react"

const MAX_HOTEL_IMAGE_BYTES = 25 * 1024 * 1024 // 25 MB
const MAX_HOTEL_GALLERY_PHOTOS = 20
const HOTEL_IMAGE_MIME_ALLOWLIST = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
])

interface PresignApiSuccess {
  success: true
  uploadUrl: string
  publicUrl: string
  key: string
  contentType?: string
  mode: "r2_presigned" | "local_put"
}

function resolveHotelImageMime(file: File): string | null {
  const lowerType = file.type.trim().toLowerCase()
  if (HOTEL_IMAGE_MIME_ALLOWLIST.has(lowerType)) {
    return lowerType === "image/jpg" ? "image/jpeg" : lowerType
  }
  const lowerName = file.name.trim().toLowerCase()
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
    return "image/jpeg"
  }
  if (lowerName.endsWith(".png")) {
    return "image/png"
  }
  if (lowerName.endsWith(".webp")) {
    return "image/webp"
  }
  return null
}

// satisfies AC-6
export function isRenderablePreviewUrl(raw: string): boolean {
  return sanitizeSafeHotelPhotoUrl(raw) !== null
}

async function uploadHotelImageViaPresign(params: {
  file: File
  folder: "hotels/cover" | "hotels/gallery"
  onProgress: (pct: number) => void
  onXhrCreate: (xhr: XMLHttpRequest) => void
}): Promise<
  | { ok: true; publicUrl: string }
  | { ok: false; aborted?: boolean; error: string }
> {
  const { file, folder, onProgress, onXhrCreate } = params

  if (file.size <= 0) {
    return { ok: false, error: `"${file.name}" is empty.` }
  }
  if (file.size > MAX_HOTEL_IMAGE_BYTES) {
    return {
      ok: false,
      error: `"${file.name}" exceeds the 25 MB limit.`,
    }
  }

  const clientMime = resolveHotelImageMime(file)
  if (!clientMime) {
    return {
      ok: false,
      error: `"${file.name}" must be a JPEG, PNG, or WebP image (max 25 MB).`,
    }
  }

  const presignResponse = await fetch("/api/uploads/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      contentType: clientMime,
      folder,
      sizeBytes: file.size,
    }),
  })

  let presignJson:
    PresignApiSuccess | { success: false; error?: string } | null = null
  try {
    presignJson = (await presignResponse.json()) as
      PresignApiSuccess | { success: false; error?: string }
  } catch {
    return { ok: false, error: "Unexpected response from upload presigner." }
  }

  if (!presignResponse.ok || !presignJson || !presignJson.success) {
    const message =
      (presignJson && "error" in presignJson && presignJson.error) ||
      "Failed to initialize image upload."
    return { ok: false, error: message }
  }

  const canonicalMime = presignJson.contentType || clientMime
  const presigned = presignJson

  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest()
    onXhrCreate(xhr)
    xhr.open("PUT", presigned.uploadUrl, true)
    xhr.withCredentials = !/^https?:\/\//i.test(presigned.uploadUrl)
    xhr.setRequestHeader("Content-Type", canonicalMime)

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(100, Math.round((evt.loaded / evt.total) * 100))
        onProgress(pct)
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        let finalUrl = presigned.publicUrl
        if (presigned.mode === "local_put" && xhr.responseText) {
          try {
            const parsed = JSON.parse(xhr.responseText) as {
              publicUrl?: string
            }
            if (parsed.publicUrl) finalUrl = parsed.publicUrl
          } catch {
            // Keep presigned local fallback defaults
          }
        }
        resolve({ ok: true, publicUrl: finalUrl })
        return
      }

      let serverMsg = `Upload failed (HTTP ${xhr.status}).`
      if (xhr.responseText) {
        try {
          const errJson = JSON.parse(xhr.responseText) as { error?: string }
          if (errJson.error) serverMsg = errJson.error
        } catch {
          // Keep HTTP status fallback
        }
      }
      resolve({ ok: false, error: serverMsg })
    }

    xhr.onerror = () => {
      resolve({
        ok: false,
        error: `Network error while uploading "${file.name}".`,
      })
    }

    xhr.onabort = () => {
      resolve({ ok: false, aborted: true, error: "Upload cancelled." })
    }

    xhr.send(file)
  })
}

export interface HotelData {
  id?: string
  name: string
  city: "makkah" | "madinah"
  starRating: number | null
  distanceMeters: number | null
  distanceLabel: string
  accessType: "walking" | "shuttle"
  canonicalKey?: string
  googleMapsUrl?: string | null
  latitude?: number | null
  longitude?: number | null
  isVerified?: boolean
  imageUrl: string
  galleryUrls?: string[]
  amenities?: string[]
  allowsSharedRooms: boolean
  allowsPrivateRooms: boolean
  availableRoomTypes: ("double" | "triple" | "quad")[]
  offersDining?: boolean
  locationNotes?: string | null
  isFeatured: boolean
  isActive: boolean
  sortOrder: number
}

interface HotelDialogProps {
  hotel?: HotelData
  trigger?: React.ReactNode
}

function HotelFormBody({
  hotel,
  onSuccess,
}: {
  hotel?: HotelData
  onSuccess: () => void
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [name, setName] = useState(hotel?.name ?? "")
  const [city, setCity] = useState<"makkah" | "madinah">(
    hotel?.city ?? "makkah"
  )
  const [starRatingStr, setStarRatingStr] = useState<string>(
    hotel
      ? hotel.starRating !== null &&
        hotel.starRating >= 1 &&
        hotel.starRating <= 5
        ? String(hotel.starRating)
        : "unrated"
      : "5"
  )
  const [distanceMetersStr, setDistanceMetersStr] = useState<string>(
    hotel
      ? hotel.distanceMeters !== null && hotel.distanceMeters !== undefined
        ? String(hotel.distanceMeters)
        : ""
      : "150"
  )
  const [distanceLabel, setDistanceLabel] = useState(
    hotel?.distanceLabel ??
      (hotel ? "Distance TBD" : "150m from Haram Courtyard")
  )
  const [accessType, setAccessType] = useState<"walking" | "shuttle">(
    hotel?.accessType ?? "walking"
  )
  const [googleMapsUrl, setGoogleMapsUrl] = useState(hotel?.googleMapsUrl ?? "")
  const [latitudeStr, setLatitudeStr] = useState(
    hotel?.latitude !== null && hotel?.latitude !== undefined
      ? String(hotel.latitude)
      : ""
  )
  const [longitudeStr, setLongitudeStr] = useState(
    hotel?.longitude !== null && hotel?.longitude !== undefined
      ? String(hotel.longitude)
      : ""
  )
  const [isVerified, setIsVerified] = useState<boolean>(
    hotel?.isVerified ?? true
  )
  const [imageUrl, setImageUrl] = useState(hotel?.imageUrl ?? "")
  const [showCoverUrlInput, setShowCoverUrlInput] = useState(false)
  const [coverUploading, setCoverUploading] = useState(false)
  const [coverProgress, setCoverProgress] = useState(0)
  const [coverDragActive, setCoverDragActive] = useState(false)

  const [galleryUrls, setGalleryUrls] = useState<string[]>(
    hotel?.galleryUrls ?? []
  )
  const [newGalleryUrl, setNewGalleryUrl] = useState("")
  const [galleryUploading, setGalleryUploading] = useState(false)
  const [galleryDragActive, setGalleryDragActive] = useState(false)
  const [galleryUploadStatus, setGalleryUploadStatus] = useState<{
    current: number
    total: number
    fileName: string
    progress: number
  } | null>(null)

  const [amenitiesStr, setAmenitiesStr] = useState(
    hotel?.amenities
      ? hotel.amenities.join(", ")
      : "Free WiFi, 24/7 Room Service, Haram View"
  )
  const [allowsSharedRooms, setAllowsSharedRooms] = useState(
    hotel?.allowsSharedRooms ?? true
  )
  const [allowsPrivateRooms, setAllowsPrivateRooms] = useState(
    hotel?.allowsPrivateRooms ?? true
  )
  const [isFeatured, setIsFeatured] = useState(hotel?.isFeatured ?? false)
  const [isActive, setIsActive] = useState(hotel?.isActive ?? true)
  const [sortOrder, setSortOrder] = useState(hotel?.sortOrder ?? 0)

  const [offersDining, setOffersDining] = useState<boolean>(
    hotel?.offersDining ?? true
  )
  const [locationNotes, setLocationNotes] = useState<string>(
    hotel?.locationNotes ?? ""
  )

  const [doubleRoom, setDoubleRoom] = useState(
    hotel?.availableRoomTypes?.includes("double") ?? true
  )
  const [tripleRoom, setTripleRoom] = useState(
    hotel?.availableRoomTypes?.includes("triple") ?? true
  )
  const [quadRoom, setQuadRoom] = useState(
    hotel?.availableRoomTypes?.includes("quad") ?? true
  )

  const coverInputRef = useRef<HTMLInputElement | null>(null)
  const galleryInputRef = useRef<HTMLInputElement | null>(null)
  const uploadLifecycleRef = useRef<{
    coverXhr: XMLHttpRequest | null
    galleryXhr: XMLHttpRequest | null
    cancelled: boolean
  }>({
    coverXhr: null,
    galleryXhr: null,
    cancelled: false,
  })

  useEffect(() => {
    const lifecycle = uploadLifecycleRef.current
    lifecycle.cancelled = false
    return () => {
      lifecycle.cancelled = true
      lifecycle.coverXhr?.abort()
      lifecycle.galleryXhr?.abort()
    }
  }, [])

  async function handleCoverUpload(file: File) {
    setError(null)
    const lifecycle = uploadLifecycleRef.current
    lifecycle.coverXhr?.abort()
    setCoverUploading(true)
    setCoverProgress(0)

    try {
      const outcome = await uploadHotelImageViaPresign({
        file,
        folder: "hotels/cover",
        onProgress: (pct) => {
          if (!lifecycle.cancelled) setCoverProgress(pct)
        },
        onXhrCreate: (xhr) => {
          lifecycle.coverXhr = xhr
        },
      })
      lifecycle.coverXhr = null

      if (lifecycle.cancelled) return
      if (!outcome.ok) {
        if (!outcome.aborted) {
          setError(outcome.error)
          toast.add({
            title: "Cover upload failed",
            description: outcome.error,
            type: "error",
          })
        }
        return
      }

      setImageUrl(outcome.publicUrl)
      setCoverProgress(100)
      toast.add({ title: "Cover photo uploaded", type: "success" })
    } catch (err: unknown) {
      if (!lifecycle.cancelled) {
        const msg =
          err instanceof Error ? err.message : "Failed to upload cover photo."
        setError(msg)
        toast.add({
          title: "Cover upload failed",
          description: msg,
          type: "error",
        })
      }
    } finally {
      lifecycle.coverXhr = null
      if (!lifecycle.cancelled) {
        setCoverUploading(false)
      }
    }
  }

  function handleRemoveCoverPhoto() {
    uploadLifecycleRef.current.coverXhr?.abort()
    uploadLifecycleRef.current.coverXhr = null
    setCoverUploading(false)
    setCoverProgress(0)
    setImageUrl("")
    if (coverInputRef.current) {
      coverInputRef.current.value = ""
    }
  }

  async function handleGalleryUpload(files: FileList | File[]) {
    const list = Array.from(files)
    if (list.length === 0) return

    setError(null)
    const remainingSlots = MAX_HOTEL_GALLERY_PHOTOS - galleryUrls.length
    if (remainingSlots <= 0) {
      const msg = `Maximum ${MAX_HOTEL_GALLERY_PHOTOS} gallery photos allowed per hotel.`
      setError(msg)
      toast.add({
        title: "Gallery limit reached",
        description: msg,
        type: "error",
      })
      return
    }

    const queue = list.slice(0, remainingSlots)
    if (list.length > remainingSlots) {
      toast.add({
        title: "Gallery upload capped",
        description: `Uploading first ${remainingSlots} of ${list.length} selected photos (max ${MAX_HOTEL_GALLERY_PHOTOS}).`,
        type: "info",
      })
    }

    const lifecycle = uploadLifecycleRef.current
    lifecycle.galleryXhr?.abort()
    setGalleryUploading(true)

    const failures: string[] = []
    let uploadedCount = 0

    try {
      for (let i = 0; i < queue.length; i++) {
        if (lifecycle.cancelled) break
        const file = queue[i]!
        setGalleryUploadStatus({
          current: i + 1,
          total: queue.length,
          fileName: file.name,
          progress: 0,
        })

        const outcome = await uploadHotelImageViaPresign({
          file,
          folder: "hotels/gallery",
          onProgress: (pct) => {
            if (!lifecycle.cancelled) {
              setGalleryUploadStatus({
                current: i + 1,
                total: queue.length,
                fileName: file.name,
                progress: pct,
              })
            }
          },
          onXhrCreate: (xhr) => {
            lifecycle.galleryXhr = xhr
          },
        })
        lifecycle.galleryXhr = null

        if (lifecycle.cancelled) break
        if (!outcome.ok) {
          if (outcome.aborted) break
          failures.push(outcome.error)
          continue
        }

        uploadedCount += 1
        setGalleryUrls((prev) =>
          prev.includes(outcome.publicUrl) ? prev : [...prev, outcome.publicUrl]
        )
      }

      if (!lifecycle.cancelled) {
        if (failures.length > 0) {
          const msg = failures.join(" ")
          setError(msg)
          toast.add({
            title: "Some gallery uploads failed",
            description: msg,
            type: "error",
          })
        } else if (uploadedCount > 0) {
          toast.add({
            title:
              uploadedCount === 1
                ? "Gallery photo uploaded"
                : `${uploadedCount} gallery photos uploaded`,
            type: "success",
          })
        }
      }
    } catch (err: unknown) {
      if (!lifecycle.cancelled) {
        const msg =
          err instanceof Error
            ? err.message
            : "Failed to upload gallery photos."
        setError(msg)
        toast.add({
          title: "Gallery upload failed",
          description: msg,
          type: "error",
        })
      }
    } finally {
      lifecycle.galleryXhr = null
      if (!lifecycle.cancelled) {
        setGalleryUploading(false)
        setGalleryUploadStatus(null)
      }
    }
  }

  function handleAddGalleryItem() {
    const trimmed = newGalleryUrl.trim()
    if (!trimmed) return
    if (galleryUrls.length >= MAX_HOTEL_GALLERY_PHOTOS) {
      setError(`Maximum ${MAX_HOTEL_GALLERY_PHOTOS} gallery photos allowed.`)
      return
    }
    if (!galleryUrls.includes(trimmed)) {
      setGalleryUrls((prev) => [...prev, trimmed])
    }
    setNewGalleryUrl("")
  }

  const trimmedMapsUrl = googleMapsUrl.trim()
  const mapsUrlInvalid =
    trimmedMapsUrl.length > 0 && !isAllowedGoogleMapsUrl(trimmedMapsUrl)

  const trimmedLat = latitudeStr.trim()
  const trimmedLng = longitudeStr.trim()
  const hasLat = trimmedLat.length > 0
  const hasLng = trimmedLng.length > 0
  const partialCoordinates = hasLat !== hasLng
  const parsedLat = hasLat ? Number(trimmedLat) : null
  const parsedLng = hasLng ? Number(trimmedLng) : null
  const latInvalid =
    parsedLat !== null &&
    (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)
  const lngInvalid =
    parsedLng !== null &&
    (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180)
  const hasValidCoordinates =
    hasLat &&
    hasLng &&
    parsedLat !== null &&
    parsedLng !== null &&
    !latInvalid &&
    !lngInvalid

  const previewMapHref =
    !mapsUrlInvalid && trimmedMapsUrl
      ? trimmedMapsUrl
      : buildFallbackGoogleMapsUrl(
          name.trim() ||
            (city === "makkah" ? "Masjid al-Haram" : "Masjid an-Nabawi"),
          city
        )

  function handleCalculateHaramDistance() {
    if (partialCoordinates) {
      setError(
        "Both latitude and longitude must be provided together to calculate Haram distance."
      )
      return
    }
    if (!hasValidCoordinates || parsedLat === null || parsedLng === null) {
      setError(
        "Enter valid numeric coordinates (Latitude -90 to 90, Longitude -180 to 180)."
      )
      return
    }

    const computedMeters = computeHaramDistanceMeters(
      city,
      parsedLat,
      parsedLng
    )
    setDistanceMetersStr(String(computedMeters))
    setDistanceLabel(
      city === "makkah"
        ? `${computedMeters}m from Haram`
        : `${computedMeters}m from Masjid an-Nabawi`
    )
    setError(null)
    toast.add({
      title: "Haram distance calculated",
      description: `${computedMeters} m`,
      type: "success",
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (coverUploading || galleryUploading) {
      setError("Please wait for active image uploads to finish before saving.")
      return
    }

    if (mapsUrlInvalid) {
      setError(
        "Google Maps URL must be an https:// link on google.com/maps, maps.google.com, maps.app.goo.gl, or goo.gl/maps."
      )
      return
    }

    if (partialCoordinates) {
      setError(
        "Both latitude and longitude must be provided together (or leave both blank)."
      )
      return
    }

    if (latInvalid || lngInvalid) {
      setError(
        "Latitude must be between -90 and 90, and longitude must be between -180 and 180."
      )
      return
    }

    const trimmedDist = distanceMetersStr.trim()
    let parsedDist: number | null = null
    if (trimmedDist.length > 0) {
      const distNum = Number(trimmedDist)
      if (!Number.isInteger(distNum) || distNum < 0 || distNum > 50_000) {
        setError(
          "Distance to Haram must be a whole number between 0 and 50,000 meters (or leave blank if unknown)."
        )
        return
      }
      parsedDist = distNum
    }

    const parsedStar =
      starRatingStr === "unrated" ? null : Number(starRatingStr)
    if (
      parsedStar !== null &&
      (!Number.isInteger(parsedStar) || parsedStar < 1 || parsedStar > 5)
    ) {
      setError("Select a valid star rating (1 to 5 stars) or Unrated.")
      return
    }

    setLoading(true)
    setError(null)

    const roomTypes: ("double" | "triple" | "quad")[] = []
    if (doubleRoom) roomTypes.push("double")
    if (tripleRoom) roomTypes.push("triple")
    if (quadRoom) roomTypes.push("quad")

    const amenitiesList = amenitiesStr
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    try {
      const res = await upsertHotel({
        id: hotel?.id,
        name,
        city,
        starRating: parsedStar,
        distanceMeters: parsedDist,
        distanceLabel,
        accessType,
        googleMapsUrl: trimmedMapsUrl || null,
        latitude: parsedLat,
        longitude: parsedLng,
        isVerified,
        imageUrl: imageUrl.trim(),
        galleryUrls,
        amenities: amenitiesList,
        allowsSharedRooms,
        allowsPrivateRooms,
        availableRoomTypes:
          roomTypes.length > 0 ? roomTypes : ["double", "triple", "quad"],
        offersDining,
        availableMealPlans: offersDining
          ? ["room_only", "breakfast", "half_board", "full_board"]
          : ["room_only"],
        locationNotes: locationNotes || undefined,
        isFeatured,
        isActive,
        sortOrder,
      })
      if (res.success) {
        toast.add({
          title: hotel ? "Hotel updated" : "Hotel added",
          description: name,
          type: "success",
        })
        onSuccess()
        router.refresh()
      } else {
        const msg =
          res.error || "Failed to save hotel. Please check your inputs."
        setError(msg)
        toast.add({ title: "Save failed", description: msg, type: "error" })
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to save hotel. Please check your inputs."
      setError(msg)
      toast.add({ title: "Save failed", description: msg, type: "error" })
    } finally {
      setLoading(false)
    }
  }

  const trimmedImageUrl = imageUrl.trim()
  const hasPreviewCover = isRenderablePreviewUrl(trimmedImageUrl)
  const isBusy = loading || coverUploading || galleryUploading

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {hotel ? `Edit ${hotel.name}` : "Add New Hotel to Catalog"}
        </DialogTitle>
        <DialogDescription>
          Configure hotel rating, courtyard proximity, Cloudflare R2 cover and
          gallery photos, room options, and dining capabilities.
        </DialogDescription>
      </DialogHeader>

      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertDescription className="text-xs text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4 py-2">
        {/* Name & City */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="hotel-name">Hotel Name</Label>
            <Input
              id="hotel-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Swissotel Makkah Clock Tower"
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="hotel-city">Haramain City</Label>
            <NativeSelect
              id="hotel-city"
              value={city}
              onChange={(e) => setCity(e.target.value as "makkah" | "madinah")}
              className="w-full [&_select]:h-9 [&_select]:bg-background"
            >
              <NativeSelectOption value="makkah">
                Makkah Al-Mukarramah
              </NativeSelectOption>
              <NativeSelectOption value="madinah">
                Madinah Al-Munawwarah
              </NativeSelectOption>
            </NativeSelect>
          </div>
        </div>

        {/* Star Rating & Distance */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="hotel-stars">Star Rating</Label>
            <NativeSelect
              id="hotel-stars"
              value={starRatingStr}
              onChange={(e) => setStarRatingStr(e.target.value)}
              className="w-full [&_select]:h-9 [&_select]:bg-background"
            >
              <NativeSelectOption value="unrated">
                Unrated (null)
              </NativeSelectOption>
              <NativeSelectOption value="5">
                5 Stars (Luxury)
              </NativeSelectOption>
              <NativeSelectOption value="4">
                4 Stars (Premium)
              </NativeSelectOption>
              <NativeSelectOption value="3">
                3 Stars (Standard)
              </NativeSelectOption>
              <NativeSelectOption value="2">2 Stars</NativeSelectOption>
              <NativeSelectOption value="1">Economy</NativeSelectOption>
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="hotel-meters">Distance (Meters)</Label>
            <Input
              id="hotel-meters"
              type="number"
              min="0"
              max="50000"
              value={distanceMetersStr}
              onChange={(e) => setDistanceMetersStr(e.target.value)}
              placeholder="Unknown / TBD"
              className="font-mono tabular-nums"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="hotel-access">Access Type</Label>
            <NativeSelect
              id="hotel-access"
              value={accessType}
              onChange={(e) =>
                setAccessType(e.target.value as "walking" | "shuttle")
              }
              className="w-full [&_select]:h-9 [&_select]:bg-background"
            >
              <NativeSelectOption value="walking">
                Direct Walking
              </NativeSelectOption>
              <NativeSelectOption value="shuttle">
                Scheduled Shuttle
              </NativeSelectOption>
            </NativeSelect>
          </div>
        </div>

        {/* Distance Label */}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="distance-label">Distance Display Text</Label>
          <Input
            id="distance-label"
            value={distanceLabel}
            onChange={(e) => setDistanceLabel(e.target.value)}
            placeholder="e.g. 450m from Haram or Distance TBD"
            required
          />
        </div>

        {/* Public Verification Toggle */}
        <div className="flex items-start gap-3 rounded-xl border border-border bg-secondary/40 p-3.5">
          <Checkbox
            id="hotel-is-verified"
            checked={isVerified}
            onCheckedChange={(checked) => setIsVerified(checked === true)}
            className="mt-0.5"
          />
          <div className="flex flex-col gap-0.5">
            <Label
              htmlFor="hotel-is-verified"
              className="cursor-pointer text-xs font-semibold text-foreground"
            >
              Verified for Public /hotels &amp; Sitemap
            </Label>
            <p className="text-xs text-muted-foreground">
              Unverified vendor-synced hotels stay hidden from public /hotels
              pages and sitemap.xml until verified here.
            </p>
          </div>
        </div>

        {/* Google Maps Location & Coordinates */}
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-secondary/45 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
            <div className="flex items-center gap-2">
              <MapPin className="size-4 text-gold-text" aria-hidden="true" />
              <span className="text-xs font-semibold text-foreground">
                Google Maps Location &amp; Haram Coordinates
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              nativeButton={false}
              render={
                <a
                  href={previewMapHref}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
              className="cursor-pointer bg-background"
            >
              <ExternalLink data-icon="inline-start" aria-hidden="true" />
              <span>Open Map</span>
            </Button>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="hotel-google-maps-url"
              className="text-xs font-medium"
            >
              Google Maps URL (Optional)
            </Label>
            <Input
              id="hotel-google-maps-url"
              type="text"
              inputMode="url"
              value={googleMapsUrl}
              onChange={(e) => setGoogleMapsUrl(e.target.value)}
              placeholder="https://maps.google.com/..."
              aria-invalid={mapsUrlInvalid}
              className="bg-background text-xs"
            />
            {mapsUrlInvalid ? (
              <p role="alert" className="text-xs text-destructive">
                Enter an https:// link on google.com/maps, maps.google.com,
                maps.app.goo.gl, or goo.gl/maps.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Use Open Map to locate the pin in{" "}
                {city === "makkah" ? "Makkah" : "Madinah"} and paste its share
                URL.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hotel-latitude" className="text-xs font-medium">
                Latitude
              </Label>
              <Input
                id="hotel-latitude"
                type="number"
                step="any"
                min="-90"
                max="90"
                value={latitudeStr}
                onChange={(e) => setLatitudeStr(e.target.value)}
                placeholder={city === "makkah" ? "21.4188" : "24.4686"}
                aria-invalid={partialCoordinates || latInvalid}
                className="bg-background font-mono text-xs tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hotel-longitude" className="text-xs font-medium">
                Longitude
              </Label>
              <Input
                id="hotel-longitude"
                type="number"
                step="any"
                min="-180"
                max="180"
                value={longitudeStr}
                onChange={(e) => setLongitudeStr(e.target.value)}
                placeholder={city === "makkah" ? "39.8256" : "39.6112"}
                aria-invalid={partialCoordinates || lngInvalid}
                className="bg-background font-mono text-xs tabular-nums"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isBusy || (!hasLat && !hasLng)}
              onClick={handleCalculateHaramDistance}
              className="h-8 cursor-pointer bg-background"
            >
              <Compass data-icon="inline-start" aria-hidden="true" />
              <span>Calculate Haram Distance</span>
            </Button>
          </div>

          {(partialCoordinates || latInvalid || lngInvalid) && (
            <p role="alert" className="text-xs text-destructive">
              {partialCoordinates
                ? "Provide both latitude and longitude together (or leave both blank)."
                : "Latitude must be between -90 and 90, and longitude must be between -180 and 180."}
            </p>
          )}
        </div>

        {/* Primary Cover Photo (Cloudflare R2 Upload + Optional URL Fallback) */}
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setCoverDragActive(true)
          }}
          onDragLeave={() => setCoverDragActive(false)}
          onDrop={(e) => {
            e.preventDefault()
            setCoverDragActive(false)
            const dropped = e.dataTransfer.files?.[0]
            if (dropped) {
              void handleCoverUpload(dropped)
            }
          }}
          className={`flex flex-col gap-3 rounded-xl border border-dashed p-3.5 transition-colors motion-reduce:transition-none ${
            coverDragActive
              ? "border-primary bg-accent/40"
              : "border-border bg-secondary/40"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ImagePlus className="size-4 text-gold-text" aria-hidden="true" />
              <Label
                htmlFor="hotel-cover-file"
                className="text-xs font-semibold text-foreground"
              >
                Primary Cover Photo (Optional)
              </Label>
            </div>
            <button
              type="button"
              aria-expanded={showCoverUrlInput}
              onClick={() => setShowCoverUrlInput((prev) => !prev)}
              className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-75 disabled:pointer-events-none disabled:opacity-50"
            >
              <Link2 className="size-3" aria-hidden="true" />
              <span>{showCoverUrlInput ? "Hide URL" : "Paste URL"}</span>
              {showCoverUrlInput ? (
                <ChevronUp className="size-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3" aria-hidden="true" />
              )}
            </button>
          </div>

          {hasPreviewCover ? (
            <div className="relative h-36 w-full overflow-hidden rounded-lg border border-border bg-muted">
              <Image
                src={trimmedImageUrl}
                alt={
                  name.trim()
                    ? `${name.trim()} cover preview`
                    : "Hotel cover preview"
                }
                fill
                unoptimized={shouldBypassNextImageOptimization(trimmedImageUrl)}
                className="object-cover"
                sizes="(max-width: 640px) 100vw, 520px"
              />
            </div>
          ) : (
            <div className="flex h-28 flex-col items-center justify-center gap-1 rounded-lg border border-border/70 bg-background px-3 text-center text-xs text-muted-foreground">
              <Building2
                className="size-6 text-primary/40"
                aria-hidden="true"
              />
              <span className="font-medium text-foreground">
                Drop JPEG, PNG, or WebP cover photo
              </span>
              <span>
                Synced hotels can save without a photo or upload up to 25 MB
              </span>
            </div>
          )}

          <input
            ref={coverInputRef}
            id="hotel-cover-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Upload hotel cover photo"
            onChange={(e) => {
              const selected = e.target.files?.[0]
              if (selected) {
                void handleCoverUpload(selected)
              }
              e.target.value = ""
            }}
            className="sr-only"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={coverUploading || loading}
              onClick={() => coverInputRef.current?.click()}
              className="flex-1 cursor-pointer bg-background"
            >
              {coverUploading ? (
                <Loader2
                  data-icon="inline-start"
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Upload data-icon="inline-start" aria-hidden="true" />
              )}
              <span>
                {coverUploading
                  ? `Uploading ${coverProgress}%`
                  : trimmedImageUrl
                    ? "Replace Photo"
                    : "Upload Cover Photo"}
              </span>
            </Button>

            {(trimmedImageUrl.length > 0 || coverUploading) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={handleRemoveCoverPhoto}
                className="cursor-pointer border-status-danger-border bg-background text-status-danger hover:bg-status-danger-bg hover:text-status-danger"
              >
                <Trash2 data-icon="inline-start" aria-hidden="true" />
                <span>Remove Photo</span>
              </Button>
            )}
          </div>

          {coverUploading && (
            <div role="status" className="flex flex-col gap-1">
              <progress
                value={coverProgress}
                max={100}
                aria-label="Cover photo upload progress"
                className="h-1.5 w-full overflow-hidden rounded-full accent-primary"
              />
              <span className="text-xs text-muted-foreground tabular-nums">
                <span className="font-mono">{coverProgress}%</span> uploaded to
                Cloudflare R2
              </span>
            </div>
          )}

          {showCoverUrlInput && (
            <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5">
              <Label
                htmlFor="image-url"
                className="text-xs font-medium text-muted-foreground"
              >
                External Cover URL (https:// or /path, leave blank to clear)
              </Label>
              <Input
                id="image-url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://example.com/hotel-cover.jpg"
                className="bg-background text-xs"
              />
              {trimmedImageUrl.length > 0 && !hasPreviewCover && (
                <p className="text-xs text-status-danger">
                  Hotel image URL must use https:// (or a safe site-relative
                  path) and point to a real property photo.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Multi-Photo Gallery Upload & Strip */}
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setGalleryDragActive(true)
          }}
          onDragLeave={() => setGalleryDragActive(false)}
          onDrop={(e) => {
            e.preventDefault()
            setGalleryDragActive(false)
            if (e.dataTransfer.files?.length) {
              void handleGalleryUpload(e.dataTransfer.files)
            }
          }}
          className={`flex flex-col gap-3 rounded-xl border border-dashed p-3.5 transition-colors motion-reduce:transition-none ${
            galleryDragActive
              ? "border-primary bg-accent/40"
              : "border-border bg-secondary/40"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <Images className="size-4 text-gold-text" aria-hidden="true" />
              <span>Property Photo Gallery</span>
              <span className="font-mono text-muted-foreground tabular-nums">
                ({galleryUrls.length}/{MAX_HOTEL_GALLERY_PHOTOS})
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={
                galleryUploading ||
                loading ||
                galleryUrls.length >= MAX_HOTEL_GALLERY_PHOTOS
              }
              onClick={() => galleryInputRef.current?.click()}
              className="cursor-pointer bg-background"
            >
              {galleryUploading ? (
                <Loader2
                  data-icon="inline-start"
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Upload data-icon="inline-start" aria-hidden="true" />
              )}
              <span>{galleryUploading ? "Uploading..." : "Upload Photos"}</span>
            </Button>
          </div>

          <input
            ref={galleryInputRef}
            id="hotel-gallery-files"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            aria-label="Upload hotel gallery photos"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleGalleryUpload(e.target.files)
              }
              e.target.value = ""
            }}
            className="sr-only"
          />

          {galleryUploading && galleryUploadStatus && (
            <div
              role="status"
              className="flex flex-col gap-1 rounded-lg border border-border/70 bg-background p-2.5"
            >
              <progress
                value={galleryUploadStatus.progress}
                max={100}
                aria-label="Gallery photo upload progress"
                className="h-1.5 w-full overflow-hidden rounded-full accent-primary"
              />
              <span className="truncate text-xs text-muted-foreground tabular-nums">
                Uploading{" "}
                <span className="font-mono">
                  {galleryUploadStatus.current}/{galleryUploadStatus.total}
                </span>{" "}
                ({galleryUploadStatus.fileName}){" "}
                <span className="font-mono">
                  {galleryUploadStatus.progress}%
                </span>
              </span>
            </div>
          )}

          {galleryUrls.length > 0 ? (
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
              {galleryUrls.map((gUrl, idx) => {
                const canPreview = isRenderablePreviewUrl(gUrl)
                return (
                  <div
                    key={`${gUrl}-${idx}`}
                    className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border bg-background"
                  >
                    {canPreview ? (
                      <Image
                        src={gUrl.trim()}
                        alt={`${name.trim() || "Hotel"} gallery photo ${idx + 1}`}
                        fill
                        unoptimized={shouldBypassNextImageOptimization(gUrl)}
                        className="object-cover"
                        sizes="140px"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center px-1 text-center text-xs text-muted-foreground">
                        Invalid URL
                      </div>
                    )}
                    <span className="absolute bottom-1 left-1 rounded bg-primary/90 px-1.5 py-0.5 font-mono text-xs font-medium text-primary-foreground tabular-nums">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setGalleryUrls((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      aria-label={`Remove gallery photo ${idx + 1}`}
                      title="Remove photo"
                      className="absolute top-1 right-1 flex size-6 cursor-pointer items-center justify-center rounded-md border border-status-danger-border bg-card/95 text-status-danger shadow-xs transition-colors hover:bg-status-danger-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-75 disabled:pointer-events-none disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Drop one or more room, lobby, or courtyard images here (JPEG, PNG,
              WebP up to 25 MB each).
            </p>
          )}

          <div className="flex items-center gap-2">
            <Input
              value={newGalleryUrl}
              onChange={(e) => setNewGalleryUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  handleAddGalleryItem()
                }
              }}
              placeholder="Or paste room, lobby, or courtyard photo URL"
              className="h-8 bg-background text-xs"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={
                !newGalleryUrl.trim() ||
                galleryUploading ||
                galleryUrls.length >= MAX_HOTEL_GALLERY_PHOTOS
              }
              onClick={handleAddGalleryItem}
              className="h-8 shrink-0 cursor-pointer bg-background"
            >
              Add URL
            </Button>
          </div>
        </div>

        {/* Location Notes */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <MapPin
              className="size-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <Label htmlFor="hotel-notes">
              Location &amp; Gate Landmark Notes
            </Label>
          </div>
          <Input
            id="hotel-notes"
            value={locationNotes}
            onChange={(e) => setLocationNotes(e.target.value)}
            placeholder="e.g. Adjacent to Clock Tower / Masjid Bilal Side"
          />
        </div>

        {/* D-10 Rate Cards Notice & Dining Capability */}
        <div className="flex flex-col gap-3 rounded-xl border border-gold-border/70 bg-secondary/55 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Coins className="size-4 text-gold-text" aria-hidden="true" />
              <span className="text-xs font-semibold text-foreground">
                Multi-Vendor Seasonal &amp; Peak Tariffs
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              nativeButton={false}
              render={<Link href="/admin/inventory?tab=rates" />}
              className="cursor-pointer bg-background"
            >
              <span>Manage D-10 Rate Cards</span>
              <ExternalLink data-icon="inline-end" aria-hidden="true" />
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Hotels store canonical property identity and media. Seasonal,
            weekday, peak, meal-plan, and multi-supplier nightly SAR/PKR rates
            are managed under Inventory &rarr; D-10 Rate Cards.
          </p>
          <div className="border-t border-border/60 pt-2.5">
            <Label
              htmlFor="hotel-offers-dining"
              className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground"
            >
              <Checkbox
                id="hotel-offers-dining"
                checked={offersDining}
                onCheckedChange={(checked) => setOffersDining(checked === true)}
              />
              <span>
                Offers Dining Plans (Breakfast, Half Board, Full Board)
              </span>
            </Label>
          </div>
        </div>

        {/* Amenities String */}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="hotel-amenities">Amenities (comma-separated)</Label>
          <Input
            id="hotel-amenities"
            value={amenitiesStr}
            onChange={(e) => setAmenitiesStr(e.target.value)}
            placeholder="Free WiFi, Haram View, Breakfast Included, 24/7 Concierge"
          />
        </div>

        {/* Room Configuration */}
        <div className="flex flex-col gap-3 rounded-lg bg-secondary/45 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted-foreground">
              Room Sharing Options
            </span>
            <div className="flex items-center gap-4 text-xs font-medium">
              <Label
                htmlFor="hotel-allows-shared"
                className="flex cursor-pointer items-center gap-1.5"
              >
                <Checkbox
                  id="hotel-allows-shared"
                  checked={allowsSharedRooms}
                  onCheckedChange={(checked) =>
                    setAllowsSharedRooms(checked === true)
                  }
                />
                <span>Allows Shared</span>
              </Label>
              <Label
                htmlFor="hotel-allows-private"
                className="flex cursor-pointer items-center gap-1.5"
              >
                <Checkbox
                  id="hotel-allows-private"
                  checked={allowsPrivateRooms}
                  onCheckedChange={(checked) =>
                    setAllowsPrivateRooms(checked === true)
                  }
                />
                <span>Allows Private</span>
              </Label>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 text-sm">
            <Label
              htmlFor="hotel-room-double"
              className="flex cursor-pointer items-center gap-2 font-normal"
            >
              <Checkbox
                id="hotel-room-double"
                checked={doubleRoom}
                onCheckedChange={(checked) => setDoubleRoom(checked === true)}
              />
              <span>Double Room</span>
            </Label>
            <Label
              htmlFor="hotel-room-triple"
              className="flex cursor-pointer items-center gap-2 font-normal"
            >
              <Checkbox
                id="hotel-room-triple"
                checked={tripleRoom}
                onCheckedChange={(checked) => setTripleRoom(checked === true)}
              />
              <span>Triple Room</span>
            </Label>
            <Label
              htmlFor="hotel-room-quad"
              className="flex cursor-pointer items-center gap-2 font-normal"
            >
              <Checkbox
                id="hotel-room-quad"
                checked={quadRoom}
                onCheckedChange={(checked) => setQuadRoom(checked === true)}
              />
              <span>Quad Room</span>
            </Label>
          </div>
        </div>

        {/* Visibility & Flags */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-3">
          <div className="flex items-center gap-6">
            <Label
              htmlFor="hotel-is-active"
              className="flex cursor-pointer items-center gap-2 text-sm"
            >
              <Checkbox
                id="hotel-is-active"
                checked={isActive}
                onCheckedChange={(checked) => setIsActive(checked === true)}
              />
              <span className="font-medium">Active in Catalog</span>
            </Label>
            <Label
              htmlFor="hotel-is-featured"
              className="flex cursor-pointer items-center gap-2 text-sm"
            >
              <Checkbox
                id="hotel-is-featured"
                checked={isFeatured}
                onCheckedChange={(checked) => setIsFeatured(checked === true)}
              />
              <span className="font-medium">Featured Hotel</span>
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="sort-order" className="text-xs">
              Sort:
            </Label>
            <Input
              id="sort-order"
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value))}
              className="h-8 w-16 font-mono text-xs tabular-nums"
            />
          </div>
        </div>

        <DialogFooter className="pt-2">
          <DialogClose render={<Button variant="outline" type="button" />}>
            Cancel
          </DialogClose>
          <Button
            type="submit"
            disabled={isBusy}
            className="cursor-pointer gap-2 bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {loading && (
              <Loader2
                className="size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            <span>
              {coverUploading || galleryUploading
                ? "Uploading Photos..."
                : hotel
                  ? "Save Changes"
                  : "Create Hotel"}
            </span>
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

export function HotelDialog({ hotel, trigger }: HotelDialogProps) {
  const [open, setOpen] = useState(false)
  const [formSession, setFormSession] = useState(0)

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setFormSession((prev) => prev + 1)
    }
    setOpen(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          trigger ? (
            (trigger as React.ReactElement)
          ) : (
            <Button className="cursor-pointer gap-2 bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <Plus className="size-4" aria-hidden="true" />
              <span>Add Hotel</span>
            </Button>
          )
        }
      />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <HotelFormBody
          key={`${hotel?.id ?? "new"}-${formSession}`}
          hotel={hotel}
          onSuccess={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
