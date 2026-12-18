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

export async function GET(request: Request, { params }: Props) {
  const { shortCode } = await params

  // Reject impossible codes (e.g. scanner probes like /wp-login.php or /robots.txt)
  // before hitting the cache or waking up Postgres.
  if (!isLookupableShortCode(shortCode)) {
    return new Response(null, { status: 404, headers: noStore })
  }

  const target = await resolveClickTargetCached(shortCode)
  if (!target || !isSafeHttpUrl(target.originalUrl)) {
    return new Response(null, { status: 404, headers: noStore })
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

  // Keep the redirect fast and resilient: writes run in parallel after the
  // response using the already-resolved IDs (no extra code lookups), and a
  // failure here must never break the redirect. Errors are logged generically
  // (no IP/User-Agent) to avoid leaking sensitive transient data.
  after(async () => {
    await Promise.all([
      urlService
        .incrementClickCountByTarget(target.urlId, target.aliasId)
        .catch(() => console.error("Failed to increment click count")),
      // recordClickSafely never throws — a failure here must not break redirects.
      analyticsService.recordClickSafely({
        urlId: target.urlId,
        aliasId: target.aliasId ?? PRIMARY_SCOPE,
        ip,
        userAgent,
        country,
      }),
    ])
  })

  return response
}

export const HEAD = GET
