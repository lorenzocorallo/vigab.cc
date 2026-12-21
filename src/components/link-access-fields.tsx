"use client"

import { useId, useState } from "react"
import {
  formatMinutes,
  type LinkSettingsDraft,
  toLocalInput,
} from "@/lib/link-access-draft"
import type { UrlRecord } from "@/lib/schemas"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { Label } from "./ui/label"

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
  const running =
    draft.onlineFor === null &&
    !!draft.expiresAt &&
    new Date(draft.expiresAt) > new Date()

  return (
    <div className="flex flex-col gap-4 rounded-md border p-3">
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium" id={`${id}-online`}>
          Online from now for
        </span>
        <fieldset
          className="flex flex-wrap items-center gap-2"
          aria-labelledby={`${id}-online`}
        >
          {DURATIONS.map(([label, minutes]) => (
            <Button
              key={label}
              type="button"
              size="sm"
              variant={draft.onlineFor === minutes ? "default" : "outline"}
              aria-pressed={draft.onlineFor === minutes}
              onClick={() => stayOnline(minutes)}
            >
              {label}
            </Button>
          ))}
          <div className="flex items-center gap-1">
            <Input
              type="number"
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="12"
              aria-label="Custom duration"
              className="h-8 w-16"
            />
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as keyof typeof UNITS)}
              aria-label="Duration unit"
              className="h-8 rounded-md border bg-background px-2 text-sm"
            >
              {Object.keys(UNITS).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!(custom >= 1)}
              onClick={() => stayOnline(custom)}
            >
              Set
            </Button>
          </div>
        </fieldset>
        {running && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Extend by</span>
            {DURATIONS.map(([label, minutes]) => (
              <Button
                key={label}
                type="button"
                size="sm"
                variant="ghost"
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
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {(draft.onlineFor !== null ||
            draft.expiresAt ||
            draft.activeFrom) && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                set({ onlineFor: null, activeFrom: "", expiresAt: "" })
              }
            >
              Always online
            </Button>
          )}
          {link && (
            <Button
              type="button"
              size="sm"
              variant={draft.onlineFor === 0 ? "destructive" : "ghost"}
              aria-pressed={draft.onlineFor === 0}
              onClick={() => set({ onlineFor: 0, expiresAt: "" })}
            >
              Turn off now
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {draft.onlineFor === 0
            ? "The link goes offline when you save."
            : draft.onlineFor !== null
              ? `Online for ${formatMinutes(draft.onlineFor)}, starting when you save.`
              : !draft.expiresAt && !draft.activeFrom
                ? "Always online, unless you choose a duration or dates."
                : "Online between the dates below."}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-from`}>Active from</Label>
          <Input
            id={`${id}-from`}
            type="datetime-local"
            value={draft.activeFrom}
            onChange={(e) => set({ activeFrom: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-until`}>Expires</Label>
          <Input
            id={`${id}-until`}
            type="datetime-local"
            value={draft.expiresAt}
            onChange={(e) =>
              set({ expiresAt: e.target.value, onlineFor: null })
            }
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
            minLength={4}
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
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={draft.removePassword}
                onChange={(e) =>
                  set({ removePassword: e.target.checked, password: "" })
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
