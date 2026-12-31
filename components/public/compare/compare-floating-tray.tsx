"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Scale, X } from "lucide-react"
import { useFamilyCompare } from "@/components/public/compare/compare-context"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function CompareFloatingTray(): React.ReactElement | null {
  const pathname = usePathname()
  const {
    finalists,
    count,
    maxCount,
    removeFinalist,
    clearFinalists,
    buildCompareHref,
  } = useFamilyCompare()

  if (count === 0 || pathname === "/compare") {
    return null
  }

  return (
    <aside
      aria-label="Family package comparison tray"
      className="fixed right-4 bottom-20 left-4 z-40 mx-auto max-w-2xl rounded-2xl border border-gold/50 bg-primary p-3 text-primary-foreground shadow-lg shadow-primary/15 sm:right-24 sm:bottom-5 lg:right-4 print:hidden"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span className="inline-flex shrink-0 items-center gap-1.5 pr-1 text-xs font-semibold text-gold">
            <Scale className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              {count}/{maxCount}
            </span>
          </span>

          {finalists.map((item) => (
            <span
              key={item.id}
              className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-white/15 bg-sidebar/80 py-1 pr-1 pl-2.5 text-xs font-medium text-white"
            >
              <span className="max-w-36 truncate sm:max-w-32">
                {item.title}
              </span>
              <button
                type="button"
                aria-label={`Remove ${item.title} from comparison`}
                onClick={() => removeFinalist(item.id)}
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-primary-foreground/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 motion-reduce:transition-none"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearFinalists}
            className="min-h-10 whitespace-nowrap text-xs font-medium text-primary-foreground/85 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-80 sm:min-h-9"
          >
            Clear
          </Button>
          <Link
            href={buildCompareHref()}
            className={cn(
              buttonVariants({ variant: "default", size: "default" }),
              "min-h-10 bg-gold px-3.5 text-xs font-semibold whitespace-nowrap text-gold-foreground transition-colors hover:bg-gold/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:opacity-90 motion-reduce:transition-none sm:min-h-9"
            )}
          >
            <span className="tabular-nums">
              Compare Family Total ({count}/{maxCount})
            </span>
          </Link>
        </div>
      </div>
    </aside>
  )
}
