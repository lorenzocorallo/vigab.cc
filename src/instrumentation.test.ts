import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { register } from "./instrumentation"

const { initialize, retry, startDailyPurge } = vi.hoisted(() => ({
  initialize: vi.fn(async () => {}),
  retry: vi.fn(),
  startDailyPurge: vi.fn(),
}))
vi.mock("@/lib/db", () => ({
  initializeDatabaseWithRetry: initialize,
  retryDatabaseInitialization: retry,
}))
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
  expect(retry).not.toHaveBeenCalled()
})

it("starts anyway when the database is not ready, and keeps trying", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {})
  const error = new Error("lock timeout")
  initialize.mockRejectedValueOnce(error)
  await register()
  expect(log).toHaveBeenCalledWith(
    expect.stringContaining("DATABASE NOT INITIALIZED"),
    error
  )
  expect(retry).toHaveBeenCalledTimes(1)
  expect(startDailyPurge).toHaveBeenCalledTimes(1)
  log.mockRestore()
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
