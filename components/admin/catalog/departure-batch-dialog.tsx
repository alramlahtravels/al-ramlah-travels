"use client"

import * as React from "react"
import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { toast } from "@/components/ui/toast"
import { upsertGroupDeparture } from "@/app/actions/groups"
import { Loader2, Plane, Plus } from "lucide-react"

function buildDefaultBatchCode(todayPktIso?: string): string {
  const dateStamp = (todayPktIso ?? "2026-12-01").replace(/-/g, "").slice(2, 8)
  return `BATCH-${dateStamp}-LHE`
}

function addDaysToIso(isoDate: string, days: number): string {
  const parts = isoDate.split("-").map((n) => Number.parseInt(n, 10))
  const utc = new Date(
    Date.UTC(parts[0] || 2026, (parts[1] || 1) - 1, (parts[2] || 1) + days)
  )
  return [
    String(utc.getUTCFullYear()).padStart(4, "0"),
    String(utc.getUTCMonth() + 1).padStart(2, "0"),
    String(utc.getUTCDate()).padStart(2, "0"),
  ].join("-")
}

export interface DepartureBatchData {
  id?: string
  packageId: string
  batchCode: string
  departureCityId: string
  departureDate: string
  returnDate: string
  totalSeats: number
  bookedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  sharingPriceOverridePkr?: number | null
  quintPriceOverridePkr?: number | null
  quadPriceOverridePkr?: number | null
  triplePriceOverridePkr?: number | null
  doublePriceOverridePkr?: number | null
  outboundFlightNumber?: string | null
  returnFlightNumber?: string | null
  flightScheduleSummary?: string | null
  routingNote?: string | null
  baggageAllowance?: string | null
}

interface DepartureBatchDialogProps {
  batch?: DepartureBatchData
  packageId: string
  cities: { id: string; cityName: string; airportCode: string }[]
  todayPktIso?: string
  defaultDurationDays?: number
  onSaved?: (savedBatch: DepartureBatchData) => void
  trigger?: React.ReactNode
}

