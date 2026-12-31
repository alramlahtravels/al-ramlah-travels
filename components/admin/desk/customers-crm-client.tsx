"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  GitMerge,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Users,
} from "lucide-react"

import {
  createCustomerAction,
  mergeCustomersAction,
  updateCustomerAction,
} from "@/app/actions/customers"
import { useClientSafeMode } from "@/components/admin/shell/client-safe-mode-context"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import type { CustomerType } from "@/db/schema/shared-enums"
import { toWaMeUrl } from "@/lib/phone"

export interface CustomerCrmRow {
  readonly id: string
  readonly customerCode: string
  readonly fullName: string
  readonly phoneE164: string
  readonly whatsappE164: string | null
  readonly secondaryPhonesJson: readonly string[]
  readonly email: string | null
  readonly city: string | null
  readonly country: string
  readonly customerType: CustomerType
  readonly preferredGatewayId: string | null
  readonly assignedStaffId: string | null
  readonly notes: string | null
  readonly utmSource: string | null
  readonly utmCampaign: string | null
  readonly quoteCount: number
  readonly bookingCount: number
  readonly createdAtIso: string
  readonly updatedAtIso: string
}

export interface DepartureGatewayOption {
  readonly id: string
  readonly cityName: string
  readonly airportCode: string
}

export interface CustomersCrmClientProps {
  readonly initialCustomers: readonly CustomerCrmRow[]
  readonly departureCities: readonly DepartureGatewayOption[]
  readonly isSuperAdmin: boolean
}

const CUSTOMER_TYPE_LABELS: Readonly<Record<CustomerType, string>> = {
  individual: "Individual",
  family: "Family",
  corporate: "Corporate",
  sub_agent: "Sub-Agent",
}

const CUSTOMER_TYPE_BADGE_CLASSES: Readonly<Record<CustomerType, string>> = {
  individual: "border-border bg-secondary text-foreground",
  family: "border-status-info-border bg-status-info-bg text-status-info",
  corporate: "border-gold-border bg-accent text-accent-foreground",
  sub_agent:
    "border-status-success-border bg-status-success-bg text-status-success",
}

function getFieldErrorMessages(
  fieldErrors: Readonly<Record<string, string[]>> | undefined,
  key: string
): Array<{ message: string }> {
  const list = fieldErrors?.[key]
  if (!list || list.length === 0) return []
  return list.map((message) => ({ message }))
}

