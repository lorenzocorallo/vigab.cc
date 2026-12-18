import { describe, expect, it } from "vitest"
import {
  aliasSchema,
  createUrlSchema,
  newShortCodeValidator,
  shortCodeValidator,
} from "./validations"

describe("reserved short codes", () => {
  it.each(["admin", "api", "auth", "privacy", "session", "_next"])(
    "rejects %s for new codes and aliases",
    (code) => {
      expect(newShortCodeValidator.safeParse(code).success).toBe(false)
      expect(aliasSchema.safeParse({ aliasCode: code }).success).toBe(false)
      expect(
        createUrlSchema.safeParse({
          url: "https://example.com",
          shortCode: code,
        }).success
      ).toBe(false)
    }
  )

  it("still accepts reserved codes for lookups of existing records", () => {
    expect(shortCodeValidator.safeParse("auth").success).toBe(true)
  })

  it("accepts ordinary and differently-cased codes", () => {
    expect(newShortCodeValidator.safeParse("my-link").success).toBe(true)
    expect(newShortCodeValidator.safeParse("Admin").success).toBe(true)
  })
})
