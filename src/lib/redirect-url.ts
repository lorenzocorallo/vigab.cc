import type { Device } from "./click-dimensions"
import type { LinkTarget } from "./validations"

/** Values of our own `?src=` marker: where a click on a short link comes from. */
export const CLICK_SOURCES = ["bio", "qr"] as const
export type ClickSource = (typeof CLICK_SOURCES)[number]

export function clickSource(params: URLSearchParams): ClickSource | null {
  const src = params.get("src")
  return CLICK_SOURCES.find((source) => source === src) ?? null
}

/** Destination for a visitor: the first rule that matches, or the default. */
export function pickDestination(
  link: { originalUrl: string; targets?: readonly LinkTarget[] },
  visitor: { country: string; device: Device }
): string {
  const target = link.targets?.find(
    ({ countries, devices }) =>
      (!countries.length || countries.includes(visitor.country)) &&
      (!devices.length ||
        (devices as readonly string[]).includes(visitor.device))
  )
  return target?.url ?? link.originalUrl
}

/**
 * Forward the query string of a short URL to its destination, except for our
 * own `src` marker. A forwarded parameter replaces the one with the same name.
 */
export function forwardQuery(
  destination: string,
  params: URLSearchParams
): string {
  const url = new URL(destination)
  const extra = new URLSearchParams(params)
  if (clickSource(extra)) extra.delete("src")
  const names = [...new Set(extra.keys())]
  if (!names.length) return url.href

  if (names.some((name) => url.searchParams.has(name)))
    for (const name of names) url.searchParams.delete(name)
  // Appending keeps the exact encoding of the existing query.
  url.search = [url.search.slice(1), extra.toString()].filter(Boolean).join("&")
  return url.href
}

export const UTM_FIELDS = [
  "source",
  "medium",
  "campaign",
  "term",
  "content",
] as const
export type UtmField = (typeof UTM_FIELDS)[number]

/** The utm_* values of a URL, or null while it is not a valid HTTP URL. */
export function readUtm(raw: string): Record<UtmField, string> | null {
  if (!/^https?:\/\//i.test(raw) || !URL.canParse(raw)) return null
  const { searchParams } = new URL(raw)
  return Object.fromEntries(
    UTM_FIELDS.map((field) => [field, searchParams.get(`utm_${field}`) ?? ""])
  ) as Record<UtmField, string>
}

export function writeUtm(raw: string, field: UtmField, value: string): string {
  const url = new URL(raw)
  if (value) url.searchParams.set(`utm_${field}`, value)
  else url.searchParams.delete(`utm_${field}`)
  return url.href
}
