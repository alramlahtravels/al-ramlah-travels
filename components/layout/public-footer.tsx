import * as React from "react"
import Link from "next/link"
import NextImage, { type ImageProps } from "next/image"

const Image = (
  typeof NextImage === "object" &&
  NextImage !== null &&
  "default" in NextImage &&
  (NextImage as { default?: React.ComponentType<ImageProps> }).default
    ? (NextImage as { default: React.ComponentType<ImageProps> }).default
    : NextImage
) as React.ComponentType<ImageProps>
import {
  Phone,
  MessageCircle,
  Mail,
  MapPin,
  ShieldCheck,
  Award,
  Lock,
  Compass,
  ArrowUpRight,
  ExternalLink,
} from "lucide-react"
import { BRAND_ARABIC_NAME, BRAND_WEBSITE_DOMAIN } from "@/lib/constants/brand"
import {
  DEFAULT_COMPANY_INFO,
  formatPkPhoneDisplay,
  toTelHref,
} from "@/lib/company-info"
import { ArabicText } from "@/components/public/arabic-text"
import { toWaMeUrl } from "@/components/public/public-utils"

export interface PublicFooterProps {
  agencyPhone?: string
  secondaryPhone?: string
  whatsappNumber?: string
  agencyName?: string
  legalEntityName?: string
  supportEmail?: string
  officeAddress?: string
  dtsLicense?: string | null
  moraLicense?: string | null
  iataCode?: string | null
  ntnNumber?: string | null
  facebookUrl?: string | null
  instagramUrl?: string | null
  youtubeUrl?: string | null
  tiktokUrl?: string | null
}

