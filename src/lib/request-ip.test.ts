import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { extractIp } from "./request-ip"

const env = vi.hoisted(() => ({
  CLIENT_IP_HEADER: undefined as string | undefined,
}))
vi.mock("@/env", () => ({ env }))

const ip = (headers: Record<string, string>) => extractIp(new Headers(headers))
const spoofed = { "x-forwarded-for": "6.6.6.6, 203.0.113.7" }

beforeEach(() => {
  env.CLIENT_IP_HEADER = undefined
  vi.stubEnv("VERCEL", "")
})
afterEach(() => vi.unstubAllEnvs())

describe("extractIp", () => {
  it("uses the entry appended by the nearest proxy", () => {
    expect(ip(spoofed)).toBe("203.0.113.7")
    expect(ip({ "x-forwarded-for": "203.0.113.7" })).toBe("203.0.113.7")
  })

  it("falls back to X-Real-IP, then to nothing", () => {
    expect(ip({ "x-real-ip": " 203.0.113.7 " })).toBe("203.0.113.7")
    expect(ip({ "x-forwarded-for": "", "x-real-ip": "203.0.113.7" })).toBe(
      "203.0.113.7"
    )
    expect(ip({})).toBe("")
  })

  it("keeps the first entry on Vercel, which overwrites the header", () => {
    vi.stubEnv("VERCEL", "1")
    expect(ip({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })).toBe(
      "203.0.113.7"
    )
    expect(ip({ "x-real-ip": "203.0.113.7" })).toBe("203.0.113.7")
  })

  it.each(["", "1"])(
    "uses only the configured header (VERCEL=%j)",
    (vercel) => {
      vi.stubEnv("VERCEL", vercel)
      env.CLIENT_IP_HEADER = "CF-Connecting-IP"
      expect(ip({ ...spoofed, "cf-connecting-ip": "198.51.100.1" })).toBe(
        "198.51.100.1"
      )
      expect(
        ip({ ...spoofed, "cf-connecting-ip": "198.51.100.1, 10.0.0.1" })
      ).toBe("198.51.100.1")
      expect(ip({ ...spoofed, "x-real-ip": "6.6.6.6" })).toBe("")
    }
  )
})
