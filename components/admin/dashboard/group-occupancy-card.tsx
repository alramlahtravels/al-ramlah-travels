"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowRight, Boxes, Calendar } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { computeSafeOccupancyPercent } from "./overview-metrics"

export interface GroupDepartureOccupancyItem {
  id: string
  batchCode: string
  departureDate: string
  returnDate: string
  totalSeats: number
  bookedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  package: {
    title: string
    tier: string
    durationDays: number
  }
}

export function GroupOccupancyCard({
  departures,
}: {
  departures: GroupDepartureOccupancyItem[]
}) {
  return (
    <Card className="border-border bg-card shadow-xs">
      <CardHeader className="border-b border-border">
        <CardTitle className="flex items-center gap-2 font-display text-base font-bold text-foreground">
          <Boxes className="size-4 text-primary" aria-hidden="true" />
          <span>Group Departures Seat Allotment</span>
        </CardTitle>
        <CardDescription className="text-xs text-muted-foreground">
          Live capacity monitoring for upcoming active Umrah batches
        </CardDescription>
        <CardAction>
          <Button
            variant="outline"
            size="sm"
            className="text-xs font-semibold hover:border-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            render={<Link href="/admin/inventory" />}
            nativeButton={false}
          >
            <span>All Batches</span>
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {departures.length === 0 ? (
          <Empty className="border-border py-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Boxes aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>No Active Group Batches</EmptyTitle>
              <EmptyDescription>
                No upcoming active group departure batches found.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          departures.map((batch) => {
            const safeTotalSeats = Math.max(
              0,
              Math.floor(batch.totalSeats || 0)
            )
            const safeBookedSeats = Math.max(
              0,
              Math.floor(batch.bookedSeats || 0)
            )
            const percentFilled = computeSafeOccupancyPercent(
              safeBookedSeats,
              safeTotalSeats
            )

            const indicatorToneClass =
              percentFilled >= 100
                ? "**:data-[slot=progress-indicator]:bg-status-danger"
                : percentFilled >= 75
                  ? "**:data-[slot=progress-indicator]:bg-status-warning"
                  : "**:data-[slot=progress-indicator]:bg-status-success"

            return (
              <div
                key={batch.id}
                className="flex flex-col gap-3 rounded-lg border border-border/70 bg-secondary/40 p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">
                        {batch.package.title}
                      </span>
                      <Badge
                        variant="outline"
                        className="border-border bg-card font-mono text-[11px] tabular-nums"
                      >
                        {batch.batchCode}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                      <Calendar className="size-3" aria-hidden="true" />
                      <span>
                        {batch.departureDate} to {batch.returnDate} (
                        {batch.package.durationDays}d)
                      </span>
                    </div>
                  </div>

                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[11px] font-semibold capitalize",
                      batch.status === "sold_out" || batch.status === "closed"
                        ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                        : batch.status === "filling_fast"
                          ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                          : "border-status-success-border bg-status-success-bg text-status-success"
                    )}
                  >
                    {batch.status.replace(/_/g, " ")}
                  </Badge>
                </div>

                {/* Seat Progress Bar (`totalSeats === 0` guarded against NaN% / Infinity%) */}
                <Progress
                  value={percentFilled}
                  aria-label={`Seat occupancy for ${batch.batchCode}: ${safeBookedSeats} of ${safeTotalSeats} seats`}
                  className={cn(
                    "w-full gap-1.5 **:data-[slot=progress-track]:h-2 **:data-[slot=progress-track]:bg-border",
                    indicatorToneClass
                  )}
                >
                  <ProgressLabel className="text-[11px] font-normal text-muted-foreground tabular-nums">
                    Booked: {safeBookedSeats} / {safeTotalSeats} Seats
                  </ProgressLabel>
                  <ProgressValue className="font-mono text-[11px] font-bold text-foreground tabular-nums">
                    {() => `${percentFilled}% Filled`}
                  </ProgressValue>
                </Progress>
              </div>
            )
          })
        )}
      </CardContent>
    </Card>
  )
}
