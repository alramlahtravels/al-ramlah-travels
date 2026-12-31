import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { SharedQuotePortalClient } from "@/components/public/quote/shared-quote-portal-client"
import { resolvePublicSharedQuoteByToken } from "@/lib/public/v2-storefront-queries"
import { getCachedCompanyInfo } from "@/lib/seo/public-queries"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Family Umrah Quotation | Al Ramlah Travels",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export interface SharedQuotePortalPageProps {
  params: Promise<{ token: string }>
}

async function loadQuotePortalData(token: string) {
  const serverNowMs = Date.now()
  const [quote, company] = await Promise.all([
    resolvePublicSharedQuoteByToken(token, serverNowMs),
    getCachedCompanyInfo(),
  ])
  return { quote, company, serverNowMs }
}

export default async function SharedQuotePortalPage({
  params,
}: SharedQuotePortalPageProps) {
  const { token } = await params
  const { quote, company, serverNowMs } = await loadQuotePortalData(token)

  if (!quote) {
    notFound()
  }

  return (
    <div className="min-h-screen bg-background">
      <SharedQuotePortalClient
        quote={quote}
        token={token}
        agencyWhatsapp={company.primaryWhatsapp}
        agencyPhone={company.primaryWhatsapp}
        initialNowMs={serverNowMs}
      />
    </div>
  )
}
