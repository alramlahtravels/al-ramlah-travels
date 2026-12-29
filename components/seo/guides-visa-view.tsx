import * as React from "react"
import NextImage, { type ImageProps } from "next/image"
import Link from "next/link"
import { ArrowRight, MessageCircle, Phone } from "lucide-react"
import { ArabicText } from "@/components/public/arabic-text"
import { FaqAccordionClient } from "@/components/public/faq-accordion-client"
import { PublicPageHeader } from "@/components/public/public-page-header"
import { formatPkr, toWaMeUrl } from "@/components/public/public-utils"
import { VisaConsularWorkbench } from "@/components/public/umrah/visa-consular-workbench"
import {
  buildUmrahVisaFaqs,
  normalizePublicVisaTierRows,
  toVisaServiceJsonLdInputs,
  VISA_BUILDER_FALLBACK_RATE_LABEL,
  VISA_FAQ_SECTION_HEADING,
} from "@/components/seo/guides-visa-data"
import {
  DEFAULT_COMPANY_INFO,
  formatPkPhoneDisplay,
  toTelHref,
  type CompanyInfo,
} from "@/lib/company-info"
import { BRAND_ARABIC_NAME } from "@/lib/constants/brand"
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  buildVisaServiceJsonLd,
  JsonLd,
} from "@/lib/seo/json-ld"
import type { PublicVisaRateDto } from "@/lib/seo/public-queries"

export interface GuidesVisaSpokeViewProps {
  visaRates: ReadonlyArray<PublicVisaRateDto>
  companyInfo?: Partial<CompanyInfo> | null
}

const Image = (
  typeof NextImage === "object" &&
  NextImage !== null &&
  "default" in NextImage &&
  (NextImage as { default?: React.ComponentType<ImageProps> }).default
    ? (NextImage as { default: React.ComponentType<ImageProps> }).default
    : NextImage
) as React.ComponentType<ImageProps>

type BioStepKey = "app" | "passport" | "face" | "fingers" | "confirm"

function BioStepDiagram({
  stepKey,
}: {
  stepKey: BioStepKey
}): React.ReactElement {
  switch (stepKey) {
    case "app":
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          className="size-10 text-primary"
          aria-hidden="true"
        >
          <rect
            x="13"
            y="5"
            width="22"
            height="38"
            rx="4"
            stroke="currentColor"
            strokeWidth="2"
          />
          <line
            x1="21"
            y1="9"
            x2="27"
            y2="9"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <rect
            x="18"
            y="14"
            width="12"
            height="12"
            rx="3"
            className="fill-status-approved-bg stroke-status-approved"
            strokeWidth="1.5"
          />
          <path
            d="M24 17V23M21.5 20.5L24 23L26.5 20.5"
            className="stroke-status-approved"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line
            x1="18"
            y1="31"
            x2="30"
            y2="31"
            className="stroke-gold-text"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            x1="20"
            y1="35"
            x2="28"
            y2="35"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      )
    case "passport":
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          className="size-10 text-primary"
          aria-hidden="true"
        >
          <rect
            x="6"
            y="10"
            width="36"
            height="28"
            rx="3"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect
            x="10"
            y="15"
            width="9"
            height="11"
            rx="1.5"
            className="fill-secondary stroke-gold-text"
            strokeWidth="1.5"
          />
          <line
            x1="23"
            y1="17"
            x2="37"
            y2="17"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <line
            x1="23"
            y1="21"
            x2="34"
            y2="21"
            stroke="currentColor"
            strokeOpacity="0.55"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <line
            x1="23"
            y1="25"
            x2="31"
            y2="25"
            stroke="currentColor"
            strokeOpacity="0.55"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <line
            x1="10"
            y1="31"
            x2="38"
            y2="31"
            className="stroke-gold-text"
            strokeWidth="1.75"
            strokeDasharray="2.5 2.5"
            strokeLinecap="round"
          />
          <line
            x1="10"
            y1="34"
            x2="38"
            y2="34"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="1.5"
            strokeDasharray="2.5 2.5"
            strokeLinecap="round"
          />
        </svg>
      )
    case "face":
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          className="size-10 text-primary"
          aria-hidden="true"
        >
          <path
            d="M8 14V9C8 7.9 8.9 7 10 7H15M33 7H38C39.1 7 40 7.9 40 9V14M40 34V39C40 40.1 39.1 41 38 41H33M15 41H10C8.9 41 8 40.1 8 39V34"
            className="stroke-gold-text"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle
            cx="24"
            cy="20"
            r="5.5"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M15 35C15 30.6 19 27.5 24 27.5C29 27.5 33 30.6 33 35"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )
    case "fingers":
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          className="size-10 text-primary"
          aria-hidden="true"
        >
          <circle
            cx="24"
            cy="24"
            r="17"
            className="stroke-status-approved"
            strokeWidth="2.25"
            strokeDasharray="4 2.5"
          />
          <rect
            x="14"
            y="19"
            width="3.5"
            height="12"
            rx="1.75"
            fill="currentColor"
          />
          <rect
            x="19.5"
            y="14"
            width="3.5"
            height="17"
            rx="1.75"
            fill="currentColor"
          />
          <rect
            x="25"
            y="15"
            width="3.5"
            height="16"
            rx="1.75"
            fill="currentColor"
          />
          <rect
            x="30.5"
            y="20"
            width="3.5"
            height="11"
            rx="1.75"
            fill="currentColor"
          />
        </svg>
      )
    case "confirm":
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          className="size-10 text-primary"
          aria-hidden="true"
        >
          <rect
            x="9"
            y="7"
            width="30"
            height="34"
            rx="4"
            stroke="currentColor"
            strokeWidth="2"
          />
          <circle
            cx="24"
            cy="21"
            r="7.5"
            className="fill-status-approved-bg stroke-status-approved"
            strokeWidth="2"
          />
          <path
            d="M20.5 21L23 23.5L28 18.5"
            className="stroke-status-approved"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line
            x1="16"
            y1="33"
            x2="32"
            y2="33"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )
  }
}

