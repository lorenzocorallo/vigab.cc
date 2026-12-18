import type { Pool } from "pg"
import { newDb } from "pg-mem"
import { beforeEach, describe, expect, it } from "vitest"
import { buildPoolConfig, ensureDatabaseInitialized } from "./db"
import { DATABASE_BOOTSTRAP_SQL } from "./db-schema"

const globalForDb = globalThis as typeof globalThis & {
  __vigabDbInitPromise?: Promise<void>
}

describe("buildPoolConfig", () => {
  it("tunes pool limits tightly for Vercel serverless", () => {
    const cfg = buildPoolConfig({
      dbUrl: "postgres://user:pass@ep-cool.neon.tech/db",
      isServerless: true,
    })
    expect(cfg.connectionString).toBe(
      "postgres://user:pass@ep-cool.neon.tech/db"
    )
    expect(cfg.max).toBe(5)
    expect(cfg.idleTimeoutMillis).toBe(5_000)
    expect(cfg.connectionTimeoutMillis).toBe(10_000)
    expect(cfg.allowExitOnIdle).toBe(true)
  })

  it("uses standard settings for long-running Node servers", () => {
    const cfg = buildPoolConfig({
      host: "localhost",
      port: 5432,
      user: "postgres",
      password: "secret",
      database: "vigab",
      isServerless: false,
    })
    expect(cfg.host).toBe("localhost")
    expect(cfg.port).toBe(5432)
    expect(cfg.database).toBe("vigab")
    expect(cfg.max).toBe(10)
    expect(cfg.idleTimeoutMillis).toBe(30_000)
    expect(cfg.connectionTimeoutMillis).toBe(10_000)
    expect(cfg.allowExitOnIdle).toBe(false)
  })
})

describe("DATABASE_BOOTSTRAP_SQL & ensureDatabaseInitialized", () => {
  beforeEach(() => {
    globalForDb.__vigabDbInitPromise = undefined
  })

  it("initializes cleanly, is idempotent, and migrates legacy urls.tag rows", async () => {
    const mem = newDb({ noAstCoverageCheck: true })
    const pg = mem.adapters.createPg()
    const pool = new pg.Pool() as unknown as Pool

    await pool.query(DATABASE_BOOTSTRAP_SQL)

    await pool.query(
      "INSERT INTO urls (original_url, short_code, tag) VALUES ($1, $2, $3)",
      ["https://example.com", "legacy", "work"]
    )

    // Re-running bootstrap is safe and backfills legacy tags into url_tags
    await ensureDatabaseInitialized(pool)

    const tags = await pool.query(
      "SELECT tag_name FROM url_tags WHERE url_id = (SELECT id FROM urls WHERE short_code = $1)",
      ["legacy"]
    )
    expect(tags.rows).toEqual([{ tag_name: "work" }])
  })

  it("memoizes successful initialization and retries after a transient failure", async () => {
    let calls = 0
    const flakyPool = {
      query: async () => {
        calls += 1
        if (calls === 1) throw new Error("neon waking up")
        return { rows: [], rowCount: 0 }
      },
    } as unknown as Pool

    await expect(ensureDatabaseInitialized(flakyPool)).rejects.toThrow(
      "neon waking up"
    )
    // Second call retries because the failed promise was cleared
    await ensureDatabaseInitialized(flakyPool)
    // Third call reuses the memoized resolved promise
    await ensureDatabaseInitialized(flakyPool)
    expect(calls).toBe(2)
  })
})
