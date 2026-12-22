"use client"

import * as React from "react"
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react"
import { DayPicker } from "react-day-picker"

import { cn } from "@/lib/utils"
import { Button, buttonVariants } from "./button"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"

const pad = (value: number) => String(value).padStart(2, "0")
const HOURS = Array.from({ length: 24 }, (_, i) => pad(i))
const MINUTES = Array.from({ length: 60 }, (_, i) => pad(i))

const toDay = (date: Date) =>
  `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

const shown = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
})

/** One scrolling column of the time, moved with the arrow keys. */
function TimeColumn({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: string[]
  value: string
  onChange: (value: string) => void
}) {
  const list = React.useRef<HTMLDivElement>(null)
  // Center the chosen one when the picker opens, without moving the page.
  React.useLayoutEffect(() => {
    const box = list.current
    const item = box?.querySelector<HTMLElement>("[aria-checked=true]")
    if (box && item)
      box.scrollTop = item.offsetTop - (box.clientHeight - item.clientHeight) / 2
  }, [])
  return (
    <div
      ref={list}
      role="radiogroup"
      aria-label={label}
      className="relative h-full flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none]"
      onKeyDown={(event) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
        if (!step) return
        event.preventDefault()
        const next =
          (options.indexOf(value) + step + options.length) % options.length
        onChange(options[next])
        list.current?.querySelectorAll<HTMLElement>("button")[next].focus()
      }}
    >
      {options.map((option) => (
        <button
          key={option}
          type="button"
          // biome-ignore lint/a11y/useSemanticElements: 60 inputs would be heavier for the same result
          role="radio"
          aria-checked={option === value}
          tabIndex={option === value ? 0 : -1}
          className="hover:bg-accent focus-visible:ring-ring/50 aria-checked:bg-primary aria-checked:text-primary-foreground block h-8 w-full rounded-md text-sm tabular-nums transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-inset"
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
  )
}

/** Local date and time, as `YYYY-MM-DDTHH:mm`; "" when nothing is chosen. */
function DateTimePicker({
  id,
  value,
  onChange,
  placeholder = "Pick a date",
  defaultTime = "00:00",
  className,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  /** Used when a day is chosen before a time. */
  defaultTime?: string
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const selected = value ? new Date(value) : undefined
  const [day, time = defaultTime] = value.split("T")
  const [hour, minute] = time.split(":")
  const setTime = (next: string) =>
    onChange(`${day || toDay(new Date())}T${next}`)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className={cn("relative min-w-0", className)}>
        <PopoverTrigger
          id={id}
          type="button"
          className="border-border dark:bg-input/30 dark:hover:bg-input/50 focus-visible:border-ring focus-visible:ring-ring/50 flex h-9 w-full items-center gap-2 rounded-md border px-3 text-left text-sm shadow-xs transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CalendarDays className="text-muted-foreground size-4 shrink-0" />
          <span
            className={cn(
              "min-w-0 flex-1 truncate tabular-nums",
              selected ? "pr-6" : "text-muted-foreground"
            )}
          >
            {selected ? shown.format(selected) : placeholder}
          </span>
        </PopoverTrigger>
        {selected && (
          <button
            type="button"
            aria-label="Clear the date"
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-sm outline-none focus-visible:ring-[3px] disabled:pointer-events-none"
            onClick={() => onChange("")}
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      <PopoverContent className="w-auto p-0" aria-label="Date and time">
        <div className="flex">
          <DayPicker
            mode="single"
            required
            // Always six weeks, so the panel keeps its height between months.
            fixedWeeks
            showOutsideDays
            weekStartsOn={1}
            defaultMonth={selected}
            selected={selected}
            onSelect={(date) => onChange(`${toDay(date)}T${time}`)}
            components={{
              Chevron: ({ orientation }) =>
                orientation === "left" ? (
                  <ChevronLeft className="size-4" />
                ) : (
                  <ChevronRight className="size-4" />
                ),
            }}
            classNames={{
              root: "p-3",
              months: "relative",
              month: "space-y-2",
              month_caption: "flex h-8 items-center px-1",
              caption_label: "text-sm font-semibold",
              nav: "absolute top-0 right-0 z-10 flex gap-1",
              button_previous: buttonVariants({
                variant: "ghost",
                size: "icon-sm",
              }),
              button_next: buttonVariants({
                variant: "ghost",
                size: "icon-sm",
              }),
              month_grid: "border-collapse",
              weekday:
                "text-muted-foreground size-8 text-xs font-normal max-sm:size-[30px]",
              day: "group size-8 p-0 text-center max-sm:size-[30px]",
              day_button:
                "hover:bg-accent focus-visible:ring-ring/50 group-data-[outside]:text-muted-foreground/50 group-data-[today]:text-blue-400 group-data-[today]:font-semibold group-data-[selected]:bg-primary group-data-[selected]:text-primary-foreground size-full rounded-md text-sm tabular-nums transition-colors outline-none focus-visible:ring-[3px]",
            }}
          />
          {/* Out of the flow, so the calendar alone decides the height. */}
          <div className="relative w-[7.25rem] border-l max-sm:w-24">
            <div className="absolute inset-0 flex gap-1 p-2">
              <TimeColumn
                label="Hour"
                options={HOURS}
                value={hour}
                onChange={(next) => setTime(`${next}:${minute}`)}
              />
              <TimeColumn
                label="Minute"
                options={MINUTES}
                value={minute}
                onChange={(next) => setTime(`${hour}:${next}`)}
              />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 border-t p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!value}
            onClick={() => {
              onChange("")
              setOpen(false)
            }}
          >
            Clear
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              const now = new Date()
              onChange(
                `${toDay(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`
              )
            }}
          >
            Now
          </Button>
          <Button
            type="button"
            size="sm"
            className="ml-auto"
            onClick={() => setOpen(false)}
          >
            Done
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export { DateTimePicker }
