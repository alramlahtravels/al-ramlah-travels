import * as React from "react"
import type { Metadata } from "next"
import { FamilyCompareClient } from "@/components/public/compare/family-compare-client"
import { PublicPageHeader } from "@/components/public/public-page-header"
import { getCachedCompanyInfo } from "@/lib/company-info"
import {
  clampFamilyComparePax,
  MAX_COMPARE_FINALISTS,
} from "@/lib/public/family-compare"
import {
  queryPublicCompareCandidatesByIds,
  queryPublicComparePickerPool,
} from "@/lib/public/v2-storefront-queries"
import { buildPublicMetadata } from "@/lib/seo/metadata"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  ...buildPublicMetadata({
    path: "/compare",
    title: "Compare Umrah Packages for Your Family | Al Ramlah Travels",
    description:
      "Compare 2 to 3 Umrah packages side by side with exact family totals, smart room splits, hotel distances, and honest inclusions.",
    noIndex: true,
  }),
  robots: {
    index: false,
    follow: true,
  },
}

interface ComparePageProps {
  readonly searchParams?: Promise<{
    ids?: string | string[]
    a?: string | string[]
    c?: string | string[]
    cwb?: string | string[]
    i?: string | string[]
  }>
}

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0]
  return value
}

function parseRequestedIds(raw: string | string[] | undefined): string[] {
  const joined = Array.isArray(raw) ? raw.join(",") : (raw ?? "")
  const parts = joined
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)

  const unique: string[] = []
  const seen = new Set<string>()
  for (const part of parts) {
    const key = part.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(part)
    if (unique.length >= MAX_COMPARE_FINALISTS) break
  }
  return unique
}

function parseParamInt(value: string | undefined): number | undefined {
  if (!value) return undefined
  const num = Number(value)
  return Number.isFinite(num) ? num : undefined
}

function getRequestNowMs(): number {
  return Date.now()
}

export default async function ComparePage({
  searchParams,
}: ComparePageProps): Promise<React.ReactElement> {
  const resolvedParams = searchParams ? await searchParams : {}
  const requestedIds = parseRequestedIds(resolvedParams.ids)
  const initialPax = clampFamilyComparePax({
    adults: parseParamInt(firstParam(resolvedParams.a)),
    childrenWithBed: parseParamInt(firstParam(resolvedParams.c)),
    childrenWithoutBed: parseParamInt(firstParam(resolvedParams.cwb)),
    infants: parseParamInt(firstParam(resolvedParams.i)),
  })

  const [initialCandidates, pickerPool, companyInfo] = await Promise.all([
    requestedIds.length > 0
      ? queryPublicCompareCandidatesByIds(requestedIds)
      : Promise.resolve([]),
    queryPublicComparePickerPool(24),
    getCachedCompanyInfo(),
  ])

  const initialNowMs = getRequestNowMs()

  return (
    <div className="bg-background">
      <PublicPageHeader
        container="page"
        title="Compare Umrah Packages for Your Family"
        description="Compare 2 to 3 finalists side by side with exact family totals, smart room splits, Haram walking distances, and honest Ziyarat inclusions."
        arabicText="قارن بين الباقات"
        breadcrumbs={[
          { label: "Umrah Packages", href: "/umrah-packages" },
          { label: "Compare Packages", href: "/compare" },
        ]}
      />

      <section className="mx-auto w-full max-w-7xl px-4 py-6 pb-28 sm:px-6 sm:py-8 sm:pb-24 lg:px-8">
        <FamilyCompareClient
          initialCandidates={initialCandidates}
          pickerPool={pickerPool}
          initialPax={initialPax}
          agencyWhatsapp={companyInfo.primaryWhatsapp}
          initialNowMs={initialNowMs}
        />
      </section>
    </div>
  )
}
