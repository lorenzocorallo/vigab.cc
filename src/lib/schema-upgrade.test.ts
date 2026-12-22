import { readFileSync } from "node:fs"
import type { Pool } from "pg"
import { beforeEach, describe, expect, it } from "vitest"
import {
  AnalyticsService,
  LINK_SCOPE,
  PRIMARY_SCOPE,
} from "./analytics-service"
import { DATABASE_BOOTSTRAP_SQL } from "./db-schema"
import {
  OLD_MOVE_ANALYTICS,
  OLD_RECORD_CLICK,
} from "./test-fixtures/statements-fa238ae"
import { resetDatabase } from "./test-postgres"
import { UrlService } from "./url-service"

/** The schema of databases that were last migrated at commit fa238ae. */
const OLD_SCHEMA = readFileSync(
  new URL("./test-fixtures/schema-fa238ae.sql", import.meta.url),
  "utf8"
)

const DAY = "2026-07-18"
const AT = new Date(`${DAY}T10:30:00Z`)
const HASH = "a".repeat(64)

/** The number of rows and the summed counters of every analytics table. */
async function totals(pool: Pool) {
  const { rows } = await pool.query(
    `SELECT
       (SELECT COUNT(*)::int FROM click_analytics_buckets) AS buckets,
       (SELECT SUM(clicks_count)::int FROM click_analytics_buckets) AS clicks,
       (SELECT SUM(unique_estimated_count)::int FROM click_analytics_buckets) AS uniques,
       (SELECT SUM(clicks_count)::int FROM click_country_analytics) AS countries,
       (SELECT SUM(clicks_count)::int FROM click_dimension_analytics) AS dimensions,
       (SELECT COUNT(*)::int FROM daily_unique_click_dedup) AS hashes,
       (SELECT SUM(views_count)::int FROM bio_page_views) AS views,
       (SELECT COUNT(*)::int FROM bio_page_view_dedup) AS view_hashes`
  )
  return rows[0]
}

