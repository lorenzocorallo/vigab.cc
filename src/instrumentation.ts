// Next.js does not call this during `next build`.
export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    !process.env.VERCEL &&
    !process.env.SKIP_ENV_VALIDATION
  ) {
    try {
      const db = await import("@/lib/db")
      await db.initializeDatabaseWithRetry().catch((error) => {
        // Still start: redirects of existing links work on an initialized
        // schema. The error is logged, and the retries go on.
        console.error(
          "DATABASE NOT INITIALIZED: starting anyway, but the schema may be outdated and features may fail. Retrying in the background.",
          error
        )
        db.retryDatabaseInitialization()
      })
      const { startDailyPurge } = await import("@/lib/analytics-service")
      startDailyPurge()
    } catch (error) {
      console.error("Startup tasks failed:", error)
    }
  }
}