function CustomerFormBody({
  customer,
  departureCities,
  onSaved,
}: {
  readonly customer: CustomerCrmRow | null
  readonly departureCities: readonly DepartureGatewayOption[]
  readonly onSaved: (saved: CustomerCrmRow, isNew: boolean) => void
}) {
  const [fullName, setFullName] = React.useState(customer?.fullName ?? "")
  const [phone, setPhone] = React.useState(customer?.phoneE164 ?? "")
  const [whatsapp, setWhatsapp] = React.useState(customer?.whatsappE164 ?? "")
  const [secondaryPhonesText, setSecondaryPhonesText] = React.useState(
    (customer?.secondaryPhonesJson ?? []).join(", ")
  )
  const [email, setEmail] = React.useState(customer?.email ?? "")
  const [city, setCity] = React.useState(customer?.city ?? "")
  const [country, setCountry] = React.useState(customer?.country ?? "Pakistan")
  const [customerType, setCustomerType] = React.useState<CustomerType>(
    customer?.customerType ?? "individual"
  )
  const [preferredGatewayId, setPreferredGatewayId] = React.useState<string>(
    customer?.preferredGatewayId ?? "none"
  )
  const [notes, setNotes] = React.useState(customer?.notes ?? "")
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = React.useState<
    Readonly<Record<string, string[]>> | undefined
  >(undefined)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors(undefined)
    setIsSubmitting(true)

    const secondaryPhones = secondaryPhonesText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0)

    const payload = {
      ...(customer ? { customerId: customer.id } : {}),
      fullName: fullName.trim(),
      phone: phone.trim(),
      whatsapp: whatsapp.trim() ? whatsapp.trim() : null,
      secondaryPhones,
      email: email.trim(),
      city: city.trim() ? city.trim() : null,
      country: country.trim() || "Pakistan",
      customerType,
      preferredGatewayId:
        preferredGatewayId !== "none" ? preferredGatewayId : null,
      notes: notes.trim() ? notes.trim() : null,
    }

    try {
      const res = customer
        ? await updateCustomerAction(payload)
        : await createCustomerAction(payload)

      if (!res.ok) {
        setError(res.error)
        setFieldErrors(res.fieldErrors)
        return
      }

      onSaved(
        {
          ...res.data,
          utmSource: customer?.utmSource ?? res.data.utmSource,
          utmCampaign: customer?.utmCampaign ?? res.data.utmCampaign,
          quoteCount: customer?.quoteCount ?? res.data.quoteCount,
          bookingCount: customer?.bookingCount ?? res.data.bookingCount,
        },
        !customer
      )
    } catch {
      setError("Unable to save customer right now. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>Save failed</AlertTitle>
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field data-invalid={Boolean(fieldErrors?.fullName)}>
            <FieldLabel htmlFor="crm-full-name">Full Name</FieldLabel>
            <Input
              id="crm-full-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Muhammad Usman Tariq"
              aria-invalid={Boolean(fieldErrors?.fullName)}
            />
            <FieldError errors={getFieldErrorMessages(fieldErrors, "fullName")} />
          </Field>

          <Field>
            <FieldLabel htmlFor="crm-customer-type">Customer Type</FieldLabel>
            <Select
              value={customerType}
              onValueChange={(value) => {
                if (
                  value === "individual" ||
                  value === "family" ||
                  value === "corporate" ||
                  value === "sub_agent"
                ) {
                  setCustomerType(value)
                }
              }}
            >
              <SelectTrigger id="crm-customer-type" className="w-full">
                <SelectValue>{CUSTOMER_TYPE_LABELS[customerType]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="individual">Individual</SelectItem>
                  <SelectItem value="family">Family</SelectItem>
                  <SelectItem value="corporate">Corporate</SelectItem>
                  <SelectItem value="sub_agent">Sub-Agent</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field data-invalid={Boolean(fieldErrors?.phone)}>
            <FieldLabel htmlFor="crm-phone">Primary Phone (E.164)</FieldLabel>
            <Input
              id="crm-phone"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0300-1234567 or +923001234567"
              className="font-mono tabular-nums"
              aria-invalid={Boolean(fieldErrors?.phone)}
            />
            <FieldDescription>
              Normalized automatically to canonical E.164.
            </FieldDescription>
            <FieldError errors={getFieldErrorMessages(fieldErrors, "phone")} />
          </Field>

          <Field data-invalid={Boolean(fieldErrors?.whatsapp)}>
            <FieldLabel htmlFor="crm-whatsapp">
              WhatsApp Number (optional)
            </FieldLabel>
            <Input
              id="crm-whatsapp"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="Leave blank to mirror primary"
              className="font-mono tabular-nums"
              aria-invalid={Boolean(fieldErrors?.whatsapp)}
            />
            <FieldError errors={getFieldErrorMessages(fieldErrors, "whatsapp")} />
          </Field>
        </div>

        <Field>
          <FieldLabel htmlFor="crm-secondary-phones">
            Secondary SIM Numbers (optional)
          </FieldLabel>
          <Input
            id="crm-secondary-phones"
            value={secondaryPhonesText}
            onChange={(e) => setSecondaryPhonesText(e.target.value)}
            placeholder="Comma-separated, e.g. +923211234567, 0333-7654321"
            className="font-mono tabular-nums"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field data-invalid={Boolean(fieldErrors?.email)}>
            <FieldLabel htmlFor="crm-email">Email (optional)</FieldLabel>
            <Input
              id="crm-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              aria-invalid={Boolean(fieldErrors?.email)}
            />
            <FieldError errors={getFieldErrorMessages(fieldErrors, "email")} />
          </Field>

          <Field>
            <FieldLabel htmlFor="crm-city">City</FieldLabel>
            <Input
              id="crm-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Lahore"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="crm-country">Country</FieldLabel>
            <Input
              id="crm-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Pakistan"
            />
          </Field>
        </div>

        <Field>
          <FieldLabel htmlFor="crm-gateway">Preferred Departure Gateway</FieldLabel>
          <Select
            value={preferredGatewayId}
            onValueChange={(value) => setPreferredGatewayId(value ?? "none")}
          >
            <SelectTrigger id="crm-gateway" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="none">No preference</SelectItem>
                {departureCities.map((gateway) => (
                  <SelectItem key={gateway.id} value={gateway.id}>
                    {gateway.cityName} ({gateway.airportCode})
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="crm-notes">Profile Notes</FieldLabel>
          <Textarea
            id="crm-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Preferred travel window, wheelchair assistance, room notes…"
          />
        </Field>
      </FieldGroup>

      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" disabled={isSubmitting} />
          }
        >
          Cancel
        </DialogClose>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting && <Spinner data-icon="inline-start" />}
          {customer ? "Save Changes" : "Create Customer"}
        </Button>
      </DialogFooter>
    </form>
  )
}

function MergeCustomersBody({
  customers,
  initialSourceId,
  onMerged,
}: {
  readonly customers: readonly CustomerCrmRow[]
  readonly initialSourceId: string
  readonly onMerged: (summary: {
    readonly sourceCustomerId: string
    readonly targetCustomerId: string
    readonly mergedSecondaryPhones: readonly string[]
    readonly repointedApplications: number
    readonly repointedQuotes: number
    readonly repointedDocuments: number
    readonly repointedMessages: number
  }) => void
}) {
  const [sourceId, setSourceId] = React.useState(initialSourceId)
  const [targetId, setTargetId] = React.useState("")
  const [isMerging, setIsMerging] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const sourceCustomer = customers.find((c) => c.id === sourceId) ?? null
  const targetCustomer = customers.find((c) => c.id === targetId) ?? null
  const targetCandidates = customers.filter((c) => c.id !== sourceId)

  const handleMerge = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!sourceId || !targetId) {
      setError("Select both a duplicate source customer and a master target customer.")
      return
    }
    if (sourceId === targetId) {
      setError("Source and target customer records must be different.")
      return
    }

    setIsMerging(true)
    try {
      const res = await mergeCustomersAction({
        sourceCustomerId: sourceId,
        targetCustomerId: targetId,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      onMerged(res.data)
    } catch {
      setError("Unable to merge customer profiles right now. Please try again.")
    } finally {
      setIsMerging(false)
    }
  }

  return (
    <form onSubmit={handleMerge} className="flex flex-col gap-4">
      <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
        <AlertTriangle aria-hidden="true" />
        <AlertTitle>Atomic Multi-SIM Merge</AlertTitle>
        <AlertDescription className="text-status-warning">
          All bookings, quotes, generated documents, contact messages, and
          secondary SIM numbers from the duplicate source profile will move
          atomically into the master target profile. The source record will be
          archived and cannot be unmerged automatically.
        </AlertDescription>
      </Alert>

      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>Merge failed</AlertTitle>
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="merge-source-customer">
            Duplicate Source Customer (will be archived)
          </FieldLabel>
          <Select
            value={sourceId}
            onValueChange={(value) => {
              const next = value ?? ""
              setSourceId(next)
              if (next === targetId) setTargetId("")
            }}
          >
            <SelectTrigger id="merge-source-customer" className="w-full">
              <SelectValue placeholder="Select duplicate customer…" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {customers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.fullName} ({c.phoneE164})
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="merge-target-customer">
            Master Target Customer (kept active)
          </FieldLabel>
          <Select
            value={targetId}
            onValueChange={(value) => setTargetId(value ?? "")}
          >
            <SelectTrigger id="merge-target-customer" className="w-full">
              <SelectValue placeholder="Select master customer…" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {targetCandidates.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.fullName} ({c.phoneE164})
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      </FieldGroup>

      {sourceCustomer && targetCustomer && (
        <div className="rounded-lg border border-border bg-secondary/50 px-3.5 py-2.5 text-xs text-foreground">
          Merging{" "}
          <span className="font-mono font-semibold tabular-nums">
            {sourceCustomer.customerCode}
          </span>{" "}
          ({sourceCustomer.bookingCount} bookings, {sourceCustomer.quoteCount}{" "}
          quotes) into{" "}
          <span className="font-mono font-semibold tabular-nums">
            {targetCustomer.customerCode}
          </span>
          . Phone{" "}
          <span className="font-mono tabular-nums">
            {sourceCustomer.phoneE164}
          </span>{" "}
          will be preserved as a secondary SIM on the target profile.
        </div>
      )}

      <DialogFooter>
        <DialogClose
          render={<Button type="button" variant="outline" disabled={isMerging} />}
        >
          Cancel
        </DialogClose>
        <Button
          type="submit"
          variant="destructive"
          disabled={isMerging || !sourceId || !targetId || sourceId === targetId}
        >
          {isMerging ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <GitMerge data-icon="inline-start" aria-hidden="true" />
          )}
          Merge Into Master
        </Button>
      </DialogFooter>
    </form>
  )
}

export function CustomersCrmClient({
  initialCustomers,
  departureCities,
  isSuperAdmin,
}: CustomersCrmClientProps) {
  const router = useRouter()
  const { clientSafeMode } = useClientSafeMode()

  const [customers, setCustomers] =
    React.useState<readonly CustomerCrmRow[]>(initialCustomers)
  const [searchQuery, setSearchQuery] = React.useState("")
  const [typeFilter, setTypeFilter] = React.useState<"all" | CustomerType>("all")
  const [bannerMessage, setBannerMessage] = React.useState<string | null>(null)

  // Unkeyed Dialog states with keyed inner body session counters
  const [formOpen, setFormOpen] = React.useState(false)
  const [editingCustomer, setEditingCustomer] =
    React.useState<CustomerCrmRow | null>(null)
  const [formSession, setFormSession] = React.useState(0)

  const [mergeOpen, setMergeOpen] = React.useState(false)
  const [mergeSourceId, setMergeSourceId] = React.useState("")
  const [mergeSession, setMergeSession] = React.useState(0)

  const filteredCustomers = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return customers.filter((customer) => {
      if (typeFilter !== "all" && customer.customerType !== typeFilter) {
        return false
      }
      if (!q) return true
      const haystack = [
        customer.fullName,
        customer.customerCode,
        customer.phoneE164,
        customer.whatsappE164 ?? "",
        customer.email ?? "",
        customer.city ?? "",
        ...customer.secondaryPhonesJson,
      ]
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [customers, searchQuery, typeFilter])

  const openCreateDialog = () => {
    setEditingCustomer(null)
    setFormSession((prev) => prev + 1)
    setFormOpen(true)
  }

  const openEditDialog = (customer: CustomerCrmRow) => {
    setEditingCustomer(customer)
    setFormSession((prev) => prev + 1)
    setFormOpen(true)
  }

  const openMergeDialog = (sourceId: string) => {
    setMergeSourceId(sourceId)
    setMergeSession((prev) => prev + 1)
    setMergeOpen(true)
  }

  const handleSaved = (saved: CustomerCrmRow, isNew: boolean) => {
    setCustomers((prev) => {
      if (isNew) return [saved, ...prev]
      return prev.map((row) => (row.id === saved.id ? saved : row))
    })
    setFormOpen(false)
    setBannerMessage(
      isNew
        ? `Created customer ${saved.fullName} (${saved.customerCode}).`
        : `Updated customer ${saved.fullName} (${saved.customerCode}).`
    )
    router.refresh()
  }

  const handleMerged = (summary: {
    readonly sourceCustomerId: string
    readonly targetCustomerId: string
    readonly mergedSecondaryPhones: readonly string[]
    readonly repointedApplications: number
    readonly repointedQuotes: number
    readonly repointedDocuments: number
    readonly repointedMessages: number
  }) => {
    setCustomers((prev) => {
      const source = prev.find((c) => c.id === summary.sourceCustomerId)
      return prev
        .filter((c) => c.id !== summary.sourceCustomerId)
        .map((c) =>
          c.id === summary.targetCustomerId
            ? {
                ...c,
                secondaryPhonesJson: summary.mergedSecondaryPhones,
                bookingCount: c.bookingCount + (source?.bookingCount ?? 0),
                quoteCount: c.quoteCount + (source?.quoteCount ?? 0),
              }
            : c
        )
    })
    setMergeOpen(false)
    setBannerMessage(
      `Merged duplicate customer: moved ${summary.repointedApplications} bookings, ${summary.repointedQuotes} quotes, ${summary.repointedDocuments} documents, and ${summary.repointedMessages} messages.`
    )
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Customers CRM
          </h1>
          <p className="text-sm text-muted-foreground">
            Unified pilgrim and sub-agent profiles with multi-SIM numbers,
            first-touch attribution, and direct quoting shortcuts.
          </p>
        </div>

        <Button
          type="button"
          onClick={openCreateDialog}
          className="whitespace-nowrap"
        >
          <Plus data-icon="inline-start" aria-hidden="true" />
          New Customer
        </Button>
      </div>

      {bannerMessage && (
        <Alert className="border-status-success-border bg-status-success-bg text-status-success">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription className="flex items-center justify-between gap-3 text-status-success">
            <span>{bannerMessage}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setBannerMessage(null)}
              className="whitespace-nowrap text-status-success"
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Filter Bar */}
      <Card className="border border-border bg-card shadow-none">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-md">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, phone, secondary SIM, code, email, or city…"
                aria-label="Search customers"
                className="pl-8"
              />
            </div>

            <Select
              value={typeFilter}
              onValueChange={(value) => {
                if (
                  value === "all" ||
                  value === "individual" ||
                  value === "family" ||
                  value === "corporate" ||
                  value === "sub_agent"
                ) {
                  setTypeFilter(value)
                }
              }}
            >
              <SelectTrigger
                aria-label="Filter by customer type"
                className="w-full sm:w-44"
              >
                <SelectValue>
                  {typeFilter === "all"
                    ? "All customer types"
                    : CUSTOMER_TYPE_LABELS[typeFilter]}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All customer types</SelectItem>
                  <SelectItem value="individual">Individual</SelectItem>
                  <SelectItem value="family">Family</SelectItem>
                  <SelectItem value="corporate">Corporate</SelectItem>
                  <SelectItem value="sub_agent">Sub-Agent</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <p className="text-xs text-muted-foreground">
            Showing{" "}
            <span className="font-mono font-semibold tabular-nums text-foreground">
              {filteredCustomers.length}
            </span>{" "}
            of{" "}
            <span className="font-mono tabular-nums">{customers.length}</span>{" "}
            customers
            {isSuperAdmin && clientSafeMode ? " (Client-Safe Mode active)" : ""}
          </p>
        </CardContent>
      </Card>

      {/* Customer Directory Table */}
      <Card className="border border-border bg-card shadow-none">
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="font-heading text-sm font-semibold text-foreground">
            Active Customer Directory
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Normalized E.164 phone records with linked quotes and bookings.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {filteredCustomers.length === 0 ? (
            <div className="py-12">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Users aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No matching customers found</EmptyTitle>
                  <EmptyDescription>
                    Adjust your search filters or create a new customer profile
                    to start building multi-option quotes.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                      Code
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Customer
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Phones &amp; SIMs
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Type
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Attribution
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Quotes
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Bookings
                    </TableHead>
                    <TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCustomers.map((customer) => {
                    const waHref = toWaMeUrl(
                      customer.whatsappE164 ?? customer.phoneE164,
                      `Assalam-o-Alaikum ${customer.fullName}, reaching out from Al Ramlah Travels.`
                    )
                    return (
                      <TableRow key={customer.id}>
                        <TableCell className="px-4 font-mono text-xs font-medium whitespace-nowrap tabular-nums text-foreground">
                          {customer.customerCode}
                        </TableCell>
                        <TableCell className="max-w-56">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate text-sm font-medium text-foreground">
                              {customer.fullName}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">
                              {[customer.city, customer.email]
                                .filter(Boolean)
                                .join(" · ") || customer.country}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <span className="font-mono text-xs font-medium whitespace-nowrap tabular-nums text-foreground">
                              {customer.phoneE164}
                            </span>
                            {customer.secondaryPhonesJson.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {customer.secondaryPhonesJson.map((sec) => (
                                  <Badge
                                    key={sec}
                                    variant="outline"
                                    className="font-mono text-xs whitespace-nowrap tabular-nums text-muted-foreground"
                                  >
                                    {sec}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={`whitespace-nowrap ${CUSTOMER_TYPE_BADGE_CLASSES[customer.customerType]}`}
                          >
                            {CUSTOMER_TYPE_LABELS[customer.customerType]}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {customer.utmSource || customer.utmCampaign ? (
                            <Badge
                              variant="outline"
                              className="max-w-44 truncate text-xs text-muted-foreground"
                              title={[customer.utmSource, customer.utmCampaign]
                                .filter(Boolean)
                                .join(" / ")}
                            >
                              {[customer.utmSource, customer.utmCampaign]
                                .filter(Boolean)
                                .join(" / ")}
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              -
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums text-foreground">
                          {customer.quoteCount}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums text-foreground">
                          {customer.bookingCount}
                        </TableCell>
                        <TableCell className="px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {waHref && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="whitespace-nowrap"
                                render={
                                  <a
                                    href={waHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Message ${customer.fullName} on WhatsApp`}
                                  />
                                }
                              >
                                <MessageCircle
                                  data-icon="inline-start"
                                  aria-hidden="true"
                                />
                                WhatsApp
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditDialog(customer)}
                              className="whitespace-nowrap"
                            >
                              <Pencil
                                data-icon="inline-start"
                                aria-hidden="true"
                              />
                              Edit
                            </Button>
                            <Button
                              variant="default"
                              size="sm"
                              className="whitespace-nowrap"
                              render={
                                <Link
                                  href={`/admin/desk/quotes?customerId=${encodeURIComponent(customer.id)}`}
                                />
                              }
                            >
                              <FileSpreadsheet
                                data-icon="inline-start"
                                aria-hidden="true"
                              />
                              Build Quote
                            </Button>
                            {isSuperAdmin && customers.length > 1 && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => openMergeDialog(customer.id)}
                                className="whitespace-nowrap text-muted-foreground hover:text-destructive"
                              >
                                <GitMerge
                                  data-icon="inline-start"
                                  aria-hidden="true"
                                />
                                Merge
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Unkeyed Create / Edit Customer Dialog with Keyed Inner Form Body */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-base font-semibold text-foreground">
              {editingCustomer ? "Edit Customer Profile" : "New Customer Profile"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {editingCustomer
                ? `Update details and secondary SIM numbers for ${editingCustomer.customerCode}.`
                : "Create a unified customer profile normalized to canonical E.164."}
            </DialogDescription>
          </DialogHeader>

          <CustomerFormBody
            key={`${editingCustomer?.id ?? "new"}-${formSession}`}
            customer={editingCustomer}
            departureCities={departureCities}
            onSaved={handleSaved}
          />
        </DialogContent>
      </Dialog>

      {/* Super-Admin Duplicate Customer Merge Dialog */}
      {isSuperAdmin && (
        <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="font-heading text-base font-semibold text-foreground">
                Merge Duplicate Customer
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Combine two multi-SIM profiles atomically into a single master
                customer record.
              </DialogDescription>
            </DialogHeader>

            <MergeCustomersBody
              key={`${mergeSourceId}-${mergeSession}`}
              customers={customers}
              initialSourceId={mergeSourceId}
              onMerged={handleMerged}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