describe("bootstrap of an existing database", () => {
  let pool: Pool
  let keepId: number
  let absorbedId: number

  beforeEach(async () => {
    pool = await resetDatabase(OLD_SCHEMA)
    const urls = await pool.query<{ id: number }>(
      `INSERT INTO urls (short_code, original_url, click_count, tag, last_clicked_at)
       VALUES ('keep', 'https://example.com', 5, 'work', '${AT.toISOString()}'),
              ('absorbed', 'https://example.com', 5, NULL, NULL)
       RETURNING id`
    )
    keepId = urls.rows[0].id
    absorbedId = urls.rows[1].id
    await pool.query(
      `INSERT INTO url_aliases (url_id, alias_code, click_count)
       VALUES ($1, 'kid', 2)`,
      [absorbedId]
    )
    for (const urlId of [keepId, absorbedId]) {
      await pool.query(
        `INSERT INTO click_analytics_buckets
           (url_id, alias_id, bucket_type, bucket_start, clicks_count, unique_estimated_count)
         SELECT $1, alias_id, kind, start_at::timestamptz, 5, 1
         FROM (VALUES (-1), (0)) s(alias_id)
         CROSS JOIN (VALUES ('hour', '${DAY}T10:00:00Z'), ('day', '${DAY}T00:00:00Z'),
                            ('month', '2026-07-01T00:00:00Z')) b(kind, start_at)`,
        [urlId]
      )
      await pool.query(
        `INSERT INTO click_country_analytics
           (url_id, alias_id, bucket_date, country_code, clicks_count)
         VALUES ($1, -1, '${DAY}', 'IT', 5), ($1, 0, '${DAY}', 'IT', 5)`,
        [urlId]
      )
      await pool.query(
        `INSERT INTO click_dimension_analytics
         VALUES ($1, -1, '${DAY}', 'device', 'Mobile', 5),
                ($1, 0, '${DAY}', 'device', 'Mobile', 5)`,
        [urlId]
      )
      await pool.query(
        `INSERT INTO daily_unique_click_dedup
           (url_id, alias_id, bucket_date, daily_visitor_hash)
         VALUES ($1, -1, '${DAY}', '${HASH}'), ($1, 0, '${DAY}', '${HASH}')`,
        [urlId]
      )
    }
    await pool.query(
      `INSERT INTO bio_pages (is_root, display_name) VALUES (TRUE, 'A')`
    )
    await pool.query(
      `INSERT INTO bio_page_views SELECT id, '${DAY}', 4, 1 FROM bio_pages`
    )
    await pool.query(
      `INSERT INTO bio_page_view_dedup SELECT id, '${DAY}', '${HASH}' FROM bio_pages`
    )
  })

  it("keeps the data, and clicks, merges and statistics still work", async () => {
    const before = await totals(pool)
    await pool.query(DATABASE_BOOTSTRAP_SQL)
    await pool.query(DATABASE_BOOTSTRAP_SQL)
    expect(await totals(pool)).toEqual(before)

    const analytics = new AnalyticsService({ pool, secret: "test" })
    const click = { ip: "1.1.1.1", userAgent: "Firefox", country: "IT", at: AT }
    for (const urlId of [keepId, absorbedId])
      await analytics.recordClick({ ...click, urlId, aliasId: PRIMARY_SCOPE })
    await analytics.recordBioViewSafely({ ...click, pageId: 1 })
    expect(await analytics.getBioStats(30, AT)).toMatchObject({
      views: 5,
      unique_views: 2,
    })

    const urls = new UrlService({ pool })
    await urls.addAlias(keepId, "absorbed")
    expect(await urls.getUrlByShortCode("kid")).toMatchObject({
      short_code: "keep",
      click_count: 10,
      tags: ["work"],
      last_clicked_at: AT,
    })
    const result = await analytics.getAnalytics("absorbed", AT)
    const scope = (key: string) => result?.scopes.find((s) => s.key === key)
    expect(scope("link")).toMatchObject({
      aliasId: LINK_SCOPE,
      totalClicks: 12,
      uniqueToday: 4,
      countries: [{ countryCode: "IT", clicks: 12 }],
    })
    expect(scope("primary")?.totalClicks).toBe(6)
    expect(scope("absorbed")?.totalClicks).toBe(6)
    expect(await analytics.getExportRows("keep")).not.toEqual([])
    expect(
      await analytics.purgeExpiredDedup({ at: new Date("2026-07-20") })
    ).toBeGreaterThan(0)
  })

  it("ends up with the columns and indexes of a new database", async () => {
    const columns = async (on: Pool) =>
      (
        await on.query(
          `SELECT table_name, column_name, column_default, is_nullable, data_type
           FROM information_schema.columns WHERE table_schema = 'public'
           ORDER BY table_name, column_name`
        )
      ).rows
    const indexes = async (on: Pool) =>
      (
        await on.query(
          "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexdef"
        )
      ).rows.map((row) => row.indexdef as string)
    await pool.query(DATABASE_BOOTSTRAP_SQL)
    const upgraded = [await columns(pool), await indexes(pool)]
    const fresh = await resetDatabase()
    expect(upgraded).toEqual([await columns(fresh), await indexes(fresh)])

    const text = upgraded[1].join("\n")
    expect(text).not.toMatch(
      /idx_click_count|idx_click_buckets_url|idx_click_country_url/
    )
    // These serve the lookups and cascading deletes by url_id.
    expect(text).toContain("(url_id, alias_id, bucket_type, bucket_start)")
    expect(text).toContain("(url_id, alias_id, bucket_date, country_code)")
  })

  it.each([
    ["an upgraded database", OLD_SCHEMA],
    ["a new database", DATABASE_BOOTSTRAP_SQL],
  ])("lets the previous release record and merge on %s", async (_, schema) => {
    pool = await resetDatabase(schema)
    await pool.query(DATABASE_BOOTSTRAP_SQL)
    await pool.query(
      `INSERT INTO urls (short_code, original_url)
       VALUES ('keep', 'https://example.com'), ('absorbed', 'https://example.com')`
    )
    const click = (urlId: number) =>
      pool.query(OLD_RECORD_CLICK, [
        urlId,
        [PRIMARY_SCOPE, LINK_SCOPE],
        [HASH, HASH],
        DAY,
        "IT",
        ...["hour", new Date(`${DAY}T10:00:00Z`)],
        ...["day", new Date(`${DAY}T00:00:00Z`)],
        ...["month", new Date("2026-07-01T00:00:00Z")],
        "Mobile",
        "example.org",
      ])
    // Both the inserting and the updating branch of each upsert.
    for (const urlId of [1, 1, 2, 2]) await click(urlId)
    for (const statement of OLD_MOVE_ANALYTICS)
      await pool.query(statement, [2, 1, 7])

    const analytics = new AnalyticsService({ pool, secret: "test" })
    const link = (await analytics.getAnalytics("keep", AT))?.scopes[0]
    expect(link).toMatchObject({
      aliasId: LINK_SCOPE,
      totalClicks: 4,
      uniqueToday: 2,
      countries: [{ countryCode: "IT", clicks: 4 }],
      referrers: [{ value: "example.org", clicks: 4 }],
    })
  })
})
