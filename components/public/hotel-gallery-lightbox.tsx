"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Images,
  Loader2,
  MapPin,
  X,
} from "lucide-react"
import { shouldBypassNextImageOptimization } from "@/components/seo/umrah-pricing-helpers"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  collectSafeHotelGalleryUrls,
  sanitizeGoogleMapsUrl,
} from "@/lib/domain/hotel-canonical"
import { cn } from "@/lib/utils"

export { collectSafeHotelGalleryUrls }

export interface HotelGalleryLightboxProps {
  hotelName: string
  cityLabel: "Makkah" | "Madinah"
  imageUrl?: string | null
  galleryUrls?: string[]
  googleMapsUrl?: string | null
}

export function HotelGalleryLightbox({
  hotelName,
  cityLabel,
  imageUrl,
  galleryUrls,
  googleMapsUrl,
}: HotelGalleryLightboxProps): React.ReactElement | null {
  const images = useMemo(
    () => collectSafeHotelGalleryUrls(imageUrl, galleryUrls),
    [imageUrl, galleryUrls]
  )
  const safeMapsUrl = useMemo(
    () => sanitizeGoogleMapsUrl(googleMapsUrl),
    [googleMapsUrl]
  )

  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [loadedUrls, setLoadedUrls] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const [errorUrls, setErrorUrls] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)

  const safeActiveIndex =
    images.length > 0 ? Math.min(activeIndex, images.length - 1) : 0

  const markLoaded = useCallback((url: string) => {
    setLoadedUrls((prev) => {
      if (prev.has(url)) return prev
      const next = new Set(prev)
      next.add(url)
      return next
    })
    setErrorUrls((prev) => {
      if (!prev.has(url)) return prev
      const next = new Set(prev)
      next.delete(url)
      return next
    })
  }, [])

  const markErrored = useCallback((url: string) => {
    setErrorUrls((prev) => {
      if (prev.has(url)) return prev
      const next = new Set(prev)
      next.add(url)
      return next
    })
  }, [])

  const goPrev = useCallback(() => {
    if (images.length <= 1) return
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length)
  }, [images.length])

  const goNext = useCallback(() => {
    if (images.length <= 1) return
    setActiveIndex((prev) => (prev + 1) % images.length)
  }, [images.length])

  const openAt = useCallback((index: number) => {
    setActiveIndex(index)
    setOpen(true)
  }, [])

  useEffect(() => {
    if (!open || images.length <= 1) return
    const adjacentIndices = [
      (safeActiveIndex - 1 + images.length) % images.length,
      (safeActiveIndex + 1) % images.length,
    ]
    if (images.length > 2) {
      adjacentIndices.push((safeActiveIndex + 2) % images.length)
    }
    const candidateUrls = new Set<string>()
    for (const idx of adjacentIndices) {
      const url = images[idx]
      if (url && idx !== safeActiveIndex) {
        candidateUrls.add(url)
      }
    }

    let cancelled = false
    const preloaders: HTMLImageElement[] = []
    for (const url of candidateUrls) {
      const img = new window.Image()
      preloaders.push(img)
      if (shouldBypassNextImageOptimization(url)) {
        img.onload = () => {
          if (!cancelled) {
            markLoaded(url)
          }
        }
        img.onerror = () => {
          if (!cancelled) {
            markErrored(url)
          }
        }
      }
      img.src = url
    }

    return () => {
      cancelled = true
      for (const img of preloaders) {
        img.onload = null
        img.onerror = null
      }
    }
  }, [open, images, safeActiveIndex, markLoaded, markErrored])

  useEffect(() => {
    if (!open || images.length === 0) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === "ArrowLeft") {
        event.preventDefault()
        goPrev()
      } else if (event.key === "ArrowRight") {
        event.preventDefault()
        goNext()
      } else if (event.key === "Escape") {
        setOpen(false)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, images.length, goPrev, goNext])

  if (images.length === 0) {
    return null
  }

  const primaryUrl = images[0]!
  const visibleThumbnails = images.slice(0, 6)
  const extraPhotosCount = Math.max(0, images.length - visibleThumbnails.length)
  const currentLightboxUrl = images[safeActiveIndex] ?? primaryUrl
  const isCurrentLoaded = loadedUrls.has(currentLightboxUrl)
  const isCurrentError = errorUrls.has(currentLightboxUrl)

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (images.length <= 1) return
    const touch = event.touches[0]
    if (!touch) return
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || images.length <= 1) return
    const touch = event.changedTouches[0]
    if (!touch) return
    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) <= Math.abs(deltaY)) return
    if (deltaX < 0) {
      goNext()
    } else {
      goPrev()
    }
  }

  const primaryBadgeText =
    images.length === 1 ? "View photo" : `${images.length} photos`

  return (
    <div className="flex flex-col gap-2.5">
      <button
        type="button"
        onClick={() => openAt(0)}
        aria-label={`${primaryBadgeText} — Open ${hotelName} photo gallery`}
        className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-border bg-secondary text-left transition-colors hover:border-gold-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
      >
        <Image
          src={primaryUrl}
          alt={`${hotelName} in ${cityLabel}`}
          fill
          preload
          fetchPriority="high"
          sizes="(max-width: 1024px) 100vw, 480px"
          unoptimized={shouldBypassNextImageOptimization(primaryUrl)}
          className="object-cover"
        />
        <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1.5 rounded-lg bg-primary/90 px-2.5 py-1 text-xs font-semibold text-primary-foreground shadow-sm">
          <Images className="size-3.5" aria-hidden="true" />
          <span className="tabular-nums">{primaryBadgeText}</span>
        </span>
      </button>

      {images.length > 1 ? (
        <div
          role="group"
          aria-label={`${hotelName} gallery thumbnails`}
          className="grid grid-cols-3 gap-2 sm:grid-cols-6"
        >
          {visibleThumbnails.map((thumbUrl, idx) => {
            const isOverflowTile = idx === 5 && extraPhotosCount > 0
            return (
              <button
                key={thumbUrl}
                type="button"
                onClick={() => openAt(idx)}
                aria-label={
                  isOverflowTile
                    ? `+${extraPhotosCount} photos — View all ${images.length} photos of ${hotelName}`
                    : `View ${hotelName} photo ${idx + 1} of ${images.length}`
                }
                className="relative aspect-[16/10] overflow-hidden rounded-xl border border-border bg-secondary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
              >
                <Image
                  src={thumbUrl}
                  alt={`${hotelName} preview ${idx + 1}`}
                  fill
                  sizes="96px"
                  unoptimized={shouldBypassNextImageOptimization(thumbUrl)}
                  className="object-cover"
                />
                {isOverflowTile ? (
                  <span className="absolute inset-0 flex items-center justify-center bg-primary/80 px-1 text-center text-xs font-bold text-primary-foreground tabular-nums">
                    +{extraPhotosCount} photos
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      ) : null}

      {open ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            showCloseButton={false}
            className="flex max-h-[92vh] w-full max-w-[calc(100%-2rem)] flex-col gap-3 overflow-hidden rounded-2xl border border-border bg-card p-3 sm:max-w-4xl sm:p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
              <div className="min-w-0 flex-1">
                <DialogTitle className="truncate text-sm font-bold text-primary sm:text-base">
                  {hotelName} ({cityLabel})
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Keyboard accessible photo gallery for {hotelName} in{" "}
                  {cityLabel}. Use Left and Right arrow keys to switch photos
                  and Escape to close.
                </DialogDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  aria-live="polite"
                  className="rounded-lg bg-secondary px-2.5 py-1 font-mono text-xs font-semibold text-foreground tabular-nums"
                >
                  {safeActiveIndex + 1} / {images.length}
                </span>

                {safeMapsUrl ? (
                  <a
                    href={safeMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none sm:min-h-9"
                  >
                    <MapPin
                      className="size-3.5 shrink-0 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>Open in Google Maps</span>
                    <ExternalLink
                      className="size-3 shrink-0"
                      aria-hidden="true"
                    />
                  </a>
                ) : null}

                <DialogClose
                  render={
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      aria-label="Close photo gallery"
                      className="min-h-11 bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-9"
                    />
                  }
                >
                  <X data-icon="inline-start" aria-hidden="true" />
                  <span>Close</span>
                </DialogClose>
              </div>
            </div>

            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border bg-secondary"
            >
              <Image
                key={currentLightboxUrl}
                src={currentLightboxUrl}
                alt={`${hotelName} in ${cityLabel} photo ${safeActiveIndex + 1} of ${images.length}`}
                fill
                preload
                sizes="(max-width: 1024px) 100vw, 896px"
                unoptimized={shouldBypassNextImageOptimization(
                  currentLightboxUrl
                )}
                onLoad={() => markLoaded(currentLightboxUrl)}
                onError={() => markErrored(currentLightboxUrl)}
                className={cn(
                  "object-contain transition-opacity duration-150 motion-reduce:transition-none",
                  isCurrentLoaded && !isCurrentError
                    ? "opacity-100"
                    : "opacity-0"
                )}
              />

              {!isCurrentLoaded && !isCurrentError ? (
                <div
                  role="status"
                  aria-label={`Loading photo ${safeActiveIndex + 1} of ${images.length}`}
                  className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-secondary/90 text-xs font-medium text-muted-foreground"
                >
                  <Loader2
                    className="size-6 animate-spin text-primary motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  <span>Loading photo…</span>
                </div>
              ) : null}

              {isCurrentError ? (
                <div
                  role="status"
                  className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-secondary px-4 text-center text-xs text-muted-foreground"
                >
                  <Images
                    className="size-6 text-gold-text"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-foreground">
                    Photo unavailable right now
                  </span>
                  <span>
                    Use the arrows or thumbnails to view another photo.
                  </span>
                </div>
              ) : null}

              {images.length > 1 ? (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Previous photo"
                    className="absolute top-1/2 left-2.5 z-10 flex size-11 min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-primary/90 text-primary-foreground shadow-md transition-colors hover:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold motion-reduce:transition-none"
                  >
                    <ChevronLeft className="size-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Next photo"
                    className="absolute top-1/2 right-2.5 z-10 flex size-11 min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-primary/90 text-primary-foreground shadow-md transition-colors hover:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold motion-reduce:transition-none"
                  >
                    <ChevronRight className="size-5" aria-hidden="true" />
                  </button>
                </>
              ) : null}
            </div>

            {images.length > 1 ? (
              <div
                role="group"
                aria-label="Select hotel photo"
                className="flex items-center gap-2 overflow-x-auto pb-1"
              >
                {images.map((url, idx) => {
                  const isSelected = idx === safeActiveIndex
                  return (
                    <button
                      key={url}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`Show photo ${idx + 1} of ${images.length}`}
                      aria-pressed={isSelected}
                      className={cn(
                        "relative h-12 w-20 shrink-0 overflow-hidden rounded-lg border bg-secondary transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none",
                        isSelected
                          ? "border-primary ring-2 ring-primary"
                          : "border-border opacity-75 hover:opacity-100"
                      )}
                    >
                      <Image
                        src={url}
                        alt={`${hotelName} thumbnail ${idx + 1}`}
                        fill
                        sizes="80px"
                        unoptimized={shouldBypassNextImageOptimization(url)}
                        className="object-cover"
                      />
                    </button>
                  )
                })}
              </div>
            ) : null}
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  )
}
