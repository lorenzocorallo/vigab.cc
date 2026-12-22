"use client"

import { useId, useState } from "react"
import {
  formatMinutes,
  type LinkSettingsDraft,
  toLocalInput,
} from "@/lib/link-access-draft"
import type { UrlRecord } from "@/lib/schemas"
import { Button } from "./ui/button"
import { Checkbox } from "./ui/checkbox"
import { DateTimePicker } from "./ui/date-time-picker"
import { Input } from "./ui/input"
import { Label } from "./ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select"

const DURATIONS = [
  ["1h", 60],
  ["4h", 240],
  ["24h", 1440],
  ["7d", 10080],
] as const

const UNITS = { minutes: 1, hours: 60, days: 1440 }

/** Online window, fallback, click limit and password of a link. */
export function LinkAccessFields({
  draft,
  link,
  onChange,
}: {
  draft: LinkSettingsDraft
  /** The saved link, when editing one. */
  link?: UrlRecord
  onChange: (draft: LinkSettingsDraft) => void
}) {
  const id = useId()
  const [amount, setAmount] = useState("")
  const [unit, setUnit] = useState<keyof typeof UNITS>("hours")
  const set = (patch: Partial<LinkSettingsDraft>) =>
    onChange({ ...draft, ...patch })
  const stayOnline = (minutes: number) =>
    set({ onlineFor: minutes, activeFrom: "", expiresAt: "" })
  const custom = Math.round(Number(amount) * UNITS[unit])
  const always =
    draft.onlineFor === null && !draft.expiresAt && !draft.activeFrom
  const running =
    draft.onlineFor === null &&
    !!draft.expiresAt &&
    new Date(draft.expiresAt) > new Date()

  return (
    <div className="flex flex-col gap-4 rounded-md border p-3">
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium" id={`${id}-online`}>
          Online for
        </span>
        {/* Every button is always here, so choosing one moves nothing. */}
        <fieldset
          className="grid grid-cols-5 gap-2"
          aria-labelledby={`${id}-online`}
        >
          <Button
            type="button"
            variant={always ? "default" : "outline"}
            className="px-0 max-sm:text-xs"
            aria-pressed={always}
            onClick={() =>
              set({ onlineFor: null, activeFrom: "", expiresAt: "" })
            }
          >
            Always
          </Button>
          {DURATIONS.map(([label, minutes]) => (
            <Button
              key={label}
              type="button"
              variant={draft.onlineFor === minutes ? "default" : "outline"}
              className="px-0 max-sm:text-xs"
              aria-pressed={draft.onlineFor === minutes}
              onClick={() => stayOnline(minutes)}
            >
              {label}
            </Button>
          ))}
        </fieldset>
        <div className="grid grid-cols-5 gap-2">
          <Input
            type="number"
            min={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="12"
            aria-label="Custom duration"
            className="col-span-2"
          />
          <Select
            value={unit}
            onValueChange={(next) => setUnit(next as keyof typeof UNITS)}
          >
            <SelectTrigger
              aria-label="Duration unit"
              className="col-span-2 w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.keys(UNITS).map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            className="px-0 max-sm:text-xs"
            disabled={!(custom >= 1)}
            onClick={() => stayOnline(custom)}
          >
            Set
          </Button>
        </div>
        {link?.expires_at && (
          <fieldset
            className="grid grid-cols-5 items-center gap-2"
            aria-label="Extend by"
          >
            <span className="text-xs text-muted-foreground">Extend by</span>
            {DURATIONS.map(([label, minutes]) => (
              <Button
                key={label}
                type="button"
                variant="outline"
                className="px-0 max-sm:text-xs"
                disabled={!running}
                onClick={() =>
                  set({
                    expiresAt: toLocalInput(
                      new Date(+new Date(draft.expiresAt) + minutes * 60_000)
                    ),
                  })
                }
              >
                +{label}
              </Button>
            ))}
          </fieldset>
        )}
        {link && (
          <Button
            type="button"
            variant={draft.onlineFor === 0 ? "destructive" : "outline"}
            aria-pressed={draft.onlineFor === 0}
            onClick={() => set({ onlineFor: 0, expiresAt: "" })}
          >
            Turn off now
          </Button>
        )}
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {draft.onlineFor === 0
            ? "The link goes offline when you save."
            : draft.onlineFor !== null
              ? `Online for ${formatMinutes(draft.onlineFor)}, starting when you save.`
              : always
                ? "Always online, unless you choose a duration or dates."
                : "Online between the dates below."}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-from`}>Active from</Label>
          <DateTimePicker
            id={`${id}-from`}
            placeholder="Right away"
            value={draft.activeFrom}
            onChange={(activeFrom) => set({ activeFrom })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-until`}>Expires</Label>
          <DateTimePicker
            id={`${id}-until`}
            placeholder="Never"
            defaultTime="23:59"
            value={draft.expiresAt}
            onChange={(expiresAt) => set({ expiresAt, onlineFor: null })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-clicks`}>Click limit</Label>
          <Input
            id={`${id}-clicks`}
            type="number"
            min={1}
            step={1}
            value={draft.maxClicks}
            onChange={(e) => set({ maxClicks: e.target.value })}
            placeholder="No limit (1 = one-time)"
          />
          {link?.max_clicks != null && (
            <p className="text-xs text-muted-foreground">
              {link.limited_clicks} of {link.max_clicks} used
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-password`}>Password</Label>
          <Input
            id={`${id}-password`}
            type="text"
            autoComplete="off"
            minLength={8}
            maxLength={128}
            value={draft.password}
            onChange={(e) =>
              set({ password: e.target.value, removePassword: false })
            }
            placeholder={
              link?.has_password && !draft.removePassword
                ? "Set (type to replace)"
                : "None"
            }
          />
          {link?.has_password && (
            <label
              htmlFor={`${id}-no-password`}
              className="flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <Checkbox
                id={`${id}-no-password`}
                checked={draft.removePassword}
                onCheckedChange={(checked) =>
                  set({ removePassword: checked === true, password: "" })
                }
              />
              Remove the password
            </label>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-fallback`}>Fallback destination</Label>
        <Input
          id={`${id}-fallback`}
          type="url"
          value={draft.fallbackUrl}
          onChange={(e) => set({ fallbackUrl: e.target.value })}
          placeholder="https://… (optional)"
        />
        <p className="text-xs text-muted-foreground">
          Where visitors go before the link starts, after it expires or when it
          runs out of clicks.
        </p>
      </div>
    </div>
  )
}
