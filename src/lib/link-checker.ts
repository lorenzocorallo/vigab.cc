import type { Pool } from "pg"
import { env } from "@/env"
import { getPool } from "./db"
import { BlockedUrlError, safeFetch } from "./safe-fetch"

export interface LinkCheck {
  status: number | null
  /** Null when the destination answered, or when it cannot be checked. */
  error: string | null
}

const CONCURRENCY = 10
const TIMEOUT_MS = 8_000

/**
 * Only answers that mean "this page is gone". Sites often refuse automated
 * requests with 401, 403 or 429 while the page works fine in a browser.
 */
function statusError(status: number): string | null {
  if (status === 404 || status === 410) return "Page not found"
  return status >= 500 ? "Server error" : null
}

function networkError(error: unknown): string {
  const { name, code = "" } = error as { name?: string; code?: string }
  if (name === "AbortError" || name === "TimeoutError" || code === "ETIMEDOUT")
    return "Timed out"
  if (code === "ENOTFOUND") return "Domain not found"
  if (code === "ECONNREFUSED") return "Connection refused"
  if (/CERT|SSL|TLS|SIGNATURE/.test(code)) return "Invalid certificate"
  return "Could not connect"
}

/** Check that a destination still answers. Never throws. */
export async function checkLink(
  url: string,
  fetcher: typeof safeFetch = safeFetch
): Promise<LinkCheck> {
  const attempt = async (method: "HEAD" | "GET"): Promise<LinkCheck> => {
    try {
      const { status } = await fetcher(url, {
        method,
        timeoutMs: TIMEOUT_MS,
        // Our own links would count a visit, or use up a one-time link.
        blockedHosts: [env.DOMAIN, `www.${env.DOMAIN}`],
        headers: {
          Accept: "text/html,*/*",
          "User-Agent": `Mozilla/5.0 (compatible; LinkCheck/1.0; +https://${env.DOMAIN})`,
        },
      })
      return { status, error: statusError(status) }
    } catch (error) {
      if (error instanceof BlockedUrlError) return { status: null, error: null }
      return { status: null, error: networkError(error) }
    }
  }
  const head = await attempt("HEAD")
  // Many servers do not implement HEAD properly.
  return head.error || head.status === 405 ? attempt("GET") : head
}

/**
 * Check the links that were checked least recently, until all are done or the
 * time is over. The next run continues from where this one stopped.
 */
export async function checkLinks({
  pool = getPool(),
  budgetMs = 40_000,
  check = checkLink,
}: {
  pool?: Pool
  budgetMs?: number
  check?: (url: string) => Promise<LinkCheck>
} = {}) {
  const deadline = Date.now() + budgetMs
  const { rows } = await pool.query<{ id: number; original_url: string }>(
    `SELECT id, original_url FROM urls
     WHERE (expires_at IS NULL OR expires_at > now())
       AND (checked_at IS NULL OR checked_at < now() - interval '20 hours')
     ORDER BY checked_at NULLS FIRST, id LIMIT 2000`
  )
  const queue = rows.values()
  let checked = 0
  let failed = 0
  const worker = async () => {
    // The iterator is shared, so each link is taken by one worker.
    for (const { id, original_url } of queue) {
      const { status, error } = await check(original_url)
      // Skipped if the destination was changed in the meantime, or if another
      // run stored a result: one day must not count as two failures.
      await pool.query(
        `UPDATE urls SET checked_at = now(), check_status = $3, check_error = $4,
           check_failures = CASE WHEN $4::text IS NULL THEN 0 ELSE check_failures + 1 END
         WHERE id = $1 AND original_url = $2
           AND (checked_at IS NULL OR checked_at < now() - interval '20 hours')`,
        [id, original_url, status, error]
      )
      checked++
      if (error) failed++
      if (Date.now() >= deadline) return
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  return { checked, failed, remaining: rows.length - checked }
}
