"use client"

import * as React from "react"
import { Check, Scale } from "lucide-react"
import {
  useFamilyCompare,
  type CompareFinalistStub,
} from "@/components/public/compare/compare-context"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type { CompareFinalistStub }

export interface CompareToggleButtonProps {
  readonly item: CompareFinalistStub
  readonly size?: "sm" | "default"
  readonly className?: string
}

export function CompareToggleButton({
  item,
  size = "default",
  className,
}: CompareToggleButtonProps): React.ReactElement {
  const { isSelected, isFull, toggleFinalist } = useFamilyCompare()
  const selected = isSelected(item.slug) || isSelected(item.id)
  const isDisabled = !selected && isFull

  return (
    <Button
      type="button"
      size={size}
      variant={selected ? "default" : "outline"}
      aria-pressed={selected}
      disabled={isDisabled}
      title={
        isDisabled
          ? "Compare list full (max 3)"
          : selected
            ? "Remove from family comparison"
            : "Add to family comparison"
      }
      onClick={() => toggleFinalist(item)}
      className={cn(
        "whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 motion-reduce:transition-none",
        selected
          ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
          : "border-border bg-background text-primary hover:border-gold-border hover:bg-secondary",
        className
      )}
    >
      {selected ? (
        <Check data-icon="inline-start" aria-hidden="true" />
      ) : (
        <Scale data-icon="inline-start" aria-hidden="true" />
      )}
      <span>{selected ? "In Compare" : "Compare"}</span>
    </Button>
  )
}