const BIO_APP_FIVE_STEPS: ReadonlyArray<{
  stepNumber: string
  stepKey: BioStepKey
  title: string
  detail: string
}> = [
  {
    stepNumber: "1",
    stepKey: "app",
    title: "Download Saudi Visa Bio",
    detail:
      "Install the official MOFA app on any iPhone or Android phone with a working camera.",
  },
  {
    stepNumber: "2",
    stepKey: "passport",
    title: "Scan Your Passport Page",
    detail:
      "Lay your passport flat in good light (must have at least 6 months validity left).",
  },
  {
    stepNumber: "3",
    stepKey: "face",
    title: "Take a Front Photo",
    detail:
      "Stand in front of a plain white wall without glasses or caps (hijab framing the full face).",
  },
  {
    stepNumber: "4",
    stepKey: "fingers",
    title: "Scan All 10 Fingers",
    detail:
      "Hold your fingers over a plain dark surface until the camera circles turn green.",
  },
  {
    stepNumber: "5",
    stepKey: "confirm",
    title: "Save Your Confirmation",
    detail:
      "Send the confirmation screenshot to our desk so we can issue your e-visa.",
  },
] as const

const PASSPORT_FIT_ROWS: ReadonlyArray<{
  title: string
  detail: string
}> = [
  {
    title: "Pakistani Passport (Living in Pakistan)",
    detail:
      "Standard Saudi Umrah E-Visa filed through our desk (visa-only or bundled with hotels and flights).",
  },
  {
    title:
      "Overseas Pakistanis (Valid UK, US, EU or Schengen Visa / Residency)",
    detail:
      "Eligible for Saudi Visa-on-Arrival at Jeddah or Madinah airport, or an e-Visa before flying.",
  },
  {
    title: "UK, US, Canadian, EU & Australian Passports",
    detail:
      "1-Year Multiple-Entry Saudi Tourist E-Visa plus a free Nusuk Umrah booking.",
  },
  {
    title: "GCC Residents (UAE, Qatar, Kuwait, Oman, Bahrain)",
    detail:
      "Online GCC Resident E-Visa (requires 3+ months left on your residency card).",
  },
] as const

const VISA_DESK_NAV_LINKS: ReadonlyArray<{ href: string; label: string }> = [
  { href: "/umrah-packages", label: "Umrah Packages" },
  { href: "/group-tickets", label: "Group Air Tickets" },
  { href: "/hotels/makkah", label: "Makkah Hotels" },
  { href: "/contact", label: "Contact Our Team" },
] as const

