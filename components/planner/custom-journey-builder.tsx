"use client"

import React, { useState } from "react"
import dynamic from "next/dynamic"
import { ArrowRight, ReceiptText } from "lucide-react"
import { PublicPageHeader } from "@/components/public/public-page-header"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import type { PublicVisaRateDto } from "@/lib/seo/public-queries"
import {
  PlannerProvider,
  type PlannerAirlineItem,
  type PlannerCatalogData,
  type PlannerDepartureCityItem,
  type PlannerHotelItem,
  type PlannerPresetMode,
  type PlannerTransportSectorItem,
  type PlannerVehicleItem,
  type PlannerZiyaratPlaceItem,
  usePlanner,
} from "./planner-context"
import { WizardStepperHeader, WizardBottomNav } from "./wizard-stepper"
import { ModePresetPills } from "./mode-preset-pills"
import { ServicePillarToggles } from "./service-pillar-toggles"
import { DatesAndTravellersBar } from "./dates-and-travellers-bar"
import { CitySequenceModule } from "./city-sequence-module"
import { LiveSummaryCard } from "./live-summary-card"
import { BRAND_ARABIC_NAME } from "@/lib/constants/brand"

function WizardStepSkeleton() {
  return (
    <div className="min-h-[320px] w-full rounded-2xl border border-border bg-secondary/60 p-6 motion-safe:animate-pulse" />
  )
}

const FlightPreferencesModule = dynamic(
  () =>
    import("./flight-preferences-module").then(
      (mod) => mod.FlightPreferencesModule
    ),
  { loading: () => <WizardStepSkeleton /> }
)

const HotelSelectionModule = dynamic(
  () =>
    import("./hotel-selection-module").then((mod) => mod.HotelSelectionModule),
  { loading: () => <WizardStepSkeleton /> }
)

const TransportSelectionModule = dynamic(
  () =>
    import("./transport-selection-module").then(
      (mod) => mod.TransportSelectionModule
    ),
  { loading: () => <WizardStepSkeleton /> }
)

const ZiyaratSelectionModule = dynamic(
  () =>
    import("./ziyarat-selection-module").then(
      (mod) => mod.ZiyaratSelectionModule
    ),
  { loading: () => <WizardStepSkeleton /> }
)

const ReviewAndSubmitStep = dynamic(
  () =>
    import("./review-and-submit-step").then((mod) => mod.ReviewAndSubmitStep),
  { loading: () => <WizardStepSkeleton /> }
)

export type PublicPlannerVisaRateInput = Pick<
  PublicVisaRateDto,
  "id" | "tier" | "label" | "maxDays" | "pricePkr"
> &
  Partial<Pick<PublicVisaRateDto, "notes" | "updatedAt">>

export interface CustomJourneyBuilderProps {
  visaRates: PublicPlannerVisaRateInput[]
  hotels: PlannerHotelItem[]
  vehicles: PlannerVehicleItem[]
  transportSectors: PlannerTransportSectorItem[]
  ziyaratPlaces: PlannerZiyaratPlaceItem[]
  airlines: PlannerAirlineItem[]
  departureCities: PlannerDepartureCityItem[]
  sarToPkrRate?: number
  headingLevel?: "h1" | "h2"
  hideHeader?: boolean
}

function formatPresetModeLabel(mode: PlannerPresetMode): string {
  switch (mode) {
    case "complete_umrah":
      return "Complete Umrah"
    case "hotels_only":
      return "Hotels Only"
    case "visa_only":
      return "Visa Only"
    case "flights_only":
      return "Flights Only"
    case "transport_only":
      return "Transport Only"
    case "custom_mix":
      return "Custom Mix"
  }
}

