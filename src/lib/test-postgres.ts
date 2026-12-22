import { PGlite } from "@electric-sql/pglite"
import type { Pool } from "pg"
import { afterAll, beforeAll } from "vitest"
import { DATABASE_BOOTSTRAP_SQL } from "./db-schema"

// One isolated PostgreSQL instance per test file. These tests run sequentially.
const db = new PGlite()
beforeAll(async () => {
  await db.waitReady
}, 30000)
afterAll(() => db.close())
export async function resetDatabase(schema = DATABASE_BOOTSTRAP_SQL) {
  await db.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
  await db.exec(schema)
  const client = {
    query: async (sql: string, params?: unknown[]) => {
      // Several statements; answers with one result for each, like `pg`.
      if (sql.startsWith(DATABASE_BOOTSTRAP_SQL)) return db.exec(sql)
      const result = await db.query(sql, params)
      return { ...result, rowCount: result.affectedRows ?? result.rows.length }
    },
    release: () => {},
  }
  return { ...client, connect: async () => client } as unknown as Pool
}

/** The click counters stored on a link and its aliases. */
export async function storedClicks(pool: Pool, urlId: number) {
  const url = await pool.query("SELECT * FROM urls WHERE id = $1", [urlId])
  const aliases = await pool.query(
    "SELECT * FROM url_aliases WHERE url_id = $1 ORDER BY created_at, id",
    [urlId]
  )
  return {
    urlClickCount: url.rows[0].click_count as number,
    urlLastClickedAt: url.rows[0].last_clicked_at as Date | null,
    aliases: aliases.rows as {
      alias_code: string
      click_count: number
      last_clicked_at: Date | null
    }[],
  }
}
