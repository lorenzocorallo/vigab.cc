import { readFileSync } from "node:fs"
import { expect, it } from "vitest"

// The browser of every visitor would contact that host, on every page. The
// privacy page promises otherwise; load fonts with next/font instead.
it("imports no stylesheet from another host", () => {
  const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8")
  expect(css).toContain('@import "tailwindcss"')
  expect(css).not.toMatch(/@import\s+(?:url\(\s*)?["']?\s*(?:https?:)?\/\//i)
})
