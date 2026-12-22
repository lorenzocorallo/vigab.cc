import type { Pool } from "pg"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  AnalyticsService,
  BIO_SCOPE,
  computeDailyVisitorHash,
  LINK_SCOPE,
  MAX_DAILY_VISITORS,
  PRIMARY_SCOPE,
  startDailyPurge,
} from "./analytics-service"
import type { AnalyticsResult } from "./schemas"
import { resetDatabase } from "./test-postgres"
import { UrlService } from "./url-service"

/** Find a scope by its alias_id, failing loudly if it's missing. */
function scopeOf(result: AnalyticsResult | null, aliasId: number) {
  const s = result?.scopes.find((x) => x.aliasId === aliasId)
  if (!s) throw new Error(`scope ${aliasId} not found`)
  return s
}

const SECRET = "test-analytics-secret-abcdefzz"
const RAW_IP = "203.0.113.7"
const RAW_UA = "Mozilla/5.0 (SecretDevice; rv:1.0) Gecko/20100101 Firefox/1.0"

async function setup() {
  const pool = await resetDatabase()
  const url = await pool.query(
    "INSERT INTO urls (short_code, original_url) VALUES ($1, $2) RETURNING id",
    ["abc", "https://example.com"]
  )
  const urlId: number = url.rows[0].id
  const alias = await pool.query(
    "INSERT INTO url_aliases (url_id, alias_code) VALUES ($1, $2) RETURNING id",
    [urlId, "myalias"]
  )
  const aliasId: number = alias.rows[0].id

  const service = new AnalyticsService({ pool, secret: SECRET })
  return { pool, service, urlId, aliasId }
}

const D1 = new Date("2026-07-18T10:30:00Z")
const D1_LATER = new Date("2026-07-18T22:00:00Z")
const D2 = new Date("2026-07-19T09:00:00Z")

describe("computeDailyVisitorHash", () => {
  it("is deterministic for identical inputs", () => {
    const a = computeDailyVisitorHash(SECRET, {
      scopeToken: "1:0",
      dateStr: "2026-07-18",
      ip: RAW_IP,
      userAgent: RAW_UA,
    })
    const b = computeDailyVisitorHash(SECRET, {
      scopeToken: "1:0",
      dateStr: "2026-07-18",
      ip: RAW_IP,
      userAgent: RAW_UA,
    })
    expect(a).toBe(b)
    expect(a).toMatch(/^[a-f0-9]{64}$/)
  })

  it("rotates across days (no cross-day tracking)", () => {
    const day1 = computeDailyVisitorHash(SECRET, {
      scopeToken: "1:0",
      dateStr: "2026-07-18",
      ip: RAW_IP,
      userAgent: RAW_UA,
    })
    const day2 = computeDailyVisitorHash(SECRET, {
      scopeToken: "1:0",
      dateStr: "2026-07-19",
      ip: RAW_IP,
      userAgent: RAW_UA,
    })
    expect(day1).not.toBe(day2)
  })

  it("differs per scope (reduced cross-link linkability)", () => {
    const link = computeDailyVisitorHash(SECRET, {
      scopeToken: "1:link",
      dateStr: "2026-07-18",
      ip: RAW_IP,
      userAgent: RAW_UA,
    })
    const route = computeDailyVisitorHash(SECRET, {
      scopeToken: "1:0",
      dateStr: "2026-07-18",
      ip: RAW_IP,
      userAgent: RAW_UA,
    })
    expect(link).not.toBe(route)
  })
})

