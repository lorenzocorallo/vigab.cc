export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.VERCEL) {
    // Next keeps cached data on disk but its invalidations only in memory: a
    // restarted server would serve links as they were before their last edit.
    try {
      const { rmSync } = await import("node:fs")
      rmSync(".next/cache/fetch-cache", { recursive: true, force: true })
    } catch (error) {
      console.error("Could not clear the data cache of the last run:", error)
    }
  }

  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    !process.env.VERCEL &&
    !process.env.SKIP_ENV_VALIDATION
  ) {
    try {
      const { initializeDatabaseWithRetry } = await import("@/lib/db")
      await initializeDatabaseWithRetry()
    } catch (error) {
      // Still start: redirects of existing links work on an initialized
      // schema, and the error is surfaced instead of silently ignored.
      console.error("Database initialization failed after retries:", error)
    }
  }
}