function cleanOptionalText(val: string | null | undefined): string | null {
  if (!val) return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

function cleanHttpUrl(val: string | null | undefined): string | null {
  const cleaned = cleanOptionalText(val)
  if (!cleaned) return null
  if (cleaned.startsWith("https://") || cleaned.startsWith("http://")) {
    return cleaned.replace(/^(https?:\/\/)www\./i, "$1")
  }
  return null
}

const UMRAH_AND_DEPARTURES_LINKS = [
  { label: "All Umrah Packages", href: "/umrah-packages" },
  { label: "Ramadan 2027 Umrah", href: "/ramadan-umrah-2027" },
  { label: "Custom Umrah Builder", href: "/custom-umrah" },
  { label: "Umrah from Lahore (LHE)", href: "/umrah-packages/from-lahore" },
  {
    label: "15-Day Lahore Umrah Cost Guide",
    href: "/guides/15-days-umrah-from-lahore-itinerary-and-cost-guide",
  },
  {
    label: "21-Day Economy Umrah Planner",
    href: "/guides/21-days-economy-umrah-from-pakistan-budget-planner",
  },
  {
    label: "Umrah from Islamabad (ISB)",
    href: "/umrah-packages/from-islamabad",
  },
  { label: "Umrah from Karachi (KHI)", href: "/umrah-packages/from-karachi" },
  { label: "Umrah from Multan (MUX)", href: "/umrah-packages/from-multan" },
  { label: "Umrah from Sialkot (SKT)", href: "/umrah-packages/from-sialkot" },
  { label: "Hajj 2027 Pre-Registration", href: "/hajj-2027" },
] as const

const FLIGHT_CORRIDORS_LINKS = [
  { label: "All Confirmed Group Tickets", href: "/group-tickets" },
  {
    label: "Lahore to Jeddah Flights",
    href: "/group-tickets/lahore-to-jeddah",
  },
  {
    label: "Islamabad to Jeddah Flights",
    href: "/group-tickets/islamabad-to-jeddah",
  },
  {
    label: "Karachi to Jeddah Flights",
    href: "/group-tickets/karachi-to-jeddah",
  },
  {
    label: "Lahore to Riyadh Flights",
    href: "/group-tickets/lahore-to-riyadh",
  },
  { label: "Lahore to Dubai Flights", href: "/group-tickets/lahore-to-dubai" },
  {
    label: "Lahore to Madinah Flights",
    href: "/group-tickets/lahore-to-madinah",
  },
  { label: "Saudi Umrah Visa Rates", href: "/umrah-visa" },
] as const

const HARAMAIN_HOTELS_AND_AGENCY_LINKS = [
  { label: "Makkah Haram Hotels", href: "/hotels/makkah" },
  { label: "Madinah Markaziyah Hotels", href: "/hotels/madinah" },
  { label: "Haramain Ziyarat Guide", href: "/ziyarat" },
  { label: "Sacred Makkah Ziyarat", href: "/ziyarat/makkah" },
  { label: "Sacred Madinah Ziyarat", href: "/ziyarat/madinah" },
  { label: "Pilgrim Guides", href: "/guides" },
  {
    label: "Saudi Visa Bio App Guide",
    href: "/guides/saudi-visa-bio-app-fingerprint-guide-pakistan",
  },
  {
    label: "Nusuk Rawdah Permit Guide",
    href: "/guides/nusuk-rawdah-permit-booking-guide-pakistani-pilgrims",
  },
  { label: "About Al Ramlah Travels", href: "/about" },
  { label: "Contact Lahore Office", href: "/contact" },
  { label: "Pilgrim FAQs", href: "/faq" },
  { label: "Track Booking Status", href: "/track" },
] as const

const POLICY_LINKS = [
  { label: "Terms and Conditions", href: "/terms" },
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Refund Policy", href: "/refund-policy" },
  { label: "Cancellation Charges", href: "/cancellation-charges" },
  { label: "Chargeback Policy", href: "/chargeback-policy" },
] as const

export function PublicFooter({
  agencyPhone = DEFAULT_COMPANY_INFO.primaryWhatsapp,
  secondaryPhone = DEFAULT_COMPANY_INFO.secondaryPhone,
  whatsappNumber = DEFAULT_COMPANY_INFO.primaryWhatsapp,
  agencyName = DEFAULT_COMPANY_INFO.agencyName,
  legalEntityName,
  supportEmail = DEFAULT_COMPANY_INFO.supportEmail,
  officeAddress = DEFAULT_COMPANY_INFO.officeAddress,
  dtsLicense = null,
  moraLicense = null,
  iataCode = null,
  ntnNumber = null,
  facebookUrl = DEFAULT_COMPANY_INFO.facebookUrl,
  instagramUrl = DEFAULT_COMPANY_INFO.instagramUrl,
  youtubeUrl = DEFAULT_COMPANY_INFO.youtubeUrl,
  tiktokUrl = DEFAULT_COMPANY_INFO.tiktokUrl,
}: PublicFooterProps = {}) {
  const currentYear = new Date().getFullYear()
  const resolvedLegalName = cleanOptionalText(legalEntityName) ?? agencyName

  const telHref = toTelHref(agencyPhone)
  const secTelHref = toTelHref(secondaryPhone)
  const primaryDisplay = formatPkPhoneDisplay(agencyPhone)
  const secondaryDisplay = secondaryPhone
    ? formatPkPhoneDisplay(secondaryPhone)
    : ""
  const waHref = toWaMeUrl(
    whatsappNumber,
    "Assalam o Alaikum, I would like to inquire about Al Ramlah Travels pilgrimage packages."
  )

  const licenseBadges: Array<{ label: string; value: string }> = []
  const dts = cleanOptionalText(dtsLicense)
  const mora = cleanOptionalText(moraLicense)
  const iata = cleanOptionalText(iataCode)
  const ntn = cleanOptionalText(ntnNumber)
  if (dts) licenseBadges.push({ label: "DTS License", value: dts })
  if (mora) licenseBadges.push({ label: "MoRA / HGO", value: mora })
  if (iata) licenseBadges.push({ label: "IATA", value: iata })
  if (ntn) licenseBadges.push({ label: "NTN", value: ntn })

  const socialLinks: Array<{ label: string; href: string }> = []
  const fb = cleanHttpUrl(facebookUrl)
  const ig = cleanHttpUrl(instagramUrl)
  const yt = cleanHttpUrl(youtubeUrl)
  const tt = cleanHttpUrl(tiktokUrl)
  if (fb) socialLinks.push({ label: "Facebook", href: fb })
  if (ig) socialLinks.push({ label: "Instagram", href: ig })
  if (yt) socialLinks.push({ label: "YouTube", href: yt })
  if (tt) socialLinks.push({ label: "TikTok", href: tt })

  return (
    <footer className="relative overflow-hidden border-t border-sidebar-border bg-sidebar text-sidebar-foreground">
      {/* Decorative Islamic Geometric Pattern Watermark */}
      <div
        aria-hidden="true"
        className="bg-haramain-dark-pattern pointer-events-none absolute inset-0 opacity-35"
      />

      <div className="relative mx-auto max-w-7xl px-4 pt-12 pb-6 sm:px-6 sm:pt-16 sm:pb-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 border-b border-white/15 pb-12 md:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {/* Column 1: Unboxed Entity Lockup & Verified Askari 10 NAP */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-col items-start gap-2">
              <Link
                href="/"
                prefetch={false}
                className="brand-wordmark inline-flex min-h-11 items-center gap-3 rounded-lg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
              >
                <Image
                  src="/logo-mark.png"
                  alt=""
                  width={50}
                  height={50}
                  loading="eager"
                  className="h-12 w-auto shrink-0 object-contain"
                />
                <div className="brand-wordmark flex flex-col items-start gap-1">
                  <span className="wordmark font-display font-normal text-lg leading-none tracking-[0.06em] whitespace-nowrap text-white sm:text-xl">
                    AL RAMLAH
                  </span>{" "}
                  <span className="wordmark text-xs leading-none font-semibold tracking-[0.22em] whitespace-nowrap text-gold uppercase">
                    TRAVELS
                  </span>
                </div>
                <span className="sr-only"> Home</span>
              </Link>
              <ArabicText className="text-sm leading-none font-semibold text-gold">
                {BRAND_ARABIC_NAME}
              </ArabicText>
            </div>

            <p className="text-sm leading-relaxed text-white/80">
              Pakistan&apos;s luxury Haramain pilgrimage concierge at Askari 10,
              Lahore Cantt. Transparent PKR Umrah packages, Saudi e-visas,
              handpicked Haramain hotels, and guided Ziyarat tours.
            </p>

            <div className="flex flex-col gap-1.5 text-sm text-white/85">
              <a
                href={telHref}
                className="inline-flex min-h-6 items-center gap-2 rounded-sm py-0.5 transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
              >
                <Phone
                  className="size-4 shrink-0 text-gold"
                  aria-hidden="true"
                />
                <span className="font-medium tabular-nums">
                  {primaryDisplay}
                </span>
              </a>
              {secondaryDisplay && (
                <a
                  href={secTelHref}
                  className="inline-flex min-h-6 items-center gap-2 rounded-sm py-0.5 pl-6 text-xs text-white/80 transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
                >
                  <span className="font-medium tabular-nums">
                    {secondaryDisplay}
                  </span>
                </a>
              )}
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                data-wa-surface="footer"
                className="inline-flex min-h-6 items-center gap-2 rounded-sm py-0.5 transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
              >
                <MessageCircle
                  className="size-4 shrink-0 text-gold"
                  aria-hidden="true"
                />
                <span>WhatsApp 24/7 Desk</span>
              </a>
              <a
                href={`mailto:${supportEmail}`}
                className="inline-flex min-h-6 items-center gap-2 rounded-sm py-0.5 transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
              >
                <Mail
                  className="size-4 shrink-0 text-gold"
                  aria-hidden="true"
                />
                <span>{supportEmail}</span>
              </a>
              <Link
                href="/"
                prefetch={false}
                className="inline-flex min-h-6 items-center gap-2 rounded-sm py-0.5 text-xs font-medium transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
              >
                <Compass
                  className="size-4 shrink-0 text-gold"
                  aria-hidden="true"
                />
                <span>{BRAND_WEBSITE_DOMAIN}</span>
              </Link>
              <div className="flex items-start gap-2 pt-1 text-xs text-white/75">
                <MapPin
                  className="mt-0.5 size-4 shrink-0 text-gold"
                  aria-hidden="true"
                />
                <span>{officeAddress}</span>
              </div>
            </div>

            {socialLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {socialLinks.map((social) => (
                  <a
                    key={social.label}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-6 items-center gap-1 rounded-full border border-gold/30 bg-white/10 px-3 py-1 text-xs font-medium whitespace-nowrap text-white/90 transition-colors hover:border-gold hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
                  >
                    <span>{social.label}</span>
                    <ExternalLink
                      className="size-3 shrink-0"
                      aria-hidden="true"
                    />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Column 2: Umrah & Departures */}
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-semibold text-gold">
              Umrah &amp; Departures
            </h3>
            <ul className="flex flex-col gap-2 text-sm text-white/80">
              {UMRAH_AND_DEPARTURES_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    className="group inline-flex min-h-6 items-center gap-1 rounded-sm py-0.5 transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
                  >
                    <span>{item.label}</span>
                    <ArrowUpRight
                      className="size-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Popular Flight Corridors */}
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-semibold text-gold">
              Popular Flight Corridors
            </h3>
            <ul className="flex flex-col gap-2 text-sm text-white/80">
              {FLIGHT_CORRIDORS_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    className="group inline-flex min-h-6 items-center gap-1 rounded-sm py-0.5 transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
                  >
                    <span>{item.label}</span>
                    <ArrowUpRight
                      className="size-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: Haramain Hotels, Agency & Policies */}
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-3">
              <h3 className="text-base font-semibold text-gold">
                Haramain Hotels &amp; Agency
              </h3>
              <ul className="flex flex-col gap-2 text-sm text-white/80">
                {HARAMAIN_HOTELS_AND_AGENCY_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      prefetch={false}
                      rel={
                        item.href.startsWith("/track") ? "nofollow" : undefined
                      }
                      className="group inline-flex min-h-6 items-center gap-1 rounded-sm py-0.5 transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
                    >
                      <span>{item.label}</span>
                      <ArrowUpRight
                        className="size-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-3 border-t border-white/15 pt-4">
              <h3 className="text-base font-semibold text-gold">Policies</h3>
              <div className="flex flex-col gap-2 text-sm text-white/80">
                {POLICY_LINKS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    className="group inline-flex min-h-6 items-center gap-1 self-start rounded-sm py-0.5 transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
                  >
                    <span>{item.label}</span>
                    <ArrowUpRight
                      className="size-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </Link>
                ))}
              </div>
            </div>

            <div className="pt-1">
              <ArabicText className="mb-1 block text-sm text-gold">
                لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ، لَبَّيْكَ لا شَرِيكَ لَكَ
                لَبَّيْكَ
              </ArabicText>
              <span className="text-xs text-white/70 italic">
                &ldquo;At Your Service, O Lord, At Your Service&rdquo;
              </span>
            </div>
          </div>
        </div>

        {/* Accreditation & Verified Regulatory Licenses Strip (`T-056`, `OD-10`) */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 py-6">
          <div className="flex flex-wrap items-center gap-5 text-xs text-white/85">
            <div className="inline-flex items-center gap-2">
              <ShieldCheck className="size-4 text-gold" aria-hidden="true" />
              <span>Hajj, Umrah, Flights, Hotels, and Transport</span>
            </div>
            {licenseBadges.length > 0 ? (
              licenseBadges.map((badge) => (
                <div
                  key={badge.label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-white/10 px-3 py-1 text-xs text-white"
                >
                  <Award className="size-3.5 text-gold" aria-hidden="true" />
                  <span className="font-semibold text-gold">
                    {badge.label}:
                  </span>
                  <span className="font-medium tabular-nums">
                    {badge.value}
                  </span>
                </div>
              ))
            ) : (
              <div className="inline-flex items-center gap-2">
                <Award className="size-4 text-gold" aria-hidden="true" />
                <span>Where Purpose Meets Excellence</span>
              </div>
            )}
            <div className="inline-flex items-center gap-2">
              <Lock className="size-4 text-gold" aria-hidden="true" />
              <span>TLS Encrypted Pilgrim Dossiers</span>
            </div>
          </div>
          <div className="text-xs text-white/75">{officeAddress}</div>
        </div>

        {/* Bottom Bar: Copyright & Canonical Legal Routes */}
        <div className="flex flex-col items-center justify-between gap-4 pt-6 pb-16 text-center text-xs text-white/75 sm:flex-row sm:pb-6 sm:text-left">
          <div>
            &copy; {currentYear} {resolvedLegalName}. All rights reserved.
          </div>
          <nav
            aria-label="Legal policies"
            className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 sm:justify-end"
          >
            {POLICY_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                className="inline-flex min-h-6 items-center rounded-sm py-0.5 transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  )
}
