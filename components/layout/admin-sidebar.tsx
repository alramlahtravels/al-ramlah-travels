"use client"

import * as React from "react"
import Link from "next/link"
import Image from "next/image"
import { usePathname, useRouter } from "next/navigation"
import {
  Activity,
  Boxes,
  ChevronsUpDown,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Inbox,
  Layers,
  LayoutDashboard,
  LogOut,
  Plane,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar"
import { authClient } from "@/lib/auth-client"
import { cn } from "@/lib/utils"

export interface NavItem {
  title: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  badge?: string | number
  badgeClass?: string
  role?: "super_admin" | "staff"
}

export interface NavGroup {
  groupLabel: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    groupLabel: "Command Overview",
    items: [
      {
        title: "Executive Dashboard",
        href: "/admin",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    groupLabel: "Daily Operational Hubs",
    items: [
      {
        title: "Bookings & Inquiries",
        href: "/admin/desk",
        icon: Inbox,
        badgeClass: "border border-gold/40 bg-gold/20 text-sidebar-foreground",
      },
      {
        title: "Customers CRM",
        href: "/admin/desk/customers",
        icon: Users,
      },
      {
        title: "Quote Builder",
        href: "/admin/desk/quotes",
        icon: FileSpreadsheet,
      },
      {
        title: "Live GDS Desk",
        href: "/admin/desk/live-gds",
        icon: Plane,
      },
      {
        title: "Supplier Payables",
        href: "/admin/desk/payables",
        icon: Wallet,
        role: "super_admin",
      },
    ],
  },
  {
    groupLabel: "Inventory & Administration",
    items: [
      {
        title: "Inventory & Rates",
        href: "/admin/inventory",
        icon: Layers,
      },
      {
        title: "Poster & PDF Studio",
        href: "/admin/inventory/studio",
        icon: ImageIcon,
      },
      {
        title: "Sync Control Plane",
        href: "/admin/sync",
        icon: Activity,
        role: "super_admin",
      },
      {
        title: "Catalog & Suppliers",
        href: "/admin/catalog",
        icon: Boxes,
      },
      {
        title: "Settings & Access",
        href: "/admin/settings",
        icon: Settings,
        role: "super_admin",
      },
    ],
  },
]

export interface AdminSidebarUser {
  name?: string | null
  email?: string | null
  role?: string | null
}

export interface AdminSidebarProps extends React.ComponentProps<
  typeof Sidebar
> {
  user?: AdminSidebarUser
  pendingQuotesCount?: number
  unreadMessagesCount?: number
}

function getInitials(name?: string | null): string {
  if (!name) return "AR"
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function SidebarNavUser({
  user,
  onSignOut,
}: {
  user?: AdminSidebarUser
  onSignOut: () => void
}) {
  const { isMobile } = useSidebar()
  const displayName = user?.name || "Admin Staff"
  const displayEmail = user?.email || "admin@alramlahtravels.com"
  const isSuperAdmin = user?.role === "super_admin"
  const formattedRole = isSuperAdmin ? "Super Admin" : "Agency Staff"
  const initials = getInitials(user?.name)

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                tooltip={displayName}
                className="cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground motion-reduce:transition-none"
              />
            }
          >
            <Avatar className="size-8 rounded-lg border border-gold/40">
              <AvatarFallback className="rounded-lg bg-sidebar-accent text-xs font-bold text-gold">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium text-sidebar-foreground">
                {displayName}
              </span>
              <span className="truncate text-xs text-sidebar-foreground/75">
                {displayEmail}
              </span>
            </div>
            <ChevronsUpDown
              className="ml-auto size-4 text-sidebar-foreground/70"
              aria-hidden="true"
            />
          </DropdownMenuTrigger>

          <DropdownMenuContent
            className="min-w-56 bg-card"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1.5 py-1.5 text-left text-sm">
                  <Avatar className="size-8 rounded-lg border border-gold/30">
                    <AvatarFallback className="rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 gap-0.5 text-left text-sm leading-tight">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate font-semibold text-foreground">
                        {displayName}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "px-1.5 py-0 text-[10px]",
                          isSuperAdmin
                            ? "border-gold-border bg-accent text-accent-foreground"
                            : "border-status-success-border bg-status-success-bg text-status-success"
                        )}
                      >
                        {formattedRole}
                      </Badge>
                    </div>
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      {displayEmail}
                    </span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>

            <DropdownMenuSeparator />

            <DropdownMenuGroup>
              {isSuperAdmin && (
                <>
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
                </>
              )}
              <DropdownMenuItem
                render={
                  <Link href="/" target="_blank" rel="noopener noreferrer" />
                }
                className="cursor-pointer"
              >
                <ExternalLink aria-hidden="true" />
                <span>Open Public Website</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>

            <DropdownMenuSeparator />

            <DropdownMenuItem
              variant="destructive"
              onClick={onSignOut}
              className="cursor-pointer"
            >
              <LogOut aria-hidden="true" />
              <span>Sign Out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

export function AdminSidebar({
  user,
  pendingQuotesCount,
  unreadMessagesCount,
  variant = "inset",
  collapsible = "icon",
  className,
  ...props
}: AdminSidebarProps) {
  const pathname = usePathname()
  const router = useRouter()

  const handleSignOut = async () => {
    try {
      await authClient.signOut()
    } catch (err) {
      console.error("Sign out error:", err)
    }
    router.push("/admin/login")
  }

  const isSuperAdmin = user?.role === "super_admin"

  return (
    <Sidebar
      variant={variant}
      collapsible={collapsible}
      aria-label="Admin navigation"
      className={cn("text-sidebar-foreground print:hidden", className)}
      {...props}
    >
      {/* Sidebar Header: Brand Emblem & Portal Title */}
      <SidebarHeader className="p-2.5">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip="Al Ramlah Travels Admin"
              render={<Link href="/admin" />}
              className="transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold motion-reduce:transition-none"
            >
              <Image
                src="/logo-mark.png"
                alt="Al Ramlah Travels Emblem"
                width={36}
                height={36}
                className="size-9 shrink-0 object-contain group-data-[collapsible=icon]:size-8"
                preload
              />
              <div className="brand-wordmark grid flex-1 text-left leading-tight">
                <span className="wordmark truncate font-display text-sm leading-none font-normal tracking-[0.06em] text-sidebar-foreground">
                  AL RAMLAH
                </span>
                <span className="wordmark mt-1 truncate text-[10px] leading-none font-semibold tracking-[0.22em] text-gold uppercase">
                  ADMIN PORTAL
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarSeparator className="bg-sidebar-border" />

      {/* Sidebar Content: 3 Consolidated Navigation Groups */}
      <SidebarContent className="gap-2 px-1 py-2">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) =>
              !item.role || (item.role === "super_admin" && isSuperAdmin)
          )

          if (visibleItems.length === 0) return null

          return (
            <SidebarGroup key={group.groupLabel}>
              <SidebarGroupLabel className="text-xs font-semibold text-sidebar-foreground/75">
                {group.groupLabel}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {visibleItems.map((item) => {
                    const isActive = (() => {
                      if (!pathname) return false
                      if (item.href === "/admin") {
                        return pathname === "/admin"
                      }
                      if (item.href === "/admin/desk") {
                        const isDeskSubWorkspace =
                          pathname.startsWith("/admin/desk/customers") ||
                          pathname.startsWith("/admin/desk/quotes") ||
                          pathname.startsWith("/admin/desk/live-gds") ||
                          pathname.startsWith("/admin/desk/payables")
                        return (
                          (pathname.startsWith("/admin/desk") &&
                            !isDeskSubWorkspace) ||
                          pathname.startsWith("/admin/applications") ||
                          pathname.startsWith("/admin/messages")
                        )
                      }
                      if (item.href === "/admin/inventory") {
                        return (
                          pathname === "/admin/inventory" ||
                          (pathname.startsWith("/admin/inventory/") &&
                            !pathname.startsWith("/admin/inventory/studio")) ||
                          pathname.startsWith("/admin/groups") ||
                          pathname.startsWith("/admin/visa") ||
                          pathname.startsWith("/admin/transport")
                        )
                      }
                      if (item.href === "/admin/inventory/studio") {
                        return pathname.startsWith("/admin/inventory/studio")
                      }
                      if (item.href === "/admin/sync") {
                        return pathname.startsWith("/admin/sync")
                      }
                      if (item.href === "/admin/catalog") {
                        return (
                          pathname.startsWith("/admin/catalog") ||
                          pathname.startsWith("/admin/hotels") ||
                          pathname.startsWith("/admin/ziyarat") ||
                          pathname.startsWith("/admin/flights") ||
                          pathname.startsWith("/admin/content")
                        )
                      }
                      if (item.href === "/admin/settings") {
                        return (
                          pathname.startsWith("/admin/settings") ||
                          pathname.startsWith("/admin/users")
                        )
                      }
                      return pathname.startsWith(item.href)
                    })()

                    let badgeValue: string | undefined = undefined
                    if (item.href === "/admin/desk") {
                      const totalDeskCount =
                        (pendingQuotesCount ?? 0) + (unreadMessagesCount ?? 0)
                      if (totalDeskCount > 0) {
                        badgeValue = String(totalDeskCount)
                      }
                    }

                    return (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                          isActive={isActive}
                          tooltip={item.title}
                          render={<Link href={item.href} />}
                          className={cn(
                            "cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold motion-reduce:transition-none data-active:bg-sidebar-accent data-active:font-medium data-active:text-gold",
                            badgeValue &&
                              (badgeValue.length >= 3 ? "pr-11" : "pr-9")
                          )}
                        >
                          <item.icon aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate">
                            {item.title}
                          </span>
                        </SidebarMenuButton>

                        {badgeValue && (
                          <SidebarMenuBadge
                            className={cn(
                              "font-mono tabular-nums",
                              item.badgeClass ??
                                "bg-sidebar-accent text-sidebar-foreground"
                            )}
                          >
                            {badgeValue}
                          </SidebarMenuBadge>
                        )}
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )
        })}

        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip="Open Public Website"
                  className="transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold motion-reduce:transition-none"
                  render={
                    <Link href="/" target="_blank" rel="noopener noreferrer" />
                  }
                >
                  <ExternalLink className="text-gold" aria-hidden="true" />
                  <span className="truncate">Open Public Website</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator className="bg-sidebar-border" />

      {/* Sidebar Footer: Unified NavUser */}
      <SidebarFooter className="p-2">
        <SidebarNavUser user={user} onSignOut={handleSignOut} />
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  )
}
