"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import NextImage, { type ImageProps } from "next/image"

const Image = (
  typeof NextImage === "object" &&
  NextImage !== null &&
  "default" in NextImage &&
  (NextImage as { default?: React.ComponentType<ImageProps> }).default
    ? (NextImage as { default: React.ComponentType<ImageProps> }).default
    : NextImage
) as React.ComponentType<ImageProps>
import {
  ArrowRight,
  BookOpen,
  Building2,
  ChevronDown,
  Clock,
  Compass,
  FileCheck,
  HelpCircle,
  Layers,
  MapPin,
  Menu,
  MessageCircle,
  Package,
  Phone,
  Search,
  Sparkles,
  Ticket,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { BRAND_ARABIC_NAME } from "@/lib/constants/brand"
import {
  DEFAULT_COMPANY_INFO,
  formatPkPhoneDisplay,
  toTelHref,
} from "@/lib/company-info"
import { ArabicText } from "@/components/public/arabic-text"
import { MotionPillIndicator } from "@/components/motion"
import {
  computeHaramainPrayerTimes,
  toWaMeUrl,
} from "@/components/public/public-utils"
import { cn } from "@/lib/utils"

export const HEADER_NAV_LINKS = [
  { title: "Umrah Packages", href: "/umrah-packages", icon: Package },
  { title: "Group Tickets", href: "/group-tickets", icon: Ticket },
  { title: "Custom Umrah", href: "/custom-umrah", icon: Sparkles },
  { title: "Umrah Visa", href: "/umrah-visa", icon: FileCheck },
  { title: "Hotels", href: "/hotels/makkah", icon: Building2 },
  { title: "Pilgrim Guides", href: "/guides", icon: BookOpen },
  { title: "Hajj 2027", href: "/hajj-2027", icon: Layers },
  { title: "FAQ", href: "/faq", icon: HelpCircle },
  { title: "Contact", href: "/contact", icon: MessageCircle },
] as const

const DESKTOP_PRIMARY_LINKS = [
  { title: "Umrah Packages", href: "/umrah-packages" },
  { title: "Group Tickets", href: "/group-tickets" },
  { title: "Custom Umrah", href: "/custom-umrah" },
  { title: "Umrah Visa", href: "/umrah-visa" },
  { title: "Hajj 2027", href: "/hajj-2027" },
] as const

const EXPLORE_DROPDOWN_LINKS = [
  {
    title: "Makkah Hotels",
    href: "/hotels/makkah",
    icon: Building2,
  },
  {
    title: "Madinah Hotels",
    href: "/hotels/madinah",
    icon: Building2,
  },
  {
    title: "Haramain Ziyarat",
    href: "/ziyarat",
    icon: Compass,
  },
  {
    title: "Pilgrim Guides",
    href: "/guides",
    icon: BookOpen,
  },
  {
    title: "Pilgrim FAQs",
    href: "/faq",
    icon: HelpCircle,
  },
  {
    title: "About & Contact",
    href: "/contact",
    icon: MapPin,
  },
] as const

export function isHeaderNavLinkActive(
  pathname: string | null | undefined,
  href: string
): boolean {
  if (!pathname) return false
  if (href === "/hotels/makkah" && pathname.startsWith("/hotels/")) {
    return true
  }
  return pathname === href || (href !== "/" && pathname.startsWith(`${href}/`))
}

export interface PublicHeaderProps {
  agencyPhone?: string
  secondaryPhone?: string
  whatsappNumber?: string
  officeAddress?: string
}

function subscribeNoop(): () => void {
  return () => {}
}

function subscribeWindowScroll(onStoreChange: () => void): () => void {
  window.addEventListener("scroll", onStoreChange, { passive: true })
  return () => window.removeEventListener("scroll", onStoreChange)
}

function getWindowScrolledSnapshot(): boolean {
  return typeof window !== "undefined" && window.scrollY > 20
}

function getScrolledFalseSnapshot(): boolean {
  return false
}

export function PublicHeader({
  agencyPhone = DEFAULT_COMPANY_INFO.primaryWhatsapp,
  secondaryPhone = DEFAULT_COMPANY_INFO.secondaryPhone,
  whatsappNumber = DEFAULT_COMPANY_INFO.primaryWhatsapp,
  officeAddress = DEFAULT_COMPANY_INFO.officeAddress,
}: PublicHeaderProps = {}) {
  const pathname = usePathname()
  const isHome = pathname === "/"
  const [mobileDrawerState, setMobileDrawerState] = React.useState<{
    open: boolean
    pathname: string | null
  }>({ open: false, pathname: null })
  const mobileOpen =
    mobileDrawerState.open && mobileDrawerState.pathname === pathname
  const setMobileOpen = React.useCallback(
    (open: boolean) => {
      setMobileDrawerState({ open, pathname: open ? pathname : null })
    },
    [pathname]
  )
  const isScrolled = React.useSyncExternalStore(
    isHome ? subscribeWindowScroll : subscribeNoop,
    isHome ? getWindowScrolledSnapshot : getScrolledFalseSnapshot,
    getScrolledFalseSnapshot
  )
  const [prayerSchedule, setPrayerSchedule] = React.useState(() =>
    computeHaramainPrayerTimes()
  )

  React.useEffect(() => {
    if (typeof window === "undefined") return
    const frame = window.requestAnimationFrame(() => {
      setMobileDrawerState((prev) =>
        prev.open && prev.pathname !== pathname
          ? { open: false, pathname: null }
          : prev
      )
    })
    return () => window.cancelAnimationFrame(frame)
  }, [pathname])

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setPrayerSchedule(computeHaramainPrayerTimes())
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const isOnCustomBuilder =
    pathname === "/custom-umrah" ||
    Boolean(pathname?.startsWith("/custom-umrah/"))
  const isExploreActive =
    Boolean(pathname) &&
    (pathname!.startsWith("/hotels/") ||
      pathname!.startsWith("/ziyarat") ||
      pathname!.startsWith("/guides") ||
      pathname!.startsWith("/faq") ||
      pathname!.startsWith("/contact") ||
      pathname!.startsWith("/about"))

  const telHref = toTelHref(agencyPhone)
  const secTelHref = toTelHref(secondaryPhone)
  const primaryDisplay = formatPkPhoneDisplay(agencyPhone)
  const secondaryDisplay = secondaryPhone
    ? formatPkPhoneDisplay(secondaryPhone)
    : ""
  const waHref = toWaMeUrl(
    whatsappNumber,
    "Assalam o Alaikum, I would like to inquire about Al Ramlah Travels pilgrimage packages."
  )

  const isOverlayTransparent = isHome && !isScrolled && !mobileOpen

  return (
    <header
      className={cn(
        "z-40 h-20 w-full border-b transition-[background-color,border-color,box-shadow,backdrop-filter] duration-300 ease-out motion-reduce:transition-none",
        isHome ? "fixed inset-x-0 top-0" : "sticky top-0",
        isOverlayTransparent
          ? "border-transparent bg-transparent shadow-none"
          : isHome
            ? "border-white/10 bg-sidebar/95 shadow-sm backdrop-blur-xl"
            : "border-white/10 bg-sidebar shadow-sm"
      )}
    >
      {/* Screen-reader Haramain Salah schedule & keyboard-focusable Lahore Desk shortcut */}
      <span className="sr-only" suppressHydrationWarning>
        <ArabicText>{BRAND_ARABIC_NAME}</ArabicText> Next Haramain Salah:{" "}
        {prayerSchedule.nextPrayerName}{" "}
        <ArabicText suppressHydrationWarning>
          {prayerSchedule.nextPrayerArabic}
        </ArabicText>{" "}
        Makkah {prayerSchedule.makkahTime24}, Madinah{" "}
        {prayerSchedule.madinahTime24} AST
      </span>
      <Link
        href="/contact"
        prefetch={false}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-gold focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-gold-foreground focus:outline-2 focus:outline-offset-2 focus:outline-white"
      >
        Contact Lahore Office
      </Link>

      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Unboxed Official Brand Lockup */}
        <Link
          href="/"
          prefetch={false}
          className="brand-wordmark group flex min-h-11 min-w-0 shrink-0 items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-85"
        >
          <Image
            src="/logo-mark.png"
            alt=""
            width={56}
            height={56}
            preload
            className="h-12 w-auto shrink-0 object-contain sm:h-13"
          />
          <div className="brand-wordmark flex min-w-0 flex-col items-start gap-1">
            <span className="wordmark font-display text-xl leading-none font-normal tracking-[0.06em] whitespace-nowrap text-white transition-colors group-hover:text-gold motion-reduce:transition-none">
              AL RAMLAH
            </span>{" "}
            <span className="wordmark text-xs leading-none font-semibold tracking-[0.22em] whitespace-nowrap text-gold uppercase">
              TRAVELS
            </span>
          </div>
          <span className="sr-only"> Home</span>
        </Link>

        {/* Desktop Primary Navigation (5 Links + Explore Dropdown) */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 xl:flex"
        >
          {DESKTOP_PRIMARY_LINKS.map((link) => {
            const isActive = isHeaderNavLinkActive(pathname, link.href)
            return (
              <Link
                key={link.href}
                href={link.href}
                prefetch={false}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "group relative inline-flex min-h-9 items-center rounded-lg px-2.5 py-2 text-[13.5px] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none",
                  isActive
                    ? "font-semibold text-gold"
                    : "font-medium text-white/85 hover:text-white"
                )}
              >
                <span>{link.title}</span>
                {isActive ? (
                  <MotionPillIndicator
                    layoutId="public-header-active-nav"
                    className="absolute inset-x-2.5 bottom-0.5 h-0.5 rounded-full bg-gold"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2.5 bottom-0.5 h-0.5 origin-left scale-x-0 rounded-full bg-gold/75 transition-transform group-hover:scale-x-100 motion-reduce:scale-x-0 motion-reduce:transition-none"
                  />
                )}
              </Link>
            )
          })}

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className={cn(
                    "group relative inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-2 text-[13.5px] whitespace-nowrap transition-colors select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none",
                    isExploreActive
                      ? "font-semibold text-gold"
                      : "font-medium text-white/85 hover:text-white"
                  )}
                />
              }
            >
              <span>Explore</span>
              <ChevronDown
                className="size-3.5 opacity-80 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
                aria-hidden="true"
              />
              {isExploreActive ? (
                <MotionPillIndicator
                  layoutId="public-header-active-nav"
                  className="absolute inset-x-2.5 bottom-0.5 h-0.5 rounded-full bg-gold"
                />
              ) : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              sideOffset={10}
              className="w-56 rounded-xl bg-popover p-1.5 text-popover-foreground shadow-lg"
            >
              <DropdownMenuGroup>
                <DropdownMenuLabel className="px-2.5 py-1.5 text-xs font-semibold text-muted-foreground">
                  Hotels &amp; Guides
                </DropdownMenuLabel>
                {EXPLORE_DROPDOWN_LINKS.map((item) => (
                  <DropdownMenuItem
                    key={item.href}
                    render={<Link href={item.href} prefetch={false} />}
                    className="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-foreground focus:bg-secondary focus:text-primary"
                  >
                    <item.icon
                      className="size-4 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>{item.title}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        {/* Quiet Right-Side Actions + Champagne Gold CTA + Mobile Drawer */}
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/track"
            prefetch={false}
            rel="nofollow"
            className="hidden min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap text-white/85 transition-colors hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none md:inline-flex"
          >
            <Search
              className="size-3.5 shrink-0 text-gold"
              aria-hidden="true"
            />
            <span>Track Booking</span>
          </Link>

          <a
            href={telHref}
            aria-label={`Call Al Ramlah Travels at ${primaryDisplay}`}
            title={`Call ${primaryDisplay}`}
            className="hidden size-9 items-center justify-center rounded-lg text-white/85 transition-colors hover:bg-white/10 hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none sm:inline-flex"
          >
            <Phone className="size-4" aria-hidden="true" />
          </a>

          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            data-wa-surface="header_desktop"
            aria-label="Message Al Ramlah Travels on WhatsApp"
            title="WhatsApp 24/7 Pilgrim Desk"
            className="hidden size-9 items-center justify-center rounded-lg text-white/85 transition-colors hover:bg-white/10 hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none sm:inline-flex"
          >
            <MessageCircle className="size-4" aria-hidden="true" />
          </a>

          {!isOnCustomBuilder ? (
            <Button
              render={<Link href="/custom-umrah" prefetch={false} />}
              nativeButton={false}
              className="hidden min-h-10 gap-1.5 rounded-xl bg-gold px-4 text-[13px] font-semibold whitespace-nowrap text-gold-foreground shadow-sm hover:bg-gold/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:translate-y-px disabled:pointer-events-none disabled:opacity-50 sm:inline-flex"
            >
              <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Plan Custom Umrah</span>
            </Button>
          ) : null}

          {/* Mobile / Tablet Navigation Drawer */}
          <div className="xl:hidden">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Toggle navigation menu"
                    className="size-10 rounded-xl border border-white/15 bg-white/10 text-white hover:border-gold/50 hover:bg-white/15 hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:translate-y-px disabled:pointer-events-none disabled:opacity-50"
                  />
                }
              >
                <Menu className="size-5" aria-hidden="true" />
              </SheetTrigger>
              <SheetContent
                side="right"
                showCloseButton={false}
                className="flex w-full max-w-xs flex-col justify-between gap-0 overflow-y-auto bg-card p-0 sm:max-w-sm"
              >
                <div>
                  <SheetHeader className="relative border-b border-white/10 bg-sidebar px-5 py-4 pr-14 text-left">
                    <div className="brand-wordmark flex items-center gap-3">
                      <Image
                        src="/logo-mark.png"
                        alt="Al Ramlah Travels Emblem"
                        width={44}
                        height={44}
                        preload
                        className="h-11 w-auto shrink-0 object-contain"
                      />
                      <div className="brand-wordmark flex flex-col items-start gap-1">
                        <SheetTitle className="wordmark font-display text-lg leading-none font-normal tracking-[0.06em] text-white">
                          AL RAMLAH
                        </SheetTitle>
                        <SheetDescription>
                          <ArabicText className="text-xs leading-none font-medium text-gold">
                            {BRAND_ARABIC_NAME}
                          </ArabicText>
                        </SheetDescription>
                      </div>
                    </div>
                    <SheetClose
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Close navigation menu"
                          className="absolute top-4 right-3.5 text-white/85 hover:bg-white/10 hover:text-gold focus-visible:outline-gold"
                        />
                      }
                    >
                      <X className="size-4" aria-hidden="true" />
                    </SheetClose>
                  </SheetHeader>

                  {/* Mobile Haramain Salah Schedule */}
                  <div className="px-5 pt-4">
                    <div className="rounded-xl border border-gold-border/60 bg-secondary/60 px-3.5 py-2.5 text-xs text-foreground">
                      <div className="flex items-center justify-between font-semibold">
                        <span className="inline-flex items-center gap-1.5 text-primary">
                          <Clock
                            className="size-3.5 text-gold-text"
                            aria-hidden="true"
                          />
                          <span suppressHydrationWarning>
                            Next Salah: {prayerSchedule.nextPrayerName}
                          </span>
                        </span>
                        <ArabicText
                          className="text-xs font-semibold text-gold-text"
                          suppressHydrationWarning
                        >
                          {prayerSchedule.nextPrayerArabic}
                        </ArabicText>
                      </div>
                      <p
                        className="mt-1 text-xs text-muted-foreground tabular-nums"
                        suppressHydrationWarning
                      >
                        Makkah {prayerSchedule.makkahTime24} and Madinah{" "}
                        {prayerSchedule.madinahTime24} AST
                      </p>
                    </div>

                    {/* All 8 Canonical Routes + Track Application Status */}
                    <div className="flex flex-col gap-1 py-4">
                      {HEADER_NAV_LINKS.map((link) => {
                        const isActive = isHeaderNavLinkActive(
                          pathname,
                          link.href
                        )
                        return (
                          <Link
                            key={link.href}
                            href={link.href}
                            prefetch={false}
                            aria-current={isActive ? "page" : undefined}
                            onClick={() => setMobileOpen(false)}
                            className={cn(
                              "flex min-h-10 items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none",
                              isActive
                                ? "border border-gold-border bg-secondary font-semibold text-primary"
                                : "text-foreground hover:bg-secondary hover:text-primary"
                            )}
                          >
                            <span className="flex items-center gap-3">
                              <link.icon
                                className="size-4 text-gold-text"
                                aria-hidden="true"
                              />
                              <span>{link.title}</span>
                            </span>
                            <ArrowRight
                              className="size-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </Link>
                        )
                      })}
                      <Link
                        href="/track"
                        prefetch={false}
                        rel="nofollow"
                        onClick={() => setMobileOpen(false)}
                        className="flex min-h-10 items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
                      >
                        <span className="flex items-center gap-3">
                          <Search
                            className="size-4 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>Track Booking</span>
                        </span>
                        <ArrowRight
                          className="size-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </Link>
                    </div>
                  </div>
                </div>

                {/* Drawer Footer Concierge */}
                <div className="flex flex-col gap-3 border-t border-border px-5 pt-5 pb-6">
                  {!isOnCustomBuilder ? (
                    <Button
                      render={<Link href="/custom-umrah" prefetch={false} />}
                      nativeButton={false}
                      onClick={() => setMobileOpen(false)}
                      className="min-h-11 w-full justify-center gap-2 rounded-xl bg-gold font-semibold whitespace-nowrap text-gold-foreground hover:bg-gold/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px disabled:pointer-events-none disabled:opacity-50"
                    >
                      <Sparkles className="size-4" aria-hidden="true" />
                      <span>Plan Custom Umrah</span>
                    </Button>
                  ) : null}

                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={telHref}
                      className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border px-2.5 py-2 text-xs font-medium whitespace-nowrap text-foreground tabular-nums transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
                    >
                      <Phone
                        className="size-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <span>{primaryDisplay}</span>
                    </a>

                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-wa-surface="header_mobile_drawer"
                      className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border px-2.5 py-2 text-xs font-medium whitespace-nowrap text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
                    >
                      <MessageCircle
                        className="size-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <span>WhatsApp</span>
                    </a>
                  </div>

                  {secondaryDisplay ? (
                    <a
                      href={secTelHref}
                      className="text-center text-xs text-muted-foreground tabular-nums hover:text-primary"
                    >
                      Secondary Desk: {secondaryDisplay}
                    </a>
                  ) : null}

                  <div className="flex items-start justify-center gap-1.5 pt-1 text-center text-xs text-muted-foreground">
                    <MapPin
                      className="mt-0.5 size-3.5 shrink-0 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>{officeAddress}</span>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </header>
  )
}
