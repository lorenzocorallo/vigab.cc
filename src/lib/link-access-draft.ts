import type { UrlRecord } from "./schemas"
import {
  isSafeHttpUrl,
  type LinkSettingsInput,
  type LinkTarget,
} from "./validations"

/** One rule in the form. `countries` is what was typed, e.g. "IT, CH". */
export type TargetDraft = {
  key: string
  countries: string
  devices: LinkTarget["devices"]
  url: string
}

/** Form state of the link settings. Dates are `datetime-local` values. */
export type LinkSettingsDraft = {
  activeFrom: string
  expiresAt: string
  /** Minutes to stay online, counted from saving. 0 turns the link off. */
  onlineFor: number | null
  fallbackUrl: string
  maxClicks: string
  password: string
  removePassword: boolean
  ogTitle: string
  ogDescription: string
  ogImage: string
  targets: TargetDraft[]
}

export function toLocalInput(date: Date | null): string {
  if (!date) return ""
  const local = new Date(+date - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

export function accessDraft(link?: UrlRecord): LinkSettingsDraft {
  return {
    activeFrom: toLocalInput(link?.active_from ?? null),
    expiresAt: toLocalInput(link?.expires_at ?? null),
    onlineFor: null,
    fallbackUrl: link?.fallback_url ?? "",
    maxClicks: link?.max_clicks?.toString() ?? "",
    password: "",
    removePassword: false,
    ogTitle: link?.og_title ?? "",
    ogDescription: link?.og_description ?? "",
    ogImage: link?.og_image ?? "",
    targets: (link?.targets ?? []).map(
      ({ countries, devices, url }, index) => ({
        key: String(index),
        countries: countries.join(", "),
        devices,
        url,
      })
    ),
  }
}

const countryCodes = (typed: string) =>
  typed
    .toUpperCase()
    .split(/[\s,;]+/)
    .filter(Boolean)

/** What is missing in a rule before it can be saved. */
export function targetProblem({
  countries,
  devices,
  url,
}: TargetDraft): string | null {
  const codes = countryCodes(countries)
  if (codes.some((code) => !/^[A-Z]{2}$/.test(code)))
    return "Use two-letter country codes, like IT."
  if (!codes.length && !devices.length)
    return "Choose at least one country or device."
  return isSafeHttpUrl(url.trim()) ? null : "Enter where these visitors go."
}

const toTargets = (drafts: TargetDraft[]): LinkTarget[] =>
  drafts.map(({ countries, devices, url }) => ({
    countries: countryCodes(countries),
    devices,
    url: url.trim(),
  }))

/** Only the settings that differ, so an unrelated save never rewrites them. */
export function accessChanges(
  draft: LinkSettingsDraft,
  saved: LinkSettingsDraft = accessDraft()
): LinkSettingsInput {
  const date = (value: string) => (value ? new Date(value).toISOString() : null)
  const changes: LinkSettingsInput = {}
  if (draft.activeFrom !== saved.activeFrom)
    changes.active_from = date(draft.activeFrom)
  if (draft.onlineFor !== null) changes.expires_in_minutes = draft.onlineFor
  else if (draft.expiresAt !== saved.expiresAt)
    changes.expires_at = date(draft.expiresAt)
  if (draft.fallbackUrl.trim() !== saved.fallbackUrl)
    changes.fallback_url = draft.fallbackUrl.trim() || null
  if (draft.maxClicks !== saved.maxClicks)
    changes.max_clicks = draft.maxClicks ? Number(draft.maxClicks) : null
  if (draft.password) changes.password = draft.password
  else if (draft.removePassword) changes.password = null
  for (const [name, field] of [
    ["og_title", "ogTitle"],
    ["og_description", "ogDescription"],
    ["og_image", "ogImage"],
  ] as const)
    if (draft[field].trim() !== saved[field])
      changes[name] = draft[field].trim() || null
  const targets = toTargets(draft.targets)
  if (JSON.stringify(targets) !== JSON.stringify(toTargets(saved.targets)))
    changes.targets = targets
  return changes
}

export function formatMinutes(minutes: number): string {
  const [value, unit] =
    minutes % 1440 === 0
      ? [minutes / 1440, "day"]
      : minutes % 60 === 0
        ? [minutes / 60, "hour"]
        : [minutes, "minute"]
  return `${value} ${unit}${value === 1 ? "" : "s"}`
}

/** Changes as form fields, named the way conform reads nested values. */
export function formFields(value: unknown, name = ""): [string, string][] {
  if (Array.isArray(value))
    return value.flatMap((item, i) => formFields(item, `${name}[${i}]`))
  if (value !== null && typeof value === "object")
    return Object.entries(value).flatMap(([key, item]) =>
      formFields(item, name ? `${name}.${key}` : key)
    )
  return value == null ? [] : [[name, String(value)]]
}
