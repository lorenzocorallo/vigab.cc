import { describe, expect, it } from "vitest"
import {
  aliasSchema,
  createUrlSchema,
  linkSettingsSchema,
  newShortCodeValidator,
  RESERVED_SHORT_CODES,
  shortCodeValidator,
} from "./validations"

describe("reserved short codes", () => {
  it.each([
    "admin",
    "api",
    "auth",
    "opengraph-image",
    "p",
    "privacy",
    "session",
    "_next",
  ])("rejects %s for new codes and aliases", (code) => {
    expect(RESERVED_SHORT_CODES.has(code)).toBe(true)
    expect(newShortCodeValidator.safeParse(code).success).toBe(false)
    expect(aliasSchema.safeParse({ aliasCode: code }).success).toBe(false)
    expect(
      createUrlSchema.safeParse({
        url: "https://example.com",
        shortCode: code,
      }).success
    ).toBe(false)
  })

  it("still accepts reserved codes for lookups of existing records", () => {
    expect(shortCodeValidator.safeParse("auth").success).toBe(true)
  })

  it("accepts ordinary and differently-cased codes", () => {
    expect(newShortCodeValidator.safeParse("my-link").success).toBe(true)
    expect(newShortCodeValidator.safeParse("Admin").success).toBe(true)
  })
})

describe("link passwords", () => {
  const parse = (password: string | null) => [
    createUrlSchema.safeParse({ url: "https://example.com", password }),
    linkSettingsSchema.safeParse({ password }),
  ]

  it("needs at least 8 characters for a new password", () => {
    for (const { success, error } of parse("1234567")) {
      expect(success).toBe(false)
      expect(error?.issues[0].message).toBe("Use at least 8 characters")
    }
    for (const password of ["12345678", "a".repeat(128), null])
      for (const { success } of parse(password)) expect(success).toBe(true)
  })

  it("does not ask for a password when other settings change", () => {
    expect(linkSettingsSchema.safeParse({ max_clicks: 5 }).success).toBe(true)
  })
})
