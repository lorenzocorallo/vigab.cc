import { beforeEach, expect, it } from "vitest"
import { AnalyticsService, MAX_REFERRERS } from "./analytics-service"
import { BioService } from "./bio-service"
import { deviceFromUserAgent, referrerHost } from "./click-dimensions"
import { resetDatabase } from "./test-postgres"
import { UrlService } from "./url-service"

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"
const at = new Date("2026-05-10T12:00:00Z")

let analytics: AnalyticsService
let links: UrlService
let bio: BioService
let pool: Awaited<ReturnType<typeof resetDatabase>>
beforeEach(async () => {
  pool = await resetDatabase()
  analytics = new AnalyticsService({ pool, secret: "test-secret-0123456789" })
  links = new UrlService({ pool })
  bio = new BioService({ pool })
})

const click = (
  urlId: number,
  extra: Partial<Parameters<AnalyticsService["recordClick"]>[0]> = {}
) =>
  analytics.recordClick({
    urlId,
    aliasId: 0,
    ip: "203.0.113.7",
    userAgent: IPHONE,
    country: "IT",
    at,
    ...extra,
  })

it.each([
  [IPHONE, "Mobile"],
  [
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile Safari",
    "Mobile",
  ],
  ["Mozilla/5.0 (Linux; Android 15; SM-X710) Chrome/140 Safari", "Tablet"],
  ["Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) Mobile/15E148", "Tablet"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140", "Desktop"],
  ["Mozilla/5.0 (compatible; Googlebot/2.1)", "Bot"],
  ["curl/8.5.0", "Bot"],
  ["", "Unknown"],
])("%s is %s", (userAgent, device) => {
  expect(deviceFromUserAgent(userAgent)).toBe(device)
})

it("keeps only the host name of a referrer", () => {
  expect(referrerHost("https://WWW.Example.org/private?token=1#x")).toBe(
    "example.org"
  )
  expect(referrerHost("https://user:pw@example.org:8080/")).toBe("example.org")
  expect(referrerHost("android-app://com.instagram.android/")).toBe(
    "com.instagram.android"
  )
  for (const raw of [
    null,
    "",
    "not a url",
    "data:text/html,x",
    "https://=1+1/",
    "https://-a.example/",
  ])
    expect(referrerHost(raw)).toBe("Direct")
})

it("counts referrers and devices per scope, and never the raw values", async () => {
  const { id } = await links.createShortUrl("https://example.org/", "one")
  await click(id, { referrer: "https://t.co/secret-path", source: "qr" })
  await click(id)
  const scopes = (await analytics.getAnalytics("one", at))?.scopes ?? []
  const link = scopes.find((scope) => scope.key === "link")
  expect(link?.referrers).toEqual([
    { value: "Direct", clicks: 1 },
    { value: "t.co", clicks: 1 },
  ])
  expect(link?.devices).toEqual([{ value: "Mobile", clicks: 2 }])
  expect(scopes.find((scope) => scope.key === "source:qr")?.referrers).toEqual([
    { value: "t.co", clicks: 1 },
  ])
  const { rows } = await pool.query("SELECT * FROM click_dimension_analytics")
  expect(JSON.stringify(rows)).not.toMatch(/secret-path|iPhone|203\.0/)
})

it("adds up referrers past the daily limit as Other", async () => {
  const { id } = await links.createShortUrl("https://example.org/", "one")
  await pool.query(
    `INSERT INTO click_dimension_analytics
     SELECT $1, scope, '2026-05-10', 'referrer', 'site' || n || '.test', 1
     FROM generate_series(1, $2::int) n, unnest(ARRAY[0, -1]) scope`,
    [id, MAX_REFERRERS]
  )
  await click(id, { referrer: "https://new.test/" })
  await click(id, { referrer: "https://site1.test/" })
  await click(id)
  const link = (await analytics.getAnalytics("one", at))?.scopes[0]
  const count = (value: string) =>
    link?.referrers.find((row) => row.value === value)?.clicks
  expect([count("new.test"), count("Other"), count("site1.test")]).toEqual([
    undefined,
    1,
    2,
  ])
  expect(count("Direct")).toBe(1)
})

it("moves the breakdowns with merges and promotions", async () => {
  const keep = await links.createShortUrl("https://example.org/", "keep")
  const old = await links.createShortUrl("https://example.org/", "old")
  await click(keep.id, { referrer: "https://a.test/" })
  await click(old.id, { referrer: "https://a.test/" })
  await links.addAlias(keep.id, "old", true)
  await links.promoteAlias(keep.id, "old")
  const scopes = (await analytics.getAnalytics("old", at))?.scopes ?? []
  const clicks = Object.fromEntries(
    scopes.map(({ key, referrers }) => [key, referrers])
  )
  expect(clicks).toEqual({
    link: [{ value: "a.test", clicks: 2 }],
    primary: [{ value: "a.test", clicks: 1 }],
    keep: [{ value: "a.test", clicks: 1 }],
  })
})

it("counts clicks per bio block without counting short links twice", async () => {
  const url = await links.createShortUrl("https://example.org/", "one")
  await bio.upsertBioPage({ display_name: "Name", is_published: true })
  const short = await bio.createBlock({ block_type: "link", url_id: url.id })
  const direct = await bio.createBlock({
    block_type: "link",
    direct_url: "https://example.org/",
  })
  const hidden = await bio.createBlock({
    block_type: "link",
    direct_url: "https://example.org/",
    is_active: false,
  })
  await click(url.id, { source: "bio" })
  for (const id of [short.id, direct.id, direct.id, hidden.id, 999])
    await analytics.recordBlockClickSafely(id, at)

  expect(await analytics.getBlockClickCounts(true, 30, at)).toEqual({
    [short.id]: 1,
    [direct.id]: 2,
    [hidden.id]: 0,
  })
  expect(await analytics.getBlockClickCounts(false, 30, at)).toEqual({
    [direct.id]: 2,
    [hidden.id]: 0,
  })
  await bio.deleteBlock(direct.id)
  expect(await analytics.getBioStats(30, at)).toMatchObject({
    clicks: 1,
    direct_clicks: 2,
  })
  await bio.patchBioPage({ is_published: false })
  await analytics.recordBlockClickSafely(short.id, at)
  // Two blocks on one short link: each shows the clicks of its own.
  await bio.createBlock({ block_type: "social", url_id: url.id })
  expect(await analytics.getBlockClickCounts(true, 30, at)).toMatchObject({
    [short.id]: 1,
  })
})
