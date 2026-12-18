import { z } from "zod"

export const shortCodeValidator = z
  .string()
  .min(2, "Short code must be at least 2 characters")
  .max(25, "Short code must be at most 25 characters")
  .regex(
    /^[a-zA-Z0-9_-]+$/,
    "Short code can only contain letters, numbers, hyphens and underscores"
  )

/**
 * Codes that collide with static app routes. Static Next routes take
 * precedence over `[shortCode]`, so a link created with one of these codes
 * would never redirect. Matching is exact (routes are case-sensitive).
 */
export const RESERVED_SHORT_CODES: ReadonlySet<string> = new Set([
  "_next",
  "admin",
  "api",
  "auth",
  "privacy",
  "session",
])

/** Validator for codes being newly assigned (create, alias, rename). */
export const newShortCodeValidator = shortCodeValidator.refine(
  (code) => !RESERVED_SHORT_CODES.has(code),
  "This short code is reserved"
)

const tagValidator = z.string().min(1).max(50).trim()

export const createUrlSchema = z.object({
  url: z.string().url("Invalid URL format"),
  shortCode: newShortCodeValidator.optional(),
  aliases: z.array(newShortCodeValidator).optional(),
  tags: z.array(tagValidator).optional(),
})

export type CreateUrlInput = z.infer<typeof createUrlSchema>

export const editUrlSchema = createUrlSchema.extend({
  shortCode: newShortCodeValidator,
})

export const aliasSchema = z.object({
  aliasCode: newShortCodeValidator,
})

export const tagSchema = z.object({
  tagName: tagValidator,
})

/** Only patches is_starred now — tags are managed via dedicated endpoints */
export const patchUrlSchema = z.object({
  is_starred: z.boolean().optional(),
})

export type PatchUrlInput = z.infer<typeof patchUrlSchema>
