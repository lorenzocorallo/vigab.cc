import { beforeEach, describe, expect, it } from "vitest"
import { AnalyticsService, BIO_SCOPE } from "./analytics-service"
import { BioError, BioService } from "./bio-service"
import { GetUrlsQueryParams } from "./schemas"
import { resetDatabase, storedClicks } from "./test-postgres"
import { UrlService } from "./url-service"

async function setup() {
  const pool = await resetDatabase()
  const service = new UrlService({ pool })
  return { pool, service }
}

describe("UrlService (PostgreSQL)", () => {
  let ctx: Awaited<ReturnType<typeof setup>>

  beforeEach(async () => {
    ctx = await setup()
  })

  it("rolls back a whole creation and its bio block moves on a late collision", async () => {
    await ctx.service.createShortUrl("https://example.org", "taken")
    const absorbed = await ctx.service.createShortUrl(
      "https://another.org",
      "early"
    )
    const bio = new BioService({ pool: ctx.pool })
    await bio.upsertBioPage({ display_name: "Bio" })
    await bio.createBlock({ block_type: "link", url_id: absorbed.id })

    await expect(
      ctx.service.createShortUrl(
        "https://another.org",
        "fresh",
        ["early", "taken"],
        undefined,
        true
      )
    ).rejects.toThrow(/different URL/)
    expect(await ctx.service.resolveClickTarget("early")).toMatchObject({
      urlId: absorbed.id,
      aliasId: null,
    })
    expect(await ctx.service.resolveClickTarget("fresh")).toBeNull()
    expect((await bio.getBioPage())?.blocks).toMatchObject([
      { url_id: absorbed.id, short_code: "early" },
    ])
  })

  it("draws a new generated code when the first one is already used", async () => {
    await ctx.service.createShortUrl("https://example.org", "taken1")
    await ctx.service.createShortUrl("https://example.net", "fresh", ["taken2"])
    const codes = ["taken1", "taken2", "unused1"]
    const service = new UrlService({
      pool: ctx.pool,
      generateCode: () => codes.shift() ?? "never",
    })
    const created = await service.createShortUrl("https://example.com")
    expect(created.short_code).toBe("unused1")
    expect(created.is_custom).toBe(false)
  })

  it("gives up after repeated generated-code collisions", async () => {
    await ctx.service.createShortUrl("https://example.org", "always")
    const service = new UrlService({
      pool: ctx.pool,
      generateCode: () => "always",
    })
    await expect(service.createShortUrl("https://example.com")).rejects.toThrow(
      /unique short code/
    )
  })

  it("rejects a self-alias without deleting the original", async () => {
    const row = await ctx.service.createShortUrl("https://example.org", "same")
    await expect(ctx.service.addAlias(row.id, "same")).rejects.toThrow(
      /primary code/
    )
    expect((await ctx.service.resolveClickTarget("same"))?.urlId).toBe(row.id)
  })

  it("creates URLs, rejects duplicates across codes and aliases, and resolves targets", async () => {
    const created = await ctx.service.createShortUrl(
      "https://example.com/docs",
      "docs",
      ["guide"],
      ["work", "dev"]
    )

    expect(created.short_code).toBe("docs")
    expect(created.aliases).toEqual(["guide"])
    expect(new Set(created.tags)).toEqual(new Set(["dev", "work"]))

    await expect(
      ctx.service.createShortUrl("https://other.example", "docs")
    ).rejects.toThrow(/already exists/i)
    await expect(
      ctx.service.createShortUrl("https://other.example", "guide")
    ).rejects.toThrow(/already exists/i)

    const primaryTarget = await ctx.service.resolveClickTarget("docs")
    expect(primaryTarget).toEqual({
      urlId: created.id,
      aliasId: null,
      originalUrl: "https://example.com/docs",
    })

    const aliasTarget = await ctx.service.resolveClickTarget("guide")
    expect(aliasTarget).toEqual({
      urlId: created.id,
      aliasId: expect.any(Number),
      originalUrl: "https://example.com/docs",
    })
    expect(aliasTarget?.aliasId).toBeGreaterThan(0)

    expect(await ctx.service.resolveClickTarget("missing")).toBeNull()
  })

  it("increments click counts by resolved target IDs without extra code lookups", async () => {
    const created = await ctx.service.createShortUrl(
      "https://example.com",
      "main",
      ["al1", "al2"]
    )
    const primaryTarget = await ctx.service.resolveClickTarget("main")
    const aliasTarget = await ctx.service.resolveClickTarget("al1")
    if (!primaryTarget || !aliasTarget) throw new Error("expected targets")

    expect(
      await ctx.service.incrementClickCountByTarget("main", primaryTarget)
    ).toBe(true)
    expect(
      await ctx.service.incrementClickCountByTarget("al1", aliasTarget)
    ).toBe(true)

    const stats = await storedClicks(ctx.pool, created.id)
    expect(stats.urlClickCount).toBe(2)
    expect(stats.urlLastClickedAt).toBeInstanceOf(Date)

    const byAlias = Object.fromEntries(
      stats.aliases.map((a) => [a.alias_code, a])
    )
    expect(byAlias.al1.click_count).toBe(1)
    expect(byAlias.al1.last_clicked_at).toBeInstanceOf(Date)
    expect(byAlias.al2.click_count).toBe(0)
    expect(byAlias.al2.last_clicked_at).toBeNull()

    // An alias of another link, or the wrong code, credits nothing.
    const other = await ctx.service.createShortUrl("https://b.test", "other")
    const { aliasId } = aliasTarget
    for (const [code, target] of [
      ["al1", { urlId: other.id, aliasId }],
      ["al1", { urlId: 9999, aliasId }],
      ["al2", { urlId: created.id, aliasId }],
    ] as const)
      expect(await ctx.service.incrementClickCountByTarget(code, target)).toBe(
        false
      )
    expect(await storedClicks(ctx.pool, created.id)).toEqual(stats)
    expect((await storedClicks(ctx.pool, other.id)).urlClickCount).toBe(0)
  })

  it("supports getAllUrls pagination, search, starred, tag filters, and sorting", async () => {
    const a = await ctx.service.createShortUrl(
      "https://alpha.example.com",
      "alpha",
      ["a1"],
      ["infra"]
    )
    await ctx.service.createShortUrl(
      "https://beta.example.com",
      "beta",
      [],
      ["personal"]
    )
    await ctx.service.patchUrl(a.short_code, { is_starred: true })

    const all = await ctx.service.getAllUrls({
      page: 1,
      limit: 1,
      sortBy: "short_code",
      sortOrder: "asc",
    })
    expect(all.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    })
    expect(all.urls).toHaveLength(1)
    expect(all.urls[0].short_code).toBe("alpha")
    expect(all.urls[0].aliases).toEqual(["a1"])
    expect(all.urls[0].tags).toEqual(["infra"])

    const searched = await ctx.service.getAllUrls({ search: "BETA" })
    expect(searched.urls.map((u) => u.short_code)).toEqual(["beta"])

    expect(
      GetUrlsQueryParams.parse({ customOnly: "false", brokenOnly: "true" })
    ).toMatchObject({ customOnly: false, brokenOnly: true })
    const starred = await ctx.service.getAllUrls({ customOnly: true })
    expect(starred.urls.map((u) => u.short_code)).toEqual(["alpha"])

    await ctx.pool.query(
      "INSERT INTO bio_pages(is_root,display_name) VALUES (true,'Test')"
    )
    await ctx.pool.query(
      `INSERT INTO bio_blocks(page_id,block_type,position,url_id)
      SELECT id,'link',0,$1 FROM bio_pages WHERE is_root`,
      [a.id]
    )
    for (const [bio, code] of [
      ["included", "alpha"],
      ["excluded", "beta"],
    ] as const) {
      const result = await ctx.service.getAllUrls({ bio })
      expect(result.urls.map((u) => u.short_code)).toEqual([code])
      expect(result.pagination.total).toBe(1)
    }
    // The draft page hides the block; publishing the page shows it.
    const codes = async (bio: "visible" | "hidden") =>
      (await ctx.service.getAllUrls({ bio })).urls.map((u) => u.short_code)
    expect(await codes("hidden")).toEqual(["alpha"])
    expect(await codes("visible")).toEqual([])
    await ctx.pool.query("UPDATE bio_pages SET is_published = TRUE")
    expect(await codes("hidden")).toEqual([])
    expect(await codes("visible")).toEqual(["alpha"])
    const [alpha] = (await ctx.service.getAllUrls({ search: "alpha" })).urls
    expect(alpha.bio).toEqual([{ page: null, visible: true }])
    await ctx.pool.query("UPDATE bio_blocks SET ends_at = now()")
    expect(await codes("hidden")).toEqual(["alpha"])

    const byTag = await ctx.service.getAllUrls({ tag: "infra" })
    expect(byTag.urls.map((u) => u.short_code)).toEqual(["alpha"])

    // An explicit empty tag filters (and matches nothing); omitting it does not
    const emptyTag = await ctx.service.getAllUrls({ tag: "" })
    expect(emptyTag.urls).toEqual([])
    expect(emptyTag.pagination.total).toBe(0)
  })

  it("does not credit a stale target after promotion and re-resolves the code", async () => {
    const created = await ctx.service.createShortUrl(
      "https://example.com",
      "first",
      ["second"]
    )
    const staleAlias = await ctx.service.resolveClickTarget("second")
    const stalePrimary = await ctx.service.resolveClickTarget("first")
    if (!staleAlias || !stalePrimary) throw new Error("expected targets")

    await ctx.service.promoteAlias(created.id, "second")

    // Captured IDs no longer match the codes' roles: nothing is written
    expect(
      await ctx.service.incrementClickCountByTarget("second", staleAlias)
    ).toBe(false)
    expect(
      await ctx.service.incrementClickCountByTarget("first", stalePrimary)
    ).toBe(false)
    expect((await storedClicks(ctx.pool, created.id)).urlClickCount).toBe(0)

    // countClick re-resolves and credits the code's current route
    const credited = await ctx.service.countClick("first", stalePrimary)
    expect(credited?.aliasId).toBeGreaterThan(0)
    const stats = await storedClicks(ctx.pool, created.id)
    expect(stats.urlClickCount).toBe(1)
    expect(
      stats.aliases.find((a) => a.alias_code === "first")?.click_count
    ).toBe(1)

    await ctx.service.deleteUrlWithCodes("second")
    expect(await ctx.service.countClick("first", credited)).toBeNull()
  })

  it("deletes a URL with deleteUrlWithCodes returning primary and cascaded aliases", async () => {
    await ctx.service.createShortUrl("https://example.com", "primary", [
      "a1",
      "a2",
    ])

    const deletedCodes = await ctx.service.deleteUrlWithCodes("primary")
    expect(new Set(deletedCodes)).toEqual(new Set(["primary", "a1", "a2"]))
    expect(await ctx.service.resolveClickTarget("primary")).toBeNull()
    expect(await ctx.service.resolveClickTarget("a1")).toBeNull()
    expect(await ctx.service.deleteUrlWithCodes("primary")).toBeNull()
  })

  it("rejects deletion of a short link used by the bio and keeps the block and alias", async () => {
    const url = await ctx.service.createShortUrl(
      "https://example.org",
      "used",
      ["used-alias"]
    )
    const bio = new BioService({ pool: ctx.pool })
    await bio.upsertBioPage({ display_name: "Bio" })
    const block = await bio.createBlock({ block_type: "link", url_id: url.id })

    await expect(ctx.service.deleteUrl("used")).rejects.toBeInstanceOf(BioError)
    await expect(ctx.service.deleteUrlWithCodes("used")).rejects.toMatchObject({
      status: 409,
      message: "This short link is used by a bio block",
    })
    expect((await bio.getBioPage())?.blocks).toMatchObject([
      { id: block.id, url_id: url.id, short_code: "used" },
    ])
    expect(await ctx.service.resolveClickTarget("used-alias")).toMatchObject({
      urlId: url.id,
    })
  })

  it("returns affected codes including re-parented aliases when addAlias merges a same-destination URL", async () => {
    const target = await ctx.service.createShortUrl(
      "https://same.example.com",
      "keep"
    )
    const absorbed = await ctx.service.createShortUrl(
      "https://same.example.com",
      "merge-me",
      ["child-alias"]
    )
    const bio = new BioService({ pool: ctx.pool })
    await bio.upsertBioPage({ display_name: "Bio" })
    const block = await bio.createBlock({
      block_type: "link",
      url_id: absorbed.id,
    })

    const other = await ctx.service.createShortUrl(
      "https://example.org",
      "other"
    )
    await expect(ctx.service.addAlias(other.id, "merge-me")).rejects.toThrow(
      /different URL/
    )
    expect((await bio.getBioPage())?.blocks).toMatchObject([
      { id: block.id, url_id: absorbed.id, short_code: "merge-me" },
    ])

    await expect(ctx.service.addAlias(target.id, "merge-me")).rejects.toThrow(
      /permission to edit Bio blocks/
    )
    expect((await bio.getBioPage())?.blocks).toMatchObject([
      { url_id: absorbed.id, short_code: "merge-me" },
    ])
    const affected = await ctx.service.addAlias(target.id, "merge-me", true)
    expect(new Set(affected)).toEqual(new Set(["merge-me", "child-alias"]))

    const mergedTarget = await ctx.service.resolveClickTarget("child-alias")
    expect(mergedTarget?.urlId).toBe(target.id)
    expect((await bio.getBioPage())?.blocks).toMatchObject([
      { id: block.id, url_id: target.id, short_code: "keep" },
    ])
  })

  it("moves bio blocks when creating a URL that absorbs an initial alias", async () => {
    const destination = "https://same.example.org"
    const absorbed = await ctx.service.createShortUrl(destination, "absorbed", [
      "child-alias",
    ])
    const bio = new BioService({ pool: ctx.pool })
    await bio.upsertBioPage({ display_name: "Bio" })
    await bio.createBlock({ block_type: "link", url_id: absorbed.id })

    await expect(
      ctx.service.createShortUrl(destination, "created", ["absorbed"])
    ).rejects.toThrow(/permission to edit Bio blocks/)
    expect(await ctx.service.resolveClickTarget("created")).toBeNull()
    const created = await ctx.service.createShortUrl(
      destination,
      "created",
      ["absorbed"],
      undefined,
      true
    )
    expect(created.aliases).toEqual(
      expect.arrayContaining(["absorbed", "child-alias"])
    )
    expect((await bio.getBioPage())?.blocks).toMatchObject([
      { url_id: created.id, short_code: "created" },
    ])
  })

  it("keeps the absorbed URL's analytics history when addAlias merges it", async () => {
    const analytics = new AnalyticsService({
      pool: ctx.pool,
      secret: "test-secret-0123456789",
    })
    const at = new Date("2026-07-18T10:30:00Z")
    const visit = (ip: string) => ({
      ip,
      userAgent: "ua",
      country: "IT",
      at,
      source: "bio" as const,
    })

    const keep = await ctx.service.createShortUrl(
      "https://same.example",
      "keep"
    )
    const absorbed = await ctx.service.createShortUrl(
      "https://same.example",
      "absorbed",
      ["kid"]
    )
    const kidId = (await ctx.service.getAliasRow(absorbed.id, "kid"))?.id
    await analytics.recordClick({
      urlId: keep.id,
      aliasId: 0,
      ...visit("1.1.1.1"),
    })
    await analytics.recordClick({
      urlId: absorbed.id,
      aliasId: 0,
      ...visit("2.2.2.2"),
    })
    await analytics.recordClick({
      urlId: absorbed.id,
      aliasId: kidId ?? -99,
      ...visit("3.3.3.3"),
    })

    await ctx.service.addAlias(keep.id, "absorbed")
    const newAliasId = (await ctx.service.getAliasRow(keep.id, "absorbed"))?.id

    const day = async (aliasId: number) =>
      (
        await ctx.pool.query(
          `SELECT clicks_count, unique_estimated_count FROM click_analytics_buckets
           WHERE url_id = $1 AND alias_id = $2 AND bucket_type = 'day'`,
          [keep.id, aliasId]
        )
      ).rows[0]
    // Link-wide scope sums both links; each route keeps its own history
    expect(await day(-1)).toEqual({
      clicks_count: 3,
      unique_estimated_count: 3,
    })
    expect(await day(BIO_SCOPE)).toEqual({
      clicks_count: 3,
      unique_estimated_count: 3,
    })
    expect(await day(0)).toEqual({ clicks_count: 1, unique_estimated_count: 1 })
    expect(await day(newAliasId ?? -99)).toEqual({
      clicks_count: 1,
      unique_estimated_count: 1,
    })
    expect(await day(kidId ?? -99)).toEqual({
      clicks_count: 1,
      unique_estimated_count: 1,
    })
    const countries = await ctx.pool.query(
      `SELECT SUM(clicks_count)::int AS total FROM click_country_analytics
       WHERE url_id = $1 AND alias_id = -1`,
      [keep.id]
    )
    expect(countries.rows[0].total).toBe(3)

    await ctx.service.promoteAlias(keep.id, "absorbed")
    expect(await day(BIO_SCOPE)).toEqual({
      clicks_count: 3,
      unique_estimated_count: 3,
    })
  })

  it("rolls back rename, promotion and destination changes if the read-back fails", async () => {
    const created = await ctx.service.createShortUrl(
      "https://example.com",
      "orig",
      ["alt"]
    )
    // Same database, but the post-update record read fails inside the transaction
    const client = await ctx.pool.connect()
    const failingClient = {
      ...client,
      query: async (sql: string, params?: unknown[]) => {
        if (sql.includes("ARRAY(SELECT tag_name"))
          throw new Error("read failed")
        return client.query(sql, params)
      },
      release: () => client.release(),
    }
    const failing = new UrlService({
      pool: {
        ...ctx.pool,
        query: ctx.pool.query.bind(ctx.pool),
        connect: async () => failingClient,
      } as unknown as typeof ctx.pool,
    })

    await expect(
      failing.editUrl(created.id, { shortCode: "renamed" })
    ).rejects.toThrow("read failed")
    await expect(failing.promoteAlias(created.id, "alt")).rejects.toThrow(
      "read failed"
    )
    await expect(
      failing.updateUrl("orig", "https://changed.example.com")
    ).rejects.toThrow("read failed")

    const unchanged = await ctx.service.getUrlByShortCode("orig")
    expect(unchanged?.short_code).toBe("orig")
    expect(unchanged?.aliases).toEqual(["alt"])
    expect(unchanged?.original_url).toBe("https://example.com")
  })

  it("renames primary short codes and promotes aliases cleanly", async () => {
    const created = await ctx.service.createShortUrl(
      "https://example.com",
      "oldcode",
      ["promo"]
    )

    const renamed = await ctx.service.editUrl(created.id, {
      shortCode: "newcode",
      removeCodes: ["oldcode"],
    })
    expect(renamed?.record.short_code).toBe("newcode")
    expect(renamed?.record.aliases).toEqual(["promo"])
    expect(renamed?.affectedCodes).toEqual(
      expect.arrayContaining(["oldcode", "newcode", "promo"])
    )
    expect(await ctx.service.resolveClickTarget("oldcode")).toBeNull()
    expect((await ctx.service.resolveClickTarget("newcode"))?.urlId).toBe(
      created.id
    )

    const promoted = await ctx.service.promoteAlias(created.id, "promo")
    expect(promoted?.short_code).toBe("promo")
    expect(promoted?.aliases).toContain("newcode")

    const newPrimaryTarget = await ctx.service.resolveClickTarget("promo")
    const demotedTarget = await ctx.service.resolveClickTarget("newcode")
    expect(newPrimaryTarget?.aliasId).toBeNull()
    expect(demotedTarget?.aliasId).toBeGreaterThan(0)
  })

  it("edits a link in one step, keeping clicks on the code that earned them", async () => {
    const created = await ctx.service.createShortUrl(
      "https://example.com",
      "main",
      ["second", "third"],
      ["old-tag"]
    )
    await ctx.service.incrementClickCount("main")
    const edited = await ctx.service.editUrl(created.id, {
      url: "https://example.org",
      is_starred: true,
      shortCode: "fresh",
      addAliases: ["extra"],
      removeCodes: ["third"],
      addTags: ["new-tag"],
      removeTags: ["old-tag"],
    })
    expect(edited?.record).toMatchObject({
      original_url: "https://example.org",
      is_starred: true,
      short_code: "fresh",
      tags: ["new-tag"],
    })
    expect(edited?.record.aliases.toSorted()).toEqual([
      "extra",
      "main",
      "second",
    ])
    const stats = await storedClicks(ctx.pool, created.id)
    expect(
      stats.aliases.find((alias) => alias.alias_code === "main")?.click_count
    ).toBe(1)

    // Promote an alias and drop the old primary in the same save.
    const swapped = await ctx.service.editUrl(created.id, {
      shortCode: "second",
      removeCodes: ["fresh"],
    })
    expect(swapped?.record.short_code).toBe("second")
    expect(await ctx.service.resolveClickTarget("fresh")).toBeNull()
    expect(await ctx.service.editUrl(9999, {})).toBeNull()
  })

  it("saves nothing when one part of an edit is rejected", async () => {
    await ctx.service.createShortUrl("https://example.net", "taken", ["alias"])
    const created = await ctx.service.createShortUrl(
      "https://example.com",
      "mine"
    )
    for (const input of [
      { addAliases: ["taken"] },
      { addAliases: ["alias"] },
      { shortCode: "taken" },
      { shortCode: "alias", removeCodes: ["mine"] },
      { shortCode: "admin" },
      { removeCodes: ["mine"] },
    ]) {
      await expect(
        ctx.service.editUrl(created.id, {
          url: "https://example.org",
          addTags: ["tag"],
          ...input,
        })
      ).rejects.toThrow()
    }
    expect(await ctx.service.getUrlByShortCode("mine")).toMatchObject({
      original_url: "https://example.com",
      tags: [],
      aliases: [],
    })
  })

  it("searches aliases, treats wildcards literally and pages ties stably", async () => {
    await ctx.service.createShortUrl("https://example.com/1", "one", [
      "my_wiki",
    ])
    await ctx.service.createShortUrl("https://example.com/2", "myxwiki")
    await ctx.service.createShortUrl("https://example.com/3", "three")
    const found = await ctx.service.getAllUrls({ search: "my_wiki" })
    expect(found.urls.map((url) => url.short_code)).toEqual(["one"])
    expect(found.pagination.total).toBe(1)

    const seen: string[] = []
    for (const page of [1, 2, 3]) {
      const { urls } = await ctx.service.getAllUrls({
        page,
        limit: 1,
        sortBy: "click_count",
      })
      seen.push(...urls.map((url) => url.short_code))
    }
    expect(seen).toEqual(["three", "myxwiki", "one"])
  })
})

it("saves access settings with the other edits, or none of them", async () => {
  const service = new UrlService({ pool: await resetDatabase() })
  const { id } = await service.createShortUrl("https://a.it", "one")
  const edited = await service.editUrl(id, {
    shortCode: "two",
    settings: { max_clicks: 3 },
  })
  expect(edited?.record).toMatchObject({ short_code: "two", max_clicks: 3 })
  await expect(
    service.editUrl(id, {
      shortCode: "three",
      settings: {
        active_from: "2030-01-02T00:00:00Z",
        expires_at: "2030-01-01T00:00:00Z",
      },
    })
  ).rejects.toThrow("must expire after")
  expect((await service.getUrlByShortCode("two"))?.max_clicks).toBe(3)
})
