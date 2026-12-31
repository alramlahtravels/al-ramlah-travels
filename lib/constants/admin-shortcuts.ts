export interface CommandHubShortcut {
  id: string
  title: string
  category: string
  href: string
  icon: "Sparkles" | "Inbox" | "Boxes" | "Settings"
  description: string
  badge?: string
}

export const ADMIN_HUB_SHORTCUTS: CommandHubShortcut[] = [
  {
    id: "hub-inventory",
    title: "Inventory & D-10 Rates",
    category: "Operational Hubs",
    href: "/admin/inventory",
    icon: "Sparkles",
    description:
      "Grouped Umrah flight groups, hotel options, group tickets & D-10 rate cards",
    badge: "Inventory",
  },
  {
    id: "hub-desk",
    title: "Bookings & Pilgrim Desk",
    category: "Operational Hubs",
    href: "/admin/desk",
    icon: "Inbox",
    description:
      "Kanban booking pipeline, direct pricing ledger & wa.me concierge links",
    badge: "Desk",
  },
  {
    id: "hub-catalog",
    title: "Catalog & Dynamic Inventory",
    category: "Operations & Inventory",
    href: "/admin/catalog",
    icon: "Boxes",
    description:
      "Hotels, visa tariffs, transport sectors, ziyarat, flights & suppliers",
    badge: "Catalog",
  },
  {
    id: "hub-settings",
    title: "Connections & Settings",
    category: "System",
    href: "/admin/settings",
    icon: "Settings",
    description: "Agency branding, banking parameters, staff access & health",
    badge: "Settings",
  },
]
