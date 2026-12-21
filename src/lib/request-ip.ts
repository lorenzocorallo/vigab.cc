/** First hop of X-Forwarded-For, else X-Real-IP. Used transiently only. */
export function extractIp(h: Headers): string {
  const fwd = h.get("x-forwarded-for")
  if (fwd) return fwd.split(",")[0]?.trim() ?? ""
  return h.get("x-real-ip")?.trim() ?? ""
}

const BOTS =
  /bot|crawl|spider|preview|facebookexternalhit|slack|whatsapp|telegram|discord|curl|wget/i

const PREVIEW_CRAWLERS =
  /facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|discordbot|telegrambot|whatsapp\/|pinterestbot|pinterest\/0|skypeuripreview|redditbot|mastodon|cardyb|iframely|embedly|vkshare|line-poker|google-pagerenderer/i

/** Crawlers that build the card of a link in a chat or social network. */
export function isPreviewCrawler(h: Headers): boolean {
  return PREVIEW_CRAWLERS.test(h.get("user-agent") ?? "")
}

/** False for prefetches and link preview crawlers, which nobody is looking at. */
export function isVisit(h: Headers): boolean {
  if (h.has("next-router-prefetch") || h.get("sec-purpose")) return false
  const userAgent = h.get("user-agent")
  return !!userAgent && !BOTS.test(userAgent)
}
