"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  Bell,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  FileText,
  Inbox,
  LogOut,
  Plus,
  Search,
  Settings,
  ShieldCheck,
} from "lucide-react"

import { useClientSafeMode } from "@/components/admin/shell/client-safe-mode-context"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Kbd } from "@/components/ui/kbd"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import {
  DEFAULT_SLA_OVERDUE_HOURS,
  useAdminSlaOverdueHours,
} from "@/components/layout/status-badge"
import { authClient } from "@/lib/auth-client"
import { cn } from "@/lib/utils"

const LazyCommandPalette = dynamic(
  () =>
    import("@/components/layout/command-palette").then(
      (mod) => mod.CommandPalette
    ),
  { ssr: false }
)

interface RouteBreadcrumbMeta {
  title: string
  category: string
  categoryHref?: string
}

const ROUTE_TITLES: Record<string, RouteBreadcrumbMeta> = {
  "/admin": { title: "Executive Dashboard", category: "Command Overview" },
  "/admin/desk": {
    title: "Pilgrim Inbox & Quote Desk",
    category: "Daily Operational Hubs",
  },
  "/admin/desk/customers": {
    title: "Customers CRM",
    category: "Bookings & Inquiries",
    categoryHref: "/admin/desk",
  },
  "/admin/desk/quotes": {
    title: "Multi-Option Quotes",
    category: "Bookings & Inquiries",
    categoryHref: "/admin/desk",
  },
  "/admin/desk/live-gds": {
    title: "Live GDS Desk",
    category: "Bookings & Inquiries",
    categoryHref: "/admin/desk",
  },
  "/admin/desk/payables": {
    title: "Supplier Payables",
    category: "Bookings & Inquiries",
    categoryHref: "/admin/desk",
  },
  "/admin/inventory": {
    title: "Inventory & D-10 Rates",
    category: "Inventory & Administration",
  },
  "/admin/inventory/studio": {
    title: "Poster & PDF Studio",
    category: "Inventory & Rates",
    categoryHref: "/admin/inventory",
  },
  "/admin/sync": {
    title: "12-Daemon Sync Control Plane",
    category: "Inventory & Administration",
  },
  "/admin/catalog": {
    title: "Catalog & Suppliers",
    category: "Inventory & Administration",
  },
  "/admin/settings": {
    title: "Connections & Settings",
    category: "Inventory & Administration",
  },
  "/admin/applications": {
    title: "Applications & Quotes",
    category: "Bookings & Inquiries",
    categoryHref: "/admin/desk",
  },
  "/admin/messages": {
    title: "Contact Inbox",
    category: "Bookings & Inquiries",
    categoryHref: "/admin/desk",
  },
  "/admin/groups": {
    title: "Group Packages",
    category: "Inventory & Rates",
    categoryHref: "/admin/inventory",
  },
  "/admin/visa": {
    title: "Visa Pricing",
    category: "Inventory & Rates",
    categoryHref: "/admin/inventory?tab=rates",
  },
  "/admin/hotels": {
    title: "Hotels Catalog",
    category: "Catalog & Suppliers",
    categoryHref: "/admin/catalog",
  },
  "/admin/transport": {
    title: "Transport & Vehicles",
    category: "Inventory & Rates",
    categoryHref: "/admin/inventory?tab=rates",
  },
  "/admin/ziyarat": {
    title: "Ziyarat Places",
    category: "Catalog & Suppliers",
    categoryHref: "/admin/catalog",
  },
  "/admin/flights": {
    title: "Airlines & Cities",
    category: "Catalog & Suppliers",
    categoryHref: "/admin/catalog",
  },
  "/admin/content": {
    title: "Website Content CMS",
    category: "Catalog & Suppliers",
    categoryHref: "/admin/catalog",
  },
  "/admin/users": {
    title: "Staff & Roles",
    category: "Settings & Access",
    categoryHref: "/admin/settings",
  },
}

export interface AdminTopbarUser {
  name?: string | null
  email?: string | null
  role?: string | null
}

export interface AdminTopbarProps {
  user?: AdminTopbarUser
  pendingQuoteCount?: number
  overdueCount?: number
  unreadMessagesCount?: number
  slaOverdueHours?: number
}