describe("AnalyticsService.recordClick", () => {
  let ctx: Awaited<ReturnType<typeof setup>>
  beforeEach(async () => {
    ctx = await setup()
  })

  it("deduplicates a burst across alias and primary scopes", async () => {
    await Promise.all(
      [0, ctx.aliasId, ctx.aliasId, 0].map((aliasId) =>
        ctx.service.recordClick({
          urlId: ctx.urlId,
          aliasId,
          ip: RAW_IP,
          userAgent: RAW_UA,
          country: "US",
          at: D1,
        })
      )
    )
    const result = await ctx.service.getAnalytics("abc", D1)
    expect(scopeOf(result, LINK_SCOPE)).toMatchObject({
      totalClicks: 4,
      uniqueToday: 1,
    })
    for (const id of [PRIMARY_SCOPE, ctx.aliasId]) {
      expect(scopeOf(result, id)).toMatchObject({
        totalClicks: 2,
        uniqueToday: 1,
      })
    }
  })

  it("increments total click counts per link and per route", async () => {
    await ctx.service.recordClick({
      urlId: ctx.urlId,
      aliasId: PRIMARY_SCOPE,
      ip: RAW_IP,
      userAgent: RAW_UA,
      country: "US",
      at: D1,
    })
    await ctx.service.recordClick({
      urlId: ctx.urlId,
      aliasId: PRIMARY_SCOPE,
      ip: "198.51.100.2",
      userAgent: "another-ua",
      country: "US",
      at: D1_LATER,
    })

    const result = await ctx.service.getAnalytics("abc", D1_LATER)
    expect(result).not.toBeNull()
    const link = scopeOf(result, LINK_SCOPE)
    const primary = scopeOf(result, PRIMARY_SCOPE)
    expect(link.totalClicks).toBe(2)
    expect(primary.totalClicks).toBe(2)
    expect(result?.scopes.some(({ aliasId }) => aliasId === BIO_SCOPE)).toBe(
      false
    )
  })

  it("deduplicates bio clicks across routes by link and UTC day", async () => {
    const visit = {
      urlId: ctx.urlId,
      ip: RAW_IP,
      userAgent: RAW_UA,
      country: "IT",
      source: "bio" as const,
    }
    await ctx.service.recordClick({ ...visit, aliasId: PRIMARY_SCOPE, at: D1 })
    await ctx.service.recordClick({
      ...visit,
      aliasId: ctx.aliasId,
      at: D1_LATER,
    })
    await ctx.service.recordClick({ ...visit, aliasId: ctx.aliasId, at: D2 })

    const bio = scopeOf(await ctx.service.getAnalytics("abc", D2), BIO_SCOPE)
    expect(bio).toMatchObject({
      key: "source:bio",
      label: "From bio page",
      totalClicks: 3,
      uniqueToday: 1,
      countries: [{ countryCode: "IT", clicks: 3 }],
    })
    expect(bio.daily).toEqual([
      { bucketStart: new Date("2026-07-18"), clicks: 2, unique: 1 },
      { bucketStart: new Date("2026-07-19"), clicks: 1, unique: 1 },
    ])
  })

  it("sums only daily bio buckets for the requested IDs and UTC window", async () => {
    const { rows } = await ctx.pool.query<{ id: number }>(
      `INSERT INTO urls (short_code, original_url)
       VALUES ('other', 'https://example.org'), ('unused', 'https://example.org')
       RETURNING id`
    )
    const [other, unused] = rows
    const at = new Date("2026-08-16T10:00:00Z")
    const visit = {
      urlId: ctx.urlId,
      aliasId: PRIMARY_SCOPE,
      ip: RAW_IP,
      userAgent: RAW_UA,
      country: "IT",
      source: "bio" as const,
    }
    await ctx.service.recordClick({
      ...visit,
      at: new Date("2026-07-17T23:59:59Z"),
    })
    await ctx.service.recordClick({ ...visit, at: D1 })
    await ctx.service.recordClick({ ...visit, at })
    await ctx.service.recordClick({ ...visit, urlId: other.id, at })
    await ctx.service.recordClick({
      ...visit,
      urlId: unused.id,
      at,
      source: null,
    })
    await ctx.service.recordClick({ ...visit, at: new Date("2026-08-17") })

    expect(
      await ctx.service.getBioClickCounts(
        [ctx.urlId, other.id, ctx.urlId, unused.id],
        undefined,
        at
      )
    ).toEqual(
      new Map([
        [ctx.urlId, 2],
        [other.id, 1],
      ])
    )
    expect(await ctx.service.getBioClickCounts([ctx.urlId], 1, at)).toEqual(
      new Map([[ctx.urlId, 1]])
    )
    expect(await ctx.service.getBioClickCounts([])).toEqual(new Map())
  })

  it("aggregates clicks by country", async () => {
    for (const country of ["US", "US", "FR"]) {
      await ctx.service.recordClick({
        urlId: ctx.urlId,
        aliasId: PRIMARY_SCOPE,
        ip: `ip-${Math.random()}`,
        userAgent: `ua-${Math.random()}`,
        country,
        at: D1,
      })
    }
    const result = await ctx.service.getAnalytics("abc", D1)
    const link = scopeOf(result, LINK_SCOPE)
    const byCode = Object.fromEntries(
      link.countries.map((c) => [c.countryCode, c.clicks])
    )
    expect(byCode.US).toBe(2)
    expect(byCode.FR).toBe(1)
  })

  it("stores 'Unknown' when the country is missing", async () => {
    await ctx.service.recordClick({
      urlId: ctx.urlId,
      aliasId: PRIMARY_SCOPE,
      ip: RAW_IP,
      userAgent: RAW_UA,
      country: "",
      at: D1,
    })
    const result = await ctx.service.getAnalytics("abc", D1)
    const link = scopeOf(result, LINK_SCOPE)
    expect(link.countries[0].countryCode).toBe("Unknown")
  })

  it("counts the same visitor once on the same day", async () => {
    for (let i = 0; i < 3; i++) {
      await ctx.service.recordClick({
        urlId: ctx.urlId,
        aliasId: PRIMARY_SCOPE,
        ip: RAW_IP,
        userAgent: RAW_UA,
        country: "US",
        at: D1,
      })
    }
    const result = await ctx.service.getAnalytics("abc", D1)
    const primary = scopeOf(result, PRIMARY_SCOPE)
    expect(primary.totalClicks).toBe(3)
    expect(primary.uniqueToday).toBe(1) // deduped within the day
  })

  it("counts the same visitor again on a different day", async () => {
    await ctx.service.recordClick({
      urlId: ctx.urlId,
      aliasId: PRIMARY_SCOPE,
      ip: RAW_IP,
      userAgent: RAW_UA,
      country: "US",
      at: D1,
    })
    await ctx.service.recordClick({
      urlId: ctx.urlId,
      aliasId: PRIMARY_SCOPE,
      ip: RAW_IP,
      userAgent: RAW_UA,
      country: "US",
      at: D2,
    })

    const day1 = await ctx.service.getAnalytics("abc", D1)
    const day2 = await ctx.service.getAnalytics("abc", D2)
    expect(scopeOf(day1, PRIMARY_SCOPE).uniqueToday).toBe(1)
    expect(scopeOf(day2, PRIMARY_SCOPE).uniqueToday).toBe(1)
  })

  it("tracks an alias hit under its own scope", async () => {
    await ctx.service.recordClick({
      urlId: ctx.urlId,
      aliasId: ctx.aliasId,
      ip: RAW_IP,
      userAgent: RAW_UA,
      country: "US",
      at: D1,
    })
    const result = await ctx.service.getAnalytics("abc", D1)
    const alias = scopeOf(result, ctx.aliasId)
    const link = scopeOf(result, LINK_SCOPE)
    const primary = scopeOf(result, PRIMARY_SCOPE)
    expect(alias.totalClicks).toBe(1)
    expect(link.totalClicks).toBe(1) // link total includes alias hits
    expect(primary.totalClicks).toBe(0) // but not attributed to primary route
  })

  it("does not use up a sequence when it records clicks", async () => {
    for (let i = 0; i < 20; i++)
      await ctx.service.recordClick({
        urlId: ctx.urlId,
        aliasId: PRIMARY_SCOPE,
        ip: RAW_IP,
        userAgent: RAW_UA,
        country: "US",
        at: D1,
      })
    const sequences = await ctx.pool.query(
      `SELECT sequencename FROM pg_sequences
       WHERE sequencename LIKE 'click%' OR sequencename LIKE 'daily%'`
    )
    expect(sequences.rows).toEqual([])
  })

  it("stops storing visitor hashes at the daily limit of a scope", async () => {
    const click = (userAgent: string, aliasId = PRIMARY_SCOPE, at = D1) =>
      ctx.service.recordClick({
        urlId: ctx.urlId,
        aliasId,
        ip: RAW_IP,
        userAgent,
        country: "US",
        at,
      })
    const hashes = async (aliasId: number, day = "2026-07-18") => {
      const { rows } = await ctx.pool.query(
        `SELECT COUNT(*)::int AS n FROM daily_unique_click_dedup
         WHERE url_id = $1 AND alias_id = $2 AND bucket_date = $3`,
        [ctx.urlId, aliasId, day]
      )
      return rows[0].n
    }
    await click("first")
    // One place left for the primary code and for the whole link.
    await ctx.pool.query(
      `UPDATE click_analytics_buckets SET unique_estimated_count = $1
       WHERE bucket_type = 'day'`,
      [MAX_DAILY_VISITORS - 1]
    )
    for (const userAgent of ["second", "third", "fourth"])
      await click(userAgent)

    let result = await ctx.service.getAnalytics("abc", D1)
    for (const id of [PRIMARY_SCOPE, LINK_SCOPE]) {
      expect(scopeOf(result, id)).toMatchObject({
        totalClicks: 4,
        uniqueToday: MAX_DAILY_VISITORS,
        countries: [{ countryCode: "US", clicks: 4 }],
      })
      expect(await hashes(id)).toBe(2)
    }

    // The limit is per scope and day: an alias and tomorrow start from zero.
    await click("fifth", ctx.aliasId)
    await click("sixth", PRIMARY_SCOPE, D2)
    result = await ctx.service.getAnalytics("abc", D1)
    expect(scopeOf(result, ctx.aliasId).uniqueToday).toBe(1)
    expect(await hashes(ctx.aliasId)).toBe(1)
    expect(await hashes(LINK_SCOPE)).toBe(2)
    expect(await hashes(LINK_SCOPE, "2026-07-19")).toBe(1)
  })

  it("stores no time finer than the bucket, also after a merge", async () => {
    const urls = new UrlService({ pool: ctx.pool })
    const other = await urls.createShortUrl("https://example.com", "other")
    const click = { ip: RAW_IP, userAgent: RAW_UA, country: "US" }
    // Without `at`, so every time comes from the real clock.
    for (const urlId of [ctx.urlId, ctx.urlId, other.id])
      await ctx.service.recordClick({
        ...click,
        urlId,
        aliasId: PRIMARY_SCOPE,
        source: "bio",
      })
    await urls.addAlias(ctx.urlId, "other")

    const { rows: columns } = await ctx.pool.query<{
      table_name: string
      column_name: string
    }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND data_type LIKE 'time%'
         AND (table_name LIKE 'click%' OR table_name LIKE 'daily%')`
    )
    expect(columns).toContainEqual({
      table_name: "click_analytics_buckets",
      column_name: "bucket_start",
    })
    for (const { table_name, column_name } of columns) {
      const finer = await ctx.pool.query(
        `SELECT ${column_name} FROM ${table_name}
         WHERE ${column_name} <> date_trunc('hour', ${column_name})`
      )
      expect([table_name, column_name, finer.rows]).toEqual([
        table_name,
        column_name,
        [],
      ])
    }
  })

  it("never persists the raw IP or User-Agent in any analytics table", async () => {
    await ctx.service.recordClick({
      urlId: ctx.urlId,
      aliasId: PRIMARY_SCOPE,
      ip: RAW_IP,
      userAgent: RAW_UA,
      country: "US",
      at: D1,
    })

    const dump = await Promise.all([
      ctx.pool.query("SELECT * FROM click_analytics_buckets"),
      ctx.pool.query("SELECT * FROM click_country_analytics"),
      ctx.pool.query("SELECT * FROM daily_unique_click_dedup"),
    ])
    const serialized = JSON.stringify(dump.map((d) => d.rows))
    expect(serialized).not.toContain(RAW_IP)
    expect(serialized).not.toContain(RAW_UA)

    // The only visitor-derived value stored is a 64-char hex hash.
    const dedup = dump[2].rows
    expect(dedup.length).toBeGreaterThan(0)
    for (const row of dedup) {
      expect(row.daily_visitor_hash).toMatch(/^[a-f0-9]{64}$/)
      expect(row.daily_visitor_hash).not.toContain(RAW_IP)
    }
  })
})

describe("AnalyticsService.purgeExpiredDedup", () => {
  it("removes dedup rows older than the retention window", async () => {
    const ctx = await setup()
    await ctx.service.recordClick({
      urlId: ctx.urlId,
      aliasId: PRIMARY_SCOPE,
      ip: RAW_IP,
      userAgent: RAW_UA,
      country: "US",
      at: new Date("2026-07-01T10:00:00Z"),
    })
    const before = await ctx.pool.query(
      "SELECT COUNT(*)::int AS n FROM daily_unique_click_dedup"
    )
    expect(before.rows[0].n).toBeGreaterThan(0)

    const deleted = await ctx.service.purgeExpiredDedup({ at: D2 })
    expect(deleted).toBeGreaterThan(0)
    const after = await ctx.pool.query(
      "SELECT COUNT(*)::int AS n FROM daily_unique_click_dedup"
    )
    expect(after.rows[0].n).toBe(0)
  })
})

describe("AnalyticsService.getExportRows", () => {
  it("returns the same rows for one link as the export of all links", async () => {
    const ctx = await setup()
    const other = await ctx.pool.query<{ id: number }>(
      `INSERT INTO urls (short_code, original_url)
       VALUES ('other', 'https://example.org'), ('unused', 'https://example.org')
       RETURNING id`
    )
    const click = { ip: RAW_IP, userAgent: RAW_UA, country: "IT" }
    for (const at of [D1, D2]) {
      for (const [urlId, aliasId] of [
        [ctx.urlId, PRIMARY_SCOPE],
        [ctx.urlId, ctx.aliasId],
        [other.rows[0].id, PRIMARY_SCOPE],
      ])
        await ctx.service.recordClick({
          ...click,
          urlId,
          aliasId,
          at,
          source: "qr",
        })
    }

    const all = await ctx.service.getExportRows()
    // Total, country, referrer and device per scope and day.
    expect(all).toHaveLength((4 + 3) * 4 * 2)
    expect(all[0]).toEqual({
      day: "2026-07-18",
      short_code: "abc",
      scope: "source:qr",
      dimension: "total",
      value: "",
      clicks: 2,
      uniques: 1,
    })
    const of = (code: string) => all.filter((row) => row.short_code === code)
    expect(await ctx.service.getExportRows("abc")).toEqual(of("abc"))
    expect(await ctx.service.getExportRows("myalias")).toEqual(of("abc"))
    expect(await ctx.service.getExportRows("other")).toEqual(of("other"))
    for (const code of ["unused", "unknown", ""])
      expect(await ctx.service.getExportRows(code)).toEqual([])
  })
})

describe("daily purge", () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const DAY_0 = new Date("2026-07-01T10:00:00Z")
  const at = (day: number) => new Date(DAY_0.getTime() + day * 86_400_000)

  it("removes the hashes of day D with the first click of day D+2, once", async () => {
    const ctx = await setup()
    const purge = vi.spyOn(ctx.service, "purgeExpiredDedup")
    const click = (day: number) =>
      ctx.service.recordClickSafely({
        urlId: ctx.urlId,
        aliasId: PRIMARY_SCOPE,
        ip: RAW_IP,
        userAgent: RAW_UA,
        country: "US",
        at: at(day),
      })
    const days = async () => {
      const { rows } = await ctx.pool.query(
        "SELECT DISTINCT bucket_date::text AS day FROM daily_unique_click_dedup ORDER BY day"
      )
      return rows.map(({ day }) => day)
    }
    await click(0)
    await click(1)
    expect(await days()).toEqual(["2026-07-01", "2026-07-02"])
    expect(purge).toHaveBeenCalledTimes(2)
    await Promise.all([click(2), click(2)])
    await click(2)
    expect(await days()).toEqual(["2026-07-02", "2026-07-03"])
    expect(purge).toHaveBeenCalledTimes(3)
  })

  it("also purges with the first bio view of a day", async () => {
    const ctx = await setup()
    await ctx.pool.query(
      "INSERT INTO bio_pages (is_root, display_name) VALUES (TRUE, 'A')"
    )
    for (const day of [0, 2])
      await ctx.service.recordBioViewSafely({
        pageId: 1,
        ip: RAW_IP,
        userAgent: RAW_UA,
        at: at(day),
      })
    const { rows } = await ctx.pool.query(
      "SELECT bucket_date::text AS day FROM bio_page_view_dedup"
    )
    expect(rows).toEqual([{ day: "2026-07-03" }])
  })

  it("keeps the click when the purge fails, and tries again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const ctx = await setup()
    const purge = vi
      .spyOn(ctx.service, "purgeExpiredDedup")
      .mockRejectedValueOnce(new Error("db down"))
    const click = () =>
      ctx.service.recordClickSafely({
        urlId: ctx.urlId,
        aliasId: PRIMARY_SCOPE,
        ip: RAW_IP,
        userAgent: RAW_UA,
        country: "US",
        at: D1,
      })
    expect(await click()).toBe(true)
    expect(await click()).toBe(true)
    expect(await click()).toBe(true)
    expect(purge).toHaveBeenCalledTimes(2)
  })

  it("runs at startup and after every UTC midnight on long-running servers", async () => {
    vi.useFakeTimers({ now: new Date("2026-07-01T22:00:00Z") })
    vi.spyOn(console, "error").mockImplementation(() => {})
    const runs: string[] = []
    const purgeExpiredDedup = async () => {
      runs.push(new Date().toISOString())
      if (runs.length === 1) throw new Error("db down")
      return 0
    }
    startDailyPurge({ purgeExpiredDedup })
    await vi.advanceTimersByTimeAsync(2 * 86_400_000)
    expect(runs).toEqual([
      "2026-07-01T22:00:00.000Z",
      "2026-07-02T00:01:00.000Z",
      "2026-07-03T00:01:00.000Z",
    ])
  })
})

describe("AnalyticsService.recordClickSafely", () => {
  it("does not throw (does not block redirects) when the write fails", async () => {
    const failingPool = {
      connect: async () => {
        throw new Error("db down")
      },
      query: async () => {
        throw new Error("db down")
      },
    } as unknown as Pool
    const service = new AnalyticsService({ pool: failingPool, secret: SECRET })

    const ok = await service.recordClickSafely({
      urlId: 1,
      aliasId: PRIMARY_SCOPE,
      ip: RAW_IP,
      userAgent: RAW_UA,
      country: "US",
    })
    expect(ok).toBe(false)
  })
})
