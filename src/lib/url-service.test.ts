import { beforeEach, describe, expect, it } from "vitest"
import { resetDatabase } from "./test-postgres"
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

  it("rolls back a whole creation on a late collision", async () => {
    await ctx.service.createShortUrl("https://example.org", "taken")
    await expect(
      ctx.service.createShortUrl("https://another.org", "fresh", [
        "early",
        "taken",
      ])
    ).rejects.toThrow(/different URL/)
    expect(await ctx.service.resolveClickTarget("early")).toBeNull()
    expect(await ctx.service.resolveClickTarget("fresh")).toBeNull()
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

    await ctx.service.incrementClickCountByTarget(
      primaryTarget.urlId,
      primaryTarget.aliasId
    )
    await ctx.service.incrementClickCountByTarget(
      aliasTarget.urlId,
      aliasTarget.aliasId
    )

    const stats = await ctx.service.getAliasStats(created.id)
    expect(stats.urlClickCount).toBe(2)
    expect(stats.urlLastClickedAt).toBeInstanceOf(Date)

    const byAlias = Object.fromEntries(
      stats.aliases.map((a) => [a.alias_code, a])
    )
    expect(byAlias.al1.click_count).toBe(1)
    expect(byAlias.al1.last_clicked_at).toBeInstanceOf(Date)
    expect(byAlias.al2.click_count).toBe(0)
    expect(byAlias.al2.last_clicked_at).toBeNull()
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

    const starred = await ctx.service.getAllUrls({ customOnly: true })
    expect(starred.urls.map((u) => u.short_code)).toEqual(["alpha"])

    const byTag = await ctx.service.getAllUrls({ tag: "infra" })
    expect(byTag.urls.map((u) => u.short_code)).toEqual(["alpha"])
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

  it("returns affected codes including re-parented aliases when addAlias merges a same-destination URL", async () => {
    const target = await ctx.service.createShortUrl(
      "https://same.example.com",
      "keep"
    )
    await ctx.service.createShortUrl("https://same.example.com", "merge-me", [
      "child-alias",
    ])

    const affected = await ctx.service.addAlias(target.id, "merge-me")
    expect(new Set(affected)).toEqual(new Set(["merge-me", "child-alias"]))

    const mergedTarget = await ctx.service.resolveClickTarget("child-alias")
    expect(mergedTarget?.urlId).toBe(target.id)
  })

  it("renames primary short codes and promotes aliases cleanly", async () => {
    const created = await ctx.service.createShortUrl(
      "https://example.com",
      "oldcode",
      ["promo"]
    )

    await expect(
      ctx.service.renameShortCode("oldcode", "promo")
    ).rejects.toThrow(/already one of this URL's aliases/i)

    const renamed = await ctx.service.renameShortCode("oldcode", "newcode")
    expect(renamed?.short_code).toBe("newcode")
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
})
