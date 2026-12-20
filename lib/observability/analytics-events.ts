import {
  isAnalyticsExcludedPath,
  sanitizePublicAnalyticsProperties,
} from "@/lib/observability/privacy"
import { readStoredAttribution } from "@/lib/seo/utm"

/**
 * Typed Non-PII Conversion Funnel Events (`Spec 0037`, `CONST-SEC-04`, `CONST-SEC-06`).
 *
 * Captures the 5 pilgrimage conversion funnels in PostHog (when `NEXT_PUBLIC_POSTHOG_KEY`
 * is active and the current route is a public marketing page), automatically enriching
 * events with stored first-touch UTM attribution while rejecting customer PII or wholesale fields.
 */

export type PublicFunnelEventMap = {
  whatsapp_cta_clicked: {
    surface: string
    city_code?: string | null
    package_slug?: string | null
  }
  phone_cta_clicked: {
    surface: string
    desk_line: "primary" | "secondary"
    city_code?: string | null
  }
  contact_copied: {
    surface: string
    copied_target: "call_number" | "office_address"
  }
  umrah_package_viewed: {
    package_slug: string
    tier: string
    package_mode: string
    departure_city?: string | null
  }
  flight_option_selected: {
    package_slug: string
    departure_id?: string | null
    option_code?: string | null
    room_type: string
    retail_price_pkr: number
  }
  booking_drawer_opened: {
    booking_source: "umrah_package" | "group_ticket" | "hajj_inquiry"
    package_slug?: string | null
    ticket_code?: string | null
    room_type?: string | null
    retail_price_pkr?: number | null
  }
  booking_submitted: {
    booking_source: "umrah_package" | "group_ticket" | "hajj_inquiry"
    package_slug?: string | null
    ticket_code?: string | null
    room_type?: string | null
    adults: number
    children: number
    infants: number
    agreed_total_pkr: number
  }
  custom_builder_step_viewed: {
    step_id: string
    step_index: number
    preset_mode: string
    total_ksa_days: number
  }
  custom_builder_submitted: {
    preset_mode: string
    total_ksa_days: number
    adults: number
    children: number
    infants: number
    include_visa: boolean
    include_flights: boolean
    include_hotels: boolean
    include_transport: boolean
    include_ziyarat: boolean
  }
  booking_status_tracked: {
    found: boolean
    application_status?: string | null
    source?: string | null
  }
  not_found_viewed: {
    pathname: string
    has_referrer: boolean
  }
  hotel_quote_drawer_opened: {
    hotel_slug: string
    city: string
  }
  hotel_quote_submitted: {
    hotel_slug: string
    city: string
    nights: number
    travellers: number
  }
}

export type PublicFunnelEventName = keyof PublicFunnelEventMap

type PostHogCaptureFn = (
  eventName: string,
  properties?: Record<string, unknown>
) => void

let registeredCaptureHandler: PostHogCaptureFn | null = null

export function registerPublicAnalyticsCaptureHandler(
  handler: PostHogCaptureFn | null
): void {
  registeredCaptureHandler = handler
}

/**
 * Emits a strictly non-PII funnel event on public routes.
 * Safe no-op on SSR, when PostHog is unconfigured, or on `/admin/*`, `/documents/*`, `/voucher/*`.
 */
export function trackPublicEvent<K extends PublicFunnelEventName>(
  eventName: K,
  properties: PublicFunnelEventMap[K]
): boolean {
  if (typeof window === "undefined") {
    return false
  }
  if (isAnalyticsExcludedPath(window.location.pathname)) {
    return false
  }
  if (!registeredCaptureHandler) {
    return false
  }

  const attribution = readStoredAttribution()
  const mergedRaw: Record<string, unknown> = {
    ...(properties as Record<string, unknown>),
    ...(attribution
      ? {
          utm_source: attribution.utmSource ?? null,
          utm_medium: attribution.utmMedium ?? null,
          utm_campaign: attribution.utmCampaign ?? null,
          utm_content: attribution.utmContent ?? null,
          utm_term: attribution.utmTerm ?? null,
          first_touch_landing_page: attribution.landingPage ?? null,
        }
      : {}),
  }

  const safeProperties = sanitizePublicAnalyticsProperties(mergedRaw)
  try {
    registeredCaptureHandler(eventName, safeProperties)
    return true
  } catch {
    return false
  }
}
