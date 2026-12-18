export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    !process.env.VERCEL &&
    !process.env.SKIP_ENV_VALIDATION
  ) {
    try {
      const { ensureDatabaseInitialized } = await import("@/lib/db")
      await ensureDatabaseInitialized()
    } catch (error) {
      console.error("Error during database initialization:", error)
    }
  }
}
