import { describe, expect, it } from "vitest"
import { GET } from "./route"

describe("GET /api", () => {
  it("loads one external script, pinned to an exact version and hash", async () => {
    const response = GET()
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("text/html")

    const html = await response.text()
    const external = html.match(/<script\b[^>]*\bsrc=[^>]*>/g) ?? []
    expect(external).toHaveLength(1)
    expect(external[0]).toMatch(
      /\ssrc="https:\/\/cdn\.jsdelivr\.net\/npm\/@scalar\/api-reference@\d+\.\d+\.\d+\/[^"]+\.js"/
    )
    // 48 bytes of SHA-384 are 64 base64 characters, without padding.
    expect(external[0]).toMatch(/\sintegrity="sha384-[A-Za-z0-9+/]{64}"/)
    expect(external[0]).toMatch(/\scrossorigin="anonymous"/)

    const cdnUrls = html.match(/[^"'\s]*jsdelivr[^"'\s]*/g) ?? []
    expect(cdnUrls).toHaveLength(1)
  })

  it("starts the reference on our document without telemetry", async () => {
    const html = await GET().text()
    const init = html.match(/createApiReference\('#app', (\{.*\})\)/)
    expect(JSON.parse(init?.[1] ?? "null")).toEqual({
      _integration: "nextjs",
      url: "/openapi.json",
      telemetry: false,
    })
    expect(html).toContain('<div id="app"></div>')
  })
})
