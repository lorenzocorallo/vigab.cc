import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { register } from "./instrumentation"

const home = process.cwd()
let app: string

beforeEach(() => {
  app = mkdtempSync(join(tmpdir(), "vigab-start-"))
  for (const folder of ["fetch-cache", "images"]) {
    mkdirSync(join(app, ".next/cache", folder), { recursive: true })
    writeFileSync(join(app, ".next/cache", folder, "entry"), "old")
  }
  process.chdir(app)
})
afterEach(() => {
  process.chdir(home)
  rmSync(app, { recursive: true, force: true })
  vi.unstubAllEnvs()
})

const kept = (folder: string) =>
  existsSync(join(app, ".next/cache", folder, "entry"))

it("forgets the cached data of the last run, but keeps the images", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs")
  vi.stubEnv("VERCEL", undefined)
  await register()
  expect(kept("fetch-cache")).toBe(false)
  expect(kept("images")).toBe(true)
  // The first start has nothing to remove.
  await register()
})

it.each([
  ["nodejs", "1"],
  ["edge", undefined],
])("leaves the cache alone on %s with VERCEL=%s", async (runtime, vercel) => {
  vi.stubEnv("NEXT_RUNTIME", runtime)
  vi.stubEnv("VERCEL", vercel)
  await register()
  expect(kept("fetch-cache")).toBe(true)
})