export function GuidesVisaSpokeView({
  visaRates,
  companyInfo,
}: GuidesVisaSpokeViewProps): React.ReactElement {
  const tierRows = normalizePublicVisaTierRows(visaRates)
  const faqs = buildUmrahVisaFaqs(tierRows)
  const serviceJsonLd = buildVisaServiceJsonLd(
    toVisaServiceJsonLdInputs(tierRows)
  )
  const faqJsonLd = buildFaqPageJsonLd(faqs)
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { label: "Home", href: "/" },
    { label: "Saudi Umrah Visa Guide", href: "/umrah-visa" },
  ])

  const primaryWhatsapp =
    companyInfo?.primaryWhatsapp ?? DEFAULT_COMPANY_INFO.primaryWhatsapp
  const secondaryPhone =
    companyInfo?.secondaryPhone ?? DEFAULT_COMPANY_INFO.secondaryPhone
  const whatsappHref = toWaMeUrl(
    primaryWhatsapp,
    "Assalam o Alaikum Al Ramlah Travels, I need a Saudi Umrah e-Visa quote in PKR."
  )

  const shortTermRow = tierRows.find((r) => r.tier === "short_term")
  const longTermRow = tierRows.find((r) => r.tier === "long_term")
  const shortTermDisplayPkr =
    shortTermRow?.pricePkr !== null && shortTermRow?.pricePkr !== undefined
      ? formatPkr(shortTermRow.pricePkr)
      : VISA_BUILDER_FALLBACK_RATE_LABEL
  const longTermDisplayPkr =
    longTermRow?.pricePkr !== null && longTermRow?.pricePkr !== undefined
      ? formatPkr(longTermRow.pricePkr)
      : VISA_BUILDER_FALLBACK_RATE_LABEL

  const durationPriceCards = [
    {
      heading: "7 to 10 Days Umrah Visa",
      permitBadge: "1–30d Short-Term E-Visa",
      rateText: shortTermDisplayPkr,
      note: "Covers short 7-day & 10-day Haramain trips under the official 30-day Saudi MOFA e-visa with medical insurance.",
      packageHref: "/umrah-packages/10-days",
      packageLabel: "Compare 10 Days Umrah Packages",
    },
    {
      heading: "15 to 21 Days Umrah Visa",
      permitBadge: "1–30d Short-Term E-Visa",
      rateText: shortTermDisplayPkr,
      note: "Same published short-term PKR passport tariff—ideal for 14/15-day and 21-day Makkah & Madinah itineraries.",
      packageHref: "/umrah-packages/15-days",
      packageLabel: "Compare 15 Days Umrah Packages",
    },
    {
      heading: "30 Days Umrah Visa",
      permitBadge: "1–30d Short-Term E-Visa",
      rateText: shortTermDisplayPkr,
      note: "Maximum stay window under the short-term tier (up to 30 inclusive calendar days from KSA arrival to exit).",
      packageHref: "/umrah-packages/21-days",
      packageLabel: "Compare 21+ Days Umrah Packages",
    },
    {
      heading: "31 to 90 Days (3-Month) Visa",
      permitBadge: "31–90d Long-Term E-Visa",
      rateText: longTermDisplayPkr,
      note: "Extended single-entry Saudi Umrah permit for full-month Ramadan worship and family stays up to 90 days.",
      packageHref: "/umrah-packages/from-lahore",
      packageLabel: "Browse Lahore Umrah Departures",
    },
  ] as const

  return (
    <div className="bg-background text-foreground">
      <JsonLd data={serviceJsonLd} />
      <JsonLd data={faqJsonLd} />
      <JsonLd data={breadcrumbJsonLd} />

      <PublicPageHeader
        container="page"
        title="Umrah Visa"
        description="Check your exact Saudi e-visa fee in PKR and apply online in minutes."
        arabicText="تَأْشِيرَةُ الْعُمْرَةِ"
      />

      {/* Section 1: Clean 2-Column Visa Pricing & Calculator */}
      <VisaConsularWorkbench
        tierRows={tierRows}
        whatsappNumber={primaryWhatsapp}
      />

      {/* Section 1B: 7 Days, 15 Days, 30 Days & 90 Days Umrah Visa Price Breakdown */}
      <section
        aria-labelledby="visa-duration-rates-heading"
        className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8"
      >
        <div className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6 sm:p-8">
          <div className="flex flex-col gap-1.5">
            <h2
              id="visa-duration-rates-heading"
              className="text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
            >
              7 Days, 15 Days &amp; 30–90 Days Umrah Visa Price in Pakistan
              (PKR)
            </h2>
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
              Saudi Arabia issues two official Umrah e-visa stay brackets—not
              separate 7-day or 15-day stickers. Any stay up to 30 inclusive
              days qualifies for the Short-Term PKR rate per passport (mandatory
              ACWY-135 &amp; Polio vaccination rules apply at check-in).
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {durationPriceCards.map((item) => (
              <div
                key={item.heading}
                className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background p-4"
              >
                <div className="flex flex-col gap-2">
                  <span className="w-fit rounded-md border border-gold-border bg-secondary px-2 py-0.5 text-xs font-semibold text-gold-text">
                    {item.permitBadge}
                  </span>
                  <h3 className="text-sm font-bold text-primary">
                    {item.heading}
                  </h3>
                  <p className="font-mono text-lg font-bold text-primary tabular-nums">
                    {item.rateText}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {item.note}
                  </p>
                </div>

                <Link
                  href={item.packageHref}
                  className="inline-flex min-h-8 w-fit items-center gap-1 text-xs font-semibold text-primary underline decoration-gold-text/60 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                >
                  <span>{item.packageLabel}</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 2: Two Clean, Human-Readable Preparation Cards Side-by-Side */}
      <section
        aria-label="Saudi Visa Bio preparation and passport eligibility"
        className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8"
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div
            id="saudi-bio-fingerprint-guide"
            className="flex scroll-mt-24 flex-col gap-5 rounded-2xl border border-border bg-card p-6 sm:p-8"
          >
            <div>
              <h2 className="text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl">
                5 Steps on the Saudi Visa Bio App
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Complete this once on your smartphone before we submit your
                visa. Kids under 6 and seniors over 80 are exempt.
              </p>
            </div>

            <ol className="divide-y divide-border">
              {BIO_APP_FIVE_STEPS.map((step) => (
                <li
                  key={step.stepNumber}
                  className="flex items-start gap-4 py-3.5 first:pt-0 last:pb-0"
                >
                  <div
                    aria-hidden="true"
                    className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-background"
                  >
                    <BioStepDiagram stepKey={step.stepKey} />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-xs font-bold text-primary tabular-nums">
                        {step.stepNumber}
                      </span>
                      <h3 className="text-sm font-bold text-primary">
                        {step.title}
                      </h3>
                    </div>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {step.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6 sm:p-8">
            <div className="relative aspect-[21/9] w-full overflow-hidden rounded-xl border border-border bg-secondary">
              <Image
                src="/brand/makkah-haram.webp"
                alt="Masjid al-Haram courtyard welcoming Umrah pilgrims from worldwide gateways"
                fill
                sizes="(min-width: 1024px) 44vw, 94vw"
                className="object-cover"
              />
              <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
                <span className="rounded-full bg-background/95 px-3 py-1 text-xs font-semibold text-primary shadow-xs">
                  Pakistan, Diaspora &amp; GCC Passports
                </span>
                <span className="rounded-full bg-background/95 px-2.5 py-1 text-xs font-semibold text-gold-text shadow-xs">
                  JED / MED
                </span>
              </div>
            </div>

            <div>
              <h2 className="text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl">
                Which Visa Fits Your Passport?
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Traveling with family from abroad? Here is what each passport
                holder needs.
              </p>
            </div>

            <div className="divide-y divide-border">
              {PASSPORT_FIT_ROWS.map((row) => (
                <div
                  key={row.title}
                  className="flex flex-col gap-1 py-3.5 first:pt-0 last:pb-0"
                >
                  <h3 className="text-sm font-bold text-primary">
                    {row.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {row.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Home-Style Sticky-Left FAQ Split */}
      <section
        id="visa-faq"
        aria-labelledby="visa-faq-heading"
        className="mx-auto max-w-7xl px-4 pt-8 pb-16 sm:px-6 lg:px-8"
      >
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-24 lg:col-span-4">
            <h2
              id="visa-faq-heading"
              className="text-2xl font-bold tracking-[-0.02em] text-primary sm:text-3xl"
            >
              {VISA_FAQ_SECTION_HEADING}
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Have a question about passport validity, family visas, or the
              Saudi Visa Bio app? Call or message our Askari 10, Lahore Cantt
              desk{" "}
              <span className="whitespace-nowrap">
                (
                <ArabicText className="whitespace-nowrap text-gold-text">
                  {BRAND_ARABIC_NAME}
                </ArabicText>
                )
              </span>
              .
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={toTelHref(primaryWhatsapp)}
                className="inline-flex min-h-10 items-center gap-2 rounded-full bg-primary px-4 py-2 font-mono text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
              >
                <Phone className="size-3.5 text-gold" aria-hidden="true" />
                <span>{formatPkPhoneDisplay(primaryWhatsapp)}</span>
              </a>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                data-wa-surface="visa_guide_desk"
                className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
              >
                <MessageCircle className="size-3.5" aria-hidden="true" />
                <span>WhatsApp</span>
              </a>
            </div>

            <a
              href={toTelHref(secondaryPhone)}
              className="w-fit font-mono text-xs font-semibold text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
            >
              {formatPkPhoneDisplay(secondaryPhone)}
            </a>

            <nav
              aria-label="Related Umrah packages, tickets, hotels, and contact"
              className="flex flex-col gap-2.5 border-t border-border pt-4 text-sm font-semibold text-primary"
            >
              {VISA_DESK_NAV_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="inline-flex min-h-7 w-fit items-center gap-1.5 text-primary underline decoration-gold-text/50 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
                >
                  <span>{item.label}</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              ))}
            </nav>
          </div>

          <div className="min-w-0 lg:col-span-8">
            <FaqAccordionClient
              faqs={faqs.map((faq, idx) => ({
                id: `visa-faq-${idx}`,
                question: faq.question,
                answer: faq.answer,
              }))}
            />
          </div>
        </div>
      </section>
    </div>
  )
}