export function AdminTopbar({
  user,
  pendingQuoteCount = 0,
  overdueCount = 0,
  unreadMessagesCount = 0,
  slaOverdueHours,
}: AdminTopbarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const contextSlaHours = useAdminSlaOverdueHours()

  const effectiveSlaHours =
    typeof slaOverdueHours === "number" &&
    Number.isFinite(slaOverdueHours) &&
    slaOverdueHours > 0
      ? slaOverdueHours
      : typeof contextSlaHours === "number" &&
          Number.isFinite(contextSlaHours) &&
          contextSlaHours > 0
        ? contextSlaHours
        : DEFAULT_SLA_OVERDUE_HOURS

  const activeMeta = React.useMemo<RouteBreadcrumbMeta>(() => {
    if (!pathname) return { title: "Dashboard", category: "Overview" }
    if (ROUTE_TITLES[pathname]) return ROUTE_TITLES[pathname]
    if (/^\/admin\/applications\/[^/]+/.test(pathname)) {
      return {
        title: "Pilgrim Dossier",
        category: "Bookings & Inquiries",
        categoryHref: "/admin/desk",
      }
    }
    const sortedRoutes = Object.entries(ROUTE_TITLES)
      .filter(([key]) => key !== "/admin")
      .sort((a, b) => b[0].length - a[0].length)
    for (const [key, val] of sortedRoutes) {
      if (pathname.startsWith(key)) {
        return val
      }
    }
    return { title: "Executive Operations", category: "Al Ramlah Travels" }
  }, [pathname])

  const initials = React.useMemo(() => {
    if (!user?.name) return "AR"
    const parts = user.name.trim().split(/\s+/)
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }, [user])

  const displayName = user?.name || "Admin User"
  const displayEmail = user?.email || "admin@alramlahtravels.com"
  const isSuperAdmin = user?.role === "super_admin"
  const formattedRole = isSuperAdmin ? "Super Admin" : "Quoting Staff"
  const { clientSafeMode, toggleClientSafeMode } = useClientSafeMode()

  const handleSignOut = async () => {
    try {
      await authClient.signOut()
    } catch (err) {
      console.error("Sign out error:", err)
    }
    router.push("/admin/login")
  }

  const [commandPaletteOpen, setCommandPaletteOpen] = React.useState(false)
  const [hasLoadedPalette, setHasLoadedPalette] = React.useState(false)

  const handleOpenCommandPalette = React.useCallback(() => {
    if (hasLoadedPalette) {
      setCommandPaletteOpen(true)
      window.dispatchEvent(new CustomEvent("open-command-palette"))
      return
    }
    setHasLoadedPalette(true)
    setCommandPaletteOpen(true)
  }, [hasLoadedPalette])

  React.useEffect(() => {
    const handleCustomOpen = () => {
      setHasLoadedPalette(true)
      setCommandPaletteOpen(true)
    }

    window.addEventListener("open-command-palette", handleCustomOpen)
    window.addEventListener("open-post-lookup", handleCustomOpen)

    if (hasLoadedPalette) {
      return () => {
        window.removeEventListener("open-command-palette", handleCustomOpen)
        window.removeEventListener("open-post-lookup", handleCustomOpen)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.key === "k" || event.key === "K") &&
        (event.metaKey || event.ctrlKey)
      ) {
        event.preventDefault()
        setHasLoadedPalette(true)
        setCommandPaletteOpen(true)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("open-command-palette", handleCustomOpen)
      window.removeEventListener("open-post-lookup", handleCustomOpen)
    }
  }, [hasLoadedPalette])

  return (
    <header className="sticky top-0 z-30 flex h-(--header-height) w-full min-w-0 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-4 md:rounded-t-xl lg:px-6 print:hidden">
      {/* Deferred Global Cmd+K Command Palette (lazy chunk loaded on demand) */}
      {hasLoadedPalette && (
        <LazyCommandPalette
          open={commandPaletteOpen}
          onOpenChange={setCommandPaletteOpen}
          userRole={user?.role}
        />
      )}

      {/* Left: Sidebar Trigger & Dynamic Breadcrumb */}
      <div className="flex min-w-0 items-center gap-2">
        <SidebarTrigger className="-ml-1" />
        <Separator
          orientation="vertical"
          className="mx-1 data-vertical:h-4 data-vertical:self-auto"
        />

        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap">
            <BreadcrumbItem className="hidden md:inline-flex">
              <BreadcrumbLink
                render={<Link href={activeMeta.categoryHref ?? "/admin"} />}
                className="text-xs font-medium text-muted-foreground"
              >
                {activeMeta.category}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator className="hidden md:inline-flex" />
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate font-sans text-sm font-semibold text-foreground">
                {activeMeta.title}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      {/* Right: Global Cmd+K Search, Quick Actions, SLA Status, Notifications, User Profile */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleOpenCommandPalette}
          title="Search Post Ref codes, PKR prices, hotels, or jump to operational hubs (⌘K or Ctrl+K)"
          className="cursor-pointer gap-2 border-gold-border/60 bg-background/80 hover:border-gold focus-visible:outline-gold focus-visible:ring-2 focus-visible:ring-gold/40"
        >
          <Search
            data-icon="inline-start"
            className="text-gold-text"
            aria-hidden="true"
          />
          <span>Search</span>
          <span className="hidden sm:inline">Ref / Price</span>
          <Kbd className="hidden border border-gold-border/40 bg-accent/60 font-mono text-[10px] font-bold text-gold-foreground sm:inline-flex">
            ⌘K
          </Kbd>
        </Button>

        {isSuperAdmin && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={clientSafeMode}
            onClick={toggleClientSafeMode}
            title={
              clientSafeMode
                ? "Client-Safe Mode is ON: wholesale net costs, margins, and supplier identities are hidden for walk-in families."
                : "Enable Client-Safe Mode to hide wholesale net costs, margins, and supplier identities while sharing your screen."
            }
            className={cn(
              "cursor-pointer gap-1.5 whitespace-nowrap focus-visible:outline-gold focus-visible:ring-2 focus-visible:ring-gold/40",
              clientSafeMode
                ? "border-status-warning-border bg-status-warning-bg font-semibold text-status-warning hover:bg-status-warning-bg/80"
                : "border-border bg-background text-foreground hover:bg-muted"
            )}
          >
            {clientSafeMode ? (
              <EyeOff data-icon="inline-start" aria-hidden="true" />
            ) : (
              <Eye data-icon="inline-start" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">
              {clientSafeMode ? "Client-Safe ON" : "Client-Safe Mode"}
            </span>
            <span className="lg:hidden">
              {clientSafeMode ? "Safe ON" : "Safe"}
            </span>
          </Button>
        )}

        {isSuperAdmin && (
          <Button
            variant="outline"
            size="sm"
            className="hidden xl:inline-flex"
            render={<Link href="/admin/inventory" />}
            nativeButton={false}
          >
            <Plus data-icon="inline-start" aria-hidden="true" />
            <span>Inventory &amp; Rates</span>
          </Button>
        )}

        {/* Dynamic SLA Overdue Notification Pill */}
        {overdueCount > 0 ? (
          <Badge
            variant="outline"
            render={<Link href="/admin/desk?tab=pipeline&filter=overdue" />}
            title={`${overdueCount} application(s) have been pending quote over ${effectiveSlaHours}h SLA`}
            className="h-7 gap-1.5 rounded-full border-status-danger-border bg-status-danger-bg px-2.5 text-xs font-semibold text-status-danger tabular-nums transition-colors hover:bg-status-danger-bg/80 motion-reduce:transition-none"
          >
            <span aria-hidden="true" className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-status-danger/60 opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2 rounded-full bg-status-danger" />
            </span>
            <span className="hidden tabular-nums sm:inline">
              {overdueCount} Overdue {overdueCount === 1 ? "Quote" : "Quotes"}
            </span>
            <span className="font-mono text-[11px] font-bold tabular-nums">
              ({effectiveSlaHours}h+)
            </span>
          </Badge>
        ) : (
          <Badge
            variant="outline"
            title={`All quotes are currently within ${effectiveSlaHours}h SLA limits`}
            className="hidden h-7 gap-1.5 rounded-full border-status-success-border bg-status-success-bg px-2.5 text-xs font-medium text-status-success lg:inline-flex"
          >
            <CheckCircle2 aria-hidden="true" />
            <span>All Quotes Within SLA</span>
          </Badge>
        )}

        {/* Interactive Notifications Bell */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="View notifications"
                className="relative cursor-pointer text-muted-foreground hover:text-foreground focus-visible:outline-gold focus-visible:ring-2 focus-visible:ring-gold/40"
              />
            }
          >
            <Bell aria-hidden="true" />
            {(pendingQuoteCount > 0 || unreadMessagesCount > 0) && (
              <span
                aria-hidden="true"
                className="absolute top-1 right-1 size-2 animate-pulse rounded-full bg-gold motion-reduce:animate-none"
              />
            )}
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-64 bg-card">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground">
                Operational Inbox
              </DropdownMenuLabel>
              <DropdownMenuSeparator />

              <DropdownMenuItem
                render={
                  <Link href="/admin/desk?tab=pipeline&status=pending_quote" />
                }
                className="flex cursor-pointer items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <FileText
                    className="text-status-warning"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium">Pending Quotes</span>
                </div>
                <Badge
                  variant="outline"
                  className="border-status-warning-border bg-status-warning-bg font-mono text-xs font-bold text-status-warning tabular-nums"
                >
                  {pendingQuoteCount}
                </Badge>
              </DropdownMenuItem>

              <DropdownMenuItem
                render={<Link href="/admin/desk?tab=inquiries" />}
                className="flex cursor-pointer items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <Inbox className="text-status-success" aria-hidden="true" />
                  <span className="text-xs font-medium">Unread Messages</span>
                </div>
                <Badge
                  variant="outline"
                  className="border-status-success-border bg-status-success-bg font-mono text-xs font-bold text-status-success tabular-nums"
                >
                  {unreadMessagesCount}
                </Badge>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <Separator
          orientation="vertical"
          className="hidden data-vertical:h-4 data-vertical:self-auto sm:block"
        />

        {/* Admin User Profile Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="cursor-pointer gap-2 px-1.5 hover:bg-secondary focus-visible:outline-gold focus-visible:ring-2 focus-visible:ring-gold/40"
              />
            }
          >
            <Avatar size="sm">
              <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="hidden flex-col text-left md:flex">
              <span className="text-xs leading-none font-semibold text-foreground">
                {displayName}
              </span>
              <span className="mt-0.5 text-[11px] leading-none text-muted-foreground">
                {formattedRole}
              </span>
            </div>
            <span className="sr-only">account menu</span>
            <ChevronDown
              aria-hidden="true"
              className="hidden text-muted-foreground md:inline-block"
            />
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-56 bg-card">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="max-w-[140px] truncate font-semibold text-foreground">
                    {displayName}
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "px-1.5 py-0 text-[11px]",
                      isSuperAdmin
                        ? "border-gold-border bg-accent text-accent-foreground"
                        : "border-status-success-border bg-status-success-bg text-status-success"
                    )}
                  >
                    {formattedRole}
                  </Badge>
                </div>
                <span className="truncate font-mono text-xs font-normal text-muted-foreground">
                  {displayEmail}
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />

            {isSuperAdmin && (
              <>
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    render={<Link href="/admin/settings" />}
                    className="cursor-pointer"
                  >
                    <Settings aria-hidden="true" />
                    <span>Agency Settings</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    render={<Link href="/admin/settings?tab=users" />}
                    className="cursor-pointer"
                  >
                    <ShieldCheck aria-hidden="true" />
                    <span>Staff &amp; Roles</span>
                  </DropdownMenuItem>
                </DropdownMenuGroup>

                <DropdownMenuSeparator />
              </>
            )}

            <DropdownMenuItem
              variant="destructive"
              onClick={handleSignOut}
              className="cursor-pointer"
            >
              <LogOut aria-hidden="true" />
              <span>Sign Out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
