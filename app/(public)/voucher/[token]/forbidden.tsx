import Link from "next/link"
import { Lock, MessageCircle } from "lucide-react"
import { toWaMeUrl } from "@/components/public/public-utils"
import { getCachedCompanyInfo } from "@/lib/company-info"

export default async function VoucherForbidden() {
  const companyInfo = await getCachedCompanyInfo()
  const waHref = toWaMeUrl(
    companyInfo.primaryWhatsapp,
    "Assalam-o-Alaikum Al Ramlah Travels, I am following up on deposit verification to unlock my official pilgrimage confirmation voucher."
  )

  return (
    <div
      data-voucher-status="403"
      className="mx-auto max-w-2xl px-4 py-16 sm:px-6 sm:py-24"
    >
      <div className="flex flex-col gap-5 rounded-3xl border-2 border-gold-border/60 bg-card p-8 text-center shadow-lg">
        <div className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-gold-border/50 bg-status-warning-bg text-status-warning">
          <Lock className="size-8" aria-hidden="true" />
        </div>

        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-2xl font-bold text-primary sm:text-3xl">
            Official Voucher Releases Upon Payment &amp; Issuance Verification
          </h1>
          <p className="mx-auto max-w-lg text-sm leading-relaxed text-muted-foreground">
            For pilgrim security, official Haramain hotel, airline, and ground
            transport confirmation vouchers are released strictly once your
            application is approved, payment is verified, and airline/hotel
            issuance is confirmed by our Askari 10, Lahore Cantt desk.
          </p>
        </div>

        <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            data-wa-surface="voucher_forbidden"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:bg-primary/80 motion-reduce:transition-none sm:w-auto sm:text-sm"
          >
            <MessageCircle className="size-4 text-gold" aria-hidden="true" />
            <span>Share Payment Receipt on WhatsApp</span>
          </a>

          <Link
            href="/#track-status"
            className="inline-flex w-full items-center justify-center rounded-xl border border-border bg-background px-5 py-3 text-xs font-semibold text-primary transition-colors hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:bg-secondary motion-reduce:transition-none sm:w-auto sm:text-sm"
          >
            Return to Live Status Tracker
          </Link>
        </div>

        <p className="pt-2 text-xs font-medium text-muted-foreground tabular-nums">
          403 · Voucher Security Gate
        </p>
      </div>
    </div>
  )
}
