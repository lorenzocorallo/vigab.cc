import { parseCsv, toCsv, unescapeFormula } from "./csv"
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
      "og_title",
      "og_description",
      "og_image",
      "targets",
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
      link.og_title,
      link.og_description,
      link.og_image,
      link.targets.length ? JSON.stringify(link.targets) : null,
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
  ogtitle: "og_title",
  ogdescription: "og_description",
  ogimage: "og_image",
  targets: "targets",
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

export type ImportRow = { line: number } & (
  | { input: CreateUrlInput }
  | { error: string }
)

/**
 * Validate every row. Unknown columns are ignored; an export can be imported.
 * Links whose protection the export cannot carry are errors, never open links.
 */
export function parseLinksCsv(csv: string): ImportRow[] {
  const [header, ...rows] = parseCsv(csv)
  const names = (header?.cells ?? []).map((name) =>
    name.toLowerCase().replace(/[\s_-]/g, "")
  )
  const fields = names.map((name) => COLUMNS[name])
  const hasPassword = names.indexOf("haspassword")
  const limitedClicks = names.indexOf("limitedclicks")
  if (!fields.includes("url"))
    throw new Error('The first row must name the columns, with at least "url".')
  if (rows.length > MAX_IMPORT_ROWS)
    throw new Error(`Import at most ${MAX_IMPORT_ROWS} links at a time.`)

  return rows.map(({ line, cells }) => {
    const input: Record<string, unknown> = {}
    for (const [index, field] of fields.entries()) {
      const cell = cells[index] ?? ""
      // Exports have no passwords, so an apostrophe there is part of one.
      const value = (field === "password" ? cell : unescapeFormula(cell)).trim()
      if (!field || !value) continue
      if (field === "aliases" || field === "tags")
        input[field] = value
          .split(LIST)
          .map((item) => item.trim())
          .filter(Boolean)
      else if (field === "targets") input[field] = parseJson(value)
      else input[field] = field === "max_clicks" ? Number(value) : value
    }
    const parsed = createUrlSchema.safeParse(input)
    if (!parsed.success) {
      const [issue] = parsed.error.issues
      return { line, error: `${issue.path[0] ?? "row"}: ${issue.message}` }
    }
    const { password, max_clicks } = parsed.data
    // Excel translates "true", so only a known "no" means no password.
    if (
      !password &&
      !/^(false|falso|no|0)?$/i.test(cells[hasPassword]?.trim() ?? "")
    )
      return {
        line,
        error:
          "This link had a password. Fill in a password column, or clear has_password to import it without one.",
      }
    if (max_clicks && Number(cells[limitedClicks]) >= max_clicks)
      return {
        line,
        error:
          "This link has used up its clicks. Raise max_clicks, or clear limited_clicks to start again.",
      }
    return { line, input: parsed.data }
  })
}
