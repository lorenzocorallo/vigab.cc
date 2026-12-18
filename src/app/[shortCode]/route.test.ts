import { beforeEach, expect, it, vi } from "vitest"
import { GET, HEAD } from "./route"

const { after, lookup, increment, record } = vi.hoisted(() => ({
  after: vi.fn(),
  lookup: vi.fn(),
  increment: vi.fn().mockResolvedValue(undefined),
  record: vi.fn(),
}))
vi.mock("next/server", () => ({ after }))
vi.mock("@/lib/url-cache", () => ({ resolveClickTargetCached: lookup }))
vi.mock("@/lib/url-service", () => ({
  urlService: { incrementClickCountByTarget: increment },
}))
vi.mock("@/lib/analytics-service", () => ({
  analyticsService: { recordClickSafely: record },
  PRIMARY_SCOPE: 0,
}))

function redirect(shortCode: string, method = "GET") {
  return (method === "HEAD" ? HEAD : GET)(
    new Request(`https://example.org/${shortCode}`, { method }),
    { params: Promise.resolve({ shortCode }) }
  )
}
beforeEach(() => vi.clearAllMocks())
it.each([null, 12])("defers writes for alias ID %s", async (aliasId) => {
  const originalUrl = "https://example.org/path?x=1#test"
  lookup.mockResolvedValueOnce({ urlId: 42, aliasId, originalUrl })
  const response = await redirect("valid")
  expect(response.status).toBe(307)
  expect(response.headers.get("location")).toBe(originalUrl)
  expect(response.headers.get("cache-control")).toContain("no-store")
  expect(increment).not.toHaveBeenCalled()
  await after.mock.calls[0][0]()
  expect(increment).toHaveBeenCalledWith(42, aliasId)
  expect(record).toHaveBeenCalledWith(
    expect.objectContaining({ urlId: 42, aliasId: aliasId ?? 0 })
  )
})
it("does not count HEAD, invalid codes, misses or unsafe destinations", async () => {
  expect((await redirect("wp-login.php")).status).toBe(404)
  expect(lookup).not.toHaveBeenCalled()
  lookup
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ originalUrl: "ftp://example.org" })
    .mockResolvedValueOnce({ originalUrl: "https://example.org" })
  expect((await redirect("unknown")).status).toBe(404)
  expect((await redirect("unsafe")).status).toBe(404)
  expect((await redirect("valid", "HEAD")).status).toBe(307)
  expect(after).not.toHaveBeenCalled()
})
