"use client"

import * as React from "react"
import { usePathname, useSearchParams } from "next/navigation"
import posthog from "posthog-js"
import {
  registerPublicAnalyticsCaptureHandler,
  trackPublicEvent,
} from "@/lib/observability/analytics-events"
import {
  isAnalyticsAllowedHost,
  isAnalyticsExcludedPath,
  redactSensitiveUrl,
} from "@/lib/observability/privacy"
import {
  formatWhatsAppAttributionSuffix,
  readStoredAttribution,
  type AttributionPayload,
} from "@/lib/seo/utm"

/**
 * Public-Only PostHog Product Analytics & Masked Session Replay Provider (`Spec 0037`, `Spec 0053`).
 *
 * - Mounted inside `<Suspense fallback={null}>` in `app/(public)/layout.tsx` so SSG/ISR
 *   public routes never bail out to dynamic SSR (`CONST-SEO-05`).
 * - Gates initialization and capture strictly on canonical production hosts (`isAnalyticsAllowedHost`).
 * - Proxies all script and event traffic through first-party `/ingest` (`connect-src 'self'`).
 * - Hard-disables PostHog and stops session recording whenever the visitor enters
 *   `/documents/[token]`, `/voucher/[token]`, `/quote/*`, or `/admin/*` (`CONST-SEC-06`).
 * - Enforces `maskAllInputs: true` and `person_profiles: "identified_only"`.
 */

let posthogInitialized = false
let lastCapturedPageviewUrl: string | null = null
let activeObserverRefCount = 0

export interface WhatsAppClickTelemetryPayload {
  surface: string
  city_code: string | null
  package_slug: string | null
}

export interface PhoneClickTelemetryPayload {
  surface: string
  desk_line: "primary" | "secondary"
  city_code: string | null
}

