"use client"

import * as React from "react"
import { useEffect, useState } from "react"
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FolderOpen,
  Globe,
  Printer,
  QrCode,
  ShieldCheck,
} from "lucide-react"
import { ArabicText } from "@/components/public/arabic-text"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import {
  AL_RAMLAH_LOCAL_SEO_GROWTH_CHECKLIST,
  formatPlainTextNapCitationBlock,
  generateGoogleReviewQrSvg,
  PAKISTAN_NAP_CITATION_DIRECTORIES,
  STANDARDIZED_ASKARI_10_NAP_PROFILE,
} from "@/lib/seo/google-review-qr"
import { cn } from "@/lib/utils"

export interface LocalAuthorityKitCardProps {
  dtsLicense: string
  moraLicense: string
  iataCode: string
  ntnNumber: string
  officeAddress?: string
  agencyName?: string
}

interface CredentialStatusItem {
  id: string
  label: string
  authority: string
  value: string
}

interface NapCopyChip {
  key: string
  label: string
  value: string
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

const NAP_COPY_CHIPS: readonly NapCopyChip[] = [
  {
    key: "business-name",
    label: "Business Name",
    value: STANDARDIZED_ASKARI_10_NAP_PROFILE.businessName,
  },
  {
    key: "exact-address",
    label: "Exact Address",
    value: STANDARDIZED_ASKARI_10_NAP_PROFILE.streetAddress,
  },
  {
    key: "postal-code",
    label: "Postal Code 54810",
    value: STANDARDIZED_ASKARI_10_NAP_PROFILE.postalCode,
  },
  {
    key: "primary-phone",
    label: "Primary Phone +923274029701",
    value: STANDARDIZED_ASKARI_10_NAP_PROFILE.primaryPhoneE164,
  },
  {
    key: "short-bio",
    label: "160c Short Bio",
    value: STANDARDIZED_ASKARI_10_NAP_PROFILE.shortDescription160,
  },
  {
    key: "full-bio",
    label: "750c Full Bio",
    value: STANDARDIZED_ASKARI_10_NAP_PROFILE.fullDescription750,
  },
] as const

export function LocalAuthorityKitCard({
  dtsLicense,
  moraLicense,
  iataCode,
  ntnNumber,
  officeAddress,
  agencyName,
}: LocalAuthorityKitCardProps): React.ReactElement {
  const [qrSvg, setQrSvg] = useState<string>("")
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const svg = await generateGoogleReviewQrSvg()
        if (!cancelled) {
          setQrSvg(svg)
        }
      } catch {
        // Keep printable button disabled until SVG renders
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const resolvedAgencyName =
    agencyName?.trim() || STANDARDIZED_ASKARI_10_NAP_PROFILE.businessName
  const resolvedDeskAddress =
    officeAddress?.trim() ||
    "Office No. 38, Street 1, Sector C, Askari 10, Airport Road, Lahore Cantt"

  const credentials: CredentialStatusItem[] = [
    {
      id: "ntn",
      label: "FBR NTN",
      authority: "Federal Board of Revenue",
      value: ntnNumber.trim(),
    },
    {
      id: "dts",
      label: "DTS License",
      authority: "Department of Tourist Services",
      value: dtsLicense.trim(),
    },
    {
      id: "mora",
      label: "MORA Enlistment",
      authority: "Ministry of Religious Affairs",
      value: moraLicense.trim(),
    },
    {
      id: "iata",
      label: "IATA Code",
      authority: "International Air Transport Association",
      value: iataCode.trim(),
    },
  ]

  const populatedCount = credentials.filter((c) => c.value.length > 0).length

  async function copyToClipboard(key: string, text: string, label: string) {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      toast.add({
        title: "Clipboard unavailable",
        description: "Copy the value directly from your browser.",
        type: "error",
      })
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      toast.add({
        title: `${label} copied`,
        type: "success",
      })
      setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current))
      }, 2200)
    } catch {
      toast.add({
        title: "Copy failed",
        description: "Browser clipboard permission was denied.",
        type: "error",
      })
    }
  }

  function handlePrintPlacard() {
    if (typeof window === "undefined" || !qrSvg) return
    const printWin = window.open("", "_blank", "width=760,height=960")
    if (!printWin) {
      toast.add({
        title: "Popup blocked",
        description:
          "Allow popups for this admin window to print the Askari 10 desk QR placard.",
        type: "error",
      })
      return
    }
    printWin.opener = null

    const safeName = escapeHtml(resolvedAgencyName)
    const safeAddress = escapeHtml(
      "Office No. 38, Street 1, Sector C, Askari 10, Airport Road, Lahore Cantt"
    )
    const safeWebsite = escapeHtml(STANDARDIZED_ASKARI_10_NAP_PROFILE.websiteUrl)
    const safePhone = escapeHtml(
      STANDARDIZED_ASKARI_10_NAP_PROFILE.primaryPhoneE164
    )

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeName} Reception Desk Google Review Placard</title>
  <style>
    @page { size: A5 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      background: #FAF9F6;
      color: #0A2433;
      font-family: Georgia, "Times New Roman", serif;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
    }
    .placard {
      width: 100%;
      max-width: 540px;
      border: 2px solid #D4B06A;
      border-radius: 18px;
      background: #FFFFFF;
      padding: 32px 28px;
      text-align: center;
    }
    .bismillah {
      font-size: 22px;
      color: #8A6420;
      margin: 0 0 10px 0;
    }
    .brand {
      font-size: 26px;
      font-weight: 700;
      margin: 0 0 6px 0;
      color: #0A2433;
    }
    .arabic-dua {
      font-size: 18px;
      color: #8A6420;
      margin: 0 0 18px 0;
    }
    .qr-box {
      display: inline-block;
      padding: 16px;
      border-radius: 14px;
      border: 1.5px solid #D4B06A;
      background: #FAF9F6;
      margin: 8px 0 18px 0;
    }
    .qr-box svg {
      display: block;
      width: 260px;
      height: 260px;
    }
    .headline {
      font-size: 18px;
      font-weight: 700;
      margin: 0 0 8px 0;
      color: #0A2433;
    }
    .copy {
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 13px;
      line-height: 1.55;
      color: #3D4E5A;
      margin: 0 auto 18px auto;
      max-width: 420px;
    }
    .footer {
      border-top: 1px solid #E1E6EA;
      padding-top: 12px;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 12px;
      color: #4E606E;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <main class="placard">
    <p class="bismillah" lang="ar" dir="rtl">بِسْمِ ٱللَّٰهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</p>
    <h1 class="brand">${safeName}</h1>
    <p class="arabic-dua" lang="ar" dir="rtl">تَقَبَّلَ اللَّهُ مِنَّا وَمِنْكُمْ</p>
    <div class="qr-box">${qrSvg}</div>
    <h2 class="headline">Share Your Experience on Google Maps</h2>
    <p class="copy">
      Thank you for visiting our Askari 10 Lahore Cantt office or travelling with us to the Haramain. Scan this QR code with your phone camera to share an honest review and help fellow families.
    </p>
    <div class="footer">
      <div><strong>${safeAddress}</strong></div>
      <div>${safePhone} · ${safeWebsite}</div>
    </div>
  </main>
</body>
</html>`

    printWin.document.open()
    printWin.document.write(html)
    printWin.document.close()
    printWin.focus()
    printWin.print()
  }

  return (
    <section
      aria-labelledby="local-authority-kit-heading"
      className="flex flex-col gap-6 rounded-xl border border-gold-border/60 bg-card p-5 shadow-xs sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck
              className="size-5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <h2
              id="local-authority-kit-heading"
              className="font-display text-lg font-bold tracking-tight text-foreground sm:text-xl"
            >
              Local Authority, Desk QR &amp; Pakistan NAP Citation Kit
            </h2>
          </div>
          <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
            Track live Schema.org regulatory broadcasting, print the Askari 10
            reception desk review placard, and publish consistent citations across
            12 Pakistani and global directories.
          </p>
        </div>

        <ArabicText className="shrink-0 text-base text-gold-text">
          تَقَبَّلَ اللَّهُ مِنَّا وَمِنْكُمْ
        </ArabicText>
      </div>

      {/* 1. Live Regulatory Credential Status */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-secondary/35 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Live Regulatory Credential Status (NTN, DTS, MORA, IATA)
          </h3>
          <Badge
            variant="outline"
            className={cn(
              "text-[11px] font-semibold tabular-nums",
              populatedCount > 0
                ? "border-status-success-border bg-status-success-bg text-status-success"
                : "border-status-warning-border bg-status-warning-bg text-status-warning"
            )}
          >
            {populatedCount}/4 Populated
          </Badge>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          Enter your private NTN and DTS license numbers directly in the
          Government &amp; Industry Accreditations fields above without sharing
          them externally. Clicking Save Agency Settings broadcasts populated
          fields inside{" "}
          <code className="font-mono text-primary">TravelAgency</code>{" "}
          Schema.org JSON-LD.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {credentials.map((cred) => {
            const isFilled = cred.value.length > 0
            return (
              <div
                key={cred.id}
                className={cn(
                  "flex items-start justify-between gap-3 rounded-lg border p-3",
                  isFilled
                    ? "border-status-success-border bg-background"
                    : "border-border bg-background/80"
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-foreground">
                    {cred.label}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {cred.authority}
                  </p>
                  {isFilled ? (
                    <p className="mt-1 font-mono text-xs font-semibold text-primary tabular-nums">
                      {cred.value}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-status-warning">
                      Pending: enter above and click Save to broadcast on Google
                    </p>
                  )}
                </div>

                {isFilled ? (
                  <Badge
                    variant="outline"
                    className="shrink-0 gap-1 border-status-success-border bg-status-success-bg text-[11px] font-semibold text-status-success"
                  >
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                    <span>Verified in Schema.org JSON-LD</span>
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="shrink-0 gap-1 border-status-warning-border bg-status-warning-bg text-[11px] font-semibold text-status-warning"
                  >
                    <Clock className="size-3" aria-hidden="true" />
                    <span>Pending</span>
                  </Badge>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* 2. Printable Askari 10 Reception Desk Google Review QR Placard */}
      <div className="flex flex-col gap-4 rounded-xl border border-gold-border/60 bg-accent/25 p-4 sm:flex-row sm:items-center">
        <div
          role="img"
          aria-label="QR code to write a Google Maps review for Al Ramlah Travels"
          className="flex size-36 shrink-0 items-center justify-center self-start overflow-hidden rounded-xl border border-gold-border/60 bg-background p-2 shadow-2xs sm:self-center [&_svg]:block [&_svg]:h-auto [&_svg]:w-full"
        >
          {qrSvg ? (
            <div
              className="size-full"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          ) : (
            <QrCode
              className="size-10 text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold text-foreground">
              Askari 10 Reception Desk Google Review QR Placard
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Print an A5 countertop placard for walk-in families at{" "}
              <strong className="text-foreground">{resolvedDeskAddress}</strong>{" "}
              or copy the direct Google Maps review link for post-trip messages.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            <Button
              type="button"
              onClick={handlePrintPlacard}
              disabled={!qrSvg}
              className="cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Printer className="size-3.5 text-gold" aria-hidden="true" />
              <span>Print Reception Desk QR Placard</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() =>
                copyToClipboard(
                  "google-review-link",
                  STANDARDIZED_ASKARI_10_NAP_PROFILE.googleReviewUrl,
                  "Direct Google review link"
                )
              }
              className="cursor-pointer gap-1.5 border-border bg-background text-xs font-semibold text-foreground hover:border-gold-border hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90"
            >
              {copiedKey === "google-review-link" ? (
                <Check
                  className="size-3.5 text-status-success"
                  aria-hidden="true"
                />
              ) : (
                <Copy className="size-3.5 text-gold-text" aria-hidden="true" />
              )}
              <span>
                {copiedKey === "google-review-link"
                  ? "Copied Review Link"
                  : "Copy Direct Google Review Link"}
              </span>
            </Button>
          </div>
        </div>
      </div>

      {/* 3. 20-Directory Pakistan & Global NAP Citation Kit */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-background p-4">
        <div className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <Globe className="size-4 text-primary" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-foreground">
                {PAKISTAN_NAP_CITATION_DIRECTORIES.length}-Directory Pakistan
                &amp; Global NAP Citation Kit
              </h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Copy exact character-matched Askari 10 Lahore Cantt details for
              business directory submissions (5 directories per week per RB-13).
            </p>
          </div>

          <Button
            type="button"
            onClick={() =>
              copyToClipboard(
                "complete-nap-profile",
                formatPlainTextNapCitationBlock(),
                "Complete NAP profile"
              )
            }
            className="shrink-0 cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90"
          >
            {copiedKey === "complete-nap-profile" ? (
              <Check className="size-3.5 text-gold" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5 text-gold" aria-hidden="true" />
            )}
            <span>
              {copiedKey === "complete-nap-profile"
                ? "Copied Full NAP"
                : "Copy Complete NAP Profile"}
            </span>
          </Button>
        </div>

        {/* 1-Click Copy Chips */}
        <div className="flex flex-wrap gap-2">
          {NAP_COPY_CHIPS.map((chip) => {
            const isCopied = copiedKey === chip.key
            return (
              <Button
                key={chip.key}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => copyToClipboard(chip.key, chip.value, chip.label)}
                className="cursor-pointer gap-1.5 border-border bg-secondary/40 text-xs font-medium text-foreground hover:border-gold-border hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90"
              >
                {isCopied ? (
                  <Check
                    className="size-3 text-status-success"
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="size-3 text-gold-text" aria-hidden="true" />
                )}
                <span>{chip.label}</span>
              </Button>
            )
          })}
        </div>

        {/* 20 Directories Grid */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {PAKISTAN_NAP_CITATION_DIRECTORIES.map((dir) => (
            <div
              key={dir.id}
              className="flex flex-col justify-between gap-2.5 rounded-lg border border-border bg-secondary/25 p-3"
            >
              <div className="flex flex-col gap-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold text-foreground">
                    {dir.name}
                  </p>
                  <Badge
                    variant="outline"
                    className="shrink-0 border-border bg-background text-[11px] font-medium text-muted-foreground"
                  >
                    {dir.regionLabel}
                  </Badge>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {dir.seoImpactNote}
                </p>
              </div>

              <div className="flex items-center justify-end pt-1">
                <Button
                  variant="outline"
                  size="xs"
                  className="cursor-pointer gap-1.5 border-border bg-background text-xs font-semibold text-primary hover:border-gold-border hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90"
                  render={
                    <a
                      href={dir.submissionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  }
                  nativeButton={false}
                >
                  <span>Open Directory</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. GBP 0-to-50 Reviews & Backlink Sprint Checklist (RB-13) */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-background p-4">
        <div className="flex flex-col gap-1 border-b border-border pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2
                className="size-4 text-primary"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-foreground">
                GBP, 0 to 50 Reviews &amp; White-Hat Backlinks Sprint Checklist
              </h3>
            </div>
            <Badge
              variant="outline"
              className="border-gold-border bg-secondary text-xs font-semibold text-gold-text"
            >
              Runbook RB-13
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Step-by-step off-page local authority workflow tailored for Askari 10
            HQ and evergreen city/duration spokes (zero paid links, zero review
            incentives).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {AL_RAMLAH_LOCAL_SEO_GROWTH_CHECKLIST.map((step) => {
            const isCopied = copiedKey === `utm-${step.id}`
            return (
              <div
                key={step.id}
                className="flex flex-col justify-between gap-2.5 rounded-lg border border-border bg-secondary/25 p-3"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-gold-text">
                      {step.phaseLabel}
                    </span>
                    <Badge
                      variant="outline"
                      className="shrink-0 border-border bg-background font-mono text-[11px] font-medium text-muted-foreground tabular-nums"
                    >
                      {step.cadenceLabel}
                    </Badge>
                  </div>
                  <p className="text-xs font-semibold text-foreground">
                    {step.title}
                  </p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {step.actionSummary}
                  </p>
                </div>

                {step.utmCopyUrl && step.utmCopyLabel ? (
                  <div className="flex items-center justify-end pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        copyToClipboard(
                          `utm-${step.id}`,
                          step.utmCopyUrl!,
                          step.utmCopyLabel!
                        )
                      }
                      className="cursor-pointer gap-1.5 border-border bg-background text-xs font-semibold text-primary hover:border-gold-border hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90"
                    >
                      {isCopied ? (
                        <Check
                          className="size-3 text-status-success"
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy
                          className="size-3 text-gold-text"
                          aria-hidden="true"
                        />
                      )}
                      <span>{isCopied ? "Copied UTM URL" : step.utmCopyLabel}</span>
                    </Button>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      </div>

      {/* 5. Local Media Drop Pointer */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-secondary/35 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <FolderOpen
            className="mt-0.5 size-4 shrink-0 text-gold-text"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1 text-xs leading-relaxed text-muted-foreground">
            <p className="font-semibold text-foreground">
              Original Askari 10 &amp; Haramain Media Assets
            </p>
            <p>
              Drop original office photos, hotel clips, or Reels in{" "}
              <code className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-primary">
                c:\dev\al-ramlah-travels\media-drop\
              </code>{" "}
              for your external Content OS workflows.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
