"use client"

import { HexColorPicker } from "react-colorful"

import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"

/** A swatch that opens the picker. Values are `#rrggbb`. */
function ColorPicker({
  id,
  label,
  value,
  onChange,
  className,
}: {
  id?: string
  label: string
  value: string
  onChange: (value: string) => void
  className?: string
}) {
  return (
    <Popover>
      <PopoverTrigger
        id={id}
        type="button"
        aria-label={`${label}: ${value}`}
        className={cn(
          "border-border dark:bg-input/30 dark:hover:bg-input/50 focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-11 shrink-0 rounded-md border p-1 shadow-xs transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        <span
          className="block size-full rounded-sm ring-1 ring-white/15 ring-inset"
          style={{ background: value }}
        />
      </PopoverTrigger>
      <PopoverContent className="color-picker w-60" aria-label={label}>
        <HexColorPicker color={value} onChange={onChange} />
      </PopoverContent>
    </Popover>
  )
}

export { ColorPicker }
