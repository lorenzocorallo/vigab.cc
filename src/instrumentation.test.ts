import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { register } from "./instrumentation"

const { initialize, startDailyPurge } = vi.hoisted(() => ({
  initialize: vi.fn(async () => {}),
  startDailyPurge: vi.fn(),
}))
vi.mock("@/lib/db", () => ({ initializeDatabaseWithRetry: initialize }))
vi.mock("@/lib/analytics-service", () => ({ startDailyPurge }))

beforeEach(() => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs")
  vi.stubEnv("VERCEL", undefined)
  vi.stubEnv("SKIP_ENV_VALIDATION", undefined)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

it("prepares the database and starts the daily purge on a server", async () => {
  await register()
  expect(initialize).toHaveBeenCalledTimes(1)
  expect(startDailyPurge).toHaveBeenCalledTimes(1)
})

it.each([
  ["on Vercel", "VERCEL", "1"],
  ["without a validated environment", "SKIP_ENV_VALIDATION", "true"],
  ["on the edge runtime", "NEXT_RUNTIME", "edge"],
])("does nothing %s", async (_, name, value) => {
  vi.stubEnv(name, value)
  await register()
  expect(initialize).not.toHaveBeenCalled()
  expect(startDailyPurge).not.toHaveBeenCalled()
})
