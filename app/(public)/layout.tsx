import * as React from "react"
import { getCachedCompanyInfo } from "@/lib/company-info"
import { PublicHeader } from "@/components/layout/public-header"
import { PublicFooter } from "@/components/layout/public-footer"
import { WhatsAppFab } from "@/components/layout/whatsapp-fab"
import { CompareProvider } from "@/components/public/compare/compare-context"
import { CompareFloatingTray } from "@/components/public/compare/compare-floating-tray"
import { PostHogPublicProvider } from "@/components/providers/posthog-provider"
import { UtmTracker } from "@/components/seo/utm-tracker"
import { PublicMotionProvider } from "@/components/motion/public-motion-provider"

export default async function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const info = await getCachedCompanyInfo()

  return (
    <PublicMotionProvider>
      <CompareProvider>
        <div className="flex min-h-screen flex-col overflow-x-clip bg-background">
          <React.Suspense fallback={null}>
            <UtmTracker />
          </React.Suspense>
          <PostHogPublicProvider />
          <PublicHeader
            agencyPhone={info.primaryWhatsapp}
            secondaryPhone={info.secondaryPhone}
            whatsappNumber={info.primaryWhatsapp}
            officeAddress={info.officeAddress}
          />
          <main className="flex-1">{children}</main>
          <PublicFooter
            agencyPhone={info.primaryWhatsapp}
            secondaryPhone={info.secondaryPhone}
            whatsappNumber={info.primaryWhatsapp}
            agencyName={info.agencyName}
            legalEntityName={info.legalEntityName}
            supportEmail={info.supportEmail}
            officeAddress={info.officeAddress}
            dtsLicense={info.dtsLicense}
            moraLicense={info.moraLicense}
            iataCode={info.iataCode}
            ntnNumber={info.ntnNumber}
            facebookUrl={info.facebookUrl}
            instagramUrl={info.instagramUrl}
            youtubeUrl={info.youtubeUrl}
            tiktokUrl={info.tiktokUrl}
          />
          <CompareFloatingTray />
          <WhatsAppFab whatsappNumber={info.primaryWhatsapp} />
        </div>
      </CompareProvider>
    </PublicMotionProvider>
  )
}
