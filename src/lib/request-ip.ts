/** First hop of X-Forwarded-For, else X-Real-IP. Used transiently only. */
export function extractIp(h: Headers): string {
  const fwd = h.get("x-forwarded-for")
  if (fwd) return fwd.split(",")[0]?.trim() ?? ""
  return h.get("x-real-ip")?.trim() ?? ""
}

const BOTS =
  /bot|crawl|spider|preview|facebookexternalhit|slack|whatsapp|telegram|discord|curl|wget/i

/** False for prefetches and link preview crawlers, which nobody is looking at. */
export function isVisit(h: Headers): boolean {
  if (h.has("next-router-prefetch") || h.get("sec-purpose")) return false
  const userAgent = h.get("user-agent")
  return !!userAgent && !BOTS.test(userAgent)
}