function DepartureBatchFormBody({
  batch,
  packageId,
  cities,
  todayPktIso,
  defaultDurationDays = 14,
  onSuccess,
}: {
  batch?: DepartureBatchData
  packageId: string
  cities: { id: string; cityName: string; airportCode: string }[]
  todayPktIso?: string
  defaultDurationDays?: number
  onSuccess: (savedBatch: DepartureBatchData) => void
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const defaultDeparture = todayPktIso
    ? addDaysToIso(todayPktIso, 30)
    : "2026-12-15"
  const defaultReturn = addDaysToIso(
    defaultDeparture,
    Math.max(1, defaultDurationDays - 1)
  )

  const [batchCode, setBatchCode] = useState(
    () => batch?.batchCode ?? buildDefaultBatchCode(todayPktIso)
  )
  const [departureCityId, setDepartureCityId] = useState(
    batch?.departureCityId ?? (cities[0]?.id || "")
  )
  const [departureDate, setDepartureDate] = useState(
    batch?.departureDate ?? defaultDeparture
  )
  const [returnDate, setReturnDate] = useState(
    batch?.returnDate ?? defaultReturn
  )
  const [totalSeats, setTotalSeats] = useState(batch?.totalSeats ?? 45)
  const [bookedSeats, setBookedSeats] = useState(batch?.bookedSeats ?? 0)
  const [status, setStatus] = useState<
    "open" | "filling_fast" | "sold_out" | "closed"
  >(batch?.status ?? "open")

  const [sharingOverride, setSharingOverride] = useState<number | undefined>(
    batch?.sharingPriceOverridePkr ?? undefined
  )
  const [quintOverride, setQuintOverride] = useState<number | undefined>(
    batch?.quintPriceOverridePkr ?? undefined
  )
  const [quadOverride, setQuadOverride] = useState<number | undefined>(
    batch?.quadPriceOverridePkr ?? undefined
  )
  const [tripleOverride, setTripleOverride] = useState<number | undefined>(
    batch?.triplePriceOverridePkr ?? undefined
  )
  const [doubleOverride, setDoubleOverride] = useState<number | undefined>(
    batch?.doublePriceOverridePkr ?? undefined
  )

  const [outboundFlightNumber, setOutboundFlightNumber] = useState<string>(
    batch?.outboundFlightNumber ?? "SV-739"
  )
  const [returnFlightNumber, setReturnFlightNumber] = useState<string>(
    batch?.returnFlightNumber ?? "SV-738"
  )
  const [baggageAllowance, setBaggageAllowance] = useState<string>(
    batch?.baggageAllowance ?? "23-KG Outbound / 46-KG Return"
  )
  const [routingNote, setRoutingNote] = useState<string>(
    batch?.routingNote ?? "Direct Flights (LHE to JED)"
  )
  const [flightScheduleSummary, setFlightScheduleSummary] = useState<string>(
    batch?.flightScheduleSummary ??
      "SV-739 (04:15 - 08:30) / SV-738 (21:00 - 03:15)"
  )

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const res = await upsertGroupDeparture({
        id: batch?.id,
        packageId,
        batchCode,
        departureCityId,
        departureDate,
        returnDate,
        totalSeats,
        bookedSeats,
        status,
        sharingPriceOverridePkr: sharingOverride ?? undefined,
        quintPriceOverridePkr: quintOverride ?? undefined,
        quadPriceOverridePkr: quadOverride ?? undefined,
        triplePriceOverridePkr: tripleOverride ?? undefined,
        doublePriceOverridePkr: doubleOverride ?? undefined,
        outboundFlightNumber: outboundFlightNumber || undefined,
        returnFlightNumber: returnFlightNumber || undefined,
        flightScheduleSummary: flightScheduleSummary || undefined,
        routingNote: routingNote || undefined,
        baggageAllowance: baggageAllowance || undefined,
      })
      if (res.success && res.data) {
        toast.add({
          title: batch ? "Batch updated" : "Batch scheduled",
          description: batchCode,
          type: "success",
        })
        const saved = res.data
        onSuccess({
          id: saved.id,
          packageId,
          batchCode: saved.batchCode,
          departureCityId: saved.departureCityId ?? departureCityId,
          departureDate: saved.departureDate ?? departureDate,
          returnDate: saved.returnDate ?? returnDate,
          totalSeats: saved.totalSeats,
          bookedSeats: saved.bookedSeats,
          status: saved.status,
          sharingPriceOverridePkr: sharingOverride ?? null,
          quintPriceOverridePkr: quintOverride ?? null,
          quadPriceOverridePkr: quadOverride ?? null,
          triplePriceOverridePkr: tripleOverride ?? null,
          doublePriceOverridePkr: doubleOverride ?? null,
          outboundFlightNumber: saved.outboundFlightNo ?? null,
          returnFlightNumber: saved.returnFlightNo ?? null,
          flightScheduleSummary: flightScheduleSummary || null,
          routingNote: routingNote || null,
          baggageAllowance: saved.baggageLabel ?? null,
        })
        router.refresh()
      } else {
        const maybeError =
          "error" in res && typeof res.error === "string"
            ? res.error
            : "Failed to save departure batch."
        setError(maybeError)
        toast.add({ title: "Save failed", description: maybeError, type: "error" })
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to save departure batch."
      setError(msg)
      toast.add({ title: "Save failed", description: msg, type: "error" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {batch ? `Edit Batch ${batch.batchCode}` : "Schedule Departure Batch"}
        </DialogTitle>
        <DialogDescription>
          Assign gateway airport, travel dates, seat allotment, flight blocks,
          and rate overrides.
        </DialogDescription>
      </DialogHeader>

      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertDescription className="text-xs text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5 py-2">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="b-code">Batch Code</Label>
            <Input
              id="b-code"
              value={batchCode}
              onChange={(e) => setBatchCode(e.target.value.toUpperCase())}
              placeholder="e.g. NOV-26-LHE-01"
              className="font-mono"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-city">Departure Gateway</Label>
            <NativeSelect
              id="b-city"
              value={departureCityId}
              onChange={(e) => setDepartureCityId(e.target.value)}
              className="w-full [&_select]:h-9 [&_select]:bg-background"
              required
            >
              {cities.map((c) => (
                <NativeSelectOption key={c.id} value={c.id}>
                  {c.cityName} ({c.airportCode})
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="b-dep">Departure Date</Label>
            <Input
              id="b-dep"
              type="date"
              value={departureDate}
              onChange={(e) => setDepartureDate(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-ret">Return Date</Label>
            <Input
              id="b-ret"
              type="date"
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="b-total">Total Seats</Label>
            <Input
              id="b-total"
              type="number"
              min={1}
              value={totalSeats}
              onChange={(e) => setTotalSeats(Number(e.target.value))}
              className="font-mono tabular-nums"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-booked">Booked Seats</Label>
            <Input
              id="b-booked"
              type="number"
              min={0}
              value={bookedSeats}
              onChange={(e) => setBookedSeats(Number(e.target.value))}
              className="font-mono tabular-nums"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-status">Status</Label>
            <NativeSelect
              id="b-status"
              value={status}
              onChange={(e) =>
                setStatus(
                  e.target.value as
                    | "open"
                    | "filling_fast"
                    | "sold_out"
                    | "closed"
                )
              }
              className="w-full [&_select]:h-9 [&_select]:bg-background [&_select]:text-xs"
            >
              <NativeSelectOption value="open">Open</NativeSelectOption>
              <NativeSelectOption value="filling_fast">
                Filling Fast (80%+)
              </NativeSelectOption>
              <NativeSelectOption value="sold_out">
                Sold Out (100%)
              </NativeSelectOption>
              <NativeSelectOption value="closed">Closed</NativeSelectOption>
            </NativeSelect>
          </div>
        </div>

        <div className="space-y-2.5 rounded-lg bg-secondary/55 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Plane className="size-3.5 text-gold-text" aria-hidden="true" />
            <span>Flight Block &amp; Schedule</span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="space-y-1">
              <Label htmlFor="b-outbound">Outbound Flight #</Label>
              <Input
                id="b-outbound"
                value={outboundFlightNumber}
                onChange={(e) => setOutboundFlightNumber(e.target.value)}
                placeholder="e.g. SV-739"
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="b-return">Return Flight #</Label>
              <Input
                id="b-return"
                value={returnFlightNumber}
                onChange={(e) => setReturnFlightNumber(e.target.value)}
                placeholder="e.g. SV-738"
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="space-y-1">
              <Label htmlFor="b-baggage">Baggage Allowance</Label>
              <Input
                id="b-baggage"
                value={baggageAllowance}
                onChange={(e) => setBaggageAllowance(e.target.value)}
                placeholder="23-KG / 46-KG"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="b-routing">Routing Note</Label>
              <Input
                id="b-routing"
                value={routingNote}
                onChange={(e) => setRoutingNote(e.target.value)}
                placeholder="Direct Karachi to Jeddah"
                className="h-8 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1 text-xs">
            <Label htmlFor="b-schedule">Schedule Summary</Label>
            <Input
              id="b-schedule"
              value={flightScheduleSummary}
              onChange={(e) => setFlightScheduleSummary(e.target.value)}
              placeholder="SV-739 (04:15 to 08:30) / SV-738 (21:00 to 03:15)"
              className="h-8 text-xs"
            />
          </div>
        </div>

        <div className="space-y-2 rounded-lg bg-secondary/40 p-2.5">
          <div className="text-[11px] font-semibold text-muted-foreground">
            Optional Batch Price Overrides (PKR)
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <Input
              placeholder="Sharing"
              aria-label="Sharing override PKR"
              type="number"
              value={sharingOverride ?? ""}
              onChange={(e) =>
                setSharingOverride(
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              className="font-mono text-xs tabular-nums"
            />
            <Input
              placeholder="Quint"
              aria-label="Quint override PKR"
              type="number"
              value={quintOverride ?? ""}
              onChange={(e) =>
                setQuintOverride(
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              className="font-mono text-xs tabular-nums"
            />
            <Input
              placeholder="Quad"
              aria-label="Quad override PKR"
              type="number"
              value={quadOverride ?? ""}
              onChange={(e) =>
                setQuadOverride(
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              className="font-mono text-xs tabular-nums"
            />
            <Input
              placeholder="Triple"
              aria-label="Triple override PKR"
              type="number"
              value={tripleOverride ?? ""}
              onChange={(e) =>
                setTripleOverride(
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              className="font-mono text-xs tabular-nums"
            />
            <Input
              placeholder="Double"
              aria-label="Double override PKR"
              type="number"
              value={doubleOverride ?? ""}
              onChange={(e) =>
                setDoubleOverride(
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              className="font-mono text-xs tabular-nums"
            />
          </div>
        </div>

        <DialogFooter className="pt-2">
          <DialogClose render={<Button variant="outline" type="button" />}>
            Cancel
          </DialogClose>
          <Button
            type="submit"
            disabled={loading}
            className="cursor-pointer gap-2 bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {loading && (
              <Loader2
                className="size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            <span>{batch ? "Save Changes" : "Create Batch"}</span>
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

export function DepartureBatchDialog({
  batch,
  packageId,
  cities,
  todayPktIso,
  defaultDurationDays,
  onSaved,
  trigger,
}: DepartureBatchDialogProps) {
  const [open, setOpen] = useState(false)
  const [formSession, setFormSession] = useState(0)

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setFormSession((prev) => prev + 1)
    }
    setOpen(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          trigger ? (
            (trigger as React.ReactElement)
          ) : (
            <Button
              variant="outline"
              size="xs"
              className="cursor-pointer gap-1.5 border-border bg-card text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Add Batch</span>
            </Button>
          )
        }
      />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DepartureBatchFormBody
          key={`${batch?.id ?? "new"}-${packageId}-${formSession}`}
          batch={batch}
          packageId={packageId}
          cities={cities}
          todayPktIso={todayPktIso}
          defaultDurationDays={defaultDurationDays}
          onSuccess={(saved) => {
            setOpen(false)
            onSaved?.(saved)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
