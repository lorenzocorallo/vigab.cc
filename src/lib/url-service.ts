import { nanoid } from "nanoid"
import type { Pool, PoolClient } from "pg"
import { getPool } from "./db"
import {
  AliasStatsResult,
  type AliasStatsResult as AliasStatsResultType,
  type GetUrlsQueryParams,
  type PaginatedUrlsResponse,
  URLRecord,
  URLRecords,
  type UrlRecord,
} from "./schemas"
import { destinationSchema, newShortCodeValidator } from "./validations"

export interface ClickTarget {
  urlId: number
  aliasId: number | null
  originalUrl: string
}

/** Attempts at drawing an unused generated code before giving up. */
const GENERATED_CODE_ATTEMPTS = 5

export class UrlService {
  private pool: Pool
  private generateCode: () => string

  constructor(opts?: { pool?: Pool; generateCode?: () => string }) {
    this.pool = opts?.pool ?? getPool()
    this.generateCode = opts?.generateCode ?? (() => nanoid(8))
  }

  async createShortUrl(
    originalUrl: string,
    customShortCode?: string,
    aliases?: string[],
    tags?: string[]
  ): Promise<UrlRecord> {
    destinationSchema.parse(originalUrl)
    let shortCode: string
    if (customShortCode) {
      shortCode = newShortCodeValidator.parse(customShortCode)
      if (await this.codeExists(shortCode)) {
        throw new Error(
          "Short code already exists. Please choose a different one."
        )
      }
    } else {
      shortCode = await this.drawUnusedCode()
    }
    const sql = `INSERT INTO urls (original_url, short_code, is_custom)
       VALUES ($1, $2, $3) RETURNING *`
    const params = [originalUrl, shortCode, Boolean(customShortCode)]
    if (!aliases?.length && !tags?.length) {
      const result = await this.pool.query(sql, params)
      return this.parseRow({ ...result.rows[0], tags: [], aliases: [] })
    }
    const client = await this.pool.connect()
    try {
      await client.query("BEGIN")
      const {
        rows: [row],
      } = await client.query(sql, params)
      for (const alias of aliases ?? []) {
        await this.insertAlias(client, row.id, alias)
      }
      if (tags?.length) {
        await client.query(
          "INSERT INTO url_tags (url_id, tag_name) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING",
          [row.id, tags.map((tag) => tag.trim())]
        )
      }
      const result = await client.query(
        `SELECT u.*,
          ARRAY(SELECT tag_name FROM url_tags WHERE url_id=u.id ORDER BY tag_name) AS tags,
          ARRAY(SELECT alias_code FROM url_aliases WHERE url_id=u.id ORDER BY created_at,id) AS aliases
         FROM urls u WHERE id=$1`,
        [row.id]
      )
      const created = this.parseRow(result.rows[0])
      await client.query("COMMIT")
      return created
    } catch (error) {
      await client.query("ROLLBACK")
      throw error
    } finally {
      client.release()
    }
  }

  /** Draw generated codes until one is free in both urls and url_aliases. */
  private async drawUnusedCode(): Promise<string> {
    for (let attempt = 0; attempt < GENERATED_CODE_ATTEMPTS; attempt++) {
      const code = this.generateCode()
      if (!(await this.codeExists(code))) return code
    }
    throw new Error("Could not generate a unique short code. Please retry.")
  }

