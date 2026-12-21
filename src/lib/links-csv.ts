import { parseCsv, toCsv } from "./csv"
import type { UrlRecord } from "./schemas"
import { type CreateUrlInput, createUrlSchema } from "./validations"

export const MAX_IMPORT_ROWS = 500

/** Separates several aliases or tags inside one cell. */
const LIST = "|"

export function linksToCsv(links: readonly UrlRecord[], domain: string) {
  return toCsv(
    [
      "short_code",
      "url",
      "short_url",
      "aliases",
      "tags",
      "is_starred",
      "clicks",
      "last_clicked_at",
      "created_at",
      "active_from",
      "expires_at",
      "fallback_url",
      "max_clicks",
      "limited_clicks",
      "has_password",
    ],
    links.map((link) => [
      link.short_code,
      link.original_url,
      `https://${domain}/${link.short_code}`,
      link.aliases.join(LIST),
      link.tags.join(LIST),
      link.is_starred,
      link.click_count,
      link.last_clicked_at,
      link.created_at,
      link.active_from,
      link.expires_at,
      link.fallback_url,
      link.max_clicks,
      link.limited_clicks,
      link.has_password,
    ])
  )
}

// Column names we accept, compared without case, spaces, "_" and "-".
const COLUMNS: Record<string, keyof CreateUrlInput> = {
  url: "url",
  originalurl: "url",
  longurl: "url",
  destination: "url",
  shortcode: "shortCode",
  code: "shortCode",
  slug: "shortCode",
  aliases: "aliases",
  tags: "tags",
  activefrom: "active_from",
  expiresat: "expires_at",
  fallbackurl: "fallback_url",
  maxclicks: "max_clicks",
  password: "password",
}

export type ImportRow = { line: number } & (
  | { input: CreateUrlInput }
  | { error: string }
)

/** Validate every row. Unknown columns are ignored; an export can be imported. */
export function parseLinksCsv(csv: string): ImportRow[] {
  const [header, ...rows] = parseCsv(csv)
  const fields = (header?.cells ?? []).map(
    (name) => COLUMNS[name.toLowerCase().replace(/[\s_-]/g, "")]
  )
  if (!fields.includes("url"))
    throw new Error('The first row must name the columns, with at least "url".')
  if (rows.length > MAX_IMPORT_ROWS)
    throw new Error(`Import at most ${MAX_IMPORT_ROWS} links at a time.`)

  return rows.map(({ line, cells }) => {
    const input: Record<string, unknown> = {}
    for (const [index, field] of fields.entries()) {
      const value = cells[index]?.trim()
      if (!field || !value) continue
      if (field === "aliases" || field === "tags")
        input[field] = value
          .split(LIST)
          .map((item) => item.trim())
          .filter(Boolean)
      else input[field] = field === "max_clicks" ? Number(value) : value
    }
    const parsed = createUrlSchema.safeParse(input)
    if (parsed.success) return { line, input: parsed.data }
    const [issue] = parsed.error.issues
    return { line, error: `${issue.path[0] ?? "row"}: ${issue.message}` }
  })
}
