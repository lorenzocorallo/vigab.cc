import type { UrlRecord } from "./schemas"
import type { LinkAccessInput } from "./validations"

/** The dates of a link contradict each other. */
export class LinkWindowError extends Error {}

/** Rules a redirect has to check. Only present on links that have some. */
export interface LinkAccess {
  activeFrom: string | null
  expiresAt: string | null
  fallbackUrl: string | null
  /** The link has a click limit: take a click with `consumeLimitedClick`. */
  limited: boolean
  /** The link has a password: check it with `checkPassword`. */
  protected: boolean
}

/** One failed check can be a short outage, so it takes two days in a row. */
export const BROKEN_AFTER = 2

export function isBroken(link: Pick<UrlRecord, "check_failures">) {
  return link.check_failures >= BROKEN_AFTER
}

type LinkWindow = { active_from: Date | null; expires_at: Date | null }

export type LinkState = "scheduled" | "online" | "expired" | "used-up"

/**
 * Whether a link is online at `now`. The expiry instant itself is already
 * offline. Compute this per request: the cached target only holds the dates.
 */
export function windowState(
  activeFrom: Date | string | null,
  expiresAt: Date | string | null,
  now: Date
): Exclude<LinkState, "used-up"> {
  if (expiresAt && now >= new Date(expiresAt)) return "expired"
  if (activeFrom && now < new Date(activeFrom)) return "scheduled"
  return "online"
}

export function linkState(
  link: Pick<
    UrlRecord,
    "active_from" | "expires_at" | "max_clicks" | "limited_clicks"
  >,
  now = new Date()
): LinkState {
  const state = windowState(link.active_from, link.expires_at, now)
  if (state !== "expired" && link.max_clicks !== null)
    if (link.limited_clicks >= link.max_clicks) return "used-up"
  return state
}

/**
 * Apply a requested change to the current online window. `undefined` keeps a
 * date and `null` removes it. `expires_in_minutes` counts from now, or from
 * the activation date when that is still ahead; `0` turns the link off now.
 */
export function resolveLinkWindow(
  input: Pick<
    LinkAccessInput,
    "active_from" | "expires_at" | "expires_in_minutes"
  >,
  current: LinkWindow,
  now: Date
): LinkWindow {
  const pick = (value: Date | string | null | undefined, kept: Date | null) =>
    value === undefined ? kept : value ? new Date(value) : null
  let active_from = pick(input.active_from, current.active_from)
  let expires_at = pick(input.expires_at, current.expires_at)

  if (input.expires_in_minutes === 0) {
    if (active_from && active_from >= now) active_from = null
    expires_at = now
  } else if (input.expires_in_minutes !== undefined) {
    const start = active_from && active_from > now ? active_from : now
    expires_at = new Date(+start + input.expires_in_minutes * 60_000)
  }
  if (active_from && expires_at && expires_at <= active_from)
    throw new LinkWindowError("The link must expire after it becomes active.")
  return { active_from, expires_at }
}