  /** Lightweight existence check across both primary codes and aliases. */
  async codeExists(code: string): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM urls WHERE short_code = $1
       UNION ALL
       SELECT 1 FROM url_aliases WHERE alias_code = $1
       LIMIT 1`,
      [code]
    )
    return result.rows.length > 0
  }

  /** Looks up a URL by its primary short_code OR an alias code */
  async getUrlByShortCode(shortCode: string): Promise<UrlRecord | null> {
    const result = await this.pool.query(
      `WITH matched AS (
         SELECT u.* FROM urls u WHERE u.short_code = $1
         UNION ALL
         SELECT u.* FROM url_aliases a
         INNER JOIN urls u ON u.id = a.url_id
         WHERE a.alias_code = $1
         LIMIT 1
       )
       SELECT m.*, t.tags, a.aliases
       FROM matched m
       LEFT JOIN (
         SELECT url_id, array_agg(tag_name ORDER BY tag_name) AS tags
         FROM url_tags
         WHERE url_id IN (SELECT id FROM matched)
         GROUP BY url_id
       ) t ON t.url_id = m.id
       LEFT JOIN (
         SELECT url_id, array_agg(alias_code ORDER BY created_at) AS aliases
         FROM url_aliases
         WHERE url_id IN (SELECT id FROM matched)
         GROUP BY url_id
       ) a ON a.url_id = m.id`,
      [shortCode]
    )
    if (!result.rows[0]) return null
    return this.parseRow(result.rows[0])
  }

  /**
   * Resolve a code to what a redirect needs: the destination plus the ids used
   * for analytics. `aliasId` is null when the code is the primary short_code.
   *
   * Uses `UNION ALL ... LIMIT 1` so Postgres hits the unique index on
   * `urls(short_code)` directly and skips `url_aliases` on primary-code hits,
   * or falls back to the unique index on `url_aliases(alias_code)` + PK join.
   */
  async resolveClickTarget(code: string): Promise<ClickTarget | null> {
    const result = await this.pool.query(
      `SELECT u.id AS url_id, NULL::integer AS alias_id, u.original_url
       FROM urls u
       WHERE u.short_code = $1
       UNION ALL
       SELECT u.id AS url_id, a.id AS alias_id, u.original_url
       FROM url_aliases a
       INNER JOIN urls u ON u.id = a.url_id
       WHERE a.alias_code = $1
       LIMIT 1`,
      [code]
    )
    const row = result.rows[0]
    if (!row) return null
    return {
      urlId: Number(row.url_id),
      aliasId: row.alias_id == null ? null : Number(row.alias_id),
      originalUrl: row.original_url,
    }
  }

  async getAllUrls(
    options: Partial<GetUrlsQueryParams>
  ): Promise<PaginatedUrlsResponse> {
    const {
      page = 1,
      limit = 10,
      search,
      sortBy = "created_at",
      customOnly = false,
      sortOrder = "desc",
      tag,
    } = options

    const sb = [
      "created_at",
      "updated_at",
      "click_count",
      "short_code",
    ].includes(sortBy)
      ? sortBy
      : "created_at"

    const dir = sortOrder === "asc" ? "ASC" : "DESC"
    const offset = (page - 1) * limit

    // Build dynamic WHERE clauses so Postgres can use indexes (idx_created_at,
    // idx_is_starred, idx_url_tags_tag_name) instead of generic `($1 OR ...)`
    // predicates.
    const conditions: string[] = []
    const filterParams: unknown[] = []

    if (search) {
      filterParams.push(`%${search}%`)
      const idx = filterParams.length
      conditions.push(
        `(u.original_url ILIKE $${idx} OR u.short_code ILIKE $${idx})`
      )
    }
    if (customOnly) {
      conditions.push("u.is_starred = TRUE")
    }
    if (tag) {
      filterParams.push(tag)
      const idx = filterParams.length
      conditions.push(
        `u.id IN (SELECT url_id FROM url_tags WHERE tag_name = $${idx})`
      )
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : ""
    const limitIdx = filterParams.length + 1
    const offsetIdx = filterParams.length + 2
    const pageParams = [...filterParams, limit, offset]

    // Fetch the page (with tags/aliases aggregated only for page IDs) and the
    // total count in parallel to preserve index-driven LIMIT scans.
    const [data, counts] = await Promise.all([
      this.pool.query(
        `WITH page AS (
           SELECT u.*
           FROM urls u
           ${whereClause}
           ORDER BY u.${sb} ${dir}
           LIMIT $${limitIdx} OFFSET $${offsetIdx}
         )
         SELECT p.*, t.tags, a.aliases
         FROM page p
         LEFT JOIN (
           SELECT url_id, array_agg(tag_name ORDER BY tag_name) AS tags
           FROM url_tags
           WHERE url_id IN (SELECT id FROM page)
           GROUP BY url_id
         ) t ON t.url_id = p.id
         LEFT JOIN (
           SELECT url_id, array_agg(alias_code ORDER BY created_at) AS aliases
           FROM url_aliases
           WHERE url_id IN (SELECT id FROM page)
           GROUP BY url_id
         ) a ON a.url_id = p.id
         ORDER BY p.${sb} ${dir}`,
        pageParams
      ),
      this.pool.query(
        `SELECT COUNT(*)::int AS count FROM urls u ${whereClause}`,
        filterParams
      ),
    ])

    const total = Number(counts.rows[0]?.count ?? 0)
    const urls = URLRecords.parse(data.rows.map((r) => this.normaliseRow(r)))

    return {
      urls,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    }
  }

  async updateUrl(
    shortCode: string,
    originalUrl: string
  ): Promise<UrlRecord | null> {
    destinationSchema.parse(originalUrl)
    const result = await this.pool.query(
      `UPDATE urls
       SET original_url = $1, updated_at = CURRENT_TIMESTAMP
       WHERE short_code = $2
       RETURNING *`,
      [originalUrl, shortCode]
    )
    if (!result.rows[0]) return null
    return this.attachMetadata(result.rows[0])
  }

  /** Partially update a URL — currently only is_starred */
  async patchUrl(
    shortCode: string,
    patch: { is_starred?: boolean }
  ): Promise<UrlRecord | null> {
    if (patch.is_starred === undefined) return this.getUrlByShortCode(shortCode)

    const result = await this.pool.query(
      `UPDATE urls
       SET is_starred = $1, updated_at = CURRENT_TIMESTAMP
       WHERE short_code = $2
       RETURNING *`,
      [patch.is_starred, shortCode]
    )
    if (!result.rows[0]) return null
    return this.attachMetadata(result.rows[0])
  }

  /**
   * Delete a URL by primary short_code and return every affected code
   * (`[shortCode, ...aliases]`) for cache invalidation, or `null` if not found.
   */
  async deleteUrlWithCodes(shortCode: string): Promise<string[] | null> {
    const client = await this.pool.connect()
    try {
      await client.query("BEGIN")
      const urlRes = await client.query(
        "SELECT id FROM urls WHERE short_code = $1 FOR UPDATE",
        [shortCode]
      )
      if (!urlRes.rows[0]) {
        await client.query("ROLLBACK")
        return null
      }
      const urlId: number = urlRes.rows[0].id
      const aliasRes = await client.query(
        "SELECT alias_code FROM url_aliases WHERE url_id = $1",
        [urlId]
      )
      await client.query("DELETE FROM urls WHERE id = $1", [urlId])
      await client.query("COMMIT")
      return [
        shortCode,
        ...aliasRes.rows.map((r: { alias_code: string }) => r.alias_code),
      ]
    } catch (e) {
      await client.query("ROLLBACK")
      throw e
    } finally {
      client.release()
    }
  }

  async deleteUrl(shortCode: string): Promise<boolean> {
    return (await this.deleteUrlWithCodes(shortCode)) !== null
  }

  /**
   * Fast PK-based click counter increment using the already-resolved target
   * from `resolveClickTarget`, avoiding redundant `short_code`/`alias_code`
   * lookups on every redirect.
   */
  async incrementClickCountByTarget(
    urlId: number,
    aliasId: number | null
  ): Promise<void> {
    if (aliasId === null) {
      await this.pool.query(
        `UPDATE urls
         SET click_count = click_count + 1, last_clicked_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [urlId]
      )
      return
    }

    await this.pool.query(
      `WITH updated AS (
         UPDATE urls SET click_count = click_count + 1, last_clicked_at = CURRENT_TIMESTAMP
         WHERE id = $1 RETURNING id
       )
       UPDATE url_aliases SET click_count = click_count + 1, last_clicked_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND url_id IN (SELECT id FROM updated)`,
      [urlId, aliasId]
    )
  }

  async incrementClickCount(shortCode: string): Promise<void> {
    const target = await this.resolveClickTarget(shortCode)
    if (!target) return
    await this.incrementClickCountByTarget(target.urlId, target.aliasId)
  }

  /** Returns all distinct tag names in use, sorted */
  async getAllTags(): Promise<string[]> {
    const result = await this.pool.query(
      "SELECT DISTINCT tag_name FROM url_tags ORDER BY tag_name"
    )
    return result.rows.map((r: { tag_name: string }) => r.tag_name)
  }

  // ── Tag methods ────────────────────────────────────────────────────────────

  async addTag(urlId: number, tagName: string): Promise<void> {
    await this.pool.query(
      "INSERT INTO url_tags (url_id, tag_name) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [urlId, tagName.trim()]
    )
  }

  async removeTag(urlId: number, tagName: string): Promise<boolean> {
    const result = await this.pool.query(
      "DELETE FROM url_tags WHERE url_id = $1 AND tag_name = $2",
      [urlId, tagName]
    )
    return (result.rowCount ?? 0) > 0
  }

  async getTagsForUrl(urlId: number): Promise<string[]> {
    const result = await this.pool.query(
      "SELECT tag_name FROM url_tags WHERE url_id = $1 ORDER BY tag_name",
      [urlId]
    )
    return result.rows.map((r: { tag_name: string }) => r.tag_name)
  }

  // ── Alias methods ──────────────────────────────────────────────────────────

  /**
   * Add an alias to a URL (merging an existing same-destination primary URL if
   * applicable). Returns every short code / alias whose cached target changed
   * so callers can invalidate them precisely.
   */
  async addAlias(urlId: number, aliasCode: string): Promise<string[]> {
    const client = await this.pool.connect()
    try {
      await client.query("BEGIN")
      const affectedCodes = await this.insertAlias(client, urlId, aliasCode)
      await client.query("COMMIT")
      return affectedCodes
    } catch (e) {
      await client.query("ROLLBACK")
      throw e
    } finally {
      client.release()
    }
  }

  private async insertAlias(
    client: PoolClient,
    urlId: number,
    aliasCode: string
  ) {
    newShortCodeValidator.parse(aliasCode)
    const affectedCodes = [aliasCode]
    // Lock both rows inside the transaction to prevent races
    const [currentRes, oldUrlRes] = await Promise.all([
      client.query(
        "SELECT original_url, last_clicked_at FROM urls WHERE id = $1 FOR UPDATE",
        [urlId]
      ),
      client.query(
        "SELECT id, original_url, click_count, last_clicked_at FROM urls WHERE short_code = $1 FOR UPDATE",
        [aliasCode]
      ),
    ])

    if (oldUrlRes.rows[0]?.id === urlId)
      throw new Error("Alias cannot match the primary code.")
    if (oldUrlRes.rows.length > 0) {
      // aliasCode exists as a primary short_code — verify destinations match
      if (currentRes.rows[0]?.original_url !== oldUrlRes.rows[0].original_url) {
        throw new Error(
          `"${aliasCode}" is already used as a short code pointing to a different URL.`
        )
      }

      const oldUrlId: number = oldUrlRes.rows[0].id
      const oldClickCount: number = oldUrlRes.rows[0].click_count
      const oldLastClickedAt: Date | null = oldUrlRes.rows[0].last_clicked_at

      // Guard against duplicate alias entry
      const inAliases = await client.query(
        "SELECT 1 FROM url_aliases WHERE alias_code = $1",
        [aliasCode]
      )
      if (inAliases.rows.length > 0)
        throw new Error(`Alias "${aliasCode}" already exists.`)

      // Compute direct clicks for the old primary code:
      // total clicks minus clicks already attributed to its aliases
      const aliasSumRes = await client.query(
        "SELECT COALESCE(SUM(click_count), 0) AS total FROM url_aliases WHERE url_id = $1",
        [oldUrlId]
      )
      const directClicks = Math.max(
        0,
        oldClickCount - Number(aliasSumRes.rows[0].total)
      )

      // Re-parent old URL's aliases to current URL and collect their codes
      // so cached redirect targets (whose urlId changed) are invalidated.
      const reparentedRes = await client.query(
        "UPDATE url_aliases SET url_id = $1 WHERE url_id = $2 RETURNING alias_code",
        [urlId, oldUrlId]
      )
      for (const row of reparentedRes.rows as { alias_code: string }[]) {
        affectedCodes.push(row.alias_code)
      }

      // Transfer tags (ignore duplicates)
      await client.query(
        `INSERT INTO url_tags (url_id, tag_name)
           SELECT $1::integer, tag_name FROM url_tags WHERE url_id = $2
           ON CONFLICT DO NOTHING`,
        [urlId, oldUrlId]
      )

      // Merge click count and keep the more recent last_clicked_at
      const currentLastClickedAt: Date | null =
        currentRes.rows[0]?.last_clicked_at ?? null
      const mergedLastClickedAt =
        currentLastClickedAt && oldLastClickedAt
          ? new Date(
              Math.max(
                new Date(currentLastClickedAt).getTime(),
                new Date(oldLastClickedAt).getTime()
              )
            )
          : (currentLastClickedAt ?? oldLastClickedAt)

      await client.query(
        `UPDATE urls
           SET click_count = click_count + $1,
               last_clicked_at = $2
           WHERE id = $3`,
        [oldClickCount, mergedLastClickedAt, urlId]
      )

      // Delete the old URL row (url_tags cascade; aliases already re-parented)
      await client.query("DELETE FROM urls WHERE id = $1", [oldUrlId])

      // Insert the alias seeded with the direct click history of the old primary code
      await client.query(
        "INSERT INTO url_aliases (url_id, alias_code, click_count, last_clicked_at) VALUES ($1, $2, $3, $4)",
        [urlId, aliasCode, directClicks, oldLastClickedAt]
      )
    } else {
      // Normal alias creation — aliasCode not in use as a primary short_code
      const inAliases = await client.query(
        "SELECT 1 FROM url_aliases WHERE alias_code = $1",
        [aliasCode]
      )
      if (inAliases.rows.length > 0)
        throw new Error(`Alias "${aliasCode}" already exists.`)

      await client.query(
        "INSERT INTO url_aliases (url_id, alias_code) VALUES ($1, $2)",
        [urlId, aliasCode]
      )
    }

    return affectedCodes
  }

  /**
   * Atomically promotes `aliasCode` to be the primary `short_code`, demoting
   * the current primary to an alias. Analytics scopes are re-mapped so
   * historical data stays attributed to the correct route.
   */
  async promoteAlias(
    urlId: number,
    aliasCode: string
  ): Promise<UrlRecord | null> {
    const client = await this.pool.connect()
    try {
      await client.query("BEGIN")

      const urlRes = await client.query(
        "SELECT short_code, click_count, last_clicked_at FROM urls WHERE id = $1 FOR UPDATE",
        [urlId]
      )
      if (!urlRes.rows[0]) {
        await client.query("ROLLBACK")
        return null
      }
      const {
        short_code: oldPrimary,
        click_count: totalClicks,
        last_clicked_at: urlLastClickedAt,
      } = urlRes.rows[0]

      const aliasRes = await client.query(
        "SELECT id FROM url_aliases WHERE url_id = $1 AND alias_code = $2 FOR UPDATE",
        [urlId, aliasCode]
      )
      if (!aliasRes.rows[0]) {
        await client.query("ROLLBACK")
        return null
      }
      const oldAliasId: number = aliasRes.rows[0].id

      // Direct clicks on the current primary = total – sum of all alias clicks
      const aliasRowsRes = await client.query(
        "SELECT click_count FROM url_aliases WHERE url_id = $1 FOR UPDATE",
        [urlId]
      )
      const aliasClicks = aliasRowsRes.rows.reduce(
        (total, alias) => total + Number(alias.click_count),
        0
      )
      const directClicks = Math.max(0, Number(totalClicks) - aliasClicks)

      // Demote current primary: insert it as a new alias
      const newAliasRes = await client.query(
        `INSERT INTO url_aliases (url_id, alias_code, click_count, last_clicked_at)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [urlId, oldPrimary, directClicks, urlLastClickedAt]
      )
      const newAliasId: number = newAliasRes.rows[0].id

      // Reroute analytics: old primary scope (0) → new alias id
      for (const table of [
        "click_analytics_buckets",
        "click_country_analytics",
        "daily_unique_click_dedup",
      ]) {
        await client.query(
          `UPDATE ${table} SET alias_id = $1 WHERE url_id = $2 AND alias_id = 0`,
          [newAliasId, urlId]
        )
      }

      // Reroute analytics: old alias id → primary scope (0)
      for (const table of [
        "click_analytics_buckets",
        "click_country_analytics",
        "daily_unique_click_dedup",
      ]) {
        await client.query(
          `UPDATE ${table} SET alias_id = 0 WHERE url_id = $1 AND alias_id = $2`,
          [urlId, oldAliasId]
        )
      }

      // Remove the promoted alias entry and update the primary code
      await client.query("DELETE FROM url_aliases WHERE id = $1", [oldAliasId])
      await client.query(
        "UPDATE urls SET short_code = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
        [aliasCode, urlId]
      )

      await client.query("COMMIT")
    } catch (e) {
      await client.query("ROLLBACK")
      throw e
    } finally {
      client.release()
    }
    return this.getUrlByShortCode(aliasCode)
  }

  async removeAlias(urlId: number, aliasCode: string): Promise<boolean> {
    const result = await this.pool.query(
      "DELETE FROM url_aliases WHERE url_id = $1 AND alias_code = $2",
      [urlId, aliasCode]
    )
    return (result.rowCount ?? 0) > 0
  }

  async getAliasesForUrl(urlId: number): Promise<string[]> {
    const result = await this.pool.query(
      "SELECT alias_code FROM url_aliases WHERE url_id = $1 ORDER BY created_at",
      [urlId]
    )
    return result.rows.map((r: { alias_code: string }) => r.alias_code)
  }

  async getAliasStats(urlId: number): Promise<AliasStatsResultType> {
    const [urlRes, aliasRes] = await Promise.all([
      this.pool.query(
        "SELECT click_count, last_clicked_at FROM urls WHERE id = $1",
        [urlId]
      ),
      this.pool.query(
        "SELECT alias_code, click_count, last_clicked_at, created_at FROM url_aliases WHERE url_id = $1 ORDER BY created_at",
        [urlId]
      ),
    ])
    return AliasStatsResult.parse({
      urlClickCount: urlRes.rows[0]?.click_count ?? 0,
      urlLastClickedAt: urlRes.rows[0]?.last_clicked_at ?? null,
      aliases: aliasRes.rows,
    })
  }

  async renameShortCode(
    oldCode: string,
    newCode: string
  ): Promise<UrlRecord | null> {
    newShortCodeValidator.parse(newCode)
    if (newCode === oldCode) return this.getUrlByShortCode(oldCode)
    const [inUrls, inAliases] = await Promise.all([
      this.pool.query("SELECT 1 FROM urls WHERE short_code = $1", [newCode]),
      this.pool.query("SELECT url_id FROM url_aliases WHERE alias_code = $1", [
        newCode,
      ]),
    ])
    if (inUrls.rows.length > 0) {
      throw new Error(`"${newCode}" is already used as a short code.`)
    }
    if (inAliases.rows.length > 0) {
      const isOwnAlias =
        inAliases.rows[0].url_id ===
        (
          await this.pool.query("SELECT id FROM urls WHERE short_code = $1", [
            oldCode,
          ])
        ).rows[0]?.id
      throw new Error(
        isOwnAlias
          ? `"${newCode}" is already one of this URL's aliases. Use "set as primary" on that alias to swap.`
          : `"${newCode}" is already used as an alias.`
      )
    }
    const result = await this.pool.query(
      "UPDATE urls SET short_code = $1, updated_at = CURRENT_TIMESTAMP WHERE short_code = $2 RETURNING *",
      [newCode, oldCode]
    )
    if (!result.rows[0]) return null
    return this.attachMetadata(result.rows[0])
  }

  async getAliasRow(
    urlId: number,
    aliasCode: string
  ): Promise<{
    id: number
    url_id: number
    alias_code: string
    created_at: Date
  } | null> {
    const result = await this.pool.query(
      "SELECT * FROM url_aliases WHERE url_id = $1 AND alias_code = $2",
      [urlId, aliasCode]
    )
    return result.rows[0] ?? null
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private normaliseRow(row: Record<string, unknown>) {
    return {
      ...row,
      tags: row.tags ?? [],
      aliases: row.aliases ?? [],
      last_clicked_at: row.last_clicked_at ?? null,
    }
  }

  private parseRow(row: Record<string, unknown>): UrlRecord {
    return URLRecord.parse(this.normaliseRow(row))
  }

  private async attachMetadata(
    row: Record<string, unknown>
  ): Promise<UrlRecord> {
    const id = row.id as number
    const [tags, aliases] = await Promise.all([
      this.getTagsForUrl(id),
      this.getAliasesForUrl(id),
    ])
    return URLRecord.parse({ ...row, tags, aliases })
  }
}

export const urlService = new UrlService()
