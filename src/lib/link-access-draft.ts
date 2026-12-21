import type { UrlRecord } from "./schemas"
import type { LinkAccessInput } from "./validations"

/** Form state of the access settings. Dates are `datetime-local` values. */
export type LinkAccessDraft = {
  activeFrom: string
  expiresAt: string
  /** Minutes to stay online, counted from saving. 0 turns the link off. */
  onlineFor: number | null
  fallbackUrl: string
  maxClicks: string
  password: string
  removePassword: boolean
}

export function toLocalInput(date: Date | null): string {
  if (!date) return ""
  const local = new Date(+date - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

export function accessDraft(link?: UrlRecord): LinkAccessDraft {
  return {
    activeFrom: toLocalInput(link?.active_from ?? null),
    expiresAt: toLocalInput(link?.expires_at ?? null),
    onlineFor: null,
    fallbackUrl: link?.fallback_url ?? "",
    maxClicks: link?.max_clicks?.toString() ?? "",
    password: "",
    removePassword: false,
  }
}

/** Only the settings that differ, so an unrelated save never rewrites them. */
export function accessChanges(
  draft: LinkAccessDraft,
  saved: LinkAccessDraft = accessDraft()
): LinkAccessInput {
  const date = (value: string) => (value ? new Date(value).toISOString() : null)
  const changes: LinkAccessInput = {}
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