const WHATSAPP_HREF_REGEX = /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//i
const TEL_HREF_REGEX = /^tel:/i
const SECONDARY_DESK_DIGITS_SUFFIX = "3196733088"
const PRIMARY_DESK_DIGITS_SUFFIX = "3274029701"
const OFFICE_ADDRESS_COPY_REGEX =
  /\b(?:askari\s*(?:10|x)\b|office\s*(?:no\.?|#)?\s*38\b|new\s*super\s*town\b|lahore\s*cantt\b)/i

/**
 * Pure extractor for delegated WhatsApp CTA anchor click telemetry (`Spec 0053`).
 * Returns `null` when the anchor is not a WhatsApp deep link or opts out via `data-wa-self-tracked="true"`.
 */
export function extractWhatsAppClickTelemetry(
  anchor: Pick<Element, "getAttribute">,
  fallbackPathname: string
): WhatsAppClickTelemetryPayload | null {
  const href = anchor.getAttribute("href")?.trim() ?? ""
  if (!WHATSAPP_HREF_REGEX.test(href)) {
    return null
  }
  if (anchor.getAttribute("data-wa-self-tracked") === "true") {
    return null
  }
  const surface =
    anchor.getAttribute("data-wa-surface")?.trim() ||
    fallbackPathname.trim() ||
    "/"
  const city_code = anchor.getAttribute("data-wa-city")?.trim() || null
  const package_slug = anchor.getAttribute("data-wa-package")?.trim() || null
  return {
    surface,
    city_code,
    package_slug,
  }
}

/**
 * Pure extractor for delegated `tel:` phone CTA clicks.
 * Emits strictly non-PII properties (`surface`, `desk_line`, `city_code`) that pass `FORBIDDEN_ANALYTICS_PROP_KEY_REGEX`.
 */
export function extractPhoneClickTelemetry(
  anchor: Pick<Element, "getAttribute">,
  fallbackPathname: string
): PhoneClickTelemetryPayload | null {
  const href = anchor.getAttribute("href")?.trim() ?? ""
  if (!TEL_HREF_REGEX.test(href)) {
    return null
  }
  if (anchor.getAttribute("data-call-self-tracked") === "true") {
    return null
  }
  const digits = href.replace(/\D/g, "")
  if (digits.length < 7) {
    return null
  }
  const desk_line: "primary" | "secondary" = digits.endsWith(
    SECONDARY_DESK_DIGITS_SUFFIX
  )
    ? "secondary"
    : "primary"
  const surface =
    anchor.getAttribute("data-call-surface")?.trim() ||
    anchor.getAttribute("data-wa-surface")?.trim() ||
    fallbackPathname.trim() ||
    "/"
  const city_code =
    anchor.getAttribute("data-call-city")?.trim() ||
    anchor.getAttribute("data-wa-city")?.trim() ||
    null

  return {
    surface,
    desk_line,
    city_code,
  }
}

/**
 * Classifies whether a user's copied DOM selection corresponds to our public desk phone numbers
 * or our Askari 10 Lahore office address, returning a strictly non-PII enum (`null` otherwise).
 * Raw selection text is never returned or transmitted.
 */
export function classifyCopiedContactTarget(
  rawSelectedText: string | null | undefined
): "call_number" | "office_address" | null {
  if (!rawSelectedText || typeof rawSelectedText !== "string") {
    return null
  }
  const trimmed = rawSelectedText.trim()
  if (!trimmed || trimmed.length > 320) {
    return null
  }
  const digits = trimmed.replace(/\D/g, "")
  if (
    digits.includes(PRIMARY_DESK_DIGITS_SUFFIX) ||
    digits.includes(SECONDARY_DESK_DIGITS_SUFFIX)
  ) {
    return "call_number"
  }
  if (OFFICE_ADDRESS_COPY_REGEX.test(trimmed)) {
    return "office_address"
  }
  return null
}

/**
 * Appends a concise `[Via: /path · Source]` attribution tag onto server-rendered `wa.me`
 * links on click when the message does not already include `[Via:` or `Ref:`.
 */
export function enrichWaMeHrefWithPageContext(
  rawHref: string,
  pathname: string,
  attribution?: Partial<AttributionPayload> | null
): string {
  if (!WHATSAPP_HREF_REGEX.test(rawHref)) {
    return rawHref
  }
  try {
    const parsed = new URL(rawHref)
    const currentText = parsed.searchParams.get("text") ?? ""
    if (/\[Via:|\bRef:/i.test(currentText)) {
      return rawHref
    }
    const suffix = formatWhatsAppAttributionSuffix(attribution, pathname)
    if (!suffix) {
      return rawHref
    }
    const nextText = currentText ? `${currentText}${suffix}` : suffix.trim()
    parsed.searchParams.delete("text")
    const remainingQuery = parsed.searchParams.toString()
    const encodedTextParam = `text=${encodeURIComponent(nextText)}`
    parsed.search = remainingQuery
      ? `?${remainingQuery}&${encodedTextParam}`
      : `?${encodedTextParam}`
    return parsed.toString()
  } catch {
    return rawHref
  }
}

function handleDelegatedContactClick(event: MouseEvent): void {
  if (typeof window === "undefined") return
  const targetEl =
    event.target instanceof Element
      ? event.target
      : event.target instanceof Node
        ? event.target.parentElement
        : null
  const anchor = targetEl?.closest("a[href]")
  if (!anchor) return

  const currentPathname = window.location.pathname || "/"
  const waPayload = extractWhatsAppClickTelemetry(anchor, currentPathname)
  if (waPayload) {
    const rawHref = anchor.getAttribute("href")?.trim() ?? ""
    const enrichedHref = enrichWaMeHrefWithPageContext(
      rawHref,
      currentPathname,
      readStoredAttribution()
    )
    if (enrichedHref !== rawHref) {
      anchor.setAttribute("href", enrichedHref)
    }
    trackPublicEvent("whatsapp_cta_clicked", waPayload)
    return
  }

  const phonePayload = extractPhoneClickTelemetry(anchor, currentPathname)
  if (phonePayload) {
    trackPublicEvent("phone_cta_clicked", phonePayload)
  }
}

function handleDelegatedContactCopy(): void {
  if (typeof window === "undefined") return
  const selectedText = window.getSelection?.()?.toString() ?? ""
  const copied_target = classifyCopiedContactTarget(selectedText)
  if (!copied_target) return
  trackPublicEvent("contact_copied", {
    surface: window.location.pathname || "/",
    copied_target,
  })
}

function captureWithPostHog(
  eventName: string,
  props?: Record<string, unknown>
): void {
  posthog.capture(eventName, props)
}

function resolvePostHogUiHost(): string {
  const region = process.env.NEXT_PUBLIC_POSTHOG_REGION?.trim().toLowerCase()
  return region === "eu" ? "https://eu.posthog.com" : "https://us.posthog.com"
}

function PostHogRouteObserver(): null {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const searchString = searchParams.toString()

  React.useEffect(() => {
    const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim()
    const allowLocal = process.env.NEXT_PUBLIC_POSTHOG_ALLOW_LOCAL === "1"
    const currentHost =
      typeof window !== "undefined" ? window.location.hostname : ""
    const currentPath = pathname || "/"

    if (
      !apiKey ||
      /^(replace-with-|placeholder|your[-_])/i.test(apiKey) ||
      !isAnalyticsAllowedHost(currentHost, allowLocal) ||
      isAnalyticsExcludedPath(currentPath)
    ) {
      lastCapturedPageviewUrl = null
      registerPublicAnalyticsCaptureHandler(null)
      if (posthogInitialized) {
        posthog.stopSessionRecording()
        posthog.opt_out_capturing()
      }
      return
    }

    if (!posthogInitialized) {
      posthog.init(apiKey, {
        api_host: "/ingest",
        ui_host: resolvePostHogUiHost(),
        person_profiles: "identified_only",
        capture_pageview: false,
        capture_pageleave: true,
        autocapture: true,
        disable_session_recording: false,
        session_recording: {
          maskAllInputs: true,
          maskTextSelector: "[data-ph-mask]",
        },
        sanitize_properties: (properties) => {
          if (typeof properties["$current_url"] === "string") {
            properties["$current_url"] = redactSensitiveUrl(
              properties["$current_url"]
            )
          }
          if (typeof properties["$pathname"] === "string") {
            properties["$pathname"] = redactSensitiveUrl(
              properties["$pathname"]
            )
          }
          return properties
        },
      })
      posthogInitialized = true
    } else if (posthog.has_opted_out_capturing()) {
      posthog.opt_in_capturing()
      posthog.startSessionRecording()
    }

    if (activeObserverRefCount === 0 && typeof document !== "undefined") {
      document.addEventListener("click", handleDelegatedContactClick, {
        capture: true,
        passive: true,
      })
      document.addEventListener("copy", handleDelegatedContactCopy, {
        capture: true,
        passive: true,
      })
    }
    activeObserverRefCount += 1

    registerPublicAnalyticsCaptureHandler(captureWithPostHog)

    const rawUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${currentPath}${searchString ? `?${searchString}` : ""}`
        : currentPath
    const redactedUrl = redactSensitiveUrl(rawUrl)
    if (lastCapturedPageviewUrl !== redactedUrl) {
      lastCapturedPageviewUrl = redactedUrl
      posthog.capture("$pageview", {
        $current_url: redactedUrl,
      })
    }

    return () => {
      activeObserverRefCount = Math.max(0, activeObserverRefCount - 1)
      if (activeObserverRefCount === 0) {
        registerPublicAnalyticsCaptureHandler(null)
        if (typeof document !== "undefined") {
          document.removeEventListener("click", handleDelegatedContactClick, {
            capture: true,
          })
          document.removeEventListener("copy", handleDelegatedContactCopy, {
            capture: true,
          })
        }
      }
    }
  }, [pathname, searchString])

  return null
}

export function PostHogPublicProvider(): React.ReactElement {
  return (
    <React.Suspense fallback={null}>
      <PostHogRouteObserver />
    </React.Suspense>
  )
}
