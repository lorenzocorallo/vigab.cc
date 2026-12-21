import { expect, it } from "vitest"
import { AnalyticsService } from "./analytics-service"
import { parseCsv, toCsv } from "./csv"
import { linksToCsv, parseLinksCsv } from "./links-csv"
import { readUtm, writeUtm } from "./redirect-url"
import { resetDatabase } from "./test-postgres"
import { UrlService } from "./url-service"

it("round-trips quotes, separators and line breaks", () => {
  const row = ['say "hi"', "a,b;c", "two\r\nlines", ""]
  expect(parseCsv(toCsv(["a", "b", "c", "d"], [row]))[1].cells).toEqual(row)
  expect(() => parseCsv('a,b\n"open')).toThrow(/quote/)
})

it("reads Excel files with semicolons and reports the line of each error", () => {
  const rows = parseLinksCsv(
    "\uFEFFShort Code;Long URL;Tags;Max clicks\r\n" +
      "docs;https://example.org/a;work|cv;3\r\n\r\n" +
      '"bad code";https://example.org;;\r\n' +
      "x2;ftp://example.org;;\r\n"
  )
  expect(rows).toEqual([
    {
      line: 2,
      input: {
        shortCode: "docs",
        url: "https://example.org/a",
        tags: ["work", "cv"],
        max_clicks: 3,
      },
    },
    { line: 4, error: expect.stringContaining("shortCode") },
    { line: 5, error: expect.stringContaining("url") },
  ])
  expect(() => parseLinksCsv("a,b\n1,2")).toThrow(/url/)
})

it("exports links that can be imported again, and flat analytics", async () => {
  const pool = await resetDatabase()
  const service = new UrlService({ pool })
  const link = await service.createShortUrl(
    "https://example.org/?a=1,2",
    "main",
    ["alt"],
    ["one", "two"],
    false,
    { max_clicks: 5, expires_at: "2030-01-01T00:00:00Z" }
  )
  const csv = linksToCsv(await service.getLinksForExport(), "example.org")
  expect(parseLinksCsv(csv)).toEqual([
    {
      line: 2,
      input: {
        url: link.original_url,
        shortCode: "main",
        aliases: ["alt"],
        tags: ["one", "two"],
        max_clicks: 5,
        expires_at: "2030-01-01T00:00:00.000Z",
      },
    },
  ])

  const analytics = new AnalyticsService({ pool, secret: "test" })
  await analytics.recordClick({
    urlId: link.id,
    aliasId: 1,
    ip: "1.1.1.1",
    userAgent: "Firefox",
    country: "IT",
    source: "qr",
    at: new Date("2026-05-10T23:30:00Z"),
  })
  await service.createShortUrl("https://example.org/other", "other")
  const rows = await analytics.getExportRows("alt")
  // Total, country, referrer and device in each of the three scopes.
  expect(rows).toHaveLength(12)
  expect(new Set(rows.map((row) => row.scope))).toEqual(
    new Set(["link", "alt", "source:qr"])
  )
  expect(rows[0]).toMatchObject({ day: "2026-05-10", short_code: "main" })
  expect(await analytics.getExportRows("other")).toEqual([])
  expect(
    (
      await analytics.getAnalytics("main", new Date("2026-05-11T00:00:00Z"))
    )?.scopes.map((scope) => scope.key)
  ).toContain("source:qr")
})

it("edits UTM parameters inside the destination URL", () => {
  const url = writeUtm("https://example.org/a?x=1", "source", "cv")
  expect(url).toBe("https://example.org/a?x=1&utm_source=cv")
  expect(readUtm(url)?.source).toBe("cv")
  expect(writeUtm(url, "source", "")).toBe("https://example.org/a?x=1")
  expect(readUtm("not a url")).toBeNull()
})
