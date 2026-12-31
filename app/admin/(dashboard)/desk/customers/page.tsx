import Link from "next/link"
import { asc, desc, eq, isNull, sql } from "drizzle-orm"

import {
  CustomersCrmClient,
  type CustomerCrmRow,
  type DepartureGatewayOption,
} from "@/components/admin/desk/customers-crm-client"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { db } from "@/db"
import { departureCities } from "@/db/schema/catalog"
import { customers } from "@/db/schema/crm-quotes"
import { parseStringArrayJsonb } from "@/db/schema/jsonb-parsers"
import { requireAdminPageSession } from "@/lib/auth-guard"
import { scrubAdminTextForStaff } from "@/lib/domain/v2-admin-ops"

export const metadata = {
  title: "Customers CRM | Al Ramlah Travels Admin",
}

export default async function AdminCustomersCrmPage() {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  const isSuperAdmin = session.user.role === "super_admin"

  const [customerRows, gatewayRows] = await Promise.all([
    db
      .select({
        customer: customers,
        quoteCount: sql<number>`(SELECT count(*)::int FROM customer_quotes cq WHERE cq.customer_id = ${customers.id})`,
        bookingCount: sql<number>`(SELECT count(*)::int FROM applications a WHERE a.customer_id = ${customers.id})`,
      })
      .from(customers)
      .where(isNull(customers.mergedIntoCustomerId))
      .orderBy(desc(customers.updatedAt))
      .limit(200)
      .catch((err) => {
        console.error("[customers-page] Failed loading customers:", err)
        return []
      }),
    db
      .select({
        id: departureCities.id,
        cityName: departureCities.cityName,
        airportCode: departureCities.airportCode,
      })
      .from(departureCities)
      .where(eq(departureCities.isActive, true))
      .orderBy(asc(departureCities.sortOrder), asc(departureCities.cityName))
      .catch((err) => {
        console.error("[customers-page] Failed loading departure cities:", err)
        return []
      }),
  ])

  const initialCustomers: CustomerCrmRow[] = customerRows.map((row) => ({
    id: row.customer.id,
    customerCode: row.customer.customerCode,
    fullName: row.customer.fullName,
    phoneE164: row.customer.phoneE164,
    whatsappE164: row.customer.whatsappE164,
    secondaryPhonesJson: parseStringArrayJsonb(row.customer.secondaryPhonesJson),
    email: row.customer.email,
    city: row.customer.city,
    country: row.customer.country,
    customerType: row.customer.customerType,
    preferredGatewayId: row.customer.preferredGatewayId,
    assignedStaffId: row.customer.assignedStaffId,
    notes:
      row.customer.notes && !isSuperAdmin
        ? scrubAdminTextForStaff(row.customer.notes)
        : row.customer.notes,
    utmSource: row.customer.utmSource,
    utmCampaign: row.customer.utmCampaign,
    quoteCount: Number(row.quoteCount ?? 0),
    bookingCount: Number(row.bookingCount ?? 0),
    createdAtIso: row.customer.createdAt.toISOString(),
    updatedAtIso: row.customer.updatedAt.toISOString(),
  }))

  const departureGateways: DepartureGatewayOption[] = gatewayRows

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/admin" />}>
              Admin
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/admin/desk" />}>
              Bookings &amp; Inquiries Desk
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Customers CRM</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <CustomersCrmClient
        initialCustomers={initialCustomers}
        departureCities={departureGateways}
        isSuperAdmin={isSuperAdmin}
      />
    </div>
  )
}