function CustomJourneyWizardLayout({
  headingLevel = "h2",
  hideHeader = false,
}: {
  headingLevel?: "h1" | "h2"
  hideHeader?: boolean
}) {
  const {
    wizardSteps,
    currentStepIndex,
    activeStepId,
    presetMode,
    dates,
    travellers,
    derived,
    goToNextStep,
  } = usePlanner()
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false)

  const sectionHeadingLevel: "h2" | "h3" = headingLevel === "h1" ? "h2" : "h3"
  const activeModeLabel = formatPresetModeLabel(presetMode)
  const hasNextStep =
    activeStepId !== "review" &&
    currentStepIndex >= 0 &&
    currentStepIndex < wizardSteps.length - 1

  return (
    <section
      id="custom-journey"
      className="w-full scroll-mt-20 pt-6 pb-24 sm:pt-8 lg:pb-12"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        {!hideHeader ? (
          <PublicPageHeader
            container="inline"
            className="mb-6"
            headingLevel={headingLevel}
            title="Design Your Custom Umrah Pilgrimage"
            description="Configure your bespoke sacred journey step-by-step across visas, flights, Haram courtyard hotels, private transport fleets, and Ziyarat sanctuaries."
            arabicText={BRAND_ARABIC_NAME}
          />
        ) : null}

        {/* Main 2-Column Responsive Layout */}
        <div className="grid grid-cols-1 items-start gap-6 sm:gap-8 lg:grid-cols-12">
          {/* Left 8 Columns: Dynamic Step-by-Step Wizard */}
          <div className="flex flex-col lg:col-span-8">
            <WizardStepperHeader headingLevel={sectionHeadingLevel} />

            <div className="flex flex-col gap-6">
              {activeStepId === "setup" && (
                <div className="flex flex-col gap-6">
                  <ModePresetPills headingLevel={sectionHeadingLevel} />
                  <ServicePillarToggles headingLevel={sectionHeadingLevel} />
                  <DatesAndTravellersBar headingLevel={sectionHeadingLevel} />
                  <CitySequenceModule headingLevel={sectionHeadingLevel} />
                </div>
              )}

              {activeStepId === "flights" && <FlightPreferencesModule />}
              {activeStepId === "hotels" && <HotelSelectionModule />}
              {activeStepId === "transport" && <TransportSelectionModule />}
              {activeStepId === "ziyarat" && <ZiyaratSelectionModule />}
              {activeStepId === "review" && <ReviewAndSubmitStep />}

              <WizardBottomNav />
            </div>
          </div>

          {/* Right 4 Columns: Desktop Sticky Live Summary Card */}
          <div className="hidden lg:col-span-4 lg:block">
            <LiveSummaryCard headingLevel={sectionHeadingLevel} />
          </div>
        </div>
      </div>

      {/* Pinned Compact Mobile Summary Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 px-3 py-2 backdrop-blur-sm sm:px-4 lg:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-col text-xs leading-snug">
              <span className="truncate font-bold text-primary">
                {activeModeLabel}
              </span>
              <span className="truncate text-muted-foreground tabular-nums">
                {dates.totalKsaDays} {dates.totalKsaDays === 1 ? "Day" : "Days"}
                , {travellers.totalPassportCount}{" "}
                {travellers.totalPassportCount === 1 ? "Pilgrim" : "Pilgrims"}
              </span>
            </div>
            <p className="text-xs leading-snug font-semibold text-gold-text tabular-nums">
              {derived.isVisaOnly && derived.visaCalc
                ? `PKR ${derived.visaCalc.totalVisaCostPkr.toLocaleString()}`
                : "Live Rate"}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setMobileSummaryOpen(true)}
              className="min-h-11 shrink-0 rounded-xl border-border bg-card px-2.5 text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:border-gold-border hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none sm:px-3"
            >
              <ReceiptText
                className="hidden size-3.5 text-gold-text min-[420px]:inline-block"
                aria-hidden="true"
              />
              <span>View summary</span>
            </Button>

            {hasNextStep ? (
              <Button
                type="button"
                onClick={goToNextStep}
                className="min-h-11 shrink-0 rounded-xl bg-primary px-3 text-xs font-bold whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none sm:px-3.5"
              >
                <span>Continue</span>
                <ArrowRight className="size-3.5 text-gold" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Mobile Summary Bottom Sheet */}
      <Sheet open={mobileSummaryOpen} onOpenChange={setMobileSummaryOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[85dvh] overflow-y-auto rounded-t-2xl p-0"
        >
          <SheetHeader className="border-b border-border px-4 py-3 pr-12">
            <SheetTitle className="text-sm font-bold text-primary">
              Journey Summary
            </SheetTitle>
            <SheetDescription className="sr-only">
              Review your active custom Umrah selections and pricing status.
            </SheetDescription>
          </SheetHeader>
          <div className="p-4">
            <LiveSummaryCard
              embeddedInSheet
              headingLevel="h3"
              onClose={() => setMobileSummaryOpen(false)}
            />
          </div>
        </SheetContent>
      </Sheet>
    </section>
  )
}

export function CustomJourneyBuilder(props: CustomJourneyBuilderProps) {
  const catalog: PlannerCatalogData = {
    visaRates: props.visaRates,
    hotels: props.hotels,
    vehicles: props.vehicles,
    transportSectors: props.transportSectors,
    ziyaratPlaces: props.ziyaratPlaces,
    airlines: props.airlines,
    departureCities: props.departureCities,
    sarToPkrRate: props.sarToPkrRate,
  }

  return (
    <PlannerProvider catalog={catalog}>
      <CustomJourneyWizardLayout
        headingLevel={props.headingLevel}
        hideHeader={props.hideHeader}
      />
    </PlannerProvider>
  )
}
