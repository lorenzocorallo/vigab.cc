import { after } from "next/server"
import { analyticsService, PRIMARY_SCOPE } from "@/lib/analytics-service"
import { getCountryFromHeaders } from "@/lib/geo"
import { resolveClickTargetCached } from "@/lib/url-cache"
import { urlService } from "@/lib/url-service"
import { isLookupableShortCode, isSafeHttpUrl } from "@/lib/validations"

interface Props {
  params: Promise<{
    shortCode: string
  }>
}

/** First hop of X-Forwarded-For, else X-Real-IP. Used transiently only. */
function extractIp(h: Headers): string {
  const fwd = h.get("x-forwarded-for")
  if (fwd) return fwd.split(",")[0]?.trim() ?? ""
  return h.get("x-real-ip")?.trim() ?? ""
}

const noStore = { "Cache-Control": "private, no-store" }

// Route handlers return HTTP responses directly, so Next's not-found UI is
// not rendered here. Keep this response independent of the redirect runtime.
const notFoundPage = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Short URL Not Found | vigab.cc</title>
  <style>
    :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; }
    main { box-sizing: border-box; width: min(28rem, calc(100% - 2rem));
      border: 1px solid GrayText; border-radius: 1rem; padding: 2rem; }
    h1 { margin: 0; font-size: 1.5rem; }
    p { line-height: 1.6; }
    nav { display: flex; flex-wrap: wrap; gap: .75rem 1rem; }
  </style>
</head>
<body>
  <main>
    <h1>Short URL Not Found</h1>
    <p>The short URL you’re looking for doesn’t exist or has been removed.</p>
    <nav aria-label="Next steps">
      <a href="/">Go to vigab.cc</a>
      <a href="/admin">Go to Admin Dashboard</a>
    </nav>
  </main>
</body>
</html>`

function shortUrlNotFound(request: Request) {
  return new Response(request.method === "HEAD" ? null : notFoundPage, {
    status: 404,
    headers: { ...noStore, "Content-Type": "text/html; charset=utf-8" },
  })
}

export async function GET(request: Request, { params }: Props) {
  const { shortCode } = await params

  // Reject impossible codes (e.g. scanner probes like /wp-login.php or /robots.txt)
  // before hitting the cache or waking up Postgres.
  if (!isLookupableShortCode(shortCode)) {
    return shortUrlNotFound(request)
  }

  const target = await resolveClickTargetCached(shortCode)
  if (!target || !isSafeHttpUrl(target.originalUrl)) {
    return shortUrlNotFound(request)
  }

  const response = new Response(null, {
    status: 307,
    headers: { ...noStore, Location: new URL(target.originalUrl).href },
  })
  if (request.method === "HEAD") return response

  // Read request metadata transiently. The IP and User-Agent live only inside
  // this request scope: they are handed to the analytics recorder to derive a
  // daily hash, then discarded. They are never persisted or logged.
  const h = request.headers
  const ip = extractIp(h)
  const userAgent = h.get("user-agent") ?? ""
  const country = getCountryFromHeaders(h)
  const fromBio = new URL(request.url).searchParams.get("src") === "bio"

  // Keep the redirect fast and resilient: writes run after the response using
  // the already-resolved IDs, and a failure here must never break the
  // redirect. The counter only credits the captured target if the code still
  // maps to it; after a concurrent rename/promotion/merge it re-resolves once,
  // and analytics use whichever target was actually credited. Errors are
  // logged generically (no IP/User-Agent) to avoid leaking transient data.
  after(async () => {
    const credited = await urlService
      .countClick(shortCode, target)
      .catch(() => {
        console.error("Failed to increment click count")
        return undefined
      })
    // On counter failure, keep the route/link analytics fallback only.
    const analyticsTarget = credited === undefined ? target : credited
    if (!analyticsTarget) return
    // recordClickSafely never throws — a failure here must not break redirects.
    await analyticsService.recordClickSafely({
      urlId: analyticsTarget.urlId,
      aliasId: analyticsTarget.aliasId ?? PRIMARY_SCOPE,
      ip,
      userAgent,
      country,
      fromBio: fromBio && credited !== undefined,
    })
  })

  return response
}

export const HEAD = GET
